"""FastAPI application factory for NetPhantom Modular Monolith."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.api.v1.realtime import ws_router
from app.api.v1.router import v1_router
from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import RequestContextAndSecurityMiddleware
from app.db.engine import dispose_engine


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    yield
    await dispose_engine()


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application instance."""
    cfg = settings or get_settings()
    configure_logging(cfg.log_level)

    app = FastAPI(
        title="NetPhantom API",
        description="AI-Powered Network Monitoring, Simulation, Diagnostics & Root Cause Analysis",
        version=cfg.app_version,
        docs_url="/api/docs" if cfg.app_env != "production" else None,
        redoc_url=None,
        lifespan=_lifespan,
    )

    if settings is not None:
        app.dependency_overrides[get_settings] = lambda: cfg

    app.add_middleware(RequestContextAndSecurityMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )

    register_exception_handlers(app)
    app.include_router(health_router)
    app.include_router(v1_router)
    app.include_router(ws_router)

    return app
