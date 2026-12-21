"""ORM model for provenance-isolated endpoint & node inventory (`devices`)."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.enums import DataSourceType, DeviceType, pg_enum


class Device(Base):
    __tablename__ = "devices"
    __table_args__ = (
        CheckConstraint(
            "(source_type = 'REAL_AGENT' AND agent_registration_id IS NOT NULL "
            "AND simulation_node_id IS NULL) OR "
            "(source_type = 'SIMULATED_ENGINE' AND simulation_node_id IS NOT NULL "
            "AND agent_registration_id IS NULL)",
            name="devices_provenance",
        ),
        Index("idx_devices_source_status", "source_type", "status"),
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
        unique=True,
        nullable=True,
    )
    simulation_node_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True),
        ForeignKey("simulation_nodes.id", ondelete="CASCADE"),
        unique=True,
        nullable=True,
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    device_type: Mapped[DeviceType] = mapped_column(
        pg_enum(DeviceType, "device_type_enum"), nullable=False
    )
    primary_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    os_platform: Mapped[str | None] = mapped_column(String(64), nullable=True)
    device_metadata: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="OFFLINE", server_default=text("'OFFLINE'")
    )
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
