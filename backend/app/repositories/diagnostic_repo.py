"""PostgreSQL 16 repository for anomalies, incidents, evidence, explanations, and chat.

Strictly enforces ADR-012 blind ground-truth isolation:
- NEVER imports `FaultScenario` or `FaultTruthRepository`.
- Reuses existing `0001_initial_schema` tables with zero schema migrations.
- Enforces `source_type` provenance equality across all related diagnostic records.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError
from app.core.rbac import ActorPrincipal
from app.models.device import Device
from app.models.diagnostic import (
    AIExplanation,
    Anomaly,
    ChatMessage,
    DiagnosticEvidence,
    Incident,
)
from app.models.enums import (
    AIExplanationType,
    AIGenerationMode,
    DataSourceType,
    DetectorMethod,
    RootCauseCategory,
    Severity,
    WorkflowStatus,
)
from app.models.telemetry import MonitoringSession, NetworkMetric

_SEVERITY_RANK: dict[Severity, int] = {
    Severity.LOW: 1,
    Severity.MEDIUM: 2,
    Severity.HIGH: 3,
    Severity.CRITICAL: 4,
}

# Explicit incident workflow state machine (M63-F07):
# RESOLVED and DISMISSED are terminal states to prevent accidental reopening.
ALLOWED_INCIDENT_TRANSITIONS: dict[WorkflowStatus, frozenset[WorkflowStatus]] = {
    WorkflowStatus.OPEN: frozenset(
        {WorkflowStatus.INVESTIGATING, WorkflowStatus.RESOLVED, WorkflowStatus.DISMISSED}
    ),
    WorkflowStatus.INVESTIGATING: frozenset(
        {WorkflowStatus.RESOLVED, WorkflowStatus.DISMISSED}
    ),
    WorkflowStatus.RESOLVED: frozenset(),
    WorkflowStatus.DISMISSED: frozenset(),
}


class DiagnosticRepository:
    """Async SQLAlchemy repository for Phase 6 diagnostic persistence."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_monitoring_session(self, session_id: UUID) -> MonitoringSession | None:
        return await self._session.get(MonitoringSession, session_id)

    async def lock_monitoring_session(self, session_id: UUID) -> None:
        """Acquire a row-level FOR UPDATE lock on MonitoringSession (M63-F04).

        Lock ordering invariant (deadlock prevention):
        ALWAYS lock parent `monitoring_sessions` row FIRST before reading/writing
        `anomalies` -> `incidents` -> `diagnostic_evidence`.
        """
        await self._session.execute(
            select(MonitoringSession.id)
            .where(MonitoringSession.id == session_id)
            .with_for_update()
        )

    async def list_actor_session_ids(
        self,
        principal: ActorPrincipal,
        *,
        source_type: DataSourceType | None = None,
    ) -> list[UUID]:
        """Return all MonitoringSession UUIDs owned by / visible to the authenticated actor."""
        stmt = select(MonitoringSession.id)
        if source_type is not None:
            stmt = stmt.where(MonitoringSession.source_type == source_type)
        if principal.is_demo:
            stmt = stmt.where(
                MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE,
                MonitoringSession.is_demo_sandbox.is_(True),
            )
        elif not principal.is_admin:
            stmt = stmt.where(
                MonitoringSession.is_demo_sandbox.is_(False),
                MonitoringSession.created_by_user_id == principal.user_id,
            )
        return list((await self._session.execute(stmt)).scalars().all())

    async def fetch_recent_metrics(
        self,
        session_id: UUID,
        *,
        limit: int = 120,
    ) -> list[NetworkMetric]:
        """Fetch the most recent observable NetworkMetric rows in chronological order."""
        stmt = (
            select(NetworkMetric)
            .where(NetworkMetric.session_id == session_id)
            .order_by(NetworkMetric.recorded_at.desc(), NetworkMetric.id.desc())
            .limit(max(1, min(500, limit)))
        )
        rows = list((await self._session.execute(stmt)).scalars().all())
        rows.reverse()
        return rows

    async def get_device_labels_by_id(self, device_ids: set[UUID]) -> dict[UUID, str]:
        if not device_ids:
            return {}
        rows = (
            await self._session.execute(
                select(Device.id, Device.name, Device.device_metadata).where(
                    Device.id.in_(device_ids)
                )
            )
        ).all()
        out: dict[UUID, str] = {}
        for dev_id, name, meta in rows:
            uid = UUID(str(dev_id))
            node_key = meta.get("node_key") if isinstance(meta, dict) else None
            out[uid] = str(node_key or name)
        return out

    async def get_device_id_map_for_session(self, session_id: UUID) -> dict[str, UUID]:
        """Map observable device key (node_key or str(device_id)) -> Device UUID."""
        dev_ids = set(
            (
                await self._session.execute(
                    select(NetworkMetric.device_id)
                    .where(NetworkMetric.session_id == session_id)
                    .distinct()
                )
            )
            .scalars()
            .all()
        )
        if not dev_ids:
            return {}
        rows = (
            await self._session.execute(
                select(Device.id, Device.device_metadata).where(Device.id.in_(dev_ids))
            )
        ).all()
        mapping: dict[str, UUID] = {}
        for dev_id, meta in rows:
            uid = UUID(str(dev_id))
            mapping[str(uid)] = uid
            if isinstance(meta, dict) and meta.get("node_key"):
                mapping[str(meta["node_key"])] = uid
        return mapping

    # ------------------------------------------------------------------
    # Anomalies (Deduplicated Upsert & Auto-Resolution)
    # ------------------------------------------------------------------

    async def upsert_anomaly(
        self,
        *,
        source_type: DataSourceType,
        session_id: UUID,
        device_id: UUID,
        anomaly_type: str,
        severity: Severity,
        detector_method: DetectorMethod,
        anomaly_score: float,
        baseline_snapshot: dict[str, Any],
        observed_snapshot: dict[str, Any],
        feature_contributions: dict[str, Any],
        detected_at: datetime,
        cooldown_seconds: int = 300,
    ) -> tuple[Anomaly, bool, bool]:
        """Insert or deduplicate an active anomaly.

        Returns `(anomaly, is_new, severity_escalated)`.
        """
        cutoff = detected_at - timedelta(seconds=cooldown_seconds)
        existing = (
            await self._session.execute(
                select(Anomaly)
                .where(
                    Anomaly.source_type == source_type,
                    Anomaly.session_id == session_id,
                    Anomaly.device_id == device_id,
                    Anomaly.anomaly_type == anomaly_type,
                    Anomaly.status.in_([WorkflowStatus.OPEN, WorkflowStatus.INVESTIGATING]),
                    Anomaly.detected_at >= cutoff,
                )
                .order_by(Anomaly.detected_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

        if existing is not None:
            escalated = _SEVERITY_RANK[severity] > _SEVERITY_RANK[existing.severity]
            if escalated:
                existing.severity = severity
            existing.anomaly_score = max(existing.anomaly_score, float(anomaly_score))
            existing.observed_snapshot = observed_snapshot
            existing.feature_contributions = feature_contributions
            existing.detected_at = detected_at
            await self._session.flush()
            return existing, False, escalated

        row = Anomaly(
            source_type=source_type,
            session_id=session_id,
            device_id=device_id,
            incident_id=None,
            anomaly_type=anomaly_type[:64],
            severity=severity,
            status=WorkflowStatus.OPEN,
            detector_method=detector_method,
            anomaly_score=float(anomaly_score),
            baseline_snapshot=baseline_snapshot,
            observed_snapshot=observed_snapshot,
            feature_contributions=feature_contributions,
            detected_at=detected_at,
        )
        self._session.add(row)
        await self._session.flush()
        return row, True, False

    async def resolve_recovered_anomalies(
        self,
        *,
        session_id: UUID,
        device_id: UUID,
        anomaly_type: str,
    ) -> int:
        res = await self._session.execute(
            update(Anomaly)
            .where(
                Anomaly.session_id == session_id,
                Anomaly.device_id == device_id,
                Anomaly.anomaly_type == anomaly_type,
                Anomaly.status == WorkflowStatus.OPEN,
            )
            .values(status=WorkflowStatus.RESOLVED)
            .returning(Anomaly.id)
        )
        return len(res.scalars().all())

    async def list_anomalies(
        self,
        *,
        session_ids: list[UUID],
        source_type: DataSourceType | None = None,
        session_id: UUID | None = None,
        device_id: UUID | None = None,
        severity: Severity | None = None,
        status: WorkflowStatus | None = None,
        detector_method: DetectorMethod | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Anomaly], int]:
        if not session_ids:
            return [], 0
        conds: list[Any] = [Anomaly.session_id.in_(session_ids)]
        if source_type is not None:
            conds.append(Anomaly.source_type == source_type)
        if session_id is not None:
            conds.append(Anomaly.session_id == session_id)
        if device_id is not None:
            conds.append(Anomaly.device_id == device_id)
        if severity is not None:
            conds.append(Anomaly.severity == severity)
        if status is not None:
            conds.append(Anomaly.status == status)
        if detector_method is not None:
            conds.append(Anomaly.detector_method == detector_method)

        total = int(
            (await self._session.execute(select(func.count(Anomaly.id)).where(*conds))).scalar_one()
        )
        rows = list(
            (
                await self._session.execute(
                    select(Anomaly)
                    .where(*conds)
                    .order_by(Anomaly.detected_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        return rows, total

    async def get_anomaly(self, anomaly_id: UUID) -> Anomaly | None:
        return await self._session.get(Anomaly, anomaly_id)

    async def list_open_anomalies_for_session(self, session_id: UUID) -> list[Anomaly]:
        return list(
            (
                await self._session.execute(
                    select(Anomaly)
                    .where(
                        Anomaly.session_id == session_id,
                        Anomaly.status.in_([WorkflowStatus.OPEN, WorkflowStatus.INVESTIGATING]),
                    )
                    .order_by(Anomaly.detected_at.desc())
                )
            )
            .scalars()
            .all()
        )

    # ------------------------------------------------------------------
    # Incidents & Cited Diagnostic Evidence
    # ------------------------------------------------------------------

    async def get_active_incident_for_session(self, session_id: UUID) -> Incident | None:
        return (
            await self._session.execute(
                select(Incident)
                .where(
                    Incident.session_id == session_id,
                    Incident.status.in_([WorkflowStatus.OPEN, WorkflowStatus.INVESTIGATING]),
                )
                .order_by(Incident.opened_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

    async def upsert_incident_with_evidence(
        self,
        *,
        source_type: DataSourceType,
        session_id: UUID,
        primary_device_id: UUID | None,
        title: str,
        severity: Severity,
        root_cause_category: RootCauseCategory,
        confidence_score: float,
        confidence_breakdown: dict[str, Any],
        hypotheses: list[dict[str, Any]],
        blast_radius: dict[str, Any],
        evidence_rows: list[dict[str, Any]],
        anomaly_ids: list[UUID],
        incident_id: UUID | None = None,
    ) -> tuple[Incident, bool, bool]:
        """Create or update the active correlated Incident for a session (prevents duplicates).

        Returns `(incident, is_new, severity_escalated)`.
        """
        existing = await self.get_active_incident_for_session(session_id)
        is_new = existing is None
        severity_escalated = False

        if existing is not None:
            severity_escalated = _SEVERITY_RANK[severity] > _SEVERITY_RANK[existing.severity]
            existing.title = title[:200]
            if severity_escalated:
                existing.severity = severity
            existing.primary_device_id = primary_device_id or existing.primary_device_id
            existing.root_cause_category = root_cause_category
            existing.confidence_score = Decimal(f"{confidence_score:.3f}")
            existing.confidence_breakdown = confidence_breakdown
            existing.hypotheses = hypotheses
            existing.blast_radius = blast_radius
            existing.updated_at = datetime.now(UTC)
            incident = existing
            # Replace evidence snapshot cleanly for the updated correlation window
            await self._session.execute(
                delete(DiagnosticEvidence).where(DiagnosticEvidence.incident_id == incident.id)
            )
            await self._session.flush()
        else:
            incident = Incident(
                **({"id": incident_id} if incident_id is not None else {}),
                source_type=source_type,
                session_id=session_id,
                primary_device_id=primary_device_id,
                title=title[:200],
                severity=severity,
                status=WorkflowStatus.OPEN,
                root_cause_category=root_cause_category,
                confidence_score=Decimal(f"{confidence_score:.3f}"),
                confidence_breakdown=confidence_breakdown,
                hypotheses=hypotheses,
                blast_radius=blast_radius,
            )
            self._session.add(incident)
            await self._session.flush()

        for ev in evidence_rows:
            self._session.add(
                DiagnosticEvidence(
                    id=ev["evidence_id"],
                    incident_id=incident.id,
                    source_type=source_type,
                    metric_id=ev.get("metric_id"),
                    evidence_type=str(ev["evidence_type"])[:64],
                    metric_name=str(ev["metric_name"])[:64],
                    observed_value=str(ev["observed_value"])[:128],
                    baseline_value=(
                        str(ev["baseline_value"])[:128]
                        if ev.get("baseline_value") is not None
                        else None
                    ),
                    deviation_sigma=ev.get("deviation_sigma"),
                    weight=Decimal(f"{float(ev['weight']):.3f}"),
                    summary_text=str(ev["summary_text"]),
                    recorded_at=ev["recorded_at"],
                )
            )

        if anomaly_ids:
            await self._session.execute(
                update(Anomaly)
                .where(Anomaly.id.in_(anomaly_ids), Anomaly.session_id == session_id)
                .values(incident_id=incident.id)
            )

        await self._session.flush()
        return incident, is_new, severity_escalated

    async def list_incidents(
        self,
        *,
        session_ids: list[UUID],
        source_type: DataSourceType | None = None,
        session_id: UUID | None = None,
        severity: Severity | None = None,
        status: WorkflowStatus | None = None,
        root_cause_category: RootCauseCategory | None = None,
        search: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Incident], int]:
        if not session_ids:
            return [], 0
        conds: list[Any] = [Incident.session_id.in_(session_ids)]
        if source_type is not None:
            conds.append(Incident.source_type == source_type)
        if session_id is not None:
            conds.append(Incident.session_id == session_id)
        if severity is not None:
            conds.append(Incident.severity == severity)
        if status is not None:
            conds.append(Incident.status == status)
        if root_cause_category is not None:
            conds.append(Incident.root_cause_category == root_cause_category)
        if search and search.strip():
            pattern = f"%{search.strip()}%"
            conds.append(Incident.title.ilike(pattern))

        total = int(
            (
                await self._session.execute(select(func.count(Incident.id)).where(*conds))
            ).scalar_one()
        )
        rows = list(
            (
                await self._session.execute(
                    select(Incident)
                    .where(*conds)
                    .order_by(Incident.opened_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        return rows, total

    async def get_incident(self, incident_id: UUID) -> Incident | None:
        return await self._session.get(Incident, incident_id)

    async def list_evidence_for_incident(self, incident_id: UUID) -> list[DiagnosticEvidence]:
        return list(
            (
                await self._session.execute(
                    select(DiagnosticEvidence)
                    .where(DiagnosticEvidence.incident_id == incident_id)
                    .order_by(
                        DiagnosticEvidence.weight.desc(),
                        DiagnosticEvidence.recorded_at.desc(),
                    )
                )
            )
            .scalars()
            .all()
        )

    async def list_anomalies_for_incident(self, incident_id: UUID) -> list[Anomaly]:
        return list(
            (
                await self._session.execute(
                    select(Anomaly)
                    .where(Anomaly.incident_id == incident_id)
                    .order_by(Anomaly.anomaly_score.desc(), Anomaly.detected_at.desc())
                )
            )
            .scalars()
            .all()
        )

    async def count_evidence_by_incident(self, incident_ids: list[UUID]) -> dict[UUID, int]:
        if not incident_ids:
            return {}
        rows = (
            await self._session.execute(
                select(DiagnosticEvidence.incident_id, func.count(DiagnosticEvidence.id))
                .where(DiagnosticEvidence.incident_id.in_(incident_ids))
                .group_by(DiagnosticEvidence.incident_id)
            )
        ).all()
        return {iid: int(cnt) for iid, cnt in rows}

    async def update_incident_status(
        self, incident: Incident, new_status: WorkflowStatus
    ) -> Incident:
        allowed = ALLOWED_INCIDENT_TRANSITIONS.get(incident.status, frozenset())
        if new_status not in allowed:
            raise ConflictError(
                f"Invalid incident status transition from '{incident.status.value}' "
                f"to '{new_status.value}'."
            )
        now = datetime.now(UTC)
        incident.status = new_status
        incident.updated_at = now
        if new_status in {WorkflowStatus.RESOLVED, WorkflowStatus.DISMISSED}:
            incident.resolved_at = now
            await self._session.execute(
                update(Anomaly)
                .where(
                    Anomaly.incident_id == incident.id,
                    Anomaly.status.in_([WorkflowStatus.OPEN, WorkflowStatus.INVESTIGATING]),
                )
                .values(status=new_status)
            )
        await self._session.flush()
        return incident

    # ------------------------------------------------------------------
    # AI Explanations (Hash-Cached & Mode-Aware) & Scoped Chat History
    # ------------------------------------------------------------------

    async def get_cached_explanation(
        self,
        *,
        incident_id: UUID,
        explanation_type: AIExplanationType,
        evidence_bundle_hash: str,
        required_mode: AIGenerationMode | None = None,
    ) -> AIExplanation | None:
        conds: list[Any] = [
            AIExplanation.incident_id == incident_id,
            AIExplanation.explanation_type == explanation_type,
            AIExplanation.evidence_bundle_hash == evidence_bundle_hash,
        ]
        if required_mode is not None:
            conds.append(AIExplanation.generation_mode == required_mode)
        return (
            await self._session.execute(
                select(AIExplanation)
                .where(*conds)
                .order_by(AIExplanation.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

    async def save_explanation(
        self,
        *,
        incident_id: UUID,
        source_type: DataSourceType,
        generation_mode: AIGenerationMode,
        model_name: str | None,
        explanation_type: AIExplanationType,
        evidence_bundle_hash: str,
        structured_output: dict[str, Any],
        markdown_body: str,
        troubleshooting_steps: list[str],
        latency_ms: int,
    ) -> AIExplanation:
        row = AIExplanation(
            incident_id=incident_id,
            source_type=source_type,
            generation_mode=generation_mode,
            model_name=model_name,
            explanation_type=explanation_type,
            evidence_bundle_hash=evidence_bundle_hash,
            structured_output=structured_output,
            markdown_body=markdown_body,
            troubleshooting_steps=troubleshooting_steps,
            latency_ms=latency_ms,
        )
        self._session.add(row)
        await self._session.flush()
        return row

    async def list_explanations(self, incident_id: UUID) -> list[AIExplanation]:
        return list(
            (
                await self._session.execute(
                    select(AIExplanation)
                    .where(AIExplanation.incident_id == incident_id)
                    .order_by(AIExplanation.created_at.desc())
                )
            )
            .scalars()
            .all()
        )

    async def list_chat_messages(self, incident_id: UUID, *, limit: int = 50) -> list[ChatMessage]:
        return list(
            (
                await self._session.execute(
                    select(ChatMessage)
                    .where(ChatMessage.incident_id == incident_id)
                    .order_by(ChatMessage.created_at.asc())
                    .limit(limit)
                )
            )
            .scalars()
            .all()
        )

    async def count_chat_messages(self, incident_id: UUID) -> int:
        return int(
            (
                await self._session.execute(
                    select(func.count(ChatMessage.id)).where(
                        ChatMessage.incident_id == incident_id
                    )
                )
            ).scalar_one()
        )

    async def append_chat_message(
        self,
        *,
        session_id: UUID,
        incident_id: UUID,
        source_type: DataSourceType,
        role: str,
        content: str,
        cited_evidence_ids: list[str],
        generation_mode: AIGenerationMode | None,
    ) -> ChatMessage:
        row = ChatMessage(
            session_id=session_id,
            incident_id=incident_id,
            source_type=source_type,
            role=role,
            content=content,
            cited_evidence_ids=cited_evidence_ids,
            generation_mode=generation_mode,
        )
        self._session.add(row)
        await self._session.flush()
        return row
