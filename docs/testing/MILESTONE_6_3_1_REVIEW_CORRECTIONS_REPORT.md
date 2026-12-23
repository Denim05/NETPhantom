# NetPhantom — Milestone 6.3.1 Review Corrections Report
## Ingestion Locking, WebSocket Security & Event-Buffer Lifecycle

- **Milestone:** Phase 6 — Milestone 6.3.1 (Independent Review Corrections)
- **Git Baseline:** `main` at `5a8015f9e7319da7a98a208a96c71b90d54dae53` (`HEAD == origin/main`)
- **Database Schema:** `0001_initial_schema (head)` — **ZERO** database migrations added
- **Core Dependencies (`backend/requirements.txt`):** **UNCHANGED** (`ADR-029` preserved)
- **External Infrastructure:** **ZERO** added (no Redis, Kafka, or Celery)
- **Status:** **READY FOR INDEPENDENT ACCEPTANCE** (Uncommitted; Milestone 6.4 not started)

---

## 1. Root Cause & Remediation Summary

### 1.1 `M63-F04` — Ingestion Locking (BLOCKER Resolved)
- **Root Cause:** `IntelligenceService.process_ingested_metrics()` previously performed `upsert_anomaly()` and `resolve_recovered_anomalies()` **before** `_correlate_and_persist_incident()` acquired the `MonitoringSession` `FOR UPDATE` row lock. This violated the canonical parent-to-child lock order (`monitoring_sessions -> anomalies -> incidents -> diagnostic_evidence`), creating a potential deadlock / anomaly-upsert race between concurrent ingestion and explicit `POST /api/v1/diagnostics/analyze` calls on the same session.
- **Correction:**
  - `backend/app/services/intelligence_service.py` (`IntelligenceService.process_ingested_metrics()`): Now acquires `await self._repo.lock_monitoring_session(mon_session.id)` immediately after freshness filtering and **before** any anomaly upsert, recovery update, or incident correlation.
  - Lock is held continuously across the caller's single outer PostgreSQL transaction in both `AgentService.ingest_telemetry()` and `SimulationService._advance_ticks()` (zero nested transactions or premature commits).
  - Canonical lock order strictly preserved across every diagnostic write path: `monitoring_sessions -> anomalies -> incidents -> diagnostic_evidence`.

### 1.2 `M63-F02` — WebSocket Session-Channel Authorization & `real:overview` Audit
- **WebSocket Authorization Parity:** Verified that `/ws/v1/stream` (`backend/app/api/v1/realtime.py:124-160`) invokes the exact same `authorize_channels(principal, raw_channels, owned_agent_ids=owned, accessible_session_ids=accessible_sessions)` function used by HTTP polling (`GET /api/v1/realtime/poll`).
- **Remaining `real:overview` Audit:**
  - `IntelligenceService` publishes **zero** events to `"real:overview"` (100% isolated to `real:session:<uuid>` and `sim:session:<uuid>`).
  - The only remaining `"real:overview"` publishers are pre-existing Milestone 3.3/4.4 `AgentService` events (`agent_service.py:84, 167, 279, 447` for `agent.status` and `telemetry.sample` powering the Overview dashboard for non-demo operators). These were preserved intact to avoid breaking existing Milestone 3.3/4.4 functionality; Demo Sandbox viewers remain blocked (`403`) from `"real:overview"`. Future multi-operator segmentation of `"real:overview"` (e.g., `real:overview:<user_id>`) is documented as a follow-up enhancement.

### 1.3 `M63-F03` — Event-Buffer Lifecycle Hardening
- **Root Cause:** Previously, if `await self._session.commit()` raised an exception, `_pending_events` (in `IntelligenceService`) and `_pending_intel_services` (in `SimulationService`) were not explicitly cleared in an `except:` block.
- **Correction:**
  - `backend/app/services/intelligence_service.py`: Added `_commit_and_flush_events()` (`try: await self._session.commit() except Exception: self.discard_pending_events(); raise` followed by `self.flush_pending_events()`) and routed `run_detection()`, `run_analysis()`, `update_incident_status()`, and `explain_incident()` through it.
  - `backend/app/services/agent_service.py` (`ingest_telemetry()`): Wrapped `await self._session.commit()` with `except Exception: intel.discard_pending_events(); raise`, flushing only after commit succeeds.
  - `backend/app/services/simulation_service.py` (`_discard_pending_intel_events()`, `get_session_state()`, `control_session()`): Wrapped `await self._session.commit()` with `except Exception: self._discard_pending_intel_events(); raise`, flushing only after commit succeeds.
  - **Best-Effort Delivery & Recovery:** Post-commit `RealtimeEventBus.publish()` failures are caught and logged as structured warnings without failing or rolling back committed PostgreSQL state; frontend clients recover via TanStack Query HTTP GET / polling.

---

## 2. New Regression Tests Added (`backend/tests/test_diagnostics_api_e2e.py`)

| Test Name | Scope & Verified Assertions | Result |
| :--- | :--- | :--- |
| `test_m63_f04_concurrent_ingestion_and_analyze_no_dupes_or_deadlocks` | Fires **2 simultaneous `POST /api/v1/agents/{agent_id}/telemetry` ingestions + 1 explicit `POST /api/v1/diagnostics/analyze`** via `asyncio.gather()` against the same `MonitoringSession`. Verifies all succeed (`202`/`202`/`200`), zero deadlocks, zero `pk_diagnostic_evidence` collisions, and PostgreSQL contains exactly **1** active `REAL_AGENT` incident. | **PASS** |
| `test_m63_f03_failed_commit_discards_buffered_events` | Injects a simulated `RuntimeError` during `db_sess.commit()` inside `_commit_and_flush_events()`. Verifies the error propagates, **0** events are published to `RealtimeEventBus`, and `intel._pending_events` is emptied (`len == 0`) so no stale events leak. | **PASS** |
| `test_m63_f02_websocket_session_channel_authorization` | Exercises live WebSocket `/ws/v1/stream` (`realtime_transport_mode="websocket"`) across 3 actors: Operator A subscribed to own `sim:session:<id>` + `real:session:<id>` (`subscribed`); Operator B denied on Operator A's `sim:session:<id>`, `real:session:<id>`, malformed UUIDs (`sim:session:not-a-uuid`, `real:session:not-a-uuid`), and unknown prefix (`unknown:channel`) (`subscription_denied`); Demo Sandbox denied on Operator A's `real:session:<id>` and `sim:session:<id>` (`subscription_denied`). | **PASS** |

---

## 3. Full Verification Results

| Verification Gate | Command / Scope | Result |
| :--- | :--- | :--- |
| Backend Lint | `ruff check app tests main.py alembic` | **PASS** (0 errors) |
| Backend Strict Typing | `mypy app main.py` | **PASS** (0 issues across 81 source files) |
| Database Migrations | `alembic current` | **PASS** (`0001_initial_schema (head)` — zero migrations) |
| Backend Full PG16 Suite | `pytest -q` (PostgreSQL 16.16 on `127.0.0.1:5434`) | **PASS** (**94/94 passed** in 29.82s, 0 warnings) |
| Diagnostics & Security E2E | `tests/test_diagnostics_api_e2e.py` (13 tests incl. concurrency, WS auth, rollback, ADR-012 AST) | **PASS** (13/13 passed) |
| Frontend TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| Frontend Vitest Suite | `npm test -- --run` (13 test files) | **PASS** (**52/52 passed** in 6.91s) |
| Frontend Production Build | `npm run build` (`tsc --noEmit && vite build`) | **PASS** (built in 8.19s) |
| Local Agent Regression | `ruff check` + `pytest -q` | **PASS** (**54/54 passed** in 7.22s, 0 lint errors) |

---

## 4. Files Changed in Review Corrections
- `backend/app/services/intelligence_service.py` — `process_ingested_metrics()` session `FOR UPDATE` lock + `_commit_and_flush_events()` commit-failure buffer discard
- `backend/app/services/agent_service.py` — Commit-failure `intel.discard_pending_events()` cleanup
- `backend/app/services/simulation_service.py` — `_discard_pending_intel_events()` commit-failure cleanup
- `backend/tests/test_diagnostics_api_e2e.py` — 3 new PG16 concurrency, commit-failure, and WebSocket authorization tests
- `docs/testing/MILESTONE_6_3_1_REVIEW_CORRECTIONS_REPORT.md` — This report

*(Note: Previous review package artifacts `milestone-6.3.1.patch` and `milestone-6.3.1-new-files.zip` in the repo root predate these review corrections and should be regenerated or removed before final commit.)*

---

## 5. Preserved Limitations
- **Gemini Live API Call:** Not exercised against external Google Gemini endpoints (`GEMINI_API_KEY` unset; deterministic fallback verified).
- **256 MiB Zero-Swap ML Profile Gate (`MEM-03`–`MEM-05`):** Outstanding until Milestone 6.4.
- **Confidence Calibration (`ADR-031`):** `confidence_score` remains explicitly flagged `is_calibrated_probability: false`.
- **Embarko External PostgreSQL Connectivity:** Remains `BLOCKED — NOT TESTABLE WITH AVAILABLE ACCESS`.
- **Pre-Existing `real:overview` Agent Events:** Milestone 3.3/4.4 `AgentService` `agent.status` and `telemetry.sample` events still publish to `"real:overview"` for non-demo operators (Demo Sandbox blocked `403`); all Phase 6 diagnostic events are strictly isolated to per-session channels.
