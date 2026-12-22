# NETPHANTOM — MILESTONE 5.2 COMPLETION REPORT
## Simulation Persistence, Isolated Fault Truth Repository, Catch-Up Stepping & `/api/v1/simulations/*` REST API

**Date:** 2026-12-22  
**Phase / Milestone:** Phase 5 — Milestone 5.2 (Authorized Scope Only)  
**Branch:** `main` (Baseline Commit: `528c0db`)  
**Database:** PostgreSQL 16 (Docker `netphantom-postgres`, mapped to non-conflicting host port `5434`; Alembic `0001_initial_schema (head)`, zero migrations added)

---

## 1. Baseline Verification Summary

Before writing any Milestone 5.2 code:
- Verified `git branch` on `main` at accepted Milestone 5.1 commit `528c0db`, synced with `origin/main`.
- Preserved untracked planning baseline `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` untouched.
- Identified native Windows PostgreSQL services (`postgresql-x64-18`, `postgresql-x64-19`) occupying host port `5433`. Left native services completely untouched and mapped Docker PostgreSQL 16 (`netphantom-postgres`) to non-conflicting host port `5434` (`POSTGRES_HOST_PORT=5434`).
- Verified Alembic revision at `0001_initial_schema (head)` with zero schema drift.
- Ran baseline backend regression suite prior to Milestone 5.2 edits: **58/58 PASSED** (`42` existing PostgreSQL 16 integration tests + `16` Milestone 5.1 deterministic simulation tests) in `23.38s`.

---

## 2. Database Mapping Verification

Milestone 5.2 reuses the existing 7 simulation-related PostgreSQL 16 tables with **zero schema changes and zero Alembic migrations**:

| PostgreSQL Table | Role in Milestone 5.2 | Key Constraints & Relationships Enforced |
| :--- | :--- | :--- |
| `simulated_networks` | Stores 5 curated read-only presets (`is_preset=True`, unique `preset_key`) and actor-owned custom topologies (`owner_user_id` or `canvas_viewport._demo_owner`). | `source_type` implicit `SIMULATED_ENGINE`, `default_seed`, cascading delete to nodes/links. |
| `simulation_nodes` | Stores topology nodes per network with stable `id` and `node_key`. | `UNIQUE(network_id, node_key)`, `node_type` enum, `config_json` for gateway/DNS/target routing metadata. |
| `simulation_links` | Stores directed/undirected topology links referencing `source_node_id` and `target_node_id`. | `source_node_id != target_node_id`, positive bandwidth, non-negative latency/jitter/loss. |
| `devices` | 1:1 synchronized `SIMULATED_ENGINE` device records linked via `devices.simulation_node_id`. | `UNIQUE(simulation_node_id)`, `CHECK (source_type = 'SIMULATED_ENGINE' AND simulation_node_id IS NOT NULL AND agent_id IS NULL)`. Updates preserve existing `Device.id` (zero duplicates). |
| `monitoring_sessions` | Tracks `SIMULATED_ENGINE` session lifecycle (`RUNNING`, `PAUSED`, `STOPPED`), `prng_seed`, `tick_interval_ms`, `current_tick`, `last_activity_at`, `is_demo_sandbox`, and `created_by_user_id`. | `CHECK (source_type = 'SIMULATED_ENGINE' AND simulated_network_id IS NOT NULL AND agent_id IS NULL)`. |
| `network_metrics` | Persists observable per-node telemetry frames (`rtt_ms`, `jitter_ms`, `packet_loss_pct`, `dns_latency_ms`, `dns_rcode`, `throughput_mbps`, `link_utilization_pct`, `cpu_pct`, `memory_pct`) with `SIMULATED_ENGINE` provenance. | `CHECK (source_type = 'SIMULATED_ENGINE' AND session_id IS NOT NULL)`. Zero fault metadata stored. |
| `fault_scenarios` | Isolated ground-truth fault injection records (`fault_type`, `target_node_id`, `target_link_id`, `parameters`, `injected_at_tick`, `cleared_at_tick`, `is_active`). | Exclusively accessed by `backend/app/repositories/fault_truth_repo.py` (ADR-012). |

---

## 3. Files Added and Modified

### Added
- `backend/app/repositories/simulation_repo.py` — Atomic persistence for networks, nodes, links, 1:1 `SIMULATED_ENGINE` devices, preset seeding, sessions, and observable `network_metrics`.
- `backend/app/schemas/simulation.py` — Strict Pydantic v2 (`extra="forbid"`) request/response contracts with ADR-012 blind observable DTOs and opaque `fault_handle_id` receipts.
- `backend/app/services/simulation_service.py` — Orchestration for network CRUD/cloning, bounded `step_to_now()` catch-up (`<= 10` ticks/request), 15-minute idle auto-pause, restart recovery via PostgreSQL replay, idempotent lifecycle controls, ownership & Demo Sandbox RBAC, and blind `RealtimeEventBus` publication.
- `backend/app/api/v1/simulations.py` — Versioned `/api/v1/simulations/*` FastAPI router with `SlidingWindowRateLimiter` (`120 req/min` per actor, HTTP `429`), pagination, and zero raw ORM serialization.
- `backend/tests/test_simulation_api_and_persistence.py` — AST ADR-012 import-boundary enforcement test + comprehensive PostgreSQL 16 integration tests.
- `docs/testing/MILESTONE_5_2_PERSISTENCE_API_REPORT.md` — This completion report.

### Modified
- `backend/app/repositories/fault_truth_repo.py` — Implemented the isolated ground-truth repository (`create_fault`, `get_fault`, `list_active_faults`, `list_all_faults`, `count_active_faults`, `clear_fault`, `deactivate_all_for_session`).
- `backend/app/api/v1/router.py` — Mounted `simulations_router` under `/api/v1`.
- `docs/architecture/05_API_SPECIFICATION.md` — Updated §5 to reflect exact Milestone 5.2 routes (`DELETE /networks/{id}`, `GET /sessions`, `GET /sessions/{id}/telemetry`) and the ADR-012 opaque `fault_handle_id` receipt contract.

---

## 4. API Specification Summary

All endpoints live under `/api/v1/simulations/*`, require valid Operator or Demo Sandbox authentication, enforce strict `SIMULATED_ENGINE` provenance, and use Embarko-compatible HTTP polling (zero WebSocket dependency):

| Method | Path | Status | Contract Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/simulations/networks` | `200` | Auto-seeds 5 curated presets; paginated (`limit`, `offset`); returns presets + actor-owned custom networks. |
| `POST` | `/api/v1/simulations/networks` | `201` | Validates topology via M5.1 `validate_topology()` (<=50 nodes, <=100 links); atomically creates network, nodes, links, and 1:1 `SIMULATED_ENGINE` devices. |
| `GET` | `/api/v1/simulations/networks/{network_id}` | `200` | Full topology DTO with stable `id`, `node_key`, and `device_id`. |
| `PUT` | `/api/v1/simulations/networks/{network_id}` | `200` | Updates custom network preserving stable `SimulationNode.id` & `Device.id`. Presets return `403`. |
| `DELETE` | `/api/v1/simulations/networks/{network_id}` | `204` | Deletes actor-owned custom network. Presets return `403`. |
| `POST` | `/api/v1/simulations/networks/{network_id}/clone` | `201` | Deep-clones preset or custom network with independent 1:1 `SIMULATED_ENGINE` devices. |
| `GET` | `/api/v1/simulations/sessions` | `200` | Paginated list of actor-owned simulation sessions. |
| `POST` | `/api/v1/simulations/sessions` | `201` | Creates `MonitoringSession` (`source_type=SIMULATED_ENGINE`), executes and persists initial tick `1`, publishes blind `sim.tick` event. |
| `GET` | `/api/v1/simulations/sessions/{session_id}` | `200` | Triggers bounded `step_to_now()` (<=10 ticks) or 15-min idle auto-pause; returns blind `SessionStateResponse`. |
| `GET` | `/api/v1/simulations/sessions/{session_id}/telemetry` | `200` | Paginated observable `network_metrics` (`SIMULATED_ENGINE` only, optional `device_id` filter). |
| `POST` | `/api/v1/simulations/sessions/{session_id}/control` | `200` | Idempotent `START`, `PAUSE`, `RESUME`, `STEP`, `STOP`, `RESET` + `speed_multiplier` (`0.5`–`5.0`). `STEP` on `STOPPED` returns `409`. |
| `POST` | `/api/v1/simulations/sessions/{session_id}/faults` | `201` | Validates target & fault parameters before writing to `fault_scenarios`; returns opaque `fault_handle_id` receipt only. |
| `DELETE` | `/api/v1/simulations/sessions/{session_id}/faults/{fault_handle_id}` | `200` | Marks fault inactive at `cleared_at_tick` and clears it from cached world; returns opaque receipt. |

---

## 5. Fault Truth Isolation Verification (ADR-012)

- **Static AST Boundary Enforcement**: `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary` parses every `.py` file under `backend/app/` (`70` files) and asserts:
  - Only `simulation_service.py` may import `fault_truth_repo`.
  - Only `fault_truth_repo.py`, `models/simulation.py`, and `models/__init__.py` may import `FaultScenario`.
- **Runtime Blindness Verification**: `test_session_lifecycle_blind_faults_catchup_restart_and_isolation` recursively inspects `SessionStateResponse`, `GET /sessions/{id}/telemetry`, `GET /api/v1/realtime/poll`, and captured application logs (`caplog`) to verify zero occurrences of forbidden keys (`fault_id`, `fault_type`, `fault_scenarios`, `ground_truth`) or values (injected `fault_handle_id`, `"DNS_FAILURE"`, `"PACKET_LOSS"`, `"LINK_CONGESTION"`).
- **Result**: **PASS** (zero leakage across API payloads, persisted `network_metrics`, realtime events, and logs).

---

## 6. Catch-Up Stepping & Idle Auto-Pause Behavior

- **Bounded Catch-Up (`step_to_now`)**: Computes elapsed ticks from `(now - last_activity_at) * speed_multiplier / tick_interval_ms`, strictly capped at `MAX_CATCHUP_TICKS = 10` per request. Verified in PostgreSQL 16 test by backdating `last_activity_at` by `60s` (`1000 ms` interval): exactly `10` ticks advanced (`current_tick: 3 -> 13`), `auto_paused=False`.
- **15-Minute Idle Auto-Pause**: If `(now - last_activity_at) >= 900s` (`IDLE_AUTO_PAUSE_SECONDS`), the session transitions to `PAUSED` with `ticks_advanced=0` and `auto_paused=True`. Verified by backdating `last_activity_at` by `16 minutes`.
- **Process Restart Recovery**: In-memory world cache (`_world_cache`, LRU capped at `32` worlds) can be cleared at any time; `SimulationService` deterministically reconstructs `SimulationWorld` from PostgreSQL (`prng_seed`, `current_tick`, and chronological `fault_scenarios` replay). Verified by calling `clear_simulation_world_cache()` mid-fault and confirming `dns_rcode == "TIMEOUT"` persists across restart.

---

## 7. Real vs. Simulated Provenance Separation

- All simulation devices, sessions, and telemetry rows carry `source_type = DataSourceType.SIMULATED_ENGINE`.
- Verified via `GET /api/v1/telemetry/series?source_type=REAL_AGENT` immediately after simulation tick persistence: returns `total == 0` (zero cross-contamination into real-agent telemetry).
- Existing Phase 4 real-agent tests (`54/54` agent tests + all backend real-agent telemetry/enrollment tests) pass with zero regressions.

---

## 8. Authorization & Demo Sandbox Isolation Results

- Unauthenticated requests to `/api/v1/simulations/networks` return `401 Unauthorized`.
- Preset topologies are strictly read-only (`PUT` and `DELETE` return `403 Forbidden`).
- Cross-operator access to another operator's custom network or session returns `403 Forbidden`.
- Demo Sandbox viewers can browse presets, create/run simulated sessions, and inject/clear faults on their own sandbox sessions, while receiving `403 Forbidden` on `/api/v1/agents` and on operator-owned simulation sessions.
- Rate limiter enforces `120 req/min` per actor on mutation endpoints (`POST`/`PUT`/`DELETE`), returning `429 Too Many Requests` when exceeded (verified in integration test).

---

## 9. Test Execution Results

| Suite | Command | Result | Duration |
| :--- | :--- | :--- | :--- |
| Ruff Linter | `ruff check .` | **PASS (0 errors)** | < 1s |
| Strict Mypy | `mypy app` | **PASS (0 issues in 70 source files)** | ~3s |
| Backend Full PG16 Suite | `pytest -q` (PG16 on `127.0.0.1:5434`) | **61/61 PASSED** (`42` existing PG16 + `16` M5.1 + `3` M5.2) | `29.14s` |
| Local Agent Regression Suite | `pytest -q` (`agent/`) | **54/54 PASSED** | `10.56s` |

---

## 10. Static Analysis Summary

- `ruff check .`: `All checks passed!`
- `mypy app` (strict mode): `Success: no issues found in 70 source files`
- Zero `# type: ignore` suppressions introduced in Milestone 5.2 modules.
- Defect discovered and fixed during integration testing: `SimulationService.update_network()` triggered SQLAlchemy `MissingGreenlet` when accessing `updated.updated_at` after `commit()` (server-side `onupdate=func.now()`). Fixed by calling `await self._session.refresh(updated, attribute_names=["updated_at"])` immediately after commit.

---

## 11. Performance & Reliability Measurements (Workstream H)

Measured directly against live PostgreSQL 16 (`127.0.0.1:5434`) using SQLAlchemy `before_cursor_execute` query instrumentation and Windows `GetProcessMemoryInfo` (`WorkingSetSize`):

| Operation / Benchmark | Measured Latency | SQL Queries | Notes |
| :--- | :---: | :---: | :--- |
| Network Create (4 nodes, 3 links, 4 devices) | `91.34 ms` | `12` | Includes atomic 1:1 `SIMULATED_ENGINE` device sync + audit log |
| Network Update (4 nodes, preserving IDs) | `34.64 ms` | `9` | Zero duplicate `Device` rows created |
| Network Clone (`cascading-core-outage`, 9 nodes / 8 links) | `44.27 ms` | `20` | Independent copy + 9 dedicated `SIMULATED_ENGINE` devices |
| Session Start (`cascading-core-outage`, 9 nodes) | `65.77 ms` | `13` | Includes initial tick 1 persistence + blind `sim.tick` event |
| Single Tick Persistence (`cascading-core-outage`, 9 nodes) | **`39.92 ms`** median (`30.98–69.79 ms`) | `10` | Well below `150 ms` budget |
| 10-Tick Bounded Catch-Up (`cascading-core-outage`) | `179.53 ms` | `46` | Exactly `10` ticks advanced after simulated `60s` gap |
| Session Stop | `26.88 ms` | `6` | Idempotent `STOPPED` transition + audit log |
| 5 Concurrent Active Sessions (parallel `STEP`) | `258.89 ms` wall (`99.06–243.91 ms`/session) | — | Independent PRNG & fault isolation verified |
| Process RSS (baseline -> 5 active sessions) | `84.99 MiB` -> **`91.47 MiB`** (`91.48 MiB` peak) | — | `+6.48 MiB` delta; comfortably within `256 MiB` Embarko limit |

---

## 12. Security Review Summary

- **No Schema or Migration Drift**: Zero Alembic migrations added; all PostgreSQL `CHECK` and `UNIQUE` provenance constraints remain intact.
- **Zero Secret / Fault Leakage**: Blind DTOs and log-redaction verified; raw ORM models are never returned from endpoints.
- **No Unbounded Loops or DoS Vectors**: Topology bounded to `<=50` nodes / `<=100` links, catch-up bounded to `<=10` ticks/request, idle auto-pause at `15 min`, world cache LRU-bounded to `32` entries, and mutation endpoints rate-limited (`120 req/min`, HTTP `429`).
- **No Unapproved Scope**: Zero React Flow/2D/3D UI changes, zero WebSocket requirements, zero Redis/Celery/NumPy additions, zero Phase 6 AI/anomaly code.

---

## 13. Migration Status

- Current Alembic revision: `0001_initial_schema (head)`.
- Migrations added in Milestone 5.2: **0**.

---

## 14. Known Limitations & Remaining Risks

1. **In-Memory World Cache Scope**: `_world_cache` is process-local (LRU `32` entries). On single-worker Embarko deployments this is optimal; multi-worker deployments automatically fall back to deterministic PostgreSQL replay on cache miss, which adds replay latency proportional to `current_tick`.
2. **Database Port Mapping on Local Dev Host**: Native Windows PostgreSQL services occupy port `5433`; local Docker PostgreSQL 16 verification uses `POSTGRES_HOST_PORT=5434`.
3. **Carried-Forward Phase 4 Limitations** (unchanged, still tracked):
   - Full multi-hour 50 MB SQLite WAL soak test outstanding (6-minute soak completed).
   - Physical Wi-Fi-to-hotspot switching untested.
   - External PostgreSQL connectivity from live Embarko hosting remains UNVERIFIED / BLOCKED without deployment access.

---

## 15. Git Commit Hash

Recorded in final response upon commit and push to `origin/main` (preserving untracked `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md`).

---

## 16. Readiness Statement for Milestone 5.3

All Milestone 5.2 workstreams (A through H) are implemented, verified against live PostgreSQL 16, lint-clean, strictly typed, and benchmarked. **Execution is now halted at the Milestone 5.2 Approval Gate.** Milestone 5.3 (PhantomSim Interactive 2D React Flow Topology & Control UI) will not begin until explicit approval is granted.
