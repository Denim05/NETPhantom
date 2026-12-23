"""Pure Pydantic v2 schemas for PhantomDetect & PhantomAI (Phase 6, NP-P6-03/04).

Strictly decoupled from FastAPI, SQLAlchemy, PostgreSQL, and simulation ground truth
(ADR-012): ZERO fault_id, fault_type, or FaultScenario references.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

SourceType = Literal["REAL_AGENT", "SIMULATED_ENGINE"]
SensitivityProfile = Literal["conservative", "balanced", "sensitive"]
DetectorMethodName = Literal["RULE_THRESHOLD", "ZSCORE_FALLBACK", "ISOLATION_FOREST"]
SeverityLevel = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]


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
