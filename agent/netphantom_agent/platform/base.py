"""Abstract platform network adapter isolating OS-specific read-only probes (NFR-019, ADR-006)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any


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
    latency_min_ms: float | None = None
    latency_max_ms: float | None = None
    timed_out: bool = False


@dataclass(frozen=True)
class PacketCaptureCapability:
    """Read-only probe indicating whether optional local packet metadata capture is possible."""

    available: bool
    opted_in: bool
    reason: str


@dataclass(frozen=True)
class HostEnvironmentInfo:
    """Read-only host compatibility & capability snapshot gathered during Milestone 4.1 startup."""

    os_name: str
    os_version: str
    architecture: str
    python_version: str
    hostname: str
    is_admin: bool
    data_dir: str
    data_dir_writable: bool
    psutil_available: bool
    dnspython_available: bool
    ping_executable: str | None
    packet_capture: PacketCaptureCapability
    warnings: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        """Serialize environment snapshot into JSON-safe dictionary (contains zero secrets)."""
        data = asdict(self)
        data["warnings"] = list(self.warnings)
        return data


class PlatformNetworkAdapter(ABC):
    """Read-only OS network interface implemented per host OS (Windows first, Linux/macOS later)."""

    @property
    @abstractmethod
    def platform_name(self) -> str:
        """Canonical OS family identifier (e.g. 'windows')."""

    @abstractmethod
    def resolve_default_data_dir(self) -> Path:
        """Return default local user-writable directory for offline ring buffer & state."""

    @abstractmethod
    def detect_environment(
        self,
        *,
        data_dir: Path | None = None,
        packet_opted_in: bool = False,
    ) -> HostEnvironmentInfo:
        """Inspect host OS, runtime privileges, tooling availability, and data directory health."""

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
