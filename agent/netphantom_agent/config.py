"""Configuration schema for the standalone NetPhantom Local Monitoring Agent.

Enforces TLS by default (SEC-003) and keeps packet inspection disabled by default (DEC-005).
"""

from __future__ import annotations

from urllib.parse import urlparse

from pydantic import BaseModel, Field, SecretStr, model_validator


class AgentConfig(BaseModel):
    """Validated host-side agent configuration."""

    server_url: str
    agent_id: str
    agent_token: SecretStr
    interval_seconds: int = Field(default=5, ge=2, le=60)
    allow_insecure_localhost: bool = False
    # P2 Stretch — MUST default to False and require explicit local host consent (SEC-004, DEC-005)
    enable_packet_inspection: bool = False
    max_buffer_mb: int = Field(default=50, ge=5, le=200)
    max_buffer_hours: int = Field(default=24, ge=1, le=72)

    @model_validator(mode="after")
    def validate_transport_security(self) -> AgentConfig:
        parsed = urlparse(self.server_url)
        if parsed.scheme == "https":
            return self
        is_localhost = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        if parsed.scheme == "http" and self.allow_insecure_localhost and is_localhost:
            return self
        raise ValueError(
            "server_url must use https:// (plaintext http:// is permitted only for localhost "
            "with allow_insecure_localhost=True)."
        )
