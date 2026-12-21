"""Shared real-time event envelope for HTTP polling (Embarko) and optional local WebSockets."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.enums import DataSourceType


class RealtimeEventEnvelope(BaseModel):
    """Canonical event structure identical across HTTP polling and optional WebSockets."""

    event_id: str
    cursor: int = Field(ge=1)
    event_type: str
    source_type: DataSourceType
    channel: str
    emitted_at: datetime
    payload: dict[str, Any]


class RealtimePollResponse(BaseModel):
    """Response contract for GET /api/v1/realtime/poll (required on Embarko per ADR-019)."""

    transport: Literal["HTTP_POLLING"] = "HTTP_POLLING"
    next_cursor: int = Field(ge=0)
    suggested_poll_interval_ms: int = Field(default=2000, ge=1000, le=30000)
    events: list[RealtimeEventEnvelope]
