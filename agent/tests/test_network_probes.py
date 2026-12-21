"""Comprehensive unit, edge-case, and lifecycle tests for Milestone 4.3 Network Probes.

Covers all 14 Milestone 4.3 verification scenarios without depending on external internet
availability for unit tests.
"""

from __future__ import annotations

import asyncio
import io
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import dns.resolver
import pytest
from pydantic import SecretStr

from netphantom_agent.cli import main
from netphantom_agent.config import AgentConfig
from netphantom_agent.lifecycle import AgentLifecycleManager, AgentState
from netphantom_agent.logging import configure_agent_logging
from netphantom_agent.platform.base import (
    HostEnvironmentInfo,
    PacketCaptureCapability,
    PingProbeResult,
    PlatformNetworkAdapter,
)
from netphantom_agent.platform.windows import (
    parse_windows_ping_output,
    parse_windows_route_output,
)
from netphantom_agent.probes import (
    ConnectivityState,
    DnsProbe,
    DnsProbeResult,
    GatewayProbe,
    GatewayProbeResult,
    LatencyProbe,
    LatencyProbeResult,
    NetworkDiagnosticProbeCollector,
    classify_connectivity,
    validate_hostname,
    validate_ip_address,
    validate_probe_target,
)

VALID_UUID = "4e7b5c92-3b6a-4f14-9a43-7a4b5d1289cd"
SAMPLE_CRED = "np_agt_m43_probe_test_token_0123456789"


class _FakeRdata:
    def __init__(self, text: str) -> None:
        self._text = text

    def to_text(self) -> str:
        return self._text


class _FakeAsyncResolver:
    def __init__(self, behavior: Any) -> None:
        self._behavior = behavior
        self.nameservers: list[str] = ["1.1.1.1"]
        self.timeout: float = 3.0
        self.lifetime: float = 3.0
        self.calls: int = 0

    async def resolve(self, qname: str, rdtype: str, lifetime: float = 3.0) -> list[_FakeRdata]:
        self.calls += 1
        if isinstance(self._behavior, Exception):
            raise self._behavior
        return [_FakeRdata(ip) for ip in self._behavior]


class _FakeAdapter(PlatformNetworkAdapter):
    def __init__(
        self,
        *,
        gateway: str | None = "192.168.1.1",
        resolvers: list[str] | None = None,
        ping_map: dict[str, PingProbeResult | Exception] | None = None,
    ) -> None:
        self._gateway = gateway
        self._resolvers = resolvers if resolvers is not None else ["192.168.1.1"]
        self._ping_map = ping_map or {}

    @property
    def platform_name(self) -> str:
        return "windows"

    def resolve_default_data_dir(self) -> Path:
        return Path(".")

    def detect_environment(
        self, *, data_dir: Path | None = None, packet_opted_in: bool = False
    ) -> HostEnvironmentInfo:
        return HostEnvironmentInfo(
            os_name="Windows",
            os_version="10.0.26300",
            architecture="AMD64",
            python_version="3.12.0",
            hostname="test-host",
            is_admin=False,
            data_dir=str(data_dir or "."),
            data_dir_writable=True,
            psutil_available=True,
            dnspython_available=True,
            ping_executable=r"C:\Windows\System32\ping.exe",
            packet_capture=PacketCaptureCapability(False, False, "disabled"),
        )

    async def get_default_gateway(self) -> str | None:
        return self._gateway

    async def get_system_dns_resolvers(self) -> list[str]:
        return list(self._resolvers)

    async def ping_host(
        self, target: str, count: int = 4, timeout_ms: int = 1500
    ) -> PingProbeResult:
        outcome = self._ping_map.get(target)
        if isinstance(outcome, Exception):
            raise outcome
        if outcome is not None:
            return outcome
        return PingProbeResult(
            target=target,
            packets_sent=count,
            packets_received=count,
            packet_loss_pct=0.0,
            latency_avg_ms=12.5,
            latency_p95_ms=14.0,
            jitter_ms=1.2,
            probe_method="windows_ping_exe",
            latency_min_ms=11.0,
            latency_max_ms=14.0,
            timed_out=False,
        )

    def detect_packet_capture_capability(self, opted_in: bool) -> PacketCaptureCapability:
        return PacketCaptureCapability(False, opted_in, "disabled")


# 1, 2, 3: DNS success, failure, and timeout
async def test_dns_probe_success_failure_and_timeout() -> None:
    probe = DnsProbe(timeout_seconds=1.5, max_retries=1)

    ok_resolver: Any = _FakeAsyncResolver(["93.184.216.34"])
    ok_res = await probe.resolve("example.com", resolver=ok_resolver)
    assert ok_res.status == "OK"
    assert ok_res.rcode == "NOERROR"
    assert ok_res.resolved_ips == ["93.184.216.34"]
    assert ok_res.answer_count == 1
    assert ok_res.duration_ms is not None and ok_res.duration_ms >= 0.0
    assert ok_res.attempts == 1

    nx_resolver: Any = _FakeAsyncResolver(dns.resolver.NXDOMAIN())
    nx_res = await probe.resolve("nonexistent.invalid", resolver=nx_resolver)
    assert nx_res.status == "FAILED"
    assert nx_res.rcode == "NXDOMAIN"
    assert nx_res.resolved_ips == []
    assert nx_res.answer_count == 0

    noans_resolver: Any = _FakeAsyncResolver(dns.resolver.NoAnswer())
    noans_res = await probe.resolve("noanswer.example", resolver=noans_resolver)
    assert noans_res.status == "FAILED"
    assert noans_res.rcode == "NOANSWER"

    timeout_resolver: Any = _FakeAsyncResolver(
        dns.resolver.LifetimeTimeout(timeout=1.5, errors=[])
    )
    timeout_res = await probe.resolve("slow.example", resolver=timeout_resolver)
    assert timeout_res.status == "TIMEOUT"
    assert timeout_res.rcode == "TIMEOUT"
    assert timeout_res.attempts == 2  # 1 initial + 1 retry
    assert timeout_resolver.calls == 2


# 4 & 5: Gateway detection and gateway unavailable
async def test_gateway_probe_detected_and_unavailable() -> None:
    route_sample = """
===========================================================================
IPv4 Route Table
===========================================================================
Active Routes:
Network Destination        Netmask          Gateway       Interface  Metric
          0.0.0.0          0.0.0.0      192.168.1.1    192.168.1.42     35
        127.0.0.0        255.0.0.0         On-link         127.0.0.1    331
"""
    assert parse_windows_route_output(route_sample) == "192.168.1.1"
    assert parse_windows_route_output("Active Routes:\n  127.0.0.0 255.0.0.0 On-link\n") is None

    gw_ok = await GatewayProbe(_FakeAdapter(gateway="192.168.1.1")).probe()
    assert gw_ok.gateway_ip == "192.168.1.1"
    assert gw_ok.reachable is True
    assert gw_ok.status == "OK"
    assert gw_ok.duration_ms is not None
    assert gw_ok.rtt_avg_ms == 12.5

    gw_none = await GatewayProbe(_FakeAdapter(gateway=None)).probe()
    assert gw_none.gateway_ip is None
    assert gw_none.reachable is None
    assert gw_none.status == "NO_GATEWAY"
    assert gw_none.rtt_avg_ms is None


# 6, 7, 8, 12: Latency probe success, timeout, packet loss, and Windows output parsing
async def test_latency_probe_success_partial_loss_timeout_and_blocked() -> None:
    sample_partial = """
Pinging 1.1.1.1 with 32 bytes of data:
Reply from 1.1.1.1: bytes=32 time=10ms TTL=56
Request timed out.
Reply from 1.1.1.1: bytes=32 time=14ms TTL=56
Request timed out.

Ping statistics for 1.1.1.1:
    Packets: Sent = 4, Received = 2, Lost = 2 (50% loss),
Approximate round trip times in milli-seconds:
    Minimum = 10ms, Maximum = 14ms, Average = 12ms
"""
    parsed_partial = parse_windows_ping_output("1.1.1.1", sample_partial, 4)
    assert parsed_partial.packets_sent == 4
    assert parsed_partial.packets_received == 2
    assert parsed_partial.packet_loss_pct == 50.0
    assert parsed_partial.latency_min_ms == 10.0
    assert parsed_partial.latency_max_ms == 14.0
    assert parsed_partial.latency_avg_ms == 12.0
    assert parsed_partial.jitter_ms == 4.0
    assert parsed_partial.timed_out is False

    sample_subms = """
Pinging 127.0.0.1 with 32 bytes of data:
Reply from 127.0.0.1: bytes=32 time<1ms TTL=128
Reply from 127.0.0.1: bytes=32 time<1ms TTL=128

Ping statistics for 127.0.0.1:
    Packets: Sent = 2, Received = 2, Lost = 0 (0% loss),
"""
    parsed_subms = parse_windows_ping_output("127.0.0.1", sample_subms, 2)
    assert parsed_subms.packets_received == 2
    assert parsed_subms.latency_avg_ms == 0.5
    assert parsed_subms.jitter_ms == 0.0

    sample_timeout = """
Pinging 192.0.2.1 with 32 bytes of data:
Request timed out.
Request timed out.

Ping statistics for 192.0.2.1:
    Packets: Sent = 2, Received = 0, Lost = 2 (100% loss),
"""
    parsed_timeout = parse_windows_ping_output("192.0.2.1", sample_timeout, 2)
    assert parsed_timeout.packets_received == 0
    assert parsed_timeout.packet_loss_pct == 100.0
    assert parsed_timeout.latency_avg_ms is None
    assert parsed_timeout.latency_min_ms is None
    assert parsed_timeout.latency_max_ms is None
    assert parsed_timeout.jitter_ms is None
    assert parsed_timeout.timed_out is True

    adapter = _FakeAdapter(
        ping_map={
            "192.0.2.1": parsed_timeout,
            "192.0.2.2": PermissionError("ICMP blocked"),
            "192.0.2.3": FileNotFoundError("ping.exe missing"),
        }
    )
    probe = LatencyProbe(adapter, count=2, timeout_ms=500)

    res_timeout = await probe.probe("192.0.2.1")
    assert res_timeout.status == "TIMEOUT"
    assert res_timeout.timed_out is True
    assert res_timeout.rtt_avg_ms is None
    assert res_timeout.packet_loss_pct == 100.0

    res_blocked = await probe.probe("192.0.2.2")
    assert res_blocked.status == "BLOCKED"
    assert res_blocked.rtt_avg_ms is None

    res_unavail = await probe.probe("192.0.2.3")
    assert res_unavail.status == "UNAVAILABLE"
    assert res_unavail.rtt_avg_ms is None


# 9: Invalid target validation
@pytest.mark.parametrize(
    "bad_target",
    [
        "",
        "   ",
        "-n",
        "--help",
        "1.1.1.1; whoami",
        "example.com && calc.exe",
        "example.com | dir",
        "$(whoami).example.com",
        "http://example.com",
        "bad host.com",
        "-leading.example.com",
    ],
)
def test_invalid_probe_targets_rejected(bad_target: str) -> None:
    with pytest.raises(ValueError):
        validate_probe_target(bad_target)


def test_hostname_and_ip_validation_rules() -> None:
    assert validate_hostname("Example.COM.") == "example.com"
    assert validate_ip_address("1.1.1.1") == "1.1.1.1"
    assert validate_probe_target("2001:4860:4860::8888") == "2001:4860:4860::8888"
    with pytest.raises(ValueError):
        validate_hostname("1.1.1.1")  # raw IP is not a DNS hostname
    with pytest.raises(ValueError):
        validate_ip_address("example.com")


# 10 & 14: Deterministic connectivity classification (all 7 states)
def test_deterministic_connectivity_classification_all_states() -> None:
    now = datetime.now(UTC)

    gw_ok = GatewayProbeResult(
        gateway_ip="192.168.1.1",
        reachable=True,
        status="OK",
        duration_ms=4.0,
        rtt_avg_ms=2.0,
        packet_loss_pct=0.0,
        probed_at_utc=now,
    )
    gw_none = GatewayProbeResult(
        gateway_ip=None, reachable=None, status="NO_GATEWAY", probed_at_utc=now
    )
    gw_unreach = GatewayProbeResult(
        gateway_ip="192.168.1.1",
        reachable=False,
        status="TIMEOUT",
        packet_loss_pct=100.0,
        probed_at_utc=now,
    )
    dns_ok = DnsProbeResult(
        hostname="example.com",
        status="OK",
        rcode="NOERROR",
        duration_ms=15.0,
        resolved_ips=["93.184.216.34"],
        answer_count=1,
        probed_at_utc=now,
    )
    dns_fail = DnsProbeResult(
        hostname="example.com",
        status="TIMEOUT",
        rcode="TIMEOUT",
        duration_ms=3000.0,
        probed_at_utc=now,
    )
    lat_ok = LatencyProbeResult(
        target="1.1.1.1",
        probes_sent=4,
        probes_received=4,
        packet_loss_pct=0.0,
        rtt_min_ms=9.0,
        rtt_max_ms=12.0,
        rtt_avg_ms=10.5,
        jitter_ms=1.0,
        timed_out=False,
        status="OK",
        probe_method="windows_ping_exe",
        probed_at_utc=now,
    )
    lat_timeout = LatencyProbeResult(
        target="1.1.1.1",
        probes_sent=4,
        probes_received=0,
        packet_loss_pct=100.0,
        timed_out=True,
        status="TIMEOUT",
        probe_method="windows_ping_exe",
        probed_at_utc=now,
    )

    assert (
        classify_connectivity(
            active_local_interfaces=[],
            gateway=gw_none,
            dns_probes=[],
            latency_probes=[],
        ).state
        == ConnectivityState.NO_LOCAL_INTERFACE
    )
    assert (
        classify_connectivity(
            active_local_interfaces=["Wi-Fi"],
            gateway=gw_none,
            dns_probes=[],
            latency_probes=[],
        ).state
        == ConnectivityState.NO_DEFAULT_GATEWAY
    )
    assert (
        classify_connectivity(
            active_local_interfaces=["Wi-Fi"],
            gateway=gw_unreach,
            dns_probes=[dns_fail],
            latency_probes=[lat_timeout],
        ).state
        == ConnectivityState.GATEWAY_UNREACHABLE
    )
    assert (
        classify_connectivity(
            active_local_interfaces=["Wi-Fi"],
            gateway=gw_ok,
            dns_probes=[dns_fail],
            latency_probes=[lat_ok],
        ).state
        == ConnectivityState.DNS_RESOLUTION_FAILURE
    )
    assert (
        classify_connectivity(
            active_local_interfaces=["Wi-Fi"],
            gateway=gw_ok,
            dns_probes=[dns_ok],
            latency_probes=[lat_timeout],
        ).state
        == ConnectivityState.DNS_OK_DESTINATION_UNREACHABLE
    )
    assert (
        classify_connectivity(
            active_local_interfaces=["Wi-Fi"],
            gateway=gw_ok,
            dns_probes=[dns_ok],
            latency_probes=[lat_ok],
        ).state
        == ConnectivityState.CONNECTIVITY_OK
    )
    assert (
        classify_connectivity(
            active_local_interfaces=["Wi-Fi"],
            gateway=gw_ok,
            dns_probes=[],
            latency_probes=[],
        ).state
        == ConnectivityState.INSUFFICIENT_EVIDENCE
    )


# 11 & 13: Async lifecycle behavior and graceful shutdown
async def test_async_lifecycle_with_probe_collector_and_graceful_shutdown(
    tmp_path: Path,
) -> None:
    cfg = AgentConfig(
        server_url="http://127.0.0.1:8000",
        agent_id=VALID_UUID,
        agent_token=SecretStr(SAMPLE_CRED),
        allow_insecure_localhost=True,
        interval_seconds=2,
        probe_interval_seconds=5,
        dns_targets=("example.com",),
        latency_targets=("127.0.0.1",),
        data_dir=tmp_path,
        log_format="json",
    )
    adapter = _FakeAdapter()
    fake_dns = DnsProbe(timeout_seconds=1.0, max_retries=0)
    collector = NetworkDiagnosticProbeCollector(
        agent_id=VALID_UUID,
        adapter=adapter,
        dns_targets=("example.com",),
        latency_targets=("127.0.0.1",),
        dns_probe=fake_dns,
    )

    stream = io.StringIO()
    logger = configure_agent_logging(
        level="INFO",
        log_format="json",
        secrets=(SAMPLE_CRED,),
        stream=stream,
    )
    manager = AgentLifecycleManager(
        cfg,
        adapter=adapter,
        logger=logger,
        probe_collector=collector,
    )
    manager.initialize()

    async def _stop_early() -> None:
        await asyncio.sleep(0.15)
        manager.request_shutdown("test_mid_probe_interval_stop")

    stopper = asyncio.create_task(_stop_early())
    await manager.run(max_runtime_seconds=10.0, install_signals=False)
    await stopper

    assert manager.state == AgentState.STOPPED
    assert SAMPLE_CRED not in stream.getvalue()


@pytest.mark.skipif(sys.platform != "win32", reason="Live Windows CLI probe smoke test")
def test_live_windows_cli_run_probes_safe_loopback(tmp_path: Path) -> None:
    out = io.StringIO()
    err = io.StringIO()
    rc = main(
        ["--run-probes", "--data-dir", str(tmp_path), "--allow-insecure-localhost"],
        env={
            "NETPHANTOM_SERVER_URL": "http://127.0.0.1:8000",
            "NETPHANTOM_AGENT_ID": VALID_UUID,
            "NETPHANTOM_AGENT_TOKEN": SAMPLE_CRED,
            "NETPHANTOM_DNS_TARGETS": "example.com",
            "NETPHANTOM_LATENCY_TARGETS": "127.0.0.1",
            "NETPHANTOM_PING_COUNT": "2",
        },
        stdout=out,
        stderr=err,
    )
    assert rc == 0, err.getvalue()
    payload = json.loads(out.getvalue())
    assert payload["source_type"] == "REAL_AGENT"
    assert payload["agent_id"] == VALID_UUID
    assert payload["classification"]["state"] in {s.value for s in ConnectivityState}
    assert len(payload["latency_probes"]) == 1
    assert payload["latency_probes"][0]["target"] == "127.0.0.1"
    assert payload["latency_probes"][0]["probes_received"] == 2
    assert SAMPLE_CRED not in out.getvalue()
    assert SAMPLE_CRED not in err.getvalue()
