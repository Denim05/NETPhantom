# NetPhantom — Empirical Linux Memory Profile & 256 MB Cgroup Validation

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DEPLOY-02` |
| **Milestone** | Phase 3, Milestone 3.4 — Embarko Hosting Constraints Validation |
| **Version** | `1.1.0` (Updated with Post-Optimization Empirical Verification) |
| **Measurement Date** | `2026-12-21` |
| **Status** | Post-Optimization Verified — Hard 256 MB Stress Test Passed (`OPT-DEC-01`–`OPT-DEC-04`) |
| **Traceability** | `DEC-001`, `ADR-017`, `RSK-001`, `NFR-001`, `NP-ARCH-11` |

---

## 1. Executive Verdict

**Can NetPhantom's current unoptimized full stack operate safely inside Embarko's hard 256 MB RAM ceiling?**

- **NO (Unoptimized Full Stack — FAILS WITH LINUX OOM KILL `Exit 137`)**: Under a strict zero-swap Linux container cap (`--memory=256m --memory-swap=256m`), loading the full approved ML/AI dependency set (`FastAPI` + `SQLAlchemy 16 models` + `asyncpg` + `NetworkX` + `NumPy` + `google-genai` + `Pandas` + `Scikit-learn IsolationForest`) consumes **`251.56–256.22 MiB` `VmRSS`** (`198.72 MiB` cgroup v2 `memory.current`). The instant an operator login executes Argon2id (`memory_cost=65536` = 64 MiB), the container breaches `256.0 MiB` and is **immediately terminated by the Linux OOM killer (`Exit Code 137`)**.
- **YES (Core Backend Without ML)**: The current Milestone 3.3 backend (FastAPI + SQLAlchemy 16 models + `asyncpg` + Auth + HTTP polling) runs cleanly in a single live Uvicorn worker at **`95.12 MiB` worker `VmRSS`** (`97.05 MiB` cgroup steady) — well inside 256 MB.
- **YES (With Targeted Stakeholder-Approved Optimizations)**: Tuning Argon2id to OWASP 2024 `m=19456` KiB (19 MiB), removing import-time dummy hash generation, eliminating Pandas from runtime hot paths (using NumPy directly), and sizing the DB pool to `pool_size=2` keeps peak cgroup memory at **`201.29 MiB` (`54.71 MiB` headroom)** while keeping `scikit-learn`, `networkx`, `numpy`, `google-genai`, and `PostgreSQL` 100% intact. Calling Gemini via `httpx` REST instead of `google-genai` SDK drops peak cgroup memory further to **`174.39 MiB` (`81.61 MiB` headroom)**.

---

## 2. Test Environment, Conditions & Instrumentation

All measurements were collected inside an ephemeral Linux x86_64 Docker container (`python:3.13-slim`, glibc 2.41) connected over Docker bridge network `netphantom_default` to live `PostgreSQL 16.16` (`netphantom-postgres`).

| Parameter | Measured Value |
| :--- | :--- |
| **Container Base Image** | `python:3.13-slim` (Linux x86_64, `Linux-6.6.87.2-microsoft-standard-WSL2-x86_64-with-glibc2.41`) |
| **Python Runtime** | `Python 3.13.18 [GCC 14.2.0]` |
| **PostgreSQL Server** | `PostgreSQL 16.16` (`postgres:16-alpine`) |
| **Memory Enforcement** | `--memory=256m --memory-swap=256m` (exact 256 MiB hard cap, **0 MiB swap**) |
| **Accounting Metrics** | Kernel `/proc/self/status` (`VmRSS`, `VmHWM`, `RssAnon`, `RssFile`) AND cgroup v2 `/sys/fs/cgroup/memory.current`, `/sys/fs/cgroup/memory.peak`, `/sys/fs/cgroup/memory.max` |
| **Pinned Probed Packages** | `fastapi==0.168.4`, `uvicorn==0.58.0`, `pydantic==2.14.4`, `pydantic-settings==2.16.4`, `sqlalchemy==2.1.10`, `asyncpg==0.32.0`, `alembic==1.20.1`, `argon2-cffi==25.1.0`, `PyJWT==2.15.1`, `httpx==0.29.0`, `networkx==3.7`, `numpy==2.5.5`, `pandas==2.3.3`, `scikit-learn==1.10.0`, `scipy==1.18.1`, `google-genai==1.75.0` |

> [!NOTE]
> **Why both `VmRSS` and cgroup `memory.current` matter**: Linux cgroup v2 OOM enforcement tracks anonymous memory (`RssAnon`) + active file cache + kernel slab (`memory.current`), whereas process `VmRSS` includes shared read-only `.so` file mappings (`RssFile`) that the kernel can evict under pressure. Measuring **both** explains why a process with `VmRSS = 251.56 MiB` (`RssAnon = 186.25 MiB`, `cg_current = 198.72 MiB`) barely stays alive until a 64 MiB anonymous Argon2id allocation pushes `cg_current` past `256.0 MiB` and triggers `SIGKILL (137)`.

---

## 3. Isolated Per-Module Memory & Cold-Import Overhead

Each dependency was imported and exercised in a fresh Linux Python 3.13 process (`bare_python` baseline: `24.57–24.80 MiB` `VmRSS`, `24.95–25.18 MiB` `VmHWM`):

| Module & Representative Workload | Bare RSS (MiB) | Post-Import `VmRSS` (MiB) | Peak `VmHWM` (MiB) | Net Steady Delta (MiB) | Net Peak Delta (MiB) | Cold Import + Exec (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `networkx` (50-node graph + all-pairs shortest paths) | 24.80 | 36.37 | 36.37 | **+11.57** | **+11.19** | 194.8 |
| `numpy` (50×120×7 float64 rolling windows + mean) | 24.79 | 39.01 | 39.01 | **+14.22** | **+13.84** | 137.6 |
| `pandas` (DataFrame + 20-period rolling mean) | 24.80 | 73.41 | 73.41 | **+48.61** | **+48.23** | 449.4 |
| `google-genai` (SDK import + offline `Client` init) | 24.80 | 76.48 | 76.48 | **+51.68** | **+51.30** | 724.4 |
| `scikit-learn` (`IsolationForest(100)` fit + `decision_function` on 120×7) | 24.57 | 123.92 | 123.92 | **+99.35** | **+98.97** | 1,081.1 |
| `argon2-cffi` (**Current backend default**: `m=65536` KiB = 64 MiB, `t=2, p=1`) | 24.80 | 25.36 | **89.33** | +0.56 | **+64.15** | 170.1 |
| `argon2-cffi` (**OWASP 2024 tuned**: `m=19456` KiB = 19 MiB, `t=2, p=1`) | 24.57 | 43.88 | **44.10** | +19.31 | **+19.15** | 58.4 |

### Key Isolated Findings
1. **`scikit-learn` (pulling in `scipy` + OpenBLAS)** is the single heaviest dependency (`+99.35 MiB` isolated; `+75.78 MiB` incremental after `numpy` is already loaded).
2. **`google-genai` SDK** imports `pydantic`, `httpx`, protobuf/types, and schema wrappers, adding `+51.68 MiB` isolated (`+27.66 MiB` incremental inside FastAPI).
3. **`pandas`** adds `+48.61 MiB` isolated (`+35.01 MiB` incremental after `numpy`), yet NetPhantom's rolling metric windows and anomaly feature matrices can be represented natively in `numpy`.
4. **`argon2-cffi` at `memory_cost=65536` (64 MiB)** allocates a transient **64 MiB anonymous buffer** on every password hash or verification. Reducing `memory_cost` to the OWASP 2024 Password Storage Cheat Sheet minimum (`19456` KiB = 19 MiB, `t=2`, `p=1`) saves **`45.0 MiB` of peak transient RAM** and `111.7 ms` per login while maintaining strong Argon2id resistance.

---

## 4. Cumulative Stage-by-Stage Backend Footprint (Unrestricted Linux Container)

Measured sequentially in a single process loading NetPhantom's real `backend/app/factory.py`, all 16 SQLAlchemy ORM models, live PostgreSQL 16 connection pool (`pool_size=5`), representative API calls (`GET /health/live`, `/health/ready`, `POST /api/v1/auth/demo-session`, `GET /api/v1/telemetry/overview`, `/api/v1/settings/system`, `/api/v1/realtime/poll`), a 500-event ring buffer, and sequential lazy ML/AI imports:

| Stage | Component Exercised | Elapsed (ms) | `VmRSS` (MiB) | Step Delta RSS (MiB) | `VmHWM` Peak (MiB) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `0` | Bare Python 3.13.18 interpreter | 2.1 | 25.25 | — | 25.25 |
| `1` | Minimal `fastapi` + `uvicorn` + `pydantic` | 465.2 | 47.47 | +22.22 | 47.97 |
| `2` | SQLAlchemy 16 models + `create_app()` (**incl. import-time Argon2id dummy hash!**) | 1,337.4 | 87.77 | +40.30 | **151.30** |
| `3` | PostgreSQL 16 pool warmed (5 concurrent `asyncpg` connections) | 76.3 | 92.14 | +4.37 | 151.30 |
| `4` | Auth Argon2id 64 MiB + JWT + 500-event ring + 6 representative HTTP endpoints | 452.9 | 96.05 | +3.91 | 156.05 |
| `5a` | Lazy `networkx` (50-node topology + shortest paths) | 124.7 | 104.80 | +8.75 | 156.05 |
| `5b` | Lazy `numpy` (50×120×7 rolling metric tensors) | 134.2 | 117.77 | +12.97 | 156.05 |
| `5c` | Lazy `google-genai` offline client init | 422.0 | 145.43 | +27.66 | 156.05 |
| `5d` | Lazy `pandas` DataFrame + rolling 20-window | 237.1 | 180.44 | +35.01 | 180.44 |
| `5e` | Lazy `scikit-learn` `IsolationForest(100)` fit + predict | 849.2 | **256.22** | **+75.78** | **256.22** |

### Startup Defect Identified in Existing Code (Documented Only — Not Yet Modified)
- **`backend/app/services/auth_service.py` line 21**:
  `_DUMMY_PASSWORD_HASH = hash_password("dummy-timing-equalizer-value")` executes a full 64 MiB Argon2id hash **synchronously during module import** inside `create_app()`.
- **Measured impact**: Spikes startup `VmHWM` from `~88 MiB` to **`151.30 MiB`** (`+63.5 MiB` transient spike) and adds `~900–1,300 ms` to cold-start latency before a single HTTP request is served.
- **Zero-risk fix (recommended for approval)**: Store a static, precomputed Argon2id hash constant (matching active cost parameters) instead of hashing on import.

---

## 5. Hard 256 MB Cgroup Stress Tests (`--memory=256m --memory-swap=256m`)

To reproduce real Embarko production conditions (including post-ML operator logins and 20 concurrent HTTP/polling requests), six strict cgroup-capped runs were executed:

| Run ID | Configuration Tested Under Hard `256.0 MiB` Cap (0 Swap) | Exit Code | Post-ML `cg_current` (MiB) | Peak `cg_peak` (MiB) | Peak `VmHWM` (MiB) | Headroom Below 256 MiB | Embarko Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`4A`** | Core Backend Only (Milestone 3.3, no ML imports) | `0` | 96.06 (`VmRSS`) | 156.42 (`VmHWM`) | 156.42 | ~100 MiB | **SAFE** |
| **`P1`** | **Unoptimized Full Stack** (`Pandas` + `google-genai` + `sklearn` + **Argon2id 64 MiB login post-ML**) | **`137`** | 198.72 | **>256.0 (OOM)** | 251.56 (pre-kill) | **-6+ MiB (OOM KILLED)** | **UNSAFE — CRASHES** |
| **`P2`** | No-Pandas + `google-genai` + `sklearn` + **Argon2id 64 MiB login** + 20 concurrent reqs | `0` | 177.43 | **240.45** (`93.9%`) | 286.39 | **15.55 MiB** | **UNSAFE (Razor Margin)** |
| **`P3`** | **No-Pandas + `google-genai` + `sklearn` + OWASP Argon2id 19 MiB + `pool=2`** + 20 concurrent reqs | `0` | 177.46 | **201.29** (`78.6%`) | 245.24 | **54.71 MiB** | **VIABLE (Recommended Embarko Baseline)** |
| **`P4`** | **No-Pandas + `httpx` REST Gemini (no `google-genai` SDK) + `sklearn` + OWASP Argon2id 19 MiB + `pool=2`** + 20 concurrent reqs | `0` | 148.91 | **174.39** (`68.1%`) | 219.04 | **81.61 MiB** | **HIGHLY SAFE (Best 256 MB Headroom)** |
| **`P6`** | **Live Single-Worker Uvicorn (`backend/main.py`)** + Demo Session + 20 Live HTTP Polls | `0` | 97.05 | 154.03 (startup dummy hash) | 149.21 (`95.12` steady) | **101.97 MiB** (159 MiB steady) | **SAFE (Core Ready in `2,257.7 ms`; Poll `p50=3.32 ms`)** |

---

## 6. Connection Pool & In-Memory Event Ring Deltas (`P5`)

Measured incrementally in `netphantom-mem-probe:3.4` (`delta_baseline`: `cg_current = 62.59 MiB`, `VmRSS = 82.21 MiB`):

| Component Setting | `VmRSS` (MiB) | `cg_current` (MiB) | Incremental Delta (MiB) | Recommendation |
| :--- | :---: | :---: | :---: | :--- |
| `pool_size=2` (warmed `asyncpg` conns) | 85.96 | 65.16 | +2.57 (initial pool setup) | **Use `pool_size=2, max_overflow=3` on Embarko** (protects managed PG free-tier connection slots) |
| `pool_size=5` (warmed `asyncpg` conns) | 86.12 | 65.93 | +0.77 vs `pool=2` | Suitable for local Docker (`>=2 GB` RAM) |
| `pool_size=10` (warmed `asyncpg` conns) | 86.12 | 67.14 | +1.98 vs `pool=2` | Unnecessary on single-worker Embarko |
| `RealtimeEventBus(max_events=100)` | 86.12 | 64.39 | ~0.10 | Too small if polling pauses briefly |
| `RealtimeEventBus(max_events=500)` *(current)* | 86.59 | 64.89 | **+0.50** | **Keep `500`** — negligible memory cost (`0.50 MiB`), covers >16 min of simulation ticks |
| `RealtimeEventBus(max_events=2000)` | 88.78 | 67.14 | +2.75 | Cap strictly `<=1000` in cloud mode |

---

## 7. Dependency Loading Strategy Matrix

> [!IMPORTANT]
> Python and glibc do **not** release imported C-extension libraries (`libopenblas`, `scipy`, `sklearn`, `numpy`) back to the OS once loaded into a process. Therefore, **lazy importing reduces startup time and idle memory (before first ML/AI invocation), NOT post-warm steady-state RSS**.

| Dependency | Import Phase | Cumulative RSS Cost (MiB) | Action for Embarko 256 MB Tier |
| :--- | :--- | :---: | :--- |
| `fastapi`, `uvicorn`, `pydantic`, `pydantic-settings`, `sqlalchemy`, `asyncpg`, `PyJWT`, `argon2-cffi` | **Startup Required** | ~65–70 MiB cgroup | Keep at startup; tune Argon2id to OWASP `19456` KiB and precompute dummy hash. |
| `alembic` | **CLI / Migration Only** | 0 MiB at runtime | Never import in runtime request handlers; run migrations out-of-band. |
| `networkx` | **Lazy (First Sim / RCA call)** | +8.75 MiB | Keep lazy inside `simulation/` and `ai_engine/correlator.py`. |
| `numpy` | **Lazy (First ML / Window call)** | +12.97 MiB | Keep lazy; use directly for rolling windows and anomaly arrays (`50×120×7 float64 = 336 KiB`). |
| `scikit-learn` (`IsolationForest`) | **Lazy (First Detect call)** | +75.78 MiB | Keep lazy inside `ai_engine/detector.py`; guard `.fit()` with `asyncio.Semaphore(1)` + threadpool so two concurrent fits cannot double scratch memory. |
| `google-genai` | **Lazy (First Gemini call)** | +27.66 MiB | Keep lazy inside `ai_engine/gemini_client.py` (never imported if `GEMINI_API_KEY` empty!). Optional: swap to `httpx` REST (`P4`) if stakeholder approves extra `+26.9 MiB` headroom. |
| `pandas` | **Candidate to Avoid in Backend Hot Paths** | **+35.01 MiB** | **Primary cause of `P1` OOM Kill (`Exit 137`)**. Recommend replacing backend DataFrame operations with pure `numpy` arrays (requires explicit stakeholder approval per approved tech stack rule). |

---

## 8. Reproducible Benchmark Commands

```powershell
# Isolated module probes (run inside ephemeral python:3.13-slim probe container)
docker run --rm -v "${scratch}:/probe:ro" netphantom-mem-probe:3.4 python /probe/profile_memory.py isolated sklearn

# Hard 256 MB zero-swap cgroup stress test reproducing Exit 137 OOM vs P3/P4 survival
docker run --rm --network netphantom_default --memory=256m --memory-swap=256m `
  -e "DATABASE_URL=postgresql+asyncpg://<local_test_user>:<local_test_pass>@netphantom-postgres:5432/netphantom" `
  -v "d:\NETPhantom\backend:/backend:ro" -v "${scratch}:/probe:ro" `
  netphantom-mem-probe:3.4 python /probe/profile_memory_pressure.py post_ml_login_full_argon2_64m
```

All ephemeral probe containers and the temporary `netphantom-mem-probe:3.4` Docker image were deleted immediately after collecting measurements.

---

## 9. Post-Optimization Empirical Verification (`OPT-DEC-01` – `OPT-DEC-04`)

Following stakeholder approval of `OPT-DEC-01` through `OPT-DEC-04` and Additional Memory Safety Requirements, the actual production codebase (`backend/app/db/engine.py`, `backend/app/core/security.py`, `backend/app/services/auth_service.py`, `backend/app/core/memory_monitor.py`, `backend/app/ai_engine/runtime.py`) was re-benchmarked unmodified (zero monkey-patching) under the exact same strict `--memory=256m --memory-swap=256m` zero-swap Linux container cap.

### 9.1 Before vs. After Optimization Comparison

| Metric (Linux `python:3.13-slim`, Hard `256.0 MiB` Zero-Swap Cap) | Original Baseline (Commit `ea3ecf5`) | Post-Optimization Patch (Actual Code) | Measured Improvement |
| :--- | :---: | :---: | :---: |
| **Full Stress Test Outcome** *(App + Pool + ML + Official `google-genai` SDK + Post-ML Logins + 20 Concurrent HTTP Reqs)* | **`Exit 137` (OOM Killed)** | **`Exit 0` (PASS — 100% Survived)** | **Eliminated OOM Kill** |
| **Cold App + Pool Ready `VmHWM` Peak** | `145.24–151.30 MiB` | **`85.38–86.09 MiB`** | **`-59.86` to `-65.21 MiB`** |
| **Cold App + Pool Ready `cgroup_peak`** | `125.73 MiB` | **`68.62–84.85 MiB`** | **`-40.88` to `-57.11 MiB`** |
| **Live Uvicorn Single-Worker `cgroup_peak` (Idle + 20 Polls)** | `154.03 MiB` (`60.2%`) | **`93.50–94.16 MiB` (`36.5%–36.8%`)** | **`-59.87` to `-60.53 MiB` (`-39%`)** |
| **Live Uvicorn Single-Worker `VmHWM`** | `149.21 MiB` | **`93.81–93.98 MiB`** | **`-55.40 MiB` (`-37.1%`)** |
| **Live Uvicorn Startup to `/health/ready == 200`** | `2,257.7 ms` | **`1,424.5–1,898.9 ms`** | **`-358.8` to `-833.2 ms`** |
| **Live HTTP Polling Latency (`p50` / `max`)** | `3.32 ms` / `57.87 ms` | **`1.63–1.92 ms` / `11.00–15.26 ms`** | **`~42–51%` lower p50** |
| **Post-ML 4× Concurrent Operator Logins (`RssAnon` Delta)** | `+64.0 MiB` → OOM Kill (`137`) | **`+18.96 MiB` (`166.03` → `184.99 MiB`)** | **Single glibc arena; zero thread multiplication** |
| **Post-ML + 4× Logins + 20 Concurrent Reqs Final `RssAnon`** | OOM Killed | **`189.05 MiB` (`66.95 MiB` anon headroom)** | **Fits safely under 256 MB** |
| **Post-ML + 4× Logins + 20 Concurrent Reqs `cgroup_peak`** *(incl. ~33 MiB reclaimable page cache)* | `>256.0 MiB` (OOM Killed) | **`223.47 MiB` (`32.53 MiB` raw cgroup headroom)** | **Survived full storm cleanly** |

### 9.2 Key Systems-Engineering Finding: Preventing glibc Thread-Arena Duplication
During initial post-optimization stress testing, offloading Argon2id via generic `asyncio.to_thread()` caused Python's default multi-thread `ThreadPoolExecutor` to execute sequential verifications on distinct worker threads. Linux glibc retained a separate `19 MiB` malloc arena per thread (`+37.91 MiB` `RssAnon`, pushing `cgroup_peak` to `244.04 MiB`).

Pinning serialized Argon2id verification (`auth_max_concurrent_verifications=1`) and serialized ML training (`Semaphore(1)`) onto dedicated single-worker executors (`ThreadPoolExecutor(max_workers=1)`) paired with Linux glibc `malloc_trim(0)` (`trim_process_heap()`) immediately cut post-login `RssAnon` by **`-19.98 MiB`** (`209.04` → `189.05 MiB`) and reduced `cgroup_peak` by **`-20.57 MiB`** (`244.04` → `223.47 MiB`).

### 9.3 Runtime Memory Visibility
`backend/app/core/memory_monitor.py` (`capture_memory_snapshot()`) is wired into `GET /api/v1/internal/tasks/maintenance` (strictly behind `CRON_SECRET` authentication; never exposed on unauthenticated public routes). Live verification inside the 256 MB Linux container confirmed real-time structured reporting of `vm_rss_mib`, `vm_hwm_mib`, `rss_anon_mib`, `rss_file_mib`, `cgroup_current_mib`, `cgroup_peak_mib`, `cgroup_limit_mib`, and `cgroup_utilization_pct`.

