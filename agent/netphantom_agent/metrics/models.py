"""Typed Pydantic v2 models for real local host system metrics (Milestone 4.2).

Data integrity guarantees:
- Explicit `source_type = "REAL_AGENT"` provenance on every snapshot.
- Consistent documented units: percentages in `0.0–100.0` (`%`), storage/memory in `bytes`,
  network throughput in `kbps` (kilobits per second), durations in `seconds`, timestamps in UTC.
- Unavailable, unprimed, or permission-blocked values are strictly `None` — never fabricated zeros.
- Zero process command lines, packet payloads, credentials, or unnecessary personal data.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class HostInfoMetrics(BaseModel):
    """Minimal, privacy-conscious host identity and uptime metadata."""

    model_config = ConfigDict(frozen=True)

    hostname: str | None = None
    os_name: str | None = None
    os_version: str | None = None
    boot_time_utc: datetime | None = None
    uptime_seconds: float | None = Field(default=None, ge=0.0)
    agent_version: str


class CpuMetrics(BaseModel):
    """Authentic CPU utilization and core topology (`%` units; `None` when unprimed/unavailable)."""

    model_config = ConfigDict(frozen=True)

    overall_percent: float | None = Field(default=None, ge=0.0, le=100.0)
    per_core_percent: list[float] | None = None
    logical_cores: int | None = Field(default=None, ge=1)
    physical_cores: int | None = Field(default=None, ge=1)
    is_first_sample: bool = False
    error: str | None = None


class MemoryMetrics(BaseModel):
    """Physical RAM capacity (`bytes`) and utilization (`%`)."""

    model_config = ConfigDict(frozen=True)

    total_bytes: int | None = Field(default=None, ge=0)
    used_bytes: int | None = Field(default=None, ge=0)
    available_bytes: int | None = Field(default=None, ge=0)
    utilization_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    error: str | None = None


class DiskPartitionMetrics(BaseModel):
    """Local fixed-disk partition capacity (`bytes`) and utilization (`%`)."""

    model_config = ConfigDict(frozen=True)

    device: str
    mountpoint: str
    fstype: str | None = None
    total_bytes: int | None = Field(default=None, ge=0)
    used_bytes: int | None = Field(default=None, ge=0)
    free_bytes: int | None = Field(default=None, ge=0)
    utilization_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    accessible: bool = True
    error: str | None = None


class NetworkInterfaceMetrics(BaseModel):
    """Per-interface operational status, cumulative byte counters, and monotonic delta rates."""

    model_config = ConfigDict(frozen=True)

    name: str
    is_up: bool | None = None
    speed_mbps: int | None = Field(default=None, ge=0)
    mtu: int | None = Field(default=None, ge=0)
    bytes_sent: int | None = Field(default=None, ge=0)
    bytes_recv: int | None = Field(default=None, ge=0)
    packets_sent: int | None = Field(default=None, ge=0)
    packets_recv: int | None = Field(default=None, ge=0)
    errin: int | None = Field(default=None, ge=0)
    errout: int | None = Field(default=None, ge=0)
    dropin: int | None = Field(default=None, ge=0)
    dropout: int | None = Field(default=None, ge=0)
    rx_kbps: float | None = Field(default=None, ge=0.0)
    tx_kbps: float | None = Field(default=None, ge=0.0)
    counter_reset_detected: bool = False
    is_first_sample: bool = False


class SystemMetricsSnapshot(BaseModel):
    """Single point-in-time real local host metrics snapshot (strictly REAL_AGENT provenance)."""

    model_config = ConfigDict(frozen=True)

    source_type: Literal["REAL_AGENT"] = "REAL_AGENT"
    agent_id: str
    collected_at_utc: datetime
    elapsed_since_prev_seconds: float | None = Field(default=None, ge=0.0)
    host: HostInfoMetrics
    cpu: CpuMetrics
    memory: MemoryMetrics
    disks: list[DiskPartitionMetrics] = Field(default_factory=list)
    interfaces: list[NetworkInterfaceMetrics] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
