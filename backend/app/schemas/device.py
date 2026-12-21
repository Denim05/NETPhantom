"""Provenance-isolated device inventory Pydantic v2 schemas (FR-010, FR-012)."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel

from app.models.enums import DataSourceType, DeviceType


class DeviceResponse(BaseModel):
    id: UUID
    source_type: DataSourceType
    agent_registration_id: UUID | None = None
    simulation_node_id: UUID | None = None
    name: str
    device_type: DeviceType
    primary_ip: str | None = None
    os_platform: str | None = None
    status: str
    metadata: dict[str, Any]
    last_seen_at: datetime | None = None
    created_at: datetime


class DeviceListResponse(BaseModel):
    source_type: DataSourceType
    items: list[DeviceResponse]
    total: int
