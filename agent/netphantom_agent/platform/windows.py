"""Windows 10/11 read-only platform compatibility adapter (Milestones 4.1 & 4.3, ADR-016, LM-014).

Operates cleanly under standard non-admin privileges without modifying OS settings.
Implements read-only default gateway discovery (Win32 GetBestRoute + ROUTE.EXE fallback),
system DNS resolver discovery (dnspython), and bounded ICMP probes via System32 ping.exe.
"""

from __future__ import annotations

import asyncio
import ctypes
import importlib.util
import ipaddress
import math
import os
import platform
import re
import shutil
import socket
import struct
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

from netphantom_agent.platform.base import (
    HostEnvironmentInfo,
    PacketCaptureCapability,
    PingProbeResult,
    PlatformNetworkAdapter,
)
from netphantom_agent.probes.validation import validate_probe_target

_PING_REPLY_RTT_RE = re.compile(r"(?:time|tiempo|temps|zeit)\s*([=<])\s*(\d+(?:\.\d+)?)\s*ms", re.I)
_PING_SENT_RECV_RE = re.compile(
    r"Sent\s*=\s*(\d+)\s*,\s*Received\s*=\s*(\d+)",
    re.IGNORECASE,
)
_PING_SUMMARY_RTT_RE = re.compile(
    r"Minimum\s*=\s*(\d+(?:\.\d+)?)ms\s*,\s*Maximum\s*=\s*(\d+(?:\.\d+)?)ms\s*,\s*"
    r"Average\s*=\s*(\d+(?:\.\d+)?)ms",
    re.IGNORECASE,
)
_ROUTE_DEFAULT_RE = re.compile(
    r"^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})\s+",
    re.MULTILINE,
)


class _MibIpForwardRow(ctypes.Structure):
    """Win32 MIB_IPFORWARDROW structure for read-only iphlpapi!GetBestRoute queries."""

    _fields_ = [
        ("dwForwardDest", ctypes.c_uint32),
        ("dwForwardMask", ctypes.c_uint32),
        ("dwForwardPolicy", ctypes.c_uint32),
        ("dwForwardNextHop", ctypes.c_uint32),
        ("dwForwardIfIndex", ctypes.c_uint32),
        ("dwForwardType", ctypes.c_uint32),
        ("dwForwardProto", ctypes.c_uint32),
        ("dwForwardAge", ctypes.c_uint32),
        ("dwForwardNextHopAS", ctypes.c_uint32),
        ("dwForwardMetric1", ctypes.c_uint32),
        ("dwForwardMetric2", ctypes.c_uint32),
        ("dwForwardMetric3", ctypes.c_uint32),
        ("dwForwardMetric4", ctypes.c_uint32),
        ("dwForwardMetric5", ctypes.c_uint32),
    ]


def _query_default_gateway_iphlpapi() -> str | None:
    """Query the active IPv4 default gateway via Win32 iphlpapi.dll!GetBestRoute."""
    if sys.platform != "win32":
        return None
    try:
        windll = getattr(ctypes, "windll", None)
        if windll is None:
            return None
        iphlpapi = windll.iphlpapi
        dest_addr = struct.unpack("<I", socket.inet_aton("1.1.1.1"))[0]
        row = _MibIpForwardRow()
        status = int(iphlpapi.GetBestRoute(ctypes.c_uint32(dest_addr), 0, ctypes.byref(row)))
        if status != 0 or row.dwForwardNextHop == 0:
            return None
        gw_ip = socket.inet_ntoa(struct.pack("<I", row.dwForwardNextHop))
        ip_obj = ipaddress.IPv4Address(gw_ip)
        if ip_obj.is_unspecified or ip_obj.is_loopback:
            return None
        return str(ip_obj)
    except (AttributeError, OSError, ValueError):
        return None


def parse_windows_route_output(stdout: str) -> str | None:
    """Extract the first valid IPv4 default gateway from Windows 'route print 0.0.0.0' output."""
    match = _ROUTE_DEFAULT_RE.search(stdout)
    if not match:
        return None
    candidate = match.group(1).strip()
    try:
        ip = ipaddress.IPv4Address(candidate)
    except ValueError:
        return None
    if ip.is_unspecified or ip.is_loopback:
        return None
    return str(ip)


def parse_windows_ping_output(
    target: str,
    stdout: str,
    requested_count: int,
    *,
    timed_out_process: bool = False,
) -> PingProbeResult:
    """Parse Windows System32 ping.exe stdout into an honest PingProbeResult.

    Strictly guarantees that when packets_received == 0, all RTT and jitter fields are None
    (never fabricated 0.0ms values).
    """
    rtts: list[float] = []
    for op, raw_val in _PING_REPLY_RTT_RE.findall(stdout):
        val = float(raw_val)
        if op == "<" and val <= 1.0:
            # Windows reports sub-millisecond replies as 'time<1ms'
            rtts.append(0.5)
        else:
            rtts.append(val)

    sent = requested_count
    received = len(rtts)

    stats_match = _PING_SENT_RECV_RE.search(stdout)
    if stats_match:
        sent = max(int(stats_match.group(1)), 0)
        received = max(int(stats_match.group(2)), 0)

    if sent <= 0:
        sent = requested_count
    received = min(received, sent)

    loss_pct = round(((sent - received) / sent) * 100.0, 2) if sent > 0 else 100.0

    if received == 0:
        err_msg: str | None = None
        if timed_out_process:
            err_msg = "ICMP probe timed out before receiving any reply."
        elif "could not find host" in stdout.lower():
            err_msg = f"Ping could not resolve target host '{target}'."
        elif "transmit failed" in stdout.lower() or "general failure" in stdout.lower():
            err_msg = "ICMP transmit failed (network unreachable or blocked)."
        elif (
            "request timed out" in stdout.lower()
            or "destination host unreachable" in stdout.lower()
        ):
            err_msg = "No ICMP echo replies received (request timed out or host unreachable)."
        return PingProbeResult(
            target=target,
            packets_sent=sent,
            packets_received=0,
            packet_loss_pct=loss_pct,
            latency_avg_ms=None,
            latency_p95_ms=None,
            jitter_ms=None,
            probe_method="windows_ping_exe",
            error=err_msg,
            latency_min_ms=None,
            latency_max_ms=None,
            timed_out=True,
        )

    if rtts:
        rtt_min = round(min(rtts), 2)
        rtt_max = round(max(rtts), 2)
        rtt_avg = round(sum(rtts) / len(rtts), 2)
        sorted_rtts = sorted(rtts)
        p95_idx = max(0, min(len(sorted_rtts) - 1, math.ceil(0.95 * len(sorted_rtts)) - 1))
        rtt_p95 = round(sorted_rtts[p95_idx], 2)
        if len(rtts) >= 2:
            diffs = [abs(rtts[i] - rtts[i - 1]) for i in range(1, len(rtts))]
            jitter = round(sum(diffs) / len(diffs), 2)
        else:
            jitter = 0.0
    else:
        summary_match = _PING_SUMMARY_RTT_RE.search(stdout)
        if summary_match:
            rtt_min = round(float(summary_match.group(1)), 2)
            rtt_max = round(float(summary_match.group(2)), 2)
            rtt_avg = round(float(summary_match.group(3)), 2)
            rtt_p95 = rtt_max
            jitter = None
        else:
            rtt_min = None
            rtt_max = None
            rtt_avg = None
            rtt_p95 = None
            jitter = None

    return PingProbeResult(
        target=target,
        packets_sent=sent,
        packets_received=received,
        packet_loss_pct=loss_pct,
        latency_avg_ms=rtt_avg,
        latency_p95_ms=rtt_p95,
        jitter_ms=jitter,
        probe_method="windows_ping_exe",
        error=None,
        latency_min_ms=rtt_min,
        latency_max_ms=rtt_max,
        timed_out=False,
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

    def locate_route_executable(self) -> str | None:
        """Locate the trusted Windows System32 ROUTE.EXE binary."""
        system_root = os.environ.get("SystemRoot", r"C:\Windows").strip() or r"C:\Windows"
        candidate = Path(system_root) / "System32" / "ROUTE.EXE"
        if candidate.is_file():
            return str(candidate)
        return None

    async def get_default_gateway(self) -> str | None:
        """Discover active IPv4 default gateway (read-only Win32 API + ROUTE fallback)."""
        gateway = await asyncio.to_thread(_query_default_gateway_iphlpapi)
        if gateway is not None:
            return gateway

        route_exe = self.locate_route_executable()
        if route_exe is None:
            return None

        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        proc = await asyncio.create_subprocess_exec(
            route_exe,
            "print",
            "0.0.0.0",  # noqa: S104 - default IPv4 route prefix filter, not a listening bind
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            creationflags=creationflags,
        )
        try:
            stdout_bytes, _stderr_bytes = await asyncio.wait_for(proc.communicate(), timeout=4.0)
        except TimeoutError:
            proc.kill()
            await proc.communicate()
            return None

        stdout_text = stdout_bytes.decode("utf-8", errors="replace")
        return parse_windows_route_output(stdout_text)

    async def get_system_dns_resolvers(self) -> list[str]:
        """Read configured OS DNS resolver IP addresses via dnspython (read-only)."""

        def _read_resolvers() -> list[str]:
            import dns.resolver

            resolver = dns.resolver.Resolver(configure=True)
            results: list[str] = []
            for ns in resolver.nameservers:
                if isinstance(ns, str):
                    try:
                        results.append(str(ipaddress.ip_address(ns.strip())))
                    except ValueError:
                        continue
            return results

        try:
            return await asyncio.to_thread(_read_resolvers)
        except Exception:
            return []

    async def ping_host(
        self, target: str, count: int = 4, timeout_ms: int = 1500
    ) -> PingProbeResult:
        """Execute a bounded read-only ICMP probe via System32 ping.exe (shell=False)."""
        validated_target = validate_probe_target(target)
        if not (1 <= count <= 10):
            raise ValueError("count must be between 1 and 10.")
        if not (250 <= timeout_ms <= 5000):
            raise ValueError("timeout_ms must be between 250 and 5000.")

        ping_exe = self.locate_ping_executable()
        if ping_exe is None:
            return PingProbeResult(
                target=validated_target,
                packets_sent=0,
                packets_received=0,
                packet_loss_pct=100.0,
                latency_avg_ms=None,
                latency_p95_ms=None,
                jitter_ms=None,
                probe_method="icmp_unavailable",
                error="Trusted Windows System32 ping.exe executable not found.",
                latency_min_ms=None,
                latency_max_ms=None,
                timed_out=False,
            )

        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        wall_timeout = ((timeout_ms / 1000.0) * count) + 3.0
        proc = await asyncio.create_subprocess_exec(
            ping_exe,
            "-n",
            str(count),
            "-w",
            str(timeout_ms),
            validated_target,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            creationflags=creationflags,
        )

        timed_out_proc = False
        try:
            stdout_bytes, _stderr_bytes = await asyncio.wait_for(
                proc.communicate(),
                timeout=wall_timeout,
            )
        except TimeoutError:
            timed_out_proc = True
            proc.kill()
            stdout_bytes, _stderr_bytes = await proc.communicate()

        stdout_text = stdout_bytes.decode("utf-8", errors="replace")
        return parse_windows_ping_output(
            validated_target,
            stdout_text,
            count,
            timed_out_process=timed_out_proc,
        )
