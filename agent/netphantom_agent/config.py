"""Configuration schema and loader for the standalone NetPhantom Local Monitoring Agent.

Enforces TLS by default (SEC-003), validates UUID agent IDs, protects raw tokens via SecretStr
(SEC-002), and keeps optional packet inspection strictly disabled by default with a mandatory
local host consent gate (DEC-005, SEC-004).
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlparse
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    ValidationError,
    field_validator,
    model_validator,
)

from netphantom_agent.errors import AgentConfigError
from netphantom_agent.probes.validation import validate_hostname, validate_probe_target

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR"]
LogFormat = Literal["json", "text"]


def mask_token_prefix(raw_token: str) -> str:
    """Return a non-secret display prefix for an agent bearer token (never the full secret)."""
    if len(raw_token) <= 10:
        return "***"
    return f"{raw_token[:10]}..."


class AgentConfig(BaseModel):
    """Validated host-side agent configuration."""

    model_config = ConfigDict(extra="forbid")

    server_url: str
    agent_id: str
    agent_token: SecretStr
    interval_seconds: int = Field(default=5, ge=2, le=60)
    probe_interval_seconds: int = Field(default=30, ge=5, le=300)
    heartbeat_interval_seconds: int = Field(default=10, ge=5, le=120)
    dns_targets: tuple[str, ...] = Field(default=("example.com", "cloudflare.com"))
    dns_timeout_seconds: float = Field(default=3.0, ge=0.5, le=10.0)
    dns_max_retries: int = Field(default=1, ge=0, le=3)
    latency_targets: tuple[str, ...] = Field(default=("1.1.1.1", "8.8.8.8"))
    ping_count: int = Field(default=4, ge=1, le=10)
    ping_timeout_ms: int = Field(default=1500, ge=250, le=5000)
    allow_insecure_localhost: bool = False
    # P2 Stretch — MUST default to False and require explicit local host consent (SEC-004, DEC-005)
    enable_packet_inspection: bool = False
    packet_inspection_consent_confirmed: bool = False
    max_buffer_mb: int = Field(default=50, ge=5, le=200)
    max_buffer_hours: int = Field(default=24, ge=1, le=72)
    data_dir: Path | None = None
    log_level: LogLevel = "INFO"
    log_format: LogFormat = "json"

    @field_validator("server_url")
    @classmethod
    def normalize_server_url(cls, value: str) -> str:
        cleaned = value.strip().rstrip("/")
        if not cleaned:
            raise ValueError("server_url must not be empty.")
        return cleaned

    @field_validator("agent_id")
    @classmethod
    def validate_agent_uuid(cls, value: str) -> str:
        cleaned = value.strip()
        try:
            return str(UUID(cleaned))
        except ValueError as exc:
            raise ValueError("agent_id must be a valid UUID string.") from exc

    @field_validator("agent_token")
    @classmethod
    def validate_token_non_empty(cls, value: SecretStr) -> SecretStr:
        raw = value.get_secret_value().strip()
        if len(raw) < 12:
            raise ValueError("agent_token must be at least 12 characters long.")
        return SecretStr(raw)

    @field_validator("dns_targets")
    @classmethod
    def validate_dns_targets(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        if len(value) > 10:
            raise ValueError("dns_targets may contain at most 10 hostnames.")
        return tuple(validate_hostname(item) for item in value)

    @field_validator("latency_targets")
    @classmethod
    def validate_latency_targets(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        if len(value) > 10:
            raise ValueError("latency_targets may contain at most 10 targets.")
        return tuple(validate_probe_target(item) for item in value)

    @model_validator(mode="after")
    def validate_security_invariants(self) -> AgentConfig:
        parsed = urlparse(self.server_url)
        if parsed.scheme == "https":
            pass
        else:
            is_localhost = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
            if not (parsed.scheme == "http" and self.allow_insecure_localhost and is_localhost):
                raise ValueError(
                    "server_url must use https:// (plaintext http:// is permitted only for "
                    "localhost with allow_insecure_localhost=True)."
                )

        if self.enable_packet_inspection and not self.packet_inspection_consent_confirmed:
            raise ValueError(
                "enable_packet_inspection requires explicit local host consent "
                "(packet_inspection_consent_confirmed=True / --i-consent-header-metadata-only)."
            )

        return self

    def safe_summary(self) -> dict[str, Any]:
        """Return a non-secret configuration summary safe for logs and terminal output."""
        return {
            "server_url": self.server_url,
            "agent_id": self.agent_id,
            "token_prefix": mask_token_prefix(self.agent_token.get_secret_value()),
            "interval_seconds": self.interval_seconds,
            "probe_interval_seconds": self.probe_interval_seconds,
            "heartbeat_interval_seconds": self.heartbeat_interval_seconds,
            "dns_targets": list(self.dns_targets),
            "dns_timeout_seconds": self.dns_timeout_seconds,
            "dns_max_retries": self.dns_max_retries,
            "latency_targets": list(self.latency_targets),
            "ping_count": self.ping_count,
            "ping_timeout_ms": self.ping_timeout_ms,
            "allow_insecure_localhost": self.allow_insecure_localhost,
            "enable_packet_inspection": self.enable_packet_inspection,
            "max_buffer_mb": self.max_buffer_mb,
            "max_buffer_hours": self.max_buffer_hours,
            "data_dir": str(self.data_dir) if self.data_dir else None,
            "log_level": self.log_level,
            "log_format": self.log_format,
        }


def _parse_bool(raw: str) -> bool:
    normalized = raw.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off", ""}:
        return False
    raise AgentConfigError(f"Invalid boolean configuration value: {raw!r}")


def _read_env_file(path: Path) -> dict[str, str]:
    """Read a simple KEY=VALUE local environment file without third-party dependencies."""
    if not path.exists():
        raise AgentConfigError(f"Environment file not found: {path}")
    if not path.is_file():
        raise AgentConfigError(f"Environment file path is not a regular file: {path}")

    parsed: dict[str, str] = {}
    for line_no, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            raise AgentConfigError(
                f"Malformed line {line_no} in env file {path} (expected KEY=VALUE)."
            )
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        parsed[key] = value
    return parsed


def load_agent_config(
    *,
    env: Mapping[str, str] | None = None,
    env_file: Path | None = None,
    cli_overrides: Mapping[str, Any] | None = None,
) -> AgentConfig:
    """Load and validate AgentConfig with precedence: cli_overrides > env > env_file > defaults."""
    merged_env: dict[str, str] = {}
    if env_file is not None:
        merged_env.update(_read_env_file(env_file))
    source_env = os.environ if env is None else env
    merged_env.update({k: v for k, v in source_env.items() if k.startswith("NETPHANTOM_")})

    payload: dict[str, Any] = {}
    if "NETPHANTOM_SERVER_URL" in merged_env:
        payload["server_url"] = merged_env["NETPHANTOM_SERVER_URL"]
    if "NETPHANTOM_AGENT_ID" in merged_env:
        payload["agent_id"] = merged_env["NETPHANTOM_AGENT_ID"]
    if "NETPHANTOM_AGENT_TOKEN" in merged_env:
        payload["agent_token"] = SecretStr(merged_env["NETPHANTOM_AGENT_TOKEN"])
    if "NETPHANTOM_INTERVAL_SECONDS" in merged_env:
        payload["interval_seconds"] = int(merged_env["NETPHANTOM_INTERVAL_SECONDS"])
    if "NETPHANTOM_PROBE_INTERVAL_SECONDS" in merged_env:
        payload["probe_interval_seconds"] = int(merged_env["NETPHANTOM_PROBE_INTERVAL_SECONDS"])
    if "NETPHANTOM_DNS_TARGETS" in merged_env:
        raw_dns = merged_env["NETPHANTOM_DNS_TARGETS"].strip()
        payload["dns_targets"] = tuple(p.strip() for p in raw_dns.split(",") if p.strip())
    if "NETPHANTOM_DNS_TIMEOUT_SECONDS" in merged_env:
        payload["dns_timeout_seconds"] = float(merged_env["NETPHANTOM_DNS_TIMEOUT_SECONDS"])
    if "NETPHANTOM_DNS_MAX_RETRIES" in merged_env:
        payload["dns_max_retries"] = int(merged_env["NETPHANTOM_DNS_MAX_RETRIES"])
    if "NETPHANTOM_LATENCY_TARGETS" in merged_env:
        raw_lat = merged_env["NETPHANTOM_LATENCY_TARGETS"].strip()
        payload["latency_targets"] = tuple(p.strip() for p in raw_lat.split(",") if p.strip())
    if "NETPHANTOM_PING_COUNT" in merged_env:
        payload["ping_count"] = int(merged_env["NETPHANTOM_PING_COUNT"])
    if "NETPHANTOM_PING_TIMEOUT_MS" in merged_env:
        payload["ping_timeout_ms"] = int(merged_env["NETPHANTOM_PING_TIMEOUT_MS"])
    if "NETPHANTOM_HEARTBEAT_INTERVAL_SECONDS" in merged_env:
        payload["heartbeat_interval_seconds"] = int(
            merged_env["NETPHANTOM_HEARTBEAT_INTERVAL_SECONDS"]
        )
    if "NETPHANTOM_ALLOW_INSECURE_LOCALHOST" in merged_env:
        payload["allow_insecure_localhost"] = _parse_bool(
            merged_env["NETPHANTOM_ALLOW_INSECURE_LOCALHOST"]
        )
    if "NETPHANTOM_ENABLE_PACKET_INSPECTION" in merged_env:
        payload["enable_packet_inspection"] = _parse_bool(
            merged_env["NETPHANTOM_ENABLE_PACKET_INSPECTION"]
        )
    if "NETPHANTOM_PACKET_INSPECTION_CONSENT" in merged_env:
        payload["packet_inspection_consent_confirmed"] = _parse_bool(
            merged_env["NETPHANTOM_PACKET_INSPECTION_CONSENT"]
        )
    if "NETPHANTOM_MAX_BUFFER_MB" in merged_env:
        payload["max_buffer_mb"] = int(merged_env["NETPHANTOM_MAX_BUFFER_MB"])
    if "NETPHANTOM_MAX_BUFFER_HOURS" in merged_env:
        payload["max_buffer_hours"] = int(merged_env["NETPHANTOM_MAX_BUFFER_HOURS"])
    if "NETPHANTOM_DATA_DIR" in merged_env and merged_env["NETPHANTOM_DATA_DIR"].strip():
        payload["data_dir"] = Path(merged_env["NETPHANTOM_DATA_DIR"].strip())
    if "NETPHANTOM_LOG_LEVEL" in merged_env:
        payload["log_level"] = merged_env["NETPHANTOM_LOG_LEVEL"].strip().upper()
    if "NETPHANTOM_LOG_FORMAT" in merged_env:
        payload["log_format"] = merged_env["NETPHANTOM_LOG_FORMAT"].strip().lower()

    if cli_overrides:
        for key, value in cli_overrides.items():
            if value is not None:
                if key == "agent_token" and isinstance(value, str):
                    payload[key] = SecretStr(value)
                else:
                    payload[key] = value

    try:
        return AgentConfig(**payload)
    except ValidationError as exc:
        issues = "; ".join(
            f"{'.'.join(str(p) for p in err['loc']) or 'config'}: {err['msg']}"
            for err in exc.errors(include_url=False, include_input=False)
        )
        raise AgentConfigError(f"Invalid agent configuration: {issues}") from exc
    except (ValueError, TypeError) as exc:
        raise AgentConfigError(f"Invalid agent configuration: {exc}") from exc
