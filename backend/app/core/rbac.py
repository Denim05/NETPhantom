"""Role-based access control (admin, operator, demo_viewer) and scoped agent auth (SEC-002/006)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Cookie, Depends, Header, Path
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AuthenticationError, AuthorizationError
from app.core.security import SessionRole, decode_access_token, hash_agent_token
from app.db.session import get_db_session
from app.models.agent import AgentRegistration
from app.models.enums import AgentStatus
from app.models.user import User

SESSION_COOKIE_NAME = "netphantom_session"


@dataclass(frozen=True)
class ActorPrincipal:
    """Verified caller identity for all web API requests."""

    actor_type: Literal["USER", "DEMO_SANDBOX"]
    subject_id: str
    role: SessionRole
    session_mode: Literal["OPERATOR", "DEMO_SANDBOX"]
    display_name: str
    email: str | None = None
    user_id: UUID | None = None

    @property
    def is_demo(self) -> bool:
        return self.role == "demo_viewer" or self.session_mode == "DEMO_SANDBOX"

    @property
    def is_admin(self) -> bool:
        return self.role == "admin" and not self.is_demo


def extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    if authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        return token or None
    return None


async def resolve_principal_from_token(
    raw_token: str,
    session: AsyncSession,
    settings: Settings,
) -> ActorPrincipal:
    """Validate a JWT and resolve either a Demo Sandbox principal or an active DB operator."""
    claims = decode_access_token(raw_token, settings.jwt_secret_key.get_secret_value())
    role = claims.get("role")
    mode = claims.get("mode")
    sub = claims.get("sub")

    if not isinstance(sub, str) or role not in ("admin", "operator", "demo_viewer"):
        raise AuthenticationError("Malformed session token claims.")

    if role == "demo_viewer" or mode == "DEMO_SANDBOX":
        if not settings.enable_demo_sandbox:
            raise AuthorizationError("Demo Sandbox Mode is disabled on this deployment.")
        return ActorPrincipal(
            actor_type="DEMO_SANDBOX",
            subject_id=sub,
            role="demo_viewer",
            session_mode="DEMO_SANDBOX",
            display_name="Demo Sandbox Reviewer",
            email=None,
            user_id=None,
        )

    try:
        user_uuid = UUID(sub)
    except ValueError as exc:
        raise AuthenticationError("Invalid user identifier in session token.") from exc

    res = await session.execute(select(User).where(User.id == user_uuid))
    user = res.scalar_one_or_none()
    if user is None or not user.is_active:
        raise AuthenticationError("Account is inactive or no longer exists.")

    return ActorPrincipal(
        actor_type="USER",
        subject_id=str(user.id),
        role=user.role.value,
        session_mode="OPERATOR",
        display_name=user.display_name,
        email=user.email,
        user_id=user.id,
    )


async def get_current_principal(
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
    session_cookie: Annotated[str | None, Cookie(alias=SESSION_COOKIE_NAME)] = None,
) -> ActorPrincipal:
    """Authenticate caller from HttpOnly session cookie or Bearer header."""
    raw_token = session_cookie or extract_bearer_token(authorization)
    if not raw_token:
        raise AuthenticationError("Authentication required.")
    return await resolve_principal_from_token(raw_token, session, settings)


async def require_operator(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
) -> ActorPrincipal:
    """Allow only authenticated operator or admin users; Demo Sandbox receives HTTP 403."""
    if principal.is_demo or principal.user_id is None:
        raise AuthorizationError(
            "Real-agent controls and operator settings are locked in Demo Sandbox Mode."
        )
    return principal


async def require_admin(
    principal: Annotated[ActorPrincipal, Depends(require_operator)],
) -> ActorPrincipal:
    """Allow only admin operators; regular operators and Demo Sandbox receive HTTP 403."""
    if not principal.is_admin:
        raise AuthorizationError("Administrator privileges are required for this operation.")
    return principal


async def require_scoped_agent(
    agent_id: Annotated[UUID, Path()],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    authorization: Annotated[str | None, Header()] = None,
) -> AgentRegistration:
    """Authenticate a local agent Bearer token and enforce strict single-agent scoping (SEC-002)."""
    raw_token = extract_bearer_token(authorization)
    if not raw_token or not raw_token.startswith("np_agt_"):
        raise AuthenticationError("Valid local agent Bearer token is required.")

    token_hash = hash_agent_token(raw_token)
    res = await session.execute(
        select(AgentRegistration).where(AgentRegistration.token_hash == token_hash)
    )
    agent = res.scalar_one_or_none()
    if agent is None or agent.revoked_at is not None or agent.status == AgentStatus.REVOKED:
        raise AuthenticationError("Agent token is invalid or has been revoked.")

    if agent.id != agent_id:
        raise AuthorizationError("Agent token is not authorized for the requested agent_id.")

    return agent
