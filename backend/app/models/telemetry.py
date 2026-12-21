"""ORM models for provenance-isolated sessions (`monitoring_sessions`) and `network_metrics`."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Double,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import DataSourceType, SessionStatus, pg_enum


class MonitoringSession(Base):
    __tablename__ = "monitoring_sessions"
    __table_args__ = (
        CheckConstraint(
            "(source_type = 'REAL_AGENT' AND agent_registration_id IS NOT NULL "
            "AND simulated_network_id IS NULL AND is_demo_sandbox = FALSE) OR "
            "(source_type = 'SIMULATED_ENGINE' AND simulated_network_id IS NOT NULL "
            "AND agent_registration_id IS NULL)",
            name="sessions_provenance",
        ),
        CheckConstraint("tick_interval_ms BETWEEN 200 AND 60000", name="sessions_tick_bounds"),
        CheckConstraint("speed_multiplier IN (1.0, 2.0, 5.0)", name="sessions_speed_enum"),
        Index("idx_sessions_source_status", "source_type", "status", text("last_activity_at DESC")),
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
    agent_registration_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("agent_registrations.id", ondelete="CASCADE"),
        nullable=True,
    )
    simulated_network_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("simulated_networks.id", ondelete="CASCADE"),
        nullable=True,
    )
    created_by_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    is_demo_sandbox: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    prng_seed: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tick_interval_ms: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1000, server_default=text("1000")
    )
    speed_multiplier: Mapped[float] = mapped_column(
        Double, nullable=False, default=1.0, server_default=text("1.0")
    )
    current_tick: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    sensitivity_profile: Mapped[str] = mapped_column(
        String(24), nullable=False, default="balanced", server_default=text("'balanced'")
    )
    status: Mapped[SessionStatus] = mapped_column(
        pg_enum(SessionStatus, "session_status_enum"),
        nullable=False,
        default=SessionStatus.RUNNING,
        server_default=text("'RUNNING'"),
    )
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_activity_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class NetworkMetric(Base):
    __tablename__ = "network_metrics"
    __table_args__ = (
        CheckConstraint("latency_avg_ms IS NULL OR latency_avg_ms >= 0", name="metrics_lat_nonneg"),
        CheckConstraint("latency_p95_ms IS NULL OR latency_p95_ms >= 0", name="metrics_p95_nonneg"),
        CheckConstraint("jitter_ms IS NULL OR jitter_ms >= 0", name="metrics_jitter_nonneg"),
        CheckConstraint(
            "packet_loss_pct IS NULL OR packet_loss_pct BETWEEN 0 AND 100",
            name="metrics_loss_range",
        ),
        CheckConstraint(
            "gateway_rtt_ms IS NULL OR gateway_rtt_ms >= 0", name="metrics_gw_rtt_nonneg"
        ),
        CheckConstraint(
            "gateway_loss_pct IS NULL OR gateway_loss_pct BETWEEN 0 AND 100",
            name="metrics_gw_loss_range",
        ),
        CheckConstraint("dns_rtt_ms IS NULL OR dns_rtt_ms >= 0", name="metrics_dns_nonneg"),
        CheckConstraint(
            "throughput_rx_kbps IS NULL OR throughput_rx_kbps >= 0", name="metrics_rx_nonneg"
        ),
        CheckConstraint(
            "throughput_tx_kbps IS NULL OR throughput_tx_kbps >= 0", name="metrics_tx_nonneg"
        ),
        CheckConstraint(
            "interface_errors IS NULL OR interface_errors >= 0", name="metrics_err_nonneg"
        ),
        CheckConstraint(
            "link_utilization_pct IS NULL OR link_utilization_pct BETWEEN 0 AND 100",
            name="metrics_util_range",
        ),
        CheckConstraint("connection_failures >= 0", name="metrics_conn_fail_nonneg"),
        Index(
            "uq_metrics_agent_batch",
            "session_id",
            "batch_id",
            "sequence_no",
            unique=True,
            postgresql_where=text("batch_id IS NOT NULL"),
        ),
        Index(
            "idx_metrics_source_device_time",
            "source_type",
            "device_id",
            text("recorded_at DESC"),
        ),
        Index("idx_metrics_session_time", "session_id", text("recorded_at DESC")),
        Index("idx_metrics_recorded_brin", "recorded_at", postgresql_using="brin"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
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
    batch_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), nullable=True)
    sequence_no: Mapped[int | None] = mapped_column(Integer, nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    latency_avg_ms: Mapped[float | None] = mapped_column(Double, nullable=True)
    latency_p95_ms: Mapped[float | None] = mapped_column(Double, nullable=True)
    jitter_ms: Mapped[float | None] = mapped_column(Double, nullable=True)
    packet_loss_pct: Mapped[float | None] = mapped_column(Double, nullable=True)
    gateway_rtt_ms: Mapped[float | None] = mapped_column(Double, nullable=True)
    gateway_loss_pct: Mapped[float | None] = mapped_column(Double, nullable=True)
    dns_rtt_ms: Mapped[float | None] = mapped_column(Double, nullable=True)
    dns_rcode: Mapped[str | None] = mapped_column(String(16), nullable=True)
    dns_resolver: Mapped[str | None] = mapped_column(String(64), nullable=True)
    internet_reachable: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    throughput_rx_kbps: Mapped[float | None] = mapped_column(Double, nullable=True)
    throughput_tx_kbps: Mapped[float | None] = mapped_column(Double, nullable=True)
    interface_errors: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    link_utilization_pct: Mapped[float | None] = mapped_column(Double, nullable=True)
    connection_failures: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    probe_details: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
