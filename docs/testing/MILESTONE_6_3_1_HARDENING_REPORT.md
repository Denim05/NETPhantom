# NetPhantom — Milestone 6.3.1 Hardening Report
## Integration Reliability, Security & Lifecycle Hardening

- **Milestone:** Phase 6 — Milestone 6.3.1 (Hardening Patch for Independent Audit Findings `M63-F01`–`M63-F07`)
- **Git Baseline:** `main` at `5a8015f9e7319da7a98a208a96c71b90d54dae53` (`HEAD == origin/main`)
- **Database Schema:** `0001_initial_schema (head)` — **ZERO** database migrations added
- **Core Dependencies (`backend/requirements.txt`):** **UNCHANGED** (`ADR-029` preserved)
- **External Infrastructure:** **ZERO** added (no Redis, Kafka, or Celery)
- **Status:** **READY FOR INDEPENDENT RE-VERIFICATION & COMMIT AUTHORIZATION** (Uncommitted; Milestone 6.4 not started)

---

## 1. Before / After Audit Findings Resolution

| Finding | Severity | Before (Audit Finding) | After (Milestone 6.3.1 Remediation) | Regression Proof |
| :--- | :--- | :--- | :--- | :--- |
| **`M63-F01`** | **BLOCKER** | `_deterministic_evidence_id(session_id, key)` caused PostgreSQL `UniqueViolationError` (`pk_diagnostic_evidence`) when opening Incident 2 in a session after resolving Incident 1. | Scoped deterministic UUIDv5 evidence IDs to `incident_id` (`uuid5(NAMESPACE_URL, f"netphantom:evidence:{incident_id}:{key}")`) in `rca_engine.py`, pre-resolving `target_incident_id` in `intelligence_service.py` and passing it into `DiagnosticRepository.upsert_incident_with_evidence()`. | `test_m63_f01_multiple_sequential_incidents_in_same_session_no_pk_collision` (**PASS**) |
| **`M63-F02`** | **BLOCKER** | `authorize_channels()` did not verify session ownership on `sim:session:*` (Operator B received 5 of Operator A's events); `real:session:*` was unregistered (`403`); `REAL_AGENT` events published to shared `"real:overview"`. | Added `"real:session:"` to `ALLOWED_CHANNEL_PREFIXES`; enforced strict UUID syntax + `accessible_session_ids` ownership on BOTH `sim:session:<uuid>` and `real:session:<uuid>` in `event_bus.py` & `api/v1/realtime.py` (HTTP polling & WS); removed cross-operator `"real:overview"` diagnostic publication. | `test_m63_f02_realtime_tenant_isolation_sim_and_real_channels` (**PASS**) |
| **`M63-F03`** | **MAJOR** | `anomaly.detected`, `incident.opened`, and `incident.updated` published to `RealtimeEventBus` **before** `await self._session.commit()`. | Replaced immediate publish calls with request-scoped `_queue_event()` buffer and `flush_pending_events()` called strictly **after** `await self._session.commit()` in `IntelligenceService`, `AgentService`, and `SimulationService`. Post-commit publish errors are logged and swallowed so committed DB state is preserved (clients recover via HTTP GET/polling). | `test_m63_f03_post_commit_publication_rollback_and_publish_failure` (**PASS**) |
| **`M63-F04`** | **MAJOR** | `run_analysis(run_detection_first=True)` committed twice across two transactions; `upsert_incident_with_evidence()` had no row lock against concurrent active-incident creation. | Factored `_run_detection_in_tx()` so `run_analysis()` executes detection + correlation in **one atomic transaction**; added `DiagnosticRepository.lock_monitoring_session()` (`SELECT id FROM monitoring_sessions WHERE id = :sid FOR UPDATE`) enforcing strict parent-to-child lock ordering (`monitoring_sessions -> anomalies -> incidents -> diagnostic_evidence`) to prevent deadlocks and duplicate active incidents. | `test_m63_f04_concurrent_analyze_creates_single_active_incident` (**PASS**) |
| **`M63-F05`** | **MINOR** | `get_cached_explanation()` ignored `generation_mode`, so cached `DETERMINISTIC_FALLBACK` rows could block Gemini upgrade; frontend "Refresh Explanation" omitted `force_refresh: true`. | Added `required_mode` filter to `DiagnosticRepository.get_cached_explanation()` (`GEMINI_GROUNDED` when Gemini is configured, `DETERMINISTIC_FALLBACK` otherwise); updated `PhantomAIPage.tsx` to pass `force_refresh: true` when clicking "Refresh Explanation". | `test_m63_f05_explanation_cache_mode_upgrade_awareness` + frontend `M63-F05/F06` test (**PASS**) |
| **`M63-F06`** | **MINOR** | `PhantomDetectPage`, `PhantomAIPage`, and `DiagnosticHistoryPage` lacked loading skeletons, inline error/retry banners (`403`/`429`/`500`), and pagination controls. | Added loading skeletons (`role="status"`), HTTP status-aware inline error banners (`403`/`409`/`429`/`500`) with safe Retry/Dismiss actions, and wired existing `Pagination` component (`pageSize = 20`, resetting to page 1 on filter change) on `PhantomDetectPage` and `DiagnosticHistoryPage`. | `diagnostics-integration.test.tsx` (5/5 tests **PASS**) |
| **`M63-F07`** | **MINOR** | `PATCH /incidents/{id}/status` allowed arbitrary status transitions (including reopening `RESOLVED`/`DISMISSED`). | Implemented explicit `ALLOWED_INCIDENT_TRANSITIONS` state machine (`OPEN -> {INVESTIGATING, RESOLVED, DISMISSED}`, `INVESTIGATING -> {RESOLVED, DISMISSED}`, `RESOLVED`/`DISMISSED` terminal) returning HTTP `409 Conflict` on invalid transitions after actor authorization. | `test_m63_f07_incident_state_transition_policy` (**PASS**) |

---

## 2. Transaction, Concurrency & Realtime Recovery Design

### Lock Ordering Invariant (Deadlock Prevention)
All write paths touching anomalies or incidents (`run_detection`, `run_analysis`, `_correlate_and_persist_incident`) acquire a row-level PostgreSQL `FOR UPDATE` lock on the parent `monitoring_sessions` row first (`DiagnosticRepository.lock_monitoring_session`), followed by child writes in canonical order:
`monitoring_sessions` -> `anomalies` -> `incidents` -> `diagnostic_evidence`.

### Post-Commit Event Publication & Failure Recovery
- Outbound events are buffered in `IntelligenceService._pending_events` during the transaction.
- On rollback or database exception before commit, `flush_pending_events()` is never invoked (and `discard_pending_events()` clears buffered events), guaranteeing **zero** phantom events.
- If `RealtimeEventBus.publish()` raises after a successful PostgreSQL commit, the exception is caught and logged as a structured warning without failing the HTTP response or rolling back committed data; frontend clients remain consistent via TanStack Query HTTP GET polling (`refetchInterval`).

---

## 3. Full Verification Results

| Verification Gate | Command / Scope | Result |
| :--- | :--- | :--- |
| Backend Lint | `ruff check app tests main.py alembic` | **PASS** (0 errors) |
| Backend Strict Typing | `mypy app main.py` | **PASS** (0 issues across 81 source files) |
| Database Migrations | `alembic current` | **PASS** (`0001_initial_schema (head)` — zero migrations) |
| Backend Full PG16 Suite | `pytest -q` (PostgreSQL 16.16 on `127.0.0.1:5434`) | **PASS** (**91/91 passed** in 31.31s, 0 failures) |
| Diagnostics & Security E2E | `tests/test_diagnostics_api_e2e.py` (10 tests: M6.3 + M63-F01..F07 + ADR-012 AST) | **PASS** (10/10 passed) |
| Frontend TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| Frontend Vitest Suite | `npm test -- --run` (13 test files incl. 5 tests in `diagnostics-integration.test.tsx`) | **PASS** (**52/52 passed** in 7.84s) |
| Frontend Production Build | `npm run build` (`tsc --noEmit && vite build`) | **PASS** (built in 8.16s) |
| Local Agent Regression | `ruff check` + `pytest -q` | **PASS** (**54/54 passed** in 7.60s, 0 lint errors) |

---

## 4. Modified & New Files Summary (Uncommitted)

### Modified Tracked Files (12)
- `backend/app/ai_engine/rca_engine.py` — Incident-scoped UUIDv5 evidence IDs + DNS-only reachability loss refinement
- `backend/app/api/v1/realtime.py` — Session-channel ownership authorization for HTTP polling & WebSockets
- `backend/app/api/v1/router.py` — Mounts `/api/v1/diagnostics`
- `backend/app/realtime/event_bus.py` — `real:session:` prefix + strict UUID & ownership checks on `sim:session:*` and `real:session:*`
- `backend/app/services/agent_service.py` — Live `REAL_AGENT` detection hook + post-commit event flush
- `backend/app/services/simulation_service.py` — Blind tick detection hook + post-commit event flush + `STOP`/`RESET` eviction
- `backend/tests/test_milestone_33_apis.py` — Updated legacy non-UUID `sim:session:demo-1` test to `anomalies:SIMULATED_ENGINE` + explicit assertion that malformed `sim:session:demo-1` is denied
- `frontend/src/lib/api-client.ts` & `frontend/src/lib/types.ts` — Typed `/api/v1/diagnostics/*` API client
- `frontend/src/pages/PhantomDetectPage.tsx`, `PhantomAIPage.tsx`, `DiagnosticHistoryPage.tsx` — Live data, loading/error/retry states, pagination, `force_refresh: true`

### New Untracked Files (8)
- `backend/app/api/v1/diagnostics.py`
- `backend/app/repositories/diagnostic_repo.py`
- `backend/app/schemas/diagnostic.py`
- `backend/app/services/intelligence_service.py`
- `backend/tests/test_diagnostics_api_e2e.py`
- `frontend/src/pages/diagnostics-integration.test.tsx`
- `docs/testing/MILESTONE_6_3_INTEGRATION_REPORT.md`
- `docs/testing/MILESTONE_6_3_FINAL_ACCEPTANCE_AUDIT.md`
- `docs/testing/MILESTONE_6_3_1_HARDENING_REPORT.md`

---

## 5. Preserved Limitations

- **Gemini Live API Call:** Not exercised against external Google Gemini endpoints (`GEMINI_API_KEY` unset; deterministic offline fallback verified).
- **256 MiB Zero-Swap ML Profile Gate (`MEM-03`–`MEM-05`):** Outstanding until Milestone 6.4.
- **Confidence Calibration (`ADR-031`):** `confidence_score` remains explicitly flagged `is_calibrated_probability: false`.
- **Embarko External PostgreSQL Connectivity:** Remains `BLOCKED — NOT TESTABLE WITH AVAILABLE ACCESS`.
