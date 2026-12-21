"""Settings, operator preferences, and audit log schemas (FR-030, FR-031, SEC-001, SEC-014)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.enums import AuditActorType
from app.schemas.common import StrictSchema


class RetentionPolicySummary(BaseModel):
    real_raw_metrics_days: int = 7
    simulated_raw_metrics_hours: int = 72
    incidents_and_reports_days: int = 90
    audit_logs_days: int = 180


class SystemSettingsResponse(BaseModel):
    """Strictly non-sensitive operational metadata — never exposes credentials or API keys."""

    app_name: str
    version: str
    database_status: Literal["connected", "degraded"]
    database_engine: Literal["postgresql"] = "postgresql"
    realtime_transport_mode: Literal["http_polling", "websocket"]
    ai_mode: Literal["gemini_configured", "deterministic_fallback"]
    gemini_model: str
    gemini_timeout_seconds: int
    demo_sandbox_enabled: bool
    packet_inspection_policy: str = (
        "Disabled by default (P2 stretch). Local host opt-in only; "
        "header metadata only; cannot be enabled remotely."
    )
    read_only_network_policy: str = (
        "NetPhantom is strictly read-only and never modifies OS network configurations."
    )
    retention_policy: RetentionPolicySummary = Field(default_factory=RetentionPolicySummary)


class UserPreferencesUpdate(StrictSchema):
    timezone: str | None = Field(default=None, min_length=2, max_length=64)
    table_density: Literal["comfortable", "compact"] | None = None
    reduced_motion: bool | None = None
    default_sensitivity: Literal["conservative", "balanced", "sensitive"] | None = None
    mask_mac_addresses: bool | None = None
    notification_min_severity: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] | None = None


class UserPreferencesResponse(BaseModel):
    timezone: str = "UTC"
    table_density: Literal["comfortable", "compact"] = "comfortable"
    reduced_motion: bool = False
    default_sensitivity: Literal["conservative", "balanced", "sensitive"] = "balanced"
    mask_mac_addresses: bool = True
    notification_min_severity: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "HIGH"


class AuditLogEntryResponse(BaseModel):
    id: int
    actor_type: AuditActorType
    actor_id: str
    action: str
    resource_type: str
    resource_id: str | None = None
    ip_address: str | None = None
    request_id: UUID
    metadata: dict[str, Any]
    created_at: datetime


class AuditLogListResponse(BaseModel):
    items: list[AuditLogEntryResponse]
    total: int
    limit: int
    offset: int
