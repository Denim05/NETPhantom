"""FastAPI application factory for NetPhantom Modular Monolith."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    cfg = settings or get_settings()

    app = FastAPI(
        title="NetPhantom API",
        description="AI-Powered Network Monitoring, Simulation, Diagnostics & Root Cause Analysis",
        version=cfg.app_version,
        docs_url="/api/docs" if cfg.app_env != "production" else None,
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )

    @app.get("/health/live", tags=["health"])
    async def health_live() -> dict[str, str]:
        """Liveness probe returning strictly non-sensitive operational status."""
        return {
            "status": "ok",
            "service": "netphantom-backend",
            "version": cfg.app_version,
            "realtime_transport_mode": cfg.realtime_transport_mode,
            "ai_mode": "gemini_configured" if cfg.gemini_configured else "deterministic_fallback",
        }

    return app
