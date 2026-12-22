# NETPHANTOM — PHASE 5.5 PERFORMANCE REPORT

**Date:** 2026-12-22  
**Audited Commit:** `135811e` (`main`)  
**Benchmark Host:** Windows 11 x64, Python 3.13.14 (`backend/.venv`), Node 22 / Vite 6.4.6, PostgreSQL 16 (Docker `netphantom-postgres` on `127.0.0.1:5434`).

---

## 1. Methodology

1. **Pure-Python `SimulationWorld` Scaling Benchmark** (40 timed ticks per topology after determinism verification across 2 independent seeded instances):
   - Measured `p50`, `p95`, and `max` tick execution time for `5N/5L`, `10N/14L`, `25N/45L`, and worst-case `50N/100L` topologies.
   - Measured process RSS (`WorkingSetSize` via Windows `GetProcessMemoryInfo`) before and after instantiating and stepping 10 concurrent `25N/45L` worlds.
2. **PostgreSQL 16 Persistence & Concurrent Session Benchmark** (verified against live PG16 in Milestone 5.2 with unchanged backend code on `135811e`):
   - Measured network CRUD, clone, session start/stop, single-tick persistence, 10-tick bounded catch-up, 5 concurrent active sessions, SQLAlchemy query counts, and full-stack RSS.
3. **Frontend Production Bundle & Spatial Layout Benchmark** (`npm run build` + `phantomsim-spatial.test.tsx`):
   - Measured minified + gzipped chunk sizes for initial entry vs. lazy-loaded 3D chunks and 50-node / 100-link spatial layout + 6-preset camera computation.

---

## 2. Actual Measurements vs. Architecture Targets

### A. Simulation Engine Tick Latency (Pure Python + NetworkX, Zero NumPy)

| Topology Scale | p50 Tick | p95 Tick | Max Tick | Architecture Target (`NFR-007`) | Status |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `5 nodes / 5 links` | `0.528 ms` | `1.122 ms` | `2.636 ms` | `<= 150 ms` | **PASS (133× headroom)** |
| `10 nodes / 14 links` | `1.153 ms` | `1.599 ms` | `2.924 ms` | `<= 150 ms` | **PASS (93× headroom)** |
| `25 nodes / 45 links` | `3.362 ms` | `4.130 ms` | `5.168 ms` | `<= 150 ms` | **PASS (36× headroom)** |
| `50 nodes / 100 links` (Max Cap) | `7.483 ms` | **`9.558 ms`** | `12.159 ms` | `<= 150 ms` | **PASS (15.7× headroom)** |

### B. Persistence, Catch-Up & Memory Consumption (PostgreSQL 16 + FastAPI)

| Metric | Measured Result | Architecture Target | Status |
| :--- | :---: | :---: | :---: |
| Engine Process RSS (base → 10 concurrent 25N/45L worlds) | `41.71 MiB` → `45.67 MiB` (`+3.96 MiB`) | `<= 256 MiB` total | **PASS** |
| Full FastAPI + SQLAlchemy + PG16 RSS (5 active sessions) | `84.99 MiB` → **`91.47 MiB`** (`91.48 MiB` peak) | `<= 256 MiB` (Embarko) | **PASS** |
| Single Tick Persistence (`cascading-core-outage`, 9N/8L) | `39.92 ms` median (`10` SQL queries) | `<= 150 ms` | **PASS** |
| 10-Tick Bounded Catch-Up (`cascading-core-outage`) | `179.53 ms` (`46` SQL queries, capped at `10` ticks) | Bounded `<= 10` ticks/call | **PASS** |
| 5 Concurrent Active Sessions (parallel `STEP`) | `258.89 ms` wall (`99.06–243.91 ms`/session) | No target defined (informational) | **PASS** |

### C. Frontend Bundle & 3D Spatial Performance (`135811e`)

| Artifact / Operation | Measured Result | Target / Constraint | Status |
| :--- | :---: | :---: | :---: |
| Initial Entry JS (`index` + `react-vendor` + `radix-vendor`) | `793.20 kB` min / `230.39 kB` gzip | No Three.js in entry bundle | **PASS** |
| Lazy `PhantomSimScene` Chunk | `10.49 kB` (`4.16 kB` gzip) | Lazy-loaded desktop-only | **PASS** |
| Lazy `hardware-library` Chunk | `15.68 kB` (`4.32 kB` gzip) | Lazy-loaded desktop-only | **PASS** |
| Lazy `r3f-drei-vendor` Chunk | `380.44 kB` (`128.18 kB` gzip) | Lazy-loaded desktop-only | **PASS** |
| Lazy `three-core` Chunk | `764.66 kB` (`196.09 kB` gzip) | Zero bytes on mobile `<768px` | **PASS** |
| 50-Node / 100-Link 3D Layout + 6 Camera Presets | `5 ms` | Responsive (`< 50 ms`) | **PASS** |

---

## 3. Bottlenecks & Deviations

- **No architecture target violated.** All measured tick latencies, memory footprints, and lazy-loading invariants sit well inside approved limits.
- **Potential Future Bottleneck (`P55-F02`):** Cold-restart replay in `SimulationService` steps linearly from `0` to `current_tick`. At `9.5 ms/tick` (50N/100L), a 1,000-tick cold replay would take ~9.5 seconds on a single worker. Bounding or checkpointing long-running sessions is recommended before multi-hour production simulations.
