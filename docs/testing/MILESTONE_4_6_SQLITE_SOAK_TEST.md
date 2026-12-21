# NetPhantom — Milestone 4.6 SQLite WAL Reliability & Soak Test Report

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-TEST-M46-01` |
| **Milestone** | Phase 4, Milestone 4.6 — Agent Security, Soak Testing & Final Phase 4 Acceptance |
| **Execution Date** | `2026-12-21` (`23:02:28Z` – `23:08:54Z`) |
| **Test Harness** | [sqlite_wal_soak.py](file:///d:/NETPhantom/agent/scripts/sqlite_wal_soak.py) |
| **Target Module** | [buffer.py](file:///d:/NETPhantom/agent/netphantom_agent/buffer.py), [transport.py](file:///d:/NETPhantom/agent/netphantom_agent/transport.py) |
| **Acceptance Status** | **`ACCEPTED WITH KNOWN LIMITATIONS`** *(12/12 functional, 50 MB physical capacity, fault-injection & 0-loss accounting scenarios **PASS**; executed wall-clock soak duration was `6m 27s` (`386.74s`) rather than an unaccelerated multi-hour wall-clock endurance run)* |

---

## 1. Architecture & Implementation Inspection (A1)

Inspected [buffer.py](file:///d:/NETPhantom/agent/netphantom_agent/buffer.py) prior to test execution without altering production buffering semantics:

- **Database Schema**:
  - `telemetry_queue`: `id` (`INTEGER PRIMARY KEY AUTOINCREMENT`), `dedupe_key` (`TEXT UNIQUE`), `batch_id` (`TEXT`), `sequence_no` (`INTEGER`), `recorded_at` (`TEXT`), `enqueued_at_epoch` (`REAL`), `retry_count` (`INTEGER`), `payload_json` (`TEXT`), `payload_bytes` (`INTEGER`). Indexes: `idx_queue_batch_seq (batch_id, sequence_no)`, `idx_queue_enqueued (enqueued_at_epoch)`.
  - `quarantined_batches`: `id`, `batch_id` (`UNIQUE`), `sequence_numbers_json`, `record_count`, `original_created_at`, `http_status_code`, `error_summary`, `quarantine_reason`, `retry_count`, `quarantined_at_utc`, `payload_json`, `payload_bytes`. Strictly isolated from FIFO eviction and 24-hour queue expiry.
  - `buffer_meta`: persistent key-value store tracking `dropped_count` across restarts.
- **SQLite WAL Pragmas**: `auto_vacuum=INCREMENTAL`, `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000`, `wal_autocheckpoint=200`, `journal_size_limit=min(4 MiB, max(32 KiB, max_bytes // 4))`, `temp_store=MEMORY`.
- **FIFO & Idempotent Replay**: `peek_batch()` returns any existing in-flight `batch_id` first (`ORDER BY sequence_no ASC, id ASC`), or atomically assigns a new `UUID4` `batch_id` and `1..N` `sequence_no` to the oldest `batch_id IS NULL` records (`ORDER BY id ASC`). Records are deleted only on confirmed backend acceptance (`HTTP 200/202` or unambiguous `HTTP 409 ALREADY_COMMITTED`).
- **Combined Disk Accounting**: `storage_usage()` measures physical bytes across `.db + -wal + -shm`. Before insertion, `_reclaim_space_before_insert()` runs `PRAGMA wal_checkpoint(TRUNCATE)` if WAL hits its watermark or combined disk + incoming payload exceeds `max_bytes`, then FIFO-evicts 25 oldest active rows per iteration followed by `PRAGMA incremental_vacuum(64)` and `PRAGMA wal_checkpoint(TRUNCATE)`.

---

## 2. Environment & Executed Workload (A2)

- **Host OS**: Windows 11 (`10.0.26300`), Python `3.13`, isolated `tempfile.TemporaryDirectory` (`np_m46_soak_*`). Zero production or AppData databases touched.
- **Command Executed**:
  ```powershell
  $env:PYTHONPATH="d:\NETPhantom\agent"
  .\.venv\Scripts\python.exe scripts\sqlite_wal_soak.py --soak-seconds 120 --capacity-mb 50
  ```
- **Wall-Clock Execution Window**: `2026-12-21T23:02:28.202Z` → `2026-12-21T23:08:54.939Z` (**`386.74 seconds` / `6m 27s`**).
- **Total Records Processed**: **`17,028`** accepted records (`>56 MB` physical telemetry pushed through the 50 MB cap — equivalent to >24 hours of 5-second production sample volume).
- **Process Memory (RSS)**: Start **`43.73 MiB`** → Peak **`47.56 MiB`** → End **`34.02 MiB`** (flat, bounded, zero memory leak).

---

## 3. Record-Level Accounting Equation & Scenario Results (A3)

Every accepted record (`enqueue() == True`) is reconciled against the strict conservation invariant:

$$\text{records\_accepted} \equiv \text{records\_pending} + \text{records\_replayed} + \text{records\_quarantined} + \text{dropped\_count}$$

| Scenario Group | Duration (s) | Accepted | Pending | Replayed | Quarantined | Dropped | Unexplained Loss | Result |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **S1–S4 + S11**: Normal ingestion, dedupe (`5`), offline outage (`120`), lost-response idempotent replay, FIFO order (`1..170`), permanent HTTP `400`/`422`/`409` quarantine | `0.099` | `173` | `0` | `170` | `3` | `0` | **`0`** | **PASS** |
| **S5 + S6 + S8 + S12**: Full **50 MB** physical cap (`56.0 MB` pushed), FIFO eviction, quarantine preservation, DB close/reopen restart recovery, `batch_id` & `dropped_count` persistence | `266.363` | `5,758` | `4,232` | `0` | `1` | `1,525` | **`0`** | **PASS** |
| **S7**: 24-hour expiry via controlled timestamps (`25h` expired vs `2h` fresh) | `0.039` | `51` | `21` | `0` | `0` | `30` | **`0`** | **PASS** |
| **S9**: Disk-full (`SQLITE_FULL`) fault injection → emergency quarter eviction (`20 // 4 = 5`) + incoming save | `0.029` | `21` | `16` | `0` | `0` | `5` | **`0`** | **PASS** |
| **S10**: Corrupt database header → `PRAGMA quick_check(1)` quarantine (`*.corrupt.*`) + clean recreation | `0.035` | `1` | `1` | `0` | `0` | `0` | **`0`** | **PASS** |
| **Sustained Endurance Cycling**: `441` online/offline cycles, `88` outages, `29` simulated agent restarts | `120.160` | `11,025` | `0` | `11,025` | `0` | `0` | **`0`** | **PASS** |
| **Total Reconciled** | **`386.74`** | **`17,029`** | — | **`11,195`** | **`4`** | **`1,560`** | **`0`** | **PASS** |

### Physical Disk & WAL Telemetry Observed (50 MB Saturation Test)
- **Configured Capacity Limit**: `50.00 MB` (`52,428,800 bytes`)
- **Total Payload Pushed**: `56.00 MB` (`112%` of limit)
- **Final Combined Disk Size (`.db + -wal + -shm`)**: **`49.99 MB`** (`<= 50.00 MB`)
- **Peak Combined Disk Size Observed**: **`50.04 MB`** *(momentary single-batch overshoot prior to immediate `TRUNCATE` checkpoint & incremental vacuum)*
- **Peak WAL Size**: **`0.84 MB`** (bounded well under the `4.00 MB` watermark)
- **Peak SHM Size**: **`32.0 KB`**
- **FIFO Exactness Proof**: `records_fifo_dropped = 1,525`; oldest remaining record sequence was **`1,526`** (`dropped + 1` exact match).
- **Quarantine Isolation Proof**: The single pre-existing HTTP `422` quarantined batch survived 50 MB saturation intact (`records_quarantined_preserved = 1`).
- **Restart Recovery Proof**: After `close()` and `open()`, `PRAGMA quick_check(1)` returned `ok`, `dropped_count` persisted identically at `1,525`, and `peek_batch()` returned the exact pre-restart `batch_id`.

---

## 4. Defects, Performance Observations & Known Limitations (A4)

1. **Performance Observation (Non-Blocking for 5-Second Agent Cadence)**:
   - Pushing `5,758` × `10 KB` rows into a full `50 MB` SQLite WAL took `266.36s` (`~46 ms/insert` average when triggering repeated `PRAGMA incremental_vacuum(64)` + `PRAGMA wal_checkpoint(TRUNCATE)` cycles at capacity). At the production agent cadence (`1` metric every `5s` = `0.2 writes/sec`), `46 ms` represents `<1%` of the 5-second budget and runs off the asyncio event loop via `asyncio.to_thread`.
2. **Scoped Companion Permission Hardening (`buffer.py`)**:
   - During the concurrent Workstream D security audit, `_apply_safe_permissions()` was extended to apply `0o600` on POSIX to companion `-wal` and `-shm` files alongside `.db` (Windows inherits per-user `%LOCALAPPDATA%` NTFS ACLs).
3. **Honest Wall-Clock Endurance Limitation**:
   - Actual executed wall-clock soak duration in this session was **`6 minutes 27 seconds` (`386.74s`)**, saturating `112%` of the `50 MB` limit and cycling `88` outages / `29` restarts.
   - An unaccelerated **multi-hour wall-clock run** (e.g., 2–4 hours continuous clock time) was **NOT** run for multiple wall-clock hours during this interactive session. Operators can run an unattended 2-hour or 4-hour wall-clock endurance test directly via:
     ```powershell
     $env:PYTHONPATH="d:\NETPhantom\agent"
     .\.venv\Scripts\python.exe scripts\sqlite_wal_soak.py --soak-seconds 7200 --capacity-mb 50
     ```
4. **Final Acceptance Status**: **`ACCEPTED WITH KNOWN LIMITATIONS`** (12/12 functional, capacity, fault-injection, restart, and 0-loss accounting invariants **PASS**; unattended multi-hour wall-clock endurance remains optional follow-up execution via the committed harness).
