"""System settings (non-secret), user preferences, and admin audit logs (/api/v1/settings)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.rbac import (
    ActorPrincipal,
    get_current_principal,
    require_admin,
    require_operator,
)
from app.db.session import get_db_session
from app.schemas.settings import (
    AuditLogListResponse,
    SystemSettingsResponse,
    UserPreferencesResponse,
    UserPreferencesUpdate,
)
from app.services.settings_service import SettingsService

router = APIRouter(tags=["settings"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.get("/settings/system", response_model=SystemSettingsResponse)
async def get_system_settings(
    _principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> SystemSettingsResponse:
    """Return non-sensitive system health and configuration summary (zero secrets)."""
    svc = SettingsService(session, settings)
    return await svc.get_system_settings()


@router.get("/settings/preferences", response_model=UserPreferencesResponse)
async def get_preferences(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserPreferencesResponse:
    svc = SettingsService(session, settings)
    return await svc.get_preferences(principal=principal)


@router.patch("/settings/preferences", response_model=UserPreferencesResponse)
async def update_preferences(
    payload: UserPreferencesUpdate,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(require_operator)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserPreferencesResponse:
    """Persist operator display/monitoring preferences (locked for Demo Sandbox)."""
    svc = SettingsService(session, settings)
    return await svc.update_preferences(
        principal=principal,
        updates=payload,
        client_ip=_client_ip(request),
    )


@router.get("/audit-logs", response_model=AuditLogListResponse)
async def list_audit_logs(
    _admin: Annotated[ActorPrincipal, Depends(require_admin)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    action: Annotated[str | None, Query(max_length=80)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AuditLogListResponse:
    """Admin-only append-only security audit trail (SEC-014)."""
    svc = SettingsService(session, settings)
    return await svc.list_audit_logs(action=action, limit=limit, offset=offset)
