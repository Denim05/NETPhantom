"""Segmented overview telemetry endpoint (/api/v1/telemetry/overview)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import ActorPrincipal, get_current_principal
from app.db.session import get_db_session
from app.schemas.telemetry import OverviewTelemetryResponse
from app.services.telemetry_service import TelemetryService

router = APIRouter(prefix="/telemetry", tags=["telemetry"])


@router.get("/overview", response_model=OverviewTelemetryResponse)
async def get_overview_telemetry(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> OverviewTelemetryResponse:
    """Return separated real and simulated overview blocks with honest empty/offline states."""
    svc = TelemetryService(session)
    return await svc.get_overview(principal=principal)
