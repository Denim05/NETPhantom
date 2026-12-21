# NetPhantom — Backend Architecture (Modular Monolith)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-04` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Stack** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2 (Async), Alembic, Uvicorn |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `ADR-001`, `ADR-003`, `NFR-013`, `NFR-018`, `NFR-021`, `NFR-023`, `SEC-006`–`SEC-014` |

---

## 1. Modular Monolith Package Layout

The backend lives under `backend/` so `backend/` can be deployed directly as a standalone Embarko Python service (with top-level `main.py`, `requirements.txt`, and `embarko.json`) AND mounted cleanly inside `docker-compose.yml` for local development.

```text
backend/
├── main.py                          # Embarko & CLI entrypoint: uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 8000)))
├── requirements.txt                 # Pinned Python dependencies
├── embarko.json                     # Embarko schedules (retention & stale sweep) + {"lock": false}
├── Dockerfile                       # Multi-stage non-root Docker build (excluded from Embarko uploads)
├── alembic.ini
├── alembic/
│   └── versions/                    # Versioned PostgreSQL migrations
└── app/
    ├── __init__.py
    ├── factory.py                   # create_app() FastAPI factory, middleware registration, lifespan hooks
    ├── core/                        # Cross-cutting infrastructure (no domain logic)
    │   ├── config.py                # Pydantic BaseSettings (strict env loading; zero hardcoded secrets)
    │   ├── security.py              # Argon2id password hashing, JWT sign/verify, agent token SHA-256 verify
    │   ├── rbac.py                  # FastAPI dependencies: require_operator, require_admin, allow_demo_sandbox
    │   ├── errors.py                # Canonical error codes, custom exceptions, global RFC-style JSON handlers
    │   ├── logging.py               # Structured JSON logger with request_id & secret redaction filter
    │   ├── rate_limit.py            # Sliding-window in-memory limiter (auth, ingest, Gemini, simulations)
    │   └── validation.py            # RFC hostname/IP SSRF validator & probe target sanitizer
    ├── db/
    │   ├── engine.py                # Async SQLAlchemy 2 engine (asyncpg / psycopg) + connection pooling
    │   ├── session.py               # AsyncSession dependency generator
    │   └── base.py                  # DeclarativeBase + common UUID/timestamp mixins
    ├── models/                      # SQLAlchemy 2 ORM definitions (16 tables matching 02_DATABASE_DESIGN.md)
    │   ├── enums.py
    │   ├── user.py
    │   ├── agent.py
    │   ├── device.py
    │   ├── simulation.py
    │   ├── telemetry.py
    │   ├── diagnostic.py
    │   └── audit.py
    ├── schemas/                     # Pydantic v2 strict DTOs (API requests/responses + AI evidence contracts)
    │   ├── common.py                # Envelope, pagination, SourceType enum, ErrorResponse
    │   ├── auth.py
    │   ├── agent.py
    │   ├── telemetry.py
    │   ├── simulation.py
    │   ├── diagnostic.py            # DiagnosticEvidenceBundle, RootCauseHypothesis, ConfidenceBreakdown
    │   ├── analytics.py
    │   └── realtime.py              # WebSocket & Polling event schemas
    ├── repositories/                # Data access layer (explicit provenance filters; zero raw SQL concatenation)
    │   ├── agent_repo.py
    │   ├── device_repo.py
    │   ├── telemetry_repo.py
    │   ├── simulation_repo.py
    │   ├── fault_truth_repo.py      # ISOLATED: imported ONLY by SimulationService & CI benchmark harness
    │   ├── diagnostic_repo.py
    │   └── audit_repo.py
    ├── services/                    # Application use-case orchestration & transaction boundaries
    │   ├── auth_service.py
    │   ├── agent_service.py         # Enrollment, token rotation/revocation, heartbeat, staleness detection
    │   ├── ingestion_service.py     # Idempotent real telemetry ingest + real-time anomaly hook
    │   ├── telemetry_service.py     # Segmented metric queries, PhantomTrace path assembly
    │   ├── simulation_service.py    # Manages PhantomSim runtime instances, catch-up stepping, DB persistence
    │   ├── diagnostic_service.py    # Orchestrates PhantomAI pipeline, incident lifecycle, scoped chat
    │   ├── analytics_service.py     # Segmented p50/p95/p99 aggregations, MTTR, incident comparisons
    │   ├── maintenance_service.py   # Retention pruning & stale agent/simulation sweeper (triggered by schedule)
    │   └── settings_service.py      # Non-sensitive health & integration status overview
    ├── realtime/
    │   ├── manager.py               # WebSocket connection hub scoped by environment/session + auth guard
    │   └── polling.py               # Cursor-based incremental delta helper for HTTP polling fallback
    ├── simulation/                  # DECOUPLED pure-Python PhantomSim package (zero FastAPI/DB imports)
    │   ├── models.py                # Topology, Node, Link, FaultSpec, TickTelemetry dataclasses/Pydantic
    │   ├── graph.py                 # NetworkX routing, shortest path, cut-vertex helpers
    │   ├── engine.py                # Deterministic PRNG tick simulator + 5 fault propagation models
    │   ├── presets.py               # 5 curated benchmark topologies
    │   └── evaluator.py             # Blind RCA accuracy benchmark harness (SIM-011)
    ├── ai_engine/                   # DECOUPLED 4-layer PhantomAI package (zero FastAPI/DB imports)
    │   ├── detector.py              # L1: Lazy-imported Scikit-learn Isolation Forest + NumPy rolling z-score
    │   ├── correlator.py            # L2: NetworkX blast-radius & shared-choke-point correlator
    │   ├── rca_engine.py            # L3: Deterministic 7-class RCA rules + explainable confidence calculator
    │   ├── gemini_client.py         # L4: google-genai SDK adapter (strict grounding, 15s timeout, retry cap)
    │   ├── fallback.py              # Deterministic narrative & troubleshooting template renderer
    │   └── pipeline.py              # Facade executing L1 -> L2 -> L3 -> L4 (with automatic fallback)
    ├── reports/
    │   └── compiler.py              # Deterministic / AI-enhanced Markdown & JSON diagnostic report generator
    └── api/
        ├── health.py                # /health/live and /health/ready (DB check)
        └── v1/
            ├── router.py            # Aggregates all v1 routers under /api/v1
            ├── auth.py
            ├── agents.py
            ├── devices.py
            ├── telemetry.py
            ├── simulations.py
            ├── anomalies.py
            ├── diagnostics.py
            ├── analytics.py
            ├── reports.py
            ├── settings.py
            ├── realtime_ws.py       # /ws/v1/stream
            └── internal_tasks.py    # /api/v1/internal/tasks/* (CRON_SECRET guarded for Embarko schedules)
```

---

## 2. Strict Dependency & Import Rules (`NFR-018`)

```mermaid
flowchart TD
    API["api/v1/* (HTTP / WS Routers)"] --> Services["services/* (Use-Case Orchestration)"]
    API --> Schemas["schemas/* (Pydantic v2 DTOs)"]
    Services --> Repos["repositories/* (SQLAlchemy 2)"]
    Services --> Sim["simulation/* (Pure Python + NetworkX)"]
    Services --> AI["ai_engine/* (Pure Python + ML + Gemini)"]
    Services --> Reports["reports/*"]
    Services --> Realtime["realtime/*"]
    Repos --> Models["models/* + db/*"]
    Sim --> Schemas
    AI --> Schemas
```

**Enforced Import Boundaries (verified via unit test in Phase 3+)**:
1. `app.simulation` MUST NEVER import from `fastapi`, `sqlalchemy`, `app.api`, `app.repositories`, or `app.ai_engine`.
2. `app.ai_engine` MUST NEVER import from `fastapi`, `sqlalchemy`, `app.api`, `app.repositories`, or `app.simulation.evaluator` / `fault_truth_repo`.
3. `app.services.diagnostic_service` MUST NEVER import `fault_truth_repo` (`SIM-008`).
4. `app.api.*` MUST NEVER execute SQLAlchemy queries directly—every mutation and query passes through `services/`.

---

## 3. Request Lifecycle & Middleware Stack

Requests traverse the ASGI middleware stack in strict order:

1. **Request-ID & Structured Logging Middleware**: Assigns UUID `X-Request-ID`, logs method/path/status/latency_ms as JSON, scrubs `Authorization`, `Cookie`, `token`, `password`, and `api_key` keys (`NFR-023`).
2. **Security Headers Middleware**: Injects `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and baseline CSP (noting Embarko replaces CSP on its edge per `11_DEPLOYMENT_ARCHITECTURE.md`) (`SEC-012`).
3. **Strict CORS Middleware**: Allows only explicitly configured `CORS_ORIGINS` (e.g., `http://localhost:5173`, `https://netphantom-web.embarko.app`); never wildcard `*` with credentials (`SEC-012`).
4. **Body-Size Guard Middleware**: Rejects payloads `> 1 MB` on standard endpoints and `> 5 MB` on `/api/v1/agents/{id}/telemetry` offline buffer flushes with HTTP `413` (`SEC-010`).
5. **Rate-Limiting Middleware**: Enforces sliding-window quotas per IP / user / agent token (`SEC-010`).
6. **Global Exception Handler**: Catches domain errors (`NetPhantomError`), `RequestValidationError`, and unhandled exceptions, returning the standardized JSON error envelope with zero Python tracebacks leaked in production (`NFR-013`).

### Standardized Error Envelope (`NFR-013`)
```json
{
  "error": {
    "code": "PROVENANCE_MISMATCH",
    "message": "Simulated session cannot accept REAL_AGENT telemetry.",
    "details": {},
    "request_id": "9f8c2b10-5b91-4a7a-a8a1-3b31df8f12c9",
    "timestamp": "2026-12-21T15:30:00Z"
  }
}
```

---

## 4. Authentication, RBAC & Demo Sandbox Architecture (`DEC-003`, `SEC-006`)

Three explicit actor scopes exist across the backend:

| Actor Scope | Auth Mechanism | Allowed Capabilities | Explicitly Denied (HTTP 403) |
| :--- | :--- | :--- | :--- |
| **`operator` / `admin`** | `HttpOnly; Secure; SameSite=Lax` JWT session cookie (or `Authorization: Bearer <jwt>` for API clients); Argon2id password verify | Full access: Real agent enrollment/revocation, probe config, on-demand local checks, Local Monitor, PhantomSim, PhantomDetect, PhantomAI, History, Analytics, Settings, Audit Log (`admin`). | None (subject to read-only network safety `FR-033`). |
| **`demo_sandbox`** | One-click `POST /api/v1/auth/demo-session` issuing a short-lived (60 min), scoped `role=demo_viewer` JWT | Load PhantomSim presets, create temporary sandbox topologies, run simulations (capped at 1 active run/session), inject faults, inspect PhantomTrace (Sim), PhantomDetect (Sim), PhantomAI + grounded chat (rate-limited), view explicitly labeled `SIMULATED` archived sample history, export simulation reports. | **ALL Real Agent endpoints**, agent enrollment, token list/revocation, Local Monitor real telemetry of operator devices, probe target edits, Settings mutations, and Audit Logs. |
| **`agent`** | `Authorization: Bearer np_agt_<raw>` validated against `SHA-256(token)` in `agent_registrations` where `revoked_at IS NULL` | Strictly scoped to its single `agent_id`: `POST /agents/{id}/heartbeat`, `POST /agents/{id}/telemetry`, `POST /agents/{id}/commands/{cmd_id}/result`. | Every web UI, admin, simulation, and cross-agent endpoint. |

---

## 5. Memory-Aware Single-Process Execution Design (Embarko Compatibility)

Because official Embarko documentation enforces a **hard 256 MB RAM ceiling** and **single-process model** (`11_DEPLOYMENT_ARCHITECTURE.md`), the backend implements strict memory discipline without compromising the approved stack:

1. **Lazy ML Import Pattern**: `scikit-learn` (`IsolationForest`) and `pandas` are imported lazily inside `app.ai_engine.detector` only when anomaly detection is invoked, keeping cold startup lightweight and avoiding duplicate memory allocation across workers.
2. **Single Async Worker**: Uvicorn runs with `workers=1` (`asyncio` event loop), eliminating multi-worker memory multiplication.
3. **Bounded In-Memory Caches**: Rolling entity baselines use fixed-length NumPy ring buffers (`max_window = 120` samples per active entity, LRU capped at `50` active entities) rather than keeping full historical DataFrames in RAM.
4. **No `APScheduler` / Multi-Process Workers**: Periodic retention cleanup and stale-agent sweeps expose `CRON_SECRET`-authenticated routes (`/api/v1/internal/tasks/maintenance`) invoked by Embarko `schedules` (`embarko.json`) in cloud mode or a lightweight async background toggle in Docker mode (`RUN_LOCAL_BACKGROUND_TASKS=true`).
5. **On-Demand Simulation Catch-Up**: `SimulationService` advances active runs smoothly via an async tick loop AND performs deterministic `step_to_now()` catch-up upon HTTP poll or API read, ensuring simulations work accurately even under Embarko free-tier CPU throttling.
