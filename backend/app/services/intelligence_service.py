"""Intelligence orchestration service connecting PhantomDetect, PhantomAI, and PostgreSQL 16.

Strictly enforces:
- ADR-012 blind ground-truth isolation (ZERO imports of FaultScenario or FaultTruthRepository).
- Strict REAL_AGENT vs. SIMULATED_ENGINE provenance separation.
- Operator ownership & Demo Sandbox 403 isolation.
- Bounded in-memory detector state (32-session LRU cache) and M61-F06 freshness guard.
- Zero database schema changes (reuses 0001_initial_schema tables).
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
from collections import OrderedDict
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any, Literal, cast
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai_engine import (
    BlastRadiusGraph,
    ChatTurn,
    ConfidenceBreakdown,
    DetectionFinding,
    DeterministicRCAEngine,
    DiagnosticEvidenceBundle,
    EvidenceItem,
    GroundedGeminiAdapter,
    LazyGeminiClientProvider,
    PhantomDetectEngine,
    RootCauseHypothesis,
    SensitivityProfile,
    StaticTopologyLink,
    StaticTopologyNode,
    StaticTopologySnapshot,
    TelemetrySample,
)
from app.core.config import get_settings
from app.core.errors import AuthorizationError, NetPhantomError, NotFoundError
from app.core.rbac import ActorPrincipal
from app.models.diagnostic import (
    AIExplanation,
    Anomaly,
    ChatMessage,
    DiagnosticEvidence,
    Incident,
)
from app.models.enums import (
    AIGenerationMode,
    AuditActorType,
    DataSourceType,
    DetectorMethod,
    RootCauseCategory,
    Severity,
    WorkflowStatus,
)
from app.models.telemetry import MonitoringSession, NetworkMetric
from app.realtime.event_bus import RealtimeEventBus
from app.repositories.audit_repo import AuditRepository
from app.repositories.diagnostic_repo import DiagnosticRepository
from app.repositories.simulation_repo import SimulationRepository
from app.schemas.diagnostic import (
    AnalyzeRunRequest,
    AnalyzeRunResponse,
    AnomalyDetailResponse,
    AnomalyListResponse,
    AnomalySummaryResponse,
    ChatAskRequest,
    ChatAskResponse,
    ChatHistoryResponse,
    ChatMessageResponse,
    DetectRunRequest,
    DetectRunResponse,
    EvidenceItemResponse,
    EvidenceListResponse,
    ExplainIncidentRequest,
    ExplanationListResponse,
    ExplanationResponse,
    IncidentDetailResponse,
    IncidentListResponse,
    IncidentStatusUpdateRequest,
    IncidentSummaryResponse,
)

MAX_DETECTOR_SESSIONS = 32
MAX_LIVE_STALENESS_SECONDS = 300.0
MAX_LIVE_FUTURE_SKEW_SECONDS = 120.0
MAX_CHAT_MESSAGES_PER_INCIDENT = 50

logger = logging.getLogger("netphantom.intelligence")

_detector_cache: OrderedDict[UUID, PhantomDetectEngine] = OrderedDict()


def evict_session_detector(session_id: UUID) -> None:
    """Evict a session's in-memory PhantomDetect state (called on STOP/RESET or tests)."""
    _detector_cache.pop(session_id, None)


def clear_detector_cache() -> None:
    """Clear all cached in-memory PhantomDetect instances (used in tests)."""
    _detector_cache.clear()


def _get_or_create_detector(
    session_id: UUID, *, sensitivity: SensitivityProfile = "balanced"
) -> PhantomDetectEngine:
    engine = _detector_cache.get(session_id)
    if engine is not None:
        _detector_cache.move_to_end(session_id)
        return engine
    engine = PhantomDetectEngine(sensitivity=sensitivity)
    _detector_cache[session_id] = engine
    while len(_detector_cache) > MAX_DETECTOR_SESSIONS:
        _detector_cache.popitem(last=False)
    return engine


def _safe_float(
    val: Any, *, min_val: float | None = None, max_val: float | None = None
) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    if min_val is not None and num < min_val:
        return None
    if max_val is not None and num > max_val:
        return None
    return num


def _normalize_dt(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _metric_to_telemetry_sample(
    metric: NetworkMetric,
    *,
    device_key: str,
) -> TelemetrySample:
    details = metric.probe_details if isinstance(metric.probe_details, dict) else {}
    raw_state = details.get("operational_state")
    op_state: Literal["UP", "DEGRADED", "DOWN"] | None = None
    if raw_state in {"UP", "DEGRADED", "DOWN"}:
        op_state = cast(Literal["UP", "DEGRADED", "DOWN"], raw_state)

    return TelemetrySample(
        source_type=metric.source_type.value,
        session_id=str(metric.session_id),
        device_id=device_key[:64],
        recorded_at=_normalize_dt(metric.recorded_at),
        metric_id=metric.id,
        latency_avg_ms=_safe_float(metric.latency_avg_ms, min_val=0.0),
        jitter_ms=_safe_float(metric.jitter_ms, min_val=0.0),
        packet_loss_pct=_safe_float(metric.packet_loss_pct, min_val=0.0, max_val=100.0),
        gateway_rtt_ms=_safe_float(metric.gateway_rtt_ms, min_val=0.0),
        gateway_loss_pct=_safe_float(metric.gateway_loss_pct, min_val=0.0, max_val=100.0),
        dns_rtt_ms=_safe_float(metric.dns_rtt_ms, min_val=0.0),
        dns_rcode=str(metric.dns_rcode)[:32] if metric.dns_rcode is not None else None,
        link_utilization_pct=_safe_float(
            metric.link_utilization_pct, min_val=0.0, max_val=100.0
        ),
        throughput_rx_kbps=_safe_float(metric.throughput_rx_kbps, min_val=0.0),
        throughput_tx_kbps=_safe_float(metric.throughput_tx_kbps, min_val=0.0),
        cpu_pct=_safe_float(details.get("cpu_pct"), min_val=0.0, max_val=100.0),
        memory_pct=_safe_float(details.get("memory_pct"), min_val=0.0, max_val=100.0),
        internet_reachable=metric.internet_reachable,
        operational_state=op_state,
    )


def _anomaly_row_to_finding(row: Anomaly, *, device_key: str) -> DetectionFinding:
    fc_raw = row.feature_contributions if isinstance(row.feature_contributions, dict) else {}
    fc_clean: dict[str, float] = {}
    for k, v in fc_raw.items():
        fv = _safe_float(v)
        if fv is not None:
            fc_clean[str(k)] = fv
    return DetectionFinding(
        source_type=row.source_type.value,
        session_id=str(row.session_id),
        device_id=device_key[:64],
        anomaly_type=row.anomaly_type,
        severity=row.severity.value,
        detector_method=row.detector_method.value,
        anomaly_score=max(0.0, min(1.0, float(row.anomaly_score))),
        baseline_snapshot=dict(row.baseline_snapshot or {}),
        observed_snapshot=dict(row.observed_snapshot or {}),
        feature_contributions=fc_clean,
        detected_at=_normalize_dt(row.detected_at),
    )


def _build_gemini_adapter() -> GroundedGeminiAdapter:
    settings = get_settings()
    provider = LazyGeminiClientProvider(
        api_key=settings.gemini_api_key.get_secret_value(),
        model=settings.gemini_model,
        timeout_seconds=float(settings.gemini_timeout_seconds),
        max_concurrent=settings.gemini_max_concurrent_requests,
    )
    return GroundedGeminiAdapter(provider)


class IntelligenceService:
    """Orchestrates PhantomDetect, PhantomAI, persistence, and realtime diagnostic events."""

    def __init__(self, session: AsyncSession, bus: RealtimeEventBus) -> None:
        self._session = session
        self._bus = bus
        self._repo = DiagnosticRepository(session)
        self._sim_repo = SimulationRepository(session)
        self._audit = AuditRepository(session)
        self._rca = DeterministicRCAEngine()
        self._pending_events: list[tuple[str, DataSourceType, UUID, dict[str, Any]]] = []

    # ------------------------------------------------------------------
    # Authorization & Provenance Isolation Guards
    # ------------------------------------------------------------------

    def _assert_source_allowed(
        self, principal: ActorPrincipal, source_type: DataSourceType | None
    ) -> None:
        if principal.is_demo and source_type == DataSourceType.REAL_AGENT:
            raise AuthorizationError(
                "Demo Sandbox viewers cannot access REAL_AGENT diagnostic records."
            )

    def _assert_session_access(
        self, principal: ActorPrincipal, mon_session: MonitoringSession
    ) -> None:
        if principal.is_demo:
            if (
                mon_session.source_type != DataSourceType.SIMULATED_ENGINE
                or not mon_session.is_demo_sandbox
            ):
                raise AuthorizationError(
                    "Demo Sandbox viewers can only access Demo Sandbox simulation diagnostics."
                )
            return
        if principal.is_admin:
            return
        if mon_session.is_demo_sandbox or mon_session.created_by_user_id != principal.user_id:
            raise AuthorizationError(
                "You do not have permission to access this diagnostic session."
            )

    async def _require_accessible_session(
        self, principal: ActorPrincipal, session_id: UUID
    ) -> MonitoringSession:
        mon_session = await self._repo.get_monitoring_session(session_id)
        if mon_session is None:
            raise NotFoundError(f"Monitoring session '{session_id}' was not found.")
        self._assert_session_access(principal, mon_session)
        return mon_session

    async def _require_accessible_incident(
        self, principal: ActorPrincipal, incident_id: UUID
    ) -> tuple[Incident, MonitoringSession]:
        incident = await self._repo.get_incident(incident_id)
        if incident is None:
            raise NotFoundError(f"Incident '{incident_id}' was not found.")
        mon_session = await self._require_accessible_session(principal, incident.session_id)
        return incident, mon_session

    def _diagnostic_channels(self, source_type: DataSourceType, session_id: UUID) -> list[str]:
        """Return strictly actor-owned session channels (zero cross-operator broadcast, M63-F02)."""
        if source_type == DataSourceType.SIMULATED_ENGINE:
            return [f"sim:session:{session_id}"]
        return [f"real:session:{session_id}"]

    def _queue_event(
        self,
        *,
        event_type: str,
        source_type: DataSourceType,
        session_id: UUID,
        payload: dict[str, Any],
    ) -> None:
        """Buffer an outbound realtime event until after PostgreSQL commit succeeds (M63-F03)."""
        self._pending_events.append((event_type, source_type, session_id, payload))

    def discard_pending_events(self) -> None:
        """Discard all uncommitted realtime events (called on transaction rollback)."""
        self._pending_events.clear()

    async def _commit_and_flush_events(self) -> None:
        """Commit the current transaction; flush events only on success, discard on failure."""
        try:
            await self._session.commit()
        except Exception:
            self.discard_pending_events()
            raise
        self.flush_pending_events()

    def flush_pending_events(self) -> int:
        """Publish buffered realtime events strictly AFTER PostgreSQL commit succeeds (M63-F03).

        If publication fails after commit, logs a warning and continues without failing the
        already-committed database operation; clients recover state via HTTP GET / polling.
        """
        queued = list(self._pending_events)
        self._pending_events.clear()
        published = 0
        for event_type, source_type, session_id, payload in queued:
            for ch in self._diagnostic_channels(source_type, session_id):
                try:
                    self._bus.publish(
                        event_type=event_type,
                        source_type=source_type,
                        channel=ch,
                        payload=payload,
                    )
                    published += 1
                except Exception as exc:
                    logger.warning(
                        "Post-commit realtime publication failed; clients recover via HTTP GET",
                        extra={
                            "context": {
                                "event_type": event_type,
                                "channel": ch,
                                "error": type(exc).__name__,
                            }
                        },
                    )
        return published

    async def _load_static_topology(
        self, mon_session: MonitoringSession
    ) -> StaticTopologySnapshot | None:
        if (
            mon_session.source_type != DataSourceType.SIMULATED_ENGINE
            or mon_session.simulated_network_id is None
        ):
            return None
        net = await self._sim_repo.get_network(mon_session.simulated_network_id)
        if net is None:
            return None
        topo, _nodes, _links = await self._sim_repo.load_topology_dto(net)
        return StaticTopologySnapshot(
            nodes=[
                StaticTopologyNode(
                    node_key=n.node_key,
                    label=n.label,
                    node_type=n.node_type,
                    is_gateway=n.is_gateway,
                    dns_node_key=n.dns_node_key,
                    target_server_keys=list(n.target_server_keys),
                )
                for n in topo.nodes
            ],
            links=[
                StaticTopologyLink(
                    link_key=lk.link_key,
                    source_node_key=lk.source_node_key,
                    target_node_key=lk.target_node_key,
                    bandwidth_mbps=lk.bandwidth_mbps,
                )
                for lk in topo.links
            ],
        )

    # ------------------------------------------------------------------
    # Live Ingestion Hook (Called by AgentService & SimulationService)
    # ------------------------------------------------------------------

    async def process_ingested_metrics(
        self,
        *,
        mon_session: MonitoringSession,
        metrics: Sequence[NetworkMetric],
        enable_ml: bool = False,
        auto_correlate: bool = True,
    ) -> int:
        """Run blind PhantomDetect on newly ingested telemetry rows (with M61-F06 freshness guard).

        Returns the number of new or escalated anomalies triggered.
        """
        if not metrics:
            return 0

        now = datetime.now(UTC)
        dev_ids = {m.device_id for m in metrics}
        labels = await self._repo.get_device_labels_by_id(dev_ids)

        fresh_samples: list[TelemetrySample] = []
        key_to_device_id: dict[str, UUID] = {}
        for m in metrics:
            if m.source_type != mon_session.source_type or m.session_id != mon_session.id:
                continue
            rec_at = _normalize_dt(m.recorded_at)
            age_s = (now - rec_at).total_seconds()
            if age_s > MAX_LIVE_STALENESS_SECONDS or age_s < -MAX_LIVE_FUTURE_SKEW_SECONDS:
                continue
            dkey = (
                labels.get(m.device_id, str(m.device_id))
                if mon_session.source_type == DataSourceType.SIMULATED_ENGINE
                else str(m.device_id)
            )
            key_to_device_id[dkey] = m.device_id
            fresh_samples.append(_metric_to_telemetry_sample(m, device_key=dkey))

        if not fresh_samples:
            return 0

        # Canonical lock order (M63-F04): acquire MonitoringSession FOR UPDATE lock BEFORE
        # any anomaly upsert, recovery update, or incident correlation in this transaction.
        await self._repo.lock_monitoring_session(mon_session.id)

        detector = _get_or_create_detector(mon_session.id)
        batch = await detector.evaluate_batch(fresh_samples, enable_ml=enable_ml)

        triggered_count = 0
        for finding in batch.findings:
            dev_uuid = key_to_device_id.get(finding.device_id)
            if dev_uuid is None:
                continue
            row, is_new, escalated = await self._repo.upsert_anomaly(
                source_type=mon_session.source_type,
                session_id=mon_session.id,
                device_id=dev_uuid,
                anomaly_type=finding.anomaly_type,
                severity=Severity(finding.severity),
                detector_method=DetectorMethod(finding.detector_method),
                anomaly_score=finding.anomaly_score,
                baseline_snapshot=finding.baseline_snapshot,
                observed_snapshot=finding.observed_snapshot,
                feature_contributions=finding.feature_contributions,
                detected_at=finding.detected_at,
            )
            if is_new or escalated:
                triggered_count += 1
                self._queue_event(
                    event_type="anomaly.detected",
                    source_type=mon_session.source_type,
                    session_id=mon_session.id,
                    payload={
                        "anomaly_id": str(row.id),
                        "session_id": str(mon_session.id),
                        "device_id": str(dev_uuid),
                        "anomaly_type": row.anomaly_type,
                        "severity": row.severity.value,
                        "detector_method": row.detector_method.value,
                        "anomaly_score": row.anomaly_score,
                        "detected_at": _normalize_dt(row.detected_at).isoformat(),
                    },
                )

        for res_key in batch.resolved_anomaly_keys:
            parts = res_key.split(":", 1)
            if len(parts) == 2:
                dev_uuid = key_to_device_id.get(parts[0])
                if dev_uuid is not None:
                    await self._repo.resolve_recovered_anomalies(
                        session_id=mon_session.id,
                        device_id=dev_uuid,
                        anomaly_type=parts[1],
                    )

        if auto_correlate and triggered_count > 0:
            await self._correlate_and_persist_incident(mon_session=mon_session, lookback=60)

        return triggered_count

    # ------------------------------------------------------------------
    # Explicit Detection & RCA API Methods
    # ------------------------------------------------------------------

    async def _run_detection_in_tx(
        self,
        *,
        mon_session: MonitoringSession,
        enable_ml: bool,
        lookback_samples: int,
    ) -> DetectRunResponse:
        """Execute detection and stage anomaly upserts in the current transaction (no commit)."""
        metrics = await self._repo.fetch_recent_metrics(
            mon_session.id, limit=lookback_samples
        )
        if not metrics:
            return DetectRunResponse(
                session_id=mon_session.id,
                source_type=mon_session.source_type,
                samples_evaluated=0,
                anomalies_created=0,
                anomalies_updated=0,
                anomalies_resolved=0,
                detector_methods_used=[],
                sklearn_available=False,
                elapsed_ms=0.0,
                anomalies=[],
            )

        dev_ids = {m.device_id for m in metrics}
        labels = await self._repo.get_device_labels_by_id(dev_ids)
        key_to_device_id: dict[str, UUID] = {}
        samples: list[TelemetrySample] = []
        for m in metrics:
            dkey = (
                labels.get(m.device_id, str(m.device_id))
                if mon_session.source_type == DataSourceType.SIMULATED_ENGINE
                else str(m.device_id)
            )
            key_to_device_id[dkey] = m.device_id
            samples.append(_metric_to_telemetry_sample(m, device_key=dkey))

        # Fresh ephemeral detector ensures deterministic replay over the requested lookback window
        detector = PhantomDetectEngine(sensitivity="balanced")
        batch = await detector.evaluate_batch(samples, enable_ml=enable_ml)

        created = 0
        updated = 0
        resolved = 0
        persisted_rows: list[Anomaly] = []
        for finding in batch.findings:
            dev_uuid = key_to_device_id.get(finding.device_id)
            if dev_uuid is None:
                continue
            row, is_new, escalated = await self._repo.upsert_anomaly(
                source_type=mon_session.source_type,
                session_id=mon_session.id,
                device_id=dev_uuid,
                anomaly_type=finding.anomaly_type,
                severity=Severity(finding.severity),
                detector_method=DetectorMethod(finding.detector_method),
                anomaly_score=finding.anomaly_score,
                baseline_snapshot=finding.baseline_snapshot,
                observed_snapshot=finding.observed_snapshot,
                feature_contributions=finding.feature_contributions,
                detected_at=finding.detected_at,
            )
            persisted_rows.append(row)
            if is_new:
                created += 1
            else:
                updated += 1
            if is_new or escalated:
                self._queue_event(
                    event_type="anomaly.detected",
                    source_type=mon_session.source_type,
                    session_id=mon_session.id,
                    payload={
                        "anomaly_id": str(row.id),
                        "session_id": str(mon_session.id),
                        "device_id": str(dev_uuid),
                        "anomaly_type": row.anomaly_type,
                        "severity": row.severity.value,
                        "detector_method": row.detector_method.value,
                        "anomaly_score": row.anomaly_score,
                        "detected_at": _normalize_dt(row.detected_at).isoformat(),
                    },
                )

        for res_key in batch.resolved_anomaly_keys:
            parts = res_key.split(":", 1)
            if len(parts) == 2:
                dev_uuid = key_to_device_id.get(parts[0])
                if dev_uuid is not None:
                    resolved += await self._repo.resolve_recovered_anomalies(
                        session_id=mon_session.id,
                        device_id=dev_uuid,
                        anomaly_type=parts[1],
                    )

        # Deduplicate persisted_rows by id for clean response
        by_id: dict[UUID, Anomaly] = {r.id: r for r in persisted_rows}
        return DetectRunResponse(
            session_id=mon_session.id,
            source_type=mon_session.source_type,
            samples_evaluated=batch.samples_evaluated,
            anomalies_created=created,
            anomalies_updated=updated,
            anomalies_resolved=resolved,
            detector_methods_used=list(batch.detector_methods_used),
            sklearn_available=batch.sklearn_available,
            elapsed_ms=batch.elapsed_ms,
            anomalies=[self._to_anomaly_summary(r, labels) for r in by_id.values()],
        )

    async def run_detection(
        self, *, principal: ActorPrincipal, request: DetectRunRequest
    ) -> DetectRunResponse:
        mon_session = await self._require_accessible_session(principal, request.session_id)
        await self._repo.lock_monitoring_session(mon_session.id)
        response = await self._run_detection_in_tx(
            mon_session=mon_session,
            enable_ml=request.enable_ml,
            lookback_samples=request.lookback_samples,
        )
        await self._commit_and_flush_events()
        return response

    async def _correlate_and_persist_incident(
        self,
        *,
        mon_session: MonitoringSession,
        lookback: int = 60,
    ) -> tuple[Incident | None, int]:
        # Serialize concurrent active-incident upserts on this session (M63-F04)
        await self._repo.lock_monitoring_session(mon_session.id)
        open_anomalies = await self._repo.list_open_anomalies_for_session(mon_session.id)
        metrics = await self._repo.fetch_recent_metrics(mon_session.id, limit=lookback)
        if not open_anomalies and not metrics:
            return None, 0

        dev_ids = {m.device_id for m in metrics} | {a.device_id for a in open_anomalies}
        labels = await self._repo.get_device_labels_by_id(dev_ids)
        key_to_dev = await self._repo.get_device_id_map_for_session(mon_session.id)

        samples = [
            _metric_to_telemetry_sample(
                m,
                device_key=(
                    labels.get(m.device_id, str(m.device_id))
                    if mon_session.source_type == DataSourceType.SIMULATED_ENGINE
                    else str(m.device_id)
                ),
            )
            for m in metrics
        ]
        findings = [
            _anomaly_row_to_finding(
                a,
                device_key=(
                    labels.get(a.device_id, str(a.device_id))
                    if mon_session.source_type == DataSourceType.SIMULATED_ENGINE
                    else str(a.device_id)
                ),
            )
            for a in open_anomalies
        ]
        topology = await self._load_static_topology(mon_session)

        # Scope evidence UUIDv5 generation to the target incident ID (M63-F01)
        existing_active = await self._repo.get_active_incident_for_session(mon_session.id)
        target_incident_id = existing_active.id if existing_active is not None else uuid4()

        bundle = self._rca.analyze(
            source_type=mon_session.source_type.value,
            session_id=str(mon_session.id),
            findings=findings,
            samples=samples,
            topology=topology,
            incident_id=target_incident_id,
        )

        primary_dev_id = key_to_dev.get(bundle.blast_radius.suspected_root_entity)
        if primary_dev_id is None and open_anomalies:
            primary_dev_id = open_anomalies[0].device_id

        breakdown_dict = bundle.confidence_breakdown.model_dump(mode="json")
        breakdown_dict["evidence_bundle_hash"] = bundle.evidence_bundle_hash
        breakdown_dict["is_calibrated_probability"] = False

        evidence_rows = [
            {
                "evidence_id": e.evidence_id,
                "metric_id": e.metric_id,
                "evidence_type": e.evidence_type,
                "metric_name": e.metric_name,
                "observed_value": e.observed_value,
                "baseline_value": e.baseline_value,
                "deviation_sigma": e.deviation_sigma,
                "weight": e.weight,
                "summary_text": e.summary_text,
                "recorded_at": _normalize_dt(e.recorded_at),
            }
            for e in bundle.evidence
        ]

        incident, is_new, escalated = await self._repo.upsert_incident_with_evidence(
            source_type=mon_session.source_type,
            session_id=mon_session.id,
            primary_device_id=primary_dev_id,
            title=bundle.title,
            severity=Severity(bundle.severity),
            root_cause_category=RootCauseCategory(bundle.primary_root_cause),
            confidence_score=bundle.confidence_score,
            confidence_breakdown=breakdown_dict,
            hypotheses=[h.model_dump(mode="json") for h in bundle.hypotheses],
            blast_radius=bundle.blast_radius.model_dump(mode="json"),
            evidence_rows=evidence_rows,
            anomaly_ids=[a.id for a in open_anomalies],
            incident_id=target_incident_id,
        )

        ev_type = "incident.opened" if is_new else "incident.updated"
        self._queue_event(
            event_type=ev_type,
            source_type=mon_session.source_type,
            session_id=mon_session.id,
            payload={
                "incident_id": str(incident.id),
                "session_id": str(mon_session.id),
                "title": incident.title,
                "severity": incident.severity.value,
                "status": incident.status.value,
                "root_cause_category": incident.root_cause_category.value,
                "confidence_score": float(incident.confidence_score),
                "escalated": escalated,
            },
        )
        return incident, len(open_anomalies)

    async def run_analysis(
        self, *, principal: ActorPrincipal, request: AnalyzeRunRequest
    ) -> AnalyzeRunResponse:
        mon_session = await self._require_accessible_session(principal, request.session_id)
        # Single atomic transaction for optional detection + incident correlation (M63-F04)
        await self._repo.lock_monitoring_session(mon_session.id)
        if request.run_detection_first:
            await self._run_detection_in_tx(
                mon_session=mon_session,
                enable_ml=request.enable_ml,
                lookback_samples=request.lookback_samples,
            )
        incident, anomaly_count = await self._correlate_and_persist_incident(
            mon_session=mon_session,
            lookback=request.lookback_samples,
        )
        await self._commit_and_flush_events()
        detail = (
            await self._build_incident_detail(incident) if incident is not None else None
        )
        return AnalyzeRunResponse(
            session_id=mon_session.id,
            source_type=mon_session.source_type,
            anomalies_evaluated=anomaly_count,
            incident=detail,
        )

    # ------------------------------------------------------------------
    # Query Endpoints (Anomalies, Incidents, Evidence)
    # ------------------------------------------------------------------

    async def list_anomalies(
        self,
        *,
        principal: ActorPrincipal,
        source_type: DataSourceType | None = None,
        session_id: UUID | None = None,
        device_id: UUID | None = None,
        severity: Severity | None = None,
        status: WorkflowStatus | None = None,
        detector_method: DetectorMethod | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> AnomalyListResponse:
        self._assert_source_allowed(principal, source_type)
        if session_id is not None:
            await self._require_accessible_session(principal, session_id)
        session_ids = await self._repo.list_actor_session_ids(
            principal, source_type=source_type
        )
        rows, total = await self._repo.list_anomalies(
            session_ids=session_ids,
            source_type=source_type,
            session_id=session_id,
            device_id=device_id,
            severity=severity,
            status=status,
            detector_method=detector_method,
            limit=limit,
            offset=offset,
        )
        labels = await self._repo.get_device_labels_by_id({r.device_id for r in rows})
        return AnomalyListResponse(
            items=[self._to_anomaly_summary(r, labels) for r in rows],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def get_anomaly_detail(
        self, *, principal: ActorPrincipal, anomaly_id: UUID
    ) -> AnomalyDetailResponse:
        row = await self._repo.get_anomaly(anomaly_id)
        if row is None:
            raise NotFoundError(f"Anomaly '{anomaly_id}' was not found.")
        await self._require_accessible_session(principal, row.session_id)
        labels = await self._repo.get_device_labels_by_id({row.device_id})
        summary = self._to_anomaly_summary(row, labels)
        return AnomalyDetailResponse(
            **summary.model_dump(),
            baseline_snapshot=dict(row.baseline_snapshot or {}),
            observed_snapshot=dict(row.observed_snapshot or {}),
            feature_contributions=dict(row.feature_contributions or {}),
        )

    async def list_incidents(
        self,
        *,
        principal: ActorPrincipal,
        source_type: DataSourceType | None = None,
        session_id: UUID | None = None,
        severity: Severity | None = None,
        status: WorkflowStatus | None = None,
        root_cause_category: RootCauseCategory | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> IncidentListResponse:
        self._assert_source_allowed(principal, source_type)
        if session_id is not None:
            await self._require_accessible_session(principal, session_id)
        session_ids = await self._repo.list_actor_session_ids(
            principal, source_type=source_type
        )
        rows, total = await self._repo.list_incidents(
            session_ids=session_ids,
            source_type=source_type,
            session_id=session_id,
            severity=severity,
            status=status,
            root_cause_category=root_cause_category,
            search=search,
            limit=limit,
            offset=offset,
        )
        ev_counts = await self._repo.count_evidence_by_incident([r.id for r in rows])
        return IncidentListResponse(
            items=[self._to_incident_summary(r, ev_counts.get(r.id, 0)) for r in rows],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def get_incident_detail(
        self, *, principal: ActorPrincipal, incident_id: UUID
    ) -> IncidentDetailResponse:
        incident, _ = await self._require_accessible_incident(principal, incident_id)
        return await self._build_incident_detail(incident)

    async def list_incident_evidence(
        self, *, principal: ActorPrincipal, incident_id: UUID
    ) -> EvidenceListResponse:
        incident, _ = await self._require_accessible_incident(principal, incident_id)
        rows = await self._repo.list_evidence_for_incident(incident.id)
        return EvidenceListResponse(
            incident_id=incident.id,
            source_type=incident.source_type,
            items=[self._to_evidence_item(r) for r in rows],
            total=len(rows),
        )

    async def update_incident_status(
        self,
        *,
        principal: ActorPrincipal,
        incident_id: UUID,
        request: IncidentStatusUpdateRequest,
        client_ip: str | None = None,
    ) -> IncidentDetailResponse:
        incident, _ = await self._require_accessible_incident(principal, incident_id)
        previous_status = incident.status
        updated = await self._repo.update_incident_status(incident, request.status)
        await self._audit.record(
            actor_type=(
                AuditActorType.DEMO_SANDBOX if principal.is_demo else AuditActorType.USER
            ),
            actor_id=principal.subject_id,
            action="incident.status_updated",
            resource_type="incident",
            resource_id=str(updated.id),
            ip_address=client_ip,
            metadata={
                "source_type": updated.source_type.value,
                "previous_status": previous_status.value,
                "new_status": updated.status.value,
            },
        )
        ev_type = (
            "incident.resolved"
            if updated.status in {WorkflowStatus.RESOLVED, WorkflowStatus.DISMISSED}
            else "incident.updated"
        )
        self._queue_event(
            event_type=ev_type,
            source_type=updated.source_type,
            session_id=updated.session_id,
            payload={
                "incident_id": str(updated.id),
                "session_id": str(updated.session_id),
                "status": updated.status.value,
                "previous_status": previous_status.value,
            },
        )
        await self._commit_and_flush_events()
        return await self._build_incident_detail(updated)

    # ------------------------------------------------------------------
    # Grounded Explanations (Hash-Cached) & Scoped Incident Q&A
    # ------------------------------------------------------------------

    def _reconstruct_evidence_bundle(
        self,
        incident: Incident,
        evidence_rows: Sequence[DiagnosticEvidence],
    ) -> DiagnosticEvidenceBundle:
        ev_items = [
            EvidenceItem(
                evidence_id=e.id,
                evidence_type=e.evidence_type,
                metric_name=e.metric_name,
                observed_value=e.observed_value,
                baseline_value=e.baseline_value,
                deviation_sigma=e.deviation_sigma,
                weight=float(e.weight),
                summary_text=e.summary_text,
                recorded_at=_normalize_dt(e.recorded_at),
                metric_id=e.metric_id,
            )
            for e in evidence_rows
        ]

        br_raw = incident.blast_radius if isinstance(incident.blast_radius, dict) else {}
        raw_root_type = br_raw.get("suspected_root_type")
        root_type: Literal["node", "link", "hop", "unknown"] = (
            cast(Literal["node", "link", "hop", "unknown"], raw_root_type)
            if raw_root_type in {"node", "link", "hop", "unknown"}
            else "unknown"
        )
        blast_radius = BlastRadiusGraph(
            suspected_root_entity=str(br_raw.get("suspected_root_entity") or "unknown"),
            suspected_root_type=root_type,
            affected_node_keys=[str(x) for x in (br_raw.get("affected_node_keys") or [])],
            affected_link_ids=[str(x) for x in (br_raw.get("affected_link_ids") or [])],
            path_summary=[str(x) for x in (br_raw.get("path_summary") or [])],
            topology_consistency=max(
                0.0, min(1.0, float(br_raw.get("topology_consistency") or 0.0))
            ),
        )

        cb_raw = (
            incident.confidence_breakdown
            if isinstance(incident.confidence_breakdown, dict)
            else {}
        )
        breakdown = ConfidenceBreakdown(
            signal_strength=max(0.0, min(1.0, float(cb_raw.get("signal_strength") or 0.0))),
            corroborating_checks=max(
                0.0, min(1.0, float(cb_raw.get("corroborating_checks") or 0.0))
            ),
            topology_consistency=max(
                0.0, min(1.0, float(cb_raw.get("topology_consistency") or 0.0))
            ),
            sample_sufficiency=max(
                0.0, min(1.0, float(cb_raw.get("sample_sufficiency") or 0.0))
            ),
        )

        hyp_items: list[RootCauseHypothesis] = []
        for h in incident.hypotheses or []:
            if isinstance(h, dict) and "category" in h and "score" in h:
                hyp_items.append(RootCauseHypothesis.model_validate(h))

        stored_hash = cb_raw.get("evidence_bundle_hash")
        if isinstance(stored_hash, str) and len(stored_hash) == 64:
            bundle_hash = stored_hash
        else:
            canonical = json.dumps(
                {
                    "incident_id": str(incident.id),
                    "root_cause": incident.root_cause_category.value,
                    "evidence_ids": [str(e.id) for e in evidence_rows],
                },
                sort_keys=True,
                separators=(",", ":"),
            ).encode("utf-8")
            bundle_hash = hashlib.sha256(canonical).hexdigest()

        return DiagnosticEvidenceBundle(
            incident_id=incident.id,
            source_type=incident.source_type.value,
            session_id=str(incident.session_id),
            title=incident.title,
            severity=incident.severity.value,
            primary_root_cause=incident.root_cause_category.value,
            confidence_score=float(incident.confidence_score),
            is_calibrated_probability=False,
            confidence_breakdown=breakdown,
            hypotheses=hyp_items,
            blast_radius=blast_radius,
            evidence=ev_items,
            evidence_bundle_hash=bundle_hash,
            evaluated_at=_normalize_dt(incident.updated_at),
        )

    async def explain_incident(
        self,
        *,
        principal: ActorPrincipal,
        incident_id: UUID,
        request: ExplainIncidentRequest,
        client_ip: str | None = None,
    ) -> ExplanationResponse:
        incident, _ = await self._require_accessible_incident(principal, incident_id)
        evidence_rows = await self._repo.list_evidence_for_incident(incident.id)
        bundle = self._reconstruct_evidence_bundle(incident, evidence_rows)

        # Mode-aware cache lookup: a cached DETERMINISTIC_FALLBACK never blocks Gemini (M63-F05)
        required_mode = (
            AIGenerationMode.GEMINI_GROUNDED
            if get_settings().gemini_configured
            else AIGenerationMode.DETERMINISTIC_FALLBACK
        )
        if not request.force_refresh:
            cached = await self._repo.get_cached_explanation(
                incident_id=incident.id,
                explanation_type=request.explanation_type,
                evidence_bundle_hash=bundle.evidence_bundle_hash,
                required_mode=required_mode,
            )
            if cached is not None:
                return self._to_explanation_response(cached, cached=True)

        adapter = _build_gemini_adapter()
        result = await adapter.explain_incident(
            bundle,
            explanation_type=request.explanation_type.value,
        )

        struct_out = result.structured_output.model_dump(mode="json")
        struct_out["fallback_reason"] = result.fallback_reason

        saved = await self._repo.save_explanation(
            incident_id=incident.id,
            source_type=incident.source_type,
            generation_mode=AIGenerationMode(result.generation_mode),
            model_name=result.model_name,
            explanation_type=request.explanation_type,
            evidence_bundle_hash=result.evidence_bundle_hash,
            structured_output=struct_out,
            markdown_body=result.markdown_body,
            troubleshooting_steps=list(result.troubleshooting_steps),
            latency_ms=result.latency_ms,
        )
        await self._audit.record(
            actor_type=(
                AuditActorType.DEMO_SANDBOX if principal.is_demo else AuditActorType.USER
            ),
            actor_id=principal.subject_id,
            action="diagnostics.explain",
            resource_type="incident",
            resource_id=str(incident.id),
            ip_address=client_ip,
            metadata={
                "source_type": incident.source_type.value,
                "generation_mode": saved.generation_mode.value,
                "explanation_type": saved.explanation_type.value,
                "fallback_reason": result.fallback_reason,
            },
        )
        self._queue_event(
            event_type="diagnosis.completed",
            source_type=incident.source_type,
            session_id=incident.session_id,
            payload={
                "incident_id": str(incident.id),
                "explanation_id": str(saved.id),
                "generation_mode": saved.generation_mode.value,
                "explanation_type": saved.explanation_type.value,
            },
        )
        await self._commit_and_flush_events()
        return self._to_explanation_response(
            saved, cached=False, fallback_reason=result.fallback_reason
        )

    async def list_explanations(
        self, *, principal: ActorPrincipal, incident_id: UUID
    ) -> ExplanationListResponse:
        incident, _ = await self._require_accessible_incident(principal, incident_id)
        rows = await self._repo.list_explanations(incident.id)
        return ExplanationListResponse(
            incident_id=incident.id,
            source_type=incident.source_type,
            items=[self._to_explanation_response(r, cached=False) for r in rows],
            total=len(rows),
        )

    async def list_chat(
        self, *, principal: ActorPrincipal, incident_id: UUID
    ) -> ChatHistoryResponse:
        incident, _ = await self._require_accessible_incident(principal, incident_id)
        rows = await self._repo.list_chat_messages(
            incident.id, limit=MAX_CHAT_MESSAGES_PER_INCIDENT
        )
        return ChatHistoryResponse(
            incident_id=incident.id,
            source_type=incident.source_type,
            items=[self._to_chat_message(r) for r in rows],
            total=len(rows),
        )

    async def ask_chat(
        self,
        *,
        principal: ActorPrincipal,
        incident_id: UUID,
        request: ChatAskRequest,
        client_ip: str | None = None,
    ) -> ChatAskResponse:
        incident, _ = await self._require_accessible_incident(principal, incident_id)
        current_count = await self._repo.count_chat_messages(incident.id)
        if current_count >= MAX_CHAT_MESSAGES_PER_INCIDENT:
            raise NetPhantomError(
                code="CHAT_LIMIT_REACHED",
                message=(
                    f"Incident chat history reached the "
                    f"{MAX_CHAT_MESSAGES_PER_INCIDENT}-message cap."
                ),
                status_code=422,
            )

        evidence_rows = await self._repo.list_evidence_for_incident(incident.id)
        bundle = self._reconstruct_evidence_bundle(incident, evidence_rows)
        prior_rows = await self._repo.list_chat_messages(incident.id, limit=12)
        history = [
            ChatTurn(
                role=cast(Literal["user", "assistant"], r.role),
                content=r.content[:1000],
            )
            for r in prior_rows
            if r.role in {"user", "assistant"}
        ][-6:]

        user_row = await self._repo.append_chat_message(
            session_id=incident.session_id,
            incident_id=incident.id,
            source_type=incident.source_type,
            role="user",
            content=request.question.strip(),
            cited_evidence_ids=[],
            generation_mode=None,
        )

        adapter = _build_gemini_adapter()
        answer = await adapter.answer_chat(
            bundle,
            question=request.question.strip(),
            history=history,
        )

        assistant_row = await self._repo.append_chat_message(
            session_id=incident.session_id,
            incident_id=incident.id,
            source_type=incident.source_type,
            role="assistant",
            content=answer.content,
            cited_evidence_ids=[str(cid) for cid in answer.cited_evidence_ids],
            generation_mode=AIGenerationMode(answer.generation_mode),
        )
        await self._audit.record(
            actor_type=(
                AuditActorType.DEMO_SANDBOX if principal.is_demo else AuditActorType.USER
            ),
            actor_id=principal.subject_id,
            action="diagnostics.chat",
            resource_type="incident",
            resource_id=str(incident.id),
            ip_address=client_ip,
            metadata={
                "source_type": incident.source_type.value,
                "generation_mode": answer.generation_mode,
                "cited_count": len(answer.cited_evidence_ids),
            },
        )
        await self._session.commit()

        return ChatAskResponse(
            user_message=self._to_chat_message(user_row),
            assistant_message=self._to_chat_message(assistant_row),
            fallback_reason=answer.fallback_reason,
        )

    # ------------------------------------------------------------------
    # Response Mappers
    # ------------------------------------------------------------------

    def _to_anomaly_summary(
        self, row: Anomaly, labels: dict[UUID, str]
    ) -> AnomalySummaryResponse:
        return AnomalySummaryResponse(
            id=row.id,
            source_type=row.source_type,
            session_id=row.session_id,
            device_id=row.device_id,
            device_label=labels.get(row.device_id),
            incident_id=row.incident_id,
            anomaly_type=row.anomaly_type,
            severity=row.severity,
            status=row.status,
            detector_method=row.detector_method,
            anomaly_score=float(row.anomaly_score),
            detected_at=_normalize_dt(row.detected_at),
        )

    def _to_evidence_item(self, row: DiagnosticEvidence) -> EvidenceItemResponse:
        return EvidenceItemResponse(
            id=row.id,
            incident_id=row.incident_id,
            source_type=row.source_type,
            metric_id=row.metric_id,
            evidence_type=row.evidence_type,
            metric_name=row.metric_name,
            observed_value=row.observed_value,
            baseline_value=row.baseline_value,
            deviation_sigma=row.deviation_sigma,
            weight=float(row.weight),
            summary_text=row.summary_text,
            recorded_at=_normalize_dt(row.recorded_at),
        )

    def _to_explanation_response(
        self,
        row: AIExplanation,
        *,
        cached: bool,
        fallback_reason: str | None = None,
    ) -> ExplanationResponse:
        struct = dict(row.structured_output or {})
        reason = fallback_reason or (
            str(struct["fallback_reason"])
            if struct.get("fallback_reason") is not None
            else None
        )
        return ExplanationResponse(
            id=row.id,
            incident_id=row.incident_id,
            source_type=row.source_type,
            generation_mode=row.generation_mode,
            model_name=row.model_name,
            explanation_type=row.explanation_type,
            evidence_bundle_hash=row.evidence_bundle_hash,
            structured_output=struct,
            markdown_body=row.markdown_body,
            troubleshooting_steps=list(row.troubleshooting_steps or []),
            latency_ms=int(row.latency_ms),
            cached=cached,
            fallback_reason=reason,
            created_at=_normalize_dt(row.created_at),
        )

    def _to_incident_summary(
        self, row: Incident, evidence_count: int
    ) -> IncidentSummaryResponse:
        return IncidentSummaryResponse(
            id=row.id,
            source_type=row.source_type,
            session_id=row.session_id,
            primary_device_id=row.primary_device_id,
            title=row.title,
            severity=row.severity,
            status=row.status,
            root_cause_category=row.root_cause_category,
            confidence_score=float(row.confidence_score),
            is_calibrated_probability=False,
            confidence_breakdown=dict(row.confidence_breakdown or {}),
            evidence_count=evidence_count,
            opened_at=_normalize_dt(row.opened_at),
            resolved_at=_normalize_dt(row.resolved_at) if row.resolved_at else None,
            updated_at=_normalize_dt(row.updated_at),
        )

    async def _build_incident_detail(self, incident: Incident) -> IncidentDetailResponse:
        evidence_rows = await self._repo.list_evidence_for_incident(incident.id)
        anomaly_rows = await self._repo.list_anomalies_for_incident(incident.id)
        explanations = await self._repo.list_explanations(incident.id)
        labels = await self._repo.get_device_labels_by_id({a.device_id for a in anomaly_rows})
        summary = self._to_incident_summary(incident, len(evidence_rows))
        return IncidentDetailResponse(
            **summary.model_dump(),
            hypotheses=list(incident.hypotheses or []),
            blast_radius=dict(incident.blast_radius or {}),
            evidence=[self._to_evidence_item(e) for e in evidence_rows],
            anomalies=[self._to_anomaly_summary(a, labels) for a in anomaly_rows],
            latest_explanation=(
                self._to_explanation_response(explanations[0], cached=False)
                if explanations
                else None
            ),
        )

    def _to_chat_message(self, row: ChatMessage) -> ChatMessageResponse:
        assert row.incident_id is not None
        return ChatMessageResponse(
            id=row.id,
            session_id=row.session_id,
            incident_id=row.incident_id,
            source_type=row.source_type,
            role=row.role,
            content=row.content,
            cited_evidence_ids=[str(c) for c in (row.cited_evidence_ids or [])],
            generation_mode=row.generation_mode,
            created_at=_normalize_dt(row.created_at),
        )
