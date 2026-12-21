"""System settings (non-secret), user preferences, and admin audit log service."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AuthorizationError, NotFoundError
from app.core.rbac import ActorPrincipal
from app.models.enums import AuditActorType
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.schemas.settings import (
    AuditLogEntryResponse,
    AuditLogListResponse,
    SystemSettingsResponse,
    UserPreferencesResponse,
    UserPreferencesUpdate,
)


class SettingsService:
    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._session = session
        self._settings = settings
        self._users = UserRepository(session)
        self._audit = AuditRepository(session)

    async def get_system_settings(self) -> SystemSettingsResponse:
        db_ok = False
        try:
            res = await self._session.execute(text("SELECT 1"))
            db_ok = res.scalar_one() == 1
        except Exception:
            db_ok = False

        return SystemSettingsResponse(
            app_name=self._settings.app_name,
            version=self._settings.app_version,
            database_status="connected" if db_ok else "degraded",
            realtime_transport_mode=self._settings.realtime_transport_mode,
            ai_mode=(
                "gemini_configured"
                if self._settings.gemini_configured
                else "deterministic_fallback"
            ),
            gemini_model=self._settings.gemini_model,
            gemini_timeout_seconds=self._settings.gemini_timeout_seconds,
            demo_sandbox_enabled=self._settings.enable_demo_sandbox,
        )

    async def get_preferences(self, *, principal: ActorPrincipal) -> UserPreferencesResponse:
        if principal.is_demo or principal.user_id is None:
            # Demo viewers receive safe default display preferences without DB mutation access
            return UserPreferencesResponse()
        user = await self._users.get_by_id(principal.user_id)
        if user is None:
            raise NotFoundError("Operator account not found.")
        return UserPreferencesResponse.model_validate(user.preferences or {})

    async def update_preferences(
        self,
        *,
        principal: ActorPrincipal,
        updates: UserPreferencesUpdate,
        client_ip: str | None,
    ) -> UserPreferencesResponse:
        if principal.is_demo or principal.user_id is None:
            raise AuthorizationError("Settings mutations are locked in Demo Sandbox Mode.")
        user = await self._users.get_by_id(principal.user_id)
        if user is None:
            raise NotFoundError("Operator account not found.")

        patch = updates.model_dump(exclude_none=True)
        updated_user = await self._users.update_preferences(user, patch)
        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=str(principal.user_id),
            action="USER_PREFERENCES_UPDATED",
            resource_type="users",
            resource_id=str(principal.user_id),
            ip_address=client_ip,
            metadata={"updated_fields": sorted(patch.keys())},
        )
        await self._session.commit()
        return UserPreferencesResponse.model_validate(updated_user.preferences or {})

    async def list_audit_logs(
        self,
        *,
        action: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> AuditLogListResponse:
        rows, total = await self._audit.list_logs(action=action, limit=limit, offset=offset)
        items = [
            AuditLogEntryResponse(
                id=row.id,
                actor_type=row.actor_type,
                actor_id=row.actor_id,
                action=row.action,
                resource_type=row.resource_type,
                resource_id=row.resource_id,
                ip_address=str(row.ip_address) if row.ip_address is not None else None,
                request_id=row.request_id,
                metadata=row.event_metadata,
                created_at=row.created_at,
            )
            for row in rows
        ]
        return AuditLogListResponse(items=items, total=total, limit=limit, offset=offset)
