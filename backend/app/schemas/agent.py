"""Local agent enrollment, configuration, and revocation schemas (SEC-002, SEC-008)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

from app.core.validation import validate_probe_target
from app.models.enums import AgentStatus
from app.schemas.common import StrictSchema


class ProbeConfigSchema(StrictSchema):
    interval_seconds: int = Field(default=5, ge=2, le=60)
    ping_targets: list[str] = Field(
        default_factory=lambda: ["1.1.1.1", "8.8.8.8"], min_length=1, max_length=6
    )
    dns_domains: list[str] = Field(
        default_factory=lambda: ["example.com"], min_length=1, max_length=6
    )
    reference_dns: str = Field(default="1.1.1.1")
    probes_per_cycle: int = Field(default=5, ge=1, le=10)

    @field_validator("ping_targets")
    @classmethod
    def validate_ping_targets(cls, targets: list[str]) -> list[str]:
        return [validate_probe_target(t, allow_private_lan=False) for t in targets]

    @field_validator("dns_domains")
    @classmethod
    def validate_dns_domains(cls, domains: list[str]) -> list[str]:
        return [validate_probe_target(d, allow_private_lan=False) for d in domains]

    @field_validator("reference_dns")
    @classmethod
    def validate_reference_dns(cls, resolver: str) -> str:
        return validate_probe_target(resolver, allow_private_lan=False)


class AgentEnrollRequest(StrictSchema):
    agent_name: str = Field(min_length=2, max_length=120)
    probe_config: ProbeConfigSchema = Field(default_factory=ProbeConfigSchema)


class AgentEnrollResponse(BaseModel):
    """Returned ONCE on enrollment — raw token is never persisted or returned again."""

    agent_id: UUID
    device_id: UUID
    agent_name: str
    status: AgentStatus
    token_prefix: str
    one_time_token: str
    probe_config: dict[str, Any]
    warning: str = (
        "Store this token locally in your agent environment. "
        "Only its SHA-256 hash is stored and it will never be shown again."
    )


class AgentSummaryResponse(BaseModel):
    """Non-secret agent representation — strictly omits token_hash and raw tokens."""

    agent_id: UUID
    device_id: UUID | None = None
    owner_user_id: UUID
    agent_name: str
    token_prefix: str
    status: AgentStatus
    agent_version: str | None = None
    os_name: str | None = None
    os_version: str | None = None
    capabilities: dict[str, Any]
    packet_inspection_opted_in: bool
    probe_config: dict[str, Any]
    last_heartbeat_at: datetime | None = None
    revoked_at: datetime | None = None
    created_at: datetime


class AgentListResponse(BaseModel):
    source_type: str = "REAL_AGENT"
    items: list[AgentSummaryResponse]
    total: int


class AgentConfigUpdateRequest(StrictSchema):
    probe_config: ProbeConfigSchema


class AgentRevokeResponse(BaseModel):
    agent_id: UUID
    status: AgentStatus
    revoked_at: datetime


class AgentIdentityResponse(BaseModel):
    """Returned to an authenticated local agent proving scoped token validity."""

    agent_id: UUID
    agent_name: str
    status: AgentStatus
    probe_config: dict[str, Any]
    packet_inspection_opted_in: bool


class AgentHeartbeatRequest(StrictSchema):
    """Read-only host liveness and capability report sent by an enrolled local agent."""

    agent_version: str = Field(min_length=1, max_length=32)
    os_name: str | None = Field(default=None, max_length=64)
    os_version: str | None = Field(default=None, max_length=128)
    capabilities: dict[str, Any] = Field(default_factory=dict)
    packet_inspection_opted_in: bool = False
    uptime_seconds: float | None = Field(default=None, ge=0.0)
    buffer_pending_count: int = Field(default=0, ge=0)
    dropped_buffer_count: int = Field(default=0, ge=0)


class AgentHeartbeatResponse(BaseModel):
    """Backend acknowledgement returning current probe configuration."""

    agent_id: UUID
    status: AgentStatus
    server_time_utc: datetime
    probe_config: dict[str, Any]
    pending_commands: list[dict[str, Any]] = Field(default_factory=list)


class TelemetryRecordIn(StrictSchema):
    """Single REAL_AGENT telemetry record matching PostgreSQL network_metrics constraints."""

    sequence_no: int = Field(ge=1)
    recorded_at: datetime
    latency_avg_ms: float | None = Field(default=None, ge=0.0)
    latency_p95_ms: float | None = Field(default=None, ge=0.0)
    jitter_ms: float | None = Field(default=None, ge=0.0)
    packet_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    gateway_rtt_ms: float | None = Field(default=None, ge=0.0)
    gateway_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    dns_rtt_ms: float | None = Field(default=None, ge=0.0)
    dns_rcode: str | None = Field(default=None, max_length=16)
    dns_resolver: str | None = Field(default=None, max_length=64)
    internet_reachable: bool | None = None
    throughput_rx_kbps: float | None = Field(default=None, ge=0.0)
    throughput_tx_kbps: float | None = Field(default=None, ge=0.0)
    interface_errors: int | None = Field(default=None, ge=0)
    link_utilization_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    connection_failures: int = Field(default=0, ge=0)
    probe_details: dict[str, Any] = Field(default_factory=dict)


class AgentTelemetryBatchRequest(StrictSchema):
    """Idempotent REAL_AGENT telemetry batch (1-200 records, NP-ARCH-05)."""

    batch_id: UUID
    source_type: Literal["REAL_AGENT"] = "REAL_AGENT"
    records: list[TelemetryRecordIn] = Field(min_length=1, max_length=200)


class AgentTelemetryBatchResponse(BaseModel):
    """202 Accepted response confirming persisted and deduplicated record counts."""

    batch_id: UUID
    source_type: Literal["REAL_AGENT"] = "REAL_AGENT"
    session_id: UUID
    accepted_count: int = Field(ge=0)
    deduplicated_count: int = Field(ge=0)
    anomalies_triggered: int = Field(default=0, ge=0)
