"""Milestone 4.6 security hardening tests for CLI stderr redaction & WAL companion permissions."""

from __future__ import annotations

import io
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

from netphantom_agent.buffer import OfflineRingBuffer
from netphantom_agent.cli import main
from netphantom_agent.metrics.models import (
    CpuMetrics,
    HostInfoMetrics,
    MemoryMetrics,
    NetworkInterfaceMetrics,
    SystemMetricsSnapshot,
)
from netphantom_agent.payload import map_system_snapshot_to_record
from netphantom_agent.platform import PlatformNetworkAdapter


def test_cli_scrubs_secrets_on_unexpected_runtime_exception(tmp_path: Path) -> None:
    """Top-level CLI error output must scrub raw agent tokens even on uncaught exceptions."""
    secret_token = "np_agt_super_secret_leaked_token_9876543210"  # noqa: S105 - unit test fixture
    err_buf = io.StringIO()
    out_buf = io.StringIO()

    with patch(
        "netphantom_agent.cli.AgentLifecycleManager.initialize",
        side_effect=RuntimeError(f"Simulated crash with Bearer {secret_token}"),
    ):
        rc = main(
            ["--check-env", "--data-dir", str(tmp_path)],
            env={
                "NETPHANTOM_SERVER_URL": "https://api.netphantom.local",
                "NETPHANTOM_AGENT_ID": "11111111-1111-4111-8111-111111111111",
                "NETPHANTOM_AGENT_TOKEN": secret_token,
            },
            stdout=out_buf,
            stderr=err_buf,
            adapter=MagicMock(spec=PlatformNetworkAdapter),
        )

    assert rc != 0
    stderr_text = err_buf.getvalue()
    assert secret_token not in stderr_text
    assert "[REDACTED]" in stderr_text


def test_buffer_apply_safe_permissions_handles_wal_and_shm_safely(tmp_path: Path) -> None:
    """_apply_safe_permissions must cover .db, -wal, and -shm without error on Windows or POSIX."""
    db_path = tmp_path / "perm_test.db"
    buf = OfflineRingBuffer(db_path, max_bytes=512 * 1024)
    buf.open()
    buf.enqueue({"recorded_at": "2026-12-21T00:00:00+00:00", "probe_details": {}}, dedupe_key="p1")
    buf._apply_safe_permissions()
    assert buf.verify_integrity() is True
    buf.close()


def test_payload_primary_interface_excludes_loopback_and_virtual_adapters() -> None:
    """Real Windows hosts with Loopback + VMware/WSL adapters must report the physical uplink."""
    snap = SystemMetricsSnapshot(
        source_type="REAL_AGENT",
        agent_id="11111111-1111-4111-8111-111111111111",
        collected_at_utc=datetime.now(UTC),
        host=HostInfoMetrics(hostname="win11-host", os_name="Windows", agent_version="0.4.0"),
        cpu=CpuMetrics(overall_percent=12.5, logical_cores=8, physical_cores=4),
        memory=MemoryMetrics(utilization_pct=55.0),
        interfaces=[
            NetworkInterfaceMetrics(
                name="Loopback Pseudo-Interface 1",
                is_up=True,
                speed_mbps=1073,
                rx_kbps=99.0,
                tx_kbps=99.0,
            ),
            NetworkInterfaceMetrics(
                name="VMware Network Adapter VMnet1",
                is_up=True,
                speed_mbps=100,
                rx_kbps=0.0,
                tx_kbps=0.0,
            ),
            NetworkInterfaceMetrics(
                name="Wi-Fi", is_up=True, speed_mbps=600, rx_kbps=24.5, tx_kbps=11.2
            ),
            NetworkInterfaceMetrics(
                name="vEthernet (WSL (Hyper-V firewall))",
                is_up=True,
                speed_mbps=10000,
                rx_kbps=0.0,
                tx_kbps=0.0,
            ),
        ],
    )
    record = map_system_snapshot_to_record(snap)
    assert record["probe_details"]["active_interface"] == "Wi-Fi"
    assert record["probe_details"]["link_speed_mbps"] == 600
    assert record["throughput_rx_kbps"] == 24.5
    assert record["throughput_tx_kbps"] == 11.2


def test_network_transition_gateway_dns_outage_and_hotspot_recovery() -> None:
    """Verify gateway rediscovery, DNS resolver switch, outage reclassification, and recovery."""
    import asyncio

    from netphantom_agent.platform.base import (
        HostEnvironmentInfo,
        PacketCaptureCapability,
        PingProbeResult,
        PlatformNetworkAdapter,
    )
    from netphantom_agent.probes.collector import NetworkDiagnosticProbeCollector
    from netphantom_agent.probes.models import ConnectivityState, DnsProbeResult

    class _TransitionAdapter(PlatformNetworkAdapter):
        def __init__(self) -> None:
            self.phase = "wifi"

        @property
        def platform_name(self) -> str:
            return "windows"

        def resolve_default_data_dir(self) -> Path:
            return Path(".")

        def locate_ping_executable(self) -> str | None:
            return "ping.exe"

        def detect_packet_capture_capability(self, opted_in: bool) -> PacketCaptureCapability:
            return PacketCaptureCapability(available=False, opted_in=opted_in, reason="disabled")

        def detect_environment(
            self, *, data_dir: Path | None = None, packet_opted_in: bool = False
        ) -> HostEnvironmentInfo:
            raise NotImplementedError

        async def get_default_gateway(self) -> str | None:
            if self.phase == "wifi":
                return "192.168.1.1"
            if self.phase == "hotspot_disconnected":
                return None
            return "172.18.200.129"  # Android hotspot gateway

        async def get_system_dns_resolvers(self) -> list[str]:
            if self.phase == "wifi":
                return ["192.168.1.1"]
            if self.phase == "hotspot_disconnected":
                return []
            return ["172.18.200.129"]

        async def ping_host(
            self, target: str, count: int = 4, timeout_ms: int = 1500
        ) -> PingProbeResult:
            if self.phase == "hotspot_cellular_outage" and target in {"1.1.1.1", "8.8.8.8"}:
                return PingProbeResult(
                    target=target,
                    packets_sent=count,
                    packets_received=0,
                    packet_loss_pct=100.0,
                    latency_avg_ms=None,
                    latency_p95_ms=None,
                    jitter_ms=None,
                    probe_method="windows_ping_exe",
                    error="Request timed out",
                    timed_out=True,
                )
            return PingProbeResult(
                target=target,
                packets_sent=count,
                packets_received=count,
                packet_loss_pct=0.0,
                latency_avg_ms=4.0 if target.startswith(("192.", "172.")) else 48.0,
                latency_p95_ms=5.0 if target.startswith(("192.", "172.")) else 60.0,
                jitter_ms=1.2 if target.startswith(("192.", "172.")) else 11.5,
                probe_method="windows_ping_exe",
                latency_min_ms=2.0,
                latency_max_ms=60.0,
            )

    class _PhaseDnsProbe:
        def __init__(self, adapter: _TransitionAdapter) -> None:
            self._adapter = adapter

        async def resolve(self, hostname: str, **_kwargs: object) -> DnsProbeResult:
            now = datetime.now(UTC)
            if self._adapter.phase in {"hotspot_disconnected", "hotspot_cellular_outage"}:
                return DnsProbeResult(
                    hostname=hostname,
                    status="TIMEOUT",
                    rcode="TIMEOUT",
                    duration_ms=3000.0,
                    resolved_ips=[],
                    answer_count=0,
                    attempts=2,
                    error="DNS timed out during mobile interruption",
                    probed_at_utc=now,
                )
            return DnsProbeResult(
                hostname=hostname,
                resolver_ip="192.168.1.1" if self._adapter.phase == "wifi" else "172.18.200.129",
                status="OK",
                rcode="NOERROR",
                duration_ms=14.2,
                resolved_ips=["104.20.23.154"],
                answer_count=1,
                attempts=1,
                probed_at_utc=now,
            )

    adapter = _TransitionAdapter()
    collector = NetworkDiagnosticProbeCollector(
        agent_id="11111111-1111-4111-8111-111111111111",
        adapter=adapter,
        dns_targets=("example.com",),
        latency_targets=("1.1.1.1",),
        dns_probe=_PhaseDnsProbe(adapter),  # type: ignore[arg-type]
    )

    async def _run() -> None:
        # 1. Baseline Wi-Fi
        s_wifi = await collector.collect_async()
        assert s_wifi.gateway.gateway_ip == "192.168.1.1"
        assert s_wifi.system_dns_resolvers == ["192.168.1.1"]
        assert s_wifi.classification.state == ConnectivityState.CONNECTIVITY_OK

        # 2. Switch to Android Hotspot (new gateway + DNS discovered automatically)
        adapter.phase = "hotspot_online"
        s_hs = await collector.collect_async()
        assert s_hs.gateway.gateway_ip == "172.18.200.129"
        assert s_hs.system_dns_resolvers == ["172.18.200.129"]
        assert s_hs.classification.state == ConnectivityState.CONNECTIVITY_OK

        # 3. Mobile cellular internet interruption while tethered to phone gateway
        adapter.phase = "hotspot_cellular_outage"
        s_drop = await collector.collect_async()
        assert s_drop.gateway.reachable is True
        assert s_drop.classification.state == ConnectivityState.DNS_RESOLUTION_FAILURE
        assert s_drop.latency_probes[0].rtt_avg_ms is None  # Never fabricated zero

        # 4. Hotspot Wi-Fi disconnected (no default gateway)
        adapter.phase = "hotspot_disconnected"
        s_disc = await collector.collect_async()
        assert s_disc.gateway.gateway_ip is None
        assert s_disc.classification.state == ConnectivityState.NO_DEFAULT_GATEWAY

        # 5. Reconnect to Android Hotspot -> full recovery
        adapter.phase = "hotspot_online"
        s_rec = await collector.collect_async()
        assert s_rec.gateway.gateway_ip == "172.18.200.129"
        assert s_rec.classification.state == ConnectivityState.CONNECTIVITY_OK

    asyncio.run(_run())
