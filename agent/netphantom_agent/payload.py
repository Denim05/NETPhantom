"""Deterministic payload mappers from local agent snapshots to backend API contracts.

Maps genuine SystemMetricsSnapshot (Milestone 4.2) and NetworkDiagnosticSnapshot
(Milestone 4.3) into the approved NP-ARCH-05 /api/v1/agents/{agent_id}/* JSON schemas.
Preserves REAL_AGENT provenance, UTC timestamps, consistent units, and None for unmeasured
values — never fabricates telemetry.
"""

from __future__ import annotations

import math
from typing import Any

from netphantom_agent import __version__
from netphantom_agent.metrics.models import SystemMetricsSnapshot
from netphantom_agent.platform.base import HostEnvironmentInfo
from netphantom_agent.probes.models import ConnectivityState, NetworkDiagnosticSnapshot


def build_heartbeat_payload(
    *,
    env_info: HostEnvironmentInfo | None,
    packet_inspection_opted_in: bool,
    uptime_seconds: float | None = None,
    buffer_pending_count: int = 0,
    dropped_buffer_count: int = 0,
) -> dict[str, Any]:
    """Build a non-secret heartbeat payload matching AgentHeartbeatRequest."""
    capabilities: dict[str, Any] = {}
    if env_info is not None:
        capabilities = {
            "psutil_available": env_info.psutil_available,
            "dnspython_available": env_info.dnspython_available,
            "ping_available": env_info.ping_executable is not None,
            "is_admin": env_info.is_admin,
            "architecture": env_info.architecture,
            "python_version": env_info.python_version,
        }

    return {
        "agent_version": __version__,
        "os_name": env_info.os_name if env_info is not None else None,
        "os_version": env_info.os_version if env_info is not None else None,
        "capabilities": capabilities,
        "packet_inspection_opted_in": packet_inspection_opted_in,
        "uptime_seconds": uptime_seconds,
        "buffer_pending_count": max(buffer_pending_count, 0),
        "dropped_buffer_count": max(dropped_buffer_count, 0),
    }


_LOOPBACK_MARKERS = ("loopback", "lo", "lo0")
_VIRTUAL_MARKERS = ("vmware", "vmnet", "vethernet", "wsl", "virtualbox", "hyper-v", "docker")


def _is_loopback_name(name: str) -> bool:
    lower = name.strip().lower()
    return lower in _LOOPBACK_MARKERS or "loopback" in lower


def _is_virtual_name(name: str) -> bool:
    lower = name.strip().lower()
    return any(marker in lower for marker in _VIRTUAL_MARKERS)


def _select_primary_interface(snapshot: SystemMetricsSnapshot) -> Any:
    """Select the primary non-loopback active uplink interface (never Loopback Pseudo-Interface)."""
    up_non_loopback = [
        nic for nic in snapshot.interfaces if nic.is_up is True and not _is_loopback_name(nic.name)
    ]
    if not up_non_loopback:
        return None
    physical = [nic for nic in up_non_loopback if not _is_virtual_name(nic.name)]
    candidates = physical or up_non_loopback
    return max(
        candidates,
        key=lambda n: ((n.rx_kbps or 0.0) + (n.tx_kbps or 0.0), n.speed_mbps or 0),
    )


def map_system_snapshot_to_record(snapshot: SystemMetricsSnapshot) -> dict[str, Any]:
    """Map a real OS SystemMetricsSnapshot into a TelemetryRecordIn dict (without fake RTTs)."""
    non_loopback = [nic for nic in snapshot.interfaces if not _is_loopback_name(nic.name)]
    rx_values = [nic.rx_kbps for nic in non_loopback if nic.rx_kbps is not None]
    tx_values = [nic.tx_kbps for nic in non_loopback if nic.tx_kbps is not None]
    err_values = [
        (nic.errin or 0) + (nic.errout or 0) + (nic.dropin or 0) + (nic.dropout or 0)
        for nic in non_loopback
        if any(v is not None for v in (nic.errin, nic.errout, nic.dropin, nic.dropout))
    ]

    throughput_rx = round(sum(rx_values), 3) if rx_values else None
    throughput_tx = round(sum(tx_values), 3) if tx_values else None
    interface_errors = sum(err_values) if err_values else None

    primary_nic = _select_primary_interface(snapshot)

    probe_details: dict[str, Any] = {
        "collector": "system_metrics",
        "source_type": snapshot.source_type,
        "cpu_overall_percent": snapshot.cpu.overall_percent,
        "cpu_logical_cores": snapshot.cpu.logical_cores,
        "cpu_physical_cores": snapshot.cpu.physical_cores,
        "memory_utilization_pct": snapshot.memory.utilization_pct,
        "memory_total_bytes": snapshot.memory.total_bytes,
        "memory_available_bytes": snapshot.memory.available_bytes,
        "disk_count": len(snapshot.disks),
        "interface_count": len(snapshot.interfaces),
        "active_interface": primary_nic.name if primary_nic is not None else None,
        "link_speed_mbps": primary_nic.speed_mbps if primary_nic is not None else None,
    }

    return {
        "recorded_at": snapshot.collected_at_utc.isoformat(),
        "latency_avg_ms": None,
        "latency_p95_ms": None,
        "jitter_ms": None,
        "packet_loss_pct": None,
        "gateway_rtt_ms": None,
        "gateway_loss_pct": None,
        "dns_rtt_ms": None,
        "dns_rcode": None,
        "dns_resolver": None,
        "internet_reachable": None,
        "throughput_rx_kbps": throughput_rx,
        "throughput_tx_kbps": throughput_tx,
        "interface_errors": interface_errors,
        "link_utilization_pct": None,
        "connection_failures": 0,
        "probe_details": probe_details,
    }


def map_diagnostic_snapshot_to_record(snapshot: NetworkDiagnosticSnapshot) -> dict[str, Any]:
    """Map a real NetworkDiagnosticSnapshot into a TelemetryRecordIn dict."""
    lat_avgs = [p.rtt_avg_ms for p in snapshot.latency_probes if p.rtt_avg_ms is not None]
    lat_maxs = [p.rtt_max_ms for p in snapshot.latency_probes if p.rtt_max_ms is not None]
    jitters = [p.jitter_ms for p in snapshot.latency_probes if p.jitter_ms is not None]
    losses = [p.packet_loss_pct for p in snapshot.latency_probes if p.packet_loss_pct is not None]

    latency_avg = round(sum(lat_avgs) / len(lat_avgs), 2) if lat_avgs else None
    if lat_maxs:
        sorted_max = sorted(lat_maxs)
        idx = max(0, min(len(sorted_max) - 1, math.ceil(0.95 * len(sorted_max)) - 1))
        latency_p95: float | None = round(sorted_max[idx], 2)
    else:
        latency_p95 = None
    jitter_avg = round(sum(jitters) / len(jitters), 2) if jitters else None
    loss_avg = round(sum(losses) / len(losses), 2) if losses else None

    dns_durs = [d.duration_ms for d in snapshot.dns_probes if d.duration_ms is not None]
    dns_rtt = round(sum(dns_durs) / len(dns_durs), 2) if dns_durs else None
    first_dns = snapshot.dns_probes[0] if snapshot.dns_probes else None
    dns_rcode = first_dns.rcode if first_dns is not None else None
    dns_resolver = (
        first_dns.resolver_ip
        if (first_dns is not None and first_dns.resolver_ip)
        else (snapshot.system_dns_resolvers[0] if snapshot.system_dns_resolvers else None)
    )

    state = snapshot.classification.state
    internet_reachable: bool | None
    if state == ConnectivityState.CONNECTIVITY_OK:
        internet_reachable = True
    elif state in {
        ConnectivityState.NO_LOCAL_INTERFACE,
        ConnectivityState.NO_DEFAULT_GATEWAY,
        ConnectivityState.GATEWAY_UNREACHABLE,
        ConnectivityState.DNS_RESOLUTION_FAILURE,
        ConnectivityState.DNS_OK_DESTINATION_UNREACHABLE,
    }:
        internet_reachable = False
    else:
        internet_reachable = None

    connection_failures = sum(
        1 for p in snapshot.latency_probes if p.status in {"TIMEOUT", "FAILED"}
    ) + sum(1 for d in snapshot.dns_probes if d.status in {"TIMEOUT", "FAILED"})

    probe_details: dict[str, Any] = {
        "collector": "network_probes",
        "source_type": snapshot.source_type,
        "connectivity_state": state.value,
        "classification_summary": snapshot.classification.summary,
        "classification_evidence": list(snapshot.classification.evidence),
        "gateway_status": snapshot.gateway.status,
        "dns_probe_count": len(snapshot.dns_probes),
        "latency_probe_count": len(snapshot.latency_probes),
    }

    return {
        "recorded_at": snapshot.collected_at_utc.isoformat(),
        "latency_avg_ms": latency_avg,
        "latency_p95_ms": latency_p95,
        "jitter_ms": jitter_avg,
        "packet_loss_pct": loss_avg,
        "gateway_rtt_ms": snapshot.gateway.rtt_avg_ms,
        "gateway_loss_pct": snapshot.gateway.packet_loss_pct,
        "dns_rtt_ms": dns_rtt,
        "dns_rcode": dns_rcode,
        "dns_resolver": dns_resolver,
        "internet_reachable": internet_reachable,
        "throughput_rx_kbps": None,
        "throughput_tx_kbps": None,
        "interface_errors": None,
        "link_utilization_pct": None,
        "connection_failures": connection_failures,
        "probe_details": probe_details,
    }
