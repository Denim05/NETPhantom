"""Read-only network diagnostic probes package (Milestone 4.3)."""

from netphantom_agent.probes.classifier import classify_connectivity
from netphantom_agent.probes.collector import NetworkDiagnosticProbeCollector
from netphantom_agent.probes.dns_probe import DnsProbe
from netphantom_agent.probes.gateway_probe import GatewayProbe
from netphantom_agent.probes.latency_probe import LatencyProbe
from netphantom_agent.probes.models import (
    ConnectivityClassification,
    ConnectivityState,
    DnsProbeResult,
    DnsRecordType,
    GatewayProbeResult,
    LatencyProbeResult,
    NetworkDiagnosticSnapshot,
    ProbeStatus,
)
from netphantom_agent.probes.validation import (
    validate_hostname,
    validate_ip_address,
    validate_probe_target,
)

__all__ = [
    "ConnectivityClassification",
    "ConnectivityState",
    "DnsProbe",
    "DnsProbeResult",
    "DnsRecordType",
    "GatewayProbe",
    "GatewayProbeResult",
    "LatencyProbe",
    "LatencyProbeResult",
    "NetworkDiagnosticProbeCollector",
    "NetworkDiagnosticSnapshot",
    "ProbeStatus",
    "classify_connectivity",
    "validate_hostname",
    "validate_ip_address",
    "validate_probe_target",
]
