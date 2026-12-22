"""Pure-Python deterministic PhantomSim virtual network simulation core (Milestone 5.1)."""

from app.simulation.engine import SimulationValidationError, SimulationWorld
from app.simulation.models import (
    DEFAULT_HARDWARE_PROFILE_BY_NODE_TYPE,
    MAX_TOPOLOGY_LINKS,
    MAX_TOPOLOGY_NODES,
    FaultSpec,
    HardwareProfileId,
    PresetDefinition,
    SimFaultType,
    SimLinkState,
    SimNodeType,
    SimWorldStatus,
    TickLinkStatus,
    TickNodeMetric,
    TickTelemetryFrame,
    TopologyGraphDTO,
    TopologyLinkDTO,
    TopologyNodeDTO,
    TopologyValidationIssue,
    TopologyValidationResult,
    resolve_hardware_profile,
)
from app.simulation.presets import get_curated_preset, list_curated_presets
from app.simulation.validator import validate_topology

__all__ = [
    "DEFAULT_HARDWARE_PROFILE_BY_NODE_TYPE",
    "FaultSpec",
    "HardwareProfileId",
    "MAX_TOPOLOGY_LINKS",
    "MAX_TOPOLOGY_NODES",
    "PresetDefinition",
    "SimFaultType",
    "SimLinkState",
    "SimNodeType",
    "SimWorldStatus",
    "SimulationValidationError",
    "SimulationWorld",
    "TickLinkStatus",
    "TickNodeMetric",
    "TickTelemetryFrame",
    "TopologyGraphDTO",
    "TopologyLinkDTO",
    "TopologyNodeDTO",
    "TopologyValidationIssue",
    "TopologyValidationResult",
    "get_curated_preset",
    "list_curated_presets",
    "resolve_hardware_profile",
    "validate_topology",
]
