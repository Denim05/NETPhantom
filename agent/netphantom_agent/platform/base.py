"""Abstract platform network adapter isolating OS-specific read-only probes (NFR-019, ADR-006)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True)
class PingProbeResult:
    """Authentic measured probe results — None indicates unmeasured/unavailable, never fake 0."""

    target: str
    packets_sent: int
    packets_received: int
    packet_loss_pct: float
    latency_avg_ms: float | None
    latency_p95_ms: float | None
    jitter_ms: float | None
    probe_method: str
    error: str | None = None


@dataclass(frozen=True)
class PacketCaptureCapability:
    """Read-only probe indicating whether optional local packet metadata capture is possible."""

    available: bool
    opted_in: bool
    reason: str


class PlatformNetworkAdapter(ABC):
    """Read-only OS network interface implemented per host OS (Windows first, Linux/macOS later)."""

    @abstractmethod
    async def get_default_gateway(self) -> str | None:
        """Discover the host's active default gateway IP without modifying OS configuration."""

    @abstractmethod
    async def get_system_dns_resolvers(self) -> list[str]:
        """Read configured OS DNS resolver IP addresses."""

    @abstractmethod
    async def ping_host(
        self, target: str, count: int = 5, timeout_ms: int = 1500
    ) -> PingProbeResult:
        """Execute a safe read-only latency/loss probe via argument array (no OS shell)."""

    @abstractmethod
    def detect_packet_capture_capability(self, opted_in: bool) -> PacketCaptureCapability:
        """Check whether optional header-only metadata capture is consented and available."""
