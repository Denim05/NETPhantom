# NetPhantom — Milestone 5.1 Pure-Python Deterministic Simulation Core Report

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-TEST-M51-01` |
| **Phase / Milestone** | Phase 5, Milestone 5.1 — Pure-Python Deterministic Simulation Core (`backend/app/simulation/`) |
| **Date** | `2026-12-22` |
| **Baseline Commit** | `47ecfcd` (`main...origin/main`; Phase 4 conditionally closed; `0001_initial_schema.py` unchanged) |
| **Target Runtime** | Python `3.13.14` + `networkx 3.7` + `pydantic 2.14.4` (zero FastAPI, SQLAlchemy, PostgreSQL, or NumPy imports) |
| **Acceptance Status** | **`PASS`** *(16/16 simulation unit tests PASS; Ruff `0` errors; Strict Mypy `0` issues across `66` files; 50-node / 100-link benchmark `2.114 ms` median / `3.080 ms` p95 vs `< 150 ms` target)* |

---

## 1. Architecture Implemented (`backend/app/simulation/`)

Implemented a completely decoupled pure-Python discrete-time simulation core strictly following [08_SIMULATION_ENGINE_ARCHITECTURE.md](file:///d:/NETPhantom/docs/architecture/08_SIMULATION_ENGINE_ARCHITECTURE.md) and [PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md](file:///d:/NETPhantom/docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md):

| Module | Responsibilities |
| :--- | :--- |
| [models.py](file:///d:/NETPhantom/backend/app/simulation/models.py) | Typed Pydantic v2 DTOs (`extra="forbid"`): `TopologyNodeDTO`, `TopologyLinkDTO`, `TopologyGraphDTO` (with deterministic `canonical_json()`), `TopologyValidationResult`, `FaultSpec` (strict single-target XOR + per-fault parameter validation), `ADR-022` `resolve_hardware_profile()`, and strictly blind observable output DTOs (`TickNodeMetric`, `TickLinkStatus`, `TickTelemetryFrame`, `source_type="SIMULATED_ENGINE"`). |
| [validator.py](file:///d:/NETPhantom/backend/app/simulation/validator.py) | Explicit `validate_topology()`: enforces hard caps (`<= 50` nodes, `<= 100` links, `>= 1` node), rejects duplicate node/link keys, duplicate undirected endpoint pairs, self-loops, dangling link endpoints, and invalid DNS/server references; emits non-blocking warnings for isolated nodes and unreachable/missing DNS services. |
| [engine.py](file:///d:/NETPhantom/backend/app/simulation/engine.py) | Deterministic `SimulationWorld` with isolated `random.Random(seed)` (zero global RNG mutation), immutable base topology snapshot, explicit `IDLE/RUNNING/PAUSED/STOPPED` state, `inject_fault()`, `clear_fault()`, `reset()`, and the exact **5-Phase Deterministic Tick (`step()`)** using single-source Dijkstra per unique destination on undirected `G_up`, M/M/1-inspired queueing congestion (`rho > 0.70` delay, `rho >= 0.98` tail-drop loss), multiplicative path survival probability, DNS-to-connection failure coupling, and blind observable frame emission. |
| [presets.py](file:///d:/NETPhantom/backend/app/simulation/presets.py) | Exact **5 curated benchmark presets** (`healthy-baseline-lan`, `dns-resolver-outage`, `wan-gateway-congestion`, `intermittent-access-loss`, `cascading-core-outage`) with `ADR-022` `hardware_profile` hints. Zero extra invented presets. |
| [__init__.py](file:///d:/NETPhantom/backend/app/simulation/__init__.py) | Clean public package exports. |
| [benchmark_simulation.py](file:///d:/NETPhantom/backend/scripts/benchmark_simulation.py) | Reproducible 50-node / 100-link worst-case benchmark measuring latency percentiles and `tracemalloc` heap usage. |
| [test_simulation_core.py](file:///d:/NETPhantom/backend/tests/test_simulation_core.py) | 16 comprehensive unit, determinism, fault-recovery, preset, AST import-boundary, blind ground-truth isolation, and performance tests. |

---

## 2. Five Approved Fault Modes & Verification Results

| # | Fault Mode | Valid Targets | Validated Parameters | Verified Observable Effect & Recovery | Test Status |
| :-: | :--- | :--- | :--- | :--- | :---: |
| 1 | `DNS_FAILURE` | `dns_service` node | `mode` (`TIMEOUT`\|`SERVFAIL`\|`NXDOMAIN`\|`SLOW`), `added_delay_ms` (`0..5000`), `failure_rate_pct` (`0..100`) | Endpoints report `dns_rcode=TIMEOUT/SERVFAIL`, `dns_rtt_ms=null` (on timeout), `connection_failures >= 3`, while `gateway_rtt_ms` stays healthy; recovers cleanly to `NOERROR` on `clear_fault()`. | **PASS** |
| 2 | `PACKET_LOSS` | Link or `router` node | `loss_pct` (`1..100`), `bursty` (`bool`) | Traversing endpoints observe elevated multiplicative `packet_loss_pct` with low utilization (`< 30%`); unaffected endpoints stay at `0.0%`; recovers to `0.0%` on `clear_fault()`. | **PASS** |
| 3 | `LATENCY_SPIKE` | Link, `router`, or `server` | `added_ms` (`10..2000`), `added_jitter_ms` (`0..500`) | Traversing endpoints observe sharp additive `latency_avg_ms` + RMS `jitter_ms` spike while `packet_loss_pct` remains `0.0%`; recovers to baseline on `clear_fault()`. | **PASS** |
| 4 | `LINK_CONGESTION` | Link or `router` node | `traffic_load_multiplier` (`1.1..3.0`), `queue_buffer_ms` (`50..500`) | Target link saturates (`>= 98%` util), `effective_state=DEGRADED`, nonlinear M/M/1 queueing delay (`>= 150 ms`) + tail-drop packet loss; recovers cleanly to `0.0 ms` queue delay on `clear_fault()`. | **PASS** |
| 5 | `CONNECTION_FAILURE` | Any node or link | `hard_down=True` | Target removed from `G_up`; partitioned downstream endpoints report `internet_reachable=False` and `100%` loss while local access gateway remains reachable; restores cleanly on `clear_fault()`. | **PASS** |

---

## 3. Five Curated Presets Verification (`NP-ARCH-08 §5`)

All 5 presets validated (`is_valid=True`), stepped cleanly with `source_type="SIMULATED_ENGINE"`, and verified for deterministic output:

| Preset Key | Nodes / Links | Seed | Default Fault | Verification Result |
| :--- | :---: | :---: | :--- | :---: |
| `healthy-baseline-lan` | `6 / 5` | `42` | None | **PASS** (all UP, `NOERROR`, `0%` loss) |
| `dns-resolver-outage` | `7 / 6` | `101` | `DNS_FAILURE` (`TIMEOUT` 100%) on `dns-primary` | **PASS** (`TIMEOUT` + conn failures, gateway healthy) |
| `wan-gateway-congestion` | `7 / 6` | `202` | `LINK_CONGESTION` (`1.45x`, `220 ms`) on `lk-edge-wan` | **PASS** (`>= 98%` util, queueing delay + tail drop, clean `0.0 ms` baseline) |
| `intermittent-access-loss` | `6 / 5` | `303` | `PACKET_LOSS` (`28%` bursty) on `lk-ep1-ap` | **PASS** (`ep-1` degraded, `ep-2` unaffected) |
| `cascading-core-outage` | `9 / 8` | `404` | `CONNECTION_FAILURE` on `rtr-core` | **PASS** (all 4 endpoints partitioned across 2 subnets, local gateways UP) |

---

## 4. Performance & Memory Benchmark (50 Nodes / 100 Links)

Executed via [benchmark_simulation.py](file:///d:/NETPhantom/backend/scripts/benchmark_simulation.py) (`200` timed iterations after `5` warm-up ticks, `seed=42`, `3` simultaneous active faults: congestion + bursty packet loss + latency spike):

| Metric | Measured Value | Target / Budget | Result |
| :--- | :--- | :--- | :---: |
| **Runtime & Hardware** | Windows 11 (`10.0.26300`), 20 logical CPUs, Python `3.13.14`, `networkx 3.7` | Pure Python, zero NumPy | **PASS** |
| **NumPy Imported** | **`false`** (`"numpy" not in sys.modules`) | Forbidden in Milestone 5.1 | **PASS** |
| **Graph Size** | **`50` nodes / `100` links** (exact hard cap) | Max supported graph | **PASS** |
| **Min Tick Latency** | **`1.899 ms`** | `< 150.0 ms` | **PASS** |
| **Median Tick Latency** | **`2.114 ms`** *(71× faster than budget)* | `< 150.0 ms` | **PASS** |
| **p95 Tick Latency** | **`3.080 ms`** *(48× faster than budget)* | `< 150.0 ms` | **PASS** |
| **Max Observed Latency** | **`4.353 ms`** *(34× faster than budget)* | `< 150.0 ms` | **PASS** |
| **`tracemalloc` Heap (20 ticks)** | Current `440.35 KiB` / Peak **`790.27 KiB`** (`0.77 MiB`) | Bounded heap | **PASS** |
| **Process RSS (`psutil`)** | Start `17.56 MiB` → After `networkx` + `app.simulation` import **`44.84 MiB`** (`+27.28 MiB`) → After 200 ticks **`51.61 MiB`** (`+6.77 MiB`) | Compatible with 256 MB Embarko limit | **PASS** |

*Optimization Note*: An initial naive per-endpoint Dijkstra prototype measured `115.3 ms` median with `tracemalloc` active. Precomputing `nx.single_source_dijkstra_path()` once per unique destination on undirected `G_up` reduced complexity from $O(E_{\text{endpoints}} \cdot K_{\text{targets}})$ to $O(K_{\text{unique destinations}})$ and lowered median tick latency to **`2.114 ms`**.

---

## 5. Security, Blind Isolation & Dependency Documentation

- **Dependency Change**: Added `networkx>=3.4.0,<4.0.0` (installed `3.7`, pure-Python `py3-none-any.whl`) to [requirements.txt](file:///d:/NETPhantom/backend/requirements.txt). Used strictly in [validator.py](file:///d:/NETPhantom/backend/app/simulation/validator.py) (`nx.Graph`, `nx.has_path`) and [engine.py](file:///d:/NETPhantom/backend/app/simulation/engine.py) (`nx.Graph`, `nx.single_source_dijkstra_path`). Added `[[tool.mypy.overrides]]` for `networkx` in [pyproject.toml](file:///d:/NETPhantom/backend/pyproject.toml). Zero NumPy or unrelated packages added.
- **ADR-012 Blind Ground-Truth Isolation**:
  - `test_observable_telemetry_never_leaks_fault_ids_or_fault_types` recursively inspects every key and string value in `TickTelemetryFrame` across all 5 presets with active faults and verifies zero occurrence of `fault_id`, `fault_type`, `fault_scenarios`, `ground_truth`, or any fault mode name.
  - `test_simulation_package_has_zero_web_db_or_numpy_imports` parses the Python AST of every file in `backend/app/simulation/` and confirms zero imports of `fastapi`, `sqlalchemy`, `asyncpg`, `alembic`, `numpy`, `pandas`, `sklearn`, or `fault_truth_repo`.
- **Database Schema & Migrations**: Unchanged (`0001_initial_schema.py` only; zero API routes, zero DB models, zero frontend changes).

---

## 6. Verification & Regression Status

- **Milestone 5.1 Unit & Benchmark Tests (`tests/test_simulation_core.py`)**: **`16 / 16 PASS`**.
- **Backend Ruff (`ruff check .`)**: **`0` errors**.
- **Backend Strict Mypy (`mypy app`)**: **`0` issues across `66` source files**.
- **Agent Regression Suite**: **`54 / 54 PASS`** (zero agent files modified).
- **Existing PostgreSQL 16 Backend Integration Tests (`42` tests)**: **Not re-executed live in this turn** because Docker Desktop's Linux engine was offline after system restart while a native Windows `postgres` service (PID `25260`) held port `5433`. Zero database, auth, API, or agent files were modified in Milestone 5.1 (last verified `42/42 PASS` at commit `47ecfcd`).
