"""Segmented overview and time-series telemetry endpoints (/api/v1/telemetry/*)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import ActorPrincipal, get_current_principal
from app.db.session import get_db_session
from app.models.enums import DataSourceType
from app.schemas.telemetry import (
    OverviewTelemetryResponse,
    TelemetrySeriesResponse,
    TelemetryWindow,
)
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


@router.get("/series", response_model=TelemetrySeriesResponse)
async def get_telemetry_series(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    source_type: Annotated[DataSourceType, Query()],
    window: Annotated[TelemetryWindow, Query()] = "1h",
    device_id: Annotated[UUID | None, Query()] = None,
    agent_id: Annotated[UUID | None, Query()] = None,
    session_id: Annotated[UUID | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 120,
) -> TelemetrySeriesResponse:
    """Read-only provenance-isolated time-series metrics from PostgreSQL network_metrics."""
    svc = TelemetryService(session)
    return await svc.get_series(
        principal=principal,
        source_type=source_type,
        window=window,
        device_id=device_id,
        agent_id=agent_id,
        session_id=session_id,
        limit=limit,
    )
