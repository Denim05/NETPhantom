"""ORM models for PhantomSim topologies (`simulated_networks`, nodes, links, hidden faults)."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Double,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import DeviceType, FaultType, LinkState, pg_enum


class SimulatedNetwork(Base):
    __tablename__ = "simulated_networks"

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    owner_user_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(
        Text, nullable=False, default="", server_default=text("''")
    )
    is_preset: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    preset_key: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    schema_version: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="netphantom.topology.v1",
        server_default=text("'netphantom.topology.v1'"),
    )
    default_seed: Mapped[int] = mapped_column(
        Integer, nullable=False, default=42, server_default=text("42")
    )
    canvas_viewport: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )


class SimulationNode(Base):
    __tablename__ = "simulation_nodes"
    __table_args__ = (
        UniqueConstraint("network_id", "node_key", name="uq_sim_nodes_network_key"),
        CheckConstraint(
            "node_type IN ('endpoint', 'router', 'server', 'dns_service')",
            name="sim_node_type_valid",
        ),
        CheckConstraint("base_latency_ms >= 0", name="sim_node_latency_nonneg"),
        CheckConstraint("capacity_mbps > 0", name="sim_node_capacity_pos"),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    network_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("simulated_networks.id", ondelete="CASCADE"),
        nullable=False,
    )
    node_key: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    node_type: Mapped[DeviceType] = mapped_column(
        pg_enum(DeviceType, "device_type_enum"), nullable=False
    )
    ip_label: Mapped[str] = mapped_column(String(64), nullable=False)
    pos_x: Mapped[float] = mapped_column(
        Double, nullable=False, default=0.0, server_default=text("0")
    )
    pos_y: Mapped[float] = mapped_column(
        Double, nullable=False, default=0.0, server_default=text("0")
    )
    base_latency_ms: Mapped[float] = mapped_column(
        Double, nullable=False, default=1.0, server_default=text("1.0")
    )
    capacity_mbps: Mapped[float] = mapped_column(
        Double, nullable=False, default=1000.0, server_default=text("1000.0")
    )
    config: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )


class SimulationLink(Base):
    __tablename__ = "simulation_links"
    __table_args__ = (
        CheckConstraint("source_node_id <> target_node_id", name="sim_link_no_self_loop"),
        CheckConstraint("bandwidth_mbps > 0", name="sim_link_bw_pos"),
        CheckConstraint("base_latency_ms >= 0", name="sim_link_latency_nonneg"),
        CheckConstraint("base_jitter_ms >= 0", name="sim_link_jitter_nonneg"),
        CheckConstraint("base_packet_loss_pct BETWEEN 0 AND 100", name="sim_link_loss_range"),
        UniqueConstraint(
            "network_id", "source_node_id", "target_node_id", name="uq_sim_links_endpoints"
        ),
    )

    id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
        server_default=text("gen_random_uuid()"),
    )
    network_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("simulated_networks.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_node_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("simulation_nodes.id", ondelete="CASCADE"),
        nullable=False,
    )
    target_node_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("simulation_nodes.id", ondelete="CASCADE"),
        nullable=False,
    )
    bandwidth_mbps: Mapped[float] = mapped_column(
        Double, nullable=False, default=100.0, server_default=text("100.0")
    )
    base_latency_ms: Mapped[float] = mapped_column(
        Double, nullable=False, default=5.0, server_default=text("5.0")
    )
    base_jitter_ms: Mapped[float] = mapped_column(
        Double, nullable=False, default=0.5, server_default=text("0.5")
    )
    base_packet_loss_pct: Mapped[float] = mapped_column(
        Double, nullable=False, default=0.0, server_default=text("0.0")
    )
    initial_state: Mapped[LinkState] = mapped_column(
        pg_enum(LinkState, "link_state_enum"),
        nullable=False,
        default=LinkState.UP,
        server_default=text("'UP'"),
    )


class FaultScenario(Base):
    """Hidden ground-truth fault log (SIM-008, ADR-012 — never accessed by PhantomAI)."""

    __tablename__ = "fault_scenarios"
    __table_args__ = (
        CheckConstraint(
            "(target_node_id IS NOT NULL AND target_link_id IS NULL) OR "
            "(target_node_id IS NULL AND target_link_id IS NOT NULL)",
            name="fault_single_target",
        ),
        Index("idx_faults_session_active", "session_id", "is_active"),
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
    target_node_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("simulation_nodes.id", ondelete="CASCADE"), nullable=True
    )
    target_link_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("simulation_links.id", ondelete="CASCADE"), nullable=True
    )
    fault_type: Mapped[FaultType] = mapped_column(
        pg_enum(FaultType, "fault_type_enum"), nullable=False
    )
    parameters: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    injected_at_tick: Mapped[int] = mapped_column(Integer, nullable=False)
    cleared_at_tick: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
