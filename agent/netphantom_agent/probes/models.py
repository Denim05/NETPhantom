"""Typed Pydantic v2 models for real local network diagnostic probes (Milestone 4.3).

All probe snapshots carry explicit REAL_AGENT provenance, UTC timestamps, and consistent
units (milliseconds for durations/RTT/jitter, percentages 0-100 for packet loss).
Unavailable or unmeasured values are represented as None — never fabricated zeros.
"""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ProbeStatus = Literal["OK", "TIMEOUT", "FAILED", "UNAVAILABLE", "BLOCKED", "NO_GATEWAY"]
DnsRecordType = Literal["A", "AAAA"]


class ConnectivityState(StrEnum):
    """Deterministic connectivity classification derived strictly from actual probe outputs."""

    NO_LOCAL_INTERFACE = "NO_LOCAL_INTERFACE"
    NO_DEFAULT_GATEWAY = "NO_DEFAULT_GATEWAY"
    GATEWAY_UNREACHABLE = "GATEWAY_UNREACHABLE"
    DNS_RESOLUTION_FAILURE = "DNS_RESOLUTION_FAILURE"
    DNS_OK_DESTINATION_UNREACHABLE = "DNS_OK_DESTINATION_UNREACHABLE"
    CONNECTIVITY_OK = "CONNECTIVITY_OK"
    INSUFFICIENT_EVIDENCE = "INSUFFICIENT_EVIDENCE"


class DnsProbeResult(BaseModel):
    """Result of a single bounded DNS resolution probe via dnspython."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    hostname: str
    record_type: DnsRecordType = "A"
    resolver_ip: str | None = None
    status: ProbeStatus
    rcode: str | None = None
    duration_ms: float | None = Field(default=None, ge=0.0)
    resolved_ips: list[str] = Field(default_factory=list)
    answer_count: int = Field(default=0, ge=0)
    attempts: int = Field(default=1, ge=1)
    error: str | None = None
    probed_at_utc: datetime


class LatencyProbeResult(BaseModel):
    """Result of a bounded ICMP latency and packet-loss diagnostic probe."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    target: str
    probes_sent: int = Field(ge=0)
    probes_received: int = Field(ge=0)
    packet_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    rtt_min_ms: float | None = Field(default=None, ge=0.0)
    rtt_max_ms: float | None = Field(default=None, ge=0.0)
    rtt_avg_ms: float | None = Field(default=None, ge=0.0)
    jitter_ms: float | None = Field(default=None, ge=0.0)
    timed_out: bool = False
    status: ProbeStatus
    probe_method: str
    error: str | None = None
    probed_at_utc: datetime


class GatewayProbeResult(BaseModel):
    """Result of default-gateway discovery and bounded reachability verification."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    gateway_ip: str | None = None
    discovery_method: str | None = None
    reachable: bool | None = None
    status: ProbeStatus
    duration_ms: float | None = Field(default=None, ge=0.0)
    rtt_min_ms: float | None = Field(default=None, ge=0.0)
    rtt_avg_ms: float | None = Field(default=None, ge=0.0)
    rtt_max_ms: float | None = Field(default=None, ge=0.0)
    packet_loss_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    error: str | None = None
    probed_at_utc: datetime


class ConnectivityClassification(BaseModel):
    """Evidence-backed deterministic classification of local network connectivity."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    state: ConnectivityState
    summary: str
    evidence: list[str] = Field(default_factory=list)


class NetworkDiagnosticSnapshot(BaseModel):
    """Complete read-only diagnostic snapshot collected from the authorized local host."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    source_type: Literal["REAL_AGENT"] = "REAL_AGENT"
    agent_id: str
    collected_at_utc: datetime
    active_local_interfaces: list[str] = Field(default_factory=list)
    system_dns_resolvers: list[str] = Field(default_factory=list)
    gateway: GatewayProbeResult
    dns_probes: list[DnsProbeResult] = Field(default_factory=list)
    latency_probes: list[LatencyProbeResult] = Field(default_factory=list)
    classification: ConnectivityClassification
    warnings: list[str] = Field(default_factory=list)
