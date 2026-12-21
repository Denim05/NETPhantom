"""Lightweight stdlib-only process RSS and Linux cgroup v2 memory monitor.

Reads `/proc/self/status` and `/sys/fs/cgroup/memory.*` on Linux containers (such as Embarko)
and gracefully returns None fields on non-Linux hosts without raising or adding dependencies.
"""

from __future__ import annotations

import ctypes
import gc
import sys
from pathlib import Path

_PROC_STATUS_PATH = Path("/proc/self/status")
_CGROUP_CURRENT_PATH = Path("/sys/fs/cgroup/memory.current")
_CGROUP_PEAK_PATH = Path("/sys/fs/cgroup/memory.peak")
_CGROUP_MAX_PATH = Path("/sys/fs/cgroup/memory.max")


def trim_process_heap() -> bool:
    """Release freed glibc heap arenas back to the Linux kernel after memory-heavy operations.

    Safe no-op on non-Linux or non-glibc runtimes (Windows, macOS, musl).
    Returns True if glibc `malloc_trim(0)` executed successfully.
    """
    gc.collect()
    if sys.platform != "linux":
        return False
    try:
        libc = ctypes.CDLL("libc.so.6")
        libc.malloc_trim(0)
        return True
    except (OSError, AttributeError):
        return False


def _read_cgroup_mib(path: Path) -> float | None:
    try:
        if not path.exists():
            return None
        raw = path.read_text(encoding="utf-8").strip()
        if not raw or raw == "max":
            return None
        return round(int(raw) / (1024.0 * 1024.0), 2)
    except (OSError, ValueError):
        return None


def capture_memory_snapshot() -> dict[str, float | None]:
    """Return current process VmRSS/VmHWM/RssAnon and cgroup v2 current/peak/limit in MiB."""
    snapshot: dict[str, float | None] = {
        "vm_rss_mib": None,
        "vm_hwm_mib": None,
        "rss_anon_mib": None,
        "rss_file_mib": None,
        "cgroup_current_mib": _read_cgroup_mib(_CGROUP_CURRENT_PATH),
        "cgroup_peak_mib": _read_cgroup_mib(_CGROUP_PEAK_PATH),
        "cgroup_limit_mib": _read_cgroup_mib(_CGROUP_MAX_PATH),
        "cgroup_utilization_pct": None,
    }

    try:
        if _PROC_STATUS_PATH.exists():
            key_map = {
                "VmRSS:": "vm_rss_mib",
                "VmHWM:": "vm_hwm_mib",
                "RssAnon:": "rss_anon_mib",
                "RssFile:": "rss_file_mib",
            }
            for line in _PROC_STATUS_PATH.read_text(encoding="utf-8").splitlines():
                for prefix, out_key in key_map.items():
                    if line.startswith(prefix):
                        kib = int(line.split(":", 1)[1].strip().split()[0])
                        snapshot[out_key] = round(kib / 1024.0, 2)
                        break
    except (OSError, ValueError):
        pass

    current = snapshot["cgroup_current_mib"]
    limit = snapshot["cgroup_limit_mib"]
    if current is not None and limit is not None and limit > 0:
        snapshot["cgroup_utilization_pct"] = round((current / limit) * 100.0, 1)

    return snapshot
