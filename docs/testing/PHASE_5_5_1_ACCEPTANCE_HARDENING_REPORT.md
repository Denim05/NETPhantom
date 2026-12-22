# NetPhantom — Phase 5.5.1 Acceptance Hardening Report

**Project:** NetPhantom (`Denim05/NETPhantom`)  
**Branch:** `main`  
**Baseline Commit:** `135811e`  
**Phase / Milestone:** Phase 5 — Milestone 5.5.1 (PhantomSim Acceptance Hardening)  
**Date:** 2026-12-22  
**Status:** COMPLETE — Ready for Final Phase 5 Acceptance Review  

---

## 1. Executive Summary

Phase 5.5.1 resolved all five audit findings (`P55-F01` through `P55-F05`) identified during the Phase 5.5 PhantomSim Acceptance Audit without expanding product scope, modifying the PostgreSQL schema, adding dependencies, or touching Phase 6 features:

- **`P55-F01` (Actor-Scoped Simulated Overview Aggregation):** Scoped `TelemetryService._build_simulated_overview(principal)` strictly by authenticated principal (`OPERATOR`, `DEMO_SANDBOX`, `ADMIN`), eliminating cross-actor simulated session/node/incident visibility while leaving `REAL_AGENT` aggregation untouched.
- **`P55-F02` (Deterministic Cold-Restart Checkpointing):** Implemented zero-migration, versioned (`v1`), strictly blind (ADR-012 compliant) Mersenne Twister PRNG checkpointing every 50 ticks (plus on `PAUSE`, `STOP`, and idle auto-pause) with bounded tail replay (1–50 ticks) and automatic safe fallback to full deterministic replay on missing, stale, or corrupted checkpoints. Cold-restart reconstruction latency dropped from **`4,158.82 ms` → `1.95 ms`** (exact boundary) / **`41.14 ms`** (worst-case 50-tick tail) at 5,000 ticks, and from **`8,366.65 ms` → `2.80 ms`** / **`44.79 ms`** at 10,000 ticks — with 100% bit-identical telemetry frames.
- **`P55-F03` (Active Session Restoration After Browser Refresh):** Added authoritative active-session discovery (`GET /api/v1/simulations/sessions`) on `/sim` mount with deterministic selection (`RUNNING > PAUSED`, latest `last_activity_at`, `session_id` tie-breaker), clean handling of expired/inaccessible (`404`/`403`) sessions and API unavailability, and zero duplicate session creation. Verified via 6 new Vitest tests and live desktop (`1440×900`) and mobile (`390×844`, `0` `<canvas>`) browser refreshes.
- **`P55-F04` (Starlette Deprecation Warning Filter):** Corrected `backend/pyproject.toml` warning filter from `DeprecationWarning` to `UserWarning` (since `starlette.exceptions.StarletteDeprecationWarning` inherits from `UserWarning`), scoped strictly to the exact upstream message and `fastapi.testclient` / `starlette.testclient` modules. Backend pytest now completes with **0 warnings**.
- **`P55-F05` (Preserve & Commit Phase 5 Milestone Plan):** Preserved `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` intact alongside the Phase 5.5 audit reports and included them in the Phase 5.5.1 commit.

---

## 2. Finding-by-Finding Resolution Matrix

| Finding ID | Severity | Resolution Summary | Verification Evidence | Status |
| :--- | :--- | :--- | :--- | :--- |
| **P55-F01** | High | Scoped `TelemetryService._build_simulated_overview(principal)` by principal (`is_demo_sandbox`, `created_by_user_id`, `owner_user_id`, `is_preset`) | `test_p55_f01_actor_scoped_simulated_overview_isolation` + `test_device_provenance_separation_overview_and_preferences` (PG16) | **RESOLVED** |
| **P55-F02** | Medium | Added blind `SimulationWorld.export_checkpoint()` / `restore_checkpoint()` and bounded per-session JSONB persistence in `SimulationService` with safe fallback | 5,000 & 10,000 tick BEFORE/AFTER benchmarks + 2 new unit/PG16 tests (`bit_identical=True`) | **RESOLVED** |
| **P55-F03** | Medium | Added authoritative `/sim` mount session discovery (`selectAuthoritativeActiveSession`) + `404`/`403` cleanup + zero-duplicate guarantee | 6 new Vitest tests + live `1440×900` (`RUNNING`/`PAUSED`) & `390×844` (`0` `<canvas>`) browser reload QA | **RESOLVED** |
| **P55-F04** | Low | Targeted `UserWarning` filter in `backend/pyproject.toml` for `StarletteDeprecationWarning` on `fastapi.testclient` / `starlette.testclient` | `pytest -v` → `64 passed`, **0 warnings** | **RESOLVED** |
| **P55-F05** | Low | Preserved `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` untouched and committed with Phase 5.5/5.5.1 reports | Verified file intact and tracked in Git | **RESOLVED** |

---

## 3. P55-F01 — Actor-Scoped Overview Aggregation Details

- **Modified File:** `backend/app/services/telemetry_service.py`
- **Behavior:**
  - **Operator:** Sees only `SIMULATED_ENGINE` sessions where `is_demo_sandbox = FALSE AND created_by_user_id = principal.user_id`, virtual nodes belonging to curated presets (`is_preset = TRUE`) or their own custom networks (`owner_user_id = principal.user_id`), and open/investigating simulated incidents tied exclusively to their own session IDs.
  - **Demo Sandbox:** Sees only `SIMULATED_ENGINE` sessions where `is_demo_sandbox = TRUE`, virtual nodes from curated presets or their own sandbox-owned custom networks (`_demo_owner`), and simulated incidents tied exclusively to demo sessions.
  - **Admin:** Retains global operational overview visibility across all sessions and networks.
  - **`REAL_AGENT`:** `_build_real_overview(principal)` was not modified and remains strictly provenance-isolated.

---

## 4. P55-F02 — Cold-Restart Checkpointing Architecture & Benchmarks

### Design (Zero Schema Migrations, Strict ADR-012 Blindness)
- **`SimulationWorld.export_checkpoint()` / `restore_checkpoint()`** (`backend/app/simulation/engine.py`):
  - Versioned payload (`CHECKPOINT_VERSION = 1`): `{ "version": 1, "tick": int, "seed": int, "rng_state": [3, [625 ints], float|None] }`.
  - Contains **zero** fault metadata (`fault_id`, `fault_type`, `parameters`, target keys).
  - Strict validation on restore: checks mapping type, version, integer tick/seed match, 625-word Mersenne Twister bounds, and finite `gauss_next`; returns `False` without mutating world state on any malformed/corrupted input.
- **`SimulationService` Persistence & Reconstruction** (`backend/app/services/simulation_service.py`):
  - Captures pre-step checkpoint right before stepping tick `T`, and persists it at every `CHECKPOINT_INTERVAL_TICKS = 50` boundary (as well as on `PAUSE`, `STOP`, and idle auto-pause) under `net.canvas_viewport["_session_checkpoints"][session_id]`, capped at `MAX_CHECKPOINTS_PER_NETWORK = 16` (FIFO eviction).
  - `_sanitize_viewport()` automatically strips all `_`-prefixed keys from all network API responses.
  - On cold-restart cache miss (`_get_or_reconstruct_world`), if a valid checkpoint exists with `0 < cp_tick < sim_session.current_tick`, the engine restores PRNG state at `cp_tick`, re-applies faults active at `cp_tick` (`injected_at_tick <= cp_tick` and not cleared at `<= cp_tick`), and replays only the bounded tail `cp_tick + 1 .. current_tick` (1–50 ticks), guaranteeing `world.last_frame` is populated identically to full replay.
  - On missing, stale, or corrupted checkpoints, reconstruction falls back transparently to full deterministic replay from tick 0.
  - On `RESET`, the session's checkpoint entry is removed.

### Empirical Benchmark (`cascading-core-outage`, 9 nodes / 8 links, active bursty `PACKET_LOSS` + `LATENCY_SPIKE`)

| Target Tick | BEFORE (Full Replay) | AFTER (1-Tick Exact Boundary) | AFTER (50-Tick Worst-Case Tail) | Speedup (Exact / Worst-Case) | Checkpoint Size | Frame Equivalence |
| :--- | ---: | ---: | ---: | :---: | ---: | :---: |
| **5,000 ticks** | `4,158.82 ms` | **`1.95 ms`** | **`41.14 ms`** | **2,132× / 101×** | `7,396 B` | **100% Bit-Identical** |
| **10,000 ticks** | `8,366.65 ms` | **`2.80 ms`** | **`44.79 ms`** | **2,988× / 187×** | `7,409 B` | **100% Bit-Identical** |

---

## 5. P55-F03 — Active Session Restoration After Browser Refresh

- **Modified File:** `frontend/src/pages/PhantomSimPage.tsx`
- **Mechanism:**
  - On mount, queries `GET /api/v1/simulations/sessions?limit=20&offset=0` with `staleTime: 0` and `refetchOnMount: "always"`.
  - Runs `selectAuthoritativeActiveSession(sessions, preferredNetworkId)`: filters to `RUNNING` / `PAUSED`, prefers matching deep-link network if present, otherwise deterministically ranks `RUNNING > PAUSED`, then most recent `last_activity_at` descending, then `session_id` ascending.
  - Verifies any pre-existing client `activeSessionId` against backend truth before trusting it; clears stale IDs automatically.
  - Fallback preset auto-selection waits for mount session discovery and reads live store state (`usePhantomSimStore.getState().selectedNetworkId`) so it never overwrites a restored session's network.
  - Handles `404`/`403` session-state errors by clearing the stale handle and displaying a clear user-facing notice without crashing or auto-creating duplicates.

### Live Browser Refresh QA Evidence (`http://127.0.0.1:5173`, Live FastAPI + PostgreSQL 16)
- **Desktop `1440×900` (`RUNNING` reload):** Started session (`RUNNING · Tick 7` on `[Preset] Healthy Baseline LAN (6N/5L)`) → full browser reload → reattached automatically at `RUNNING · Tick 15`, `0` console errors.
- **Desktop `1440×900` (`PAUSED` reload):** Paused (`PAUSED · Tick 35`) → full browser reload → reattached automatically at `PAUSED · Tick 35`, `0` console errors.
- **Mobile `390×844` (`PAUSED` reload):** Resized to `390×844` → full browser reload → reattached automatically at `PAUSED · Tick 35`, **`0` `<canvas>` elements** (strict static fallback), zero horizontal overflow (`382.4px <= 390px`), `0` console errors.
- **Cleanup:** Stopped session cleanly (`STOPPED · Tick 35`).

---

## 6. P55-F04 — Warning Filter Verification

- **Modified File:** `backend/pyproject.toml`
- **Root Cause:** `starlette.exceptions.StarletteDeprecationWarning` inherits from `UserWarning`, not `DeprecationWarning`, so the previous `DeprecationWarning` filter did not match.
- **Fix:** Scoped two `UserWarning` entries strictly to `Using \`httpx\` with \`starlette\.testclient\` is deprecated` on `fastapi\.testclient` and `starlette\.testclient`.
- **Result:** Full backend pytest suite reports **0 warnings** while preserving all other Python, SQLAlchemy, Pydantic, FastAPI, and application warnings.

---

## 7. P55-F05 — Phase 5 Milestone Plan Preservation

- Verified `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` is intact and unmodified.
- Included in the Phase 5.5.1 commit alongside the five Phase 5.5 audit reports (`PHASE_5_5_COMPREHENSIVE_AUDIT.md`, `PHASE_5_5_TEST_COVERAGE_MATRIX.md`, `PHASE_5_5_PERFORMANCE_REPORT.md`, `PHASE_5_5_SECURITY_AND_RELIABILITY_REPORT.md`, `PHASE_5_5_ACCEPTANCE_DECISION.md`) and this report.

---

## 8. Complete Automated Verification Results

| Component / Gate | Command | Result |
| :--- | :--- | :--- |
| **Backend Ruff** | `ruff check app tests main.py alembic` | **PASS** (0 errors) |
| **Backend Strict Mypy** | `mypy app main.py` | **PASS** (0 issues across 71 files) |
| **Alembic Head** | `alembic current` | **`0001_initial_schema (head)`** (0 new migrations) |
| **Backend PG16 Pytest** | `pytest -v` (live PostgreSQL 16.16) | **PASS** (`64 passed in 35.18s`, **0 warnings**) |
| **Frontend TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| **Frontend Vitest** | `npm test` (`vitest run`) | **PASS** (`47 passed`, 12/12 files) |
| **Frontend Production Build** | `npm run build` (`vite build`) | **PASS** (0 warnings; `index` 393.93 kB / 102.00 kB gzip; `three-core` lazy chunk 764.66 kB / 196.09 kB gzip) |
| **Local Agent Regression** | `ruff check` + `pytest -q` | **PASS** (0 lint errors, `54 passed in 8.38s`) |
| **ADR-012 Boundary Check** | `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary` | **PASS** (strict fault-truth isolation intact) |

---

## 9. Changed Files Summary

### Production Source Changes (Strictly Scoped to P55-F01–P55-F04)
- `backend/app/services/telemetry_service.py` — Actor-scoped `_build_simulated_overview(principal)`.
- `backend/app/simulation/engine.py` — Blind `export_checkpoint()` and validated `restore_checkpoint()`.
- `backend/app/services/simulation_service.py` — Bounded JSONB checkpoint persistence, O(1) tail reconstruction, safe fallback, and `RESET` cleanup.
- `backend/pyproject.toml` — Targeted `UserWarning` filter for upstream Starlette `TestClient` deprecation notice.
- `frontend/src/pages/PhantomSimPage.tsx` — Authoritative `/sim` mount session discovery (`selectAuthoritativeActiveSession`) and expired/unavailable session handling.

### Automated Tests Added
- `backend/tests/test_phase_551_hardening.py` — 3 comprehensive unit + PG16 API tests for `P55-F01` and `P55-F02`.
- `frontend/src/components/spatial/phantomsim/session-restoration.test.tsx` — 6 Vitest tests for `P55-F03`.

### Documentation Included (`P55-F05` + Phase 5.5/5.5.1 Reports)
- `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md`
- `docs/testing/PHASE_5_5_COMPREHENSIVE_AUDIT.md`
- `docs/testing/PHASE_5_5_TEST_COVERAGE_MATRIX.md`
- `docs/testing/PHASE_5_5_PERFORMANCE_REPORT.md`
- `docs/testing/PHASE_5_5_SECURITY_AND_RELIABILITY_REPORT.md`
- `docs/testing/PHASE_5_5_ACCEPTANCE_DECISION.md`
- `docs/testing/PHASE_5_5_1_ACCEPTANCE_HARDENING_REPORT.md`

---

## 10. Security, Provenance & Boundary Attestation

- **Zero Schema Changes:** Confirmed `0001_initial_schema (head)` with no new Alembic migrations.
- **Zero New Dependencies:** Neither `backend/requirements.txt`, `frontend/package.json`, nor `agent/requirements.txt` was modified.
- **ADR-012 Blind Ground-Truth Isolation:** Checkpoints contain strictly `{version, tick, seed, rng_state}` with zero fault identifiers or fault types; `_sanitize_viewport()` strips `_session_checkpoints` from all API responses.
- **Strict Provenance Separation:** `REAL_AGENT` and `SIMULATED_ENGINE` remain completely isolated at both database and service layers.
- **Zero Phase 6 Leakage:** No PhantomTrace, PhantomDetect, or PhantomAI Phase 6 code was introduced.

---

## 11. Known External / Pre-Existing Limitations (Unchanged)

- External PostgreSQL connectivity from live Embarko hosting remains **UNVERIFIED** (unchanged from Milestone 3.4 / 4.6).
- Multi-hour local agent SQLite WAL soak test and physical Wi-Fi-to-hotspot switchover remain documented Phase 4 limitations.

---

## 12. Phase 5 Acceptance Readiness Recommendation

All five Phase 5.5 audit findings (`P55-F01`–`P55-F05`) are now resolved and empirically verified across unit, PostgreSQL 16 integration, frontend Vitest, production build, and live desktop/mobile browser refresh QA. **Phase 5 (PhantomSim) is recommended for formal acceptance**, pending explicit human sign-off before opening Phase 6.
