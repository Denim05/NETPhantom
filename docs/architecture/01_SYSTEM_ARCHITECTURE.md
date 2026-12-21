# NetPhantom — System Architecture

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-01` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `ADR-001`–`ADR-010`, `FR-001`–`FR-033`, `NFR-001`–`NFR-024`, `SEC-001`–`SEC-014` |

---

## 1. Architectural Style & Core Principles

NetPhantom adopts a **Three-Unit Modular Architecture** designed for production discipline without premature distributed-systems bloat:

1. **NetPhantom Web Platform (Modular Monolith Backend + Responsive React 19 SPA)**:
   - A single FastAPI application partitioned internally into clean, unidirectional Python domain modules (`api`, `services`, `realtime`, `simulation`, `ai_engine`, `reports`, `models`, `core`).
   - A decoupled React 19 + TypeScript + Vite SPA communicating exclusively via versioned HTTPS REST (`/api/v1/*`) and real-time streaming (`/ws/v1/stream` with automatic HTTP polling fallback).
2. **NetPhantom Local Monitoring Agent (Standalone Host Process)**:
   - Independently installed and executed Python 3.12+ async process running directly on the user's monitored machine (Windows 10/11 primary, OS-adapter prepared for Linux/macOS).
   - Zero dependency on cloud backend availability to collect measurements; communicates outbound-only over HTTPS with a bounded local offline buffer.
3. **Decoupled Compute Packages (`PhantomSim` & `PhantomAI`)**:
   - Hosted inside the backend monolith for simple deployment, yet structurally isolated (zero FastAPI/HTTP imports) so both can be instantiated, stepped, benchmarked, and Pytest-verified independently.

### Architectural Invariants (Non-Negotiable)
- **Invariant 1 — Zero Cross-Contamination (`FR-001`, `ADR-009`)**: Real telemetry (`REAL_AGENT`) and simulated telemetry (`SIMULATED_ENGINE`) are isolated across database `CHECK` constraints, API query scopes, ML baseline caches, Gemini prompts, and UI badges.
- **Invariant 2 — Zero Fake Real Telemetry (`FR-002`, `DEC-006`)**: If no local agent is connected or a probe fails, the platform displays explicit `OFFLINE` / `NO_DATA` / `CAPABILITY_UNAVAILABLE` states.
- **Invariant 3 — Zero AI Single Point of Failure (`AI-008`, `NFR-010`)**: Gemini is strictly Layer 4 (narrative/chat). Layers 1–3 (Isolation Forest, NetworkX correlation, Deterministic RCA + confidence scoring) operate 100% locally without external AI dependencies.
- **Invariant 4 — Strictly Read-Only Host Posture (`FR-033`, `SEC-005`)**: No API route, agent command, or AI output can modify host network configurations, routes, DNS settings, or firewall rules.
- **Invariant 5 — Server-Side Secrets Only (`SEC-001`, `DEC-004`)**: `GEMINI_API_KEY`, `DATABASE_URL`, `JWT_SECRET_KEY`, and token hashes exist solely on the backend.

---

## 2. High-Level System Context Diagram

```mermaid
flowchart TB
    subgraph ClientTier["Client Tier (Desktop & Mobile Browsers 360px–1920px+)"]
        Operator["Authenticated Operator\n(Full Real + Sim + Settings)"]
        Judge["Embarko Judge / Guest\n(1-Click Demo Sandbox: Sim + AI Only)"]
        ReactSPA["React 19 + TypeScript + Vite SPA\nTailwind CSS 4 · shadcn/ui · Zustand · TanStack Query\nReact Flow · Recharts · Lucide React"]
        Operator --> ReactSPA
        Judge --> ReactSPA
    end

    subgraph LocalHost["User Local Host (Windows 10/11 — Future Linux/macOS)"]
        LocalAgent["NetPhantom Local Monitoring Agent\n(Standalone Python 3.12+ Async Process)\npsutil · dnspython · ICMP/TCP · Gateway Probes"]
        LocalBuffer[("Local SQLite Ring Buffer\n(Max 50 MB / 24h Outage Recovery)")]
        OptPkt["Optional Packet Metadata Module (P2)\nScapy / tshark — Disabled by Default\nLocal Host Opt-In Only · Zero Payload"]
        LocalAgent <--> LocalBuffer
        OptPkt -.->|"Local Opt-In Only"| LocalAgent
    end

    subgraph BackendMonolith["NetPhantom Backend (FastAPI Modular Monolith — Python 3.12+)"]
        APIGateway["API & Auth Layer (/api/v1/*)\nJWT / RBAC / Demo Sandbox Guard / Rate Limiter / Pydantic v2"]
        RealtimeHub["Realtime Layer\nWebSockets (/ws/v1/stream) + Polling Cursor API"]
        IngestSvc["Ingestion & Device Service\nAgent Auth · Heartbeat · Idempotent Batch Ingest · Staleness"]
        SimEngine["PhantomSim Engine (Decoupled)\nNetworkX Topology · Deterministic PRNG Ticks · 5 Fault Modes\nHidden Ground-Truth Store"]
        PhantomAI["PhantomAI Intelligence Subsystem (Decoupled)\nL1: Isolation Forest + Baseline Stats (scikit-learn/NumPy/Pandas)\nL2: NetworkX Blast-Radius Correlator\nL3: Deterministic RCA + Confidence Engine (Pydantic v2)\nL4: Gemini Grounding Adapter + Offline Fallback"]
        ReportSvc["Analytics & Report Compiler\nSegmented p50/p95/p99 · Markdown / JSON Export"]

        APIGateway --> IngestSvc
        APIGateway --> SimEngine
        APIGateway --> PhantomAI
        APIGateway --> ReportSvc
        IngestSvc --> RealtimeHub
        SimEngine --> RealtimeHub
        IngestSvc --> PhantomAI
        SimEngine --> PhantomAI
    end

    subgraph DataAndExternal["Persistence & External AI Services"]
        Postgres[("PostgreSQL 16+\nNormalized Relational + Time-Series Schema\nSQL CHECK Provenance Isolation")]
        GeminiAPI["Google Gemini API (External HTTPS)\nConfigured via GEMINI_MODEL\n15s Hard Timeout · Grounded JSON Input Only"]
    end

    ReactSPA <-->|"HTTPS REST (/api/v1/*)\n+ WSS Primary / HTTP Polling Fallback"| APIGateway
    ReactSPA <-->|"WSS Stream (or Polling Fallback)"| RealtimeHub
    LocalAgent -->|"Outbound-Only HTTPS Push\nScoped Bearer Token · Zero Inbound Ports"| APIGateway
    IngestSvc <--> Postgres
    SimEngine <--> Postgres
    PhantomAI <--> Postgres
    ReportSvc <--> Postgres
    PhantomAI <-->|"google-genai SDK\n(Optional — Deterministic Fallback on Error)"| GeminiAPI
```

---

## 3. Component Responsibilities Matrix

| Component | Technology | Primary Responsibilities | Explicit Exclusions |
| :--- | :--- | :--- | :--- |
| **React Frontend SPA** (`frontend/`) | React 19, TS, Vite, Tailwind 4, shadcn/ui, Zustand, TanStack Query, React Flow, Recharts | Render all 10 modules responsively (`360px+`), manage WS-to-polling transport adaptation, display persistent `REAL AGENT` / `SIMULATED` badges, provide interactive topology editing & fault toggles, render evidence & AI chat. | Never holds API secrets; never computes authoritative RCA scores; never fabricates real metrics. |
| **FastAPI Backend** (`backend/`) | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, Uvicorn | Enforce auth/RBAC & Demo Sandbox boundaries, validate all payloads, ingest real agent telemetry, orchestrate PhantomSim lifecycles, trigger PhantomDetect/PhantomAI, serve analytics/reports, broadcast live updates, log audit events. | Never executes OS network mutations; never pushes connections inbound to user LANs; never mixes real & sim rows. |
| **Local Monitoring Agent** (`agent/`) | Python 3.12+, `asyncio`, `psutil`, `dnspython`, `httpx`, OS adapter (`Windows` first), optional P2 `Scapy`/`tshark` | Perform authentic OS-level measurements (NIC counters, latency, jitter, loss, DNS, gateway, internet), survive outages via local SQLite ring buffer, authenticate outbound with scoped Bearer token, run allowlisted read-only checks. | Never opens listening ports; never alters host OS network config; never captures packet payloads; never enables capture remotely. |
| **PhantomSim Engine** (`backend/app/simulation/`) | Pure Python, `NetworkX`, Pydantic v2, seeded `random.Random` | Represent virtual nodes (`endpoint`, `router`, `server`, `dns_service`) & links, execute deterministic tick math, inject/clear 5 fault modes, propagate multi-hop impacts, record isolated ground-truth fault logs. | Zero FastAPI/HTTP dependencies; never executes real OS sockets; ground truth never exposed to RCA inference. |
| **PhantomAI Subsystem** (`backend/app/ai_engine/`) | `scikit-learn` (Isolation Forest), `NetworkX`, `NumPy`, `Pandas`, custom Python RCA, Pydantic v2, `google-genai` | Detect multivariate anomalies per isolated entity baseline, compute NetworkX blast radius, run deterministic RCA across 7 root cause classes with itemized confidence scores, invoke Gemini safely with grounding & offline fallback. | Gemini never invents metrics, never assigns confidence scores, never executes remediation tools. |
| **PostgreSQL Database** | PostgreSQL 16+ (Docker local; external managed PG for cloud/Embarko) | ACID storage for users, agent tokens (hashed), devices, sessions, network metrics, virtual topologies, ground-truth faults, anomalies, incidents, evidence citations, AI explanations, chat turns, and audit logs. | Never substituted silently with SQLite (`DEC-001`). |
| **Google Gemini Integration** | External HTTPS API via `google-genai` SDK | Translate validated `DiagnosticEvidenceBundle` JSON into clear explanations, troubleshooting guidance, and scoped conversational answers. | Optional enhancement only; 15s hard timeout; rate-limited; zero direct database access. |

---

## 4. End-to-End Runtime Data Flows

### 4.1 Real Local Monitoring Flow (`REAL_AGENT`)
```mermaid
sequenceDiagram
    participant Host as Windows Host (Local Agent)
    participant Buf as Local SQLite Buffer
    participant API as FastAPI Backend
    participant DB as PostgreSQL
    participant AI as PhantomDetect / PhantomAI
    participant UI as Browser (Local Monitor)

    Host->>Host: Async probe cycle (psutil + ICMP/TCP + DNS + Gateway)
    alt Backend Reachable
        Host->>API: POST /api/v1/agents/{id}/telemetry (Bearer Token, batch_id)
        API->>API: Verify token hash & Pydantic schema (source_type=REAL_AGENT)
        API->>DB: Upsert idempotent network_metrics rows
        API->>AI: Evaluate rolling baseline + Isolation Forest (REAL_AGENT scope)
        AI-->>DB: Persist anomaly (if score exceeds threshold)
        API-->>UI: Push telemetry + anomaly event (WS or Polling)
        API-->>Host: 202 Accepted (ack batch_id + optional allowlisted command)
    else Internet / Backend Down
        Host->>Buf: Persist timestamped real outage batch (FIFO cap 50MB/24h)
        API->>API: Heartbeat timeout (>30s) -> mark agent OFFLINE
        API-->>UI: Push agent.status=OFFLINE (freeze last value, zero fake metrics)
        Note over Host,API: Later, when connectivity recovers:
        Host->>API: Flush buffered batches with original recorded_at & batch_id
        API->>DB: Idempotent insert (zero duplicates) -> outage evidence preserved
    end
```

### 4.2 Simulated Network & Blind RCA Flow (`SIMULATED_ENGINE`)
```mermaid
sequenceDiagram
    participant User as Operator or Demo Judge
    participant UI as React Flow (PhantomSim)
    participant API as FastAPI Backend
    participant Sim as PhantomSim Engine
    participant DB as PostgreSQL
    participant AI as PhantomAI (L1-L4)
    participant Gem as Google Gemini API

    User->>UI: Load preset or edit topology + Click Start
    UI->>API: POST /api/v1/simulations/{network_id}/sessions
    API->>Sim: Initialize NetworkX graph + deterministic seed
    loop Each Simulation Tick (1s / Catch-Up Step)
        Sim->>Sim: Compute shortest paths, queueing delay, loss, DNS status
        Sim->>DB: Write network_metrics (source_type=SIMULATED_ENGINE)
        Sim-->>UI: Broadcast sim.tick event (node/link statuses + KPIs)
    end
    User->>UI: Inject Fault (e.g., Core Router Congestion 95%)
    UI->>API: POST /api/v1/simulations/sessions/{id}/faults
    API->>DB: Record in fault_scenarios (GROUND TRUTH — hidden from AI)
    API->>Sim: Apply fault modifier on target node/link
    Sim->>DB: Emit degraded downstream telemetry
    AI->>DB: Read ONLY network_metrics + topology graph (NEVER fault_scenarios)
    AI->>AI: L1 Isolation Forest -> L2 NetworkX Blast Radius -> L3 Deterministic RCA + Confidence
    AI->>Gem: Send validated DiagnosticEvidenceBundle JSON (15s timeout)
    alt Gemini Succeeds
        Gem-->>AI: Grounded narrative + read-only checklist
    else Gemini Unavailable / Timeout
        AI->>AI: Deterministic Template Formatter (Deterministic Mode)
    end
    AI->>DB: Persist incident, diagnostic_evidence & ai_explanations
    API-->>UI: Push incident.diagnosed -> Render PhantomAI Workspace
```

---

## 5. Cross-Cutting Architectural Qualities

| Quality Concern | Architectural Mechanism | Reference |
| :--- | :--- | :--- |
| **Strict Provenance Isolation** | SQL `CHECK` constraints + mandatory `source_type` on all APIs + keyed ML caches + UI provenance chrome | `02_DATABASE_DESIGN.md`, `ADR-009` |
| **Mobile Responsiveness** | Stateless REST + lightweight delta payloads + lazy-loaded React Flow/Recharts route bundles + mobile touch drawer design | `NFR-001`, `NFR-014` |
| **Cross-Platform Agent Future-Proofing** | `PlatformNetworkAdapter` abstract base class isolating Windows calls (`windows.py`) from probe scheduling (`runner.py`) | `07_LOCAL_AGENT_ARCHITECTURE.md`, `NFR-019` |
| **Embarko Portability** | Single-process FastAPI entrypoint (`main.py` reading `PORT`), separated Vite SPA deploy, automatic WS → polling fallback, `embarko.json` cron routes instead of `APScheduler` | `11_DEPLOYMENT_ARCHITECTURE.md` |
| **Testability** | Zero HTTP dependencies in `simulation/` and `ai_engine/`; dependency injection for DB sessions and Gemini client mocks | `04_BACKEND_ARCHITECTURE.md`, `NFR-018` |
