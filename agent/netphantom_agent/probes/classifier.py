"""Deterministic, evidence-based local connectivity classifier (Milestone 4.3).

Classifies local connectivity strictly from measured probe results. Never claims a
network component is faulty without direct probe evidence supporting that conclusion.
"""

from __future__ import annotations

from collections.abc import Sequence

from netphantom_agent.probes.models import (
    ConnectivityClassification,
    ConnectivityState,
    DnsProbeResult,
    GatewayProbeResult,
    LatencyProbeResult,
)


def classify_connectivity(
    *,
    active_local_interfaces: Sequence[str],
    gateway: GatewayProbeResult | None,
    dns_probes: Sequence[DnsProbeResult],
    latency_probes: Sequence[LatencyProbeResult],
) -> ConnectivityClassification:
    """Classify local network connectivity deterministically from real probe evidence."""
    evidence: list[str] = []

    if not active_local_interfaces:
        evidence.append("No active non-loopback local network interface detected (is_up=True).")
        return ConnectivityClassification(
            state=ConnectivityState.NO_LOCAL_INTERFACE,
            summary="No active local network interface is up on this host.",
            evidence=evidence,
        )

    evidence.append(f"Active local interfaces ({len(active_local_interfaces)}): up.")

    if gateway is None:
        evidence.append("Gateway probe was not executed.")
        return ConnectivityClassification(
            state=ConnectivityState.INSUFFICIENT_EVIDENCE,
            summary="Insufficient diagnostic evidence: gateway probe did not run.",
            evidence=evidence,
        )

    if gateway.status == "NO_GATEWAY" or gateway.gateway_ip is None:
        if gateway.status == "NO_GATEWAY":
            evidence.append("Host routing table reports no active default gateway.")
            return ConnectivityClassification(
                state=ConnectivityState.NO_DEFAULT_GATEWAY,
                summary="Local interface is up, but no default gateway is configured.",
                evidence=evidence,
            )
        evidence.append(f"Gateway discovery status={gateway.status} without conclusive route data.")
        return ConnectivityClassification(
            state=ConnectivityState.INSUFFICIENT_EVIDENCE,
            summary="Insufficient diagnostic evidence: default gateway could not be verified.",
            evidence=evidence,
        )

    if gateway.reachable is False:
        evidence.append(
            f"Default gateway {gateway.gateway_ip} did not respond "
            f"(status={gateway.status}, loss={gateway.packet_loss_pct}%)."
        )
        return ConnectivityClassification(
            state=ConnectivityState.GATEWAY_UNREACHABLE,
            summary="Default gateway is configured but unreachable from this host.",
            evidence=evidence,
        )

    if gateway.reachable is None:
        evidence.append(
            f"Default gateway {gateway.gateway_ip} reachability is inconclusive "
            f"(status={gateway.status})."
        )
        return ConnectivityClassification(
            state=ConnectivityState.INSUFFICIENT_EVIDENCE,
            summary="Insufficient diagnostic evidence: gateway reachability could not be measured.",
            evidence=evidence,
        )

    evidence.append(
        f"Default gateway {gateway.gateway_ip} reachable "
        f"(avg_rtt={gateway.rtt_avg_ms}ms, loss={gateway.packet_loss_pct}%)."
    )

    dns_total = len(dns_probes)
    dns_ok = sum(1 for item in dns_probes if item.status == "OK")
    dns_failed = sum(1 for item in dns_probes if item.status in {"TIMEOUT", "FAILED"})

    latency_total = len(latency_probes)
    latency_ok = sum(
        1 for item in latency_probes if item.status == "OK" and item.probes_received > 0
    )
    latency_unreachable = sum(
        1
        for item in latency_probes
        if item.status in {"TIMEOUT", "FAILED"} and item.probes_received == 0
    )
    latency_indeterminate = sum(
        1 for item in latency_probes if item.status in {"UNAVAILABLE", "BLOCKED"}
    )

    if dns_total > 0:
        evidence.append(f"DNS probes: {dns_ok}/{dns_total} succeeded.")
    if latency_total > 0:
        evidence.append(
            f"Destination latency probes: {latency_ok}/{latency_total} received replies."
        )

    # All configured DNS probes failed/timed out
    if dns_total > 0 and dns_ok == 0 and dns_failed == dns_total:
        return ConnectivityClassification(
            state=ConnectivityState.DNS_RESOLUTION_FAILURE,
            summary=(
                "Default gateway is reachable, but all configured DNS resolution probes failed."
            ),
            evidence=evidence,
        )

    # DNS succeeded, but all external destination probes received zero replies (not merely blocked)
    if (
        dns_ok > 0
        and latency_total > 0
        and latency_ok == 0
        and latency_unreachable > 0
        and latency_indeterminate == 0
    ):
        return ConnectivityClassification(
            state=ConnectivityState.DNS_OK_DESTINATION_UNREACHABLE,
            summary=(
                "Gateway and DNS resolution succeeded, but all probed destinations were "
                "unreachable."
            ),
            evidence=evidence,
        )

    # Sufficient positive evidence across gateway + configured DNS/destination probes
    if (
        (dns_total == 0 or dns_ok > 0)
        and (latency_total == 0 or latency_ok > 0)
        and (dns_ok > 0 or latency_ok > 0)
    ):
        return ConnectivityClassification(
            state=ConnectivityState.CONNECTIVITY_OK,
            summary="Local interface, default gateway, and configured network probes succeeded.",
            evidence=evidence,
        )

    return ConnectivityClassification(
        state=ConnectivityState.INSUFFICIENT_EVIDENCE,
        summary="Insufficient diagnostic evidence to confirm end-to-end connectivity.",
        evidence=evidence,
    )
