# NetPhantom — Embarko Platform Runtime & Hosting Validation

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DEPLOY-01` |
| **Milestone** | Phase 3, Milestone 3.4 — Embarko Hosting Constraints Validation |
| **Version** | `1.0.0` |
| **Validation Date** | `2026-12-21` |
| **Status** | Validation Complete — Live Egress & Buildpack Minor Version Explicitly Marked `UNVERIFIED` |
| **Traceability** | `DEC-001`, `DEC-002`, `ADR-014`, `ADR-017`, `ADR-019`, `RSK-001`, `RSK-002`, `NP-ARCH-11` |

---

## 1. Objective & Scope

This document records the authoritative verification of **Embarko** (`https://embarko.ai`) platform capabilities, runtime restrictions, packaging requirements, and unresolved verification gaps for **NetPhantom**.

In strict accordance with Milestone 3.4 rules:
- Every platform capability claimed below was verified directly against official Embarko Markdown documentation retrieved from `https://embarko.ai/docs/*.md` on `2026-12-21`.
- Any property that cannot be proven solely from official documentation or local Linux container emulation is **explicitly marked `UNVERIFIED`** rather than assumed.
- No production application code was modified during this validation milestone.

---

## 2. Primary Documentation Sources Verified (`2026-12-21`)

All 15 official Embarko specification pages below were retrieved and audited directly:

| Source Document | URL | Key Constraints Extracted |
| :--- | :--- | :--- |
| `quickstart.md` | `https://embarko.ai/docs/quickstart.md` | App deployment flow, 24h temporary unclaimed trial TTL, claim flow |
| `prerequisites.md` | `https://embarko.ai/docs/prerequisites.md` | No WebSockets (`Socket.IO`, `ws`), no native managed Postgres/MySQL, single-process apps |
| `deploy.md` | `https://embarko.ai/docs/deploy.md` | Hard **256 MB RAM ceiling (cannot be raised)**, no Dockerfiles in uploads, Python `requirements.txt` + `main.py` on `0.0.0.0:$PORT`, edge CSP override, upload limits |
| `two-apps.md` | `https://embarko.ai/docs/two-apps.md` | Separate `backend/` and `frontend/` apps; public API URL in committed `frontend/src/config.ts` |
| `static-sites.md` | `https://embarko.ai/docs/static-sites.md` | Vite/React source upload with top-level `package.json`, `npm run build`, SPA fallback routing, no static env vars, unaffected by server CPU throttling |
| `env-vars.md` | `https://embarko.ai/docs/env-vars.md` | Write-only encrypted server env vars on claimed apps (`PUT https://ship.embarko.ai/api/apps/{name}/env-vars`), reserved platform keys |
| `data.md` | `https://embarko.ai/docs/data.md` | Built-in `DATA_DIR` SQLite only; confirms absence of managed PostgreSQL service |
| `own-database.md` | `https://embarko.ai/docs/own-database.md` | Documents external database integration patterns (e.g., viaSocket) without guaranteeing raw outbound TCP `5432`/`6543` egress |
| `schedules.md` | `https://embarko.ai/docs/schedules.md` | Disallows `APScheduler`/`node-cron` (`in_process_timer` warning); max 5 HTTP `GET` schedules, min 5m interval, 5m timeout, `Authorization: Bearer $CRON_SECRET` |
| `embarko-json.md` | `https://embarko.ai/docs/embarko-json.md` | Manifest schema (`lock`, `schedules`), public judge access requires `"lock": false` |
| `app-limits.md` | `https://embarko.ai/docs/app-limits.md` | Free/temporary server app CPU limits; static sites unaffected; claiming lifts temporary limit |
| `status.md` | `https://embarko.ai/docs/status.md` | Deploy status lifecycle; builds stuck >45 minutes auto-fail |
| `errors.md` | `https://embarko.ai/docs/errors.md` | Platform error diagnostics & startup failure codes |
| `logs.md` | `https://embarko.ai/docs/logs.md` | Container task logs expose process exit codes and OOM kills |
| `claim.md` | `https://embarko.ai/docs/claim.md` | Claiming apps prevents 24h auto-expiration and enables encrypted env vars |

---

## 3. Runtime Restrictions Verification Matrix

| Restriction Area | Verification Status | Verified Specification / Finding | Impact on NetPhantom Architecture |
| :--- | :---: | :--- | :--- |
| **Supported Python Runtime** | **PARTIALLY VERIFIED** | **VERIFIED**: Native Python buildpack installs top-level `requirements.txt` and starts `main.py` (binding `0.0.0.0` and `int(os.environ["PORT"])`).<br>**`UNVERIFIED`**: Exact Python `3.x` minor/patch version preinstalled in Embarko's build container (and whether `.python-version` / `runtime.txt` pins it) is not stated in docs. | Backend targets Python `>=3.12` (`pyproject.toml`) with `from __future__ import annotations` across all modules. Log `sys.version` on first live Embarko test deploy before Phase 9. |
| **Single-Process Restriction** | **VERIFIED** | Strictly **one process per server app**. Multi-process Uvicorn workers, Celery, Redis workers, and in-process schedulers (`APScheduler`) are unsupported (`in_process_timer` deploy warning). | `backend/main.py` runs single-process Uvicorn (`workers=1`). Scheduled maintenance runs via `embarko.json` `schedules` calling `GET /api/v1/internal/tasks/maintenance` with `CRON_SECRET` (`ADR-014`). |
| **Hard Memory Ceiling** | **VERIFIED** | **Hard 256 MB RAM per app; "it cannot be raised"** (`deploy.md`). Linux container enforces hard cgroup OOM-kill (`Exit 137`), visible in Embarko task logs (`logs.md`). | **CRITICAL BLOCKER FOR UNOPTIMIZED STACK** — Empirical Linux cgroup v2 profiling proves full stack + 64 MiB Argon2id OOM-kills (`Exit 137`). See [MEMORY_PROFILE.md](file:///d:/NETPhantom/docs/deployment/MEMORY_PROFILE.md). |
| **CPU Limits & App Expiration** | **VERIFIED** | Temporary unclaimed apps expire after **24 hours** and have limited server CPU; claimed free apps lift trial limits; static sites are **not** CPU-throttled (`app-limits.md`, `claim.md`). | Deploy `frontend/` as static SPA (`netphantom-web`) for zero CPU throttling. Claim both apps before submission. Simulation uses bounded `step_to_now()` catch-up (`<=10` ticks/read) to tolerate CPU throttling. |
| **WebSockets Support** | **VERIFIED (UNSUPPORTED)** | Official docs explicitly state: *"WebSockets / live push (`Socket.IO`, `ws`): not supported. Instead: Plain HTTP requests, polling from the browser."* | Fully mitigated by `ADR-019`: `REALTIME_TRANSPORT_MODE=http_polling` on Embarko (`backend/app/core/config.py` + `frontend/src/config.ts`). Zero WS upgrade retries; `/ws/v1/stream` cleanly closes with code `4403` when disabled. |
| **HTTP Polling Compatibility** | **VERIFIED** | Standard HTTPS `GET` requests are natively supported. NetPhantom's cursor-based `/api/v1/realtime/poll` returns bounded `RealtimeEventEnvelope` deltas (`limit<=100`). | Live single-worker Uvicorn container benchmark measured **`p50 = 3.32 ms`** poll latency and `+1.09 MiB` RSS over 20 polls under a 256 MB cap (`MEMORY_PROFILE.md` Section 5). |
| **HTTP Request Behavior & Edge Headers** | **PARTIALLY VERIFIED** | **VERIFIED**: HTTPS terminated at Embarko edge; edge **replaces** any app-emitted `Content-Security-Policy` header with Embarko's platform CSP (allowing `self`, `https:`, `data:`, `blob:`, WebAssembly).<br>**`UNVERIFIED`**: Exact normal browser HTTP request timeout ceiling (docs confirm 5 min for scheduled routes only) and max request body size at Embarko's ingress proxy. | Backend keeps defensive security headers for Docker/self-hosted parity and enforces 1 MiB body limit in middleware (`SEC-008`). Gemini timeout capped at `15s` (`DEC-004`) to stay well below typical edge proxy timeouts (`30s–60s`). |
| **Environment Variable Configuration** | **VERIFIED** | Claimed server apps support encrypted write-only env vars via Dashboard (`App setup`) or `PUT https://ship.embarko.ai/api/apps/{name}/env-vars`. Reserved keys: `PORT`, `APP_NAME`, `APP_VERSION`, `DATA_DIR`, `STORAGE_URL`, `STORAGE_TOKEN`, `CRON_SECRET`. **Static sites have NO env vars.** | All secrets (`DATABASE_URL`, `JWT_SECRET_KEY`, `GEMINI_API_KEY`) live exclusively in `netphantom-api` server env vars. Frontend public API base URL lives in committed `frontend/src/config.ts` (zero secrets). |
| **Packaging & Upload Rules** | **VERIFIED** | **No Dockerfiles** in Embarko uploads (exclude `Dockerfile` and `docker-compose.yml`). Each app is uploaded separately (`backend/` and `frontend/`) with manifest at directory root. Multipart `.tar.gz` via `POST https://ship.embarko.ai/apps` (JSON/MCP capped at 25 MB / 2,000 files). Both apps require `"lock": false` in `embarko.json` for judge access. | Local Docker Compose files (`docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`) are strictly separated from Embarko upload bundles. Verified `backend/embarko.json` and `frontend/embarko.json` are valid JSON with `"lock": false`. |
| **External PostgreSQL Outbound Egress** | **`UNVERIFIED`** | Embarko provides **no native managed PostgreSQL** (`data.md`). Official docs do not specify whether Embarko's container egress firewall allows raw outbound TCP ports `5432` (PostgreSQL) or `6543` (PgBouncer) to external managed providers (Neon, Supabase, etc.). | Marked **`UNVERIFIED`** until tested directly from a live Embarko container against a disposable external PostgreSQL DB. See [POSTGRES_CONNECTIVITY_VALIDATION.md](file:///d:/NETPhantom/docs/deployment/POSTGRES_CONNECTIVITY_VALIDATION.md). |

---

## 4. Packaging Compliance Audit of Current Repository

Inspecting the repository at commit `ea3ecf5` against verified Embarko packaging constraints:

| Artifact | Path | Embarko Compliance Status | Notes |
| :--- | :--- | :---: | :--- |
| Backend entrypoint | [backend/main.py](file:///d:/NETPhantom/backend/main.py) | **COMPLIANT** | Top-level `main.py`, binds `0.0.0.0`, reads `int(os.environ.get("PORT", "8000"))`, single worker. |
| Backend dependencies | [backend/requirements.txt](file:///d:/NETPhantom/backend/requirements.txt) | **COMPLIANT (Core)** | Minimal 9 runtime dependencies; zero test/lint deps mixed in. Future ML/AI packages must follow Phase 3.4 recommendations before addition. |
| Backend manifest | [backend/embarko.json](file:///d:/NETPhantom/backend/embarko.json) | **COMPLIANT** | Valid JSON, `"lock": false`, 1 schedule (`*/10 * * * *` → `/api/v1/internal/tasks/maintenance`, UTC). |
| Frontend manifest | [frontend/embarko.json](file:///d:/NETPhantom/frontend/embarko.json) | **COMPLIANT** | Valid JSON, `"lock": false`. |
| Frontend public config | [frontend/src/config.ts](file:///d:/NETPhantom/frontend/src/config.ts) | **COMPLIANT** | Defaults to `https://netphantom-api.embarko.app` and `realtimeTransport: "http_polling"` with zero secrets. |
| Local Docker files | `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml` | **REQUIRES UPLOAD EXCLUSION** | Must remain excluded from Embarko upload tarballs (`.tar.gz` script / deploy exclusion list) so Embarko never detects a Dockerfile. |

---

## 5. Summary of Items Explicitly Marked `UNVERIFIED`

To preserve strict engineering honesty, the following three items **remain `UNVERIFIED`** because they require execution inside Embarko's live hosted runtime (not available locally in Milestone 3.4):

1. **Outbound TCP `5432` / `6543` Egress from Embarko to External Managed PostgreSQL** (`UNVERIFIED`).
2. **Exact Default Python `3.x` Minor Version in Embarko's Buildpack** (`UNVERIFIED` — must be confirmed `>=3.12` via live `/health/live` or startup log check).
3. **Embarko Ingress Edge Timeout for Normal User HTTP Requests** (`UNVERIFIED` — docs confirm 5 min for scheduled routes only; normal request timeout must be verified under a live 15s Gemini latency simulation).

All three items are tracked as explicit pre-Phase-9 live verification gates in [DEPLOYMENT_RECOMMENDATIONS.md](file:///d:/NETPhantom/docs/deployment/DEPLOYMENT_RECOMMENDATIONS.md).
