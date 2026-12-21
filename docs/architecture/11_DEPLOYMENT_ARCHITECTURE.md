# NetPhantom — Deployment Architecture & Verified Embarko Platform Analysis

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-11` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Verification Date** | `2026-12-21` (Direct Primary-Source Verification against `https://embarko.ai/docs/*.md`) |
| **Status** | Draft — Pending Stakeholder Review |
| **Traceability** | `DEC-001`, `DEC-002`, `ADR-004`, `ADR-007`, `ADR-010`, `RSK-001`, `RSK-002`, `NFR-022` |

---

## 1. Official Embarko Documentation Verification Findings

In compliance with `DEC-001` and Phase 1 Section 3.I (*"Verify official Embarko documentation before making deployment assumptions. Do not claim an unverified platform feature."*), official Markdown specifications were retrieved directly from `https://embarko.ai/docs/` (`quickstart.md`, `prerequisites.md`, `deploy.md`, `two-apps.md`, `env-vars.md`, `data.md`, `own-database.md`, `schedules.md`, `embarko-json.md`, `app-limits.md`, `static-sites.md`) on `2026-12-21`.

### 1.1 Directly Verified Embarko Facts

| Evaluation Area | Verified Official Specification | Primary Source Doc | Architectural Impact on NetPhantom |
| :--- | :--- | :--- | :--- |
| **Process Memory** | **Hard 256 MB RAM per app; "it cannot be raised."** Single process per app; no multi-process background workers. | `deploy.md`, `prerequisites.md` | **CRITICAL LIMITATION** — Must strictly profile Python backend + `scikit-learn`/`pandas`/`numpy` RSS footprint in a Phase 3/6 live spike (`Section 4` below). |
| **CPU Limits** | Temporary (24h TTL) and free-plan server apps run with **limited CPU**; static sites are unaffected. Claiming raises the limit; paid upgrades remove it. | `app-limits.md` | Frontend deployed as static SPA (unaffected). Backend claimed permanently + uses request-driven simulation catch-up stepping (`step_to_now()`). |
| **Managed Databases & External PostgreSQL** | Embarko provides **no native managed PostgreSQL/MySQL** (`SQLite under DATA_DIR` is built-in; `own-database.md` also documents viaSocket workflows). Per `DEC-001`, **PostgreSQL remains our approved database** — we will NOT silently substitute SQLite. | `prerequisites.md`, `data.md`, `own-database.md` | Connect Backend to an **external managed PostgreSQL** (e.g., Neon or Supabase) via encrypted `DATABASE_URL` env var — **subject to live outbound TCP 5432/6543 egress verification (`Section 4.2`)**. |
| **WebSocket Support** | **Explicitly NOT supported** (`WebSockets / live push (Socket.IO, ws): not supported. Instead: Plain HTTP requests, polling from the browser.`). | `prerequisites.md`, `deploy.md` | Fully resolved by approved `DEC-002`: FastAPI WebSockets primary (Docker/standard hosts) + automatic transparent HTTP polling fallback (`06_REALTIME_COMMUNICATION.md`). |
| **Scheduled Tasks / Timers** | In-process timer libraries (`APScheduler`, `node-cron`) trigger deploy warning `in_process_timer` and are not supported. Instead, `embarko.json` supports up to **5 HTTP `GET` schedules** (min interval 5 min, max 5 min runtime, authenticated via auto-injected `Authorization: Bearer $CRON_SECRET`). | `schedules.md`, `embarko-json.md` | Retention pruning & stale agent/simulation sweep exposed via `GET /api/v1/internal/tasks/maintenance` and registered in `backend/embarko.json`. |
| **Environment Variables & Secrets** | Supported for **claimed server apps** via Dashboard (`App setup`) or `PUT https://ship.embarko.ai/api/apps/{name}/env-vars` (write-only encrypted). Reserved keys: `PORT`, `APP_NAME`, `APP_VERSION`, `DATA_DIR`, `STORAGE_URL`, `STORAGE_TOKEN`, `CRON_SECRET`. **Static sites have NO env vars.** | `env-vars.md`, `static-sites.md` | All secrets (`GEMINI_API_KEY`, `DATABASE_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS`) live strictly as server env vars on `netphantom-api`. Frontend public API URL lives in committed `frontend/src/config.ts` (`deploy.md`, `two-apps.md`). |
| **Build & Startup Commands** | **No Dockerfile** in Embarko uploads (exclude `Dockerfile`). Manifest MUST sit at the top of each uploaded folder (`backend/` and `frontend/` deployed as **two separate apps**).<br>• **Python (FastAPI)**: top-level `requirements.txt` + `main.py` starting Uvicorn on `host="0.0.0.0"` and `port=int(os.environ["PORT"])` with `debug=False`.<br>• **Vite / React SPA**: send source folder with top-level `package.json` (not `dist/` or `node_modules/`); Embarko runs `npm run build` and serves SPA with client-side route fallback. | `deploy.md`, `two-apps.md`, `static-sites.md` | Matches our clean `backend/` + `frontend/` repository split. Public judge access requires `"lock": false` in both apps' `embarko.json`. |
| **Security Headers (CSP)** | Embarko injects and **replaces** any app-set `Content-Security-Policy` header at its edge (allowing self, `https:`, `data:`, `blob:`, WebAssembly). | `deploy.md` | Backend still sets CSP for Docker/self-hosted deployments; frontend avoids patterns incompatible with Embarko's edge CSP. |
| **Upload & Packaging Limits** | Multipart `.tar.gz` via `POST https://ship.embarko.ai/apps` supports large apps; JSON/MCP connector capped at 25 MB / 2,000 files (chunked uploads above 150 KB). Unclaimed trial apps expire after **24 hours**. | `deploy.md`, `quickstart.md` | Exclude `.git`, `node_modules`, `.venv`, `.env*`, `Dockerfile`, `*.db`, `dist/` from Embarko upload tarballs; claim apps permanently prior to challenge submission. |

---

## 2. Dual Deployment Topologies

NetPhantom supports two cleanly structured deployment targets from the exact same codebase:

### Topology A — Local & Portable Docker Compose (Canonical Dev / QA / Full-Power Self-Hosted)
```mermaid
flowchart LR
    Agent["Windows Local Agent\n(Native Python 3.12+ Host Process)"]
    subgraph DockerCompose["Docker Compose Stack (docker-compose.yml)"]
        FE["netphantom-frontend\n(Vite Dev / Nginx Static SPA :5173/:80)"]
        BE["netphantom-backend\n(FastAPI + Uvicorn + WebSockets :8000)"]
        PG[("postgres:16-alpine\n(Persistent Volume :5432)")]
        FE <-->|"REST + WSS Primary"| BE
        BE <--> PG
    end
    Gem["Google Gemini API\n(HTTPS)"]
    Agent -->|"HTTPS/HTTP Outbound Push"| BE
    BE <--> Gem
```

### Topology B — Embarko Cloud Deployment (Two-App Split + External Managed PostgreSQL)
```mermaid
flowchart LR
    Judge["Desktop / Mobile Browser\n(Judge or Operator)"]
    Agent["Windows Local Agent\n(Native Python 3.12+ on User Laptop)"]

    subgraph EmbarkoCloud["Embarko Cloud Platform (*.embarko.app)"]
        FEApp["App 1: netphantom-web.embarko.app\n(Static Vite React SPA — No CPU Throttle\nembarko.json: lock=false)"]
        BEApp["App 2: netphantom-api.embarko.app\n(Python FastAPI — Single Process <= 256MB\nmain.py + requirements.txt + embarko.json schedules)"]
    end

    ExtPG[("External Managed PostgreSQL 16+\n(e.g., Neon / Supabase over TLS)\nConfigured via DATABASE_URL Env Var")]
    Gem["Google Gemini API\n(HTTPS via GEMINI_API_KEY Env Var)"]

    Judge -->|"HTTPS"| FEApp
    Judge <-->|"HTTPS REST + Auto HTTP Polling Fallback"| BEApp
    Agent -->|"Outbound-Only HTTPS Push\n(Scoped Bearer Token)"| BEApp
    BEApp <-->|"TLS Connection (*Pending Live Egress Verify)"| ExtPG
    BEApp <-->|"HTTPS (15s Timeout + Fallback)"| Gem
```

---

## 3. Exact Configuration, Build & Startup Specifications

### 3.1 Backend Embarko Entrypoint (`backend/main.py`)
```python
import os
import uvicorn
from app.factory import create_app

app = create_app()

if __name__ == "__main__":
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 8000)),
        log_level="info",
    )
```

### 3.2 Backend `embarko.json` (Committed — Zero Secrets)
```json
{
  "$schema": "https://embarko.ai/schema/embarko.json",
  "lock": false,
  "schedules": [
    {
      "cron": "*/10 * * * *",
      "path": "/api/v1/internal/tasks/maintenance",
      "timezone": "UTC",
      "name": "NetPhantom Stale Sweep & Retention Pruning"
    }
  ]
}
```

### 3.3 Frontend `embarko.json` & Public API Config
- `frontend/embarko.json`: `{"$schema": "https://embarko.ai/schema/embarko.json", "lock": false}`
- `frontend/src/config.ts`: Resolves `import.meta.env.VITE_API_BASE_URL || "https://netphantom-api.embarko.app"` (public non-secret URL; zero keys ever placed in frontend code).

### 3.4 Required Server Environment Variables (`netphantom-api` Only)
| Variable | Required | Default | Sensitive? | Notes |
| :--- | :---: | :--- | :---: | :--- |
| `DATABASE_URL` | Yes | — | **Yes** | Async PostgreSQL TLS URL (`postgresql+asyncpg://...`) |
| `JWT_SECRET_KEY` | Yes | — | **Yes** | >= 32-byte random signing key |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` | Initial setup | — | **Yes** | Seeds initial operator account once on clean DB |
| `GEMINI_API_KEY` | Optional | `""` | **Yes** | If absent, backend cleanly runs in `DETERMINISTIC_FALLBACK` |
| `GEMINI_MODEL` | Optional | `gemini-2.5-flash` | No | Configurable Flash model (`DEC-004`) |
| `CORS_ORIGINS` | Yes | `http://localhost:5173` | No | Comma-separated allowlist (e.g., `https://netphantom-web.embarko.app`) |
| `CRON_SECRET` | Auto on Embarko | Local dev value | **Yes** | Automatically injected by Embarko for `schedules` |
| `PORT` | Auto on Embarko | `8000` | No | Automatically injected by Embarko |
| `ENABLE_DEMO_SANDBOX` | Optional | `true` | No | Toggles 1-click judge Demo Sandbox Mode (`DEC-003`) |
| `RUN_LOCAL_BACKGROUND_TASKS` | Optional | `false` | No | `true` in Docker Compose; `false` on Embarko (uses `schedules`) |

---

## 4. Unresolved Platform Limitations & Mandatory Live Verification Gates

To remain 100% truthful and avoid any unverified claims, **two concrete Embarko technical constraints CANNOT be proven solely from reading documentation** and MUST be empirically verified via a minimal Phase 3/6 Live Embarko Spike before Phase 9 deployment:

### Unresolved Limitation #1 — Python ML Stack Memory Footprint Under Hard 256 MB RAM Ceiling (`RSK-001`)
- **Verified Fact**: Embarko caps every server app at **256 MB RAM** and states *"it cannot be raised"* (`deploy.md`).
- **Engineering Risk**: Importing `fastapi` + `uvicorn` + `sqlalchemy` + `asyncpg` + `google-genai` + `networkx` + `numpy` + `pandas` + `scikit-learn` (SciPy + OpenBLAS) in one Python 3.12 process frequently consumes **180–260+ MB RSS**, risking `OOMKilled` crashes on Embarko during Isolation Forest fitting.
- **Architectural Mitigations Built In**:
  1. Single Uvicorn worker (`workers=1`).
  2. Lazy-import `scikit-learn` and `pandas` only inside detector calls (`04_BACKEND_ARCHITECTURE.md`), and bound rolling NumPy caches (`max_window=120`).
  3. Avoid heavy Pandas object copies in hot paths; keep `requirements.txt` minimal (no dev/test deps in production `requirements.txt`).
- **Mandatory Live Spike Gate (Phase 3 / Phase 6)**: Deploy a minimal FastAPI + `scikit-learn` + `pandas` + `networkx` + `google-genai` probe to Embarko and measure actual peak RSS via `tracemalloc` / `/proc/self/status` (`VmHWM`).
- **Explicit Escalation Path (Zero Silent Substitution)**: If peak RSS on Embarko breaches 256 MB despite memory optimization, we will present empirical RSS numbers to the stakeholder for explicit approval of one of two options:
  - **Option A**: Keep `netphantom-web` (React SPA) deployed live on Embarko AND host `netphantom-api` on a `>= 512 MB–1 GB` container platform (e.g., Render/Fly.io/Railway) configured via `frontend/src/config.ts` (preserving 100% of the approved stack untouched), OR
  - **Option B**: Request formal stakeholder ADR approval to optimize/trim heavy runtime dependencies for the Embarko 256 MB tier while keeping full `scikit-learn` + `pandas` in Docker/CI.

### Unresolved Limitation #2 — Outbound TCP Port 5432/6543 Egress to External Managed PostgreSQL (`DEC-001`)
- **Verified Fact**: Official Embarko docs confirm Embarko has no managed PostgreSQL (`data.md`) and documents external DB connectivity via viaSocket (`own-database.md`), while **not explicitly documenting whether outbound raw TCP ports `5432` or `6543`** (standard PostgreSQL / PgBouncer ports on Neon/Supabase) are open or restricted by Embarko's egress firewall.
- **Mandatory Live Spike Gate (Phase 3)**: During Phase 3 foundation testing, run a minimal Embarko connectivity test attempting an `asyncpg` TLS connection to a test external PostgreSQL instance (testing both port `5432` direct and port `6543` pooled, as well as HTTPS port `443` if needed).
- **Contingency (Zero Silent Substitution)**: Do NOT substitute SQLite for PostgreSQL without explicit human sign-off (`DEC-001`). If Embarko blocks raw TCP `5432` egress, evaluate Neon's HTTPS/TLS SQL driver over port `443` (still 100% PostgreSQL!) or Option A split backend hosting, subject to stakeholder approval.

### Unresolved Limitation #3 — Exact Python Patch Version on Embarko Buildpack
- **Verified Fact**: Embarko confirms Python + `requirements.txt` support (`deploy.md`), without specifying the exact default Python 3.x minor version installed in its build container.
- **Verification**: Log `sys.version` during the Phase 3 Embarko spike and ensure all type annotations use `from __future__ import annotations` and Python 3.12+ compatibility (or verify `runtime.txt` / `.python-version` support if Embarko honors it).
