"""NetPhantom Backend — Application Configuration.

All secrets and environment-specific settings are loaded strictly via environment variables.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime configuration validated on startup."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "NetPhantom"
    app_version: str = "0.1.0-foundation"
    app_env: Literal["development", "staging", "production", "test"] = "development"
    log_level: str = "INFO"
    port: int = Field(default=8000, ge=1, le=65535)

    # PostgreSQL 16+ required — never silently substitute SQLite (DEC-001, OPT-DEC-01)
    database_url: SecretStr = Field(
        default=SecretStr(
            "postgresql+asyncpg://netphantom:netphantom_local_dev@localhost:5433/netphantom"
        )
    )
    db_pool_size: int = Field(default=2, ge=1, le=20)
    db_max_overflow: int = Field(default=3, ge=0, le=20)
    db_pool_recycle_seconds: int = Field(default=300, ge=30, le=3600)
    db_pool_timeout_seconds: float = Field(default=10.0, ge=1.0, le=60.0)
    db_connect_timeout_seconds: float = Field(default=5.0, ge=1.0, le=30.0)
    db_command_timeout_seconds: float = Field(default=15.0, ge=1.0, le=120.0)
    db_ssl_mode: Literal["auto", "verify-full", "verify-ca", "require", "disable"] = "auto"
    db_ssl_root_cert: str = ""
    db_pgbouncer_compat: bool = False

    # Operator Auth & Demo Sandbox (DEC-003, OPT-DEC-02)
    jwt_secret_key: SecretStr = Field(
        default=SecretStr("dev-only-override-with-32-plus-random-bytes-in-env")
    )
    jwt_access_ttl_minutes: int = Field(default=120, ge=5, le=1440)
    demo_session_ttl_minutes: int = Field(default=60, ge=5, le=240)
    enable_demo_sandbox: bool = True
    auth_max_concurrent_verifications: int = Field(default=1, ge=1, le=8)

    # CORS & Realtime Transport (ADR-019: http_polling on Embarko; websocket optional locally)
    cors_origins: str = "http://localhost:5173"
    realtime_transport_mode: Literal["http_polling", "websocket"] = "http_polling"

    # Maintenance Scheduling (ADR-014)
    cron_secret: SecretStr = Field(default=SecretStr(""))
    run_local_background_tasks: bool = False

    # Optional Google Gemini API (DEC-004, OPT-DEC-04: lazy SDK + deterministic offline fallback)
    gemini_api_key: SecretStr = Field(default=SecretStr(""))
    gemini_model: str = "gemini-2.5-flash"
    gemini_timeout_seconds: int = Field(default=15, ge=3, le=60)
    gemini_max_concurrent_requests: int = Field(default=2, ge=1, le=8)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key.get_secret_value().strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Cached settings accessor (clear cache in tests when overriding env)."""
    return Settings()
