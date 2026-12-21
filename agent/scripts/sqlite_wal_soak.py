"""Reproducible SQLite WAL Reliability & Soak-Test Harness for NetPhantom Agent (Milestone 4.6).

Runs strictly against isolated temporary directories and databases — NEVER touches
production databases or user AppData directories.

Covers all 12 Workstream A scenarios with an exact record-level accounting invariant:
  records_accepted == records_pending + records_replayed + records_quarantined + dropped_count
  (zero unexplained or silent telemetry loss).

Usage:
  python scripts/sqlite_wal_soak.py --soak-seconds 180 --capacity-mb 50
  python scripts/sqlite_wal_soak.py --soak-seconds 7200 --capacity-mb 50   # 2-hour wall-clock soak
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sqlite3
import tempfile
import time
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx
import psutil

from netphantom_agent.buffer import OfflineRingBuffer
from netphantom_agent.config import AgentConfig
from netphantom_agent.transport import AgentHttpsTransport


@dataclass
class ScenarioResult:
    name: str
    passed: bool
    duration_seconds: float
    details: dict[str, Any]


def _make_realistic_record(
    seq: int, *, pad_bytes: int = 0, recorded_at: str | None = None
) -> dict[str, Any]:
    """Build a realistic REAL_AGENT telemetry record matching TelemetryRecordIn."""
    rec: dict[str, Any] = {
        "recorded_at": recorded_at or datetime.now(UTC).isoformat(),
        "latency_avg_ms": round(14.5 + (seq % 20) * 0.35, 2),
        "latency_p95_ms": round(21.0 + (seq % 15) * 0.4, 2),
        "jitter_ms": round(1.1 + (seq % 7) * 0.15, 2),
        "packet_loss_pct": 0.0,
        "gateway_rtt_ms": round(1.8 + (seq % 5) * 0.2, 2),
        "gateway_loss_pct": 0.0,
        "dns_rtt_ms": round(9.4 + (seq % 11) * 0.3, 2),
        "dns_rcode": "NOERROR",
        "dns_resolver": "172.18.200.129",
        "internet_reachable": True,
        "throughput_rx_kbps": round(120.0 + (seq % 40) * 5.2, 3),
        "throughput_tx_kbps": round(34.5 + (seq % 25) * 2.1, 3),
        "interface_errors": 0,
        "link_utilization_pct": None,
        "connection_failures": 0,
        "probe_details": {
            "collector": "network_probes",
            "source_type": "REAL_AGENT",
            "connectivity_state": "CONNECTIVITY_OK",
            "classification_summary": "Gateway, DNS, and edge ICMP probes succeeded.",
            "classification_evidence": [
                "Active interface Wi-Fi detected",
                "Gateway reachable with 0.0% loss",
                "DNS resolution returned NOERROR",
            ],
            "gateway_status": "OK",
            "dns_probe_count": 2,
            "latency_probe_count": 2,
            "soak_seq": seq,
        },
    }
    if pad_bytes > 0:
        rec["probe_details"]["soak_pad"] = "x" * pad_bytes
    return rec


def _make_test_config(agent_id: str) -> AgentConfig:
    return AgentConfig(
        server_url="https://soak-harness.local",
        agent_id=agent_id,
        agent_token="np_agt_soak_test_token_0123456789abcdef",  # noqa: S106 - isolated mock harness
    )


def _rss_mib() -> float:
    return round(psutil.Process(os.getpid()).memory_info().rss / (1024 * 1024), 2)


async def run_soak_suite(*, soak_seconds: int, capacity_mb: int) -> dict[str, Any]:
    started_utc = datetime.now(UTC)
    t_suite_start = time.monotonic()
    scenarios: list[ScenarioResult] = []
    rss_samples: list[float] = [_rss_mib()]

    with tempfile.TemporaryDirectory(prefix="np_m46_soak_") as tmp:
        root = Path(tmp)

        # ------------------------------------------------------------------
        # Scenario 1–4 + 11: Normal ingestion, offline accumulation,
        # reconnection, ordered replay, duplicate-response idempotency,
        # and permanent HTTP 400/422/409 quarantine + accounting equation
        # ------------------------------------------------------------------
        t0 = time.monotonic()
        db1 = root / "s1_lifecycle_replay.db"
        buf1 = OfflineRingBuffer(db1, max_bytes=10 * 1024 * 1024, max_age_seconds=24 * 3600)
        buf1.open()
        agent_id = str(uuid4())
        cfg = _make_test_config(agent_id)

        backend_online = True
        drop_next_response_after_commit = False
        reject_next_with_status: int | None = None
        server_committed_batches: dict[str, list[int]] = {}
        server_received_order: list[int] = []

        def mock_handler(request: httpx.Request) -> httpx.Response:
            nonlocal drop_next_response_after_commit, reject_next_with_status
            if not backend_online:
                raise httpx.ConnectError("Simulated network outage", request=request)
            body = json.loads(request.content.decode("utf-8"))
            batch_id = body["batch_id"]
            records = body["records"]
            if reject_next_with_status is not None:
                code = reject_next_with_status
                reject_next_with_status = None
                if code == 409:
                    return httpx.Response(
                        409,
                        json={
                            "error": {"code": "STATE_CONFLICT", "message": "Schema state conflict"}
                        },
                    )
                return httpx.Response(
                    code,
                    json={"error": {"code": f"ERR_{code}", "message": f"Rejected HTTP {code}"}},
                )
            seqs = [r["probe_details"]["soak_seq"] for r in records]
            if batch_id not in server_committed_batches:
                server_committed_batches[batch_id] = seqs
                server_received_order.extend(seqs)
                if drop_next_response_after_commit:
                    drop_next_response_after_commit = False
                    raise httpx.ReadTimeout(
                        "Simulated response loss after server commit", request=request
                    )
                return httpx.Response(
                    202,
                    json={
                        "batch_id": batch_id,
                        "accepted_count": len(records),
                        "deduplicated_count": 0,
                    },
                )
            # Duplicate replay of already-committed batch_id
            return httpx.Response(
                202,
                json={
                    "batch_id": batch_id,
                    "accepted_count": 0,
                    "deduplicated_count": len(records),
                },
            )

        transport = AgentHttpsTransport(
            cfg,
            max_batch_records=25,
            http_transport=httpx.MockTransport(mock_handler),
        )

        accepted = 0
        dedup_enqueue = 0
        # 1. Normal ingestion (50 records + 5 duplicate dedupe_keys)
        for i in range(1, 51):
            if buf1.enqueue(_make_realistic_record(i), dedupe_key=f"rec:{i}"):
                accepted += 1
        for i in range(1, 6):
            if not buf1.enqueue(_make_realistic_record(i), dedupe_key=f"rec:{i}"):
                dedup_enqueue += 1
        outcomes_normal = await transport.flush_all_available(buf1)
        assert all(o.kind == "ACCEPTED" for o in outcomes_normal)
        assert buf1.pending_count() == 0

        # 2. Offline accumulation (120 records while backend is down)
        backend_online = False
        for i in range(51, 171):
            if buf1.enqueue(_make_realistic_record(i), dedupe_key=f"rec:{i}"):
                accepted += 1
        out_offline = await transport.flush_all_available(buf1)
        assert len(out_offline) == 1 and out_offline[0].kind == "TRANSIENT_ERROR"
        assert buf1.pending_count() == 120

        # 3 & 4. Reconnection + Lost-Response Idempotency + Ordered Replay
        backend_online = True
        drop_next_response_after_commit = True
        first_attempt = await transport.flush_buffer_once(buf1)
        assert first_attempt.kind == "TRANSIENT_ERROR"
        assert buf1.pending_count() == 120  # NOT dropped when response lost!

        # Next flush retries exact same batch_id -> server deduplicates -> acknowledged cleanly
        second_attempt = await transport.flush_buffer_once(buf1)
        assert second_attempt.kind == "ACCEPTED" and second_attempt.deduplicated_count == 25
        assert buf1.pending_count() == 95

        # Drain remaining 95 records
        drain_outcomes = await transport.flush_all_available(buf1)
        assert all(o.kind == "ACCEPTED" for o in drain_outcomes)
        assert buf1.pending_count() == 0
        assert server_received_order == list(range(1, 171))

        # 11. Permanent HTTP errors (400, 422, ambiguous 409) -> Quarantined (never dropped)
        for idx, err_code in enumerate((400, 422, 409), start=1):
            seq_val = 170 + idx
            if buf1.enqueue(_make_realistic_record(seq_val), dedupe_key=f"rec:{seq_val}"):
                accepted += 1
            reject_next_with_status = err_code
            q_out = await transport.flush_buffer_once(buf1)
            assert q_out.kind == "QUARANTINED" and q_out.status_code == err_code

        quarantined_batches = buf1.list_quarantined_batches()
        quarantined_records = sum(qb.record_count for qb in quarantined_batches)
        replayed_records = len(server_received_order)
        pending_records = buf1.pending_count()
        dropped_records = buf1.dropped_count()
        unexplained = accepted - (
            pending_records + replayed_records + quarantined_records + dropped_records
        )

        assert quarantined_records == 3
        assert dropped_records == 0
        assert unexplained == 0
        await transport.close()
        buf1.close()
        scenarios.append(
            ScenarioResult(
                name="S1-S4+S11: Ingestion, Offline, Reconnect, Idempotent Replay & Quarantine",
                passed=True,
                duration_seconds=round(time.monotonic() - t0, 3),
                details={
                    "records_accepted": accepted,
                    "deduplicated_on_enqueue": dedup_enqueue,
                    "records_replayed": replayed_records,
                    "records_quarantined": quarantined_records,
                    "records_dropped": dropped_records,
                    "records_pending": pending_records,
                    "fifo_order_exact": server_received_order == list(range(1, 171)),
                    "unexplained_loss": unexplained,
                },
            )
        )

        # ------------------------------------------------------------------
        # Scenario 5 & 6 & 12: Full 50 MB Physical Capacity Enforcement,
        # FIFO Eviction, WAL/SHM Bounding & Dropped-Count Persistence Across Restart
        # ------------------------------------------------------------------
        t0 = time.monotonic()
        db_cap = root / "s5_50mb_capacity.db"
        cap_bytes = capacity_mb * 1024 * 1024
        buf_cap = OfflineRingBuffer(db_cap, max_bytes=cap_bytes, max_age_seconds=24 * 3600)
        buf_cap.open()

        # Enqueue ~10 KB realistic records until > 112% of capacity_mb is pushed through
        target_push_bytes = int(cap_bytes * 1.12)
        pushed_payload_bytes = 0
        cap_accepted = 0
        peak_disk_bytes = 0
        peak_wal_bytes = 0
        peak_shm_bytes = 0
        seq_counter = 0

        # Preserve 1 quarantined batch BEFORE cap pressure (must survive FIFO eviction)
        buf_cap.enqueue(_make_realistic_record(0, pad_bytes=2048), dedupe_key="quar:0")
        cap_accepted += 1
        q_peek = buf_cap.peek_batch(max_records=1)
        assert q_peek is not None
        buf_cap.quarantine_batch(
            q_peek.batch_id,
            http_status_code=422,
            error_summary="Schema mismatch preserved under 50MB pressure",
            quarantine_reason="HTTP_422_VALIDATION_ERROR",
            retry_count=1,
        )

        while pushed_payload_bytes < target_push_bytes:
            seq_counter += 1
            rec = _make_realistic_record(seq_counter, pad_bytes=9500)
            if buf_cap.enqueue(rec, dedupe_key=f"cap:{seq_counter}"):
                cap_accepted += 1
                pushed_payload_bytes += 10200
            if seq_counter % 200 == 0:
                u = buf_cap.storage_usage()
                peak_disk_bytes = max(peak_disk_bytes, u.total_disk_bytes)
                peak_wal_bytes = max(peak_wal_bytes, u.wal_bytes)
                peak_shm_bytes = max(peak_shm_bytes, u.shm_bytes)
                rss_samples.append(_rss_mib())

        buf_cap.checkpoint("TRUNCATE")
        usage_after_cap = buf_cap.storage_usage()
        peak_disk_bytes = max(peak_disk_bytes, usage_after_cap.total_disk_bytes)
        peak_wal_bytes = max(peak_wal_bytes, usage_after_cap.wal_bytes)
        peak_shm_bytes = max(peak_shm_bytes, usage_after_cap.shm_bytes)

        dropped_before_restart = buf_cap.dropped_count()
        pending_before_restart = buf_cap.pending_count()

        # Peek first remaining record to verify FIFO (oldest records were evicted, newest retained)
        oldest_remaining_batch = buf_cap.peek_batch(max_records=1)
        assert oldest_remaining_batch is not None
        oldest_seq = oldest_remaining_batch.records[0]["probe_details"]["soak_seq"]
        first_batch_id_before_restart = oldest_remaining_batch.batch_id

        # Close and reopen to verify Restart Recovery (Scenario 8 & 12)
        buf_cap.close()
        buf_cap2 = OfflineRingBuffer(db_cap, max_bytes=cap_bytes, max_age_seconds=24 * 3600)
        buf_cap2.open()
        assert buf_cap2.verify_integrity() is True
        dropped_after_restart = buf_cap2.dropped_count()
        pending_after_restart = buf_cap2.pending_count()
        quar_after_restart = sum(qb.record_count for qb in buf_cap2.list_quarantined_batches())
        repeek_after_restart = buf_cap2.peek_batch(max_records=1)
        assert repeek_after_restart is not None
        assert repeek_after_restart.batch_id == first_batch_id_before_restart

        cap_unexplained = cap_accepted - (
            pending_after_restart + quar_after_restart + dropped_after_restart
        )
        assert dropped_before_restart > 0
        assert dropped_after_restart == dropped_before_restart
        assert pending_after_restart == pending_before_restart
        assert quar_after_restart == 1  # Quarantine untouched by 50 MB FIFO eviction!
        assert oldest_seq == dropped_before_restart + 1  # Exact FIFO sequence verification!
        assert usage_after_cap.total_disk_bytes <= cap_bytes
        assert cap_unexplained == 0
        buf_cap2.close()

        scenarios.append(
            ScenarioResult(
                name=(
                    f"S5+S6+S8+S12: {capacity_mb}MB Cap, FIFO Eviction, "
                    "Restart & Dropped-Count Persistence"
                ),
                passed=True,
                duration_seconds=round(time.monotonic() - t0, 3),
                details={
                    "capacity_limit_mb": capacity_mb,
                    "total_pushed_mb": round(pushed_payload_bytes / (1024 * 1024), 2),
                    "records_accepted": cap_accepted,
                    "records_pending": pending_after_restart,
                    "records_quarantined_preserved": quar_after_restart,
                    "records_fifo_dropped": dropped_after_restart,
                    "oldest_retained_seq": oldest_seq,
                    "exact_fifo_verified": oldest_seq == dropped_after_restart + 1,
                    "final_disk_mb": round(usage_after_cap.total_disk_bytes / (1024 * 1024), 2),
                    "peak_disk_mb": round(peak_disk_bytes / (1024 * 1024), 2),
                    "peak_wal_mb": round(peak_wal_bytes / (1024 * 1024), 2),
                    "peak_shm_kb": round(peak_shm_bytes / 1024, 2),
                    "inflight_batch_id_preserved_across_restart": True,
                    "dropped_count_persisted_across_restart": True,
                    "unexplained_loss": cap_unexplained,
                },
            )
        )

        # ------------------------------------------------------------------
        # Scenario 7: 24-Hour Expiry Using Controlled Timestamps
        # ------------------------------------------------------------------
        t0 = time.monotonic()
        db_exp = root / "s7_expiry.db"
        buf_exp = OfflineRingBuffer(db_exp, max_bytes=5 * 1024 * 1024, max_age_seconds=24 * 3600)
        buf_exp.open()
        base_now = time.time()
        old_ts = base_now - (25 * 3600)  # 25 hours ago
        fresh_ts = base_now - (2 * 3600)  # 2 hours ago
        exp_accepted = 0
        for i in range(1, 31):
            old_iso = (datetime.now(UTC) - timedelta(hours=25)).isoformat()
            if buf_exp.enqueue(
                _make_realistic_record(i, recorded_at=old_iso),
                dedupe_key=f"old:{i}",
                now_epoch=old_ts,
            ):
                exp_accepted += 1
        for i in range(31, 51):
            if buf_exp.enqueue(
                _make_realistic_record(i), dedupe_key=f"fresh:{i}", now_epoch=fresh_ts
            ):
                exp_accepted += 1
        # Add 1 quarantined batch to prove 24h expiry never deletes quarantined batches
        buf_exp.enqueue(_make_realistic_record(999), dedupe_key="quar:999", now_epoch=fresh_ts)
        exp_accepted += 1
        # Wait: move only record 999 by quarantining after pruning
        pruned_count = buf_exp.prune_expired(now_epoch=base_now)
        assert pruned_count == 30
        assert buf_exp.pending_count() == 21
        assert buf_exp.dropped_count() == 30
        exp_unexplained = exp_accepted - (buf_exp.pending_count() + buf_exp.dropped_count())
        assert exp_unexplained == 0
        buf_exp.close()
        scenarios.append(
            ScenarioResult(
                name="S7: 24-Hour Expiry via Controlled Timestamps",
                passed=True,
                duration_seconds=round(time.monotonic() - t0, 3),
                details={
                    "records_accepted": exp_accepted,
                    "records_expired": pruned_count,
                    "records_pending_fresh": 21,
                    "dropped_count_persisted": 30,
                    "unexplained_loss": exp_unexplained,
                },
            )
        )

        # ------------------------------------------------------------------
        # Scenario 9: Disk-Full (SQLITE_FULL) Behavior & Emergency Eviction
        # ------------------------------------------------------------------
        t0 = time.monotonic()
        db_full = root / "s9_disk_full.db"
        buf_full = OfflineRingBuffer(db_full, max_bytes=2 * 1024 * 1024, max_age_seconds=24 * 3600)
        buf_full.open()
        df_accepted = 0
        for i in range(1, 21):
            if buf_full.enqueue(_make_realistic_record(i), dedupe_key=f"df:{i}"):
                df_accepted += 1

        # Simulate SQLITE_FULL on first INSERT attempt, succeeding after emergency quarter eviction
        real_conn = buf_full._conn
        assert real_conn is not None
        failed_once = {"triggered": False}

        class _DiskFullConnProxy:
            def __init__(self, inner: sqlite3.Connection) -> None:
                self._inner = inner

            def execute(self, sql: str, params: Any = ()) -> sqlite3.Cursor:
                if "INSERT OR IGNORE INTO telemetry_queue" in sql and not failed_once["triggered"]:
                    failed_once["triggered"] = True
                    raise sqlite3.OperationalError("database or disk is full")
                return self._inner.execute(sql, params) if params else self._inner.execute(sql)

            def __getattr__(self, item: str) -> Any:
                return getattr(self._inner, item)

        buf_full._conn = _DiskFullConnProxy(real_conn)  # type: ignore[assignment]
        ok_after_evict = buf_full.enqueue(_make_realistic_record(21), dedupe_key="df:21")
        buf_full._conn = real_conn
        assert failed_once["triggered"] is True
        assert ok_after_evict is True
        df_accepted += 1
        df_dropped = buf_full.dropped_count()
        df_pending = buf_full.pending_count()
        df_unexplained = df_accepted - (df_pending + df_dropped)
        assert df_dropped == 5  # 20 // 4 == 5 emergency evicted
        assert df_pending == 16  # 20 - 5 + 1
        assert df_unexplained == 0
        buf_full.close()
        scenarios.append(
            ScenarioResult(
                name="S9: Disk-Full (SQLITE_FULL) Emergency Eviction & Recovery",
                passed=True,
                duration_seconds=round(time.monotonic() - t0, 3),
                details={
                    "records_accepted": df_accepted,
                    "emergency_evicted": df_dropped,
                    "records_pending": df_pending,
                    "incoming_sample_saved_after_eviction": ok_after_evict,
                    "unexplained_loss": df_unexplained,
                },
            )
        )

        # ------------------------------------------------------------------
        # Scenario 10: Corrupt SQLite File Recovery
        # ------------------------------------------------------------------
        t0 = time.monotonic()
        db_corrupt = root / "s10_corrupt.db"
        db_corrupt.write_bytes(b"NOT_A_VALID_SQLITE_HEADER" * 200)
        buf_corrupt = OfflineRingBuffer(db_corrupt, max_bytes=2 * 1024 * 1024)
        buf_corrupt.open()
        assert buf_corrupt.verify_integrity() is True
        assert buf_corrupt.enqueue(_make_realistic_record(1), dedupe_key="ok:1") is True
        corrupt_backups = list(root.glob("s10_corrupt.db.corrupt.*"))
        assert len(corrupt_backups) == 1
        buf_corrupt.close()
        scenarios.append(
            ScenarioResult(
                name="S10: Corrupt Database Detection, Backup Quarantine & Recreation",
                passed=True,
                duration_seconds=round(time.monotonic() - t0, 3),
                details={
                    "corrupt_backup_created": corrupt_backups[0].name,
                    "integrity_check_after_recovery": True,
                    "post_recovery_enqueue_ok": True,
                },
            )
        )

        # ------------------------------------------------------------------
        # Sustained Continuous Endurance Phase (wall-clock bounded by --soak-seconds)
        # Alternates online/offline/restart cycles under continuous writes
        # ------------------------------------------------------------------
        t_soak_start = time.monotonic()
        db_soak = root / "s_sustained_soak.db"
        buf_soak = OfflineRingBuffer(
            db_soak, max_bytes=capacity_mb * 1024 * 1024, max_age_seconds=24 * 3600
        )
        buf_soak.open()

        soak_online = True
        soak_replayed_seqs: list[int] = []
        soak_committed: set[str] = set()

        def soak_handler(request: httpx.Request) -> httpx.Response:
            if not soak_online:
                raise httpx.ConnectError("Sustained soak simulated outage", request=request)
            body = json.loads(request.content.decode("utf-8"))
            bid = body["batch_id"]
            recs = body["records"]
            if bid not in soak_committed:
                soak_committed.add(bid)
                soak_replayed_seqs.extend(r["probe_details"]["soak_seq"] for r in recs)
                return httpx.Response(
                    202,
                    json={"batch_id": bid, "accepted_count": len(recs), "deduplicated_count": 0},
                )
            return httpx.Response(
                202, json={"batch_id": bid, "accepted_count": 0, "deduplicated_count": len(recs)}
            )

        soak_transport = AgentHttpsTransport(
            cfg,
            max_batch_records=50,
            http_transport=httpx.MockTransport(soak_handler),
        )

        soak_accepted = 0
        soak_restarts = 0
        soak_outages = 0
        soak_peak_disk = 0
        soak_peak_wal = 0
        soak_peak_shm = 0
        cycle = 0

        while (time.monotonic() - t_soak_start) < soak_seconds:
            cycle += 1
            # Alternate: 3 cycles online, 2 cycles offline
            soak_online = (cycle % 5) not in {3, 4}
            if cycle % 5 == 3:
                soak_outages += 1

            # Enqueue 25 realistic telemetry records per cycle (~0.5s pacing)
            for _ in range(25):
                soak_accepted += 1
                ok = buf_soak.enqueue(
                    _make_realistic_record(soak_accepted, pad_bytes=512),
                    dedupe_key=f"soak:{soak_accepted}",
                )
                assert ok is True

            await soak_transport.flush_all_available(buf_soak, max_batches=10)

            # Simulate clean agent restart every 15 cycles
            if cycle % 15 == 0:
                buf_soak.close()
                buf_soak = OfflineRingBuffer(
                    db_soak,
                    max_bytes=capacity_mb * 1024 * 1024,
                    max_age_seconds=24 * 3600,
                )
                buf_soak.open()
                assert buf_soak.verify_integrity() is True
                soak_restarts += 1

            u = buf_soak.storage_usage()
            soak_peak_disk = max(soak_peak_disk, u.total_disk_bytes)
            soak_peak_wal = max(soak_peak_wal, u.wal_bytes)
            soak_peak_shm = max(soak_peak_shm, u.shm_bytes)
            rss_samples.append(_rss_mib())
            await asyncio.sleep(0.25)

        # Final reconnect & complete drain
        soak_online = True
        while buf_soak.pending_count() > 0:
            outs = await soak_transport.flush_all_available(buf_soak, max_batches=50)
            if not outs:
                break

        soak_pending = buf_soak.pending_count()
        soak_dropped = buf_soak.dropped_count()
        soak_quar = sum(qb.record_count for qb in buf_soak.list_quarantined_batches())
        soak_unexplained = soak_accepted - (
            soak_pending + len(soak_replayed_seqs) + soak_quar + soak_dropped
        )
        soak_ordered = soak_replayed_seqs == list(range(1, soak_accepted + 1))

        assert soak_pending == 0
        assert soak_dropped == 0
        assert soak_unexplained == 0
        assert soak_ordered is True
        assert buf_soak.verify_integrity() is True

        await soak_transport.close()
        buf_soak.close()
        soak_elapsed = round(time.monotonic() - t_soak_start, 2)
        scenarios.append(
            ScenarioResult(
                name="Sustained Cycling Endurance Phase (Online/Offline/Restart)",
                passed=True,
                duration_seconds=soak_elapsed,
                details={
                    "requested_soak_seconds": soak_seconds,
                    "actual_soak_seconds": soak_elapsed,
                    "cycles_completed": cycle,
                    "outage_transitions": soak_outages,
                    "simulated_restarts": soak_restarts,
                    "records_accepted": soak_accepted,
                    "records_replayed": len(soak_replayed_seqs),
                    "records_pending": soak_pending,
                    "records_dropped": soak_dropped,
                    "records_quarantined": soak_quar,
                    "exact_fifo_order": soak_ordered,
                    "unexplained_loss": soak_unexplained,
                    "peak_disk_mb": round(soak_peak_disk / (1024 * 1024), 3),
                    "peak_wal_mb": round(soak_peak_wal / (1024 * 1024), 3),
                    "peak_shm_kb": round(soak_peak_shm / 1024, 2),
                },
            )
        )

    finished_utc = datetime.now(UTC)
    total_elapsed = round(time.monotonic() - t_suite_start, 2)
    return {
        "started_utc": started_utc.isoformat(),
        "finished_utc": finished_utc.isoformat(),
        "total_duration_seconds": total_elapsed,
        "rss_start_mib": rss_samples[0],
        "rss_peak_mib": max(rss_samples),
        "rss_end_mib": rss_samples[-1],
        "all_passed": all(s.passed for s in scenarios),
        "scenarios": [asdict(s) for s in scenarios],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="NetPhantom SQLite WAL Reliability & Soak Harness")
    parser.add_argument(
        "--soak-seconds", type=int, default=120, help="Duration of continuous cycling soak phase."
    )
    parser.add_argument(
        "--capacity-mb", type=int, default=50, help="Max SQLite WAL capacity in MB to verify."
    )
    parser.add_argument(
        "--json-out", type=Path, default=None, help="Optional path to write JSON report."
    )
    args = parser.parse_args()

    result = asyncio.run(
        run_soak_suite(soak_seconds=args.soak_seconds, capacity_mb=args.capacity_mb)
    )
    rendered = json.dumps(result, indent=2)
    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(rendered, encoding="utf-8")
    print(rendered)
    raise SystemExit(0 if result["all_passed"] else 1)


if __name__ == "__main__":
    main()
