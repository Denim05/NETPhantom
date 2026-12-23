# NetPhantom — Milestone 6.3 Final Independent Acceptance Audit
## Intelligence Integration, Persistence & Diagnostics API

- **Audit Mode:** Strictly Read-Only Independent Audit (zero application source, test, dependency, migration, or CI edits)
- **Repository / Branch:** `Denim05/NETPhantom` (`main`)
- **Git Baseline:** `HEAD == origin/main == 5a8015f9e7319da7a98a208a96c71b90d54dae53`
- **Database Schema:** `0001_initial_schema (head)` (zero migrations added)
- **Core Dependencies (`backend/requirements.txt`):** Unchanged (`ADR-029` preserved)
- **Recommendation:** **REJECT — Require Narrow Hardening Patch (Milestone 6.3.1) Before Commit/Merge**

---

## 1. Executive Verdict

Milestone 6.3 delivers a well-structured end-to-end integration of `PhantomDetect`, `PhantomAI`, PostgreSQL 16 persistence, 12 versioned `/api/v1/diagnostics/*` endpoints, and live frontend diagnostic pages while cleanly preserving `ADR-012` blind ground-truth isolation, `ADR-029` optional dependency boundaries, `ADR-031` uncalibrated evidence-strength labeling, and zero database migrations.

However, **independent live PostgreSQL 16 adversarial testing and code auditing uncovered two concrete Blocker defects and two Major transaction/realtime integrity defects** that must be remediated in a focused Milestone 6.3.1 hardening patch before Milestone 6.3 can be accepted and committed:

1. **`M63-F01` (BLOCKER — PostgreSQL `UniqueViolationError` Crash):** Opening a second incident in the same `MonitoringSession` after resolving or dismissing a previous incident crashes with an unhandled `500 IntegrityError` (`duplicate key value violates unique constraint "pk_diagnostic_evidence"`).
2. **`M63-F02` (BLOCKER — Cross-Operator Realtime Event Leakage & Unreachable Channel):** Operator B can poll `GET /api/v1/realtime/poll?channels=sim:session:<op_a_session_id>` and receive Operator A's live diagnostic events (**5 events leaked** in live reproduction). Additionally, `REAL_AGENT` events publish to an unregistered `real:session:*` channel (`403` on poll) and to a shared `real:overview` channel without per-operator scoping.
3. **`M63-F03` (MAJOR — Premature Event Publication Before Commit):** `anomaly.detected`, `incident.opened`, and `incident.updated` events are published to `RealtimeEventBus` **before** `await self._session.commit()`, violating persistence-before-publication and risking phantom events on rollback.
4. **`M63-F04` (MAJOR — Non-Atomic Two-Commit `run_analysis()` & Unserialized Active-Incident Upsert):** `run_analysis(run_detection_first=True)` commits twice across two transactions, and `upsert_incident_with_evidence()` lacks a session row lock (`SELECT ... FOR UPDATE`), permitting duplicate active incidents under concurrent requests.

---

## 2. Baseline & Diff Verification

- **Branch & Sync:** `main` at `5a8015f9e7319da7a98a208a96c71b90d54dae53` (`HEAD == origin/main`).
- **Modified Files (9):**
  - `backend/app/ai_engine/rca_engine.py` (+23/-? lines — DNS-only reachability loss refinement)
  - `backend/app/api/v1/router.py` (+2 lines — mounts `diagnostics_router`)
  - `backend/app/services/agent_service.py` (+25/-1 lines — live `REAL_AGENT` detection hook)
  - `backend/app/services/simulation_service.py` (+28 lines — blind tick hook + `STOP`/`RESET` detector eviction)
  - `frontend/src/lib/types.ts` (+213 lines), `frontend/src/lib/api-client.ts` (+139 lines)
  - `frontend/src/pages/PhantomDetectPage.tsx`, `PhantomAIPage.tsx`, `DiagnosticHistoryPage.tsx`
- **Untracked New Files (7):**
  - `backend/app/repositories/diagnostic_repo.py`, `backend/app/schemas/diagnostic.py`, `backend/app/services/intelligence_service.py`, `backend/app/api/v1/diagnostics.py`
  - `backend/tests/test_diagnostics_api_e2e.py`, `frontend/src/pages/diagnostics-integration.test.tsx`
  - `docs/testing/MILESTONE_6_3_INTEGRATION_REPORT.md`
- **Compliance:** Zero changes to `backend/requirements.txt`, `alembic/`, or `.github/workflows/`.

---

## 3. Detailed Findings

### BLOCKER Findings

#### `M63-F01` — PostgreSQL Primary Key Collision (`pk_diagnostic_evidence`) on Subsequent Incident in Same Session
- **Severity:** **BLOCKER** (Data/Runtime Crash)
- **Locations:**
  - `backend/app/ai_engine/rca_engine.py:45-46` (`_deterministic_evidence_id(session_id, key)`)
  - `backend/app/repositories/diagnostic_repo.py:345-389` (`upsert_incident_with_evidence`)
  - `backend/app/models/diagnostic.py:143-155` (`DiagnosticEvidence.id` primary key)
- **Root Cause:** `_deterministic_evidence_id()` computes `uuid5(NAMESPACE_URL, f"netphantom:evidence:{session_id}:{key}")` using only `session_id` and `key`, without scoping to `incident.id`. When Incident 1 in a session is transitioned to `RESOLVED` or `DISMISSED`, its `diagnostic_evidence` rows remain in PostgreSQL. When a subsequent incident opens in the same `session_id`, `upsert_incident_with_evidence()` inserts `DiagnosticEvidence(id=ev["evidence_id"])` with the same UUIDv5 primary keys, triggering an unhandled PostgreSQL `UniqueViolationError`.
- **Live Reproduction Evidence:**
  ```text
  INC1_CREATED: 200 a82742c3-53ab-42d7-b610-27885b0c694c
  PATCH /api/v1/diagnostics/incidents/a82742c3-.../status {"status":"RESOLVED"} -> 200
  POST /api/v1/diagnostics/analyze ->
  INC2_EXCEPTION: IntegrityError (sqlalchemy.dialects.postgresql.asyncpg.UniqueViolationError)
  duplicate key value violates unique constraint "pk_diagnostic_evidence"
  ```
- **Recommended Correction:** Scope evidence UUIDv5 generation to `(incident_id, key)` when persisting (passing `incident_id` into `DeterministicRCAEngine.analyze(..., incident_id=target_incident_id)` after resolving/creating the incident ID, or remapping `evidence_id` deterministically with `incident.id` before computing `evidence_bundle_hash` and persisting).

#### `M63-F02` — Cross-Operator Realtime Event Leakage (`sim:session:*`) & Unreachable `real:session:*` Channel
- **Severity:** **BLOCKER** (Security / Tenant Isolation)
- **Locations:**
  - `backend/app/realtime/event_bus.py:18-24` (`ALLOWED_CHANNEL_PREFIXES`) and `43-64` (`authorize_channels`)
  - `backend/app/api/v1/realtime.py:34-75` (`poll_realtime_events`)
  - `backend/app/services/intelligence_service.py:281-284` (`_diagnostic_channels`)
- **Root Cause:**
  1. `authorize_channels()` validates ownership for `real:agent:*` channels, but performs **zero ownership or Demo Sandbox verification** on `sim:session:{session_id}` channels. Any authenticated Operator B (or Demo Sandbox viewer) can poll another operator's `sim:session:<uuid>` channel and receive their live `sim.tick`, `anomaly.detected`, `incident.opened`, `incident.resolved`, and `diagnosis.completed` payloads.
  2. `IntelligenceService._diagnostic_channels()` publishes `REAL_AGENT` events to `real:session:{session_id}` (which is NOT in `ALLOWED_CHANNEL_PREFIXES`, yielding `403` when polled) and to the unsegmented `"real:overview"` channel (accessible to all non-demo operators).
- **Live Reproduction Evidence:**
  ```text
  OPB_POLL_OPA_SIM_CHANNEL: 200 events_leaked= 5
  POLL_REAL_SESSION_CHANNEL: 403
  ```
- **Recommended Correction:**
  1. In `api/v1/realtime.py` (`poll_realtime_events` and `websocket_stream`), pass the caller's authorized `MonitoringSession` IDs (`DiagnosticRepository.list_actor_session_ids(principal)`) into `authorize_channels()` and reject unauthorized `sim:session:*` and `real:session:*` subscriptions with `403`.
  2. Add `"real:session:"` to `ALLOWED_CHANNEL_PREFIXES` (or publish `REAL_AGENT` diagnostic events to `real:agent:{agent_id}` when `agent_registration_id` is present) and avoid publishing operator-private incident titles to a cross-operator `"real:overview"` channel.

---

### MAJOR Findings

#### `M63-F03` — Premature Event Publication Before PostgreSQL Transaction Commit
- **Severity:** **MAJOR** (Transaction & Realtime Consistency)
- **Locations:**
  - `backend/app/services/intelligence_service.py:389-404` (`process_ingested_metrics`)
  - `backend/app/services/intelligence_service.py:486-501` (`run_detection` — commit is at line `515`)
  - `backend/app/services/intelligence_service.py:620-635` (`_correlate_and_persist_incident` — commit is in callers at `intelligence_service.py:660`, `agent_service.py:409`, `simulation_service.py:895`)
- **Failure Mode:** `self._publish_event(...)` immediately appends to `RealtimeEventBus` and notifies active queues **before** `await self._session.commit()` completes. If the database commit fails or rolls back (as empirically observed during `M63-F01`), clients receive phantom `anomaly.detected` / `incident.opened` / `incident.updated` events referencing rolled-back UUIDs.
- **Recommended Correction:** Accumulate outbound events in a request-scoped `pending_events` list inside `IntelligenceService` (or return them to callers `AgentService` / `SimulationService`) and flush them via `bus.publish(...)` **only after** `await self._session.commit()` returns without error.

#### `M63-F04` — Non-Atomic Two-Commit `run_analysis()` & Unserialized Active-Incident Upsert
- **Severity:** **MAJOR** (Concurrency & Atomicity)
- **Locations:**
  - `backend/app/services/intelligence_service.py:641-660` (`run_analysis`)
  - `backend/app/repositories/diagnostic_repo.py:324-368` (`upsert_incident_with_evidence`)
- **Root Cause:**
  1. When `run_detection_first=True`, `run_analysis()` delegates to `self.run_detection()`, which commits Transaction 1 (`intelligence_service.py:515`), then executes `_correlate_and_persist_incident()` and commits Transaction 2 (`intelligence_service.py:660`). A failure in correlation leaves committed anomalies unassociated with an incident.
  2. `upsert_incident_with_evidence()` reads `get_active_incident_for_session()` without acquiring a row-level lock (`SELECT ... FOR UPDATE` on `MonitoringSession`), allowing concurrent `POST /analyze` or ingestion calls on the same session to race and insert duplicate active `OPEN` incidents.
- **Recommended Correction:** Factor an internal `_run_detection_no_commit()` helper so `run_analysis()` executes detection + incident upsert in a single atomic transaction, and lock the parent `MonitoringSession` row (`SELECT id FROM monitoring_sessions WHERE id = :sid FOR UPDATE`) before upserting an active incident.

---

### MINOR Findings

#### `M63-F05` — Explanation Cache Upgrade Staleness & "Refresh Explanation" Button Behavior
- **Severity:** **MINOR**
- **Locations:** `backend/app/repositories/diagnostic_repo.py:513-530`, `backend/app/services/intelligence_service.py:937-948`, `frontend/src/pages/PhantomAIPage.tsx:58-60`
- **Details:** `get_cached_explanation()` does not check whether `generation_mode` matches current Gemini availability (so a cached `DETERMINISTIC_FALLBACK` row persists after `GEMINI_API_KEY` is later configured unless `force_refresh=True`). In `PhantomAIPage.tsx`, clicking **"Refresh Explanation"** sends `{ explanation_type: "ROOT_CAUSE_SUMMARY" }` without `force_refresh: true`, returning the cached row rather than refreshing.

#### `M63-F06` — Frontend Missing Loading, Error, and Pagination UI States
- **Severity:** **MINOR**
- **Locations:** `frontend/src/pages/PhantomDetectPage.tsx`, `PhantomAIPage.tsx`, `DiagnosticHistoryPage.tsx`
- **Details:**
  - Initial fetch flashes `EmptyState` instead of rendering a loading skeleton (`isLoading`).
  - Query and mutation errors (e.g., HTTP `429 Rate Limit` on `/explain` or `/chat`, or `403`/`500`) are not surfaced in an inline error banner or toast.
  - All three pages hardcode `limit: 100` / `50`, `offset: 0` without wiring the existing `Pagination` component from Phantom Glass Wave 2.

#### `M63-F07` — Unconstrained Workflow Status Transitions
- **Severity:** **MINOR / INFORMATIONAL**
- **Locations:** `backend/app/repositories/diagnostic_repo.py:487-506`
- **Details:** `PATCH /api/v1/diagnostics/incidents/{id}/status` allows arbitrary transitions (e.g., `DISMISSED -> OPEN`) and allows Demo Sandbox viewers to update status on their own sandbox incidents. Document or restrict terminal transitions if required by workflow policy.

---

## 4. API Security & ADR-012 Audit Matrix

| Security / Isolation Check | Result | Evidence |
| :--- | :--- | :--- |
| Unauthenticated access on all 12 `/api/v1/diagnostics/*` endpoints | **PASS** | All 12 endpoints returned HTTP `401 Unauthorized` |
| Invalid UUID path param (`not-a-uuid`) | **PASS** | HTTP `422 Unprocessable Entity` |
| Nonexistent incident UUID | **PASS** | HTTP `404 Not Found` |
| Cross-operator IDOR (Op B -> Op A REST endpoints) | **PASS** | HTTP `403` on incident detail, evidence, explain, chat, status, `/detect` |
| Demo Sandbox isolation on `REAL_AGENT` & operator REST endpoints | **PASS** | HTTP `403` on `REAL_AGENT` queries and operator sessions/incidents |
| Rate limiting (`POST /explain` > 5/min in Demo Sandbox) | **PASS** | HTTP `429 Too Many Requests` on 6th call |
| ADR-012 AST import boundary (zero `FaultScenario` / `FaultTruthRepository`) | **PASS** | Verified across `diagnostic_repo.py`, `intelligence_service.py`, `diagnostics.py`, `ai_engine/*.py` |
| Cross-operator Realtime Polling (`sim:session:*`) | **FAIL (`M63-F02`)** | Op B received 5 of Op A's live events (`200 OK`) |
| `REAL_AGENT` Realtime Channel (`real:session:*`) | **FAIL (`M63-F02`)** | Returns `403 Unsupported realtime channel` |

---

## 5. Regression Verification Results

All existing automated verification suites passed on the current working tree:
- **Backend Ruff:** `0` errors (`ruff check app tests main.py alembic`)
- **Backend Strict Mypy:** `0` issues across 81 source files
- **Alembic:** `0001_initial_schema (head)` (zero schema/migration changes)
- **Backend Full PG16 Suite:** **85/85 passed** (`55.83s`)
- **Frontend TypeScript (`tsc --noEmit`):** `0` errors
- **Frontend Vitest Suite:** **50/50 passed** across 13 test files (`16.20s`)
- **Frontend Production Build (`vite build`):** **PASS** (`9.24s`)
- **Local Agent Suite:** **54/54 passed** (`8.79s`), Ruff `0` errors

---

## 6. External Provider & Resource Limitations (Confirmed Accurate)

- Deterministic fallback operates 100% offline without `GEMINI_API_KEY`; zero live Gemini calls made; zero secret leakage.
- `confidence_score` is consistently marked `is_calibrated_probability: false` (`ADR-031`) across backend schemas and frontend UI.
- `MEM-03`–`MEM-05` 256 MiB zero-swap ML profile benchmarks remain unexecuted and are honestly disclosed as outstanding.
- Embarko external PostgreSQL connectivity remains `BLOCKED — NOT TESTABLE WITH AVAILABLE ACCESS` and is not claimed as verified.

---

## 7. Final Recommendation

**REJECT Milestone 6.3 for immediate commit/merge; authorize a narrowly scoped Milestone 6.3.1 Hardening Patch** addressing:
1. **`M63-F01` (Blocker):** Scope persisted `DiagnosticEvidence` UUIDv5 IDs to `incident.id` (eliminating `pk_diagnostic_evidence` collision on subsequent incidents in the same session) + add PG16 regression test.
2. **`M63-F02` (Blocker):** Enforce actor-owned session authorization on `sim:session:*` and `real:session:*` in `api/v1/realtime.py` / `event_bus.py` + add cross-operator realtime `403` regression test.
3. **`M63-F03` (Major):** Buffer outbound `RealtimeEventBus` events and publish strictly **after** `await self._session.commit()` succeeds + add rollback-does-not-publish test.
4. **`M63-F04` (Major):** Make `run_analysis(run_detection_first=True)` single-transaction atomic and acquire a `MonitoringSession` `FOR UPDATE` row lock before active-incident upsert.
5. **`M63-F05` & `M63-F06` (Minor):** Pass `force_refresh: true` on "Refresh Explanation", key explanation cache with Gemini availability awareness, and add loading/error banners on the three diagnostic pages.
