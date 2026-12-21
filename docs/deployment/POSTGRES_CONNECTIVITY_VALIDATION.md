# NetPhantom — External PostgreSQL Connectivity, TLS & Recovery Validation

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DEPLOY-03` |
| **Milestone** | Phase 3, Milestone 3.4 — Embarko Hosting Constraints Validation |
| **Version** | `1.0.0` |
| **Validation Date** | `2026-12-21` |
| **Status** | Disposable TLS/Pool/Recovery `VERIFIED`; Live Embarko-to-External-PG Egress **`UNVERIFIED`** |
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

**Required Engine Hardening (documented here for stakeholder approval before editing code)**:
1. Parse and strip libpq query parameters (`sslmode`, `channel_binding`) from `DATABASE_URL` in `engine.py`.
2. Translate `sslmode` into a strict Python `ssl.SSLContext` (`ssl.create_default_context()` for `verify-full`/`verify-ca`, or TLS-encrypted context for `require`) passed via `connect_args["ssl"]`.
3. Configure explicit network bounds: `connect_args={"timeout": 5.0, "command_timeout": 15.0}` so a silent firewall drop cannot freeze the single Embarko worker.
4. Set `pool_recycle=300`, `pool_timeout=10.0`, and optional `statement_cache_size=0` when connecting through PgBouncer transaction poolers (port `6543`, e.g., Supabase Pooler / Neon Pooled Endpoint).

---

## 3. Empirical Failure & Automatic Recovery Validation (`Check 5a–5c`)

Tested NetPhantom's real FastAPI readiness probe (`GET /health/ready` in [backend/app/api/health.py](file:///d:/NETPhantom/backend/app/api/health.py)) in a continuous container process while its disposable PostgreSQL 16 database (`netphantom-pg-recovery-probe`) was forcibly stopped and restarted mid-lifecycle:

| Phase | Action Executed | HTTP Status | Response Body / Security Verification | Elapsed (ms) |
| :--- | :--- | :---: | :--- | :---: |
| **`5a` (Healthy)** | Initial `GET /health/ready` against live disposable DB | **`200 OK`** | `{"status":"ready","database":"postgresql","realtime_transport_mode":"http_polling","ai_mode":"deterministic_fallback"}` | 41.63 |
| **`5b` (DB Outage)** | `docker stop netphantom-pg-recovery-probe`, then `GET /health/ready` | **`503 Service Unavailable`** | `{"error":{"code":"DATABASE_UNAVAILABLE","message":"PostgreSQL database is not reachable.","details":{},"request_id":"...","timestamp":"..."}}` — **`creds_leaked: false`**, process stayed healthy, zero raw driver traceback exposed | 2,573.17 |
| **`5c` (Auto-Recovery)** | `docker start netphantom-pg-recovery-probe`, wait `pg_isready`, then `GET /health/ready` | **`200 OK`** | `pool_pre_ping=True` transparently detected dead socket, evicted stale connection, established fresh connection, and restored `200 ready` automatically with zero manual restart | 12.97 |

---

## 4. Mandatory Live Embarko Egress Verification Protocol (`UNVERIFIED` Gate)

Because Embarko's container egress policy for raw TCP ports `5432` and `6543` is undocumented, the following 5-minute disposable test MUST be executed as soon as an Embarko test app and a **disposable** free-tier external PostgreSQL database (e.g., Neon or Supabase scratch project — never production credentials) are available:

1. Deploy `backend/` (with hardened `sslmode` handling in `engine.py`) as a temporary Embarko test app.
2. Set `DATABASE_URL` via Embarko's encrypted write-only env vars API (`PUT https://ship.embarko.ai/api/apps/{name}/env-vars`) pointing to the disposable external PostgreSQL host:
   - **Test A (Direct Port `5432`)**: Verify `GET /health/ready` returns `200` and TLSv1.2/1.3 is active.
   - **Test B (Pooled Port `6543` / PgBouncer)**: Verify `GET /health/ready` with `statement_cache_size=0` returns `200`.
3. Record exact observed latency (`ms`), `sys.version`, and pass/fail status.
4. Immediately delete the disposable test database and temporary Embarko app.

### Decision Tree Based on Live Egress Outcome
- **If TCP `5432` or `6543` succeeds on Embarko**: Proceed with **Option 1** (Embarko Two-App + External Managed PostgreSQL 16 + approved 256 MB memory optimizations).
- **If Embarko blocks BOTH TCP `5432` and `6543`**: Do **NOT** fall back to SQLite (`DEC-001`). Escalate immediately to **Option 2** (Embarko Static Frontend SPA + `>=512 MB` Managed Python API Host + External Managed PostgreSQL 16) or **Option 3** (PostgreSQL over HTTPS port `443` driver via formal ADR).
