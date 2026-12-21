# NetPhantom — External PostgreSQL Connectivity, TLS & Recovery Validation

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DEPLOY-03` |
| **Milestone** | Phase 3, Milestone 3.4 — Embarko Hosting Constraints Validation |
| **Version** | `1.1.0` (Updated with Hardened Engine TLS/Recovery Verification & Disposable Embarko Test Procedure) |
| **Validation Date** | `2026-12-21` |
| **Status** | Hardened Engine TLS/PgBouncer/Recovery `VERIFIED`; Live Embarko-to-External-PG Egress **`UNVERIFIED`** |
| **Traceability** | `DEC-001`, `NFR-006`, `NFR-009`, `SEC-007`, `RSK-001`, `NP-ARCH-02`, `NP-ARCH-11` |

---

## 1. Honest Verification Status Summary

| Validation Dimension | Status | Scope Tested |
| :--- | :---: | :--- |
| **PostgreSQL 16 DNS, TCP Timeouts, TLSv1.3 Enforcement, `asyncpg` SSL Handling, Bounded Pooling & Outage Auto-Recovery** | **VERIFIED (Local Disposable TLS Container)** | Empirically executed from Linux `python:3.13-slim` + `SQLAlchemy 2.1.10` + `asyncpg 0.32.0` against ephemeral, disposable TLS-enforced `postgres:16-alpine` containers (zero production credentials; containers & ephemeral X.509 certificates destroyed immediately after run). |
| **Live Outbound TCP `5432` / `6543` Egress from Embarko Cloud Container to External Managed PostgreSQL (Neon / Supabase)** | **`UNVERIFIED`** | Cannot be confirmed from local Docker or Embarko documentation alone. Must be validated directly inside a deployed Embarko test app using a disposable external managed PostgreSQL database before Phase 9 deployment. |

> [!IMPORTANT]
> Per `DEC-001` and Milestone 3.4 rules: **PostgreSQL 16+ remains NetPhantom's sole backend database.** SQLite was NOT substituted and will NOT be substituted silently. If live Embarko egress testing reveals blocked outbound TCP `5432`/`6543`, explicit architectural alternatives are provided in [DEPLOYMENT_RECOMMENDATIONS.md](file:///d:/NETPhantom/docs/deployment/DEPLOYMENT_RECOMMENDATIONS.md).

---

## 2. Empirical Connectivity, TLS & Pooling Test Results

Executed using disposable container `netphantom-pg-tls-probe` (`PostgreSQL 16.16`, `ssl=on`, `pg_hba.conf` locked strictly to `hostssl all all 0.0.0.0/0 scram-sha-256` with an ephemeral 2048-bit RSA X.509 certificate for `CN/SAN=netphantom-pg-tls-probe`).

| Check ID | Validation Area | Result | Measured Output / Behavior | Elapsed (ms) |
| :--- | :--- | :---: | :--- | :---: |
| **`1a`** | DNS Resolution (Valid Host) | **PASS** | `socket.getaddrinfo("netphantom-pg-tls-probe", 5432)` resolved `["172.18.0.3"]` | 2.85 |
| **`1b`** | DNS Resolution (`NXDOMAIN` Handling) | **PASS** | `nonexistent-pg-host.invalid` raised `socket.gaierror` (`errno=-2`) without hanging | 106.25 |
| **`2a`** | Outbound TCP Connect (Reachable `:5432`) | **PASS** | Async TCP handshake succeeded cleanly | 5.28 |
| **`2b`** | Outbound TCP Connect (Closed Port `:5439`) | **PASS** | Immediate `ConnectionRefusedError` (fail-fast) | 1.00 |
| **`2c`** | Outbound TCP Timeout Bound (`192.0.2.1:5432`, `timeout=2.0s`) | **PASS** | Bounded cleanly by `TimeoutError` at `2,002.54 ms` (proves hung/firewalled egress will NOT stall worker indefinitely when explicit connect timeout is configured) | 2,002.54 |
| **`3a`** | Plaintext Rejected by TLS-Only PostgreSQL (`ssl=False`) | **PASS** | Server rejected plaintext with `InvalidAuthorizationSpecificationError` (`no pg_hba.conf entry ... no encryption`) | 3.86 |
| **`3b`** | **SQLAlchemy + `asyncpg` URL `?sslmode=require` Gotcha** | **`REJECTED_GOTCHA`** | Passing `?sslmode=require` directly in `postgresql+asyncpg://...` raised **`TypeError: connect() got an unexpected keyword argument 'sslmode'`**! | 30.88 |
| **`3c`** | Verified TLS Connection (`ssl.SSLContext` + CA + hostname verify) | **PASS** | `pg_stat_ssl` confirmed `ssl=true`, **`TLSv1.3`**, cipher **`TLS_AES_256_GCM_SHA384`**, **`256-bit`** | 26.08 |
| **`3d`** | Untrusted / MITM Certificate Rejection (`CERT_REQUIRED` without CA) | **PASS** | Rejected cleanly with `SSLCertVerificationError` (`CERTIFICATE_VERIFY_FAILED`) | 10.73 |
| **`4a`** | Bounded Connection Pool (`pool_size=2, max_overflow=3`, 10 concurrent queries) | **PASS** | 10 concurrent `pg_sleep(0.08)` queries served using **exactly 5 distinct PostgreSQL backend PIDs** (`<= pool_size + max_overflow`) | 188.07 |
| **`4b`** | Pool Exhaustion Timeout (`pool_timeout=1.5s`, 7 slow `2.2s` queries vs cap `5`) | **PASS** | 5 queries succeeded; 2 overflow queries failed cleanly with SQLAlchemy `TimeoutError` instead of hanging forever | 2,217.90 |

### Critical Driver Finding (`Check 3b`) — Required Pre-Cloud Fix for `backend/app/db/engine.py`
Managed PostgreSQL providers (Neon, Supabase, Render, Railway) issue connection strings containing libpq query parameters such as `?sslmode=require` or `?sslmode=verify-full&channel_binding=require`.

Empirical test **`3b`** proved that `asyncpg 0.32.0` under `SQLAlchemy 2.1.10` **crashes with `TypeError`** if `?sslmode=require` is passed unmodified in `DATABASE_URL`. Furthermore, [backend/app/db/engine.py](file:///d:/NETPhantom/backend/app/db/engine.py) currently omits explicit `connect_args` timeouts (`timeout`, `command_timeout`) and `pool_recycle`.

**Engine Hardening Status — IMPLEMENTED & VERIFIED (`OPT-DEC-01`)**:
[backend/app/db/engine.py](file:///d:/NETPhantom/backend/app/db/engine.py) and [backend/app/core/config.py](file:///d:/NETPhantom/backend/app/core/config.py) now implement `normalize_postgresql_connection()` with full test coverage:
1. Upgrades `postgres://` / `postgresql://` to `postgresql+asyncpg://` while strictly rejecting non-PostgreSQL schemes (`DEC-001`).
2. Strips libpq query keys (`sslmode`, `ssl`, `sslrootcert`, `channel_binding`, `pgbouncer`) that crash `asyncpg.connect()`.
3. Translates `sslmode` into a strict `ssl.SSLContext` (`TLSv1.2+`, `CERT_REQUIRED`; `require` upgrades to full CA + hostname verification rather than weakening TLS; `disable` is strictly rejected in `staging`/`production`).
4. Enforces `connect_args={"timeout": 5.0, "command_timeout": 15.0}`, `pool_size=2`, `max_overflow=3`, `pool_recycle=300`, `pool_timeout=10.0`, `pool_pre_ping=True`, and `statement_cache_size=0` + `prepared_statement_cache_size=0` when PgBouncer compatibility is enabled (`DB_PGBOUNCER_COMPAT=true` or `?pgbouncer=true`).

### 2.1 Post-Patch Verification Directly Through Hardened `app.db.engine.get_engine()`

Re-tested against a fresh disposable TLS-enforced `postgres:16-alpine` container (`hostssl all all 0.0.0.0/0 scram-sha-256`) using `app.db.engine.get_engine()` unmodified:

| Check ID | Hardened Engine Test Scenario | Result | Observed Output | Elapsed (ms) |
| :--- | :--- | :---: | :--- | :---: |
| **`opt_tls_1`** | `postgres://...?sslmode=require&channel_binding=require&sslrootcert=<ca>&pgbouncer=true` (`app_env=production`) | **PASS** | Zero `TypeError`; `pg_stat_ssl` confirmed **`ssl=true`**, **`TLSv1.3`**, **`TLS_AES_256_GCM_SHA384`**, **`256-bit`** | 68.49 |
| **`opt_tls_2`** | `postgresql://...?sslmode=require` WITHOUT trusted CA (`app_env=production`) | **PASS** | Rejected untrusted self-signed cert with `SSLCertVerificationError` (proves `require` never weakens verification) | 12.63 |
| **`opt_tls_3`** | `postgresql+asyncpg://...?sslmode=disable` (`app_env=production`) | **PASS** | Rejected immediately with `ValueError: Disabling PostgreSQL TLS is prohibited in staging/production environments.` | 1.49 |
| **`opt_rec_1`** | Hardened TLS engine (`verify-full`, `pool_size=2, max_overflow=3, pool_recycle=300`) → `GET /health/ready` | **PASS** | `200 OK` (`database: postgresql`) | 54.56 |
| **`opt_rec_2`** | `docker stop` disposable TLS DB → `GET /health/ready` | **PASS** | `503 Service Unavailable` (`DATABASE_UNAVAILABLE`, `creds_leaked: false`) | 2,819.00 |
| **`opt_rec_3`** | `docker start` disposable TLS DB → `GET /health/ready` | **PASS** | **`200 OK`** automatic TLS pool recovery via `pool_pre_ping=True` | 19.46 |

---

## 3. Empirical Failure & Automatic Recovery Validation (`Check 5a–5c`)

Tested NetPhantom's real FastAPI readiness probe (`GET /health/ready` in [backend/app/api/health.py](file:///d:/NETPhantom/backend/app/api/health.py)) in a continuous container process while its disposable PostgreSQL 16 database (`netphantom-pg-recovery-probe`) was forcibly stopped and restarted mid-lifecycle:

| Phase | Action Executed | HTTP Status | Response Body / Security Verification | Elapsed (ms) |
| :--- | :--- | :---: | :--- | :---: |
| **`5a` (Healthy)** | Initial `GET /health/ready` against live disposable DB | **`200 OK`** | `{"status":"ready","database":"postgresql","realtime_transport_mode":"http_polling","ai_mode":"deterministic_fallback"}` | 41.63 |
| **`5b` (DB Outage)** | `docker stop netphantom-pg-recovery-probe`, then `GET /health/ready` | **`503 Service Unavailable`** | `{"error":{"code":"DATABASE_UNAVAILABLE","message":"PostgreSQL database is not reachable.","details":{},"request_id":"...","timestamp":"..."}}` — **`creds_leaked: false`**, process stayed healthy, zero raw driver traceback exposed | 2,573.17 |
| **`5c` (Auto-Recovery)** | `docker start netphantom-pg-recovery-probe`, wait `pg_isready`, then `GET /health/ready` | **`200 OK`** | `pool_pre_ping=True` transparently detected dead socket, evicted stale connection, established fresh connection, and restored `200 ready` automatically with zero manual restart | 12.97 |

---

## 4. Disposable Live Embarko External PostgreSQL Connectivity Test Procedure (`UNVERIFIED` Gate)

> [!CAUTION]
> **Production deployment readiness is NOT claimed.** Outbound TCP `5432` and `6543` egress from Embarko's live hosted network to an external managed PostgreSQL provider remains **`UNVERIFIED`** until the zero-production-credentials procedure below is executed directly on Embarko.

### 4.1 Zero-Production-Credentials Rules
- **NEVER** reuse or paste production database credentials, personal passwords, or a production `GEMINI_API_KEY`.
- Provision a **fresh, empty, disposable** free-tier PostgreSQL 16 database (e.g., a temporary Neon branch/project or disposable Supabase project) created solely for this 5-minute check and **deleted immediately afterward**.
- Generate throwaway random test secrets for `JWT_SECRET_KEY` and `CRON_SECRET` (`python -c "import secrets; print(secrets.token_urlsafe(36))"`).

### 4.2 Step-by-Step Disposable Verification Procedure

1. **Provision Disposable External PostgreSQL 16**:
   - Create a temporary empty PostgreSQL 16 project on your chosen managed provider (Neon or Supabase).
   - Copy TWO temporary connection strings (keep strictly in your local terminal session; never commit or paste into logs):
     - **Direct TLS URL (`:5432`)**: `postgresql://<temp_user>:<temp_pass>@<host>:5432/<temp_db>?sslmode=require`
     - **Pooled PgBouncer URL (`:6543` / `-pooler`)**: `postgresql://<temp_user>:<temp_pass>@<pooler_host>:6543/<temp_db>?sslmode=require&pgbouncer=true`
2. **Prepare Clean Embarko Backend Bundle (No Dockerfile, No `.env`, No Tests)**:
   - Package `backend/` excluding `Dockerfile`, `.venv`, `.env*`, `tests/`, `__pycache__/`, and `.pytest_cache/` so Embarko detects pure Python (`requirements.txt` + `main.py` + `embarko.json`).
   - Deploy as a temporary disposable Embarko app (e.g., `netphantom-pg-probe`).
3. **Configure Disposable Server Env Vars (Write-Only Encrypted)**:
   - Set via Embarko Dashboard (`App setup`) or `PUT https://ship.embarko.ai/api/apps/netphantom-pg-probe/env-vars`:
     - `APP_ENV=production`
     - `DATABASE_URL=<disposable_direct_5432_url>`
     - `JWT_SECRET_KEY=<throwaway_32plus_byte_random_string>`
     - `REALTIME_TRANSPORT_MODE=http_polling`
     - `RUN_LOCAL_BACKGROUND_TASKS=false`
     - `GEMINI_API_KEY=` *(leave empty — verifies deterministic fallback & zero Gemini SDK load)*
     - `DB_POOL_SIZE=2`, `DB_MAX_OVERFLOW=3`, `DB_CONNECT_TIMEOUT_SECONDS=5`, `DB_COMMAND_TIMEOUT_SECONDS=15`
4. **Execute Live Probes**:
   - **Check A (Liveness & Runtime)**: `curl -sS https://netphantom-pg-probe.embarko.app/health/live` → confirm HTTP `200`, `realtime_transport_mode: "http_polling"`, `ai_mode: "deterministic_fallback"`.
   - **Check B (Direct `:5432` TLS Readiness)**: `curl -sS -w "\nHTTP=%{http_code} TIME=%{time_total}s\n" https://netphantom-pg-probe.embarko.app/health/ready`
     - Expected PASS: `HTTP=200`, `{"status":"ready","database":"postgresql",...}` in `<1.5s`.
     - Blocked egress signature: `HTTP=503` (`DATABASE_UNAVAILABLE`) taking `~5.0s` (`connect_timeout` hit) or immediate connection refused in Embarko task logs.
   - **Check C (Pooled `:6543` PgBouncer Readiness)**: Update `DATABASE_URL` to the disposable pooled URL (`?sslmode=require&pgbouncer=true`) and repeat Check B.
   - **Check D (Live Cgroup Memory Check)**: Trigger `GET /api/v1/internal/tasks/maintenance` with Embarko's auto-injected `CRON_SECRET` (or inspect startup logs) to verify live `cgroup_current_mib` and Python `3.x` minor version.
5. **Mandatory Teardown**:
   - Delete the disposable Embarko test app (`netphantom-pg-probe`).
   - Delete the disposable external PostgreSQL project/branch permanently.
   - Record ONLY non-secret metrics (`PASS`/`FAIL`, latency ms, Python minor version, cgroup MiB) in this document.

### 4.3 Approved Decision Gate (`OPT-DEC-05`)
- **If Check B (`:5432`) or Check C (`:6543`) returns HTTP `200`**: Mark live egress `VERIFIED` and proceed with **Option 1** (Embarko Two-App + External Managed PostgreSQL 16).
- **If BOTH `:5432` and `:6543` fail due to Embarko egress blocking**: Activate **Option 2 (`OPT-DEC-05`, Conditionally Approved)** — Frontend on Embarko static Vite SPA + Backend on external managed Python host (`>=512 MB–1 GB` RAM) + External Managed PostgreSQL 16 over HTTPS with HTTP polling. **Never substitute SQLite (`DEC-001`).**
