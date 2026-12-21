"""Provenance-isolated device inventory repository (FR-001, FR-010)."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agent import AgentRegistration
from app.models.device import Device
from app.models.enums import DataSourceType


class DeviceRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_by_source(
        self,
        *,
        source_type: DataSourceType,
        owner_user_id: UUID | None = None,
        status: str | None = None,
        search: str | None = None,
    ) -> list[Device]:
        stmt = select(Device).where(Device.source_type == source_type)

        if source_type == DataSourceType.REAL_AGENT and owner_user_id is not None:
            stmt = stmt.join(
                AgentRegistration, AgentRegistration.id == Device.agent_registration_id
            ).where(AgentRegistration.owner_user_id == owner_user_id)

        if status:
            stmt = stmt.where(Device.status == status)
        if search:
            pattern = f"%{search.strip()}%"
            stmt = stmt.where(Device.name.ilike(pattern))

        stmt = stmt.order_by(Device.created_at.desc())
        res = await self._session.execute(stmt)
        return list(res.scalars().all())

    async def get_with_owner(self, device_id: UUID) -> tuple[Device, UUID | None] | None:
        stmt = (
            select(Device, AgentRegistration.owner_user_id)
            .outerjoin(AgentRegistration, AgentRegistration.id == Device.agent_registration_id)
            .where(Device.id == device_id)
        )
        row = (await self._session.execute(stmt)).first()
        if row is None:
            return None
        return row[0], row[1]
