"""ORM models for incidents, anomalies, diagnostic_evidence, ai_explanations, and chat_messages."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Double,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import (
    AIExplanationType,
    AIGenerationMode,
    DataSourceType,
    DetectorMethod,
    RootCauseCategory,
    Severity,
    WorkflowStatus,
    pg_enum,
)


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (
        CheckConstraint("confidence_score BETWEEN 0 AND 1", name="incidents_conf_range"),
        Index("idx_incidents_source_status_time", "source_type", "status", text("opened_at DESC")),
        Index("idx_incidents_cause", "source_type", "root_cause_category"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    source_type: Mapped[DataSourceType] = mapped_column(
        pg_enum(DataSourceType, "data_source_type"), nullable=False
    )
    session_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    primary_device_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("devices.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    severity: Mapped[Severity] = mapped_column(pg_enum(Severity, "severity_enum"), nullable=False)
    status: Mapped[WorkflowStatus] = mapped_column(
        pg_enum(WorkflowStatus, "workflow_status_enum"),
        nullable=False,
        default=WorkflowStatus.OPEN,
        server_default=text("'OPEN'"),
    )
    root_cause_category: Mapped[RootCauseCategory] = mapped_column(
        pg_enum(RootCauseCategory, "root_cause_category_enum"), nullable=False
    )
    confidence_score: Mapped[Decimal] = mapped_column(Numeric(4, 3), nullable=False)
    confidence_breakdown: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    hypotheses: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    blast_radius: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    opened_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class Anomaly(Base):
    __tablename__ = "anomalies"
    __table_args__ = (
        Index(
            "idx_anomalies_source_status_time", "source_type", "status", text("detected_at DESC")
        ),
        Index("idx_anomalies_incident", "incident_id"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    source_type: Mapped[DataSourceType] = mapped_column(
        pg_enum(DataSourceType, "data_source_type"), nullable=False
    )
    session_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    device_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    incident_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True
    )
    anomaly_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[Severity] = mapped_column(pg_enum(Severity, "severity_enum"), nullable=False)
    status: Mapped[WorkflowStatus] = mapped_column(
        pg_enum(WorkflowStatus, "workflow_status_enum"),
        nullable=False,
        default=WorkflowStatus.OPEN,
        server_default=text("'OPEN'"),
    )
    detector_method: Mapped[DetectorMethod] = mapped_column(
        pg_enum(DetectorMethod, "detector_method_enum"), nullable=False
    )
    anomaly_score: Mapped[float] = mapped_column(Double, nullable=False)
    baseline_snapshot: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    observed_snapshot: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    feature_contributions: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    detected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DiagnosticEvidence(Base):
    __tablename__ = "diagnostic_evidence"
    __table_args__ = (Index("idx_evidence_incident", "incident_id"),)

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    incident_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False
    )
    source_type: Mapped[DataSourceType] = mapped_column(
        pg_enum(DataSourceType, "data_source_type"), nullable=False
    )
    metric_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("network_metrics.id", ondelete="SET NULL"), nullable=True
    )
    evidence_type: Mapped[str] = mapped_column(String(64), nullable=False)
    metric_name: Mapped[str] = mapped_column(String(64), nullable=False)
    observed_value: Mapped[str] = mapped_column(String(128), nullable=False)
    baseline_value: Mapped[str | None] = mapped_column(String(128), nullable=True)
    deviation_sigma: Mapped[float | None] = mapped_column(Double, nullable=True)
    weight: Mapped[Decimal] = mapped_column(Numeric(4, 3), nullable=False)
    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class AIExplanation(Base):
    __tablename__ = "ai_explanations"
    __table_args__ = (Index("idx_ai_explanations_incident", "incident_id"),)

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    incident_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False
    )
    source_type: Mapped[DataSourceType] = mapped_column(
        pg_enum(DataSourceType, "data_source_type"), nullable=False
    )
    generation_mode: Mapped[AIGenerationMode] = mapped_column(
        pg_enum(AIGenerationMode, "ai_generation_mode_enum"), nullable=False
    )
    model_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    explanation_type: Mapped[AIExplanationType] = mapped_column(
        pg_enum(AIExplanationType, "ai_explanation_type_enum"), nullable=False
    )
    evidence_bundle_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    structured_output: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    markdown_body: Mapped[str] = mapped_column(Text, nullable=False)
    troubleshooting_steps: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    latency_ms: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    token_usage: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    __table_args__ = (
        CheckConstraint("role IN ('user', 'assistant')", name="chat_role_valid"),
        Index("idx_chat_scope_time", "session_id", "incident_id", text("created_at ASC")),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    session_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    incident_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("incidents.id", ondelete="CASCADE"), nullable=True
    )
    source_type: Mapped[DataSourceType] = mapped_column(
        pg_enum(DataSourceType, "data_source_type"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    cited_evidence_ids: Mapped[list[str]] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    generation_mode: Mapped[AIGenerationMode | None] = mapped_column(
        pg_enum(AIGenerationMode, "ai_generation_mode_enum"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
