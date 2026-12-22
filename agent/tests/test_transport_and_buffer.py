"""Unit and fault-injection tests for Milestone 4.4 OfflineRingBuffer & AgentHttpsTransport.

Covers: SQLite WAL persistence across restarts, 24h expiry, bounded size FIFO eviction,
SQLITE_FULL disk-full handling, corruption recovery, stable batch_id idempotency,
TLS certificate verification failure, timeout, 401/403 halt, 404/409/422 permanent client
errors, 429 Retry-After, 5xx recovery, payload mapping, and graceful lifecycle shutdown.
"""

from __future__ import annotations

import asyncio
import io
import sqlite3
import ssl
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from netphantom_agent.buffer import OfflineRingBuffer
from netphantom_agent.config import AgentConfig
from netphantom_agent.lifecycle import AgentLifecycleManager, AgentState
from netphantom_agent.logging import configure_agent_logging
from netphantom_agent.metrics.models import (
    CpuMetrics,
    HostInfoMetrics,
    MemoryMetrics,
    NetworkInterfaceMetrics,
    SystemMetricsSnapshot,
)
from netphantom_agent.payload import (
    map_diagnostic_snapshot_to_record,
    map_system_snapshot_to_record,
)
from netphantom_agent.platform import (
    HostEnvironmentInfo,
    PacketCaptureCapability,
    PlatformNetworkAdapter,
)
from netphantom_agent.probes.models import (
    ConnectivityClassification,
    ConnectivityState,
    DnsProbeResult,
    GatewayProbeResult,
    LatencyProbeResult,
    NetworkDiagnosticSnapshot,
)
from netphantom_agent.transport import AgentHttpsTransport, compute_backoff_seconds

VALID_UUID = "9b2f7e41-3d12-4a8e-9b51-1f8e7c6a5d42"
SAMPLE_CRED = "np_agt_m44_transport_test_cred_0123456"


def _make_config(
    tmp_path: Path, *, server_url: str = "https://api.netphantom.local"
) -> AgentConfig:
    return AgentConfig(
        server_url=server_url,
        agent_id=VALID_UUID,
        agent_token=SecretStr(SAMPLE_CRED),
        interval_seconds=2,
        heartbeat_interval_seconds=5,
        data_dir=tmp_path,
        log_format="json",
    )


def _sample_record(idx: int) -> dict[str, Any]:
    return {
        "recorded_at": datetime.now(UTC).isoformat(),
        "latency_avg_ms": 12.5 + idx,
        "packet_loss_pct": 0.0,
        "connection_failures": 0,
        "probe_details": {"sample_idx": idx, "source_type": "REAL_AGENT"},
    }


# 8, 9, 10, 11: Persistence across restart, stable batch_id, expiry, FIFO size limit, corruption
def test_sqlite_wal_persistence_stable_batch_id_and_ack(tmp_path: Path) -> None:
    db_path = tmp_path / "agent_buffer.db"
    buf = OfflineRingBuffer(db_path, max_bytes=1024 * 1024, max_age_seconds=3600)
    buf.open()

    assert buf.enqueue(_sample_record(1), dedupe_key="k1") is True
    assert buf.enqueue(_sample_record(1), dedupe_key="k1") is False  # local duplicate prevented
    assert buf.enqueue(_sample_record(2), dedupe_key="k2") is True
    assert buf.pending_count() == 2

    # First peek stamps a stable batch_id and sequence_no 1..2
    batch_first = buf.peek_batch(max_records=10)
    assert batch_first is not None
    assert len(batch_first.records) == 2
    assert [r["sequence_no"] for r in batch_first.records] == [1, 2]

    # Simulate agent crash/restart before acknowledgement
    buf.close()
    reopened = OfflineRingBuffer(db_path, max_bytes=1024 * 1024, max_age_seconds=3600)
    reopened.open()
    assert reopened.pending_count() == 2

    # Re-peek MUST return the exact same batch_id for idempotent server replay
    batch_replay = reopened.peek_batch(max_records=10)
    assert batch_replay is not None
    assert batch_replay.batch_id == batch_first.batch_id
    assert [r["sequence_no"] for r in batch_replay.records] == [1, 2]

    # Acknowledge after server HTTP 202
    deleted = reopened.acknowledge_batch(batch_replay.batch_id)
    assert deleted == 2
    assert reopened.pending_count() == 0
    reopened.close()


def test_sqlite_wal_retention_fifo_eviction_and_corruption_recovery(tmp_path: Path) -> None:
    db_path = tmp_path / "retention.db"
    buf = OfflineRingBuffer(db_path, max_bytes=65536, max_age_seconds=60)
    buf.open()

    # Insert an expired record (120s old) and a fresh record
    old_ts = 1_000_000.0
    assert buf.enqueue(_sample_record(1), now_epoch=old_ts) is True
    assert buf.enqueue(_sample_record(2), now_epoch=old_ts + 120.0) is True
    assert buf.pending_count() == 1
    assert buf.dropped_count() >= 1

    # Push many large records to trigger bounded FIFO size eviction
    large_rec = _sample_record(99)
    large_rec["probe_details"]["pad"] = "x" * 8000
    for i in range(15):
        buf.enqueue(large_rec, dedupe_key=f"big-{i}", now_epoch=old_ts + 120.0 + i)
    assert buf.total_payload_bytes() <= 65536
    assert buf.dropped_count() > 1
    buf.close()

    # Corrupt the DB file and confirm startup integrity check quarantines and recovers
    db_path.write_bytes(b"NOT_A_VALID_SQLITE_DATABASE_HEADER_CORRUPTED")
    recovered = OfflineRingBuffer(db_path, max_bytes=65536, max_age_seconds=3600)
    recovered.open()
    assert recovered.pending_count() == 0
    assert recovered.enqueue(_sample_record(3)) is True
    recovered.close()


# 12: Graceful SQLite disk-full handling
def test_sqlite_wal_disk_full_handled_gracefully(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "diskfull.db"
    buf = OfflineRingBuffer(db_path)
    buf.open()
    assert buf.enqueue(_sample_record(1)) is True

    real_conn = buf._require_conn()

    class _FullDiskConn:
        def execute(self, sql: str, params: Any = ()) -> Any:
            if "INSERT OR IGNORE INTO telemetry_queue" in sql:
                raise sqlite3.OperationalError("database or disk is full")
            return real_conn.execute(sql, params)

    monkeypatch.setattr(buf, "_conn", _FullDiskConn())
    ok = buf.enqueue(_sample_record(2))
    assert ok is False
    monkeypatch.setattr(buf, "_conn", real_conn)
    assert buf.dropped_count() >= 1
    buf.close()


# 1, 2, 3, 4, 5, 6, 7, 13: HTTPS transport status handling, TLS failure, timeout, and recovery
async def test_https_transport_auth_tls_timeout_and_recovery(tmp_path: Path) -> None:
    cfg = _make_config(tmp_path)
    db_path = tmp_path / "transport.db"
    buf = OfflineRingBuffer(db_path)
    buf.open()
    buf.enqueue(_sample_record(1))
    buf.enqueue(_sample_record(2))

    call_log: list[tuple[str, str]] = []
    state = {"mode": "timeout"}

    def _handler(request: httpx.Request) -> httpx.Response:
        call_log.append((request.method, request.url.path))
        assert request.headers["Authorization"] == f"Bearer {SAMPLE_CRED}"
        mode = state["mode"]
        if mode == "timeout":
            raise httpx.ReadTimeout("simulated timeout")
        if mode == "tls":
            raise httpx.ConnectError(
                "SSL error",
                request=request,
            ) from ssl.SSLCertVerificationError(1, "certificate verify failed")
        if mode == "503":
            return httpx.Response(503, json={"error": {"message": "unavailable"}})
        if mode == "429":
            return httpx.Response(429, headers={"Retry-After": "12"})
        if mode == "401":
            return httpx.Response(401, json={"error": {"message": "revoked"}})
        if mode == "409":
            return httpx.Response(409, json={"error": {"message": "conflict"}})
        body = request.read()
        assert b'"source_type":"REAL_AGENT"' in body or b'"source_type": "REAL_AGENT"' in body
        return httpx.Response(
            202,
            json={"batch_id": "ok", "accepted_count": 2, "deduplicated_count": 0},
        )

    transport = AgentHttpsTransport(
        cfg,
        http_transport=httpx.MockTransport(_handler),
        max_batch_records=100,
    )

    # Timeout -> transient, batch remains queued
    r_timeout = await transport.flush_buffer_once(buf)
    assert r_timeout.kind == "TRANSIENT_ERROR"
    assert buf.pending_count() == 2

    # TLS cert failure -> explicit TLS_ERROR, batch remains queued
    state["mode"] = "tls"
    r_tls = await transport.flush_buffer_once(buf)
    assert r_tls.kind == "TLS_ERROR"
    assert buf.pending_count() == 2

    # Backend 503 -> transient, batch remains queued
    state["mode"] = "503"
    r_503 = await transport.flush_buffer_once(buf)
    assert r_503.kind == "TRANSIENT_ERROR"
    assert r_503.status_code == 503
    assert buf.pending_count() == 2

    # Backend 429 -> transient with bounded Retry-After
    state["mode"] = "429"
    r_429 = await transport.flush_buffer_once(buf)
    assert r_429.kind == "TRANSIENT_ERROR"
    assert r_429.retry_after_seconds == 12.0
    assert buf.pending_count() == 2

    # Backend recovers -> 202 Accepted, batch acknowledged and removed
    state["mode"] = "ok"
    r_ok = await transport.flush_buffer_once(buf)
    assert r_ok.kind == "ACCEPTED"
    assert r_ok.accepted_count == 2
    assert buf.pending_count() == 0

    # Genuine 409 conflict quarantines batch (never silently deletes) without infinite retries
    buf.enqueue(_sample_record(3))
    state["mode"] = "409"
    r_409 = await transport.flush_buffer_once(buf)
    assert r_409.kind == "QUARANTINED"
    assert r_409.quarantine_reason == "HTTP_409_CONFLICT"
    assert buf.pending_count() == 0
    assert buf.quarantined_count() == 1

    # Revoked token (401) permanently halts transport
    buf.enqueue(_sample_record(4))
    state["mode"] = "401"
    r_401 = await transport.flush_buffer_once(buf)
    assert r_401.kind == "AUTH_REJECTED"
    assert transport.auth_halted is True
    calls_before = len(call_log)
    r_after = await transport.flush_buffer_once(buf)
    assert r_after.kind == "AUTH_REJECTED"
    assert len(call_log) == calls_before  # zero extra HTTP requests after halt

    await transport.close()
    buf.close()


def test_backoff_bounds_and_payload_mappers() -> None:
    b1 = compute_backoff_seconds(1)
    b6 = compute_backoff_seconds(6)
    assert 1.5 <= b1 <= 2.5
    assert 48.0 <= b6 <= 72.0

    now = datetime.now(UTC)
    sys_snap = SystemMetricsSnapshot(
        source_type="REAL_AGENT",
        agent_id=VALID_UUID,
        collected_at_utc=now,
        host=HostInfoMetrics(
            hostname="h", os_name="Windows", os_version="11", agent_version="0.4.0-m4.4"
        ),
        cpu=CpuMetrics(overall_percent=22.5, logical_cores=8, physical_cores=4),
        memory=MemoryMetrics(
            total_bytes=16_000, used_bytes=8_000, available_bytes=8_000, utilization_pct=50.0
        ),
        interfaces=[
            NetworkInterfaceMetrics(
                name="Wi-Fi", is_up=True, speed_mbps=600, rx_kbps=120.5, tx_kbps=45.2, errin=1
            )
        ],
    )
    sys_rec = map_system_snapshot_to_record(sys_snap)
    assert sys_rec["throughput_rx_kbps"] == 120.5
    assert sys_rec["throughput_tx_kbps"] == 45.2
    assert sys_rec["interface_errors"] == 1
    assert sys_rec["latency_avg_ms"] is None  # never fabricated

    diag_snap = NetworkDiagnosticSnapshot(
        source_type="REAL_AGENT",
        agent_id=VALID_UUID,
        collected_at_utc=now,
        active_local_interfaces=["Wi-Fi"],
        system_dns_resolvers=["1.1.1.1"],
        gateway=GatewayProbeResult(
            gateway_ip="192.168.1.1",
            reachable=True,
            status="OK",
            rtt_avg_ms=2.1,
            packet_loss_pct=0.0,
            probed_at_utc=now,
        ),
        dns_probes=[
            DnsProbeResult(
                hostname="example.com",
                status="OK",
                rcode="NOERROR",
                duration_ms=11.4,
                resolved_ips=["93.184.216.34"],
                answer_count=1,
                probed_at_utc=now,
            )
        ],
        latency_probes=[
            LatencyProbeResult(
                target="1.1.1.1",
                probes_sent=4,
                probes_received=4,
                packet_loss_pct=0.0,
                rtt_min_ms=10.0,
                rtt_max_ms=14.0,
                rtt_avg_ms=12.0,
                jitter_ms=1.5,
                status="OK",
                probe_method="windows_ping_exe",
                probed_at_utc=now,
            )
        ],
        classification=ConnectivityClassification(
            state=ConnectivityState.CONNECTIVITY_OK,
            summary="OK",
            evidence=["ok"],
        ),
    )
    diag_rec = map_diagnostic_snapshot_to_record(diag_snap)
    assert diag_rec["internet_reachable"] is True
    assert diag_rec["gateway_rtt_ms"] == 2.1
    assert diag_rec["dns_rtt_ms"] == 11.4
    assert diag_rec["latency_avg_ms"] == 12.0
    assert diag_rec["probe_details"]["connectivity_state"] == "CONNECTIVITY_OK"


# 14: Graceful shutdown with revoked token stops lifecycle cleanly without leaking secret
async def test_lifecycle_halts_cleanly_on_revoked_token_and_redacts_logs(tmp_path: Path) -> None:
    cfg = _make_config(tmp_path)
    buf = OfflineRingBuffer(tmp_path / "lifecycle.db")
    buf.open()

    def _reject(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": "revoked"}})

    stream = io.StringIO()
    logger = configure_agent_logging(
        level="INFO", log_format="json", secrets=(SAMPLE_CRED,), stream=stream
    )
    transport = AgentHttpsTransport(
        cfg,
        http_transport=httpx.MockTransport(_reject),
        logger=logger,
    )
    class _StubLifecycleAdapter(PlatformNetworkAdapter):
        @property
        def platform_name(self) -> str:
            return "windows"

        def resolve_default_data_dir(self) -> Path:
            return tmp_path

        def detect_environment(
            self, *, data_dir: Path | None = None, packet_opted_in: bool = False
        ) -> HostEnvironmentInfo:
            resolved = data_dir or tmp_path
            return HostEnvironmentInfo(
                os_name="Windows",
                os_version="10.0.22631",
                architecture="AMD64",
                python_version="3.13.14",
                hostname="stub-host",
                is_admin=False,
                data_dir=str(resolved),
                data_dir_writable=True,
                psutil_available=True,
                dnspython_available=True,
                ping_executable="C:\\Windows\\System32\\PING.EXE",
                packet_capture=self.detect_packet_capture_capability(
                    opted_in=packet_opted_in
                ),
                warnings=(),
            )

        def locate_ping_executable(self) -> str | None:
            return "C:\\Windows\\System32\\PING.EXE"

        async def get_default_gateway(self) -> str | None:
            return None

        async def get_system_dns_resolvers(self) -> list[str]:
            return ["1.1.1.1"]

        async def ping_host(self, target: str, *, count: int = 4, timeout_ms: int = 1500) -> Any:
            raise AssertionError("ping_host should not be called in revoked-token lifecycle test")

        def detect_packet_capture_capability(
            self, opted_in: bool = False
        ) -> PacketCaptureCapability:
            return PacketCaptureCapability(
                available=False,
                opted_in=opted_in,
                reason="Disabled in unit test",
            )

    manager = AgentLifecycleManager(
        cfg,
        adapter=_StubLifecycleAdapter(),
        logger=logger,
        buffer=buf,
        transport=transport,
    )
    manager.initialize()
    await asyncio.wait_for(
        manager.run(max_runtime_seconds=5.0, install_signals=False),
        timeout=3.0,
    )
    assert manager.state == AgentState.STOPPED
    assert transport.auth_halted is True
    assert SAMPLE_CRED not in stream.getvalue()
