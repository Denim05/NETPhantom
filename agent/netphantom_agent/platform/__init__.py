"""Platform adapter factory and abstract interfaces (Windows first; Linux/macOS extensible)."""

from __future__ import annotations

import sys

from netphantom_agent.errors import AgentEnvironmentError
from netphantom_agent.platform.base import (
    HostEnvironmentInfo,
    PacketCaptureCapability,
    PingProbeResult,
    PlatformNetworkAdapter,
)
from netphantom_agent.platform.windows import WindowsPlatformAdapter


def create_platform_adapter(platform_key: str | None = None) -> PlatformNetworkAdapter:
    """Instantiate the appropriate read-only platform adapter for the host OS."""
    target = (platform_key or sys.platform).lower()
    if target.startswith("win"):
        return WindowsPlatformAdapter()
    raise AgentEnvironmentError(
        f"Unsupported host platform '{target}' in Milestone 4.1. "
        "NetPhantom Local Agent targets Windows 10/11 first; Linux and macOS adapters are planned "
        "extensions implementing PlatformNetworkAdapter."
    )


__all__ = [
    "HostEnvironmentInfo",
    "PacketCaptureCapability",
    "PingProbeResult",
    "PlatformNetworkAdapter",
    "WindowsPlatformAdapter",
    "create_platform_adapter",
]
