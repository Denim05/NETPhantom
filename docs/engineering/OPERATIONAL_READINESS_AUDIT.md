# NetPhantom — Operational Readiness Audit

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ENG-OPS-READINESS` |
| **Audited Baseline Commit** | `339c63d` (`main`) |
| **Overall Deployment Verdict** | **NOT YET PRODUCTION-DEPLOYED** (Core backend, PG16 schema, and Windows agent are hardened and locally verified; live Embarko external PostgreSQL TCP connectivity remains **UNVERIFIED**) |

---

## 1. Operational Controls Assessment

| Operational Area | Status | Evidence & Findings | Risk Level | Required Action |
| :--- | :--- | :--- | :--- | :--- |
| **Memory & 256 MB Runtime Safety** | IMPLEMENTED AND VERIFIED | `OPT-DEC-01..04`: Bounded PG pool (`pool_size=2, max_overflow=3`), OWASP Argon2id (`19 MiB`) with concurrency semaphore, Pandas removed from backend hot paths, lazy `google-genai`, verified zero-swap 256 MB stress test (`e7eb870`), agent RSS `41.67 MB` | Low | Maintain `test_deployment_optimizations.py` in CI |
| **TLS & Transport Security** | IMPLEMENTED AND VERIFIED | Agent enforces `httpx` TLS verification (`verify=True` / `SSLContext`, never `False`); backend asyncpg normalizes strict TLS (`verify-full`/`verify-ca`) in production; defensive HTTP headers (`CSP`, `X-Frame-Options: DENY`, `nosniff`) in `middleware.py` | Low | Verify HSTS header at reverse-proxy / hosting edge in Phase 9 |
| **CORS & Cookie Site Alignment** | IMPLEMENTED BUT INCOMPLETE | `docker-compose.yml` & `config.py` allow `http://localhost:5173`; Browser QA confirmed `localhost` vs `127.0.0.1` mismatch breaks `SameSite=Lax` cookies | Medium | Document explicit same-site origin alignment in `.env.example` & Phase 9 deployment guide; set `SameSite=None; Secure` only if cross-origin HTTPS hybrid hosting (`OPT-DEC-05`) is activated |
| **Agent Offline Durability & Disk Safety** | IMPLEMENTED AND VERIFIED (Unit) / INCOMPLETE (50 MB Soak) | SQLite WAL + `RLock` + `auto_vacuum=INCREMENTAL` + `.db/-wal/-shm` accounting + `quarantined_batches` + `SQLITE_FULL` recovery verified (`50/50` agent tests) | Low-Medium | Complete Milestone 4.6 security/reliability soak test & quarantine CLI |
| **Database Maintenance & Stale Sweeps** | IMPLEMENTED BUT INCOMPLETE | `/internal/tasks/maintenance` sweeps stale `agent_registrations` (`>30s`) and prunes `network_metrics` (`7d` real / `72h` sim); does not yet cascade `Device.status = 'OFFLINE'` | Medium | Patch stale-agent sweep in Milestone 4.6 / Phase 8 to keep `devices.status` synchronized |
| **CI/CD Pipelines** | IMPLEMENTED BUT INCOMPLETE | `.github/workflows/ci.yml` verifies backend, agent, frontend, Alembic round-trip, and secret/shell hygiene; missing `pip-audit`, `npm audit` gating, and agent `mypy --strict` | Medium | Harden `ci.yml` in Milestone 4.6 / Phase 8 |
| **Container Security** | IMPLEMENTED AND VERIFIED | Non-root `USER` verified in `backend/Dockerfile` and `frontend/Dockerfile`; healthchecks configured in `docker-compose.yml` | Low | Keep Docker strictly for local/portable dev (not assumed on Embarko) |
| **Rollback & Migration Safety** | IMPLEMENTED AND VERIFIED | Alembic `upgrade head -> downgrade base -> upgrade head` round-trip tested in CI (`0001_initial_schema.py`) | Low | Preserve strict additive migration discipline in future phases |
| **External Embarko Connectivity** | UNVERIFIED (BLOCKER FOR EMBARKO DEPLOY) | `docs/deployment/POSTGRES_CONNECTIVITY_VALIDATION.md` records outbound TCP from Embarko runtime to external PG16 as unverified | High (Deployment) | Run disposable connectivity test prior to Phase 9; trigger approved `OPT-DEC-05` hybrid fallback if blocked |
