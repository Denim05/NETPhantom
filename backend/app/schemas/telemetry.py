"""Overview telemetry schemas preserving strict Real vs Simulated separation (FR-001/002/004)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

TelemetryWindow = Literal["15m", "1h", "6h", "24h", "7d"]


class RealOverviewBlock(BaseModel):
    source_type: Literal["REAL_AGENT"] = "REAL_AGENT"
    status: Literal["ONLINE", "DEGRADED", "OFFLINE", "NO_ACTIVE_AGENT", "LOCKED_IN_DEMO_SANDBOX"]
    notice: str
    online_agents: int | None = None
    total_agents: int | None = None
    active_incidents: int | None = None
    avg_latency_ms: float | None = None
    packet_loss_pct: float | None = None
    jitter_ms: float | None = None
    last_updated_at: datetime | None = None


class SimulatedOverviewBlock(BaseModel):
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    status: Literal["RUNNING", "PAUSED", "NO_ACTIVE_SIMULATION"]
    notice: str
    active_sessions: int
    virtual_nodes: int
    active_incidents: int
    avg_latency_ms: float | None = None
    packet_loss_pct: float | None = None
    jitter_ms: float | None = None
    last_updated_at: datetime | None = None


class OverviewTelemetryResponse(BaseModel):
    """Strictly non-blended Overview response — real and simulated blocks never share KPIs."""

    generated_at: datetime
    real: RealOverviewBlock
    simulated: SimulatedOverviewBlock


class TelemetrySeriesPoint(BaseModel):
    """Single genuine PostgreSQL network_metrics record — None stays null, never fake zeros."""

    id: int
    source_type: Literal["REAL_AGENT", "SIMULATED_ENGINE"]
    session_id: UUID
    device_id: UUID
    recorded_at: datetime
    latency_avg_ms: float | None = None
    latency_p95_ms: float | None = None
    jitter_ms: float | None = None
    packet_loss_pct: float | None = None
    gateway_rtt_ms: float | None = None
    gateway_loss_pct: float | None = None
    dns_rtt_ms: float | None = None
    dns_rcode: str | None = None
    dns_resolver: str | None = None
    internet_reachable: bool | None = None
    throughput_rx_kbps: float | None = None
    throughput_tx_kbps: float | None = None
    interface_errors: int | None = None
    link_utilization_pct: float | None = None
    connection_failures: int = 0
    probe_details: dict[str, Any] = Field(default_factory=dict)


class TelemetrySeriesResponse(BaseModel):
    """Provenance-isolated time-series response ordered ascending by recorded_at."""

    source_type: Literal["REAL_AGENT", "SIMULATED_ENGINE"]
    window: TelemetryWindow
    device_id: UUID | None = None
    agent_id: UUID | None = None
    limit: int
    total: int
    generated_at: datetime
    items: list[TelemetrySeriesPoint] = Field(default_factory=list)
