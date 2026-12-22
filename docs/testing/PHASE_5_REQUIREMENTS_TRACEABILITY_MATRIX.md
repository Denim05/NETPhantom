# NetPhantom — Phase 5 Requirements Traceability Matrix

**Baseline Commit:** `ae8ba6e` (`main`)  
**Review Date:** 2026-12-22  
**Classification Scale:** `IMPLEMENTED AND VERIFIED` | `IMPLEMENTED, PARTIALLY VERIFIED` | `NOT IMPLEMENTED` | `NOT APPLICABLE`

---

## Traceability Table

| # | Phase 5 Requirement | Classification | Primary Implementation Files | Verification & Test Evidence |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Deterministic simulation** (isolated PRNG, reproducible seed, no global RNG mutation) | **IMPLEMENTED AND VERIFIED** | `backend/app/simulation/engine.py` (`SimulationWorld`) | `test_identical_seeds_produce_identical_frames_without_mutating_global_rng`, `test_independent_worlds_do_not_share_mutable_state` (`test_simulation_core.py`) |
| 2 | **Five fault types** (`DNS_FAILURE`, `PACKET_LOSS`, `LATENCY_SPIKE`, `LINK_CONGESTION`, `CONNECTION_FAILURE`) | **IMPLEMENTED AND VERIFIED** | `backend/app/simulation/engine.py`, `backend/app/simulation/models.py` | 5 dedicated fault + recovery unit tests in `test_simulation_core.py` + `test_invalid_fault_targets_and_parameters_rejected` |
| 3 | **Five built-in presets** (curated, read-only, validated, seeded idempotently) | **IMPLEMENTED AND VERIFIED** | `backend/app/simulation/presets.py`, `backend/app/repositories/simulation_repo.py` | `test_exactly_five_curated_presets_validate_and_step_cleanly`, `test_networks_crud_device_sync_cloning_and_rbac` |
| 4 | **Maximum 50 nodes and 100 links** (validation + schema/API rejection) | **IMPLEMENTED AND VERIFIED** | `backend/app/simulation/validator.py`, `frontend/src/components/spatial/phantomsim/layout.ts` | `test_topology_validation_rejects_node_and_link_caps`, `milestone-54-editing.test.tsx`, 50N/100L benchmark |
| 5 | **Network CRUD and cloning** (custom networks editable; presets immutable) | **IMPLEMENTED AND VERIFIED** | `backend/app/services/simulation_service.py`, `backend/app/api/v1/simulations.py` | `test_networks_crud_device_sync_cloning_and_rbac` (403 on preset `PUT`/`DELETE`, 1:1 `Device` sync, clone isolation) |
| 6 | **Simulation session lifecycle** (`START`, `PAUSE`, `RESUME`, `STEP`, `STOP`, `RESET`, idle auto-pause, refresh restoration) | **IMPLEMENTED AND VERIFIED** | `backend/app/services/simulation_service.py`, `frontend/src/pages/PhantomSimPage.tsx` | `test_session_lifecycle_blind_faults_catchup_restart_and_isolation`, `session-restoration.test.tsx` (6 tests), live `1440×900` & `390×844` refresh QA |
| 7 | **PostgreSQL persistence** (reusing existing 7 simulation tables, zero migrations) | **IMPLEMENTED AND VERIFIED** | `backend/app/repositories/simulation_repo.py`, `backend/app/models/simulation.py` | `alembic current` → `0001_initial_schema (head)` (rerun), `test_database_schema.py`, `test_simulation_api_and_persistence.py` |
| 8 | **Restart reconstruction** (deterministic recovery after process restart / cache eviction) | **IMPLEMENTED AND VERIFIED** | `backend/app/services/simulation_service.py` (`_get_or_reconstruct_world`) | `test_session_lifecycle_blind_faults_catchup_restart_and_isolation`, `test_p55_f02_pg16_checkpoint_persistence_sanitization_and_corrupted_fallback` |
| 9 | **Fault / PRNG checkpointing** (bounded O(1) cold-restart recovery, safe fallback, zero truth leak) | **IMPLEMENTED AND VERIFIED** | `backend/app/simulation/engine.py` (`export_checkpoint`/`restore_checkpoint`), `backend/app/services/simulation_service.py` | `test_p55_f02_pure_engine_checkpoint_equivalence_and_corruption_rejection`, `test_p55_f02_pg16_checkpoint_persistence_sanitization_and_corrupted_fallback`, 5K/10K-tick benchmarks (`bit_identical=True`) |
| 10 | **Blind Ground-Truth Isolation (ADR-012)** | **IMPLEMENTED AND VERIFIED** | `backend/app/repositories/fault_truth_repo.py`, `backend/app/services/simulation_service.py` | Independent AST check (rerun: strictly 1 importer), `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary`, `test_observable_telemetry_never_leaks_fault_ids_or_fault_types` |
| 11 | **3D topology** (R3F v9, Three.js, Drei v10, 6 camera presets, selection, connections) | **IMPLEMENTED AND VERIFIED** | `frontend/src/components/spatial/phantomsim/PhantomSimScene.tsx`, `SpatialNetworkCanvas.tsx` | `phantomsim-spatial.test.tsx` (6 tests), live 6-viewport browser QA (M5.3, M5.4, P5.5.1) |
| 12 | **Ten hardware profiles** (original procedural PBR models + registry + static schematics) | **IMPLEMENTED AND VERIFIED** | `frontend/src/components/spatial/hardware-library.tsx`, `hardware-registry.ts`, `backend/app/simulation/models.py` | `spatial-system.test.tsx` (all 10 models verified), `test_canonical_json_determinism_and_hardware_profile_mapping` |
| 13 | **Spatial editing and layout persistence** (add/edit/remove nodes & links, 3D drag/nudge, reload persistence) | **IMPLEMENTED AND VERIFIED** | `frontend/src/components/phantomsim/TopologyEditControls.tsx`, `frontend/src/stores/phantomsim-store.ts`, `layout.ts` | `milestone-54-editing.test.tsx` (5 tests), live M5.4 browser reload persistence QA |
| 14 | **Overview integration** (actor-scoped simulated Zone B KPIs, honest empty states) | **IMPLEMENTED AND VERIFIED** | `backend/app/services/telemetry_service.py`, `frontend/src/pages/OverviewPage.tsx` | `test_p55_f01_actor_scoped_simulated_overview_isolation`, `test_device_provenance_separation_overview_and_preferences` |
| 15 | **Device Center integration** (separate Virtual Simulation Nodes tab, 3D hardware drawer, PhantomSim deep-link) | **IMPLEMENTED AND VERIFIED** | `frontend/src/pages/DeviceCenterPage.tsx`, `frontend/src/stores/phantomsim-store.ts` | `milestone-54-editing.test.tsx`, M5.4 live browser QA |
| 16 | **Mobile fallback** (`<768px` static schematic + bottom sheet, `0` `<canvas>`, zero Three.js download) | **IMPLEMENTED AND VERIFIED** | `frontend/src/pages/PhantomSimPage.tsx`, `frontend/src/components/spatial/MobileHardwareSchematic.tsx` | `phantomsim-spatial.test.tsx`, live `390×844` refresh QA (`0` `<canvas>`, `0px` horizontal overflow) |
| 17 | **`REAL_AGENT` / `SIMULATED_ENGINE` separation** (DB, API, UI) | **IMPLEMENTED AND VERIFIED** | `backend/alembic/versions/0001_initial_schema.py`, `telemetry_service.py`, `devices.py` | `test_database_schema.py` (negative provenance constraints), `test_telemetry_series_api.py`, `test_p55_f01_actor_scoped_simulated_overview_isolation` |
| 18 | **Demo Sandbox isolation** (1-click demo entry, `403` on real-agent/settings, isolated overview & networks) | **IMPLEMENTED AND VERIFIED** | `backend/app/core/rbac.py`, `backend/app/services/simulation_service.py`, `telemetry_service.py` | `test_demo_sandbox_strict_isolation_from_real_agents_and_settings`, `test_p55_f01_actor_scoped_simulated_overview_isolation`, `App.test.tsx` |
| 19 | **Authentication and ownership enforcement** (HttpOnly JWT cookies, Argon2id, RBAC, IDOR guards) | **IMPLEMENTED AND VERIFIED** | `backend/app/core/security.py`, `backend/app/api/v1/auth.py`, `simulation_service.py` | `test_core_security.py`, `test_milestone_33_apis.py`, `test_simulation_api_and_persistence.py` |
| 20 | **Performance and memory targets** (`<=150 ms` tick, `<=256 MiB` RSS, bounded catch-up & cold restart) | **IMPLEMENTED AND VERIFIED** | `backend/app/simulation/engine.py`, `backend/app/services/simulation_service.py` | `test_50_node_100_link_performance_under_150ms_budget`, Phase 5.5 (`9.558 ms` p95, `91.48 MiB` peak RSS), Phase 5.5.1 (`1.95–44.79 ms` 5K/10K cold restart) |

---

## Summary Totals
- **IMPLEMENTED AND VERIFIED:** `20 / 20` (`100%`)
- **IMPLEMENTED, PARTIALLY VERIFIED:** `0`
- **NOT IMPLEMENTED:** `0`
- **NOT APPLICABLE:** `0`
