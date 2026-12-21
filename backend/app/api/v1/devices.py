"""Provenance-isolated Device Center inventory endpoints (/api/v1/devices)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import ActorPrincipal, get_current_principal
from app.db.session import get_db_session
from app.models.enums import DataSourceType
from app.schemas.device import DeviceListResponse, DeviceResponse
from app.services.device_service import DeviceService

router = APIRouter(prefix="/devices", tags=["devices"])


@router.get("", response_model=DeviceListResponse)
async def list_devices(
    source_type: Annotated[DataSourceType, Query()],
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    status: Annotated[str | None, Query(max_length=32)] = None,
    search: Annotated[str | None, Query(max_length=120)] = None,
) -> DeviceListResponse:
    """Return strictly separated REAL_AGENT or SIMULATED_ENGINE device inventory."""
    svc = DeviceService(session)
    return await svc.list_devices(
        principal=principal,
        source_type=source_type,
        status=status,
        search=search,
    )


@router.get("/{device_id}", response_model=DeviceResponse)
async def get_device(
    device_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> DeviceResponse:
    svc = DeviceService(session)
    return await svc.get_device(principal=principal, device_id=device_id)
