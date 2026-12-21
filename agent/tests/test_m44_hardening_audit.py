"""Milestone 4.4 Engineering Verification & Hardening Audit Test Suite.

Covers all 10 Verification Area A (HTTP 400/404/409/422 quarantine & diagnostics) tests
and all 12 Verification Area B (SQLite WAL combined capacity, checkpointing, FIFO,
24h retention, disk-full recovery, concurrency, and restart integrity) tests.
"""

from __future__ import annotations

import concurrent.futures
import json
import sqlite3
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from netphantom_agent.buffer import OfflineRingBuffer
from netphantom_agent.config import AgentConfig
from netphantom_agent.transport import AgentHttpsTransport, sanitize_error_summary

VALID_UUID = "9b2f7e41-3d12-4a8e-9b51-1f8e7c6a5d42"
AUDIT_CRED = "np_agt_m44_audit_secret_token_9876543210"


def _cfg(tmp_path: Path) -> AgentConfig:
    return AgentConfig(
        server_url="https://api.netphantom.local",
        agent_id=VALID_UUID,
        agent_token=SecretStr(AUDIT_CRED),
        interval_seconds=2,
        heartbeat_interval_seconds=5,
        data_dir=tmp_path,
    )


def _rec(idx: int, *, pad: str = "") -> dict[str, Any]:
    return {
        "recorded_at": datetime.now(UTC).isoformat(),
        "latency_avg_ms": 10.0 + idx,
        "packet_loss_pct": 0.0,
        "connection_failures": 0,
        "probe_details": {"sample_idx": idx, "pad": pad},
    }


# ==============================================================================
# VERIFICATION AREA A — PERMANENT HTTP ERROR HANDLING & QUARANTINE
# ==============================================================================


@pytest.mark.parametrize(
    ("status_code", "expected_reason", "body"),
    [
        (400, "HTTP_400_BAD_REQUEST", {"error": {"message": "Malformed JSON payload"}}),
        (404, "HTTP_404_NOT_FOUND", {"error": {"message": "Agent endpoint not found"}}),
        (422, "HTTP_422_VALIDATION_ERROR", {"detail": "latency_avg_ms must be >= 0"}),
    ],
)
async def test_area_a_400_404_422_quarantined_with_diagnostics_and_no_silent_drop(
    tmp_path: Path,
    status_code: int,
    expected_reason: str,
    body: dict[str, Any],
) -> None:
    db_path = tmp_path / f"q_{status_code}.db"
    buf = OfflineRingBuffer(db_path)
    buf.open()
    buf.enqueue(_rec(1), dedupe_key="r1")
    buf.enqueue(_rec(2), dedupe_key="r2")

    peeked = buf.peek_batch(max_records=10)
    assert peeked is not None
    orig_batch_id = peeked.batch_id

    # Simulate one transient 503 first, then permanent 4xx to verify retry_count tracking
    attempts = {"n": 0}

    def _handler(_req: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if attempts["n"] == 1:
            return httpx.Response(503, json={"error": {"message": "temporary outage"}})
        return httpx.Response(status_code, json=body)

    transport = AgentHttpsTransport(_cfg(tmp_path), http_transport=httpx.MockTransport(_handler))

    first = await transport.flush_buffer_once(buf)
    assert first.kind == "TRANSIENT_ERROR"
    assert buf.pending_count() == 2
    assert buf.quarantined_count() == 0

    second = await transport.flush_buffer_once(buf)
    assert second.kind == "QUARANTINED"
    assert second.status_code == status_code
    assert second.quarantine_reason == expected_reason
    assert buf.pending_count() == 0
    assert buf.quarantined_count() == 1
    assert buf.dropped_count() == 0  # Quarantined records are preserved, not dropped

    # Confirm no infinite retry loop: subsequent flush sees EMPTY active queue
    third = await transport.flush_buffer_once(buf)
    assert third.kind == "EMPTY"
    assert attempts["n"] == 2

    # Restart persistence check
    buf.close()
    reopened = OfflineRingBuffer(db_path)
    reopened.open()
    quarantined = reopened.list_quarantined_batches()
    assert len(quarantined) == 1
    q = quarantined[0]
    assert q.batch_id == orig_batch_id
    assert q.sequence_numbers == (1, 2)
    assert q.record_count == 2
    assert q.http_status_code == status_code
    assert q.quarantine_reason == expected_reason
    assert q.retry_count == 2
    assert q.original_created_at
    assert q.quarantined_at_utc
    assert len(q.records) == 2

    await transport.close()
    reopened.close()


async def test_area_a_409_unambiguous_already_committed_vs_genuine_conflict(
    tmp_path: Path,
) -> None:
    db_path = tmp_path / "q_409.db"
    buf = OfflineRingBuffer(db_path)
    buf.open()

    # Case 1: Unambiguous 409 ALREADY_COMMITTED matching sent batch_id -> ACCEPTED
    buf.enqueue(_rec(10), dedupe_key="dup-1")
    buf.enqueue(_rec(11), dedupe_key="dup-2")

    def _already_committed(req: httpx.Request) -> httpx.Response:
        sent = json.loads(req.read().decode("utf-8"))
        return httpx.Response(
            409,
            json={
                "status": "ALREADY_COMMITTED",
                "batch_id": sent["batch_id"],
                "message": "Batch already committed",
            },
        )

    t1 = AgentHttpsTransport(_cfg(tmp_path), http_transport=httpx.MockTransport(_already_committed))
    r1 = await t1.flush_buffer_once(buf)
    assert r1.kind == "ACCEPTED"
    assert r1.status_code == 409
    assert r1.deduplicated_count == 2
    assert buf.pending_count() == 0
    assert buf.quarantined_count() == 0
    await t1.close()

    # Case 2: Genuine 409 conflict (no already_committed confirmation) -> QUARANTINED
    buf.enqueue(_rec(12), dedupe_key="conflict-1")

    def _genuine_conflict(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            409,
            json={"error": {"code": "STATE_CONFLICT", "message": "Session closed conflict"}},
        )

    t2 = AgentHttpsTransport(_cfg(tmp_path), http_transport=httpx.MockTransport(_genuine_conflict))
    r2 = await t2.flush_buffer_once(buf)
    assert r2.kind == "QUARANTINED"
    assert r2.status_code == 409
    assert r2.quarantine_reason == "HTTP_409_CONFLICT"
    assert buf.pending_count() == 0
    assert buf.quarantined_count() == 1
    assert buf.dropped_count() == 0
    await t2.close()
    buf.close()


async def test_area_a_error_sanitization_and_operator_requeue_recovery(tmp_path: Path) -> None:
    # Verify sanitizer strips raw token, Bearer header, password, and secret fields
    dirty = (
        f"Rejected Authorization: Bearer {AUDIT_CRED} "
        f"token={AUDIT_CRED} password=SuperSecret123 secret=xyz999"
    )
    sanitized = sanitize_error_summary(dirty, secrets=(AUDIT_CRED,))
    assert AUDIT_CRED not in sanitized
    assert "SuperSecret123" not in sanitized
    assert "xyz999" not in sanitized
    assert "[REDACTED]" in sanitized

    db_path = tmp_path / "q_recover.db"
    buf = OfflineRingBuffer(db_path)
    buf.open()
    buf.enqueue(_rec(21), dedupe_key="rec-21")

    mode = {"fail": True}

    def _handler(_req: httpx.Request) -> httpx.Response:
        if mode["fail"]:
            return httpx.Response(
                422,
                json={"error": {"message": f"Invalid field for Bearer {AUDIT_CRED}"}},
            )
        return httpx.Response(
            202,
            json={"batch_id": "ok", "accepted_count": 1, "deduplicated_count": 0},
        )

    transport = AgentHttpsTransport(_cfg(tmp_path), http_transport=httpx.MockTransport(_handler))
    r_fail = await transport.flush_buffer_once(buf)
    assert r_fail.kind == "QUARANTINED"
    q_list = buf.list_quarantined_batches()
    assert len(q_list) == 1
    assert AUDIT_CRED not in q_list[0].error_summary

    # Operator recovers batch via requeue_quarantined_batch after fixing backend issue
    mode["fail"] = False
    assert buf.requeue_quarantined_batch(q_list[0].batch_id) is True
    assert buf.quarantined_count() == 0
    assert buf.pending_count() == 1

    r_ok = await transport.flush_buffer_once(buf)
    assert r_ok.kind == "ACCEPTED"
    assert r_ok.accepted_count == 1
    assert buf.pending_count() == 0

    await transport.close()
    buf.close()


# ==============================================================================
# VERIFICATION AREA B — SQLITE WAL CAPACITY, CHECKPOINTING, FIFO & RECOVERY
# ==============================================================================


def test_area_b_combined_storage_accounting_and_sustained_wal_bounds(tmp_path: Path) -> None:
    db_path = tmp_path / "wal_bounds.db"
    max_bytes = 256 * 1024  # 256 KiB tight test ceiling
    buf = OfflineRingBuffer(db_path, max_bytes=max_bytes, max_age_seconds=3600)
    buf.open()

    # Sustained inserts totaling ~900 KiB of payload (nearly 4x max_bytes)
    pad = "A" * 4000
    for i in range(220):
        buf.enqueue(_rec(i, pad=pad), dedupe_key=f"sustained-{i}")

    usage = buf.storage_usage()
    # Exact physical accounting matches sum of .db + -wal + -shm on disk
    actual_sum = sum(
        (Path(f"{db_path}{s}").stat().st_size if Path(f"{db_path}{s}").exists() else 0)
        for s in ("", "-wal", "-shm")
    )
    assert usage.total_disk_bytes == actual_sum
    assert usage.queue_payload_bytes <= max_bytes
    assert usage.wal_bytes <= max_bytes  # WAL did not grow unboundedly
    assert buf.dropped_count() > 0

    # Verify FIFO ordering: oldest samples evicted, newest sample retained
    batch = buf.peek_batch(max_records=200)
    assert batch is not None
    idxs = [int(r["probe_details"]["sample_idx"]) for r in batch.records]
    assert idxs == sorted(idxs)
    assert idxs[0] > 0  # oldest were evicted
    assert 219 in idxs  # newest retained

    # Checkpoint + restart preserves remaining rows and truncates WAL
    buf.checkpoint("TRUNCATE")
    assert buf.storage_usage().wal_bytes == 0
    pending_before = buf.pending_count()
    dropped_before = buf.dropped_count()
    buf.close()

    reopened = OfflineRingBuffer(db_path, max_bytes=max_bytes, max_age_seconds=3600)
    reopened.open()
    assert reopened.verify_integrity() is True
    assert reopened.pending_count() == pending_before
    assert reopened.dropped_count() == dropped_before
    assert reopened.storage_usage().wal_bytes <= 8192
    reopened.close()


def test_area_b_24h_expiry_restart_and_quarantine_isolation(tmp_path: Path) -> None:
    db_path = tmp_path / "expiry_iso.db"
    buf = OfflineRingBuffer(db_path, max_bytes=128 * 1024, max_age_seconds=24 * 3600)
    buf.open()

    base_epoch = time.time()
    # Quarantine a batch first so we prove FIFO & 24h expiry NEVER delete quarantined telemetry
    buf.enqueue(_rec(1), dedupe_key="q-1", now_epoch=base_epoch)
    peeked = buf.peek_batch(max_records=10)
    assert peeked is not None
    buf.quarantine_batch(
        peeked.batch_id,
        http_status_code=422,
        error_summary="validation error",
        quarantine_reason="HTTP_422_VALIDATION_ERROR",
        retry_count=1,
    )
    assert buf.quarantined_count() == 1

    # Enqueue an old record (>24h) and a fresh record (<24h)
    buf.enqueue(_rec(2), dedupe_key="old-1", now_epoch=base_epoch)
    buf.enqueue(_rec(3), dedupe_key="fresh-1", now_epoch=base_epoch + (23 * 3600))
    buf.close()

    # Reopen after simulated restart and advance clock past 24h from base_epoch
    reopened = OfflineRingBuffer(db_path, max_bytes=128 * 1024, max_age_seconds=24 * 3600)
    reopened.open()
    pruned = reopened.prune_expired(now_epoch=base_epoch + (24 * 3600) + 60)
    assert pruned == 1
    assert reopened.pending_count() == 1
    assert reopened.dropped_count() == 1
    assert reopened.quarantined_count() == 1  # Quarantined batch untouched by expiry!

    # Now flood queue to trigger FIFO eviction and confirm quarantine still untouched
    pad = "B" * 4000
    for i in range(60):
        reopened.enqueue(
            _rec(100 + i, pad=pad),
            dedupe_key=f"flood-{i}",
            now_epoch=base_epoch + (24 * 3600) + 120 + i,
        )
    assert reopened.quarantined_count() == 1
    assert reopened.dropped_count() > 1
    assert reopened.verify_integrity() is True
    reopened.close()


def test_area_b_disk_full_recovery_restart_and_concurrency(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "diskfull_recovery.db"
    buf = OfflineRingBuffer(db_path)
    buf.open()

    for i in range(8):
        assert buf.enqueue(_rec(i), dedupe_key=f"pre-{i}") is True

    real_conn = buf._require_conn()
    injected = {"triggered": False}

    class _OnceFullConn:
        def execute(self, sql: str, params: Any = ()) -> Any:
            if "INSERT OR IGNORE INTO telemetry_queue" in sql and not injected["triggered"]:
                injected["triggered"] = True
                raise sqlite3.OperationalError("database or disk is full")
            return real_conn.execute(sql, params)

    monkeypatch.setattr(buf, "_conn", _OnceFullConn())
    # First attempt hits SQLITE_FULL -> triggers emergency 25% FIFO eviction + retry -> succeeds!
    assert buf.enqueue(_rec(99), dedupe_key="after-full") is True
    monkeypatch.setattr(buf, "_conn", real_conn)
    assert buf.dropped_count() >= 2  # 25% of 8 rows = 2 rows evicted
    assert buf.verify_integrity() is True

    # Restart and verify no discarded/duplicate records reappear, and new samples enqueue cleanly
    pending_before = buf.pending_count()
    dropped_before = buf.dropped_count()
    buf.close()

    reopened = OfflineRingBuffer(db_path)
    reopened.open()
    assert reopened.verify_integrity() is True
    assert reopened.pending_count() == pending_before
    assert reopened.dropped_count() == dropped_before
    assert reopened.enqueue(_rec(100), dedupe_key="post-restart") is True

    # Concurrent multi-threaded enqueue safety (proves RLock prevents transaction collisions)
    def _worker(tid: int) -> int:
        inserted = 0
        for j in range(10):
            if reopened.enqueue(_rec(tid * 100 + j), dedupe_key=f"conc-{tid}-{j}"):
                inserted += 1
        return inserted

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(_worker, range(4)))
    assert sum(results) == 40
    assert reopened.verify_integrity() is True
    reopened.close()
