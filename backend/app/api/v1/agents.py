"""Local agent enrollment, listing, config, revocation, and identity endpoints (/api/v1/agents)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import ActorPrincipal, require_operator, require_scoped_agent
from app.db.session import get_db_session
from app.models.agent import AgentRegistration
from app.realtime.event_bus import RealtimeEventBus, get_event_bus
from app.schemas.agent import (
    AgentConfigUpdateRequest,
    AgentEnrollRequest,
    AgentEnrollResponse,
    AgentHeartbeatRequest,
    AgentHeartbeatResponse,
    AgentIdentityResponse,
    AgentListResponse,
    AgentRevokeResponse,
    AgentSummaryResponse,
    AgentTelemetryBatchRequest,
    AgentTelemetryBatchResponse,
)
from app.services.agent_service import AgentService

router = APIRouter(prefix="/agents", tags=["agents"])


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("/enroll", response_model=AgentEnrollResponse, status_code=status.HTTP_201_CREATED)
async def enroll_agent(
    payload: AgentEnrollRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(require_operator)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AgentEnrollResponse:
    """Register a local monitoring agent and return its one-time raw Bearer token once."""
    svc = AgentService(session, bus)
    return await svc.enroll(principal=principal, request=payload, client_ip=_client_ip(request))


@router.get("", response_model=AgentListResponse)
async def list_agents(
    principal: Annotated[ActorPrincipal, Depends(require_operator)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AgentListResponse:
    """List enrolled local agents (ownership-scoped for operators; full list for admins)."""
    svc = AgentService(session, bus)
    return await svc.list_agents(principal=principal)


@router.post("/{agent_id}/revoke", response_model=AgentRevokeResponse)
async def revoke_agent(
    agent_id: UUID,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(require_operator)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AgentRevokeResponse:
    """Immediately revoke an enrolled local agent token."""
    svc = AgentService(session, bus)
    return await svc.revoke(principal=principal, agent_id=agent_id, client_ip=_client_ip(request))


@router.patch("/{agent_id}/config", response_model=AgentSummaryResponse)
async def update_agent_config(
    agent_id: UUID,
    payload: AgentConfigUpdateRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(require_operator)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AgentSummaryResponse:
    """Update validated probe targets and intervals for an owned local agent (SEC-008)."""
    svc = AgentService(session, bus)
    return await svc.update_config(
        principal=principal,
        agent_id=agent_id,
        request=payload,
        client_ip=_client_ip(request),
    )


@router.get("/{agent_id}/identity", response_model=AgentIdentityResponse)
async def verify_agent_identity(
    agent: Annotated[AgentRegistration, Depends(require_scoped_agent)],
) -> AgentIdentityResponse:
    """Read-only scoped Bearer authentication check for an enrolled local agent (SEC-002)."""
    return AgentIdentityResponse(
        agent_id=agent.id,
        agent_name=agent.agent_name,
        status=agent.status,
        probe_config=agent.probe_config,
        packet_inspection_opted_in=agent.packet_inspection_opted_in,
    )


@router.post("/{agent_id}/heartbeat", response_model=AgentHeartbeatResponse)
async def agent_heartbeat(
    payload: AgentHeartbeatRequest,
    agent: Annotated[AgentRegistration, Depends(require_scoped_agent)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AgentHeartbeatResponse:
    """Receive authenticated local agent liveness metadata and return active probe_config."""
    svc = AgentService(session, bus)
    return await svc.heartbeat(agent=agent, request=payload)


@router.post(
    "/{agent_id}/telemetry",
    response_model=AgentTelemetryBatchResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def ingest_agent_telemetry(
    payload: AgentTelemetryBatchRequest,
    agent: Annotated[AgentRegistration, Depends(require_scoped_agent)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AgentTelemetryBatchResponse:
    """Idempotently ingest 1-200 REAL_AGENT telemetry records with batch_id deduplication."""
    svc = AgentService(session, bus)
    return await svc.ingest_telemetry(agent=agent, request=payload)
