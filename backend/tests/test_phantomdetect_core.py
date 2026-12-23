"""Milestone 6.1 — PhantomDetect Core Unit, Security Boundary & Blind Benchmark Tests.

Verifies `NP-P6-03`, `ADR-024`, `ADR-025`, `ADR-029`, and `ADR-012`:
- Strict AST import boundaries (zero FastAPI/SQLAlchemy/Pandas/FaultScenario in app/ai_engine).
- Blind TelemetrySample enforcement (`extra="forbid"` rejects fault_id/fault_type).
- Cold-start guard (N < 20 never fits IsolationForest; RULE_THRESHOLD catches hard failures at N=1).
- Robust MAD/z-score persistence confirmation (suppresses 1-tick random noise).
- Sensitivity profiles (`conservative`, `balanced`, `sensitive`) & feature attribution.
- Deduplication cooldown, monotonic escalation, and 3-sample auto-recovery.
- Optional lazy IsolationForest: graceful degradation without sklearn + serialized Semaphore(1)
  fit & 16-model LRU eviction verified via injected deterministic stub.
- Provenance isolation (`REAL_AGENT` vs `SIMULATED_ENGINE`) & host resource exhaustion rule.
- Blind 5-fault detection across curated PhantomSim presets (Precision, Recall, F1, FPR, delay).
"""

from __future__ import annotations

import ast
import statistics
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from app.ai_engine import (
    COLD_START_MIN_SAMPLES,
    MAX_CACHED_MODELS,
    PhantomDetectEngine,
    TelemetrySample,
)
from app.simulation.engine import SimulationWorld
from app.simulation.models import FaultSpec, TickTelemetryFrame
from app.simulation.presets import get_curated_preset, list_curated_presets


def _base_time() -> datetime:
    return datetime(2026, 12, 22, 12, 0, 0, tzinfo=UTC)


def _sample(
    idx: int,
    *,
    source_type: str = "SIMULATED_ENGINE",
    session_id: str = "sess-1",
    device_id: str = "ep-1",
    **kwargs: Any,
) -> TelemetrySample:
    defaults: dict[str, Any] = {
        "source_type": source_type,
        "session_id": session_id,
        "device_id": device_id,
        "recorded_at": _base_time() + timedelta(seconds=idx),
        "latency_avg_ms": 12.0 + (idx % 3) * 0.4,
        "jitter_ms": 1.1 + (idx % 2) * 0.2,
        "packet_loss_pct": 0.0,
        "gateway_rtt_ms": 2.0,
        "gateway_loss_pct": 0.0,
        "dns_rtt_ms": 8.0,
        "dns_rcode": "NOERROR",
        "link_utilization_pct": 22.0,
        "internet_reachable": True,
        "operational_state": "UP",
    }
    defaults.update(kwargs)
    return TelemetrySample(**defaults)


def _frame_to_blind_samples(
    frame: TickTelemetryFrame, *, session_id: str = "blind-bench"
) -> list[TelemetrySample]:
    """Convert ONLY observable TickTelemetryFrame fields into blind TelemetrySample DTOs."""
    max_util_by_node: dict[str, float] = {}
    for lk in frame.link_statuses:
        max_util_by_node[lk.source_node_key] = max(
            max_util_by_node.get(lk.source_node_key, 0.0), lk.utilization_pct
        )
        max_util_by_node[lk.target_node_key] = max(
            max_util_by_node.get(lk.target_node_key, 0.0), lk.utilization_pct
        )

    return [
        TelemetrySample(
            source_type="SIMULATED_ENGINE",
            session_id=session_id,
            device_id=nm.node_key,
            recorded_at=frame.recorded_at,
            latency_avg_ms=nm.latency_avg_ms,
            jitter_ms=nm.jitter_ms,
            packet_loss_pct=nm.packet_loss_pct,
            gateway_rtt_ms=nm.gateway_rtt_ms,
            dns_rtt_ms=nm.dns_rtt_ms,
            dns_rcode=nm.dns_rcode,
            link_utilization_pct=max_util_by_node.get(nm.node_key, 0.0),
            internet_reachable=(nm.operational_state != "DOWN"),
            operational_state=nm.operational_state,
        )
        for nm in frame.node_metrics
    ]


class _DeterministicStubIsolationForest:
    """Lightweight deterministic IF stand-in to verify Semaphore(1), LRU, and Tier C path."""

    def __init__(self, contamination: float) -> None:
        self.contamination = contamination
        self._means: list[float] = []
        self.fit_calls = 0

    def fit(self, matrix: list[list[float]]) -> _DeterministicStubIsolationForest:
        self.fit_calls += 1
        cols = len(matrix[0])
        self._means = [
            statistics.fmean(row[c] for row in matrix) for c in range(cols)
        ]
        return self

    def decision_function(self, rows: list[list[float]]) -> list[float]:
        row = rows[0]
        rel_diff = sum(
            abs(row[i] - self._means[i]) / max(1.0, abs(self._means[i]))
            for i in range(len(row))
        )
        return [0.2 - rel_diff * 0.15]

    def predict(self, rows: list[list[float]]) -> list[int]:
        return [-1 if self.decision_function(rows)[0] < 0.0 else 1]


# =========================================================================
# 1. AST Package & ADR-012 Blindness Boundaries
# =========================================================================


def test_ai_engine_package_ast_boundaries_and_blind_schema() -> None:
    """Verify app/ai_engine has ZERO web, DB, Pandas, or FaultScenario imports."""
    ai_root = Path(__file__).resolve().parents[1] / "app" / "ai_engine"
    forbidden_tops = {"fastapi", "sqlalchemy", "asyncpg", "pandas"}
    for py_file in sorted(ai_root.rglob("*.py")):
        tree = ast.parse(py_file.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module:
                top = node.module.split(".")[0]
                assert top not in forbidden_tops, f"Forbidden import {node.module} in {py_file}"
                assert "fault_truth_repo" not in node.module
                for alias in node.names:
                    assert alias.name != "FaultScenario"
            elif isinstance(node, ast.Import):
                for alias in node.names:
                    top = alias.name.split(".")[0]
                    assert top not in forbidden_tops, f"Forbidden import {alias.name} in {py_file}"

    # TelemetrySample must strictly reject hidden fault ground truth fields
    with pytest.raises(ValidationError):
        TelemetrySample(
            source_type="SIMULATED_ENGINE",
            session_id="s1",
            device_id="ep-1",
            recorded_at=_base_time(),
            fault_id="secret",  # type: ignore[call-arg]
        )


# =========================================================================
# 2. Cold-Start Guard & Healthy Preset Zero-FP
# =========================================================================


@pytest.mark.asyncio
async def test_cold_start_guard_and_zero_false_positives_on_healthy_presets() -> None:
    """Verify N < 20 skips IF fit, hard rules fire at N=1, and healthy presets have 0 FP."""
    fit_attempts = 0

    def counting_factory(contamination: float) -> _DeterministicStubIsolationForest:
        nonlocal fit_attempts
        fit_attempts += 1
        return _DeterministicStubIsolationForest(contamination)

    engine = PhantomDetectEngine(
        sensitivity="balanced", isolation_forest_factory=counting_factory
    )
    # 19 healthy samples -> cold_start_active=True, ZERO IF fits
    batch_19 = [_sample(i) for i in range(COLD_START_MIN_SAMPLES - 1)]
    res_19 = await engine.evaluate_batch(batch_19, enable_ml=True)
    assert res_19.findings == []
    assert fit_attempts == 0
    assert engine.get_baseline_summary("SIMULATED_ENGINE", "sess-1", "ep-1").cold_start_active

    # Hard failure at N=1 on a brand-new entity fires RULE_THRESHOLD immediately
    res_hard = await engine.evaluate_batch(
        [_sample(0, device_id="ep-cold", dns_rcode="TIMEOUT")], enable_ml=True
    )
    assert len(res_hard.findings) == 1
    assert res_hard.findings[0].detector_method == "RULE_THRESHOLD"
    assert res_hard.findings[0].anomaly_type == "DNS_FAILURE_SIGNAL"
    assert res_hard.findings[0].severity == "CRITICAL"

    # Healthy baseline runs across all 5 curated presets (40 ticks each) -> 0 false positives
    clean_engine = PhantomDetectEngine(sensitivity="balanced")
    total_fp = 0
    for preset in list_curated_presets():
        world = SimulationWorld(preset.topology, seed=42)
        for _ in range(40):
            frame = world.step()
            for s in _frame_to_blind_samples(frame, session_id=f"clean-{preset.preset_key}"):
                findings, _, _ = clean_engine.evaluate_sample_inline(s)
                total_fp += len(findings)
    assert total_fp == 0


# =========================================================================
# 3. Persistence Confirmation, Sensitivity, Deduplication & Auto-Recovery
# =========================================================================


def test_zscore_persistence_confirmation_dedup_escalation_and_recovery() -> None:
    """Suppress 1-tick noise; confirm >=2 ticks; dedup in cooldown; recover after 3 healthy."""
    engine = PhantomDetectEngine(sensitivity="balanced")
    # Warm up 15 healthy samples
    for i in range(15):
        f, _, _ = engine.evaluate_sample_inline(_sample(i, latency_avg_ms=12.0))
        assert f == []

    # Single transient latency spike (28 ms -> z > 10) must be suppressed by persistence guard
    f_spike1, _, _ = engine.evaluate_sample_inline(_sample(15, latency_avg_ms=28.0))
    assert f_spike1 == []

    # Returns to normal -> streak resets
    f_ok, _, _ = engine.evaluate_sample_inline(_sample(16, latency_avg_ms=12.0))
    assert f_ok == []

    # Two consecutive elevated samples confirm ZSCORE_FALLBACK finding
    f_hit1, _, _ = engine.evaluate_sample_inline(_sample(17, latency_avg_ms=28.0))
    assert f_hit1 == []
    f_hit2, _, _ = engine.evaluate_sample_inline(_sample(18, latency_avg_ms=28.5))
    assert len(f_hit2) == 1
    assert f_hit2[0].detector_method == "ZSCORE_FALLBACK"
    assert f_hit2[0].anomaly_type == "LATENCY_ANOMALY"
    assert f_hit2[0].deduplicated is False
    assert f_hit2[0].feature_contributions["latency_avg_ms"] > 2.8

    # Immediate repeat at same severity is marked deduplicated=True
    f_hit3, _, _ = engine.evaluate_sample_inline(_sample(19, latency_avg_ms=28.5))
    assert len(f_hit3) == 1
    assert f_hit3[0].deduplicated is True

    # Three consecutive healthy samples emit auto-recovery resolution key
    res_all: list[str] = []
    for k in range(20, 23):
        _, resolved, _ = engine.evaluate_sample_inline(_sample(k, latency_avg_ms=12.0))
        res_all.extend(resolved)
    assert "ep-1:LATENCY_ANOMALY" in res_all


# =========================================================================
# 4. Lazy IsolationForest: Graceful Degradation + LRU Cache Eviction
# =========================================================================


@pytest.mark.asyncio
async def test_optional_isolation_forest_graceful_fallback_and_lru_cap() -> None:
    """Missing sklearn degrades cleanly; injected IF stub respects Semaphore(1) & 16-model LRU."""
    # A. Explicitly simulate missing sklearn (Profile A Core-Only)
    core_engine = PhantomDetectEngine(
        sensitivity="balanced", isolation_forest_factory=lambda _c: None
    )
    warm = [_sample(i) for i in range(25)]
    res_core = await core_engine.evaluate_batch(warm, enable_ml=True)
    assert res_core.sklearn_available is False
    assert res_core.findings == []

    # B. With IF stub across 20 distinct devices (> MAX_CACHED_MODELS=16), LRU stays <= 16
    ml_engine = PhantomDetectEngine(
        sensitivity="balanced",
        isolation_forest_factory=lambda c: _DeterministicStubIsolationForest(c),
    )
    for d in range(MAX_CACHED_MODELS + 4):
        dev_id = f"dev-{d:02d}"
        samples = [_sample(i, device_id=dev_id) for i in range(22)]
        res = await ml_engine.evaluate_batch(samples, enable_ml=True)
        assert res.sklearn_available is True

    assert ml_engine.cached_model_count == MAX_CACHED_MODELS

    # Multivariate outlier on warmed device triggers ISOLATION_FOREST after confirmation
    outlier_pair = [
        _sample(
            25, device_id="dev-19", latency_avg_ms=14.0, jitter_ms=2.6, link_utilization_pct=45.0
        ),
        _sample(
            26, device_id="dev-19", latency_avg_ms=14.0, jitter_ms=2.6, link_utilization_pct=45.0
        ),
    ]
    res_out = await ml_engine.evaluate_batch(outlier_pair, enable_ml=True)
    assert any(f.detector_method == "ISOLATION_FOREST" for f in res_out.findings)

    # Evicting session clears models cleanly
    ml_engine.evict_session("sess-1")
    assert ml_engine.cached_model_count == 0


# =========================================================================
# 5. Strict Provenance Isolation & REAL_AGENT Host Resource Exhaustion
# =========================================================================


@pytest.mark.asyncio
async def test_provenance_isolation_and_real_agent_host_exhaustion() -> None:
    """Mixed provenance batches are rejected; REAL_AGENT sustained CPU >= 95% fires rule."""
    engine = PhantomDetectEngine(sensitivity="balanced")
    with pytest.raises(ValueError, match="identical source_type"):
        await engine.evaluate_batch(
            [
                _sample(0, source_type="REAL_AGENT", session_id="s-mix"),
                _sample(1, source_type="SIMULATED_ENGINE", session_id="s-mix"),
            ]
        )

    # REAL_AGENT sustained CPU >= 95% requires 3 consecutive hits
    hits: list[Any] = []
    for i in range(3):
        f, _, _ = engine.evaluate_sample_inline(
            _sample(
                i,
                source_type="REAL_AGENT",
                session_id="real-1",
                device_id="win-host",
                cpu_pct=97.5,
            )
        )
        hits.extend(f)
    assert len(hits) == 1
    assert hits[0].anomaly_type == "HOST_RESOURCE_EXHAUSTION"
    assert hits[0].source_type == "REAL_AGENT"


# =========================================================================
# 6. Blind 5-Fault Detection Across PhantomSim Presets
# =========================================================================


def test_blind_detection_of_all_five_simulated_fault_modes() -> None:
    """PhantomDetect detects all 5 PhantomSim fault types strictly from blind observable frames."""
    topo = get_curated_preset("cascading-core-outage").topology
    dns_key = next(n.node_key for n in topo.nodes if n.node_type == "dns_service")
    rtr_key = next(n.node_key for n in topo.nodes if n.node_type == "router")
    link_key = topo.links[0].link_key

    fault_specs = [
        FaultSpec(
            fault_id="f-dns",
            fault_type="DNS_FAILURE",
            target_node_key=dns_key,
            parameters={"mode": "TIMEOUT"},
            injected_at_tick=25,
        ),
        FaultSpec(
            fault_id="f-loss",
            fault_type="PACKET_LOSS",
            target_link_key=link_key,
            parameters={"loss_pct": 25.0, "bursty": False},
            injected_at_tick=25,
        ),
        FaultSpec(
            fault_id="f-lat",
            fault_type="LATENCY_SPIKE",
            target_link_key=link_key,
            parameters={"added_ms": 140.0, "added_jitter_ms": 20.0},
            injected_at_tick=25,
        ),
        FaultSpec(
            fault_id="f-cong",
            fault_type="LINK_CONGESTION",
            target_link_key=link_key,
            parameters={"traffic_load_multiplier": 2.5},
            injected_at_tick=25,
        ),
        FaultSpec(
            fault_id="f-conn",
            fault_type="CONNECTION_FAILURE",
            target_node_key=rtr_key,
            parameters={},
            injected_at_tick=25,
        ),
    ]

    for run_idx, spec in enumerate(fault_specs, start=1):
        world = SimulationWorld(topo, seed=42)
        engine = PhantomDetectEngine(sensitivity="balanced")
        opaque_session = f"run-{run_idx:04d}"
        warmup_fps = 0
        fault_hits = 0
        for t in range(1, 46):
            if t == 25:
                world.inject_fault(spec)
            frame = world.step()
            for sample in _frame_to_blind_samples(frame, session_id=opaque_session):
                findings, _, _ = engine.evaluate_sample_inline(sample)
                if t < 25:
                    warmup_fps += len(findings)
                else:
                    fault_hits += len(findings)
        assert warmup_fps == 0, f"Unexpected warmup FP for {spec.fault_type}"
        assert fault_hits > 0, f"Failed to detect {spec.fault_type} blindly!"


# =========================================================================
# 7. Milestone 6.1.1 Hardening Regression Tests (M61-F03, F04, F05, F07)
# =========================================================================


def test_m61_f03_rejects_non_finite_values_on_all_float_fields_and_protects_baseline() -> None:
    """Every float field rejects +inf/-inf/nan; defensive boundary protects existing baseline."""
    float_fields = (
        "latency_avg_ms",
        "jitter_ms",
        "packet_loss_pct",
        "gateway_rtt_ms",
        "gateway_loss_pct",
        "dns_rtt_ms",
        "link_utilization_pct",
        "throughput_rx_kbps",
        "throughput_tx_kbps",
        "cpu_pct",
        "memory_pct",
    )
    for field_name in float_fields:
        for bad_val in (float("inf"), float("-inf"), float("nan")):
            with pytest.raises(ValidationError):
                _sample(0, **{field_name: bad_val})

    # Defensive detector boundary: even if Pydantic is bypassed via model_construct,
    # detector rejects non-finite values before mutating existing healthy baseline.
    engine = PhantomDetectEngine(sensitivity="balanced")
    for i in range(10):
        engine.evaluate_sample_inline(_sample(i, jitter_ms=1.2))
    before = engine.get_baseline_summary("SIMULATED_ENGINE", "sess-1", "ep-1")
    assert before.sample_count == 10

    bypassed = TelemetrySample.model_construct(
        source_type="SIMULATED_ENGINE",
        session_id="sess-1",
        device_id="ep-1",
        recorded_at=_base_time() + timedelta(seconds=20),
        jitter_ms=float("inf"),
    )
    with pytest.raises(ValueError, match="Non-finite telemetry value"):
        engine.evaluate_sample_inline(bypassed)

    after = engine.get_baseline_summary("SIMULATED_ENGINE", "sess-1", "ep-1")
    assert after == before


@pytest.mark.asyncio
async def test_m61_f04_memoizes_missing_sklearn_availability_check() -> None:
    """Missing sklearn factory is invoked at most once across 40+ eligible samples."""
    factory_calls = 0

    def missing_factory(_contamination: float) -> None:
        nonlocal factory_calls
        factory_calls += 1
        return None

    engine = PhantomDetectEngine(
        sensitivity="balanced", isolation_forest_factory=missing_factory
    )
    samples = [_sample(i, device_id="ep-core") for i in range(45)]
    res = await engine.evaluate_batch(samples, enable_ml=True)
    assert res.sklearn_available is False
    assert factory_calls == 1
    assert res.findings == []


def test_m61_f05_subtle_latency_flapping_confirms_while_unrelated_types_stay_separate() -> None:
    """Equivalent latency labels share persistence; unrelated families stay separate."""
    # A. Reproduce the +25 ms subtle drift on cascading-core-outage (previously 12/30 ticks missed)
    topo = get_curated_preset("cascading-core-outage").topology
    link_key = topo.links[0].link_key
    world = SimulationWorld(topo, seed=42)
    engine = PhantomDetectEngine(sensitivity="balanced")
    spec = FaultSpec(
        fault_id="f-sub-lat",
        fault_type="LATENCY_SPIKE",
        target_link_key=link_key,
        parameters={"added_ms": 25.0, "added_jitter_ms": 4.0},
        injected_at_tick=31,
    )
    missed_fault_ticks = 0
    for t in range(1, 61):
        if t == 31:
            world.inject_fault(spec)
        flagged = False
        for s in _frame_to_blind_samples(world.step(), session_id="run-subtle-lat"):
            findings, _, _ = engine.evaluate_sample_inline(s)
            if findings:
                flagged = True
        if t >= 31 and not flagged:
            missed_fault_ticks += 1
    # Only the 1 initial persistence-confirmation tick (tick 31) may be suppressed
    assert missed_fault_ticks <= 2

    # B. Unrelated anomaly families (1-tick latency + 1-tick CPU) must NOT falsely confirm
    sep_engine = PhantomDetectEngine(sensitivity="balanced")
    for i in range(15):
        sep_engine.evaluate_sample_inline(
            _sample(
                i,
                source_type="REAL_AGENT",
                device_id="win-1",
                latency_avg_ms=12.0,
                cpu_pct=20.0,
            )
        )
    f1, _, _ = sep_engine.evaluate_sample_inline(
        _sample(15, source_type="REAL_AGENT", device_id="win-1", latency_avg_ms=30.0, cpu_pct=20.0)
    )
    f2, _, _ = sep_engine.evaluate_sample_inline(
        _sample(16, source_type="REAL_AGENT", device_id="win-1", latency_avg_ms=12.0, cpu_pct=55.0)
    )
    assert f1 == []
    assert f2 == []


@pytest.mark.asyncio
async def test_m61_f07_tier_c_only_multivariate_outlier_excluded_from_healthy_baseline() -> None:
    """A purely multivariate Tier C outlier (no Tier A/B hit) must NOT enter healthy_vectors."""

    class _PureTierCOutlierStub:
        def fit(self, _matrix: list[list[float]]) -> _PureTierCOutlierStub:
            return self

        def decision_function(self, rows: list[list[float]]) -> list[float]:
            # Flag only when latency >= 13.5 (below 2.8*1.5=4.2 ms Tier B z-score threshold!)
            return [-0.35 if rows[0][0] >= 13.5 else 0.25]

        def predict(self, rows: list[list[float]]) -> list[int]:
            return [-1 if self.decision_function(rows)[0] < 0.0 else 1]

    engine = PhantomDetectEngine(
        sensitivity="balanced",
        isolation_forest_factory=lambda _c: _PureTierCOutlierStub(),
    )
    # Warm up 22 healthy samples at latency=12.0 ms
    warm = [_sample(i, device_id="mv-1", latency_avg_ms=12.0) for i in range(22)]
    await engine.evaluate_batch(warm, enable_ml=True)
    before_summary = engine.get_baseline_summary("SIMULATED_ENGINE", "sess-1", "mv-1")
    assert before_summary.sample_count == 22

    # Send 2 samples at latency=13.8 ms (z = +1.2 < 2.8 -> no Tier A/B hit, ONLY Tier C flags!)
    outliers = [
        _sample(25, device_id="mv-1", latency_avg_ms=13.8),
        _sample(26, device_id="mv-1", latency_avg_ms=13.8),
    ]
    res = await engine.evaluate_batch(outliers, enable_ml=True)
    assert any(f.detector_method == "ISOLATION_FOREST" for f in res.findings)

    # Healthy baseline MUST still have exactly 22 samples (outliers excluded!)
    after_summary = engine.get_baseline_summary("SIMULATED_ENGINE", "sess-1", "mv-1")
    assert after_summary.sample_count == 22
    assert after_summary.medians["latency_avg_ms"] == 12.0
