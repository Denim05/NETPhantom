"""Pure Pydantic v2 schemas for PhantomDetect & PhantomAI (Phase 6, NP-P6-03/04).

Strictly decoupled from FastAPI, SQLAlchemy, PostgreSQL, and simulation ground truth
(ADR-012): ZERO fault_id, fault_type, or FaultScenario references.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

SourceType = Literal["REAL_AGENT", "SIMULATED_ENGINE"]
SensitivityProfile = Literal["conservative", "balanced", "sensitive"]
DetectorMethodName = Literal["RULE_THRESHOLD", "ZSCORE_FALLBACK", "ISOLATION_FOREST"]
SeverityLevel = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
RootCauseCategoryName = Literal[
    "DNS_RESOLUTION_FAILURE",
    "LOCAL_GATEWAY_FAILURE",
    "UPSTREAM_WAN_OUTAGE",
    "LINK_CONGESTION",
    "PACKET_LOSS_DEGRADATION",
    "TARGET_SERVICE_FAILURE",
    "UNDETERMINED_INSUFFICIENT_EVIDENCE",
]
AIGenerationModeName = Literal["GEMINI_GROUNDED", "DETERMINISTIC_FALLBACK"]
AIExplanationTypeName = Literal[
    "ROOT_CAUSE_SUMMARY", "TROUBLESHOOTING_GUIDE", "DIAGNOSTIC_REPORT"
]


class TelemetrySample(BaseModel):
    """Strictly blind observable telemetry sample for one entity at one point in time."""

    model_config = ConfigDict(extra="forbid")

    source_type: SourceType
    session_id: str = Field(min_length=1, max_length=64)
    device_id: str = Field(min_length=1, max_length=64)
    recorded_at: datetime
    metric_id: int | None = None

    latency_avg_ms: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    jitter_ms: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    packet_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    gateway_rtt_ms: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    gateway_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    dns_rtt_ms: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    dns_rcode: str | None = Field(default=None, max_length=32)
    link_utilization_pct: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    throughput_rx_kbps: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    throughput_tx_kbps: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    cpu_pct: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    memory_pct: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    internet_reachable: bool | None = None
    operational_state: Literal["UP", "DEGRADED", "DOWN"] | None = None


class EntityBaselineSummary(BaseModel):
    """Snapshot of an entity's rolling robust baseline (median + MAD)."""

    model_config = ConfigDict(extra="forbid")

    sample_count: int = Field(ge=0)
    cold_start_active: bool
    medians: dict[str, float] = Field(default_factory=dict)
    mads: dict[str, float] = Field(default_factory=dict)
    sigmas: dict[str, float] = Field(default_factory=dict)


class DetectionFinding(BaseModel):
    """Confirmed anomaly finding emitted by PhantomDetect (Layer 1)."""

    model_config = ConfigDict(extra="forbid")

    source_type: SourceType
    session_id: str
    device_id: str
    anomaly_type: str = Field(min_length=1, max_length=64)
    severity: SeverityLevel
    detector_method: DetectorMethodName
    anomaly_score: float = Field(ge=0.0, le=1.0)
    baseline_snapshot: dict[str, Any]
    observed_snapshot: dict[str, Any]
    feature_contributions: dict[str, float]
    detected_at: datetime
    metric_id: int | None = None
    deduplicated: bool = False
    consecutive_hits: int = Field(default=1, ge=1)


class DetectionBatchResult(BaseModel):
    """Aggregate output from evaluating a batch of observable telemetry samples."""

    model_config = ConfigDict(extra="forbid")

    source_type: SourceType
    session_id: str
    samples_evaluated: int = Field(ge=0)
    findings: list[DetectionFinding] = Field(default_factory=list)
    resolved_anomaly_keys: list[str] = Field(default_factory=list)
    detector_methods_used: list[DetectorMethodName] = Field(default_factory=list)
    sklearn_available: bool = False
    elapsed_ms: float = Field(ge=0.0)


# =========================================================================
# PhantomAI Layer 2–4 Schemas (NP-P6-04, ADR-026, ADR-027, ADR-031)
# =========================================================================


class StaticTopologyNode(BaseModel):
    """Static observable topology node (strictly blind — zero fault state)."""

    model_config = ConfigDict(extra="forbid")

    node_key: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=128)
    node_type: Literal["host", "endpoint", "router", "server", "dns_service"]
    is_gateway: bool = False
    dns_node_key: str | None = None
    target_server_keys: list[str] = Field(default_factory=list)


class StaticTopologyLink(BaseModel):
    """Static observable topology link (strictly blind — zero fault state)."""

    model_config = ConfigDict(extra="forbid")

    link_key: str = Field(min_length=1, max_length=64)
    source_node_key: str = Field(min_length=1, max_length=64)
    target_node_key: str = Field(min_length=1, max_length=64)
    bandwidth_mbps: float = Field(default=100.0, gt=0.0, allow_inf_nan=False)


class StaticTopologySnapshot(BaseModel):
    """Static graph snapshot passed into Layer 2 NetworkX correlator."""

    model_config = ConfigDict(extra="forbid")

    nodes: list[StaticTopologyNode] = Field(default_factory=list)
    links: list[StaticTopologyLink] = Field(default_factory=list)


class BlastRadiusGraph(BaseModel):
    """Layer 2 NetworkX dependency & blast-radius correlation output."""

    model_config = ConfigDict(extra="forbid")

    suspected_root_entity: str = Field(min_length=1, max_length=128)
    suspected_root_type: Literal["node", "link", "hop", "unknown"] = "unknown"
    affected_node_keys: list[str] = Field(default_factory=list)
    affected_link_ids: list[str] = Field(default_factory=list)
    path_summary: list[str] = Field(default_factory=list)
    topology_consistency: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)


class EvidenceItem(BaseModel):
    """Atomic cited diagnostic evidence row backing a Layer 3 RCA verdict."""

    model_config = ConfigDict(extra="forbid")

    evidence_id: UUID
    metric_id: int | None = None
    evidence_type: str = Field(min_length=1, max_length=64)
    metric_name: str = Field(min_length=1, max_length=64)
    observed_value: str = Field(min_length=1, max_length=128)
    baseline_value: str | None = Field(default=None, max_length=128)
    deviation_sigma: float | None = Field(default=None, allow_inf_nan=False)
    weight: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    summary_text: str = Field(min_length=1, max_length=500)
    recorded_at: datetime


class ConfidenceBreakdown(BaseModel):
    """Four-factor itemized Evidence-Strength Composite Score breakdown (ADR-031)."""

    model_config = ConfigDict(extra="forbid")

    signal_strength: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    corroborating_checks: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    topology_consistency: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    sample_sufficiency: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)


class RootCauseHypothesis(BaseModel):
    """Ranked Layer 3 deterministic root-cause hypothesis."""

    model_config = ConfigDict(extra="forbid")

    category: RootCauseCategoryName
    score: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    supporting_evidence_ids: list[UUID] = Field(default_factory=list)
    counter_evidence_notes: list[str] = Field(default_factory=list)


class DiagnosticEvidenceBundle(BaseModel):
    """Locked Layer 3 deterministic verdict passed to Layer 4 (Gemini / Fallback).

    Per ADR-031, `confidence_score` is an uncalibrated evidence-strength composite score
    (`is_calibrated_probability` is always False until empirical calibration completes).
    """

    model_config = ConfigDict(extra="forbid")

    incident_id: UUID
    source_type: SourceType
    session_id: str = Field(min_length=1, max_length=64)
    severity: SeverityLevel
    title: str = Field(min_length=1, max_length=200)
    primary_root_cause: RootCauseCategoryName
    confidence_score: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    is_calibrated_probability: Literal[False] = False
    confidence_breakdown: ConfidenceBreakdown
    hypotheses: list[RootCauseHypothesis]
    blast_radius: BlastRadiusGraph
    evidence: list[EvidenceItem]
    evidence_bundle_hash: str = Field(min_length=64, max_length=64)
    missing_telemetry_notes: list[str] = Field(default_factory=list)
    evaluated_at: datetime


class GeminiExplanationOutput(BaseModel):
    """Strict validated structured output contract for Layer 4 explanations."""

    model_config = ConfigDict(extra="forbid")

    executive_summary: str = Field(min_length=20, max_length=1200)
    technical_explanation: str = Field(min_length=20, max_length=3000)
    cited_evidence_ids: list[UUID] = Field(default_factory=list)
    troubleshooting_steps: list[str] = Field(min_length=1, max_length=8)
    limitations_and_caveats: list[str] = Field(default_factory=list)


class PhantomAIExplanationResult(BaseModel):
    """Final Layer 4 explanation envelope (Gemini Grounded or Deterministic Fallback)."""

    model_config = ConfigDict(extra="forbid")

    incident_id: UUID
    source_type: SourceType
    generation_mode: AIGenerationModeName
    model_name: str | None = None
    explanation_type: AIExplanationTypeName
    evidence_bundle_hash: str = Field(min_length=64, max_length=64)
    structured_output: GeminiExplanationOutput
    markdown_body: str = Field(min_length=1)
    troubleshooting_steps: list[str] = Field(min_length=1, max_length=8)
    latency_ms: int = Field(ge=0)
    fallback_reason: str | None = None


class ChatTurn(BaseModel):
    """Single bounded conversation turn for incident-scoped Q&A."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ScopedChatAnswer(BaseModel):
    """Validated incident-scoped Q&A response grounded strictly in bundle evidence."""

    model_config = ConfigDict(extra="forbid")

    incident_id: UUID
    source_type: SourceType
    generation_mode: AIGenerationModeName
    model_name: str | None = None
    content: str = Field(min_length=1, max_length=3000)
    cited_evidence_ids: list[UUID] = Field(default_factory=list)
    latency_ms: int = Field(ge=0)
    fallback_reason: str | None = None
