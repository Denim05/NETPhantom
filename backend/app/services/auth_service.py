"""Authentication, operator login/logout, and Demo Sandbox session service (DEC-003, SEC-006)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AuthenticationError, AuthorizationError, RateLimitExceededError
from app.core.middleware import SlidingWindowRateLimiter
from app.core.rbac import ActorPrincipal
from app.core.security import (
    TIMING_EQUALIZER_ARGON2ID_HASH,
    create_access_token,
    verify_password_bounded,
)
from app.models.enums import AuditActorType
from app.repositories.audit_repo import AuditRepository
from app.repositories.user_repo import UserRepository
from app.schemas.auth import AuthSessionResponse, SessionPermissions

login_rate_limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60)
demo_rate_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)


def permissions_for_role(role: str) -> SessionPermissions:
    if role == "admin":
        return SessionPermissions(
            can_access_real_agents=True,
            can_enroll_agents=True,
            can_run_simulations=True,
            can_use_phantom_ai=True,
            can_modify_settings=True,
            can_view_audit_logs=True,
        )
    if role == "operator":
        return SessionPermissions(
            can_access_real_agents=True,
            can_enroll_agents=True,
            can_run_simulations=True,
            can_use_phantom_ai=True,
            can_modify_settings=True,
            can_view_audit_logs=False,
        )
    return SessionPermissions(
        can_access_real_agents=False,
        can_enroll_agents=False,
        can_run_simulations=True,
        can_use_phantom_ai=True,
        can_modify_settings=False,
        can_view_audit_logs=False,
    )


class AuthService:
    def __init__(self, session: AsyncSession, settings: Settings) -> None:
        self._session = session
        self._settings = settings
        self._users = UserRepository(session)
        self._audit = AuditRepository(session)

    async def login(
        self,
        *,
        email: str,
        password: str,
        client_ip: str | None,
    ) -> tuple[AuthSessionResponse, str]:
        rate_key = client_ip or "unknown"
        allowed, retry_after = login_rate_limiter.check(rate_key)
        if not allowed:
            raise RateLimitExceededError(retry_after_seconds=retry_after)

        max_auth_concurrency = self._settings.auth_max_concurrent_verifications
        user = await self._users.get_by_email(email)
        if user is None:
            # Equalize verification time without leaking account existence (bounded Argon2id)
            await verify_password_bounded(
                password,
                TIMING_EQUALIZER_ARGON2ID_HASH,
                max_concurrent=max_auth_concurrency,
            )
            await self._audit.record(
                actor_type=AuditActorType.USER,
                actor_id="anonymous",
                action="LOGIN_FAILED",
                resource_type="auth_session",
                ip_address=client_ip,
                metadata={"reason": "invalid_credentials"},
            )
            await self._session.commit()
            raise AuthenticationError("Invalid email or password.")

        password_valid = await verify_password_bounded(
            password,
            user.password_hash,
            max_concurrent=max_auth_concurrency,
        )
        if not user.is_active or not password_valid:
            await self._audit.record(
                actor_type=AuditActorType.USER,
                actor_id=str(user.id),
                action="LOGIN_FAILED",
                resource_type="auth_session",
                ip_address=client_ip,
                metadata={"reason": "invalid_credentials_or_inactive"},
            )
            await self._session.commit()
            raise AuthenticationError("Invalid email or password.")

        ttl = self._settings.jwt_access_ttl_minutes
        token = create_access_token(
            subject=str(user.id),
            role=user.role.value,
            secret_key=self._settings.jwt_secret_key.get_secret_value(),
            ttl_minutes=ttl,
            session_mode="OPERATOR",
        )
        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=str(user.id),
            action="LOGIN_SUCCEEDED",
            resource_type="auth_session",
            ip_address=client_ip,
            metadata={"role": user.role.value},
        )
        await self._session.commit()

        expires_at = datetime.now(UTC) + timedelta(minutes=ttl)
        response = AuthSessionResponse(
            session_mode="OPERATOR",
            role=user.role.value,
            user_id=user.id,
            email=user.email,
            display_name=user.display_name,
            expires_at=expires_at,
            permissions=permissions_for_role(user.role.value),
        )
        return response, token

    async def create_demo_session(
        self,
        *,
        client_ip: str | None,
    ) -> tuple[AuthSessionResponse, str]:
        if not self._settings.enable_demo_sandbox:
            raise AuthorizationError("Demo Sandbox Mode is disabled.")

        rate_key = client_ip or "unknown"
        allowed, retry_after = demo_rate_limiter.check(rate_key)
        if not allowed:
            raise RateLimitExceededError(retry_after_seconds=retry_after)

        demo_subject = f"demo_{uuid4().hex[:12]}"
        ttl = self._settings.demo_session_ttl_minutes
        token = create_access_token(
            subject=demo_subject,
            role="demo_viewer",
            secret_key=self._settings.jwt_secret_key.get_secret_value(),
            ttl_minutes=ttl,
            session_mode="DEMO_SANDBOX",
        )
        await self._audit.record(
            actor_type=AuditActorType.DEMO_SANDBOX,
            actor_id=demo_subject,
            action="DEMO_SESSION_STARTED",
            resource_type="auth_session",
            ip_address=client_ip,
        )
        await self._session.commit()

        expires_at = datetime.now(UTC) + timedelta(minutes=ttl)
        response = AuthSessionResponse(
            session_mode="DEMO_SANDBOX",
            role="demo_viewer",
            user_id=None,
            email=None,
            display_name="Demo Sandbox Reviewer",
            expires_at=expires_at,
            permissions=permissions_for_role("demo_viewer"),
        )
        return response, token

    async def logout(
        self,
        *,
        principal: ActorPrincipal,
        client_ip: str | None,
    ) -> None:
        await self._audit.record(
            actor_type=AuditActorType(principal.actor_type),
            actor_id=principal.subject_id,
            action="LOGOUT",
            resource_type="auth_session",
            ip_address=client_ip,
        )
        await self._session.commit()

    def build_me_response(self, principal: ActorPrincipal) -> AuthSessionResponse:
        ttl = (
            self._settings.demo_session_ttl_minutes
            if principal.is_demo
            else self._settings.jwt_access_ttl_minutes
        )
        return AuthSessionResponse(
            session_mode=principal.session_mode,
            role=principal.role,
            user_id=principal.user_id,
            email=principal.email,
            display_name=principal.display_name,
            expires_at=datetime.now(UTC) + timedelta(minutes=ttl),
            permissions=permissions_for_role(principal.role),
        )
