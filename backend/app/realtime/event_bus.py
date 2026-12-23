"""Shared real-time event bus powering HTTP polling (Embarko) and optional local WebSockets.

Enforces strict channel RBAC so Demo Sandbox clients can NEVER subscribe to or poll real:* feeds.
"""

from __future__ import annotations

import asyncio
from collections import deque
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from app.core.errors import AuthorizationError
from app.core.rbac import ActorPrincipal
from app.models.enums import DataSourceType
from app.schemas.realtime import RealtimeEventEnvelope

ALLOWED_CHANNEL_PREFIXES = (
    "real:overview",
    "real:overview:",
    "real:agent:",
    "real:session:",
    "sim:session:",
    "anomalies:REAL_AGENT",
    "anomalies:SIMULATED_ENGINE",
)


def is_real_channel(channel: str) -> bool:
    return channel.startswith("real:") or channel == "anomalies:REAL_AGENT"


def validate_channel_syntax(channel: str) -> str:
    cleaned = channel.strip()
    if not cleaned or len(cleaned) > 128:
        raise AuthorizationError("Invalid realtime channel identifier.")
    if not any(
        cleaned == p or (p.endswith(":") and cleaned.startswith(p))
        for p in ALLOWED_CHANNEL_PREFIXES
    ):
        raise AuthorizationError(f"Unsupported realtime channel: {cleaned}")
    return cleaned


def authorize_channels(
    principal: ActorPrincipal,
    channels: list[str],
    *,
    owned_agent_ids: set[UUID] | None = None,
    accessible_session_ids: set[UUID] | None = None,
) -> list[str]:
    """Validate channel syntax and enforce Demo Sandbox & operator ownership isolation."""
    validated = [validate_channel_syntax(ch) for ch in channels]
    for ch in validated:
        if is_real_channel(ch):
            if principal.is_demo:
                raise AuthorizationError(
                    "Demo Sandbox cannot subscribe to or poll REAL_AGENT realtime channels."
                )
            if ch == "real:overview":
                if not principal.is_admin:
                    raise AuthorizationError(
                        "Global real:overview channel requires administrator privileges; "
                        "use real:overview:<user_id>."
                    )
            elif ch.startswith("real:overview:"):
                raw_uid = ch.removeprefix("real:overview:")
                try:
                    target_uid = UUID(raw_uid)
                except ValueError as exc:
                    raise AuthorizationError(
                        "Malformed real overview channel identifier."
                    ) from exc
                if not principal.is_admin and principal.user_id != target_uid:
                    raise AuthorizationError(
                        "Not authorized to subscribe to another operator's overview channel."
                    )
            elif ch.startswith("real:agent:"):
                raw_id = ch.removeprefix("real:agent:")
                try:
                    target_id = UUID(raw_id)
                except ValueError as exc:
                    raise AuthorizationError("Malformed agent channel identifier.") from exc
                if not principal.is_admin and (
                    owned_agent_ids is None or target_id not in owned_agent_ids
                ):
                    raise AuthorizationError("Not authorized to subscribe to this agent channel.")
            elif ch.startswith("real:session:"):
                raw_id = ch.removeprefix("real:session:")
                try:
                    target_sid = UUID(raw_id)
                except ValueError as exc:
                    raise AuthorizationError("Malformed real session channel identifier.") from exc
                if not principal.is_admin and (
                    accessible_session_ids is None or target_sid not in accessible_session_ids
                ):
                    raise AuthorizationError(
                        "Not authorized to subscribe to this real session channel."
                    )
        elif ch.startswith("sim:session:"):
            raw_id = ch.removeprefix("sim:session:")
            try:
                target_sid = UUID(raw_id)
            except ValueError as exc:
                raise AuthorizationError(
                    "Malformed simulation session channel identifier."
                ) from exc
            if not principal.is_admin and (
                accessible_session_ids is None or target_sid not in accessible_session_ids
            ):
                raise AuthorizationError(
                    "Not authorized to subscribe to this simulation session channel."
                )
    return validated


class RealtimeEventBus:
    """Bounded in-memory ordered event ring with monotonic cursors and optional WS fan-out."""

    def __init__(self, max_events: int = 500) -> None:
        self._events: deque[RealtimeEventEnvelope] = deque(maxlen=max_events)
        self._cursor: int = 0
        self._subscribers: set[asyncio.Queue[RealtimeEventEnvelope]] = set()

    @property
    def current_cursor(self) -> int:
        return self._cursor

    def publish(
        self,
        *,
        event_type: str,
        source_type: DataSourceType,
        channel: str,
        payload: dict[str, Any],
    ) -> RealtimeEventEnvelope:
        """Append a provenance-tagged event to the shared ring and notify active WS queues."""
        self._cursor += 1
        event = RealtimeEventEnvelope(
            event_id=f"evt_{uuid4().hex[:16]}",
            cursor=self._cursor,
            event_type=event_type,
            source_type=source_type,
            channel=channel,
            emitted_at=datetime.now(UTC),
            payload=payload,
        )
        self._events.append(event)
        for queue in list(self._subscribers):
            if queue.full():
                try:
                    queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            queue.put_nowait(event)
        return event

    def poll(
        self,
        *,
        channels: list[str],
        after_cursor: int = 0,
        limit: int = 50,
    ) -> tuple[list[RealtimeEventEnvelope], int]:
        """Return events strictly after `after_cursor` matching authorized channels."""
        channel_set = set(channels)
        matched = [
            ev for ev in self._events if ev.cursor > after_cursor and ev.channel in channel_set
        ]
        sliced = matched[:limit]
        next_cursor = sliced[-1].cursor if sliced else max(after_cursor, self._cursor)
        return sliced, next_cursor

    def register_ws_queue(self) -> asyncio.Queue[RealtimeEventEnvelope]:
        queue: asyncio.Queue[RealtimeEventEnvelope] = asyncio.Queue(maxsize=100)
        self._subscribers.add(queue)
        return queue

    def unregister_ws_queue(self, queue: asyncio.Queue[RealtimeEventEnvelope]) -> None:
        self._subscribers.discard(queue)

    def reset(self) -> None:
        """Reset state cleanly for isolated unit tests."""
        self._events.clear()
        self._cursor = 0


_event_bus = RealtimeEventBus()


def get_event_bus() -> RealtimeEventBus:
    return _event_bus
