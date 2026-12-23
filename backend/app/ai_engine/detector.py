"""PhantomDetect — Layer 1 Multi-Tier Network Anomaly Detection Engine (Milestone 6.1).

Implements approved architecture `NP-P6-03`, `ADR-024`, `ADR-025`, and `ADR-029`:
- Strictly pure-Python core (zero FastAPI, SQLAlchemy, PostgreSQL, Pandas, or FaultScenario).
- Provenance-isolated rolling healthy baselines keyed by `(source_type, session_id, device_id)`.
- Tier A (`RULE_THRESHOLD`): Deterministic hard-failure rules (fires at N >= 1).
- Tier B (`ZSCORE_FALLBACK`): Robust median + MAD z-score with persistence confirmation (N >= 8).
- Tier C (`ISOLATION_FOREST`): Lazy-imported optional `scikit-learn` IsolationForest (N >= 20),
  serialized via `run_serialized_ml_training()` (`Semaphore(1)`), ephemeral 16-model LRU cache
  (zero pickle persistence), degrading cleanly to Tier B when `scikit-learn` is absent.
"""

from __future__ import annotations

import importlib
import math
import statistics
import time
from collections import OrderedDict, deque
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.ai_engine.runtime import run_serialized_ml_training
from app.ai_engine.schemas import (
    DetectionBatchResult,
    DetectionFinding,
    DetectorMethodName,
    EntityBaselineSummary,
    SensitivityProfile,
    SeverityLevel,
    SourceType,
    TelemetrySample,
)

# Bounded runtime constants (NP-P6-03 & NP-P6-08)
ROLLING_WINDOW_SIZE = 120
COLD_START_MIN_SAMPLES = 20
ZSCORE_MIN_SAMPLES = 8
MAX_CACHED_MODELS = 16
MODEL_REFIT_INTERVAL = 30
MODEL_TTL_SECONDS = 900.0  # 15 minutes
DEDUP_COOLDOWN_SECONDS = 60.0
DEDUP_COOLDOWN_SAMPLES = 10
RECOVERY_HEALTHY_STREAK = 3
PERSISTENCE_CONFIRMATION_HITS = 2
HOST_RESOURCE_CONFIRMATION_HITS = 3

DNS_ERROR_RCODES = frozenset({"TIMEOUT", "SERVFAIL", "NXDOMAIN", "REFUSED", "ERROR"})

SENSITIVITY_CONFIG: dict[SensitivityProfile, tuple[float, float]] = {
    # profile -> (zscore_threshold, isolation_forest_contamination)
    "conservative": (3.5, 0.02),
    "balanced": (2.8, 0.05),
    "sensitive": (2.2, 0.10),
}

# Ordered 10-signal feature vector matching NP-P6-03 §1
NUMERIC_FEATURE_NAMES: tuple[str, ...] = (
    "latency_avg_ms",
    "jitter_ms",
    "packet_loss_pct",
    "gateway_rtt_ms",
    "gateway_loss_pct",
    "dns_rtt_ms",
    "dns_failure_flag",
    "link_utilization_pct",
    "cpu_pct",
    "memory_pct",
)

# Minimum robust sigma floor per metric to prevent divide-by-zero on flat baselines
METRIC_SIGMA_FLOORS: dict[str, float] = {
    "latency_avg_ms": 1.5,
    "jitter_ms": 0.8,
    "packet_loss_pct": 0.5,
    "gateway_rtt_ms": 1.5,
    "gateway_loss_pct": 0.5,
    "dns_rtt_ms": 2.0,
    "dns_failure_flag": 0.25,
    "link_utilization_pct": 3.0,
    "cpu_pct": 2.5,
    "memory_pct": 2.0,
}

EntityKey = tuple[SourceType, str, str]  # (source_type, session_id, device_id)
AnomalyKey = tuple[SourceType, str, str, str]  # (source_type, session_id, device_id, anomaly_type)

_SEVERITY_RANK: dict[SeverityLevel, int] = {
    "LOW": 1,
    "MEDIUM": 2,
    "HIGH": 3,
    "CRITICAL": 4,
}

# Equivalent statistical latency attribution labels share one persistence family so
# correlated features trading rank #1 do not reset 2-sample confirmation (M61-F05).
_PERSISTENCE_FAMILY_MAP: dict[str, str] = {
    "LATENCY_ANOMALY": "STAT_LATENCY_FAMILY",
    "GATEWAY_LATENCY_ANOMALY": "STAT_LATENCY_FAMILY",
    "JITTER_ANOMALY": "STAT_LATENCY_FAMILY",
}


def _persistence_family(anomaly_type: str) -> str:
    return _PERSISTENCE_FAMILY_MAP.get(anomaly_type, anomaly_type)


@dataclass
class _EntityState:
    """Bounded per-entity rolling healthy baseline and streak counters."""

    healthy_vectors: deque[dict[str, float | None]] = field(
        default_factory=lambda: deque(maxlen=ROLLING_WINDOW_SIZE)
    )
    total_samples: int = 0
    healthy_samples_since_fit: int = 0
    consecutive_hits: dict[str, int] = field(default_factory=dict)
    healthy_streak_by_type: dict[str, int] = field(default_factory=dict)
    host_resource_streak: int = 0


@dataclass
class _ActiveAnomalyState:
    last_emitted_at: datetime
    last_emitted_sample_idx: int
    severity: SeverityLevel
    anomaly_score: float


@dataclass
class _CachedIsolationModel:
    model: Any
    feature_names: tuple[str, ...]
    medians: dict[str, float]
    fitted_at_monotonic: float
    sample_count: int


def extract_feature_dict(sample: TelemetrySample) -> dict[str, float | None]:
    """Extract the 10-signal numeric feature map from a blind TelemetrySample.

    Defensively validates finiteness at the detector boundary (M61-F03) so non-finite
    values can never enter rolling baselines even if Pydantic validation was bypassed.
    """
    raw_numeric: dict[str, float | None] = {
        "latency_avg_ms": sample.latency_avg_ms,
        "jitter_ms": sample.jitter_ms,
        "packet_loss_pct": sample.packet_loss_pct,
        "gateway_rtt_ms": sample.gateway_rtt_ms,
        "gateway_loss_pct": sample.gateway_loss_pct,
        "dns_rtt_ms": sample.dns_rtt_ms,
        "link_utilization_pct": sample.link_utilization_pct,
        "throughput_rx_kbps": sample.throughput_rx_kbps,
        "throughput_tx_kbps": sample.throughput_tx_kbps,
        "cpu_pct": sample.cpu_pct,
        "memory_pct": sample.memory_pct,
    }
    for fname, fval in raw_numeric.items():
        if fval is not None and not math.isfinite(fval):
            raise ValueError(f"Non-finite telemetry value rejected for '{fname}': {fval!r}")

    dns_fail: float | None = None
    if sample.dns_rcode is not None:
        dns_fail = 1.0 if sample.dns_rcode.upper() in DNS_ERROR_RCODES else 0.0

    util_or_tp = sample.link_utilization_pct
    if util_or_tp is None and (
        sample.throughput_rx_kbps is not None or sample.throughput_tx_kbps is not None
    ):
        # Preserve throughput presence in kbps when link_utilization_pct is absent (REAL_AGENT)
        util_or_tp = (sample.throughput_rx_kbps or 0.0) + (sample.throughput_tx_kbps or 0.0)

    return {
        "latency_avg_ms": sample.latency_avg_ms,
        "jitter_ms": sample.jitter_ms,
        "packet_loss_pct": sample.packet_loss_pct,
        "gateway_rtt_ms": sample.gateway_rtt_ms,
        "gateway_loss_pct": sample.gateway_loss_pct,
        "dns_rtt_ms": sample.dns_rtt_ms,
        "dns_failure_flag": dns_fail,
        "link_utilization_pct": util_or_tp,
        "cpu_pct": sample.cpu_pct,
        "memory_pct": sample.memory_pct,
    }


def _compute_baseline(healthy_vectors: Sequence[dict[str, float | None]]) -> EntityBaselineSummary:
    """Compute outlier-resistant median + MAD robust baseline in pure Python."""
    n = len(healthy_vectors)
    medians: dict[str, float] = {}
    mads: dict[str, float] = {}
    sigmas: dict[str, float] = {}

    if n > 0:
        for feat in NUMERIC_FEATURE_NAMES:
            vals = [v[feat] for v in healthy_vectors if v.get(feat) is not None]
            if not vals:
                continue
            clean = [float(x) for x in vals if x is not None]
            med = float(statistics.median(clean))
            abs_devs = [abs(x - med) for x in clean]
            mad = float(statistics.median(abs_devs))
            floor = METRIC_SIGMA_FLOORS.get(feat, 1.0)
            sigma = max(1.4826 * mad, floor)
            medians[feat] = round(med, 4)
            mads[feat] = round(mad, 4)
            sigmas[feat] = round(sigma, 4)

    return EntityBaselineSummary(
        sample_count=n,
        cold_start_active=n < COLD_START_MIN_SAMPLES,
        medians=medians,
        mads=mads,
        sigmas=sigmas,
    )


def _compute_feature_zscores(
    features: dict[str, float | None], baseline: EntityBaselineSummary
) -> dict[str, float]:
    """Compute signed robust z-scores for every feature with a baseline."""
    zscores: dict[str, float] = {}
    for feat in NUMERIC_FEATURE_NAMES:
        val = features.get(feat)
        if val is None or feat not in baseline.medians or feat not in baseline.sigmas:
            continue
        z = (val - baseline.medians[feat]) / baseline.sigmas[feat]
        if math.isfinite(z):
            zscores[feat] = round(z, 3)
    return zscores


def _default_isolation_forest_factory(contamination: float) -> Any | None:
    """Lazily import scikit-learn IsolationForest; return None cleanly if absent (ADR-029)."""
    try:
        ensemble_mod = importlib.import_module("sklearn.ensemble")
    except ModuleNotFoundError:
        return None
    cls = getattr(ensemble_mod, "IsolationForest", None)
    if cls is None:
        return None
    return cls(
        n_estimators=64,
        max_samples="auto",
        contamination=contamination,
        random_state=42,
        n_jobs=1,
    )


class PhantomDetectEngine:
    """Stateful, provenance-isolated, multi-tier anomaly detection runtime."""

    def __init__(
        self,
        *,
        sensitivity: SensitivityProfile = "balanced",
        isolation_forest_factory: Callable[[float], Any | None] | None = None,
    ) -> None:
        if sensitivity not in SENSITIVITY_CONFIG:
            raise ValueError(f"Unsupported sensitivity profile: {sensitivity!r}")
        self._sensitivity: SensitivityProfile = sensitivity
        self._if_factory = isolation_forest_factory or _default_isolation_forest_factory
        self._ml_backend_unavailable: bool = False
        self._entities: dict[EntityKey, _EntityState] = {}
        self._active_anomalies: dict[AnomalyKey, _ActiveAnomalyState] = {}
        self._model_cache: OrderedDict[EntityKey, _CachedIsolationModel] = OrderedDict()

    @property
    def sensitivity(self) -> SensitivityProfile:
        return self._sensitivity

    @property
    def cached_model_count(self) -> int:
        return len(self._model_cache)

    def get_baseline_summary(
        self, source_type: SourceType, session_id: str, device_id: str
    ) -> EntityBaselineSummary:
        state = self._entities.get((source_type, session_id, device_id))
        if state is None:
            return EntityBaselineSummary(sample_count=0, cold_start_active=True)
        return _compute_baseline(state.healthy_vectors)

    def evict_session(self, session_id: str) -> None:
        """Remove all entity baselines, active anomalies, and LRU models for a session."""
        for ekey in [k for k in self._entities if k[1] == session_id]:
            self._entities.pop(ekey, None)
        for akey in [k for k in self._active_anomalies if k[1] == session_id]:
            self._active_anomalies.pop(akey, None)
        for mkey in [k for k in self._model_cache if k[1] == session_id]:
            self._model_cache.pop(mkey, None)

    def _get_or_create_entity(self, key: EntityKey) -> _EntityState:
        state = self._entities.get(key)
        if state is None:
            state = _EntityState()
            self._entities[key] = state
        return state

    def _cache_put_model(self, key: EntityKey, entry: _CachedIsolationModel) -> None:
        self._model_cache[key] = entry
        self._model_cache.move_to_end(key)
        while len(self._model_cache) > MAX_CACHED_MODELS:
            self._model_cache.popitem(last=False)

    def _get_valid_cached_model(self, key: EntityKey) -> _CachedIsolationModel | None:
        entry = self._model_cache.get(key)
        if entry is None:
            return None
        if (time.monotonic() - entry.fitted_at_monotonic) > MODEL_TTL_SECONDS:
            self._model_cache.pop(key, None)
            return None
        self._model_cache.move_to_end(key)
        return entry

    # ------------------------------------------------------------------
    # Tier A — Deterministic Hard-Failure Rules (Continuous, N >= 1)
    # ------------------------------------------------------------------

    def _evaluate_rules(
        self,
        sample: TelemetrySample,
        state: _EntityState,
        baseline: EntityBaselineSummary,
    ) -> list[tuple[str, SeverityLevel, float]]:
        """Evaluate unambiguous hard-failure rules returning (anomaly_type, severity, score)."""
        triggers: list[tuple[str, SeverityLevel, float]] = []

        # 1. DNS Resolution Failure
        if sample.dns_rcode is not None and sample.dns_rcode.upper() in DNS_ERROR_RCODES:
            sev: SeverityLevel = (
                "CRITICAL" if sample.dns_rcode.upper() in {"TIMEOUT", "SERVFAIL"} else "HIGH"
            )
            triggers.append(("DNS_FAILURE_SIGNAL", sev, 0.95 if sev == "CRITICAL" else 0.80))
        elif sample.dns_rtt_ms is not None and sample.dns_rtt_ms >= 500.0:
            triggers.append(("DNS_FAILURE_SIGNAL", "HIGH", 0.82))

        # 2. Total Connectivity Loss / Node Down
        if (
            sample.internet_reachable is False
            or sample.operational_state == "DOWN"
            or (sample.packet_loss_pct is not None and sample.packet_loss_pct >= 50.0)
        ):
            triggers.append(("TOTAL_CONNECTIVITY_LOSS", "CRITICAL", 0.98))

        # 3. Default Gateway Unreachable / Loss
        if sample.gateway_loss_pct is not None and sample.gateway_loss_pct >= 25.0:
            triggers.append(("GATEWAY_UNREACHABLE", "CRITICAL", 0.94))

        # 4. Link Saturation / Congestion
        if sample.link_utilization_pct is not None and sample.link_utilization_pct >= 88.0:
            score = min(1.0, 0.72 + (sample.link_utilization_pct - 88.0) / 40.0)
            sev = "CRITICAL" if sample.link_utilization_pct >= 96.0 else "HIGH"
            triggers.append(("LINK_SATURATION", sev, round(score, 3)))

        # 5. Elevated Packet Loss (10%..50%, below total outage)
        if sample.packet_loss_pct is not None and 10.0 <= sample.packet_loss_pct < 50.0:
            sev = "CRITICAL" if sample.packet_loss_pct >= 30.0 else "HIGH"
            score = min(0.95, 0.68 + sample.packet_loss_pct / 100.0)
            triggers.append(("PACKET_LOSS_ELEVATED", sev, round(score, 3)))

        # 6. Severe Latency Spike (>= 250 ms OR >= 5x baseline median when N >= 5)
        if sample.latency_avg_ms is not None:
            med_lat = baseline.medians.get("latency_avg_ms")
            if sample.latency_avg_ms >= 250.0 or (
                baseline.sample_count >= 5
                and med_lat is not None
                and sample.latency_avg_ms >= max(40.0, 5.0 * max(med_lat, 1.0))
            ):
                sev = "CRITICAL" if sample.latency_avg_ms >= 400.0 else "HIGH"
                score = min(0.95, 0.72 + min(0.23, sample.latency_avg_ms / 1500.0))
                triggers.append(("SEVERE_LATENCY_SPIKE", sev, round(score, 3)))

        # 7. Host Resource Exhaustion (REAL_AGENT CPU/Memory >= 95% sustained >= 3 samples)
        if sample.source_type == "REAL_AGENT" and (
            (sample.cpu_pct is not None and sample.cpu_pct >= 95.0)
            or (sample.memory_pct is not None and sample.memory_pct >= 95.0)
        ):
            state.host_resource_streak += 1
            if state.host_resource_streak >= HOST_RESOURCE_CONFIRMATION_HITS:
                triggers.append(("HOST_RESOURCE_EXHAUSTION", "HIGH", 0.80))
        else:
            state.host_resource_streak = 0

        return triggers

    # ------------------------------------------------------------------
    # Tier B — Robust MAD / Z-Score Detection (Continuous, N >= 8)
    # ------------------------------------------------------------------

    def _evaluate_zscore(
        self,
        zscores: dict[str, float],
        baseline: EntityBaselineSummary,
    ) -> tuple[str, SeverityLevel, float] | None:
        if baseline.sample_count < ZSCORE_MIN_SAMPLES or not zscores:
            return None

        z_thresh, _ = SENSITIVITY_CONFIG[self._sensitivity]
        # Focus on positive degradation spikes (higher latency/jitter/loss/util/cpu/mem/dns)
        positive_z = {k: v for k, v in zscores.items() if v >= z_thresh}
        if not positive_z:
            return None

        top_feat = max(positive_z, key=lambda k: positive_z[k])
        max_z = positive_z[top_feat]

        anomaly_type_map = {
            "latency_avg_ms": "LATENCY_ANOMALY",
            "jitter_ms": "JITTER_ANOMALY",
            "packet_loss_pct": "PACKET_LOSS_ANOMALY",
            "gateway_rtt_ms": "GATEWAY_LATENCY_ANOMALY",
            "gateway_loss_pct": "GATEWAY_LOSS_ANOMALY",
            "dns_rtt_ms": "DNS_LATENCY_ANOMALY",
            "dns_failure_flag": "DNS_FAILURE_SIGNAL",
            "link_utilization_pct": "THROUGHPUT_UTILIZATION_ANOMALY",
            "cpu_pct": "CPU_ANOMALY",
            "memory_pct": "MEMORY_ANOMALY",
        }
        anomaly_type = anomaly_type_map.get(top_feat, "STATISTICAL_ANOMALY")
        score = round(min(0.95, 0.45 + min(0.50, (max_z - z_thresh) * 0.08 + 0.12)), 3)

        if max_z >= z_thresh + 3.0 or len(positive_z) >= 3:
            severity: SeverityLevel = "HIGH"
        elif max_z >= z_thresh + 0.8:
            severity = "MEDIUM"
        else:
            severity = "LOW"

        return anomaly_type, severity, score

    # ------------------------------------------------------------------
    # Tier C — Optional Lazy IsolationForest (N >= 20, Semaphore(1))
    # ------------------------------------------------------------------

    def _fit_isolation_model_sync(
        self,
        healthy_vectors: list[dict[str, float | None]],
        baseline: EntityBaselineSummary,
    ) -> _CachedIsolationModel | None:
        _, contamination = SENSITIVITY_CONFIG[self._sensitivity]
        model = self._if_factory(contamination)
        if model is None:
            return None

        active_features = tuple(
            f for f in NUMERIC_FEATURE_NAMES if f in baseline.medians
        )
        if not active_features:
            return None

        matrix: list[list[float]] = []
        for vec in healthy_vectors:
            row: list[float] = []
            for f in active_features:
                v = vec.get(f)
                row.append(float(v) if v is not None else baseline.medians[f])
            matrix.append(row)

        model.fit(matrix)
        return _CachedIsolationModel(
            model=model,
            feature_names=active_features,
            medians=dict(baseline.medians),
            fitted_at_monotonic=time.monotonic(),
            sample_count=len(matrix),
        )

    def _score_with_isolation_model(
        self,
        cached: _CachedIsolationModel,
        features: dict[str, float | None],
        zscores: dict[str, float],
    ) -> tuple[str, SeverityLevel, float] | None:
        row: list[float] = []
        for f in cached.feature_names:
            v = features.get(f)
            row.append(float(v) if v is not None else cached.medians[f])
        preds = cached.model.predict([row])
        is_outlier = int(preds[0]) == -1
        if not is_outlier:
            return None

        # Normalize decision_function (lower/negative = more anomalous) into [0.55, 0.98]
        raw_df = float(cached.model.decision_function([row])[0])
        norm_score = round(max(0.55, min(0.98, 0.65 - raw_df * 1.5)), 3)
        severity: SeverityLevel = (
            "CRITICAL" if norm_score >= 0.85 else ("HIGH" if norm_score >= 0.72 else "MEDIUM")
        )
        # Name anomaly by strongest positive feature attribution if available
        top_pos = max(zscores.items(), key=lambda kv: kv[1], default=None)
        if top_pos is not None and top_pos[1] >= 1.5:
            anomaly_type = f"MULTIVARIATE_{top_pos[0].upper()}"[:64]
        else:
            anomaly_type = "MULTIVARIATE_ANOMALY"
        return anomaly_type, severity, norm_score

    # ------------------------------------------------------------------
    # Deduplication, Persistence Confirmation & Auto-Recovery
    # ------------------------------------------------------------------

    def _record_and_emit(
        self,
        *,
        sample: TelemetrySample,
        state: _EntityState,
        baseline: EntityBaselineSummary,
        features: dict[str, float | None],
        zscores: dict[str, float],
        anomaly_type: str,
        severity: SeverityLevel,
        score: float,
        method: DetectorMethodName,
        require_confirmation: bool,
    ) -> DetectionFinding | None:
        family = _persistence_family(anomaly_type)
        hits = state.consecutive_hits.get(family, 0) + 1
        state.consecutive_hits[family] = hits
        state.healthy_streak_by_type[anomaly_type] = 0

        if require_confirmation and hits < PERSISTENCE_CONFIRMATION_HITS:
            return None

        akey: AnomalyKey = (sample.source_type, sample.session_id, sample.device_id, anomaly_type)
        prev = self._active_anomalies.get(akey)
        deduplicated = False
        if prev is not None:
            elapsed_sec = abs((sample.recorded_at - prev.last_emitted_at).total_seconds())
            sample_gap = state.total_samples - prev.last_emitted_sample_idx
            within_cooldown = (
                elapsed_sec < DEDUP_COOLDOWN_SECONDS and sample_gap < DEDUP_COOLDOWN_SAMPLES
            )
            escalated = _SEVERITY_RANK[severity] > _SEVERITY_RANK[prev.severity]
            if within_cooldown and not escalated:
                deduplicated = True

        self._active_anomalies[akey] = _ActiveAnomalyState(
            last_emitted_at=sample.recorded_at,
            last_emitted_sample_idx=state.total_samples,
            severity=severity,
            anomaly_score=score,
        )

        observed_snapshot: dict[str, Any] = {
            k: v for k, v in features.items() if v is not None
        }
        if sample.dns_rcode is not None:
            observed_snapshot["dns_rcode"] = sample.dns_rcode
        if sample.operational_state is not None:
            observed_snapshot["operational_state"] = sample.operational_state

        return DetectionFinding(
            source_type=sample.source_type,
            session_id=sample.session_id,
            device_id=sample.device_id,
            anomaly_type=anomaly_type,
            severity=severity,
            detector_method=method,
            anomaly_score=score,
            baseline_snapshot={
                "sample_count": baseline.sample_count,
                "cold_start_active": baseline.cold_start_active,
                "medians": baseline.medians,
                "mads": baseline.mads,
            },
            observed_snapshot=observed_snapshot,
            feature_contributions=zscores,
            detected_at=sample.recorded_at,
            metric_id=sample.metric_id,
            deduplicated=deduplicated,
            consecutive_hits=hits,
        )

    def _update_recovery_streaks(
        self,
        sample: TelemetrySample,
        state: _EntityState,
        triggered_types: set[str],
    ) -> list[str]:
        """Reset miss streaks and emit auto-resolved keys after >= 3 healthy samples."""
        resolved: list[str] = []
        triggered_families = {_persistence_family(t) for t in triggered_types}
        for fam in list(state.consecutive_hits.keys()):
            if fam not in triggered_families:
                state.consecutive_hits[fam] = 0

        for akey in [
            k
            for k in self._active_anomalies
            if k[0] == sample.source_type
            and k[1] == sample.session_id
            and k[2] == sample.device_id
        ]:
            atype = akey[3]
            if atype in triggered_types or _persistence_family(atype) in triggered_families:
                state.healthy_streak_by_type[atype] = 0
            else:
                streak = state.healthy_streak_by_type.get(atype, 0) + 1
                state.healthy_streak_by_type[atype] = streak
                if streak >= RECOVERY_HEALTHY_STREAK:
                    self._active_anomalies.pop(akey, None)
                    state.healthy_streak_by_type.pop(atype, None)
                    resolved.append(f"{sample.device_id}:{atype}")
        return resolved

    # ------------------------------------------------------------------
    # Public Synchronous (Inline Tier A/B) & Async (Full Tier A/B/C) APIs
    # ------------------------------------------------------------------

    def evaluate_sample_inline(
        self,
        sample: TelemetrySample,
        *,
        _defer_recovery: bool = False,
        _defer_baseline_update: bool = False,
    ) -> tuple[list[DetectionFinding], list[str], set[DetectorMethodName]]:
        """Fast inline Tier A (Rules) + Tier B (MAD/Z-Score) evaluation (<= 5 ms)."""
        # Validate finiteness before mutating any entity state (M61-F03)
        features = extract_feature_dict(sample)

        ekey: EntityKey = (sample.source_type, sample.session_id, sample.device_id)
        state = self._get_or_create_entity(ekey)
        state.total_samples += 1

        baseline = _compute_baseline(state.healthy_vectors)
        zscores = _compute_feature_zscores(features, baseline)

        findings: list[DetectionFinding] = []
        triggered_types: set[str] = set()
        methods_used: set[DetectorMethodName] = set()

        # Tier A: Hard-failure rules (no confirmation lag required)
        for atype, sev, score in self._evaluate_rules(sample, state, baseline):
            triggered_types.add(atype)
            methods_used.add("RULE_THRESHOLD")
            finding = self._record_and_emit(
                sample=sample,
                state=state,
                baseline=baseline,
                features=features,
                zscores=zscores,
                anomaly_type=atype,
                severity=sev,
                score=score,
                method="RULE_THRESHOLD",
                require_confirmation=False,
            )
            if finding is not None:
                findings.append(finding)

        # Tier B: Robust MAD/z-score (when N >= 8 and no hard rule already fired for same sample)
        if not triggered_types:
            z_hit = self._evaluate_zscore(zscores, baseline)
            if z_hit is not None:
                atype, sev, score = z_hit
                triggered_types.add(atype)
                methods_used.add("ZSCORE_FALLBACK")
                finding = self._record_and_emit(
                    sample=sample,
                    state=state,
                    baseline=baseline,
                    features=features,
                    zscores=zscores,
                    anomaly_type=atype,
                    severity=sev,
                    score=score,
                    method="ZSCORE_FALLBACK",
                    require_confirmation=True,
                )
                if finding is not None:
                    findings.append(finding)

        # Update healthy rolling baseline ONLY when no anomaly triggered (deferred in Tier C mode)
        if not _defer_baseline_update:
            has_severe = any(f.severity in {"HIGH", "CRITICAL"} for f in findings)
            if not has_severe and not triggered_types:
                state.healthy_vectors.append(features)
                state.healthy_samples_since_fit += 1

        resolved = (
            []
            if _defer_recovery
            else self._update_recovery_streaks(sample, state, triggered_types)
        )
        return findings, resolved, methods_used

    async def evaluate_batch(
        self,
        samples: Sequence[TelemetrySample],
        *,
        enable_ml: bool = True,
    ) -> DetectionBatchResult:
        """Evaluate batch with Tier A/B + optional serialized Tier C IsolationForest."""
        t0 = time.perf_counter()
        if not samples:
            raise ValueError("Cannot evaluate an empty telemetry batch without source/session.")

        source_type = samples[0].source_type
        session_id = samples[0].session_id
        for s in samples:
            if s.source_type != source_type or s.session_id != session_id:
                raise ValueError(
                    "All samples in a DetectionBatch must share identical source_type & session_id."
                )

        all_findings: list[DetectionFinding] = []
        all_resolved: list[str] = []
        methods_used: set[DetectorMethodName] = set()
        sklearn_available = False

        for sample in samples:
            # Validate finiteness before touching entity state (M61-F03)
            features = extract_feature_dict(sample)
            ekey: EntityKey = (sample.source_type, sample.session_id, sample.device_id)
            state = self._get_or_create_entity(ekey)
            baseline_before = _compute_baseline(state.healthy_vectors)
            zscores = _compute_feature_zscores(features, baseline_before)

            # Run Tier A/B inline first; defer recovery & baseline admission until Tier C finishes
            run_tier_c = enable_ml and not self._ml_backend_unavailable
            findings, _deferred, used = self.evaluate_sample_inline(
                sample,
                _defer_recovery=run_tier_c,
                _defer_baseline_update=run_tier_c,
            )
            methods_used.update(used)
            triggered_types: set[str] = {f.anomaly_type for f in findings}
            # Also track unconfirmed Tier B hit so Tier C baseline admission excludes it
            if not triggered_types and self._evaluate_zscore(zscores, baseline_before) is not None:
                z_unconfirmed = self._evaluate_zscore(zscores, baseline_before)
                if z_unconfirmed is not None:
                    triggered_types.add(z_unconfirmed[0])

            # Tier C: Optional lazy IsolationForest when N >= 20 and Tier A did not already fire
            has_rule_hit = any(f.detector_method == "RULE_THRESHOLD" for f in findings)
            if run_tier_c and not has_rule_hit and not baseline_before.cold_start_active:
                cached = self._get_valid_cached_model(ekey)
                needs_fit = (
                    cached is None or state.healthy_samples_since_fit >= MODEL_REFIT_INTERVAL
                )
                if needs_fit:
                    fitted = await run_serialized_ml_training(
                        self._fit_isolation_model_sync,
                        list(state.healthy_vectors),
                        baseline_before,
                    )
                    if fitted is not None:
                        sklearn_available = True
                        self._cache_put_model(ekey, fitted)
                        state.healthy_samples_since_fit = 0
                        cached = fitted
                    else:
                        # Memoize unavailable optional ML backend (M61-F04)
                        self._ml_backend_unavailable = True
                else:
                    sklearn_available = True

                if cached is not None:
                    if_hit = self._score_with_isolation_model(cached, features, zscores)
                    if if_hit is not None:
                        atype, sev, score = if_hit
                        triggered_types.add(atype)
                        methods_used.add("ISOLATION_FOREST")
                        ml_finding = self._record_and_emit(
                            sample=sample,
                            state=state,
                            baseline=baseline_before,
                            features=features,
                            zscores=zscores,
                            anomaly_type=atype,
                            severity=sev,
                            score=score,
                            method="ISOLATION_FOREST",
                            require_confirmation=True,
                        )
                        if ml_finding is not None:
                            # Prefer multivariate ML finding over redundant Tier B finding
                            findings = [
                                f for f in findings if f.detector_method != "ZSCORE_FALLBACK"
                            ]
                            findings.append(ml_finding)

            if run_tier_c:
                # Safe baseline admission AFTER Tier A/B/C all complete (M61-F07)
                has_severe = any(f.severity in {"HIGH", "CRITICAL"} for f in findings)
                if not has_severe and not triggered_types:
                    state.healthy_vectors.append(features)
                    state.healthy_samples_since_fit += 1
                all_resolved.extend(
                    self._update_recovery_streaks(sample, state, triggered_types)
                )
            else:
                all_resolved.extend(_deferred)

            all_findings.extend(findings)

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        return DetectionBatchResult(
            source_type=source_type,
            session_id=session_id,
            samples_evaluated=len(samples),
            findings=all_findings,
            resolved_anomaly_keys=all_resolved,
            detector_methods_used=sorted(methods_used),
            sklearn_available=sklearn_available,
            elapsed_ms=elapsed_ms,
        )
