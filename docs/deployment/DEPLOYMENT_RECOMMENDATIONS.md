# NetPhantom — Deployment Architecture Recommendations & Decision Options

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DEPLOY-05` |
| **Milestone** | Phase 3, Milestone 3.4 — Embarko Hosting Constraints Validation |
| **Version** | `1.0.0` |
| **Date** | `2026-12-21` |
| **Status** | Recommendations Ready for Stakeholder Approval |
| **Traceability** | `DEC-001`–`DEC-004`, `ADR-014`, `ADR-017`, `ADR-019`, `NP-DEPLOY-01`–`NP-DEPLOY-04` |

---

## 1. Strategic Summary

Milestone 3.4 empirically proved two decisive facts about deploying NetPhantom under Embarko's documented constraints:

1. **Unmodified Full Stack Cannot Run Safely in 256 MB**: Loading `FastAPI` + `SQLAlchemy` + `NetworkX` + `NumPy` + `google-genai` + `Pandas` + `Scikit-learn` + `Argon2id (64 MiB)` triggers an empirical **Linux OOM Kill (`Exit 137`)** under `--memory=256m --memory-swap=256m`.
2. **PostgreSQL Remains Non-Negotiable (`DEC-001`)**: Local disposable TLSv1.3 PostgreSQL 16 validation passed completely (identifying one critical `asyncpg` `?sslmode=require` translation fix needed in `engine.py`), while live Embarko outbound TCP `5432`/`6543` egress remains **`UNVERIFIED`** until tested directly on Embarko.

No production code or approved technology was altered silently. Below are the **three technically valid deployment options** with full trade-off transparency for stakeholder sign-off.

---

## 2. Deployment Architecture Options & Trade-Off Comparison

| Dimension | **Option 1 (Recommended Primary — Embarko-Native Two-App + Optimized 256 MB Profile)** | **Option 2 (Recommended Contingency — Hybrid Embarko SPA + >=512 MB API Host)** | **Option 3 (Egress Fallback — Embarko Two-App + PostgreSQL over HTTPS `:443`)** |
| :--- | :--- | :--- | :--- |
| **Frontend Host** | **Embarko Static SPA** (`netphantom-web.embarko.app`, zero CPU throttle, `"lock": false`) | **Embarko Static SPA** (`netphantom-web.embarko.app`, zero CPU throttle, `"lock": false`) | **Embarko Static SPA** (`netphantom-web.embarko.app`, zero CPU throttle, `"lock": false`) |
| **Backend API Host** | **Embarko Python App** (`netphantom-api.embarko.app`, 1 worker, 256 MB cap) | **Managed Python Container (`>=512 MB–1 GB` RAM)** (e.g., Render / Fly.io / Railway) | **Embarko Python App** (`netphantom-api.embarko.app`, 1 worker, 256 MB cap) |
| **Database (`DEC-001`)** | **External Managed PostgreSQL 16** (Neon / Supabase over TLS `:5432` or `:6543`) | **External Managed PostgreSQL 16** (Neon / Supabase over TLS `:5432` or `:6543`) | **External Managed PostgreSQL 16** via HTTPS SQL transport (`:443`, e.g., Neon HTTP SQL) |
| **Measured Peak Memory** | **`201.29 MiB` (`54.71 MiB` headroom)** with `P3` (keeps `google-genai` + `sklearn`), or **`174.39 MiB` (`81.61 MiB` headroom)** with `P4` (`httpx` REST Gemini) | `~260–310 MiB` peak inside `512–1,024 MiB` (`200–700+ MiB` headroom) | Same as Option 1 (`174–201 MiB`) |
| **Approved Tech Stack Impact** | Replaces `pandas` in backend hot paths with `numpy` (already approved); tunes Argon2id to OWASP 2024 `19 MiB`; keeps `PostgreSQL`, `scikit-learn`, `networkx`, `numpy`, `google-genai` intact | **100% unmodified approved stack** (even Pandas + Argon2id 64 MiB + WebSockets work natively) | Same memory tuning as Option 1 + replaces `asyncpg` wire driver with PostgreSQL-over-HTTPS adapter (significant ORM/Alembic trade-off) |
| **Realtime Transport** | `http_polling` (`ADR-019`, `p50 = 3.32 ms`) | WebSockets primary + `http_polling` fallback (`DEC-002`) | `http_polling` (`ADR-019`) |
| **Embarko Challenge Alignment** | **Highest** — 100% of web + API hosted natively on Embarko | **High** — public `*.embarko.app` entrypoint; API hosted externally | **Highest** — 100% hosted on Embarko |
| **Dependency on Unverified Gate** | **Requires live verification** that Embarko permits outbound TCP `5432` or `6543` | **None** — guaranteed outbound TCP `5432`/`6543` and `>=512 MB` RAM | Bypasses TCP `5432` blocks, but breaks standard `SQLAlchemy + asyncpg` unless carefully bridged |

### Explicitly Rejected Alternative
- **Silent SQLite Substitution on Embarko `DATA_DIR`**: **REJECTED** (`DEC-001`). NetPhantom's verified 16-table schema relies on PostgreSQL `INET`, `JSONB`, native `ENUM`s, `gen_random_uuid()`, partial unique indexes, and 6 PL/pgSQL cross-table provenance triggers (`0001_initial_schema.py`). Substituting SQLite would invalidate Milestone 3.2's database integrity guarantees and violate `DEC-001`.

---

## 3. Recommended Deployment Path

1. **Adopt Option 1 (`P3` Profile) as Primary Target**, backed immediately by **Option 2 as Pre-Approved Contingency** if the live Embarko TCP `5432`/`6543` egress probe fails.
2. **Apply Mandatory Engine & Auth Hardening (Valid Under Both Option 1 and Option 2)**:
   - Normalize `?sslmode=` / `?channel_binding=` in `backend/app/db/engine.py` into `ssl.SSLContext` + `connect_args={"timeout": 5.0, "command_timeout": 15.0}` + `pool_size=2, max_overflow=3, pool_recycle=300, pool_timeout=10` (+ optional `statement_cache_size=0` for PgBouncer).
   - Remove synchronous import-time Argon2id execution from `backend/app/services/auth_service.py` (replace `_DUMMY_PASSWORD_HASH` with a precomputed constant).
   - Tune Argon2id in `backend/app/core/security.py` to OWASP 2024 compliant `memory_cost=19456` KiB (`19 MiB`), `time_cost=2`, `parallelism=1` (saves `45 MiB` per login and `112 ms` latency).
3. **Apply 256 MB ML Hygiene (Required for Option 1, Good Engineering Practice Everywhere)**:
   - Use pure `numpy` arrays (already loaded by `scikit-learn`) instead of `pandas` DataFrames in backend runtime telemetry/ML services (`-35 to -48 MiB` RSS). Keep `pandas` only if explicitly needed for offline notebooks/tests (never imported in Embarko runtime `requirements.txt`).
   - Lazy-import `networkx`, `numpy`, `scikit-learn`, and `google-genai` inside service functions (never at FastAPI startup).
   - Guard `IsolationForest.fit()` with `asyncio.Semaphore(1)` in Phase 6 so concurrent requests never double fit scratch memory.
   - *(Optional `P4` Boost)*: If additional RAM safety margin (`+26.9 MiB`, reaching `81.61 MiB` headroom) is desired on Embarko, invoke Gemini Flash via `httpx` REST against Google's official `generativelanguage.googleapis.com` JSON endpoint instead of importing the `google-genai` SDK — requires explicit stakeholder approval below.

---

## 4. Recommended Production Configuration Blueprint (Option 1 — Embarko)

### 4.1 Backend Runtime Parameters (`netphantom-api`)
| Setting | Recommended Production Value | Justification |
| :--- | :--- | :--- |
| **Server Process** | `uvicorn` single worker (`workers=1`, `host="0.0.0.0"`, `port=int(os.environ["PORT"])`) | Embarko single-process rule + prevents 2× memory footprint |
| **`REALTIME_TRANSPORT_MODE`** | `http_polling` | Embarko forbids WebSockets (`ADR-019`) |
| **`RUN_LOCAL_BACKGROUND_TASKS`** | `false` | Embarko `schedules` triggers `GET /api/v1/internal/tasks/maintenance` every 10 min (`ADR-014`) |
| **SQLAlchemy Pool** | `pool_size=2`, `max_overflow=3`, `pool_pre_ping=True`, `pool_recycle=300`, `pool_timeout=10` | Protects managed PG connection limits & recovers transparently after restarts (`Check 5c`) |
| **`asyncpg` `connect_args`** | `ssl=<SSLContext>`, `timeout=5.0`, `command_timeout=15.0` (+ `statement_cache_size=0` if `:6543`) | Verified TLSv1.3 + bounded fail-fast timeouts (`Checks 2c, 3c`) |
| **Argon2id Cost** | `memory_cost=19456` KiB (`19 MiB`), `time_cost=2`, `parallelism=1` | OWASP 2024 compliant; avoids 64 MiB post-ML OOM kill (`P3` vs `P1`) |
| **`RealtimeEventBus`** | `max_events=500` | Measured `+0.50 MiB` (`P5`), covers >16 min of simulation events |
| **`GEMINI_TIMEOUT_SECONDS`** | `15` | Safely below typical HTTP edge timeouts; deterministic fallback guarantees zero user-facing 504s |
| **Client Poll Intervals** | `2,000 ms` active, `5,000 ms` idle, paused when tab hidden | `p50 = 3.32 ms`, `<1%` CPU for 5 concurrent judge sessions |
| **Upload Exclusions** | Exclude `.git`, `.venv`, `.env*`, `Dockerfile`, `tests/`, `__pycache__/`, `*.pyc`, `alembic/`*(if run externally)* | Enforces Embarko no-Dockerfile & clean bundle policy |

### 4.2 Frontend Runtime Parameters (`netphantom-web`)
- Deployed as a static Vite SPA on Embarko (`frontend/embarko.json`: `{"lock": false}`, zero server CPU throttling).
- `frontend/src/config.ts` points publicly to `https://netphantom-api.embarko.app` (Option 1) or the Option 2 API origin, with `realtimeTransport: "http_polling"`.
- Zero secrets or API keys exist anywhere in `frontend/`.

---

## 5. Stakeholder Decisions Required Before Applying Code Optimizations

Because Milestone 3.4 is strictly a validation milestone, **none of the proposed adjustments below have been coded yet**. Please indicate approval/preference on each item before we proceed:

| Decision ID | Proposed Technical Adjustment | Impact | Recommended Verdict |
| :--- | :--- | :--- | :---: |
| **`OPT-DEC-01`** | Harden [backend/app/db/engine.py](file:///d:/NETPhantom/backend/app/db/engine.py) for `?sslmode=` → `SSLContext` translation, `connect_args` timeouts (`5s`/`15s`), `pool_size=2, max_overflow=3, pool_recycle=300`, and optional PgBouncer `statement_cache_size=0`. | Prevents `asyncpg` crash on Neon/Supabase URLs (`Check 3b`); safe across Docker and cloud. | **APPROVE** |
| **`OPT-DEC-02`** | Replace import-time `_DUMMY_PASSWORD_HASH` generation with a static precomputed constant and tune Argon2id to OWASP 2024 `m=19456` KiB (`19 MiB`, `t=2, p=1`). | Cuts startup peak by `~64 MiB` (`-1.0 s` startup) and per-login peak by `45 MiB` while keeping OWASP-compliant Argon2id. | **APPROVE** |
| **`OPT-DEC-03`** | Keep `scikit-learn` + `networkx` + `numpy` in backend runtime and avoid `pandas` in backend runtime hot paths (use `numpy` arrays directly) so Option 1 fits cleanly inside Embarko's 256 MB cap (`201.29 MiB` peak, `54.71 MiB` headroom). | Eliminates the `Exit 137` OOM crash (`P1`) without dropping `IsolationForest`, `NetworkX`, or `PostgreSQL`. | **APPROVE** |
| **`OPT-DEC-04`** | Keep official `google-genai` SDK (`P3`: `54.71 MiB` headroom, strictly matches approved stack) **OR** switch Gemini calls to `httpx` REST (`P4`: `81.61 MiB` headroom, `+26.9 MiB` extra margin). | Choose between keeping official SDK (`P3`) vs maximizing 256 MB margin (`P4`). | **APPROVE `P3` (Keep Official `google-genai` SDK)** |
| **`OPT-DEC-05`** | Confirm **Option 2** (Embarko Static Frontend SPA + `>=512 MB` Managed Python API + External PostgreSQL 16) as pre-authorized fallback ONLY IF live Embarko egress validation proves TCP `5432`/`6543` is blocked. | Protects competition schedule without ever compromising `DEC-001` (PostgreSQL). | **APPROVE CONTINGENCY** |
