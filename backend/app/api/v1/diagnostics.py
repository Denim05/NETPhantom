"""Versioned Diagnostics REST API endpoints (`/api/v1/diagnostics/*`, Milestone 6.3).

Supports authenticated Operators, Admins, and Demo Sandbox viewers with strict provenance
isolation (`REAL_AGENT` vs `SIMULATED_ENGINE`), operator ownership enforcement, per-actor
sliding-window rate limits, and ADR-012 blind observable responses.
"""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import RateLimitExceededError
from app.core.middleware import SlidingWindowRateLimiter
from app.core.rbac import ActorPrincipal, get_current_principal
from app.db.session import get_db_session
from app.models.enums import (
    DataSourceType,
    DetectorMethod,
    RootCauseCategory,
    Severity,
    WorkflowStatus,
)
from app.realtime.event_bus import RealtimeEventBus, get_event_bus
from app.schemas.diagnostic import (
    AnalyzeRunRequest,
    AnalyzeRunResponse,
    AnomalyDetailResponse,
    AnomalyListResponse,
    ChatAskRequest,
    ChatAskResponse,
    ChatHistoryResponse,
    DetectRunRequest,
    DetectRunResponse,
    EvidenceListResponse,
    ExplainIncidentRequest,
    ExplanationListResponse,
    ExplanationResponse,
    IncidentDetailResponse,
    IncidentListResponse,
    IncidentStatusUpdateRequest,
)
from app.services.intelligence_service import IntelligenceService

router = APIRouter(prefix="/diagnostics", tags=["diagnostics"])

_diag_compute_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=60)
_ai_operator_limiter = SlidingWindowRateLimiter(max_requests=15, window_seconds=60)
_ai_demo_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=60)


def reset_diagnostic_rate_limiters() -> None:
    """Reset in-memory diagnostic rate limiters (used in automated tests)."""
    _diag_compute_limiter._buckets.clear()
    _ai_operator_limiter._buckets.clear()
    _ai_demo_limiter._buckets.clear()


def _enforce_compute_rate_limit(principal: ActorPrincipal) -> None:
    allowed, retry_after = _diag_compute_limiter.check(f"diag:compute:{principal.subject_id}")
    if not allowed:
        raise RateLimitExceededError(retry_after_seconds=retry_after)


def _enforce_ai_rate_limit(principal: ActorPrincipal) -> None:
    limiter = _ai_demo_limiter if principal.is_demo else _ai_operator_limiter
    allowed, retry_after = limiter.check(f"diag:ai:{principal.subject_id}")
    if not allowed:
        raise RateLimitExceededError(retry_after_seconds=retry_after)


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


# ------------------------------------------------------------------
# Layer 1 — PhantomDetect Endpoints
# ------------------------------------------------------------------


@router.post("/detect", response_model=DetectRunResponse)
async def run_detection(
    payload: DetectRunRequest,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> DetectRunResponse:
    """Run blind PhantomDetect over recent persisted telemetry for an accessible session."""
    _enforce_compute_rate_limit(principal)
    svc = IntelligenceService(session, bus)
    return await svc.run_detection(principal=principal, request=payload)


@router.get("/anomalies", response_model=AnomalyListResponse)
async def list_anomalies(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
    source_type: Annotated[DataSourceType | None, Query()] = None,
    session_id: Annotated[UUID | None, Query()] = None,
    device_id: Annotated[UUID | None, Query()] = None,
    severity: Annotated[Severity | None, Query()] = None,
    status: Annotated[WorkflowStatus | None, Query()] = None,
    detector_method: Annotated[DetectorMethod | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AnomalyListResponse:
    """List persisted anomalies scoped to the caller's authorized sessions and provenance."""
    svc = IntelligenceService(session, bus)
    return await svc.list_anomalies(
        principal=principal,
        source_type=source_type,
        session_id=session_id,
        device_id=device_id,
        severity=severity,
        status=status,
        detector_method=detector_method,
        limit=limit,
        offset=offset,
    )


@router.get("/anomalies/{anomaly_id}", response_model=AnomalyDetailResponse)
async def get_anomaly_detail(
    anomaly_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AnomalyDetailResponse:
    """Retrieve full baseline/observed snapshots and feature contributions for one anomaly."""
    svc = IntelligenceService(session, bus)
    return await svc.get_anomaly_detail(principal=principal, anomaly_id=anomaly_id)


# ------------------------------------------------------------------
# Layers 2–3 — Topology Correlation, Deterministic RCA & Incidents
# ------------------------------------------------------------------


@router.post("/analyze", response_model=AnalyzeRunResponse)
async def run_analysis(
    payload: AnalyzeRunRequest,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> AnalyzeRunResponse:
    """Run blind topology correlation + 7-class deterministic RCA and persist Incident/Evidence."""
    _enforce_compute_rate_limit(principal)
    svc = IntelligenceService(session, bus)
    return await svc.run_analysis(principal=principal, request=payload)


@router.get("/incidents", response_model=IncidentListResponse)
async def list_incidents(
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
    source_type: Annotated[DataSourceType | None, Query()] = None,
    session_id: Annotated[UUID | None, Query()] = None,
    severity: Annotated[Severity | None, Query()] = None,
    status: Annotated[WorkflowStatus | None, Query()] = None,
    root_cause_category: Annotated[RootCauseCategory | None, Query()] = None,
    search: Annotated[str | None, Query(max_length=120)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> IncidentListResponse:
    """List correlated incidents scoped strictly to the caller's authorized sessions."""
    svc = IntelligenceService(session, bus)
    return await svc.list_incidents(
        principal=principal,
        source_type=source_type,
        session_id=session_id,
        severity=severity,
        status=status,
        root_cause_category=root_cause_category,
        search=search,
        limit=limit,
        offset=offset,
    )


@router.get("/incidents/{incident_id}", response_model=IncidentDetailResponse)
async def get_incident_detail(
    incident_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> IncidentDetailResponse:
    """Retrieve complete incident dossier including evidence, hypotheses, and blast radius."""
    svc = IntelligenceService(session, bus)
    return await svc.get_incident_detail(principal=principal, incident_id=incident_id)


@router.get("/incidents/{incident_id}/evidence", response_model=EvidenceListResponse)
async def list_incident_evidence(
    incident_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> EvidenceListResponse:
    """List persisted observable diagnostic evidence records bound to an incident."""
    svc = IntelligenceService(session, bus)
    return await svc.list_incident_evidence(principal=principal, incident_id=incident_id)


@router.patch("/incidents/{incident_id}/status", response_model=IncidentDetailResponse)
async def update_incident_status(
    incident_id: UUID,
    payload: IncidentStatusUpdateRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> IncidentDetailResponse:
    """Transition incident workflow status (OPEN, INVESTIGATING, RESOLVED, DISMISSED)."""
    _enforce_compute_rate_limit(principal)
    svc = IntelligenceService(session, bus)
    return await svc.update_incident_status(
        principal=principal,
        incident_id=incident_id,
        request=payload,
        client_ip=_client_ip(request),
    )


# ------------------------------------------------------------------
# Layer 4 — Grounded Explanations & Scoped Diagnostic Q&A
# ------------------------------------------------------------------


@router.post("/incidents/{incident_id}/explain", response_model=ExplanationResponse)
async def explain_incident(
    incident_id: UUID,
    payload: ExplainIncidentRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> ExplanationResponse:
    """Generate or retrieve hash-cached grounded explanation (Gemini or Deterministic Fallback)."""
    _enforce_ai_rate_limit(principal)
    svc = IntelligenceService(session, bus)
    return await svc.explain_incident(
        principal=principal,
        incident_id=incident_id,
        request=payload,
        client_ip=_client_ip(request),
    )


@router.get("/incidents/{incident_id}/explanations", response_model=ExplanationListResponse)
async def list_explanations(
    incident_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> ExplanationListResponse:
    """List persisted explanation artifacts for an incident."""
    svc = IntelligenceService(session, bus)
    return await svc.list_explanations(principal=principal, incident_id=incident_id)


@router.get("/incidents/{incident_id}/chat", response_model=ChatHistoryResponse)
async def list_incident_chat(
    incident_id: UUID,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> ChatHistoryResponse:
    """List scoped follow-up diagnostic Q&A messages for an incident."""
    svc = IntelligenceService(session, bus)
    return await svc.list_chat(principal=principal, incident_id=incident_id)


@router.post("/incidents/{incident_id}/chat", response_model=ChatAskResponse)
async def ask_incident_chat(
    incident_id: UUID,
    payload: ChatAskRequest,
    request: Request,
    principal: Annotated[ActorPrincipal, Depends(get_current_principal)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    bus: Annotated[RealtimeEventBus, Depends(get_event_bus)],
) -> ChatAskResponse:
    """Ask a scoped diagnostic question grounded strictly in the incident's persisted evidence."""
    _enforce_ai_rate_limit(principal)
    svc = IntelligenceService(session, bus)
    return await svc.ask_chat(
        principal=principal,
        incident_id=incident_id,
        request=payload,
        client_ip=_client_ip(request),
    )
