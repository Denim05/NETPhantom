# NetPhantom — Phase 5 Operational Readiness Assessment

**Baseline Commit:** `ae8ba6e` (`main`)  
**Review Date:** 2026-12-22  
**Key Distinction:** This assessment explicitly separates **Product Development Readiness** (moving to Phase 6) from **Production Deployment Readiness** (hosting publicly on Embarko + external managed PostgreSQL).

---

## Domain Readiness Matrix

| Operational Domain | Status | Evidence & Current State | Remaining Gate / Action |
| :--- | :---: | :--- | :--- |
| **1. Local Development** | **READY** | Reproducible Docker PostgreSQL 16 (`netphantom-postgres`), Python 3.13 `.venv` (backend + agent), Node 22 Vite dev server, Alembic `0001_initial_schema (head)`. | None. |
| **2. CI / CD Pipeline** | **READY** | GitHub Actions Run `51036129599` on `ae8ba6e`: 4/4 jobs green (`Backend PG16`, `Local Agent`, `Frontend`, `Security & Hygiene`). Four consecutive green runs (`5f6e5a6`, `78d048f`, `135811e`, `ae8ba6e`). | Optional Phase 8 hardening: add `pip-audit`, `npm audit`, and agent strict `mypy` (`TD-06`). |
| **3. Database (PostgreSQL 16)** | **READY (Dev/CI)** | 16-table schema with strict provenance `CHECK` constraints, `asyncpg` TLS normalization, bounded pool (`pool_size=2`, `max_overflow=3`, `pool_pre_ping=True`, `pool_recycle=300`), zero schema drift across all of Phase 5. | Execute managed PG16 external connectivity test (`TD-01`) and backup/restore drill (`TD-05`) before production. |
| **4. Local Monitoring Agent** | **PARTIALLY READY** | Windows-first agent verified end-to-end (`54/54` tests, real `psutil` + `dnspython` + ICMP probes, TLS HTTPS, SHA-256 scoped bearer tokens, SQLite WAL offline buffer, 6-min soak passed). | Complete multi-hour 50 MB SQLite WAL soak (`TD-02`) and physical Wi-Fi-to-hotspot switchover (`TD-03`) before field release. |
| **5. Embarko Hosting** | **UNVERIFIED** | 256 MiB zero-swap memory budget validated locally (`91.48 MiB` peak RSS with 5 active sim sessions; OWASP Argon2id `19 MiB` bounded; Pandas removed from hot paths; HTTP polling enforced without WebSockets). However, live Embarko runtime deployment has not been executed. | Run live disposable deployment test on Embarko or activate approved Hybrid Hosting Fallback (`OPT-DEC-05`). |
| **6. External Managed PostgreSQL** | **UNVERIFIED** | Strict TLS/PgBouncer URL normalization and error recovery unit-tested (`test_deployment_optimizations.py`), but outbound TCP/TLS from Embarko to an external managed PG16 host remains **UNVERIFIED** without deployment access. | Mandatory pre-production gate (`DEC-001` / `TD-01`). |
| **7. Security & Compliance** | **READY (Dev) / HARDENING FOR PROD** | Argon2id password hashing, HttpOnly JWT cookies, RBAC, Demo Sandbox isolation, ADR-012 AST-enforced blind ground truth, secret-scrubbed structured JSON logs, zero tracked secrets or `shell=True`. | Add per-agent ingestion rate limiter (`TD-04`) and dependency CVE scanning (`TD-06`) prior to public launch. |
| **8. Backup & Recovery** | **NOT YET VERIFIED** | Simulation state recovers deterministically from PostgreSQL via blind PRNG checkpoints (`1.95–44.79 ms` at 10K ticks). Database-level backup/restore (`pg_dump`/`pg_restore`) drill has not yet been executed. | Author and test PostgreSQL backup/restore runbook (`TD-05`) in Phase 8/9. |
| **9. Monitoring & Observability** | **READY (Baseline)** | Structured JSON logging with request IDs and secret scrubbing, `/api/v1/health/live` & `/ready`, authenticated runtime memory monitor snapshot, security audit log table. | Add `bus_epoch` cursor resilience (`TD-07`) and external health alerting before production launch. |

---

## Architectural Health Summary

- **Modular Monolith Boundaries:** Cleanly preserved (`api` → `services` → `repositories` → `models`), verified by `test_modular_monolith_import_boundaries`.
- **Simulation Engine Independence:** `backend/app/simulation/` has **zero** imports of FastAPI, SQLAlchemy, asyncpg, NumPy, Pandas, or scikit-learn (re-verified by AST scan).
- **Frontend / Backend / Agent Separation:** Strict typed REST contracts (`api-client.ts` ↔ Pydantic v2 schemas), HTTP polling transport (Embarko-compatible), and independent outbound-only Python agent.
- **Memory & Dependency Discipline:** Peak full-stack RSS (`91.48 MiB`) leaves `>164 MiB` headroom under the `256 MiB` Embarko ceiling, providing safe budget for Phase 6 lazy-loaded `scikit-learn` `IsolationForest` (serialized via `Semaphore(1)`).

---

## Overall Verdict
- **Development / Phase 6 Operational Readiness:** **READY**
- **Production Deployment Readiness:** **NOT YET READY** (blocked on `TD-01` Embarko external PostgreSQL verification, `TD-02`/`TD-03` field-agent soak/switchover, `TD-04` per-agent rate limiter, and `TD-05` DB backup/restore drill).
