"""Local SQLite WAL-backed offline ring buffer for the NetPhantom Agent (Milestone 4.4).

Strictly local to the monitoring host (NP-ARCH-07 §5). The central NetPhantom backend
continues using PostgreSQL exclusively.

Guarantees:
- WAL journal mode with startup integrity check (PRAGMA quick_check).
- Bounded 50 MB max disk budget and 24-hour max retention with FIFO eviction.
- Stable batch_id + sequence_no persisted atomically prior to HTTP upload for exact
  idempotent replay if the server accepts a batch but the response is lost.
- Graceful disk-full (SQLITE_FULL) handling with emergency FIFO eviction.
- Safe local file permissions and clean WAL checkpoint on shutdown.
"""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import sys
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS telemetry_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dedupe_key TEXT UNIQUE,
    batch_id TEXT,
    sequence_no INTEGER,
    recorded_at TEXT NOT NULL,
    enqueued_at_epoch REAL NOT NULL,
    payload_json TEXT NOT NULL,
    payload_bytes INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_queue_batch_seq
    ON telemetry_queue (batch_id, sequence_no);

CREATE INDEX IF NOT EXISTS idx_queue_enqueued
    ON telemetry_queue (enqueued_at_epoch);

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


class OfflineRingBuffer:
    """Persistent, bounded SQLite WAL ring buffer for REAL_AGENT telemetry records."""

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
        self._logger = logger or logging.getLogger("netphantom_agent.buffer")
        self._conn: sqlite3.Connection | None = None

    @property
    def db_path(self) -> Path:
        return self._db_path

    def open(self) -> None:
        """Open SQLite WAL database, verify integrity, and enforce local file permissions."""
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._connect_and_verify()
        self._apply_safe_permissions()

    def _connect_and_verify(self) -> None:
        conn: sqlite3.Connection | None = None
        try:
            conn = sqlite3.connect(
                str(self._db_path),
                timeout=5.0,
                isolation_level=None,
                check_same_thread=False,
            )
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            conn.execute("PRAGMA busy_timeout=5000;")
            conn.execute("PRAGMA temp_store=MEMORY;")

            check_row = conn.execute("PRAGMA quick_check(1);").fetchone()
            if check_row is None or str(check_row[0]).lower() != "ok":
                conn.close()
                conn = None
                raise sqlite3.DatabaseError(f"SQLite integrity check failed: {check_row}")

            conn.executescript(_SCHEMA_SQL)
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
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA synchronous=NORMAL;")
            conn.execute("PRAGMA busy_timeout=5000;")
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
        if sys.platform != "win32" and self._db_path.exists():
            try:
                os.chmod(self._db_path, 0o600)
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
        conn = self._require_conn()
        row = conn.execute(
            "SELECT value FROM buffer_meta WHERE key = 'dropped_count';"
        ).fetchone()
        return int(row[0]) if row else 0

    def pending_count(self) -> int:
        conn = self._require_conn()
        row = conn.execute("SELECT COUNT(*) FROM telemetry_queue;").fetchone()
        return int(row[0]) if row else 0

    def total_disk_bytes(self) -> int:
        total = 0
        for suffix in ("", "-wal", "-shm"):
            p = Path(f"{self._db_path}{suffix}")
            if p.exists():
                try:
                    total += p.stat().st_size
                except OSError:
                    continue
        return total

    def total_payload_bytes(self) -> int:
        conn = self._require_conn()
        row = conn.execute(
            "SELECT COALESCE(SUM(payload_bytes), 0) FROM telemetry_queue;"
        ).fetchone()
        return int(row[0]) if row else 0

    def prune_expired(self, *, now_epoch: float | None = None) -> int:
        """Evict queued records older than max_age_seconds (default 24 hours)."""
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

    def _evict_for_space(self, conn: sqlite3.Connection, incoming_bytes: int) -> int:
        """FIFO-evict oldest records until disk & payload budgets can fit incoming_bytes."""
        evicted_total = 0
        # Enforce both logical payload budget (so tests with small max_bytes work deterministically)
        # and actual on-disk SQLite + WAL footprint.
        while True:
            payload_sum_row = conn.execute(
                "SELECT COALESCE(SUM(payload_bytes), 0) FROM telemetry_queue;"
            ).fetchone()
            payload_sum = int(payload_sum_row[0]) if payload_sum_row else 0
            disk_bytes = self.total_disk_bytes()
            over_payload = (payload_sum + incoming_bytes) > self._max_bytes
            over_disk = (disk_bytes + incoming_bytes) > self._max_bytes
            if not (over_payload or over_disk):
                break

            cur = conn.execute(
                """
                DELETE FROM telemetry_queue
                WHERE id IN (
                    SELECT id FROM telemetry_queue ORDER BY id ASC LIMIT 25
                );
                """
            )
            removed = max(cur.rowcount, 0)
            if removed == 0:
                break
            evicted_total += removed

        if evicted_total > 0:
            self._increment_dropped(conn, evicted_total)
        return evicted_total

    def enqueue(
        self,
        record: dict[str, Any],
        *,
        dedupe_key: str | None = None,
        now_epoch: float | None = None,
    ) -> bool:
        """Atomically enqueue a REAL_AGENT telemetry record with FIFO & disk-full protection."""
        conn = self._require_conn()
        payload_json = json.dumps(record, separators=(",", ":"), sort_keys=True)
        payload_bytes = len(payload_json.encode("utf-8"))
        recorded_at = str(record.get("recorded_at") or datetime.now(UTC).isoformat())
        enqueued_at = time.time() if now_epoch is None else now_epoch

        self.prune_expired(now_epoch=enqueued_at)

        for attempt in range(2):
            conn.execute("BEGIN IMMEDIATE;")
            try:
                self._evict_for_space(conn, payload_bytes)
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO telemetry_queue (
                        dedupe_key, batch_id, sequence_no, recorded_at,
                        enqueued_at_epoch, payload_json, payload_bytes
                    ) VALUES (?, NULL, NULL, ?, ?, ?, ?);
                    """,
                    (dedupe_key, recorded_at, enqueued_at, payload_json, payload_bytes),
                )
                conn.execute("COMMIT;")
                return cur.rowcount > 0
            except sqlite3.OperationalError as exc:
                conn.execute("ROLLBACK;")
                msg = str(exc).lower()
                if "full" in msg or "disk" in msg or "i/o" in msg:
                    if attempt == 0:
                        self._emergency_evict_quarter(conn)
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

        conn = self._require_conn()
        self.prune_expired()

        conn.execute("BEGIN IMMEDIATE;")
        try:
            # 1. If a previously attempted batch is still unacknowledged, replay exact batch_id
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
                    SELECT id, sequence_no, payload_json
                    FROM telemetry_queue
                    WHERE batch_id = ?
                    ORDER BY sequence_no ASC, id ASC;
                    """,
                    (batch_id_str,),
                ).fetchall()
                conn.execute("COMMIT;")
                records: list[dict[str, Any]] = []
                row_ids: list[int] = []
                for row_id, seq_no, payload_json in rows:
                    rec = dict(json.loads(payload_json))
                    rec["sequence_no"] = int(seq_no)
                    records.append(rec)
                    row_ids.append(int(row_id))
                return QueuedTelemetryBatch(
                    batch_id=UUID(batch_id_str),
                    records=records,
                    row_ids=tuple(row_ids),
                )

            # 2. Atomically stamp a new stable batch_id + sequence_no onto up to max_records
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
            )
        except Exception:
            conn.execute("ROLLBACK;")
            raise

    def acknowledge_batch(self, batch_id: UUID) -> int:
        """Atomically remove all queued records for a confirmed batch_id after HTTP 202."""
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

    def close(self) -> None:
        """Checkpoint WAL cleanly and close SQLite connection."""
        if self._conn is not None:
            try:
                self._conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
            except sqlite3.Error:
                pass
            finally:
                self._conn.close()
                self._conn = None
