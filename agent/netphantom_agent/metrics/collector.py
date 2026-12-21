"""Real local OS system metrics collector backed by psutil (Milestone 4.2).

Design invariants:
- Never fabricates CPU, memory, disk, or network values.
- Uses `time.monotonic()` strictly for rate deltas (immune to wall-clock NTP jumps).
- Distinguishes unprimed first samples (`None`) from real zero utilization (`0.0`).
- Skips network shares, optical drives, and removable media by default.
- Runs safely off the asyncio event loop via `asyncio.to_thread`.
- Keeps memory strictly bounded (retains only the previous per-interface counter snapshot).
"""

from __future__ import annotations

import asyncio
import logging
import platform
import socket
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import psutil

from netphantom_agent import __version__
from netphantom_agent.metrics.models import (
    CpuMetrics,
    DiskPartitionMetrics,
    HostInfoMetrics,
    MemoryMetrics,
    NetworkInterfaceMetrics,
    SystemMetricsSnapshot,
)

_NETWORK_FSTYPES = frozenset(
    {"cifs", "smb", "smb2", "smb3", "nfs", "nfs4", "afp", "webdav", "fuse.sshfs"}
)
_OPTICAL_FSTYPES = frozenset({"cd9660", "cdfs", "iso9660", "udf"})
_MAX_TRACKED_INTERFACES = 128


@dataclass(frozen=True)
class _PrevInterfaceCounters:
    bytes_sent: int
    bytes_recv: int
    monotonic_ts: float


def _is_skipped_partition(
    part: Any,
    *,
    include_removable: bool,
    include_network_shares: bool,
) -> bool:
    """Filter out optical, network-share, and removable drives unless explicitly opted in."""
    opts = {opt.strip().lower() for opt in str(getattr(part, "opts", "")).split(",") if opt.strip()}
    fstype = str(getattr(part, "fstype", "") or "").strip().lower()
    device = str(getattr(part, "device", "") or "").strip()
    mountpoint = str(getattr(part, "mountpoint", "") or "").strip()

    if not mountpoint:
        return True
    if "cdrom" in opts or fstype in _OPTICAL_FSTYPES:
        return True
    if not include_network_shares and (
        "remote" in opts
        or fstype in _NETWORK_FSTYPES
        or device.startswith("\\\\")
        or mountpoint.startswith("\\\\")
    ):
        return True
    if not include_removable and "removable" in opts:
        return True
    return False


class SystemMetricsCollector:
    """Stateful read-only collector for authentic CPU, memory, disk, NIC, and host metrics."""

    def __init__(
        self,
        *,
        agent_id: str,
        include_removable_disks: bool = False,
        include_network_shares: bool = False,
        monotonic_clock: Callable[[], float] = time.monotonic,
        wall_clock: Callable[[], datetime] = lambda: datetime.now(tz=UTC),
        logger: logging.Logger | None = None,
    ) -> None:
        self._agent_id = agent_id
        self._include_removable_disks = include_removable_disks
        self._include_network_shares = include_network_shares
        self._monotonic = monotonic_clock
        self._wall_clock = wall_clock
        self._logger = logger or logging.getLogger("netphantom_agent.metrics")

        self._cpu_primed = False
        self._prev_collect_mono: float | None = None
        self._prev_net_counters: dict[str, _PrevInterfaceCounters] = {}
        self._latest_snapshot: SystemMetricsSnapshot | None = None

    @property
    def latest_snapshot(self) -> SystemMetricsSnapshot | None:
        return self._latest_snapshot

    @property
    def tracked_interface_count(self) -> int:
        return len(self._prev_net_counters)

    def prime(self) -> None:
        """Prime psutil CPU delta baseline and initial NIC counters without emitting fake values."""
        now_mono = self._monotonic()
        try:
            psutil.cpu_percent(interval=None)
            psutil.cpu_percent(interval=None, percpu=True)
            self._cpu_primed = True
        except Exception as exc:
            self._logger.warning("CPU prime call failed", extra={"error": str(exc)})
            self._cpu_primed = False

        try:
            raw_io = psutil.net_io_counters(pernic=True) or {}
            self._prev_net_counters = {
                name: _PrevInterfaceCounters(
                    bytes_sent=int(io.bytes_sent),
                    bytes_recv=int(io.bytes_recv),
                    monotonic_ts=now_mono,
                )
                for name, io in list(raw_io.items())[:_MAX_TRACKED_INTERFACES]
            }
            self._prev_collect_mono = now_mono
        except Exception as exc:
            self._logger.warning("Network counter prime call failed", extra={"error": str(exc)})

    def _collect_host_info(self, now_utc: datetime, warnings: list[str]) -> HostInfoMetrics:
        boot_utc: datetime | None = None
        uptime_sec: float | None = None
        try:
            boot_ts = psutil.boot_time()
            boot_utc = datetime.fromtimestamp(boot_ts, tz=UTC)
            uptime_sec = max(0.0, round(now_utc.timestamp() - boot_ts, 2))
        except Exception as exc:
            warnings.append(f"Host boot time unavailable: {exc}")

        return HostInfoMetrics(
            hostname=socket.gethostname() or None,
            os_name=platform.system() or None,
            os_version=platform.version() or None,
            boot_time_utc=boot_utc,
            uptime_seconds=uptime_sec,
            agent_version=__version__,
        )

    def _collect_cpu(self, warnings: list[str]) -> CpuMetrics:
        logical: int | None = None
        physical: int | None = None
        try:
            logical = psutil.cpu_count(logical=True)
            physical = psutil.cpu_count(logical=False)
        except Exception as exc:
            warnings.append(f"CPU core count unavailable: {exc}")

        if not self._cpu_primed:
            # First unprimed call: establish psutil baseline and return None rather than dummy 0.0%
            try:
                psutil.cpu_percent(interval=None)
                psutil.cpu_percent(interval=None, percpu=True)
                self._cpu_primed = True
                return CpuMetrics(
                    overall_percent=None,
                    per_core_percent=None,
                    logical_cores=logical,
                    physical_cores=physical,
                    is_first_sample=True,
                )
            except Exception as exc:
                warnings.append(f"CPU utilization unavailable: {exc}")
                return CpuMetrics(
                    logical_cores=logical,
                    physical_cores=physical,
                    is_first_sample=True,
                    error=str(exc),
                )

        overall: float | None = None
        per_core: list[float] | None = None
        error_msg: str | None = None
        try:
            overall = round(float(psutil.cpu_percent(interval=None)), 2)
        except Exception as exc:
            error_msg = str(exc)
            warnings.append(f"Overall CPU utilization unavailable: {exc}")

        try:
            raw_cores = psutil.cpu_percent(interval=None, percpu=True)
            per_core = [round(float(val), 2) for val in raw_cores]
        except Exception as exc:
            warnings.append(f"Per-core CPU utilization unavailable: {exc}")

        return CpuMetrics(
            overall_percent=overall,
            per_core_percent=per_core,
            logical_cores=logical,
            physical_cores=physical,
            is_first_sample=False,
            error=error_msg,
        )

    def _collect_memory(self, warnings: list[str]) -> MemoryMetrics:
        try:
            vm = psutil.virtual_memory()
            return MemoryMetrics(
                total_bytes=int(vm.total),
                used_bytes=int(vm.used),
                available_bytes=int(vm.available),
                utilization_pct=round(float(vm.percent), 2),
            )
        except Exception as exc:
            warnings.append(f"Memory metrics unavailable: {exc}")
            return MemoryMetrics(error=str(exc))

    def _collect_disks(self, warnings: list[str]) -> list[DiskPartitionMetrics]:
        results: list[DiskPartitionMetrics] = []
        try:
            partitions = psutil.disk_partitions(all=False)
        except Exception as exc:
            warnings.append(f"Disk partition enumeration failed: {exc}")
            return results

        for part in partitions:
            if _is_skipped_partition(
                part,
                include_removable=self._include_removable_disks,
                include_network_shares=self._include_network_shares,
            ):
                continue

            mountpoint = str(part.mountpoint)
            device = str(part.device)
            fstype = str(part.fstype) if part.fstype else None
            try:
                usage = psutil.disk_usage(mountpoint)
                results.append(
                    DiskPartitionMetrics(
                        device=device,
                        mountpoint=mountpoint,
                        fstype=fstype,
                        total_bytes=int(usage.total),
                        used_bytes=int(usage.used),
                        free_bytes=int(usage.free),
                        utilization_pct=round(float(usage.percent), 2),
                        accessible=True,
                    )
                )
            except (PermissionError, OSError) as exc:
                warnings.append(f"Disk '{mountpoint}' inaccessible: {exc}")
                results.append(
                    DiskPartitionMetrics(
                        device=device,
                        mountpoint=mountpoint,
                        fstype=fstype,
                        accessible=False,
                        error=str(exc),
                    )
                )
        return results

    def _collect_interfaces(
        self, now_mono: float, warnings: list[str]
    ) -> list[NetworkInterfaceMetrics]:
        stats_map: dict[str, Any] = {}
        io_map: dict[str, Any] = {}
        try:
            stats_map = psutil.net_if_stats() or {}
        except Exception as exc:
            warnings.append(f"Network interface status unavailable: {exc}")
        try:
            io_map = psutil.net_io_counters(pernic=True) or {}
        except Exception as exc:
            warnings.append(f"Network interface counters unavailable: {exc}")

        all_names = sorted(set(stats_map.keys()) | set(io_map.keys()))[:_MAX_TRACKED_INTERFACES]
        next_prev: dict[str, _PrevInterfaceCounters] = {}
        results: list[NetworkInterfaceMetrics] = []

        for name in all_names:
            stat = stats_map.get(name)
            io = io_map.get(name)

            is_up = bool(stat.isup) if stat is not None else None
            speed_mbps = int(stat.speed) if (stat is not None and stat.speed >= 0) else None
            mtu = int(stat.mtu) if (stat is not None and stat.mtu >= 0) else None

            if io is None:
                results.append(
                    NetworkInterfaceMetrics(
                        name=name,
                        is_up=is_up,
                        speed_mbps=speed_mbps,
                        mtu=mtu,
                        is_first_sample=True,
                    )
                )
                continue

            curr_sent = int(io.bytes_sent)
            curr_recv = int(io.bytes_recv)
            prev = self._prev_net_counters.get(name)

            rx_kbps: float | None = None
            tx_kbps: float | None = None
            counter_reset = False
            is_first = prev is None

            if prev is not None:
                dt = now_mono - prev.monotonic_ts
                if dt > 0.0:
                    delta_recv = curr_recv - prev.bytes_recv
                    delta_sent = curr_sent - prev.bytes_sent
                    if delta_recv < 0 or delta_sent < 0:
                        counter_reset = True
                        warnings.append(
                            f"Network counter reset detected on interface '{name}'; rate omitted."
                        )
                    else:
                        rx_kbps = round((delta_recv * 8.0) / (dt * 1000.0), 3)
                        tx_kbps = round((delta_sent * 8.0) / (dt * 1000.0), 3)

            next_prev[name] = _PrevInterfaceCounters(
                bytes_sent=curr_sent,
                bytes_recv=curr_recv,
                monotonic_ts=now_mono,
            )

            results.append(
                NetworkInterfaceMetrics(
                    name=name,
                    is_up=is_up,
                    speed_mbps=speed_mbps,
                    mtu=mtu,
                    bytes_sent=curr_sent,
                    bytes_recv=curr_recv,
                    packets_sent=int(io.packets_sent),
                    packets_recv=int(io.packets_recv),
                    errin=int(io.errin),
                    errout=int(io.errout),
                    dropin=int(io.dropin),
                    dropout=int(io.dropout),
                    rx_kbps=rx_kbps,
                    tx_kbps=tx_kbps,
                    counter_reset_detected=counter_reset,
                    is_first_sample=is_first,
                )
            )

        # Prune vanished interfaces so previous-counter state stays strictly bounded
        self._prev_net_counters = next_prev
        return results

    def collect_sync(self) -> SystemMetricsSnapshot:
        """Collect a complete authentic local OS snapshot synchronously."""
        now_utc = self._wall_clock()
        now_mono = self._monotonic()
        elapsed: float | None = None
        if self._prev_collect_mono is not None:
            dt = now_mono - self._prev_collect_mono
            elapsed = round(dt, 4) if dt >= 0.0 else None

        warnings: list[str] = []
        host = self._collect_host_info(now_utc, warnings)
        cpu = self._collect_cpu(warnings)
        memory = self._collect_memory(warnings)
        disks = self._collect_disks(warnings)
        interfaces = self._collect_interfaces(now_mono, warnings)

        self._prev_collect_mono = now_mono
        snapshot = SystemMetricsSnapshot(
            source_type="REAL_AGENT",
            agent_id=self._agent_id,
            collected_at_utc=now_utc,
            elapsed_since_prev_seconds=elapsed,
            host=host,
            cpu=cpu,
            memory=memory,
            disks=disks,
            interfaces=interfaces,
            warnings=warnings,
        )
        self._latest_snapshot = snapshot
        return snapshot

    async def collect_async(self) -> SystemMetricsSnapshot:
        """Execute synchronous psutil collection in a worker thread without blocking asyncio."""
        return await asyncio.to_thread(self.collect_sync)
