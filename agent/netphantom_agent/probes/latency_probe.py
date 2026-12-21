"""Read-only bounded ICMP latency and packet-loss probe (Milestone 4.3, LM-003, LM-004).

Delegates OS execution to PlatformNetworkAdapter.ping_host() (e.g., trusted Windows
System32 ping.exe with shell=False). Never fabricates 0.0ms latency when no replies arrive.
"""

from __future__ import annotations

from datetime import UTC, datetime

from netphantom_agent.platform.base import PingProbeResult, PlatformNetworkAdapter
from netphantom_agent.probes.models import LatencyProbeResult, ProbeStatus
from netphantom_agent.probes.validation import validate_probe_target


class LatencyProbe:
    """Bounded ICMP latency and packet-loss probe backed by PlatformNetworkAdapter."""

    def __init__(
        self,
        adapter: PlatformNetworkAdapter,
        *,
        count: int = 4,
        timeout_ms: int = 1500,
    ) -> None:
        if not (1 <= count <= 10):
            raise ValueError("count must be between 1 and 10.")
        if not (250 <= timeout_ms <= 5000):
            raise ValueError("timeout_ms must be between 250 and 5000.")
        self._adapter = adapter
        self._count = count
        self._timeout_ms = timeout_ms

    async def probe(
        self,
        target: str,
        *,
        count: int | None = None,
        timeout_ms: int | None = None,
    ) -> LatencyProbeResult:
        """Execute a bounded ICMP echo probe against a validated IP or hostname."""
        validated_target = validate_probe_target(target)
        effective_count = self._count if count is None else count
        effective_timeout = self._timeout_ms if timeout_ms is None else timeout_ms
        if not (1 <= effective_count <= 10):
            raise ValueError("count must be between 1 and 10.")
        if not (250 <= effective_timeout <= 5000):
            raise ValueError("timeout_ms must be between 250 and 5000.")

        probed_at = datetime.now(UTC)

        try:
            raw: PingProbeResult = await self._adapter.ping_host(
                validated_target,
                count=effective_count,
                timeout_ms=effective_timeout,
            )
        except PermissionError as exc:
            return LatencyProbeResult(
                target=validated_target,
                probes_sent=0,
                probes_received=0,
                packet_loss_pct=None,
                rtt_min_ms=None,
                rtt_max_ms=None,
                rtt_avg_ms=None,
                jitter_ms=None,
                timed_out=False,
                status="BLOCKED",
                probe_method="icmp_blocked",
                error=f"ICMP probe blocked by host permissions: {exc}",
                probed_at_utc=probed_at,
            )
        except FileNotFoundError as exc:
            return LatencyProbeResult(
                target=validated_target,
                probes_sent=0,
                probes_received=0,
                packet_loss_pct=None,
                rtt_min_ms=None,
                rtt_max_ms=None,
                rtt_avg_ms=None,
                jitter_ms=None,
                timed_out=False,
                status="UNAVAILABLE",
                probe_method="icmp_unavailable",
                error=f"System ping executable unavailable: {exc}",
                probed_at_utc=probed_at,
            )
        except OSError as exc:
            return LatencyProbeResult(
                target=validated_target,
                probes_sent=0,
                probes_received=0,
                packet_loss_pct=None,
                rtt_min_ms=None,
                rtt_max_ms=None,
                rtt_avg_ms=None,
                jitter_ms=None,
                timed_out=False,
                status="FAILED",
                probe_method="icmp_error",
                error=f"OS error during ICMP probe: {exc}",
                probed_at_utc=probed_at,
            )

        # Enforce strict data integrity: zero replies => never report fabricated 0.0ms RTT
        if raw.packets_received <= 0:
            status: ProbeStatus
            if raw.probe_method == "icmp_unavailable":
                status = "UNAVAILABLE"
            elif raw.probe_method == "icmp_blocked":
                status = "BLOCKED"
            elif raw.timed_out or raw.packets_sent > 0:
                status = "TIMEOUT"
            else:
                status = "FAILED"

            loss_pct = (
                round(raw.packet_loss_pct, 2)
                if raw.packets_sent > 0
                else None
            )
            return LatencyProbeResult(
                target=validated_target,
                probes_sent=raw.packets_sent,
                probes_received=0,
                packet_loss_pct=loss_pct,
                rtt_min_ms=None,
                rtt_max_ms=None,
                rtt_avg_ms=None,
                jitter_ms=None,
                timed_out=raw.timed_out or (status == "TIMEOUT"),
                status=status,
                probe_method=raw.probe_method,
                error=raw.error,
                probed_at_utc=probed_at,
            )

        return LatencyProbeResult(
            target=validated_target,
            probes_sent=raw.packets_sent,
            probes_received=raw.packets_received,
            packet_loss_pct=round(raw.packet_loss_pct, 2),
            rtt_min_ms=raw.latency_min_ms,
            rtt_max_ms=raw.latency_max_ms,
            rtt_avg_ms=raw.latency_avg_ms,
            jitter_ms=raw.jitter_ms,
            timed_out=False,
            status="OK",
            probe_method=raw.probe_method,
            error=raw.error,
            probed_at_utc=probed_at,
        )
