"""Health probes: /health/live (process) and /health/ready (PostgreSQL connectivity)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import build_error_payload
from app.db.session import get_db_session

router = APIRouter(tags=["health"])


@router.get("/health/live")
async def health_live(
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, str]:
    """Liveness probe returning strictly non-sensitive operational metadata."""
    return {
        "status": "ok",
        "service": "netphantom-backend",
        "version": settings.app_version,
        "realtime_transport_mode": settings.realtime_transport_mode,
        "ai_mode": "gemini_configured" if settings.gemini_configured else "deterministic_fallback",
    }


@router.get("/health/ready")
async def health_ready(
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> JSONResponse:
    """Readiness probe confirming live PostgreSQL 16+ database connectivity."""
    try:
        result = await session.execute(text("SELECT 1"))
        if result.scalar_one() != 1:
            raise RuntimeError("Unexpected PostgreSQL readiness scalar.")
    except Exception:
        return JSONResponse(
            status_code=503,
            content=build_error_payload(
                code="DATABASE_UNAVAILABLE",
                message="PostgreSQL database is not reachable.",
            ),
        )
    return JSONResponse(
        status_code=200,
        content={
            "status": "ready",
            "database": "postgresql",
            "realtime_transport_mode": settings.realtime_transport_mode,
            "ai_mode": (
                "gemini_configured" if settings.gemini_configured else "deterministic_fallback"
            ),
        },
    )
