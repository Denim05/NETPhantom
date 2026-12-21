"""Local agent enrollment, ownership-enforced management, revocation, and config service."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AuthorizationError, ConflictError, NotFoundError
from app.core.rbac import ActorPrincipal
from app.core.security import generate_agent_token
from app.models.agent import AgentRegistration
from app.models.enums import AgentStatus, AuditActorType, DataSourceType
from app.realtime.event_bus import RealtimeEventBus
from app.repositories.agent_repo import AgentRepository
from app.repositories.audit_repo import AuditRepository
from app.schemas.agent import (
    AgentConfigUpdateRequest,
    AgentEnrollRequest,
    AgentEnrollResponse,
    AgentListResponse,
    AgentRevokeResponse,
    AgentSummaryResponse,
)


class AgentService:
    def __init__(self, session: AsyncSession, event_bus: RealtimeEventBus) -> None:
        self._session = session
        self._agents = AgentRepository(session)
        self._audit = AuditRepository(session)
        self._bus = event_bus

    def _assert_access(self, principal: ActorPrincipal, reg: AgentRegistration) -> None:
        if principal.is_admin:
            return
        if principal.user_id is None or reg.owner_user_id != principal.user_id:
            raise AuthorizationError("You do not have permission to manage this local agent.")

    async def enroll(
        self,
        *,
        principal: ActorPrincipal,
        request: AgentEnrollRequest,
        client_ip: str | None,
    ) -> AgentEnrollResponse:
        if principal.user_id is None or principal.is_demo:
            raise AuthorizationError("Operator authentication is required to enroll local agents.")

        raw_token, token_hash, token_prefix = generate_agent_token()
        probe_config = request.probe_config.model_dump()

        reg, device = await self._agents.create_with_device(
            owner_user_id=principal.user_id,
            agent_name=request.agent_name.strip(),
            token_hash=token_hash,
            token_prefix=token_prefix,
            probe_config=probe_config,
        )
        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=str(principal.user_id),
            action="AGENT_ENROLLED",
            resource_type="agent_registrations",
            resource_id=str(reg.id),
            ip_address=client_ip,
            metadata={"agent_name": reg.agent_name, "token_prefix": token_prefix},
        )
        await self._session.commit()

        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel="real:overview",
            payload={
                "agent_id": str(reg.id),
                "device_id": str(device.id),
                "status": reg.status.value,
                "agent_name": reg.agent_name,
            },
        )

        return AgentEnrollResponse(
            agent_id=reg.id,
            device_id=device.id,
            agent_name=reg.agent_name,
            status=reg.status,
            token_prefix=token_prefix,
            one_time_token=raw_token,
            probe_config=reg.probe_config,
        )

    async def list_agents(self, *, principal: ActorPrincipal) -> AgentListResponse:
        owner_filter = None if principal.is_admin else principal.user_id
        rows = await self._agents.list_registrations(owner_user_id=owner_filter)
        items = [
            AgentSummaryResponse(
                agent_id=reg.id,
                device_id=device_id,
                owner_user_id=reg.owner_user_id,
                agent_name=reg.agent_name,
                token_prefix=reg.token_prefix,
                status=reg.status,
                agent_version=reg.agent_version,
                os_name=reg.os_name,
                os_version=reg.os_version,
                capabilities=reg.capabilities,
                packet_inspection_opted_in=reg.packet_inspection_opted_in,
                probe_config=reg.probe_config,
                last_heartbeat_at=reg.last_heartbeat_at,
                revoked_at=reg.revoked_at,
                created_at=reg.created_at,
            )
            for reg, device_id in rows
        ]
        return AgentListResponse(items=items, total=len(items))

    async def revoke(
        self,
        *,
        principal: ActorPrincipal,
        agent_id: UUID,
        client_ip: str | None,
    ) -> AgentRevokeResponse:
        reg = await self._agents.get_by_id(agent_id)
        if reg is None:
            raise NotFoundError("Local agent registration not found.")
        self._assert_access(principal, reg)

        if reg.status == AgentStatus.REVOKED or reg.revoked_at is not None:
            raise ConflictError("Agent token has already been revoked.")

        previous_status = reg.status.value
        revoked = await self._agents.revoke(reg)
        assert revoked.revoked_at is not None

        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=principal.subject_id,
            action="AGENT_TOKEN_REVOKED",
            resource_type="agent_registrations",
            resource_id=str(reg.id),
            ip_address=client_ip,
            metadata={"previous_status": previous_status, "token_prefix": reg.token_prefix},
        )
        await self._session.commit()

        payload = {
            "agent_id": str(reg.id),
            "previous_status": previous_status,
            "status": AgentStatus.REVOKED.value,
            "reason": "Revoked by operator",
        }
        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel="real:overview",
            payload=payload,
        )
        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel=f"real:agent:{reg.id}",
            payload=payload,
        )

        return AgentRevokeResponse(
            agent_id=revoked.id,
            status=revoked.status,
            revoked_at=revoked.revoked_at,
        )

    async def update_config(
        self,
        *,
        principal: ActorPrincipal,
        agent_id: UUID,
        request: AgentConfigUpdateRequest,
        client_ip: str | None,
    ) -> AgentSummaryResponse:
        reg = await self._agents.get_by_id(agent_id)
        if reg is None:
            raise NotFoundError("Local agent registration not found.")
        self._assert_access(principal, reg)

        if reg.status == AgentStatus.REVOKED or reg.revoked_at is not None:
            raise ConflictError("Cannot update probe config on a revoked agent.")

        updated = await self._agents.update_probe_config(reg, request.probe_config.model_dump())
        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=principal.subject_id,
            action="AGENT_CONFIG_UPDATED",
            resource_type="agent_registrations",
            resource_id=str(reg.id),
            ip_address=client_ip,
            metadata={"interval_seconds": request.probe_config.interval_seconds},
        )
        await self._session.commit()

        return AgentSummaryResponse(
            agent_id=updated.id,
            owner_user_id=updated.owner_user_id,
            agent_name=updated.agent_name,
            token_prefix=updated.token_prefix,
            status=updated.status,
            agent_version=updated.agent_version,
            os_name=updated.os_name,
            os_version=updated.os_version,
            capabilities=updated.capabilities,
            packet_inspection_opted_in=updated.packet_inspection_opted_in,
            probe_config=updated.probe_config,
            last_heartbeat_at=updated.last_heartbeat_at,
            revoked_at=updated.revoked_at,
            created_at=updated.created_at,
        )
