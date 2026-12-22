"""Versioned PhantomSim REST API endpoints (`/api/v1/simulations/*`, Milestone 5.2).

Supports both authenticated Operators and Demo Sandbox viewers with strict ownership
isolation, per-actor rate limiting, Embarko-compatible HTTP polling, and ADR-012 blind
observable responses (zero fault_id or fault_type leakage).
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import RateLimitExceededError
from app.core.middleware import SlidingWindowRateLimiter
from app.core.rbac import ActorPrincipal, get_current_principal
from app.db.session import get_db_session
from app.realtime.event_bus import RealtimeEventBus, get_event_bus
from app.schemas.simulation import (
    FaultClearReceiptResponse,
    FaultInjectionReceiptResponse,
    FaultInjectRequest,
    NetworkCloneRequest,
    NetworkCreateRequest,
    NetworkDetailResponse,
    NetworkListResponse,
    NetworkUpdateRequest,
    ObservableTelemetryListResponse,
    SessionControlRequest,
    SessionCreateRequest,
    SessionListResponse,
    SessionStateResponse,
)
from app.services.simulation_service import SimulationService

router = APIRouter(prefix="/simulations", tags=["simulations"])

_sim_mutation_limiter = SlidingWindowRateLimiter(max_requests=120, window_seconds=60)


def reset_simulation_rate_limiter() -> None:
    """Reset in-memory rate limiter buckets (used in automated tests)."""
    _sim_mutation_limiter._buckets.clear()


def _enforce_rate_limit(principal: ActorPrincipal) -> None:
    allowed, retry_after = _sim_mutation_limiter.check(f"sim:{principal.subject_id}")
    if not allowed:
        raise RateLimitExceededError(retry_after_seconds=retry_after)


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.get("/networks", response_model=NetworkListResponse)
async def list_simulation_networks(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> NetworkListResponse:
    """List curated benchmark presets and caller-owned custom topologies."""
    svc = SimulationService(session, bus)
    return await svc.list_networks(principal=principal, limit=limit, offset=offset)


@router.post(
    "/networks",
    response_model=NetworkDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_simulation_network(
    payload: NetworkCreateRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> NetworkDetailResponse:
    """Validate and persist a custom virtual network topology (<=50 nodes, <=100 links)."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    return await svc.create_network(
        principal=principal, request=payload, client_ip=_client_ip(request)
    )


@router.get("/networks/{network_id}", response_model=NetworkDetailResponse)
async def get_simulation_network(
    network_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> NetworkDetailResponse:
    svc = SimulationService(session, bus)
    return await svc.get_network(principal=principal, network_id=network_id)


@router.put("/networks/{network_id}", response_model=NetworkDetailResponse)
async def update_simulation_network(
    network_id: UUID,
    payload: NetworkUpdateRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> NetworkDetailResponse:
    """Update a caller-owned custom topology (presets are read-only; clone to customize)."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    return await svc.update_network(
        principal=principal,
        network_id=network_id,
        request=payload,
        client_ip=_client_ip(request),
    )


@router.delete("/networks/{network_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_simulation_network(
    network_id: UUID,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> Response:
    """Delete a caller-owned custom topology (curated presets cannot be deleted)."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    await svc.delete_network(
        principal=principal, network_id=network_id, client_ip=_client_ip(request)
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/networks/{network_id}/clone",
    response_model=NetworkDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def clone_simulation_network(
    network_id: UUID,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
    payload: NetworkCloneRequest | None = None,
) -> NetworkDetailResponse:
    """Clone a curated preset or accessible topology into a customizable copy."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    return await svc.clone_network(
        principal=principal,
        network_id=network_id,
        request=payload or NetworkCloneRequest(),
        client_ip=_client_ip(request),
    )


@router.post(
    "/sessions",
    response_model=SessionStateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_simulation_session(
    payload: SessionCreateRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> SessionStateResponse:
    """Create and optionally start a deterministic SIMULATED_ENGINE session."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    return await svc.create_session(
        principal=principal, request=payload, client_ip=_client_ip(request)
    )


@router.get("/sessions", response_model=SessionListResponse)
async def list_simulation_sessions(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> SessionListResponse:
    svc = SimulationService(session, bus)
    return await svc.list_sessions(principal=principal, limit=limit, offset=offset)


@router.get("/sessions/{session_id}", response_model=SessionStateResponse)
async def get_simulation_session_state(
    session_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> SessionStateResponse:
    """Retrieve live blind simulation state (triggers bounded step_to_now catch-up if RUNNING)."""
    svc = SimulationService(session, bus)
    return await svc.get_session_state(principal=principal, session_id=session_id)


@router.post("/sessions/{session_id}/control", response_model=SessionStateResponse)
async def control_simulation_session(
    session_id: UUID,
    payload: SessionControlRequest,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> SessionStateResponse:
    """Execute idempotent lifecycle action (START/PAUSE/RESUME/STEP/STOP/RESET) or speed update."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    return await svc.control_session(principal=principal, session_id=session_id, request=payload)


@router.post(
    "/sessions/{session_id}/faults",
    response_model=FaultInjectionReceiptResponse,
    status_code=status.HTTP_201_CREATED,
)
async def inject_simulation_fault(
    session_id: UUID,
    payload: FaultInjectRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> FaultInjectionReceiptResponse:
    """Inject one of the 5 approved faults into the isolated FaultTruthRepository."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    return await svc.inject_fault(
        principal=principal,
        session_id=session_id,
        request=payload,
        client_ip=_client_ip(request),
    )


@router.delete(
    "/sessions/{session_id}/faults/{fault_id}",
    response_model=FaultClearReceiptResponse,
)
async def clear_simulation_fault(
    session_id: UUID,
    fault_id: UUID,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> FaultClearReceiptResponse:
    """Clear an injected fault handle so subsequent ticks recover toward baseline."""
    _enforce_rate_limit(principal)
    svc = SimulationService(session, bus)
    return await svc.clear_fault(
        principal=principal,
        session_id=session_id,
        fault_id=fault_id,
        client_ip=_client_ip(request),
    )


@router.get("/sessions/{session_id}/telemetry", response_model=ObservableTelemetryListResponse)
async def list_simulation_telemetry(
    session_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
    device_id: Annotated[UUID | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 120,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ObservableTelemetryListResponse:
    """Return paginated blind observable SIMULATED_ENGINE telemetry from PostgreSQL."""
    svc = SimulationService(session, bus)
    return await svc.list_session_telemetry(
        principal=principal,
        session_id=session_id,
        device_id=device_id,
        limit=limit,
        offset=offset,
    )
