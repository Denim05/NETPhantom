"""Append-only security & operational audit log repository (SEC-014)."""

from __future__ import annotations

import ipaddress
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_request_id, scrub_sensitive_data
from app.models.audit import AuditLog
from app.models.enums import AuditActorType


def _normalize_inet(raw_ip: str | None) -> str | None:
    if not raw_ip:
        return None
    try:
        return str(ipaddress.ip_address(raw_ip.strip()))
    except ValueError:
        return None


class AuditRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def record(
        self,
        *,
        actor_type: AuditActorType,
        actor_id: str,
        action: str,
        resource_type: str,
        resource_id: str | None = None,
        ip_address: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> AuditLog:
        safe_metadata = scrub_sensitive_data(metadata or {})
        rid_str = get_request_id()
        try:
            rid = UUID(rid_str)
        except ValueError:
            rid = UUID("00000000-0000-0000-0000-000000000000")

        entry = AuditLog(
            actor_type=actor_type,
            actor_id=actor_id[:64],
            action=action[:80],
            resource_type=resource_type[:64],
            resource_id=resource_id[:64] if resource_id else None,
            ip_address=_normalize_inet(ip_address),
            request_id=rid,
            event_metadata=safe_metadata if isinstance(safe_metadata, dict) else {},
        )
        self._session.add(entry)
        await self._session.flush()
        return entry

    async def list_logs(
        self,
        *,
        action: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[AuditLog], int]:
        base = select(AuditLog)
        count_stmt = select(func.count(AuditLog.id))
        if action:
            base = base.where(AuditLog.action == action)
            count_stmt = count_stmt.where(AuditLog.action == action)

        total = int((await self._session.execute(count_stmt)).scalar_one())
        rows = (
            (
                await self._session.execute(
                    base.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        return list(rows), total
