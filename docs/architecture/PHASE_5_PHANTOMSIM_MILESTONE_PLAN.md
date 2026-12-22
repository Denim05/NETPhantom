# NetPhantom — Phase 5 (`PhantomSim`) Architecture Revalidation & Milestone Plan

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PLAN-P5` |
| **Phase** | Phase 5 — PhantomSim Virtual Network Simulation Engine |
| **Date** | `2026-12-22` |
| **Baseline Verified** | `main` at `47ecfcd` (Phase 4 Conditionally Closed; `0` pending migrations; `54/54` Agent, `42/42` Backend, `30/30` Frontend passing) |
| **Design Identity** | **PHANTOM GLASS — ORBIT SPATIAL INTELLIGENCE (Concept C — Hybrid NetPhantom Identity)** |
| **Reference Specs** | [08_SIMULATION_ENGINE_ARCHITECTURE.md](file:///d:/NETPhantom/docs/architecture/08_SIMULATION_ENGINE_ARCHITECTURE.md), [05_API_SPECIFICATION.md](file:///d:/NETPhantom/docs/architecture/05_API_SPECIFICATION.md), [10_PHANTOMSIM_DESIGN.md](file:///d:/NETPhantom/docs/design/10_PHANTOMSIM_DESIGN.md), [12_TECHNICAL_DECISIONS.md](file:///d:/NETPhantom/docs/architecture/12_TECHNICAL_DECISIONS.md) |

---

## 1. Repository & Architecture Revalidation Summary

### 1.1 PostgreSQL Schema & Provenance Constraints (Zero Migrations Needed)
Verified against [simulation.py](file:///d:/NETPhantom/backend/app/models/simulation.py), [telemetry.py](file:///d:/NETPhantom/backend/app/models/telemetry.py), [device.py](file:///d:/NETPhantom/backend/app/models/device.py), and [enums.py](file:///d:/NETPhantom/backend/app/models/enums.py):

- **All Required Tables Already Migrated (`0001_initial_schema.py`)**: `simulated_networks`, `simulation_nodes`, `simulation_links`, `fault_scenarios`, `devices`, `monitoring_sessions`, and `network_metrics`. **Zero PostgreSQL schema changes or Alembic migrations are required for Phase 5.**
- **SQL-Level Provenance Isolation Enforced**:
  - `devices_provenance`: `SIMULATED_ENGINE` devices require `simulation_node_id IS NOT NULL AND agent_registration_id IS NULL`.
  - `sessions_provenance`: `SIMULATED_ENGINE` sessions require `simulated_network_id IS NOT NULL AND agent_registration_id IS NULL`.
  - `fault_single_target`: Every `fault_scenarios` row targets strictly one node OR one link (`XOR`).
  - `sessions_tick_bounds` (`200–60000 ms`), `sessions_speed_enum` (`1.0, 2.0, 5.0`), `sim_node_type_valid` (`endpoint | router | server | dns_service`), `sim_link_no_self_loop`, `sim_link_bw_pos`, and `sim_link_loss_range` (`0..100`) are already enforced in PostgreSQL.
- **Key Implementation Nuances Identified During Revalidation**:
  1. **`devices.simulation_node_id` is `UNIQUE`**: Each `SimulationNode` maps 1:1 to a `Device(source_type='SIMULATED_ENGINE', simulation_node_id=node.id)` row. When a preset or custom topology is created/updated/cloned, `SimulationRepository` must synchronize its `Device` rows atomically; multiple `MonitoringSession` runs on the same network cleanly share those `Device` IDs while partitioning telemetry by `session_id`.
  2. **Demo Sandbox Ownership (`DEC-003`)**: `demo_viewer` sessions carry `principal.user_id = None` and `is_demo_sandbox = True`. Demo Sandbox users may read/run all 5 presets, clone temporary sandbox topologies (`owner_user_id = None`, `is_preset = False`, tagged in `canvas_viewport.demo_session_sub`), control their own sandbox sessions, and inject/clear faults—without ever accessing real agents or operators' private topologies.
  3. **Hardware Profile Mapping (`ADR-022`)**: Visual 3D hardware profiles (`NP-3D-GW-01`, `NP-3D-RTR-01`, `NP-3D-SW-01`, `NP-3D-FW-01`, `NP-3D-SRV-01`, `NP-3D-AP-01`, `NP-3D-WS-01`, etc.) map cleanly via `simulation_nodes.config["hardware_profile"]` with deterministic fallback from `node_type`.

### 1.2 Existing Backend & Frontend Integration Readiness
- **Telemetry & Overview Services**: [telemetry_service.py](file:///d:/NETPhantom/backend/app/services/telemetry_service.py) already implements `_build_simulated_overview()` and `get_series(source_type=SIMULATED_ENGINE)`.
- **Realtime Transport**: `RealtimeEventBus` and `GET /api/v1/realtime/poll` already support Embarko-compatible HTTP cursor polling (`REALTIME_TRANSPORT_MODE=http_polling`).
- **Frontend Placeholder**: [PhantomSimPage.tsx](file:///d:/NETPhantom/frontend/src/pages/PhantomSimPage.tsx) already establishes the responsive mobile/desktop layout shell and zero-fabrication posture.

### 1.3 Verified Dependency Delta (Approved Architecture Only)
- **Backend**: Add `networkx` to `backend/requirements.txt` (approved in `NP-ARCH-08`; pure Python, lightweight, lazy-importable). `numpy` is NOT required in Phase 5—using Python stdlib `math` + `random.Random(seed)` + `networkx` minimizes RAM footprint under the 256 MB Embarko ceiling.
- **Frontend**: Add `@xyflow/react` v12 in Milestone 5.3 (approved in Phase 0–2 & `ADR-021`), strictly lazy-loaded (`React.lazy()`) so mobile `<768px` and non-sim routes incur `0` bytes. `three`, `@react-three/fiber`, and `@react-three/drei` are already installed.

### 1.4 Downstream Dependencies (Phase 6 `PhantomTrace`/`PhantomDetect` & Phase 7 `PhantomAI`)
- **Blind Ground-Truth Isolation (`ADR-012`, `SIM-008`)**: All `fault_scenarios` queries live exclusively in `backend/app/repositories/fault_truth_repo.py`. Observable `TickTelemetryFrame` and `network_metrics.probe_details` must NEVER include `fault_id`, `fault_type`, or ground-truth fault metadata. Enforced by an automated AST/import-boundary test.
- **PhantomTrace Contract**: Simulated `network_metrics.probe_details` will record observable hop-path evidence (`resolved_path_hops`, `local_gateway_key`, `dns_node_key`, `dns_target_domain`, `link_metrics`) so Phase 6 `PhantomTrace` consumes simulated traces cleanly without schema changes.
- **PhantomDetect Contract**: Deterministic `>= 20`-tick warm-up baselines with seeded diurnal variance (`±5%`) provide clean statistical baselines for Phase 6 anomaly detectors without implementing ML or AI prematurely in Phase 5.

---

## 2. Incremental Phase 5 Milestone Plan & Acceptance Criteria

Each milestone is independently testable, committed separately, and ends at a mandatory approval gate.

### Milestone 5.1 — Pure-Python Deterministic Simulation Core (`backend/app/simulation/`)
- **Scope**:
  - Install `networkx` in `backend/requirements.txt`.
  - Define canonical `TopologyGraphDTO`, node/link specs, fault specs (`DNS_FAILURE`, `PACKET_LOSS`, `LATENCY_SPIKE`, `LINK_CONGESTION`, `CONNECTION_FAILURE`), and blind observable `TickTelemetryFrame` Pydantic v2 models.
  - Implement topology validator (`<= 50` nodes, `<= 100` links, no self-loops, valid bounds, non-blocking isolated/no-DNS warnings).
  - Implement pure-Python `SimulationWorld` with isolated `random.Random(seed)` and the 5-phase deterministic `step()` tick engine (Phase 1 fault modifiers, Phase 2 NetworkX shortest-path routing, Phase 3 M/M/1 queueing congestion, Phase 4 multi-hop multiplicative loss & DNS-to-connection coupling, Phase 5 observable frame emission).
  - Define all 5 curated benchmark presets (`healthy-baseline-lan`, `dns-resolver-outage`, `wan-gateway-congestion`, `intermittent-access-loss`, `cascading-core-outage`) with `ADR-022` `hardware_profile` hints.
- **Acceptance Criteria**:
  - Zero FastAPI or SQLAlchemy imports inside `backend/app/simulation/`.
  - Identical `(topology, seed, fault_schedule)` produces bit-identical telemetry across independent runs.
  - All 5 fault modes produce their distinct documented observable signatures without leaking fault labels into `TickTelemetryFrame`.
  - Worst-case 50-node / 100-link topology steps in `<= 150 ms/tick` (`NFR-007`) with bounded RSS.
  - Ruff, strict Mypy, and full unit test suite pass; existing real-agent and backend tests remain 100% green.

### Milestone 5.2 — Persistence, Isolated `fault_truth_repo`, Catch-Up Stepping & `/api/v1/simulations` API
- **Scope**:
  - Implement `SimulationRepository` (networks, nodes, links, 1:1 `SIMULATED_ENGINE` `Device` sync, preset seeding, sessions, metric batch writes) and strictly isolated `fault_truth_repo.py` (`ADR-012`).
  - Implement `SimulationService` with deterministic `step_to_now()` catch-up (`<= 10` ticks/call, 15-minute idle auto-pause per `ADR-014`), session lifecycle controls (`PAUSE`, `RESUME`, `STEP`, `STOP`, `RESET`, `speed_multiplier`), and `RealtimeEventBus` publishing (`sim:session:{id}`, `sim:overview`).
  - Expose all 10 REST endpoints under `/api/v1/simulations/*` per [05_API_SPECIFICATION.md §5](file:///d:/NETPhantom/docs/architecture/05_API_SPECIFICATION.md) with strict `[Operator | Demo]` RBAC and preset read-only protection.
- **Acceptance Criteria**:
  - Zero PostgreSQL schema changes / migrations (`0001_initial_schema.py` unchanged).
  - Automated AST/import-boundary test proves `fault_truth_repo` is imported ONLY by `simulation_service` (and future CI evaluator), never by telemetry/AI/overview services.
  - PostgreSQL 16 integration tests verify all 10 endpoints, Demo Sandbox isolation, operator ownership checks, catch-up stepping, and zero cross-contamination with `REAL_AGENT` data.

### Milestone 5.3 — PhantomSim 2D Interactive Workbench & Fault Injection UI (Concept C + React Flow)
- **Scope**:
  - Install lazy-loaded `@xyflow/react` v12 (`0` bytes on mobile `<768px` and non-sim routes).
  - Replace the Phase 5 placeholder in `PhantomSimPage.tsx` with the functional **Concept C — Phantom Glass Orbit Spatial Intelligence** workbench: Transport Toolbar (`Start/Pause/Step/Reset/Speed/Seed`), Preset Selector + Custom Topology Builder/Clone/Validator, custom React Flow nodes & health-styled edges, Tabbed Right Inspector (`Config` | `Faults` for all 5 modes + Clear | `Live Metrics` Recharts + Orbit `RadialHealthGauge`), Event Timeline, and `<768px` Mobile Nodes/Links List + Bottom Sheet (`UX-DEC-07`).
  - Connect exclusively to real `/api/v1/simulations/*` and `/api/v1/realtime/poll` HTTP cursor polling APIs.
- **Acceptance Criteria**:
  - Works end-to-end in both **Operator** and **Demo Sandbox** sessions.
  - All 5 presets load, step deterministically, and visually reflect all 5 injected/cleared faults in real time.
  - Strict `SIMULATED` violet provenance rails and badges; zero `REAL_AGENT` leakage.
  - 6-viewport browser QA (`360px`–`1920px`): `0px` horizontal overflow, `0` console errors, accessible keyboard controls.

### Milestone 5.4 — Opt-In Lazy 3D Spatial Topology Mode (`ADR-021`/`ADR-022`) & Overview / Device Center Integration
- **Scope**:
  - Add opt-in desktop `2D Graph | 3D Spatial` view toggle in PhantomSim consuming the exact same `TopologyGraphDTO` and existing 10-model PBR hardware library (`hardware_profile` mapping), with link health beams, node inspection click targets, and automatic WebGL/mobile fallback.
  - Verify `Overview` (`Simulated` KPI block) and `Device Center` (`Virtual Simulation Nodes` tab) display live persisted `SIMULATED_ENGINE` data while keeping `Real Local Agents` and `Local Monitor` untouched.
- **Acceptance Criteria**:
  - 3D topology remains strictly lazy-loaded desktop-only (`0` `<canvas>` on mobile `<768px`).
  - Clicking any node in 2D or 3D synchronizes the exact same Concept C inspector and fault controls.

### Milestone 5.5 — Phase 5 Integration Verification, Performance Profiling & Final Acceptance
- **Scope**:
  - End-to-end verification across all 5 presets and all 5 fault modes (Operator + Demo Sandbox), 50-node / 100-link tick-latency & 256 MB memory budget verification, blind-isolation audit, and full regression sweep (Agent `54/54` + Backend + Frontend + 6-viewport Browser QA).
  - Produce `docs/testing/PHASE_5_PHANTOMSIM_ACCEPTANCE_REPORT.md` and stop at the Phase 5 closure gate (do NOT start Phase 6).

---

## 3. Security & Performance Risk Register

| Risk ID | Category | Risk Description | Planned Mitigation |
| :--- | :---: | :--- | :--- |
| **`P5-RSK-01`** | **Performance / DoS** | Oversized custom topologies or rapid `STEP`/catch-up spam exhausting single-worker CPU or 256 MB RAM. | Hard topology caps (`<= 50` nodes, `<= 100` links), `step_to_now()` capped at `<= 10` ticks/call, 15-minute idle auto-pause, bounded concurrent active sessions per actor, stdlib math + `networkx` (no `numpy` import in Phase 5). |
| **`P5-RSK-02`** | **Data Integrity** | Accidental mixing of `SIMULATED_ENGINE` rows into `REAL_AGENT` queries or vice versa. | PostgreSQL `CHECK` constraints (`devices_provenance`, `sessions_provenance`), mandatory `source_type` filtering, negative PG16 integration tests. |
| **`P5-RSK-03`** | **Scientific / RCA Integrity** | Leaking injected `fault_scenarios` ground truth into `network_metrics.probe_details` or API telemetry responses. | Isolated `fault_truth_repo.py` (`ADR-012`), strict Pydantic output DTOs on `TickTelemetryFrame`, automated AST import-boundary test in CI. |
| **`P5-RSK-04`** | **Authorization (IDOR)** | Demo Sandbox or another Operator mutating global presets or another user's custom topology/session. | Presets strictly read-only (`403`/`409` on `PUT`, must `/clone`); per-owner / per-demo-session authorization checks enforced server-side on all topology, session, and fault mutations. |
| **`P5-RSK-05`** | **Frontend Bundle / Mobile** | Eagerly loading React Flow or 3D scene increasing initial JS or breaking `360px` mobile UX. | `React.lazy()` code-splitting for both `@xyflow/react` and 3D spatial view; mobile `<768px` defaults to zero-canvas List + Bottom Sheet (`UX-DEC-07`). |
