"""Overview telemetry schemas preserving strict Real vs Simulated separation (FR-001/002/004)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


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
