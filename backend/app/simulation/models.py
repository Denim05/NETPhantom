"""Typed Pydantic v2 DTOs for the pure-Python PhantomSim simulation core (Milestone 5.1).

Strictly decoupled from FastAPI, SQLAlchemy, PostgreSQL, and NumPy (NP-ARCH-08 §1).
Enforces ADR-012 blind ground-truth isolation: observable telemetry DTOs (TickNodeMetric,
TickLinkStatus, TickTelemetryFrame) contain ZERO fault_id, fault_type, or hidden labels.
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

MAX_TOPOLOGY_NODES = 50
MAX_TOPOLOGY_LINKS = 100

SimNodeType = Literal["endpoint", "router", "server", "dns_service"]
SimLinkState = Literal["UP", "DEGRADED", "DOWN"]
SimFaultType = Literal[
    "DNS_FAILURE",
    "PACKET_LOSS",
    "LATENCY_SPIKE",
    "LINK_CONGESTION",
    "CONNECTION_FAILURE",
]
DnsFaultMode = Literal["TIMEOUT", "SERVFAIL", "NXDOMAIN", "SLOW"]
SimWorldStatus = Literal["IDLE", "RUNNING", "PAUSED", "STOPPED"]

# ADR-022 non-breaking hardware profile mapping onto NetPhantom's 10-model 3D registry
HardwareProfileId = Literal[
    "NP-3D-GW-01",
    "NP-3D-RTR-01",
    "NP-3D-SW-01",
    "NP-3D-FW-01",
    "NP-3D-RACK-01",
    "NP-3D-SRV-01",
    "NP-3D-AP-01",
    "NP-3D-WS-01",
    "NP-3D-LAP-01",
    "NP-3D-IOT-01",
]

DEFAULT_HARDWARE_PROFILE_BY_NODE_TYPE: dict[SimNodeType, HardwareProfileId] = {
    "endpoint": "NP-3D-WS-01",
    "router": "NP-3D-RTR-01",
    "server": "NP-3D-SRV-01",
    "dns_service": "NP-3D-GW-01",
}


def resolve_hardware_profile(node_type: SimNodeType, config: dict[str, Any]) -> HardwareProfileId:
    """Resolve a validated 3D hardware profile from node config with deterministic fallback."""
    candidate = config.get("hardware_profile")
    valid_profiles: set[str] = {
        "NP-3D-GW-01",
        "NP-3D-RTR-01",
        "NP-3D-SW-01",
        "NP-3D-FW-01",
        "NP-3D-RACK-01",
        "NP-3D-SRV-01",
        "NP-3D-AP-01",
        "NP-3D-WS-01",
        "NP-3D-LAP-01",
        "NP-3D-IOT-01",
    }
    if isinstance(candidate, str) and candidate in valid_profiles:
        return candidate  # type: ignore[return-value]
    return DEFAULT_HARDWARE_PROFILE_BY_NODE_TYPE[node_type]


class TopologyNodeDTO(BaseModel):
    """Canonical virtual node definition shared across 2D React Flow, 3D Spatial, and engine."""

    model_config = ConfigDict(extra="forbid")

    node_key: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
    label: str = Field(min_length=1, max_length=120)
    node_type: SimNodeType
    ip_label: str = Field(min_length=1, max_length=64)
    pos_x: float = 0.0
    pos_y: float = 0.0
    base_latency_ms: float = Field(default=1.0, ge=0.0, le=5000.0)
    capacity_mbps: float = Field(default=1000.0, gt=0.0, le=1_000_000.0)
    # Role-specific deterministic simulation parameters
    dns_node_key: str | None = Field(default=None, max_length=64)
    target_server_keys: tuple[str, ...] = Field(default=())
    traffic_demand_mbps: float = Field(default=15.0, ge=0.0, le=100_000.0)
    is_gateway: bool = False
    default_rcode: str = Field(default="NOERROR", min_length=2, max_length=16)
    config: dict[str, Any] = Field(default_factory=dict)

    @property
    def hardware_profile(self) -> HardwareProfileId:
        return resolve_hardware_profile(self.node_type, self.config)


class TopologyLinkDTO(BaseModel):
    """Canonical undirected weighted virtual link between two nodes."""

    model_config = ConfigDict(extra="forbid")

    link_key: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
    source_node_key: str = Field(min_length=1, max_length=64)
    target_node_key: str = Field(min_length=1, max_length=64)
    bandwidth_mbps: float = Field(default=100.0, gt=0.0, le=1_000_000.0)
    base_latency_ms: float = Field(default=5.0, ge=0.0, le=5000.0)
    base_jitter_ms: float = Field(default=0.5, ge=0.0, le=2000.0)
    base_packet_loss_pct: float = Field(default=0.0, ge=0.0, le=100.0)
    initial_state: SimLinkState = "UP"


class TopologyGraphDTO(BaseModel):
    """Canonical versioned topology graph contract (NP-ARCH-08, ADR-021)."""

    model_config = ConfigDict(extra="forbid")

    schema_version: str = Field(default="netphantom.topology.v1", max_length=32)
    name: str = Field(min_length=1, max_length=140)
    description: str = Field(default="", max_length=2000)
    default_seed: int = Field(default=42, ge=0, le=2_147_483_647)
    nodes: tuple[TopologyNodeDTO, ...]
    links: tuple[TopologyLinkDTO, ...] = Field(default=())

    def canonical_json(self) -> str:
        """Deterministic canonical JSON serialization (sorted nodes, links, and keys)."""
        sorted_nodes = sorted(self.nodes, key=lambda n: n.node_key)
        sorted_links = sorted(self.links, key=lambda ln: ln.link_key)
        payload = {
            "schema_version": self.schema_version,
            "name": self.name,
            "description": self.description,
            "default_seed": self.default_seed,
            "nodes": [n.model_dump(mode="json") for n in sorted_nodes],
            "links": [ln.model_dump(mode="json") for ln in sorted_links],
        }
        return json.dumps(payload, sort_keys=True, separators=(",", ":"))


class TopologyValidationIssue(BaseModel):
    """Structured validation error or non-blocking warning."""

    model_config = ConfigDict(extra="forbid")

    code: str
    message: str
    entity_key: str | None = None


class TopologyValidationResult(BaseModel):
    """Validation outcome separating hard blocking errors from non-blocking advisories."""

    model_config = ConfigDict(extra="forbid")

    is_valid: bool
    node_count: int
    link_count: int
    errors: tuple[TopologyValidationIssue, ...] = Field(default=())
    warnings: tuple[TopologyValidationIssue, ...] = Field(default=())


class FaultSpec(BaseModel):
    """Validated fault injection specification (kept strictly internal to SimulationWorld)."""

    model_config = ConfigDict(extra="forbid")

    fault_id: str = Field(min_length=1, max_length=64)
    fault_type: SimFaultType
    target_node_key: str | None = Field(default=None, max_length=64)
    target_link_key: str | None = Field(default=None, max_length=64)
    parameters: dict[str, Any] = Field(default_factory=dict)
    injected_at_tick: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def validate_single_target_and_params(self) -> FaultSpec:
        has_node = self.target_node_key is not None
        has_link = self.target_link_key is not None
        if has_node == has_link:
            raise ValueError(
                "FaultSpec must target strictly one of target_node_key OR target_link_key."
            )

        params = self.parameters
        if self.fault_type == "DNS_FAILURE":
            if not has_node:
                raise ValueError("DNS_FAILURE must target a dns_service node (target_node_key).")
            mode = params.get("mode", "TIMEOUT")
            if mode not in {"TIMEOUT", "SERVFAIL", "NXDOMAIN", "SLOW"}:
                raise ValueError(f"Invalid DNS_FAILURE mode: {mode!r}")
            added_delay = float(params.get("added_delay_ms", 0.0))
            if not (0.0 <= added_delay <= 5000.0):
                raise ValueError("DNS_FAILURE added_delay_ms must be between 0 and 5000.")
            rate = float(params.get("failure_rate_pct", 100.0))
            if not (0.0 <= rate <= 100.0):
                raise ValueError("DNS_FAILURE failure_rate_pct must be between 0 and 100.")
        elif self.fault_type == "PACKET_LOSS":
            loss_pct = float(params.get("loss_pct", 25.0))
            if not (1.0 <= loss_pct <= 100.0):
                raise ValueError("PACKET_LOSS loss_pct must be between 1 and 100.")
            if not isinstance(params.get("bursty", False), bool):
                raise ValueError("PACKET_LOSS bursty must be a boolean.")
        elif self.fault_type == "LATENCY_SPIKE":
            added_ms = float(params.get("added_ms", 120.0))
            if not (10.0 <= added_ms <= 2000.0):
                raise ValueError("LATENCY_SPIKE added_ms must be between 10 and 2000.")
            added_jitter = float(params.get("added_jitter_ms", 20.0))
            if not (0.0 <= added_jitter <= 500.0):
                raise ValueError("LATENCY_SPIKE added_jitter_ms must be between 0 and 500.")
        elif self.fault_type == "LINK_CONGESTION":
            mult = float(params.get("traffic_load_multiplier", 1.45))
            if not (1.1 <= mult <= 3.0):
                raise ValueError("LINK_CONGESTION traffic_load_multiplier must be in [1.1, 3.0].")
            q_buf = float(params.get("queue_buffer_ms", 250.0))
            if not (50.0 <= q_buf <= 500.0):
                raise ValueError("LINK_CONGESTION queue_buffer_ms must be in [50, 500].")
        elif self.fault_type == "CONNECTION_FAILURE":
            if params.get("hard_down", True) is not True:
                raise ValueError("CONNECTION_FAILURE requires hard_down=True.")

        return self


# ---------------------------------------------------------------------------
# BLIND OBSERVABLE OUTPUT DTOs (ADR-012 / SIM-008)
# Strictly ZERO fault_id, fault_type, or hidden ground-truth fields!
# ---------------------------------------------------------------------------


class TickNodeMetric(BaseModel):
    """Observable per-node telemetry emitted for a single simulation tick."""

    model_config = ConfigDict(extra="forbid")

    node_key: str
    node_type: SimNodeType
    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    recorded_at: datetime
    operational_state: SimLinkState
    latency_avg_ms: float | None = Field(default=None, ge=0.0)
    latency_p95_ms: float | None = Field(default=None, ge=0.0)
    jitter_ms: float | None = Field(default=None, ge=0.0)
    packet_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    gateway_rtt_ms: float | None = Field(default=None, ge=0.0)
    gateway_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    dns_rtt_ms: float | None = Field(default=None, ge=0.0)
    dns_rcode: str | None = Field(default=None, max_length=16)
    dns_resolver: str | None = Field(default=None, max_length=64)
    internet_reachable: bool | None = None
    throughput_rx_kbps: float | None = Field(default=None, ge=0.0)
    throughput_tx_kbps: float | None = Field(default=None, ge=0.0)
    interface_errors: int = Field(default=0, ge=0)
    link_utilization_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    connection_failures: int = Field(default=0, ge=0)
    probe_details: dict[str, Any] = Field(default_factory=dict)


class TickLinkStatus(BaseModel):
    """Observable per-link health & queueing metrics emitted for a single tick."""

    model_config = ConfigDict(extra="forbid")

    link_key: str
    source_node_key: str
    target_node_key: str
    effective_state: SimLinkState
    bandwidth_mbps: float = Field(gt=0.0)
    active_load_mbps: float = Field(ge=0.0)
    utilization_pct: float = Field(ge=0.0, le=100.0)
    effective_latency_ms: float | None = Field(default=None, ge=0.0)
    effective_jitter_ms: float | None = Field(default=None, ge=0.0)
    effective_loss_pct: float = Field(ge=0.0, le=100.0)
    queue_delay_ms: float = Field(ge=0.0)


class TickTelemetryFrame(BaseModel):
    """Complete blind observable telemetry frame for one deterministic simulation tick."""

    model_config = ConfigDict(extra="forbid")

    source_type: Literal["SIMULATED_ENGINE"] = "SIMULATED_ENGINE"
    tick: int = Field(ge=1)
    recorded_at: datetime
    node_metrics: tuple[TickNodeMetric, ...]
    link_statuses: tuple[TickLinkStatus, ...]


class PresetDefinition(BaseModel):
    """Curated reproducible benchmark scenario preset (NP-ARCH-08 §5)."""

    model_config = ConfigDict(extra="forbid")

    preset_key: str
    name: str
    description: str
    default_seed: int
    topology: TopologyGraphDTO
    default_fault: FaultSpec | None = None
    expected_behavior_summary: str
