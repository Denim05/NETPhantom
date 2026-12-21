"""Local SQLite WAL-backed offline ring buffer for the NetPhantom Agent (Milestone 4.4).

Strictly local to the monitoring host (NP-ARCH-07 §5). The central NetPhantom backend
continues using PostgreSQL exclusively.

Hardened Guarantees:
- Thread-safe (RLock) WAL journal mode with startup integrity check (PRAGMA quick_check).
- Physical combined storage accounting across main .db + -wal + -shm files.
- Controlled WAL checkpointing (PRAGMA wal_checkpoint(TRUNCATE) + journal_size_limit)
  to prevent unbounded WAL growth under sustained writes and reclaim space on eviction.
- Bounded 50 MB max disk budget and 24-hour max retention with transaction-safe FIFO eviction.
- Local dead-letter quarantine table (quarantined_batches) preserving rejected batches
  (HTTP 400/404/409-conflict/422) with sanitized diagnostics, isolated from FIFO eviction.
- Stable batch_id + sequence_no persisted atomically prior to HTTP upload for exact
  idempotent replay if the server accepts a batch but the response is lost.
- Graceful disk-full (SQLITE_FULL) handling with emergency FIFO eviction + WAL checkpoint.
"""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import sys
import threading
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal
from uuid import UUID, uuid4

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS telemetry_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dedupe_key TEXT UNIQUE,
    batch_id TEXT,
    sequence_no INTEGER,
    recorded_at TEXT NOT NULL,
    enqueued_at_epoch REAL NOT NULL,
    retry_count INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    payload_bytes INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_queue_batch_seq
    ON telemetry_queue (batch_id, sequence_no);

CREATE INDEX IF NOT EXISTS idx_queue_enqueued
    ON telemetry_queue (enqueued_at_epoch);

CREATE TABLE IF NOT EXISTS quarantined_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id TEXT NOT NULL UNIQUE,
    sequence_numbers_json TEXT NOT NULL,
    record_count INTEGER NOT NULL,
    original_created_at TEXT NOT NULL,
    http_status_code INTEGER,
    error_summary TEXT NOT NULL,
    quarantine_reason TEXT NOT NULL,
    retry_count INTEGER NOT NULL DEFAULT 1,
    quarantined_at_utc TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    payload_bytes INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quarantine_time
    ON quarantined_batches (quarantined_at_utc);

CREATE TABLE IF NOT EXISTS buffer_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


@dataclass(frozen=True)
class QueuedTelemetryBatch:
    """Stable, idempotent telemetry batch ready for outbound HTTPS delivery."""

    batch_id: UUID
    records: list[dict[str, Any]]
    row_ids: tuple[int, ...]
    retry_count: int = 0


@dataclass(frozen=True)
class QuarantinedBatch:
    """Preserved rejected telemetry batch with sanitized diagnostic metadata."""

    batch_id: UUID
    sequence_numbers: tuple[int, ...]
    record_count: int
    original_created_at: str
    http_status_code: int | None
    error_summary: str
    quarantine_reason: str
    retry_count: int
    quarantined_at_utc: str
    records: list[dict[str, Any]]


@dataclass(frozen=True)
class StorageUsage:
    """Exact physical SQLite storage footprint across .db, -wal, and -shm files."""

    db_bytes: int
    wal_bytes: int
    shm_bytes: int
    total_disk_bytes: int
    queue_payload_bytes: int
    quarantine_payload_bytes: int


class OfflineRingBuffer:
    """Persistent, thread-safe, bounded SQLite WAL ring buffer for REAL_AGENT telemetry."""

    def __init__(
        self,
        db_path: Path,
        *,
        max_bytes: int = 50 * 1024 * 1024,
        max_age_seconds: int = 24 * 3600,
        logger: logging.Logger | None = None,
    ) -> None:
        if max_bytes < 64 * 1024:
            raise ValueError("max_bytes must be at least 65536 bytes.")
        if max_age_seconds < 60:
            raise ValueError("max_age_seconds must be at least 60 seconds.")

        self._db_path = db_path
        self._max_bytes = max_bytes
        self._max_age_seconds = max_age_seconds
        self._wal_watermark_bytes = min(4 * 1024 * 1024, max(32 * 1024, max_bytes // 4))
        self._logger = logger or logging.getLogger("netphantom_agent.buffer")
        self._conn: sqlite3.Connection | None = None
        self._lock = threading.RLock()

    @property
    def db_path(self) -> Path:
        return self._db_path

    @property
    def max_bytes(self) -> int:
        return self._max_bytes

    def open(self) -> None:
        """Open SQLite WAL database, verify integrity, and enforce local file permissions."""
        with self._lock:
            self._db_path.parent.mkdir(parents=True, exist_ok=True)
            self._connect_and_verify()
            self._apply_safe_permissions()

    def _configure_pragmas(self, conn: sqlite3.Connection) -> None:
        conn.execute("PRAGMA auto_vacuum=INCREMENTAL;")
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.execute("PRAGMA wal_autocheckpoint=200;")
        conn.execute(f"PRAGMA journal_size_limit={self._wal_watermark_bytes};")
        conn.execute("PRAGMA temp_store=MEMORY;")

    def _ensure_schema_upgrades(self, conn: sqlite3.Connection) -> None:
        cols = {
            str(row[1])
            for row in conn.execute("PRAGMA table_info(telemetry_queue);").fetchall()
        }
        if "retry_count" not in cols:
            conn.execute(
                "ALTER TABLE telemetry_queue ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;"
            )

    def _connect_and_verify(self) -> None:
        conn: sqlite3.Connection | None = None
        try:
            conn = sqlite3.connect(
                str(self._db_path),
                timeout=5.0,
                isolation_level=None,
                check_same_thread=False,
            )
            self._configure_pragmas(conn)

            check_row = conn.execute("PRAGMA quick_check(1);").fetchone()
            if check_row is None or str(check_row[0]).lower() != "ok":
                conn.close()
                conn = None
                raise sqlite3.DatabaseError(f"SQLite integrity check failed: {check_row}")

            conn.executescript(_SCHEMA_SQL)
            self._ensure_schema_upgrades(conn)
            conn.execute(
                "INSERT OR IGNORE INTO buffer_meta (key, value) VALUES ('dropped_count', '0');"
            )
            self._conn = conn
        except sqlite3.DatabaseError as exc:
            if conn is not None:
                conn.close()
            self._logger.warning(
                "Offline ring buffer integrity failure; quarantining corrupt file and recreating",
                extra={"error": str(exc)},
            )
            self._quarantine_corrupt_db()
            conn = sqlite3.connect(
                str(self._db_path),
                timeout=5.0,
                isolation_level=None,
                check_same_thread=False,
            )
            self._configure_pragmas(conn)
            conn.executescript(_SCHEMA_SQL)
            conn.execute(
                "INSERT OR IGNORE INTO buffer_meta (key, value) VALUES ('dropped_count', '0');"
            )
            self._conn = conn

    def _quarantine_corrupt_db(self) -> None:
        ts = int(time.time())
        for suffix in ("", "-wal", "-shm"):
            target = Path(f"{self._db_path}{suffix}")
            if target.exists():
                backup = Path(f"{self._db_path}.corrupt.{ts}{suffix}")
                try:
                    target.replace(backup)
                except OSError:
                    target.unlink(missing_ok=True)

    def _apply_safe_permissions(self) -> None:
        if sys.platform != "win32":
            for suffix in ("", "-wal", "-shm"):
                target = Path(f"{self._db_path}{suffix}")
                if target.exists():
                    try:
                        os.chmod(target, 0o600)
                    except OSError:
                        pass

    def _require_conn(self) -> sqlite3.Connection:
        if self._conn is None:
            self.open()
        assert self._conn is not None
        return self._conn

    def _increment_dropped(self, conn: sqlite3.Connection, delta: int) -> None:
        if delta <= 0:
            return
        row = conn.execute(
            "SELECT value FROM buffer_meta WHERE key = 'dropped_count';"
        ).fetchone()
        current = int(row[0]) if row else 0
        conn.execute(
            "INSERT OR REPLACE INTO buffer_meta (key, value) VALUES ('dropped_count', ?);",
            (str(current + delta),),
        )

    def dropped_count(self) -> int:
        with self._lock:
            conn = self._require_conn()
            row = conn.execute(
                "SELECT value FROM buffer_meta WHERE key = 'dropped_count';"
            ).fetchone()
            return int(row[0]) if row else 0

    def pending_count(self) -> int:
        with self._lock:
            conn = self._require_conn()
            row = conn.execute("SELECT COUNT(*) FROM telemetry_queue;").fetchone()
            return int(row[0]) if row else 0

    def quarantined_count(self) -> int:
        with self._lock:
            conn = self._require_conn()
            row = conn.execute("SELECT COUNT(*) FROM quarantined_batches;").fetchone()
            return int(row[0]) if row else 0

    def _file_size(self, suffix: str) -> int:
        p = Path(f"{self._db_path}{suffix}")
        if not p.exists():
            return 0
        try:
            return p.stat().st_size
        except OSError:
            return 0

    def storage_usage(self) -> StorageUsage:
        """Measure actual combined physical disk usage across .db, -wal, and -shm files."""
        with self._lock:
            conn = self._require_conn()
            db_bytes = self._file_size("")
            wal_bytes = self._file_size("-wal")
            shm_bytes = self._file_size("-shm")
            q_row = conn.execute(
                "SELECT COALESCE(SUM(payload_bytes), 0) FROM telemetry_queue;"
            ).fetchone()
            quar_row = conn.execute(
                "SELECT COALESCE(SUM(payload_bytes), 0) FROM quarantined_batches;"
            ).fetchone()
            return StorageUsage(
                db_bytes=db_bytes,
                wal_bytes=wal_bytes,
                shm_bytes=shm_bytes,
                total_disk_bytes=db_bytes + wal_bytes + shm_bytes,
                queue_payload_bytes=int(q_row[0]) if q_row else 0,
                quarantine_payload_bytes=int(quar_row[0]) if quar_row else 0,
            )

    def total_disk_bytes(self) -> int:
        return self.storage_usage().total_disk_bytes

    def total_payload_bytes(self) -> int:
        return self.storage_usage().queue_payload_bytes

    def checkpoint(
        self, mode: Literal["PASSIVE", "TRUNCATE"] = "TRUNCATE"
    ) -> tuple[int, int, int]:
        """Run a controlled WAL checkpoint outside any open write transaction."""
        with self._lock:
            conn = self._require_conn()
            try:
                row = conn.execute(f"PRAGMA wal_checkpoint({mode});").fetchone()
                if row is None:
                    return (0, 0, 0)
                return (int(row[0]), int(row[1]), int(row[2]))
            except sqlite3.Error:
                return (1, 0, 0)

    def verify_integrity(self) -> bool:
        """Run PRAGMA quick_check(1) to confirm SQLite database structural integrity."""
        with self._lock:
            conn = self._require_conn()
            row = conn.execute("PRAGMA quick_check(1);").fetchone()
            return row is not None and str(row[0]).lower() == "ok"

    def prune_expired(self, *, now_epoch: float | None = None) -> int:
        """Evict queued records older than max_age_seconds (default 24 hours).

        Quarantined batches are preserved and never deleted by ordinary queue expiry.
        """
        with self._lock:
            conn = self._require_conn()
            cutoff = (time.time() if now_epoch is None else now_epoch) - self._max_age_seconds
            conn.execute("BEGIN IMMEDIATE;")
            try:
                cur = conn.execute(
                    "DELETE FROM telemetry_queue WHERE enqueued_at_epoch < ?;",
                    (cutoff,),
                )
                deleted = max(cur.rowcount, 0)
                self._increment_dropped(conn, deleted)
                conn.execute("COMMIT;")
                return deleted
            except Exception:
                conn.execute("ROLLBACK;")
                raise

    def _reclaim_space_before_insert(self, conn: sqlite3.Connection, incoming_bytes: int) -> int:
        """Reclaim WAL first, then FIFO-evict oldest active queue rows if still over budget.

        Strictly never deletes rows from quarantined_batches.
        """
        usage = self.storage_usage()
        # 1. If WAL alone crossed watermark or combined footprint is over budget, checkpoint first
        if (
            usage.wal_bytes >= self._wal_watermark_bytes
            or (usage.total_disk_bytes + incoming_bytes) > self._max_bytes
        ):
            self.checkpoint("TRUNCATE")
            usage = self.storage_usage()

        # 2. If still over logical payload budget or combined physical disk budget, FIFO-evict
        evicted_total = 0
        for _ in range(20):
            over_payload = (usage.queue_payload_bytes + incoming_bytes) > self._max_bytes
            over_disk = (usage.total_disk_bytes + incoming_bytes) > self._max_bytes
            if not (over_payload or over_disk):
                break

            conn.execute("BEGIN IMMEDIATE;")
            try:
                cur = conn.execute(
                    """
                    DELETE FROM telemetry_queue
                    WHERE id IN (
                        SELECT id FROM telemetry_queue ORDER BY id ASC LIMIT 25
                    );
                    """
                )
                removed = max(cur.rowcount, 0)
                if removed > 0:
                    self._increment_dropped(conn, removed)
                conn.execute("COMMIT;")
            except Exception:
                conn.execute("ROLLBACK;")
                raise

            if removed == 0:
                break
            evicted_total += removed

            # Reclaim freed B-tree pages and truncate WAL outside transaction so disk shrinks
            try:
                conn.execute("PRAGMA incremental_vacuum(64);")
            except sqlite3.Error:
                pass
            self.checkpoint("TRUNCATE")
            usage = self.storage_usage()

        return evicted_total

    def enqueue(
        self,
        record: dict[str, Any],
        *,
        dedupe_key: str | None = None,
        now_epoch: float | None = None,
    ) -> bool:
        """Atomically enqueue a REAL_AGENT telemetry record with WAL & disk-full protection."""
        with self._lock:
            conn = self._require_conn()
            payload_json = json.dumps(record, separators=(",", ":"), sort_keys=True)
            payload_bytes = len(payload_json.encode("utf-8"))
            recorded_at = str(record.get("recorded_at") or datetime.now(UTC).isoformat())
            enqueued_at = time.time() if now_epoch is None else now_epoch

            self.prune_expired(now_epoch=enqueued_at)
            self._reclaim_space_before_insert(conn, payload_bytes)

            for attempt in range(2):
                conn.execute("BEGIN IMMEDIATE;")
                try:
                    cur = conn.execute(
                        """
                        INSERT OR IGNORE INTO telemetry_queue (
                            dedupe_key, batch_id, sequence_no, recorded_at,
                            enqueued_at_epoch, retry_count, payload_json, payload_bytes
                        ) VALUES (?, NULL, NULL, ?, ?, 0, ?, ?);
                        """,
                        (dedupe_key, recorded_at, enqueued_at, payload_json, payload_bytes),
                    )
                    conn.execute("COMMIT;")
                    if self._file_size("-wal") >= self._wal_watermark_bytes:
                        self.checkpoint("TRUNCATE")
                    return cur.rowcount > 0
                except sqlite3.OperationalError as exc:
                    conn.execute("ROLLBACK;")
                    msg = str(exc).lower()
                    if "full" in msg or "disk" in msg or "i/o" in msg:
                        if attempt == 0:
                            self._emergency_evict_quarter(conn)
                            self.checkpoint("TRUNCATE")
                            continue
                        self._logger.warning(
                            "Offline ring buffer disk full; dropping incoming telemetry sample",
                            extra={"error": str(exc)},
                        )
                        try:
                            conn.execute("BEGIN IMMEDIATE;")
                            self._increment_dropped(conn, 1)
                            conn.execute("COMMIT;")
                        except sqlite3.Error:
                            conn.execute("ROLLBACK;")
                        return False
                    raise
                except Exception:
                    conn.execute("ROLLBACK;")
                    raise
            return False

    def _emergency_evict_quarter(self, conn: sqlite3.Connection) -> None:
        try:
            conn.execute("BEGIN IMMEDIATE;")
            total_row = conn.execute("SELECT COUNT(*) FROM telemetry_queue;").fetchone()
            total = int(total_row[0]) if total_row else 0
            evict_n = max(1, total // 4)
            cur = conn.execute(
                """
                DELETE FROM telemetry_queue
                WHERE id IN (
                    SELECT id FROM telemetry_queue ORDER BY id ASC LIMIT ?
                );
                """,
                (evict_n,),
            )
            self._increment_dropped(conn, max(cur.rowcount, 0))
            conn.execute("COMMIT;")
        except sqlite3.Error:
            conn.execute("ROLLBACK;")

    def peek_batch(self, *, max_records: int = 100) -> QueuedTelemetryBatch | None:
        """Return the next stable idempotent batch (reusing any in-flight batch_id first)."""
        if not (1 <= max_records <= 200):
            raise ValueError("max_records must be between 1 and 200.")

        with self._lock:
            conn = self._require_conn()
            self.prune_expired()

            conn.execute("BEGIN IMMEDIATE;")
            try:
                inflight_row = conn.execute(
                    """
                    SELECT batch_id FROM telemetry_queue
                    WHERE batch_id IS NOT NULL
                    ORDER BY id ASC
                    LIMIT 1;
                    """
                ).fetchone()

                if inflight_row is not None:
                    batch_id_str = str(inflight_row[0])
                    rows = conn.execute(
                        """
                        SELECT id, sequence_no, retry_count, payload_json
                        FROM telemetry_queue
                        WHERE batch_id = ?
                        ORDER BY sequence_no ASC, id ASC;
                        """,
                        (batch_id_str,),
                    ).fetchall()
                    conn.execute("COMMIT;")
                    records: list[dict[str, Any]] = []
                    row_ids: list[int] = []
                    max_retry = 0
                    for row_id, seq_no, retry_cnt, payload_json in rows:
                        rec = dict(json.loads(payload_json))
                        rec["sequence_no"] = int(seq_no)
                        records.append(rec)
                        row_ids.append(int(row_id))
                        max_retry = max(max_retry, int(retry_cnt))
                    return QueuedTelemetryBatch(
                        batch_id=UUID(batch_id_str),
                        records=records,
                        row_ids=tuple(row_ids),
                        retry_count=max_retry,
                    )

                raw_rows = conn.execute(
                    """
                    SELECT id, payload_json
                    FROM telemetry_queue
                    WHERE batch_id IS NULL
                    ORDER BY id ASC
                    LIMIT ?;
                    """,
                    (max_records,),
                ).fetchall()

                if not raw_rows:
                    conn.execute("COMMIT;")
                    return None

                new_batch_id = uuid4()
                batch_id_str = str(new_batch_id)
                records = []
                row_ids = []
                for seq_no, (row_id, payload_json) in enumerate(raw_rows, start=1):
                    conn.execute(
                        """
                        UPDATE telemetry_queue
                        SET batch_id = ?, sequence_no = ?
                        WHERE id = ?;
                        """,
                        (batch_id_str, seq_no, int(row_id)),
                    )
                    rec = dict(json.loads(payload_json))
                    rec["sequence_no"] = seq_no
                    records.append(rec)
                    row_ids.append(int(row_id))

                conn.execute("COMMIT;")
                return QueuedTelemetryBatch(
                    batch_id=new_batch_id,
                    records=records,
                    row_ids=tuple(row_ids),
                    retry_count=0,
                )
            except Exception:
                conn.execute("ROLLBACK;")
                raise

    def record_batch_attempt(self, batch_id: UUID) -> int:
        """Atomically increment and return retry_count for an in-flight batch."""
        with self._lock:
            conn = self._require_conn()
            conn.execute("BEGIN IMMEDIATE;")
            try:
                conn.execute(
                    "UPDATE telemetry_queue SET retry_count = retry_count + 1 WHERE batch_id = ?;",
                    (str(batch_id),),
                )
                row = conn.execute(
                    "SELECT COALESCE(MAX(retry_count), 1) FROM telemetry_queue WHERE batch_id = ?;",
                    (str(batch_id),),
                ).fetchone()
                conn.execute("COMMIT;")
                return int(row[0]) if row else 1
            except Exception:
                conn.execute("ROLLBACK;")
                raise

    def acknowledge_batch(self, batch_id: UUID) -> int:
        """Atomically remove all queued records for a confirmed batch_id after HTTP 202."""
        with self._lock:
            conn = self._require_conn()
            conn.execute("BEGIN IMMEDIATE;")
            try:
                cur = conn.execute(
                    "DELETE FROM telemetry_queue WHERE batch_id = ?;",
                    (str(batch_id),),
                )
                deleted = max(cur.rowcount, 0)
                conn.execute("COMMIT;")
                return deleted
            except Exception:
                conn.execute("ROLLBACK;")
                raise

    def quarantine_batch(
        self,
        batch_id: UUID,
        *,
        http_status_code: int | None,
        error_summary: str,
        quarantine_reason: str,
        retry_count: int = 1,
    ) -> QuarantinedBatch | None:
        """Atomically move a rejected batch to local quarantine without deleting telemetry.

        Preserves original batch_id, sequence numbers, original creation timestamp,
        sanitized error diagnostics, and full record payloads for operator inspection.
        Does NOT increment dropped_count because records are preserved, not discarded.
        """
        with self._lock:
            conn = self._require_conn()
            batch_id_str = str(batch_id)
            quarantined_at = datetime.now(UTC).isoformat()

            conn.execute("BEGIN IMMEDIATE;")
            try:
                rows = conn.execute(
                    """
                    SELECT sequence_no, recorded_at, payload_json
                    FROM telemetry_queue
                    WHERE batch_id = ?
                    ORDER BY sequence_no ASC, id ASC;
                    """,
                    (batch_id_str,),
                ).fetchall()
                if not rows:
                    conn.execute("COMMIT;")
                    return None

                seq_numbers: list[int] = []
                records: list[dict[str, Any]] = []
                original_created_at = str(rows[0][1])
                for seq_no, _recorded_at, payload_json in rows:
                    seq_int = int(seq_no)
                    seq_numbers.append(seq_int)
                    rec = dict(json.loads(payload_json))
                    rec["sequence_no"] = seq_int
                    records.append(rec)

                serialized_records = json.dumps(records, separators=(",", ":"), sort_keys=True)
                payload_bytes = len(serialized_records.encode("utf-8"))
                seq_json = json.dumps(seq_numbers)

                conn.execute(
                    """
                    INSERT OR REPLACE INTO quarantined_batches (
                        batch_id, sequence_numbers_json, record_count, original_created_at,
                        http_status_code, error_summary, quarantine_reason, retry_count,
                        quarantined_at_utc, payload_json, payload_bytes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        batch_id_str,
                        seq_json,
                        len(records),
                        original_created_at,
                        http_status_code,
                        error_summary,
                        quarantine_reason,
                        max(retry_count, 1),
                        quarantined_at,
                        serialized_records,
                        payload_bytes,
                    ),
                )
                conn.execute(
                    "DELETE FROM telemetry_queue WHERE batch_id = ?;",
                    (batch_id_str,),
                )
                conn.execute("COMMIT;")
                return QuarantinedBatch(
                    batch_id=batch_id,
                    sequence_numbers=tuple(seq_numbers),
                    record_count=len(records),
                    original_created_at=original_created_at,
                    http_status_code=http_status_code,
                    error_summary=error_summary,
                    quarantine_reason=quarantine_reason,
                    retry_count=max(retry_count, 1),
                    quarantined_at_utc=quarantined_at,
                    records=records,
                )
            except Exception:
                conn.execute("ROLLBACK;")
                raise

    def list_quarantined_batches(self, *, limit: int = 50) -> list[QuarantinedBatch]:
        """Return quarantined batches with full diagnostic metadata for operator inspection."""
        with self._lock:
            conn = self._require_conn()
            rows = conn.execute(
                """
                SELECT batch_id, sequence_numbers_json, record_count, original_created_at,
                       http_status_code, error_summary, quarantine_reason, retry_count,
                       quarantined_at_utc, payload_json
                FROM quarantined_batches
                ORDER BY id ASC
                LIMIT ?;
                """,
                (limit,),
            ).fetchall()
            results: list[QuarantinedBatch] = []
            for row in rows:
                results.append(
                    QuarantinedBatch(
                        batch_id=UUID(str(row[0])),
                        sequence_numbers=tuple(int(x) for x in json.loads(str(row[1]))),
                        record_count=int(row[2]),
                        original_created_at=str(row[3]),
                        http_status_code=int(row[4]) if row[4] is not None else None,
                        error_summary=str(row[5]),
                        quarantine_reason=str(row[6]),
                        retry_count=int(row[7]),
                        quarantined_at_utc=str(row[8]),
                        records=list(json.loads(str(row[9]))),
                    )
                )
            return results

    def requeue_quarantined_batch(self, batch_id: UUID) -> bool:
        """Operator recovery action: move a quarantined batch back into the active queue."""
        with self._lock:
            conn = self._require_conn()
            batch_id_str = str(batch_id)
            now_epoch = time.time()
            conn.execute("BEGIN IMMEDIATE;")
            try:
                row = conn.execute(
                    """
                    SELECT payload_json FROM quarantined_batches WHERE batch_id = ?;
                    """,
                    (batch_id_str,),
                ).fetchone()
                if row is None:
                    conn.execute("COMMIT;")
                    return False

                records: list[dict[str, Any]] = list(json.loads(str(row[0])))
                for rec in records:
                    seq_no = int(rec.get("sequence_no", 1))
                    recorded_at = str(rec.get("recorded_at") or datetime.now(UTC).isoformat())
                    payload_json = json.dumps(rec, separators=(",", ":"), sort_keys=True)
                    payload_bytes = len(payload_json.encode("utf-8"))
                    conn.execute(
                        """
                        INSERT INTO telemetry_queue (
                            dedupe_key, batch_id, sequence_no, recorded_at,
                            enqueued_at_epoch, retry_count, payload_json, payload_bytes
                        ) VALUES (NULL, ?, ?, ?, ?, 0, ?, ?);
                        """,
                        (
                            batch_id_str,
                            seq_no,
                            recorded_at,
                            now_epoch,
                            payload_json,
                            payload_bytes,
                        ),
                    )
                conn.execute(
                    "DELETE FROM quarantined_batches WHERE batch_id = ?;",
                    (batch_id_str,),
                )
                conn.execute("COMMIT;")
                return True
            except Exception:
                conn.execute("ROLLBACK;")
                raise

    def close(self) -> None:
        """Checkpoint WAL cleanly and close SQLite connection."""
        with self._lock:
            if self._conn is not None:
                try:
                    self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
                except sqlite3.Error:
                    pass
                finally:
                    self._conn.close()
                    self._conn = None
