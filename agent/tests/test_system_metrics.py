"""Milestone 4.2 tests: real system metrics collection, edge cases, and Windows verification."""

from __future__ import annotations

import asyncio
import io
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import psutil
import pytest
from pydantic import SecretStr, ValidationError

from netphantom_agent.cli import main
from netphantom_agent.config import AgentConfig
from netphantom_agent.errors import ExitCode
from netphantom_agent.lifecycle import AgentLifecycleManager, AgentState
from netphantom_agent.logging import configure_agent_logging
from netphantom_agent.metrics import SystemMetricsCollector, SystemMetricsSnapshot

VALID_UUID = "2c8d3e41-72b0-42a2-99e1-3b27e91f1a01"
SAMPLE_CRED = "np_agt_m42_metrics_test_token_0123456789"


def test_first_sample_never_fabricates_cpu_or_network_rates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Unprimed first sample MUST report None for CPU % and NIC rates rather than dummy 0.0."""
    mono_values = iter([100.0, 105.0])
    cpu_calls = {"overall": 0, "percpu": 0}

    def fake_cpu_percent(interval: float | None = None, percpu: bool = False) -> object:
        if percpu:
            cpu_calls["percpu"] += 1
            return [0.0, 0.0] if cpu_calls["percpu"] == 1 else [18.5, 31.5]
        cpu_calls["overall"] += 1
        return 0.0 if cpu_calls["overall"] == 1 else 25.0

    net_samples = [
        {
            "Wi-Fi": SimpleNamespace(
                bytes_sent=1_000_000,
                bytes_recv=5_000_000,
                packets_sent=100,
                packets_recv=500,
                errin=0,
                errout=0,
                dropin=0,
                dropout=0,
            )
        },
        {
            "Wi-Fi": SimpleNamespace(
                bytes_sent=1_250_000,  # +250,000 bytes in 5s = 400.0 kbps
                bytes_recv=6_250_000,  # +1,250,000 bytes in 5s = 2000.0 kbps
                packets_sent=150,
                packets_recv=750,
                errin=0,
                errout=0,
                dropin=0,
                dropout=0,
            )
        },
    ]
    net_iter = iter(net_samples)

    monkeypatch.setattr(psutil, "cpu_percent", fake_cpu_percent)
    monkeypatch.setattr(psutil, "cpu_count", lambda logical=True: 8 if logical else 4)
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(
            total=16_000_000_000, used=8_000_000_000, available=8_000_000_000, percent=50.0
        ),
    )
    monkeypatch.setattr(psutil, "disk_partitions", lambda all=False: [])
    monkeypatch.setattr(
        psutil,
        "net_if_stats",
        lambda: {"Wi-Fi": SimpleNamespace(isup=True, speed=866, mtu=1500)},
    )
    monkeypatch.setattr(psutil, "net_io_counters", lambda pernic=True: next(net_iter))
    monkeypatch.setattr(psutil, "boot_time", lambda: 1_700_000_000.0)

    collector = SystemMetricsCollector(
        agent_id=VALID_UUID,
        monotonic_clock=lambda: next(mono_values),
        wall_clock=lambda: datetime(2026, 12, 22, 0, 0, 0, tzinfo=UTC),
    )

    first = collector.collect_sync()
    assert first.source_type == "REAL_AGENT"
    assert first.cpu.is_first_sample is True
    assert first.cpu.overall_percent is None
    assert first.cpu.per_core_percent is None
    assert first.cpu.logical_cores == 8
    assert first.cpu.physical_cores == 4
    assert first.memory.total_bytes == 16_000_000_000
    assert first.memory.utilization_pct == 50.0
    assert len(first.interfaces) == 1
    assert first.interfaces[0].is_first_sample is True
    assert first.interfaces[0].rx_kbps is None
    assert first.interfaces[0].tx_kbps is None

    second = collector.collect_sync()
    assert second.elapsed_since_prev_seconds == 5.0
    assert second.cpu.is_first_sample is False
    assert second.cpu.overall_percent == 25.0
    assert second.cpu.per_core_percent == [18.5, 31.5]
    assert second.interfaces[0].is_first_sample is False
    assert second.interfaces[0].tx_kbps == 400.0
    assert second.interfaces[0].rx_kbps == 2000.0
    assert second.interfaces[0].counter_reset_detected is False


def test_network_counter_reset_zero_elapsed_and_interface_disappearance(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Counter resets, zero dt, missing IO, and vanished NICs never fail or go negative."""
    mono_values = iter([200.0, 200.0, 205.0, 210.0])

    io_sequence = [
        # T1: initial counters on Eth0 & TempVPN
        {
            "Eth0": SimpleNamespace(
                bytes_sent=5000, bytes_recv=10000, packets_sent=10, packets_recv=20,
                errin=0, errout=0, dropin=0, dropout=0,
            ),
            "TempVPN": SimpleNamespace(
                bytes_sent=2000, bytes_recv=4000, packets_sent=5, packets_recv=8,
                errin=0, errout=0, dropin=0, dropout=0,
            ),
        },
        # T2: zero elapsed time (dt == 0.0) -> rates MUST be None
        {
            "Eth0": SimpleNamespace(
                bytes_sent=6000, bytes_recv=12000, packets_sent=12, packets_recv=24,
                errin=0, errout=0, dropin=0, dropout=0,
            ),
        },
        # T3: counter reset on Eth0 (curr < prev) + TempVPN disappeared
        {
            "Eth0": SimpleNamespace(
                bytes_sent=500, bytes_recv=1000, packets_sent=2, packets_recv=4,
                errin=1, errout=0, dropin=0, dropout=0,
            ),
        },
        # T4: Eth0 recovers cleanly after reset; GhostNIC has stats but no IO counters
        {
            "Eth0": SimpleNamespace(
                bytes_sent=1500, bytes_recv=3000, packets_sent=4, packets_recv=8,
                errin=1, errout=0, dropin=0, dropout=0,
            ),
        },
    ]
    io_iter = iter(io_sequence)

    monkeypatch.setattr(
        psutil, "cpu_percent", lambda interval=None, percpu=False: [10.0] if percpu else 10.0
    )
    monkeypatch.setattr(psutil, "cpu_count", lambda logical=True: 4)
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=8000, used=4000, available=4000, percent=50.0),
    )
    monkeypatch.setattr(psutil, "disk_partitions", lambda all=False: [])
    monkeypatch.setattr(
        psutil,
        "net_if_stats",
        lambda: {
            "Eth0": SimpleNamespace(isup=True, speed=1000, mtu=1500),
            "GhostNIC": SimpleNamespace(isup=False, speed=0, mtu=1500),
        },
    )
    monkeypatch.setattr(psutil, "net_io_counters", lambda pernic=True: next(io_iter))
    monkeypatch.setattr(psutil, "boot_time", lambda: 1_700_000_000.0)

    collector = SystemMetricsCollector(
        agent_id=VALID_UUID,
        monotonic_clock=lambda: next(mono_values),
    )

    s1 = collector.collect_sync()
    assert collector.tracked_interface_count == 2
    assert any(i.name == "TempVPN" for i in s1.interfaces)

    # T2: dt == 0.0 -> rates must remain None (no division by zero)
    s2 = collector.collect_sync()
    eth2 = next(i for i in s2.interfaces if i.name == "Eth0")
    assert eth2.rx_kbps is None
    assert eth2.tx_kbps is None
    # TempVPN pruned from tracked dict once vanished
    assert collector.tracked_interface_count == 1

    # T3: Counter reset -> rates None + counter_reset_detected=True
    s3 = collector.collect_sync()
    eth3 = next(i for i in s3.interfaces if i.name == "Eth0")
    assert eth3.counter_reset_detected is True
    assert eth3.rx_kbps is None
    assert eth3.tx_kbps is None
    assert any("counter reset" in w.lower() for w in s3.warnings)

    # T4: Post-reset recovery computes valid positive rates; GhostNIC has None IO counters
    s4 = collector.collect_sync()
    eth4 = next(i for i in s4.interfaces if i.name == "Eth0")
    assert eth4.counter_reset_detected is False
    assert eth4.tx_kbps == round((1000 * 8.0) / (5.0 * 1000.0), 3)
    assert eth4.rx_kbps == round((2000 * 8.0) / (5.0 * 1000.0), 3)
    ghost = next(i for i in s4.interfaces if i.name == "GhostNIC")
    assert ghost.is_up is False
    assert ghost.bytes_recv is None
    assert ghost.rx_kbps is None


def test_disk_filtering_and_inaccessible_drive_handling(monkeypatch: pytest.MonkeyPatch) -> None:
    """Network shares, CD-ROMs, and removable drives are skipped; inaccessible drives handled."""
    partitions = [
        SimpleNamespace(device="C:\\", mountpoint="C:\\", fstype="NTFS", opts="rw,fixed"),
        SimpleNamespace(device="D:\\", mountpoint="D:\\", fstype="NTFS", opts="rw,fixed"),
        SimpleNamespace(device="E:\\", mountpoint="E:\\", fstype="FAT32", opts="rw,removable"),
        SimpleNamespace(device="F:\\", mountpoint="F:\\", fstype="UDF", opts="ro,cdrom"),
        SimpleNamespace(
            device=r"\\fileserver\share", mountpoint="Z:\\", fstype="cifs", opts="rw,remote"
        ),
    ]

    def fake_disk_usage(mount: str) -> object:
        if mount == "D:\\":
            raise PermissionError("Access is denied: D:\\")
        return SimpleNamespace(total=500_000, used=200_000, free=300_000, percent=40.0)

    monkeypatch.setattr(psutil, "disk_partitions", lambda all=False: partitions)
    monkeypatch.setattr(psutil, "disk_usage", fake_disk_usage)
    monkeypatch.setattr(
        psutil, "cpu_percent", lambda interval=None, percpu=False: [5.0] if percpu else 5.0
    )
    monkeypatch.setattr(psutil, "cpu_count", lambda logical=True: 4)
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=8000, used=4000, available=4000, percent=50.0),
    )
    monkeypatch.setattr(psutil, "net_if_stats", lambda: {})
    monkeypatch.setattr(psutil, "net_io_counters", lambda pernic=True: {})
    monkeypatch.setattr(psutil, "boot_time", lambda: 1_700_000_000.0)

    collector = SystemMetricsCollector(agent_id=VALID_UUID)
    snap = collector.collect_sync()
    mounts = [d.mountpoint for d in snap.disks]
    assert mounts == ["C:\\", "D:\\"]

    c_drive = snap.disks[0]
    assert c_drive.accessible is True
    assert c_drive.total_bytes == 500_000
    assert c_drive.utilization_pct == 40.0

    d_drive = snap.disks[1]
    assert d_drive.accessible is False
    assert d_drive.total_bytes is None
    assert d_drive.utilization_pct is None
    assert d_drive.error is not None
    assert any("D:\\" in w for w in snap.warnings)


def test_invalid_collection_intervals_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValidationError):
        AgentConfig(
            server_url="https://netphantom-api.embarko.app",
            agent_id=VALID_UUID,
            agent_token=SecretStr(SAMPLE_CRED),
            interval_seconds=1,
        )

    with pytest.raises(ValidationError):
        AgentConfig(
            server_url="https://netphantom-api.embarko.app",
            agent_id=VALID_UUID,
            agent_token=SecretStr(SAMPLE_CRED),
            interval_seconds=61,
        )

    out, err = io.StringIO(), io.StringIO()
    code = main(
        ["--collect-samples", "0"],
        env={
            "NETPHANTOM_SERVER_URL": "https://netphantom-api.embarko.app",
            "NETPHANTOM_AGENT_ID": VALID_UUID,
            "NETPHANTOM_AGENT_TOKEN": SAMPLE_CRED,
            "NETPHANTOM_DATA_DIR": str(tmp_path),
        },
        stdout=out,
        stderr=err,
    )
    assert code == ExitCode.CONFIG_ERROR


@pytest.mark.skipif(sys.platform != "win32", reason="Live Windows host metric verification")
async def test_live_windows_system_metrics_and_graceful_shutdown(tmp_path: Path) -> None:
    """Verify genuine Windows OS metrics via psutil and immediate graceful shutdown mid-loop."""
    collector = SystemMetricsCollector(agent_id=VALID_UUID)
    first = await collector.collect_async()
    assert first.source_type == "REAL_AGENT"
    assert first.collected_at_utc.tzinfo == UTC
    assert first.host.os_name == "Windows"
    assert first.host.uptime_seconds is not None and first.host.uptime_seconds > 0
    assert first.cpu.is_first_sample is True
    assert first.cpu.overall_percent is None
    assert first.cpu.logical_cores is not None and first.cpu.logical_cores >= 1
    assert first.memory.total_bytes is not None and first.memory.total_bytes > 0
    assert first.memory.utilization_pct is not None
    assert len(first.disks) >= 1
    assert len(first.interfaces) >= 1

    await asyncio.sleep(0.25)
    second = await collector.collect_async()
    assert second.cpu.is_first_sample is False
    assert second.cpu.overall_percent is not None
    assert 0.0 <= second.cpu.overall_percent <= 100.0
    assert second.elapsed_since_prev_seconds is not None and second.elapsed_since_prev_seconds > 0

    # Verify graceful shutdown mid-interval inside AgentLifecycleManager (interval=5s, stop in 0.1s)
    cfg = AgentConfig(
        server_url="http://127.0.0.1:8000",
        agent_id=VALID_UUID,
        agent_token=SecretStr(SAMPLE_CRED),
        allow_insecure_localhost=True,
        interval_seconds=5,
        data_dir=tmp_path,
    )
    log_stream = io.StringIO()
    logger = configure_agent_logging(
        level="INFO", log_format="json", secrets=(SAMPLE_CRED,), stream=log_stream
    )
    received: list[SystemMetricsSnapshot] = []
    manager = AgentLifecycleManager(
        cfg,
        logger=logger,
        metrics_collector=SystemMetricsCollector(agent_id=VALID_UUID, logger=logger),
        on_snapshot=lambda snap: received.append(snap),
    )
    manager.initialize()
    shutdown_evt = asyncio.Event()
    task = asyncio.create_task(manager.run(shutdown_event=shutdown_evt, install_signals=False))
    await asyncio.sleep(0.1)
    assert manager.state == AgentState.RUNNING
    manager.request_shutdown("mid-interval-shutdown-test")
    await asyncio.wait_for(task, timeout=2.0)
    assert manager.state == AgentState.STOPPED
    assert SAMPLE_CRED not in log_stream.getvalue()


@pytest.mark.skipif(sys.platform != "win32", reason="Live Windows CLI metric verification")
def test_live_windows_cli_collect_samples(tmp_path: Path) -> None:
    """Verify CLI --collect-samples 2 produces valid redacted JSON with real Windows data."""
    out, err = io.StringIO(), io.StringIO()
    cli_code = main(
        ["--collect-samples", "2", "--sample-delay-seconds", "0.2"],
        env={
            "NETPHANTOM_SERVER_URL": "https://netphantom-api.embarko.app",
            "NETPHANTOM_AGENT_ID": VALID_UUID,
            "NETPHANTOM_AGENT_TOKEN": SAMPLE_CRED,
            "NETPHANTOM_DATA_DIR": str(tmp_path),
        },
        stdout=out,
        stderr=err,
    )
    assert cli_code == ExitCode.OK
    parsed = json.loads(out.getvalue())
    assert len(parsed["samples"]) == 2
    assert parsed["samples"][0]["cpu"]["overall_percent"] is None
    assert parsed["samples"][1]["cpu"]["overall_percent"] is not None
    assert SAMPLE_CRED not in out.getvalue()
    assert SAMPLE_CRED not in err.getvalue()
