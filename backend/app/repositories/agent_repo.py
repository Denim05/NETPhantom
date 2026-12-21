"""Local agent registration repository enforcing ownership and SHA-256 token storage."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agent import AgentRegistration
from app.models.device import Device
from app.models.enums import AgentStatus, DataSourceType, DeviceType


class AgentRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_with_device(
        self,
        *,
        owner_user_id: UUID,
        agent_name: str,
        token_hash: str,
        token_prefix: str,
        probe_config: dict[str, Any],
    ) -> tuple[AgentRegistration, Device]:
        registration = AgentRegistration(
            owner_user_id=owner_user_id,
            agent_name=agent_name,
            token_hash=token_hash,
            token_prefix=token_prefix,
            status=AgentStatus.PENDING,
            packet_inspection_opted_in=False,
            probe_config=probe_config,
        )
        self._session.add(registration)
        await self._session.flush()

        device = Device(
            source_type=DataSourceType.REAL_AGENT,
            agent_registration_id=registration.id,
            name=agent_name,
            device_type=DeviceType.HOST,
            status="PENDING",
        )
        self._session.add(device)
        await self._session.flush()
        return registration, device

    async def list_registrations(
        self, *, owner_user_id: UUID | None = None
    ) -> list[tuple[AgentRegistration, UUID | None]]:
        stmt = (
            select(AgentRegistration, Device.id)
            .outerjoin(Device, Device.agent_registration_id == AgentRegistration.id)
            .order_by(AgentRegistration.created_at.desc())
        )
        if owner_user_id is not None:
            stmt = stmt.where(AgentRegistration.owner_user_id == owner_user_id)
        rows = (await self._session.execute(stmt)).all()
        return [(row[0], row[1]) for row in rows]

    async def get_by_id(self, agent_id: UUID) -> AgentRegistration | None:
        res = await self._session.execute(
            select(AgentRegistration).where(AgentRegistration.id == agent_id)
        )
        return res.scalar_one_or_none()

    async def revoke(self, registration: AgentRegistration) -> AgentRegistration:
        now = datetime.now(UTC)
        registration.status = AgentStatus.REVOKED
        registration.revoked_at = now
        dev_res = await self._session.execute(
            select(Device).where(Device.agent_registration_id == registration.id)
        )
        device = dev_res.scalar_one_or_none()
        if device is not None:
            device.status = "REVOKED"
        await self._session.flush()
        return registration

    async def update_probe_config(
        self, registration: AgentRegistration, probe_config: dict[str, Any]
    ) -> AgentRegistration:
        registration.probe_config = probe_config
        await self._session.flush()
        return registration
