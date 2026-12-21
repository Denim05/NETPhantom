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

    # PostgreSQL 16+ required — never silently substitute SQLite (DEC-001)
    database_url: SecretStr = Field(
        default=SecretStr(
            "postgresql+asyncpg://netphantom:netphantom_local_dev@localhost:5433/netphantom"
        )
    )

    # Operator Auth & Demo Sandbox (DEC-003)
    jwt_secret_key: SecretStr = Field(
        default=SecretStr("dev-only-override-with-32-plus-random-bytes-in-env")
    )
    jwt_access_ttl_minutes: int = Field(default=120, ge=5, le=1440)
    demo_session_ttl_minutes: int = Field(default=60, ge=5, le=240)
    enable_demo_sandbox: bool = True

    # CORS & Realtime Transport (ADR-019: http_polling on Embarko; websocket optional locally)
    cors_origins: str = "http://localhost:5173"
    realtime_transport_mode: Literal["http_polling", "websocket"] = "http_polling"

    # Maintenance Scheduling (ADR-014)
    cron_secret: SecretStr = Field(default=SecretStr(""))
    run_local_background_tasks: bool = False

    # Optional Google Gemini API (DEC-004: 100% deterministic offline fallback when empty)
    gemini_api_key: SecretStr = Field(default=SecretStr(""))
    gemini_model: str = "gemini-2.5-flash"
    gemini_timeout_seconds: int = Field(default=15, ge=3, le=60)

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
