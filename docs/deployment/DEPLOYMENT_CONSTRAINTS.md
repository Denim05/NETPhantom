# NetPhantom — Consolidated Deployment Constraints & Architecture Optimization Review

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DEPLOY-04` |
| **Milestone** | Phase 3, Milestone 3.4 — Embarko Hosting Constraints Validation |
| **Version** | `1.1.0` (Updated Post-Optimization Patch) |
| **Review Date** | `2026-12-21` |
| **Status** | Approved Optimizations Implemented & Verified — Live Embarko Egress Still `UNVERIFIED` |
| **Traceability** | `DEC-001`, `DEC-002`, `DEC-004`, `ADR-014`, `ADR-017`, `ADR-019`, `RSK-001`–`RSK-010` |

---

## 1. Consolidated Platform & Architecture Constraint Matrix

| Constraint Category | Embarko Hard Constraint | Current Milestone 3.3 / Planned State | Empirical Risk Level | Required Optimization / Mitigation |
| :--- | :--- | :--- | :---: | :--- |
| **Container Memory** | **256 MB hard cap** (zero swap, non-raisable, Linux OOM-kill `137`) | **MITIGATED**: Optimized code passes hard 256 MB zero-swap stress test (`Exit 0`, `RssAnon = 189.05 MiB`, `cg_peak = 223.47 MiB` incl. reclaimable cache; live Uvicorn `94.16 MiB` peak) | **CONTROLLED** | Keep Pandas excluded from backend hot paths (`OPT-DEC-03`), preserve lazy ML/SDK imports (`OPT-DEC-04`), monitor via `capture_memory_snapshot()`. |
| **Argon2id Login Spike & Cold Start** | Single 256 MB container shares heap between ML + auth | **RESOLVED (`OPT-DEC-02`)**: OWASP `m=19456` KiB, static `TIMING_EQUALIZER_ARGON2ID_HASH`, dedicated single-thread executor + `malloc_trim(0)` (`-59.9 MiB` live startup peak; `-19.98 MiB` post-ML `RssAnon`) | **RESOLVED** | Keep `AUTH_MAX_CONCURRENT_VERIFICATIONS=1` on 256 MB Embarko (configurable up to `8` on larger hosts). |
| **Worker Count** | **Single process only** (`workers=1`) | `backend/main.py` runs 1 Uvicorn worker | **LOW (Aligned)** | Strictly enforce `workers=1` on Embarko. Never run `--workers 2` (2 workers alone require `~188 MiB` before ML). |
| **ML Execution Concurrency** | Single process, limited free-tier CPU, 256 MB RAM | **IMPLEMENTED**: `run_serialized_ml_training()` in `backend/app/ai_engine/runtime.py` enforces `Semaphore(1)` on dedicated 1-thread executor + heap trim | **CONTROLLED** | Wire all Phase 6 `IsolationForest.fit()` calls through `run_serialized_ml_training()`. |
| **PostgreSQL TLS & URL Parsing** | External managed PG requires TLS (`?sslmode=require`) | **RESOLVED (`OPT-DEC-01`)**: `normalize_postgresql_connection()` strips libpq keys, upgrades `require` to strict verified `TLSv1.2+` `SSLContext`, blocks `disable` in prod | **RESOLVED** | Verified against live disposable `TLSv1.3` PostgreSQL 16 + `pgbouncer=true` (`opt_tls_1`–`3`, `opt_rec_1`–`3`). |
| **Database Pool Sizing** | Free external PG tiers cap connections (Neon/Supabase) + 1 worker | **RESOLVED (`OPT-DEC-01`)**: `pool_size=2, max_overflow=3, pool_recycle=300, pool_timeout=10, pool_pre_ping=True, timeout=5s, command_timeout=15s` | **RESOLVED** | Verified via unit test and live TLS outage recovery (`19.46 ms` auto-recovery). |
| **WebSockets & Realtime** | **WebSockets unsupported on Embarko** | `ADR-019`: `http_polling` mode implemented; `/ws/v1/stream` returns `4403` when disabled | **RESOLVED** | Keep `REALTIME_TRANSPORT_MODE=http_polling` on Embarko. Client polls `/api/v1/realtime/poll` at `2,000 ms` active / `5,000 ms` idle; pause when `document.hidden === true`. |
| **In-Memory Event Ring** | Must stay bounded within 256 MB | `RealtimeEventBus(max_events=500)` (`+0.50 MiB` measured) | **LOW (Safe)** | Retain `max_events=500` (hard ceiling `<=1000`). Add per-channel payload byte guard (`<=8 KiB`/event) so ring can never exceed `~4 MiB` worst-case. |
| **Background Maintenance** | No `APScheduler` / in-process timers | `embarko.json` schedules `GET /api/v1/internal/tasks/maintenance` every 10 min (`CRON_SECRET`) | **RESOLVED** | Keep `RUN_LOCAL_BACKGROUND_TASKS=false` on Embarko; use `step_to_now()` (`<=10` ticks/read) for deterministic simulation progression (`ADR-014`). |
| **External TCP `5432`/`6543` Egress** | Undocumented egress policy | **`UNVERIFIED`** | **HIGH (Blocker Gate)** | Validate empirically from Embarko against a disposable external Postgres DB before Phase 9 commit to Option 1. |

---

## 2. Detailed Component-by-Component Engineering Review

### 2.1 Components Exceeding the 256 MB Hosting Ceiling
Empirical profiling ([MEMORY_PROFILE.md](file:///d:/NETPhantom/docs/deployment/MEMORY_PROFILE.md)) isolated the exact culprits causing `P1` (`Exit 137`):

1. **`scikit-learn` + `scipy` + OpenBLAS (`+75.78 MiB` cumulative / `+99.35 MiB` isolated)**: Required for approved `IsolationForest` anomaly detection (`AI-001`). Fits comfortably ONLY when paired with Argon2id `19 MiB` and removal of Pandas from runtime memory.
2. **Synchronous Argon2id `64 MiB` (`+64.0 MiB` transient peak)**: Both at cold startup (`auth_service.py:21`) and on every operator login (`security.py:19`). Overlapping a 64 MiB login with an already-loaded ML heap pushes container usage over 256 MiB immediately.
3. **`pandas` (`+35.01 MiB` cumulative / `+48.61 MiB` isolated)**: Adds the tipping-point memory that transforms survival (`P2/P3`) into an instant kernel OOM kill (`P1`). Because `numpy` is already required by `scikit-learn`, replacing Pandas DataFrames with NumPy structured/2D arrays in backend runtime services eliminates `35–48 MiB` with zero loss of analytical capability.
4. **`google-genai` SDK (`+27.66 MiB` cumulative / `+51.68 MiB` isolated)**: Optional optimization lever. Keeping `google-genai` leaves `54.71 MiB` headroom (`P3`); switching Gemini HTTP calls to `httpx` REST (already installed) yields `81.61 MiB` headroom (`P4`).

### 2.2 Startup Time & Request Memory Overhead
- **Cold startup (`P6`)**: Live single-worker Uvicorn reached `GET /health/ready == 200` in **`2,257.7 ms`** under the 256 MB cap. Roughly `~1,000 ms` of that time was spent computing `_DUMMY_PASSWORD_HASH` at import time; precomputing the dummy hash drops expected cold start to **`~1.1–1.3 s`**.
- **Per-request overhead (`P2`, `P3`, `P4`, `P6`)**:
  - 20 sequential live polls over TCP increased Uvicorn worker RSS by only **`+1.09 MiB`** (`94.03` → `95.12 MiB`) with **`p50 = 3.32 ms`** latency.
  - A burst of 20 simultaneous async requests (15 polls + 5 telemetry overview DB queries) raised container `cg_current` by **`+2.86 to +4.58 MiB`** and settled cleanly after GC.

### 2.3 HTTP Polling Frequency & Free-Tier CPU Budget
Under Embarko's free-tier server CPU limit (`app-limits.md`):
- **Active workspace polling (PhantomSim / Local Monitor / PhantomDetect open)**: `2,000 ms` interval (`0.5 req/s` per active judge tab). With `p50 = 3.32 ms`, 5 concurrent judge browsers generate `2.5 req/s` (~`8.3 ms/s` CPU = `<1%` single-core utilization).
- **Idle/Overview pages**: `5,000 ms` interval (`0.2 req/s` per tab).
- **Background browser tabs (`document.visibilityState === "hidden"`)**: Pause polling automatically and resume with single catch-up fetch on tab focus.
- **Error backoff**: Exponential jittered backoff (`2s → 4s → 8s → 16s`, max `30s`) when backend returns `503` or network error, preventing thundering-herd retries during transient DB recovery.

### 2.4 Bounded Rolling Metric Windows (Phase 6 Readiness)
Per `ADR-017`, in-memory anomaly feature windows remain strictly bounded:
- Max `50` tracked entities × `120` samples × `7` float64 features = `42,000` floats × `8 bytes` = **`336 KiB`** total raw NumPy buffer across the entire server process — virtually zero RAM impact when kept as pure NumPy rather than Pandas DataFrames.

---

## 3. Updates to Risk Register (`RSK-001` & New Empirical Risks)

| Risk ID | Updated Empirical Assessment | Status |
| :--- | :--- | :---: |
| **`RSK-001` (Embarko 256 MB RAM & External DB)** | **PARTIALLY MITIGATED**: 256 MB memory pressure mitigated and verified (`Exit 0`, `RssAnon = 189.05 MiB`, `cg_peak = 223.47 MiB`). Live Embarko external PostgreSQL TCP `5432`/`6543` egress remains **`UNVERIFIED`** (fallback `OPT-DEC-05` conditionally approved). | **Active (`UNVERIFIED` Egress Gate)** |
| **`RSK-002` (WebSockets Blocked on Embarko)** | **MITIGATED**: `ADR-019` `http_polling` verified at `p50 = 1.63–1.92 ms` in live optimized 256 MB Uvicorn container with zero WS retry overhead. | **Controlled** |
| **`RSK-015` (`asyncpg` `?sslmode=require` Crash)** | **RESOLVED (`OPT-DEC-01`)**: `normalize_postgresql_connection()` verified against live `TLSv1.3` PostgreSQL 16 + `pgbouncer=true` + strict untrusted-cert rejection. | **Resolved & Verified** |
| **`RSK-016` (Concurrent IsolationForest Fits & Auth Arenas)** | **MITIGATED**: Serialized via `Semaphore(1)` on dedicated 1-thread executors + Linux `malloc_trim(0)` (`run_serialized_ml_training`, `verify_password_bounded`). | **Controlled** |
