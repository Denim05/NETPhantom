"""Versioned REST API Pydantic v2 schemas for `/api/v1/diagnostics/*` (Milestone 6.3)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import (
    AIExplanationType,
    AIGenerationMode,
    DataSourceType,
    DetectorMethod,
    RootCauseCategory,
    Severity,
    WorkflowStatus,
)


class DetectRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: UUID
    enable_ml: bool = True
    lookback_samples: int = Field(default=60, ge=1, le=240)


class AnomalySummaryResponse(BaseModel):
    id: UUID
    source_type: DataSourceType
    session_id: UUID
    device_id: UUID
    device_label: str | None = None
    incident_id: UUID | None = None
    anomaly_type: str
    severity: Severity
    status: WorkflowStatus
    detector_method: DetectorMethod
    anomaly_score: float
    detected_at: datetime


class AnomalyDetailResponse(AnomalySummaryResponse):
    baseline_snapshot: dict[str, Any]
    observed_snapshot: dict[str, Any]
    feature_contributions: dict[str, Any]


class AnomalyListResponse(BaseModel):
    items: list[AnomalySummaryResponse]
    total: int
    limit: int
    offset: int


class DetectRunResponse(BaseModel):
    session_id: UUID
    source_type: DataSourceType
    samples_evaluated: int
    anomalies_created: int
    anomalies_updated: int
    anomalies_resolved: int
    detector_methods_used: list[str]
    sklearn_available: bool
    elapsed_ms: float
    anomalies: list[AnomalySummaryResponse]


class AnalyzeRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: UUID
    run_detection_first: bool = True
    enable_ml: bool = True
    lookback_samples: int = Field(default=60, ge=1, le=240)


class EvidenceItemResponse(BaseModel):
    id: UUID
    incident_id: UUID
    source_type: DataSourceType
    metric_id: int | None = None
    evidence_type: str
    metric_name: str
    observed_value: str
    baseline_value: str | None = None
    deviation_sigma: float | None = None
    weight: float
    summary_text: str
    recorded_at: datetime


class EvidenceListResponse(BaseModel):
    incident_id: UUID
    source_type: DataSourceType
    items: list[EvidenceItemResponse]
    total: int


class ExplanationResponse(BaseModel):
    id: UUID
    incident_id: UUID
    source_type: DataSourceType
    generation_mode: AIGenerationMode
    model_name: str | None = None
    explanation_type: AIExplanationType
    evidence_bundle_hash: str
    structured_output: dict[str, Any]
    markdown_body: str
    troubleshooting_steps: list[str]
    latency_ms: int
    cached: bool = False
    fallback_reason: str | None = None
    created_at: datetime


class ExplanationListResponse(BaseModel):
    incident_id: UUID
    source_type: DataSourceType
    items: list[ExplanationResponse]
    total: int


class IncidentSummaryResponse(BaseModel):
    id: UUID
    source_type: DataSourceType
    session_id: UUID
    primary_device_id: UUID | None = None
    title: str
    severity: Severity
    status: WorkflowStatus
    root_cause_category: RootCauseCategory
    confidence_score: float
    is_calibrated_probability: Literal[False] = False
    confidence_breakdown: dict[str, Any]
    evidence_count: int = 0
    opened_at: datetime
    resolved_at: datetime | None = None
    updated_at: datetime


class IncidentDetailResponse(IncidentSummaryResponse):
    hypotheses: list[dict[str, Any]]
    blast_radius: dict[str, Any]
    evidence: list[EvidenceItemResponse]
    anomalies: list[AnomalySummaryResponse]
    latest_explanation: ExplanationResponse | None = None


class IncidentListResponse(BaseModel):
    items: list[IncidentSummaryResponse]
    total: int
    limit: int
    offset: int


class AnalyzeRunResponse(BaseModel):
    session_id: UUID
    source_type: DataSourceType
    anomalies_evaluated: int
    incident: IncidentDetailResponse | None = None


class IncidentStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: WorkflowStatus


class ExplainIncidentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    explanation_type: AIExplanationType = AIExplanationType.ROOT_CAUSE_SUMMARY
    force_refresh: bool = False


class ChatMessageResponse(BaseModel):
    id: UUID
    session_id: UUID
    incident_id: UUID
    source_type: DataSourceType
    role: str
    content: str
    cited_evidence_ids: list[str]
    generation_mode: AIGenerationMode | None = None
    created_at: datetime


class ChatHistoryResponse(BaseModel):
    incident_id: UUID
    source_type: DataSourceType
    items: list[ChatMessageResponse]
    total: int


class ChatAskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=2, max_length=500)


class ChatAskResponse(BaseModel):
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse
    fallback_reason: str | None = None
