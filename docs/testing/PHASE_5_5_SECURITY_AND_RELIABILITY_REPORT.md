# NETPHANTOM — PHASE 5.5 SECURITY & RELIABILITY REPORT

**Date:** 2026-12-22  
**Audited Commit:** `135811e` (`main`)  
**Scope:** Non-destructive security, ADR-012 isolation, provenance, failure recovery, and engineering quality review.

---

## 1. Threat & Isolation Audit

| Threat / Scenario | Control Inspected | Verification Evidence | Status |
| :--- | :--- | :--- | :---: |
| **Ground-Truth Leakage (ADR-012)** | `fault_truth_repo.py` isolation, blind `TickTelemetryFrame` / `SessionStateResponse`, opaque `fault_handle_id` receipts | Independent AST audit confirms strictly 1 importer (`simulation_service.py`) and zero direct `FaultScenario` queries outside `fault_truth_repo.py`. Runtime JSON & log scans confirm zero `fault_id`/`fault_type` leaks. | **PASS** |
| **REAL_AGENT / SIMULATED_ENGINE Contamination** | PostgreSQL `CHECK` constraints (`devices_provenance`, `sessions_provenance`), mandatory `source_type` filters | Negative PG16 tests + `GET /api/v1/telemetry/series?source_type=REAL_AGENT` (`total == 0` after sim ticks) + Overview Zone A/B separation. | **PASS** |
| **Demo Sandbox Privilege Escalation** | Backend RBAC (`get_current_principal`, `403` on `/api/v1/agents` & operator sessions) | Verified in `test_simulation_api_and_persistence.py` and live browser QA (`LOCKED IN DEMO`). | **PASS** |
| **Preset Tampering / Cross-Operator IDOR** | `is_preset` `403` guard + owner check in `SimulationService._assert_network_write()` / `_assert_session_access()` | Verified `PUT`/`DELETE` on presets return `403`; Op2 accessing Op1 network/session returns `403`. | **PASS** |
| **Cross-Actor Overview Status Leakage (`P55-F01`)** | `TelemetryService._build_simulated_overview()` | Aggregates active `SIMULATED_ENGINE` sessions globally across all actors; a running Demo Sandbox session causes an Operator's Overview to show `RUNNING`. Does not expose private topology details or real-agent data. | **P2 Finding** |
| **DoS / Resource Exhaustion** | Topology caps (`<=50`N/`<=100`L), catch-up cap (`<=10` ticks/call), 15-min idle auto-pause, LRU world cache (`32`), mutation rate limiter (`120 req/min`, `429`) | Verified in `test_simulation_api_and_persistence.py` and `SimulationService`. | **PASS** |
| **Secret & Command Injection Hygiene** | CI Security Hygiene Gate (`git ls-files`, `git grep`, `shell=True` ban, non-root Dockerfiles) | Verified locally & in GitHub Actions Run `51029852997`: `0` tracked `.env`/keys, `0` hardcoded secrets, `0` `shell=True`. | **PASS** |

---

## 2. Failure Recovery & Reliability Evaluation

| Failure Scenario | Observed Behavior | Status / Finding |
| :--- | :--- | :---: |
| **Backend Process Restart Mid-Session** | Clearing `_world_cache` reconstructs `SimulationWorld` deterministically from PostgreSQL (`prng_seed`, `current_tick`, chronological `fault_scenarios` replay); active faults persist and can be cleared after restart. | **PASS** (`P55-F02` note for `>5000`-tick sessions) |
| **Interrupted Persistence / Invalid Payload** | Atomic SQLAlchemy session transactions roll back cleanly on validation (`422`) or DB error; zero partial writes or duplicate `Device` rows. | **PASS** |
| **Duplicate Lifecycle Requests** | `PAUSE`, `STOP`, and `RESET` are idempotent (`200`); `STEP` on `STOPPED` session returns `409 Conflict`. | **PASS** |
| **Idle / Abandoned Sessions** | Sessions idle `>= 15 minutes` automatically transition to `PAUSED` (`auto_paused=True`, `ticks_advanced=0`). | **PASS** |
| **Browser Refresh During Running Session** | Backend session continues safely in PostgreSQL, but frontend Zustand `activeSessionId` resets to `null` until re-selected or a new session is created. | **P2 Finding (`P55-F03`)** |
| **WebGL Unavailable / Context Loss** | `SpatialNetworkCanvas` & `SpatialHardwareViewport` detect context loss/unsupported WebGL and fall back cleanly to accessible 2D SVG / static hardware schematics. | **PASS** |
| **Backend / API Unavailability** | `apiRequest` enforces 15s `AbortController` timeout and surfaces explicit `ErrorPanel` with retry (zero fabricated fallback telemetry). | **PASS** |

---

## 3. Recommended Remediation Priorities

1. **Priority 1 (`P55-F01` — P2):** Scope `TelemetryService._build_simulated_overview(principal)` by actor (`created_by_user_id` for Operators; `is_demo_sandbox=True` for Demo Sandbox).
2. **Priority 2 (`P55-F03` — P2):** Auto-reattach the latest active (`RUNNING`/`PAUSED`) session for the selected network on `/sim` page load so browser refreshes preserve live session continuity.
3. **Priority 3 (`P55-F02` — P2):** Add a replay-tick safety bound or periodic state checkpoint for very long-running simulation sessions.
4. **Priority 4 (`P55-F04`, `P55-F05` — P3):** Clean up `starlette.testclient` pytest warning filter and commit `PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` upon Phase 5 closure.
