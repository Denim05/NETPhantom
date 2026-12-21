"""Read-only default gateway discovery and reachability probe (Milestone 4.3, LM-006)."""

from __future__ import annotations

import time
from datetime import UTC, datetime

from netphantom_agent.platform.base import PlatformNetworkAdapter
from netphantom_agent.probes.latency_probe import LatencyProbe
from netphantom_agent.probes.models import GatewayProbeResult


class GatewayProbe:
    """Discovers the active default gateway and performs a bounded reachability check."""

    def __init__(
        self,
        adapter: PlatformNetworkAdapter,
        *,
        latency_probe: LatencyProbe | None = None,
        count: int = 3,
        timeout_ms: int = 1000,
    ) -> None:
        self._adapter = adapter
        self._latency_probe = latency_probe or LatencyProbe(
            adapter,
            count=count,
            timeout_ms=timeout_ms,
        )
        self._count = count
        self._timeout_ms = timeout_ms

    async def probe(self) -> GatewayProbeResult:
        """Identify the default gateway and verify bounded ICMP reachability."""
        probed_at = datetime.now(UTC)
        start_mono = time.monotonic()

        try:
            gateway_ip = await self._adapter.get_default_gateway()
        except OSError as exc:
            duration_ms = round((time.monotonic() - start_mono) * 1000.0, 2)
            return GatewayProbeResult(
                gateway_ip=None,
                discovery_method=f"{self._adapter.platform_name}_route_table",
                reachable=None,
                status="FAILED",
                duration_ms=duration_ms,
                error=f"Default gateway discovery failed: {exc}",
                probed_at_utc=probed_at,
            )

        if not gateway_ip:
            duration_ms = round((time.monotonic() - start_mono) * 1000.0, 2)
            return GatewayProbeResult(
                gateway_ip=None,
                discovery_method=f"{self._adapter.platform_name}_route_table",
                reachable=None,
                status="NO_GATEWAY",
                duration_ms=duration_ms,
                error="No active default gateway found in host routing table.",
                probed_at_utc=probed_at,
            )

        ping_result = await self._latency_probe.probe(
            gateway_ip,
            count=self._count,
            timeout_ms=self._timeout_ms,
        )
        duration_ms = round((time.monotonic() - start_mono) * 1000.0, 2)

        reachable: bool | None
        if ping_result.status == "OK":
            reachable = True
        elif ping_result.status in {"TIMEOUT", "FAILED", "BLOCKED"}:
            reachable = False
        else:
            reachable = None

        return GatewayProbeResult(
            gateway_ip=gateway_ip,
            discovery_method=f"{self._adapter.platform_name}_route_table",
            reachable=reachable,
            status=ping_result.status,
            duration_ms=duration_ms,
            rtt_min_ms=ping_result.rtt_min_ms,
            rtt_avg_ms=ping_result.rtt_avg_ms,
            rtt_max_ms=ping_result.rtt_max_ms,
            packet_loss_pct=ping_result.packet_loss_pct,
            error=ping_result.error,
            probed_at_utc=probed_at,
        )
