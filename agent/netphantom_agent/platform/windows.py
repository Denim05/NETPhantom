"""Windows 10/11 read-only platform compatibility adapter (Milestone 4.1, ADR-016, LM-014).

Operates cleanly under standard non-admin privileges without modifying OS settings.
Diagnostic network probes (gateway, DNS, ping/TCP) are scheduled for Milestone 4.3.
"""

from __future__ import annotations

import ctypes
import importlib.util
import os
import platform
import shutil
import socket
import sys
from pathlib import Path
from uuid import uuid4

from netphantom_agent.platform.base import (
    HostEnvironmentInfo,
    PacketCaptureCapability,
    PingProbeResult,
    PlatformNetworkAdapter,
)


def is_windows_admin() -> bool:
    """Safely check Windows Administrator elevation via Shell32 (never raises on non-admin)."""
    if sys.platform != "win32":
        return False
    try:
        shell32 = getattr(ctypes, "windll", None)
        if shell32 is None:
            return False
        return bool(shell32.shell32.IsUserAnAdmin())
    except (AttributeError, OSError):
        return False


def _module_available(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


def _verify_directory_writable(directory: Path) -> tuple[bool, str | None]:
    """Ensure local agent data directory exists and supports safe read/write checks."""
    try:
        directory.mkdir(parents=True, exist_ok=True)
        probe_file = directory / f".np_write_probe_{uuid4().hex[:8]}"
        probe_file.write_text("ok", encoding="utf-8")
        probe_file.unlink(missing_ok=True)
        return True, None
    except OSError as exc:
        return False, f"Data directory '{directory}' is not writable: {exc}"


class WindowsPlatformAdapter(PlatformNetworkAdapter):
    """Windows-first read-only platform adapter supporting standard non-admin execution."""

    @property
    def platform_name(self) -> str:
        return "windows"

    def resolve_default_data_dir(self) -> Path:
        local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
        if local_app_data:
            return Path(local_app_data) / "NetPhantom" / "agent"
        return Path.home() / "AppData" / "Local" / "NetPhantom" / "agent"

    def locate_ping_executable(self) -> str | None:
        """Locate the trusted Windows System32 ping.exe binary (never arbitrary PATH shadowing)."""
        system_root = os.environ.get("SystemRoot", r"C:\Windows").strip() or r"C:\Windows"
        candidate = Path(system_root) / "System32" / "ping.exe"
        if candidate.is_file():
            return str(candidate)
        return None

    def detect_packet_capture_capability(self, opted_in: bool) -> PacketCaptureCapability:
        """Check P2 optional header-only metadata capture without opening sockets."""
        if not opted_in:
            return PacketCaptureCapability(
                available=False,
                opted_in=False,
                reason="Disabled by default (DEC-005). Local CLI consent flags required to opt in.",
            )

        system_root = os.environ.get("SystemRoot", r"C:\Windows").strip() or r"C:\Windows"
        npcap_dll = Path(system_root) / "System32" / "Npcap" / "wpcap.dll"
        tshark_bin = shutil.which("tshark")
        scapy_installed = _module_available("scapy")

        if not npcap_dll.is_file():
            return PacketCaptureCapability(
                available=False,
                opted_in=True,
                reason="Opted in locally, but Windows Npcap (Npcap\\wpcap.dll) is not installed.",
            )
        if not (tshark_bin or scapy_installed):
            return PacketCaptureCapability(
                available=False,
                opted_in=True,
                reason="Opted in locally, but neither tshark nor scapy is installed.",
            )
        return PacketCaptureCapability(
            available=True,
            opted_in=True,
            reason=(
                "Local opt-in active (header metadata counters only; zero payload capture). "
                f"npcap=present, tshark={'present' if tshark_bin else 'absent'}, "
                f"scapy={'present' if scapy_installed else 'absent'}."
            ),
        )

    def detect_environment(
        self,
        *,
        data_dir: Path | None = None,
        packet_opted_in: bool = False,
    ) -> HostEnvironmentInfo:
        resolved_dir = data_dir if data_dir is not None else self.resolve_default_data_dir()
        writable, write_err = _verify_directory_writable(resolved_dir)
        admin = is_windows_admin()
        psutil_ok = _module_available("psutil")
        dns_ok = _module_available("dns")
        ping_exe = self.locate_ping_executable()
        pkt_cap = self.detect_packet_capture_capability(opted_in=packet_opted_in)

        warnings: list[str] = []
        if not admin:
            warnings.append(
                "Running in standard non-admin mode (recommended per LM-014). "
                "Unprivileged System32 ping.exe and TCP 443 RTT fallback will be used."
            )
        if ping_exe is None:
            warnings.append(
                "Windows System32 ping.exe not found; TCP RTT fallback will be required."
            )
        if not psutil_ok:
            warnings.append("psutil not installed; Milestone 4.2 system metrics unavailable.")
        if not dns_ok:
            warnings.append("dnspython not installed; Milestone 4.3 DNS probes unavailable.")
        if write_err:
            warnings.append(write_err)
        if packet_opted_in and not pkt_cap.available:
            warnings.append(pkt_cap.reason)

        return HostEnvironmentInfo(
            os_name=platform.system() or "Windows",
            os_version=platform.version(),
            architecture=platform.machine(),
            python_version=platform.python_version(),
            hostname=socket.gethostname(),
            is_admin=admin,
            data_dir=str(resolved_dir),
            data_dir_writable=writable,
            psutil_available=psutil_ok,
            dnspython_available=dns_ok,
            ping_executable=ping_exe,
            packet_capture=pkt_cap,
            warnings=tuple(warnings),
        )

    async def get_default_gateway(self) -> str | None:
        raise NotImplementedError("Default gateway discovery is scheduled for Milestone 4.3.")

    async def get_system_dns_resolvers(self) -> list[str]:
        raise NotImplementedError("System DNS resolver discovery is scheduled for Milestone 4.3.")

    async def ping_host(
        self, target: str, count: int = 5, timeout_ms: int = 1500
    ) -> PingProbeResult:
        raise NotImplementedError("Network diagnostic probes are scheduled for Milestone 4.3.")
