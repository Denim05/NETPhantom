"""Provenance-separated Device Center service (FR-010, FR-012, DEC-003)."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AuthorizationError, NotFoundError
from app.core.rbac import ActorPrincipal
from app.models.device import Device
from app.models.enums import DataSourceType
from app.repositories.device_repo import DeviceRepository
from app.schemas.device import DeviceListResponse, DeviceResponse


def _to_device_response(device: Device) -> DeviceResponse:
    return DeviceResponse(
        id=device.id,
        source_type=device.source_type,
        agent_registration_id=device.agent_registration_id,
        simulation_node_id=device.simulation_node_id,
        name=device.name,
        device_type=device.device_type,
        primary_ip=device.primary_ip,
        os_platform=device.os_platform,
        status=device.status,
        metadata=device.device_metadata,
        last_seen_at=device.last_seen_at,
        created_at=device.created_at,
    )


class DeviceService:
    def __init__(self, session: AsyncSession) -> None:
        self._devices = DeviceRepository(session)

    async def list_devices(
        self,
        *,
        principal: ActorPrincipal,
        source_type: DataSourceType,
        status: str | None = None,
        search: str | None = None,
    ) -> DeviceListResponse:
        if source_type == DataSourceType.REAL_AGENT and principal.is_demo:
            raise AuthorizationError(
                "Real local device inventory is restricted in Demo Sandbox Mode."
            )

        owner_filter = None
        if source_type == DataSourceType.REAL_AGENT and not principal.is_admin:
            owner_filter = principal.user_id

        rows = await self._devices.list_by_source(
            source_type=source_type,
            owner_user_id=owner_filter,
            status=status,
            search=search,
        )
        items = [_to_device_response(d) for d in rows]
        return DeviceListResponse(source_type=source_type, items=items, total=len(items))

    async def get_device(self, *, principal: ActorPrincipal, device_id: UUID) -> DeviceResponse:
        found = await self._devices.get_with_owner(device_id)
        if found is None:
            raise NotFoundError("Device not found.")
        device, owner_id = found

        if device.source_type == DataSourceType.REAL_AGENT:
            if principal.is_demo:
                raise AuthorizationError("Real device details are restricted in Demo Sandbox Mode.")
            if not principal.is_admin and owner_id != principal.user_id:
                raise AuthorizationError("You do not have permission to view this real device.")

        return _to_device_response(device)
