"""Local agent enrollment, configuration, and revocation schemas (SEC-002, SEC-008)."""

from __future__ import annotations

from datetime import datetime
from typing import Any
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
