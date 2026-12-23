"""Shared realtime endpoints: required HTTP polling (/api/v1/realtime/poll) & optional local WS."""

from __future__ import annotations

import asyncio
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AuthenticationError, AuthorizationError
from app.core.rbac import (
    SESSION_COOKIE_NAME,
    ActorPrincipal,
    get_current_principal,
    resolve_principal_from_token,
)
from app.db.engine import get_session_factory
from app.db.session import get_db_session
from app.models.agent import AgentRegistration
from app.models.enums import AuditActorType
from app.realtime.event_bus import (
    RealtimeEventBus,
    authorize_channels,
    get_event_bus,
)
from app.repositories.audit_repo import AuditRepository
from app.repositories.diagnostic_repo import DiagnosticRepository
from app.schemas.realtime import RealtimePollResponse

router = APIRouter(tags=["realtime"])
ws_router = APIRouter(tags=["realtime-ws"])


async def _owned_agent_ids(session: AsyncSession, principal: ActorPrincipal) -> set[UUID]:
    if principal.is_demo or principal.user_id is None:
        return set()
    res = await session.execute(
        select(AgentRegistration.id).where(AgentRegistration.owner_user_id == principal.user_id)
    )
    return set(res.scalars().all())


async def _accessible_session_ids(session: AsyncSession, principal: ActorPrincipal) -> set[UUID]:
    if principal.is_admin:
        return set()
    repo = DiagnosticRepository(session)
    return set(await repo.list_actor_session_ids(principal))


@router.get("/realtime/poll", response_model=RealtimePollResponse)
async def poll_realtime_events(
    request: Request,
    channels: Annotated[str, Query(min_length=1, max_length=512)],
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
    after_cursor: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> RealtimePollResponse:
    """Cursor-based HTTP polling endpoint (required transport for Embarko per ADR-019)."""
    requested = [ch.strip() for ch in channels.split(",") if ch.strip()]
    if not requested:
        raise AuthorizationError("At least one realtime channel must be specified.")

    owned = await _owned_agent_ids(session, principal)
    accessible_sessions = await _accessible_session_ids(session, principal)
    try:
        authorized = authorize_channels(
            principal,
            requested,
            owned_agent_ids=owned,
            accessible_session_ids=accessible_sessions,
        )
    except AuthorizationError:
        audit = AuditRepository(session)
        await audit.record(
            actor_type=AuditActorType(principal.actor_type),
            actor_id=principal.subject_id,
            action="UNAUTHORIZED_CHANNEL_DENIED",
            resource_type="realtime_channel",
            ip_address=request.client.host if request.client else None,
            metadata={"requested_channels": requested},
        )
        await session.commit()
        raise

    events, next_cursor = bus.poll(channels=authorized, after_cursor=after_cursor, limit=limit)
    return RealtimePollResponse(
        next_cursor=next_cursor,
        suggested_poll_interval_ms=2000,
        events=events,
    )


@ws_router.websocket("/ws/v1/stream")
async def websocket_stream(
    websocket: WebSocket,
    settings: Annotated[Settings, Depends(get_settings)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> None:
    """Optional local-development WebSocket stream sharing the canonical event envelope.

    Explicitly disabled in `http_polling` mode (Embarko) per ADR-019.
    Authenticates via HttpOnly cookie or initial post-handshake JSON `auth` frame (ADR-015).
    """
    await websocket.accept()
    if settings.realtime_transport_mode != "websocket":
        await websocket.close(
            code=4403,
            reason="WebSockets disabled in http_polling mode; use /api/v1/realtime/poll",
        )
        return

    token = websocket.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        try:
            first_frame = await asyncio.wait_for(websocket.receive_json(), timeout=5.0)
        except Exception:
            await websocket.close(code=4401, reason="Authentication required")
            return
        if not isinstance(first_frame, dict) or first_frame.get("type") != "auth":
            await websocket.close(code=4401, reason="First frame must be auth")
            return
        raw = first_frame.get("token")
        token = raw if isinstance(raw, str) else None

    if not token:
        await websocket.close(code=4401, reason="Missing auth token")
        return

    factory = get_session_factory(settings)
    try:
        async with factory() as db_session:
            principal = await resolve_principal_from_token(token, db_session, settings)
            owned = await _owned_agent_ids(db_session, principal)
            accessible_sessions = await _accessible_session_ids(db_session, principal)
    except (AuthenticationError, AuthorizationError):
        await websocket.close(code=4401, reason="Invalid or expired session")
        return

    await websocket.send_json({"type": "auth_ok", "role": principal.role})
    subscribed: set[str] = set()
    queue = bus.register_ws_queue()

    async def _sender() -> None:
        while True:
            event = await queue.get()
            if event.channel in subscribed:
                await websocket.send_json(event.model_dump(mode="json"))

    sender_task = asyncio.create_task(_sender())
    try:
        while True:
            frame = await websocket.receive_json()
            if not isinstance(frame, dict):
                continue
            ftype = frame.get("type")
            if ftype == "subscribe" and isinstance(frame.get("channels"), list):
                raw_channels = [str(c) for c in frame["channels"]]
                try:
                    allowed = authorize_channels(
                        principal,
                        raw_channels,
                        owned_agent_ids=owned,
                        accessible_session_ids=accessible_sessions,
                    )
                    subscribed.update(allowed)
                    await websocket.send_json(
                        {"type": "subscribed", "channels": sorted(subscribed)}
                    )
                except AuthorizationError as exc:
                    await websocket.send_json(
                        {"type": "subscription_denied", "message": exc.message}
                    )
            elif ftype == "unsubscribe" and isinstance(frame.get("channels"), list):
                for ch in frame["channels"]:
                    subscribed.discard(str(ch))
                await websocket.send_json({"type": "subscribed", "channels": sorted(subscribed)})
    except WebSocketDisconnect:
        pass
    finally:
        sender_task.cancel()
        bus.unregister_ws_queue(queue)
