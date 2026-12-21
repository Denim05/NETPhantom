"""Authentication & Demo Sandbox endpoints (/api/v1/auth/*)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.rbac import SESSION_COOKIE_NAME, ActorPrincipal, get_current_principal
from app.db.session import get_db_session
from app.schemas.auth import AuthSessionResponse, LoginRequest, LogoutResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _set_session_cookie(
    response: Response, *, token: str, max_age_seconds: int, settings: Settings
) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        secure=settings.app_env in {"staging", "production"},
        max_age=max_age_seconds,
        path="/",
    )


@router.post("/login", response_model=AuthSessionResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthSessionResponse:
    svc = AuthService(session, settings)
    auth_resp, token = await svc.login(
        email=payload.email,
        password=payload.password,
        client_ip=_client_ip(request),
    )
    _set_session_cookie(
        response,
        token=token,
        max_age_seconds=settings.jwt_access_ttl_minutes * 60,
        settings=settings,
    )
    return auth_resp


@router.post("/demo-session", response_model=AuthSessionResponse)
async def create_demo_session(
    request: Request,
    response: Response,
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthSessionResponse:
    """Issue a bounded 1-click Demo Sandbox session strictly isolated from real agents (DEC-003)."""
    svc = AuthService(session, settings)
    auth_resp, token = await svc.create_demo_session(client_ip=_client_ip(request))
    _set_session_cookie(
        response,
        token=token,
        max_age_seconds=settings.demo_session_ttl_minutes * 60,
        settings=settings,
    )
    return auth_resp


@router.post("/logout", response_model=LogoutResponse)
async def logout(
    request: Request,
    response: Response,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> LogoutResponse:
    svc = AuthService(session, settings)
    await svc.logout(principal=principal, client_ip=_client_ip(request))
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return LogoutResponse()


@router.get("/me", response_model=AuthSessionResponse)
async def get_me(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthSessionResponse:
    svc = AuthService(session, settings)
    return svc.build_me_response(principal)
