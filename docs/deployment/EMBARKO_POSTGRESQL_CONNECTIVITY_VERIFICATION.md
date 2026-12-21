# NetPhantom — Embarko External PostgreSQL Connectivity Verification

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DEPLOY-M46-01` |
| **Milestone** | Phase 4, Milestone 4.6 — Workstream E (Embarko External PostgreSQL Connectivity) |
| **Verification Date** | `2026-12-21` |
| **Official Result Classification** | **`NOT TESTABLE WITH AVAILABLE ACCESS`** |
| **Related Baseline Docs** | [POSTGRES_CONNECTIVITY_VALIDATION.md](file:///d:/NETPhantom/docs/deployment/POSTGRES_CONNECTIVITY_VALIDATION.md), [DEPLOYMENT_RECOMMENDATIONS.md](file:///d:/NETPhantom/docs/deployment/DEPLOYMENT_RECOMMENDATIONS.md) |

---

## 1. Honest Access & Runtime Assessment (E1 & E2)

Per Milestone 4.6 Workstream E rules, a local Docker or local Windows test **must NOT** be misrepresented as proof of live Embarko cloud egress connectivity.

Environment inspection conducted on `2026-12-21` confirmed:
- **Embarko CLI / API Credentials**: Not present in this local development environment (`Get-Command embarko` absent; zero `EMBARKO_*` environment variables configured).
- **Deployed Embarko Test Runtime URL**: No active deployed Embarko backend URL (`https://<app>.embarko.app`) was supplied or accessible from this workspace.
- **External Managed PostgreSQL Disposable Instance**: No disposable Neon/Supabase test connection string was provisioned or provided to this session.

Therefore, live egress verification from the actual Embarko cloud runtime is honestly classified as:

> **`NOT TESTABLE WITH AVAILABLE ACCESS`**

### Breakdown by E1 Requirement

| E1 Requirement (From Actual Deployed Embarko Runtime) | Live Embarko Status | Prior Local Hardened-Engine Verification (`OPT-DEC-01`) |
| :--- | :---: | :--- |
| DNS resolution to external managed PostgreSQL host | **NOT TESTABLE WITH AVAILABLE ACCESS** | Verified locally (`2.85 ms` valid, `NXDOMAIN` clean) |
| Outbound TCP connectivity (`:5432` direct / `:6543` PgBouncer) | **NOT TESTABLE WITH AVAILABLE ACCESS** | Verified locally with explicit `5.0s` connect timeout |
| PostgreSQL TLS negotiation (`TLSv1.2+` / `TLSv1.3`) | **NOT TESTABLE WITH AVAILABLE ACCESS** | Verified locally (`TLSv1.3`, `TLS_AES_256_GCM_SHA384`) |
| CA & hostname certificate validation (`CERT_REQUIRED`) | **NOT TESTABLE WITH AVAILABLE ACCESS** | Verified locally (`?sslmode=require` normalized to strict CA+hostname verify; untrusted CA rejected) |
| Authentication & minimal read-only query (`GET /health/ready`) | **NOT TESTABLE WITH AVAILABLE ACCESS** | Verified locally (`200 OK`, `database: postgresql`) |
| Bounded connection pooling (`pool_size=2, max_overflow=3, pool_recycle=300`) | **NOT TESTABLE WITH AVAILABLE ACCESS** | Verified locally (hard cap 5 PIDs, PgBouncer `statement_cache_size=0`) |
| Outage failure & automatic pool recovery (`pool_pre_ping=True`) | **NOT TESTABLE WITH AVAILABLE ACCESS** | Verified locally (`200` → `503` zero cred leak → auto-recovered `200`) |

---

## 2. Executable Runbook to Unblock Verification (Zero Production Credentials)

When Embarko deployment access and a disposable free-tier PostgreSQL 16 database (Neon or Supabase) are available, execute the exact zero-production-credentials procedure documented in [POSTGRES_CONNECTIVITY_VALIDATION.md §4](file:///d:/NETPhantom/docs/deployment/POSTGRES_CONNECTIVITY_VALIDATION.md):

1. Deploy `backend/` cleanly (without `Dockerfile`, `.env*`, or `tests/`) as a disposable Embarko app (`netphantom-pg-probe`).
2. Set write-only encrypted Embarko env vars pointing `DATABASE_URL` to the disposable PostgreSQL 16 direct (`:5432`) URL and throwaway `JWT_SECRET_KEY`, with `APP_ENV=production`, `REALTIME_TRANSPORT_MODE=http_polling`, `RUN_LOCAL_BACKGROUND_TASKS=false`.
3. Probe `GET https://netphantom-pg-probe.embarko.app/health/live` and `GET https://netphantom-pg-probe.embarko.app/health/ready`, recording HTTP status and latency for both direct (`:5432`) and pooled (`:6543`, `?pgbouncer=true`) endpoints.
4. Immediately destroy both the disposable Embarko test app and the disposable PostgreSQL database after recording non-secret results.

---

## 3. Approved Fallback Evaluation (`OPT-DEC-05`, E3)

No production hosting migration or database substitution has been performed.

- **Database Mandate Preserved (`DEC-001`)**: PostgreSQL 16+ remains NetPhantom's sole backend database. SQLite is NOT substituted.
- **If Live Embarko Test Later Classifies as `VERIFIED WORKING`**: Proceed with **Option 1** (Embarko static Vite SPA + Embarko Python backend + External Managed PostgreSQL 16 with `OPT-DEC-01`–`04` memory/TLS hardening).
- **If Live Embarko Test Later Classifies as `VERIFIED BLOCKED` (or remains blocked prior to demo freeze)**: Activate conditionally approved **Option 2 (`OPT-DEC-05`)**:
  - **Frontend**: Embarko static Vite SPA (`frontend/dist`).
  - **Backend**: External managed Python host (`>= 512 MB–1 GB` RAM) running the exact same FastAPI codebase unmodified.
  - **Database**: External managed PostgreSQL 16 over verified TLS.
  - **Transport**: HTTPS + Embarko-compatible HTTP cursor polling (`REALTIME_TRANSPORT_MODE=http_polling`).
