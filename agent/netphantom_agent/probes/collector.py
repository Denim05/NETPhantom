"""Orchestrator for bounded, non-blocking local network diagnostic probes (Milestone 4.3).

Strictly separated from SystemMetricsCollector (Milestone 4.2) and from backend HTTPS
transport (Milestone 4.4). All measurements are genuine and carry REAL_AGENT provenance.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Sequence
from datetime import UTC, datetime

import psutil

from netphantom_agent.platform.base import PlatformNetworkAdapter
from netphantom_agent.probes.classifier import classify_connectivity
from netphantom_agent.probes.dns_probe import DnsProbe
from netphantom_agent.probes.gateway_probe import GatewayProbe
from netphantom_agent.probes.latency_probe import LatencyProbe
from netphantom_agent.probes.models import (
    DnsProbeResult,
    LatencyProbeResult,
    NetworkDiagnosticSnapshot,
)
from netphantom_agent.probes.validation import validate_hostname, validate_probe_target

_LOOPBACK_MARKERS = ("loopback", "lo", "lo0")


def _detect_active_local_interfaces_sync() -> list[str]:
    """Return names of active (is_up=True) non-loopback network interfaces via psutil."""
    stats = psutil.net_if_stats()
    active: list[str] = []
    for name in sorted(stats.keys()):
        st = stats[name]
        if not st.isup:
            continue
        lower = name.strip().lower()
        if lower in _LOOPBACK_MARKERS or "loopback" in lower:
            continue
        active.append(name)
    return active


class NetworkDiagnosticProbeCollector:
    """Runs bounded read-only DNS, default-gateway, and ICMP latency/loss probes."""

    def __init__(
        self,
        *,
        agent_id: str,
        adapter: PlatformNetworkAdapter,
        dns_targets: Sequence[str] = ("example.com", "cloudflare.com"),
        latency_targets: Sequence[str] = ("1.1.1.1", "8.8.8.8"),
        dns_timeout_seconds: float = 3.0,
        dns_max_retries: int = 1,
        ping_count: int = 4,
        ping_timeout_ms: int = 1500,
        max_concurrency: int = 4,
        dns_probe: DnsProbe | None = None,
        latency_probe: LatencyProbe | None = None,
        gateway_probe: GatewayProbe | None = None,
        logger: logging.Logger | None = None,
    ) -> None:
        if len(dns_targets) > 10:
            raise ValueError("At most 10 DNS targets may be configured.")
        if len(latency_targets) > 10:
            raise ValueError("At most 10 latency targets may be configured.")
        if not (1 <= max_concurrency <= 8):
            raise ValueError("max_concurrency must be between 1 and 8.")

        self._agent_id = agent_id
        self._adapter = adapter
        self._dns_targets = tuple(validate_hostname(t) for t in dns_targets)
        self._latency_targets = tuple(validate_probe_target(t) for t in latency_targets)
        self._max_concurrency = max_concurrency
        self._dns_probe = dns_probe or DnsProbe(
            timeout_seconds=dns_timeout_seconds,
            max_retries=dns_max_retries,
        )
        self._latency_probe = latency_probe or LatencyProbe(
            adapter,
            count=ping_count,
            timeout_ms=ping_timeout_ms,
        )
        self._gateway_probe = gateway_probe or GatewayProbe(
            adapter,
            latency_probe=self._latency_probe,
            count=min(ping_count, 3),
            timeout_ms=min(ping_timeout_ms, 1000),
        )
        self._logger = logger or logging.getLogger("netphantom_agent.probes")

    async def collect_async(self) -> NetworkDiagnosticSnapshot:
        """Execute a complete bounded diagnostic cycle without blocking the event loop."""
        collected_at = datetime.now(UTC)
        warnings: list[str] = []

        try:
            active_interfaces = await asyncio.to_thread(_detect_active_local_interfaces_sync)
        except OSError as exc:
            active_interfaces = []
            warnings.append(f"Failed to enumerate local interfaces: {exc}")

        try:
            system_resolvers = await self._adapter.get_system_dns_resolvers()
        except Exception as exc:
            system_resolvers = []
            warnings.append(f"Failed to read system DNS resolvers: {exc}")

        gateway_result = await self._gateway_probe.probe()

        semaphore = asyncio.Semaphore(self._max_concurrency)

        async def _bounded_dns(host: str) -> DnsProbeResult:
            async with semaphore:
                return await self._dns_probe.resolve(host)

        async def _bounded_latency(target: str) -> LatencyProbeResult:
            async with semaphore:
                return await self._latency_probe.probe(target)

        dns_results: list[DnsProbeResult] = []
        if self._dns_targets:
            dns_results = list(
                await asyncio.gather(*(_bounded_dns(host) for host in self._dns_targets))
            )

        latency_results: list[LatencyProbeResult] = []
        if self._latency_targets:
            latency_results = list(
                await asyncio.gather(*(_bounded_latency(t) for t in self._latency_targets))
            )

        classification = classify_connectivity(
            active_local_interfaces=active_interfaces,
            gateway=gateway_result,
            dns_probes=dns_results,
            latency_probes=latency_results,
        )

        return NetworkDiagnosticSnapshot(
            source_type="REAL_AGENT",
            agent_id=self._agent_id,
            collected_at_utc=collected_at,
            active_local_interfaces=active_interfaces,
            system_dns_resolvers=system_resolvers,
            gateway=gateway_result,
            dns_probes=dns_results,
            latency_probes=latency_results,
            classification=classification,
            warnings=warnings,
        )
