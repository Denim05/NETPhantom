"""Strict Pydantic v2 request/response contracts for `/api/v1/simulations/*` (Milestone 5.2).

Enforces ADR-012 blind ground-truth isolation:
- Observable responses (`SessionStateResponse`, `ObservableTelemetryItem`,
  `ObservableTelemetryListResponse`) NEVER expose `fault_id`, `fault_type`, or hidden
  ground-truth labels.
- Only opaque `fault_handle_id` receipts are returned to the authorized fault-injecting
  operator/sandbox caller so they can later clear the injected fault.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import FaultType, LinkState, SessionStatus
from app.simulation.models import (
    HardwareProfileId,
    SimNodeType,
    TickLinkStatus,
    TickNodeMetric,
    TopologyLinkDTO,
    TopologyNodeDTO,
    TopologyValidationIssue,
)

SimulationControlAction = Literal["START", "PAUSE", "RESUME", "STEP", "STOP", "RESET"]


class NetworkCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=140)
    description: str = Field(default="", max_length=2000)
    default_seed: int = Field(default=42, ge=0, le=2_147_483_647)
    canvas_viewport: dict[str, Any] = Field(default_factory=dict)
    nodes: list[TopologyNodeDTO] = Field(min_length=1, max_length=50)
    links: list[TopologyLinkDTO] = Field(default_factory=list, max_length=100)


class NetworkUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=140)
    description: str = Field(default="", max_length=2000)
    default_seed: int = Field(default=42, ge=0, le=2_147_483_647)
    canvas_viewport: dict[str, Any] | None = None
    nodes: list[TopologyNodeDTO] = Field(min_length=1, max_length=50)
    links: list[TopologyLinkDTO] = Field(default_factory=list, max_length=100)


class NetworkCloneRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=140)


class SimulationNodeResponse(BaseModel):
    id: UUID
    device_id: UUID | None = None
    node_key: str
    label: str
    node_type: SimNodeType
    ip_label: str
    pos_x: float
    pos_y: float
    base_latency_ms: float
    capacity_mbps: float
    hardware_profile: HardwareProfileId
    dns_node_key: str | None = None
    target_server_keys: list[str] = Field(default_factory=list)
    traffic_demand_mbps: float = 15.0
    is_gateway: bool = False
    default_rcode: str = "NOERROR"
    config: dict[str, Any] = Field(default_factory=dict)


class SimulationLinkResponse(BaseModel):
    id: UUID
    link_key: str
    source_node_id: UUID
    target_node_id: UUID
    source_node_key: str
    target_node_key: str
    bandwidth_mbps: float
    base_latency_ms: float
    base_jitter_ms: float
    base_packet_loss_pct: float
    initial_state: LinkState


class NetworkSummaryResponse(BaseModel):
    id: UUID
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    name: str
    description: str
    is_preset: bool
    preset_key: str | None = None
    schema_version: str
    default_seed: int
    node_count: int
    link_count: int
    created_at: datetime
    updated_at: datetime


class NetworkListResponse(BaseModel):
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    items: list[NetworkSummaryResponse]
    total: int
    limit: int
    offset: int


class NetworkDetailResponse(BaseModel):
    id: UUID
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    name: str
    description: str
    is_preset: bool
    preset_key: str | None = None
    schema_version: str
    default_seed: int
    canvas_viewport: dict[str, Any]
    nodes: list[SimulationNodeResponse]
    links: list[SimulationLinkResponse]
    warnings: list[TopologyValidationIssue] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class SessionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    network_id: UUID
    prng_seed: int | None = Field(default=None, ge=0, le=2_147_483_647)
    tick_interval_ms: int = Field(default=1000, ge=200, le=60_000)
    speed_multiplier: float = Field(default=1.0)
    auto_start: bool = True

    @field_validator("speed_multiplier")
    @classmethod
    def validate_speed(cls, value: float) -> float:
        if value not in (1.0, 2.0, 5.0):
            raise ValueError("speed_multiplier must be one of 1.0, 2.0, or 5.0.")
        return value


class SessionControlRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: SimulationControlAction | None = None
    speed_multiplier: float | None = None

    @field_validator("speed_multiplier")
    @classmethod
    def validate_speed(cls, value: float | None) -> float | None:
        if value is not None and value not in (1.0, 2.0, 5.0):
            raise ValueError("speed_multiplier must be one of 1.0, 2.0, or 5.0.")
        return value

    @model_validator(mode="after")
    def require_action_or_speed(self) -> SessionControlRequest:
        if self.action is None and self.speed_multiplier is None:
            raise ValueError("Provide at least one of 'action' or 'speed_multiplier'.")
        return self


class SessionSummaryResponse(BaseModel):
    session_id: UUID
    network_id: UUID
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    status: SessionStatus
    current_tick: int
    prng_seed: int
    tick_interval_ms: int
    speed_multiplier: float
    is_demo_sandbox: bool
    started_at: datetime
    last_activity_at: datetime
    ended_at: datetime | None = None


class SessionListResponse(BaseModel):
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    items: list[SessionSummaryResponse]
    total: int
    limit: int
    offset: int


class SessionStateResponse(BaseModel):
    """Strictly BLIND observable simulation state (zero fault_id, zero fault_type)."""

    session_id: UUID
    network_id: UUID
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    status: SessionStatus
    current_tick: int
    prng_seed: int
    tick_interval_ms: int
    speed_multiplier: float
    auto_paused: bool = False
    ticks_advanced: int = 0
    active_fault_count: int = 0
    started_at: datetime
    last_activity_at: datetime
    ended_at: datetime | None = None
    node_metrics: list[TickNodeMetric] = Field(default_factory=list)
    link_statuses: list[TickLinkStatus] = Field(default_factory=list)


class FaultInjectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_node_id: UUID | None = None
    target_link_id: UUID | None = None
    fault_type: FaultType
    parameters: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_single_target(self) -> FaultInjectRequest:
        if (self.target_node_id is None) == (self.target_link_id is None):
            raise ValueError("Specify strictly one of target_node_id OR target_link_id.")
        return self


class FaultInjectionReceiptResponse(BaseModel):
    """Opaque mutation receipt returned strictly to the authorized injecting operator/sandbox."""

    fault_handle_id: UUID
    session_id: UUID
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    injected_at_tick: int
    is_active: bool


class FaultClearReceiptResponse(BaseModel):
    fault_handle_id: UUID
    session_id: UUID
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    cleared_at_tick: int | None
    is_active: bool


class ObservableTelemetryItem(BaseModel):
    id: int
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    session_id: UUID
    device_id: UUID
    node_key: str
    tick: int | None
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


class ObservableTelemetryListResponse(BaseModel):
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    session_id: UUID
    items: list[ObservableTelemetryItem]
    total: int
    limit: int
    offset: int
