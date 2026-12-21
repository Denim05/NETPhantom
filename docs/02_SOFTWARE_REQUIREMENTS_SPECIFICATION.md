# NetPhantom — Software Requirements Specification (SRS)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-02` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Standard Alignment** | ISO/IEC/IEEE 29148 / IEEE 830 Structure |
| **Status** | Draft — Pending Stakeholder Approval |
| **Date** | `2026-12-21` |

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the complete functional, non-functional, interface, security, operational, and verification requirements for **NetPhantom** (*"See What Your Network Hides."*). It serves as the single authoritative contract guiding Phase 1 (Architecture), Phase 2 (UI/UX Design), Phases 3–7 (Implementation), Phase 8 (Testing & Hardening), and Phase 9 (Deployment & Demonstration).

### 1.2 Document Conventions & Requirement Classification
Every requirement across the NetPhantom documentation suite uses a unique traceable identifier and explicit provenance tags:

- **Identifier Prefixes**:
  - `FR-###` — Web Application & Platform Functional Requirements
  - `LM-###` — Real Local Monitoring Agent Requirements
  - `SIM-###` — Virtual Network Simulation Engine Requirements
  - `AI-###` — PhantomAI Hybrid ML / RCA / Generative AI Requirements
  - `NFR-###` — Non-Functional Requirements (Performance, Reliability, Usability, Maintainability)
  - `SEC-###` — Security, Privacy & Safety Requirements
- **Requirement Status Tags**:
  - **`[CONFIRMED]`** — Explicitly required by the Phase 0 Project Brief.
  - **`[PROPOSED]`** — Recommended by the engineering team for production completeness; requires human approval before Phase 1 lock-in.
- **Priority Levels**: `P0` (MVP Core), `P1` (MVP Enhanced), `P2` (Stretch), `P3` (Out of Scope for v1).
- **Assumptions & Open Decisions**: Tracked separately with `ASM-###` and `DEC-###` identifiers in [09_RISKS_AND_ASSUMPTIONS.md](file:///d:/NETPhantom/docs/09_RISKS_AND_ASSUMPTIONS.md) and summarized in Section 14 below.

### 1.3 Project Purpose & Problem Statement
Modern users rely on fragile multi-hop connectivity chains (local NIC → Wi-Fi/LAN → Default Gateway → DNS Resolver → ISP/WAN → Target Service). When performance degrades or connections drop, standard tools expose raw counters or disconnected alerts without identifying the true failure point. NetPhantom bridges the gap between raw network telemetry and human-understandable root cause explanations while also providing a safe virtual network lab for controlled failure simulation and validation.

### 1.4 Product Vision
NetPhantom provides a unified, dark-first cybersecurity and network intelligence web platform where:
- Real local Windows endpoints stream verified measurements securely to a backend server.
- Interactive virtual network topologies simulate realistic multi-hop traffic and injectable faults.
- A deterministic, graph-aware ML + rule diagnostic engine diagnoses failures with explainable confidence scores.
- Google Gemini translates verified structured findings into clear explanations, conversational Q&A, and safe troubleshooting checklists without ever fabricating telemetry.

---

## 2. Scope & Product Boundaries

### 2.1 System Scope (In-Scope)
NetPhantom comprises **three cooperating yet cleanly decoupled runtime units**:

1. **NetPhantom Web Platform (Modular Monolith + React SPA)**:
   - Backend API & real-time event server (FastAPI, SQLAlchemy 2, Alembic, PostgreSQL).
   - Responsive dark-first frontend covering 10 planned application modules: Overview Dashboard, Local Monitor, Device Center, PhantomSim, PhantomTrace, PhantomDetect, PhantomAI, Diagnostic History, Analytics & Reports, Settings.
2. **NetPhantom Local Monitoring Agent (Standalone Host Daemon/CLI)**:
   - Independently executed Python 3.12+ process on the user's Windows device (with OS abstraction for future Linux/macOS support).
   - Performs real, read-only local measurements and pushes telemetry securely outbound over HTTPS/WSS.
3. **PhantomSim Engine & PhantomAI Diagnostic Core (Decoupled Python Packages)**:
   - Independently unit-testable virtual topology simulator (NetworkX + deterministic PRNG).
   - Hybrid 4-layer diagnostic pipeline (Isolation Forest + NetworkX + Deterministic Python RCA + Pydantic v2 + Gemini API).

### 2.2 Out-of-Scope Features (v1)
The following capabilities are explicitly excluded from NetPhantom v1:
- **OS-1**: Automated network/host remediation (no modifying routing tables, DNS settings, firewall rules, DHCP leases, or interface states).
- **OS-2**: Deep Packet Inspection (DPI), unconsented packet capture, TLS/SSL decryption, or raw application payload storage.
- **OS-3**: Enterprise multi-vendor hardware management (SNMP MIB polling, NetFlow/sFlow/IPFIX collectors, BGP/OSPF router configuration).
- **OS-4**: Native iOS/Android background monitoring apps (mobile users access the responsive web platform).
- **OS-5**: Distributed microservices, Kafka/RabbitMQ brokers, or Kubernetes orchestration.
- **OS-6**: Multi-organization enterprise billing, SSO/SAML, or active offensive security scanning (port scanning external unauthorized hosts).
- **OS-7**: Fake or synthetic data injection disguised as live device telemetry.

---

## 3. Intended Users

Detailed personas and end-to-end use cases are defined in [05_USER_PERSONAS_AND_USE_CASES.md](file:///d:/NETPhantom/docs/05_USER_PERSONAS_AND_USE_CASES.md).

| User Class | Technical Level | Primary Goal in NetPhantom |
| :--- | :--- | :--- |
| **Power Users & Developers** | Intermediate | Diagnose real local Wi-Fi/DNS/ISP issues on their Windows machine without deciphering raw CLI logs. |
| **Networking Students & Learners** | Beginner–Intermediate | Build virtual topologies in PhantomSim, inject DNS/congestion/packet-loss faults, and study root cause evidence. |
| **Junior IT / Lab Administrators** | Intermediate–Advanced | Monitor multiple local lab machines, review anomaly timelines, and export evidence-backed incident reports. |
| **Embarko Challenge Judges & Reviewers** | Mixed (Technical & Product) | Evaluate UI polish, mobile responsiveness, interactive PhantomSim fault injection, PhantomAI grounding, and live real-agent demonstration. |

---

## 4. System Context & Operating Environment

```mermaid
flowchart LR
    subgraph LocalHost["User Local Machine (Windows 10/11)"]
        Agent["Local Monitoring Agent\n(Python 3.12+ / psutil / dnspython)"]
        OptPkt["Optional Packet Capture\n(Scapy / tshark - Opt-In Only)"]
        OptPkt -.->|"Disabled by default"| Agent
    end

    subgraph CloudOrLocal["NetPhantom Platform (Modular Monolith)"]
        WebUI["React 19 + Vite SPA\n(Desktop & Mobile Browsers)"]
        API["FastAPI Backend\n(REST + WebSockets + Polling Fallback)"]
        SimEngine["PhantomSim Engine\n(NetworkX Deterministic Simulator)"]
        AIEngine["PhantomAI Core\n(Isolation Forest + NetworkX + Deterministic RCA)"]
        DB[("PostgreSQL Database\n(Real & Simulated Isolated)")]

        WebUI <-->|"HTTPS / WSS (or Polling Fallback)"| API
        API <--> SimEngine
        API <--> AIEngine
        API <--> DB
    end

    Gemini["Google Gemini API\n(External HTTPS - Optional/Graceful Fallback)"]

    Agent -->|"HTTPS Outbound Push\n(Scoped Bearer Token)"| API
    AIEngine <-->|"Structured Evidence JSON Only\n(google-genai SDK)"| Gemini
```

### 4.1 Hardware Requirements

| Component | Minimum Specification | Recommended Specification | Status |
| :--- | :--- | :--- | :--- |
| **Local Monitored Host (Agent)** | 2-core x64 CPU, 4 GB RAM, 500 MB free disk, active Ethernet/Wi-Fi NIC | 4-core CPU, 8 GB RAM, 1 GB free disk | `[PROPOSED / ASM-003]` |
| **Backend & Database Server (Docker / Self-Hosted)** | 2 vCPU, 2 GB RAM, 10 GB SSD storage | 4 vCPU, 4 GB RAM, 20 GB SSD storage | `[PROPOSED / ASM-004]` |
| **Embarko Hosted Deployment** | Subject to Embarko runtime limits (public docs cite ~256 MB RAM/process — **must verify in Phase 1**) | Verified Embarko tier + external PostgreSQL if required | `[OPEN DECISION / DEC-001]` |
| **Client Device (Web Browser)** | Modern smartphone (`360px` width+) or desktop (`1280px+`), 4 GB RAM | Desktop `1440px+` for optimal topology canvas editing; any modern iOS/Android mobile browser | `[CONFIRMED]` |

### 4.2 Software Requirements

| Component | Required Software / Runtime |
| :--- | :--- |
| **Local Agent Host OS** | Windows 10 (21H2+) or Windows 11 (primary target); Python 3.12+. Optional: Npcap + Wireshark/tshark CLI ONLY if user explicitly enables packet inspection. Architecture prepared for future Linux (Ubuntu 22.04+) & macOS (14+). |
| **Backend Runtime** | Python 3.12+, FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2, Alembic, `google-genai`, `scikit-learn`, `networkx`, `numpy`, `pandas`. |
| **Database** | PostgreSQL 16+ (local Docker Compose or managed cloud PostgreSQL). |
| **Frontend Runtime** | Node.js 20 LTS+ (build/dev), React 19, TypeScript 5.x, Vite 6+, Tailwind CSS 4, shadcn/ui, Zustand, TanStack Query, React Flow, Recharts, Lucide React. |
| **Supported Browsers** | Latest 2 stable releases of Chrome, Edge, Firefox, Safari (desktop & mobile). |

---

## 5. External Interface Requirements

### 5.1 User Interfaces
- **Design Language**: Dark-first cybersecurity SaaS palette (deep midnight navy/obsidian surfaces, electric blue and violet interactive accents, restrained glowing status highlights, high-contrast typography).
- **10 Application Modules**: Structured navigation rail on desktop and collapsible bottom/drawer navigation on mobile, exposing Overview Dashboard, Local Monitor, Device Center, PhantomSim, PhantomTrace, PhantomDetect, PhantomAI, Diagnostic History, Analytics & Reports, and Settings.
- **Persistent Provenance Chrome**: Every metric card, chart, topology view, anomaly row, and AI report MUST visually identify its source (`REAL AGENT` vs. `SIMULATED`) with distinct iconography and labels (`FR-001`, `NFR-017`).

### 5.2 Hardware Interfaces
- The Local Monitoring Agent interfaces strictly through standard OS networking stacks and `psutil` / socket / ICMP APIs (read-only).
- If optional packet inspection is enabled locally, `Scapy`/`tshark` accesses capture interfaces via Npcap on Windows under explicit host permission (`SEC-004`).

### 5.3 Software Interfaces

| External Interface | Protocol / Library | Direction | Failure Handling |
| :--- | :--- | :--- | :--- |
| **PostgreSQL Database** | `asyncpg` / `psycopg` via SQLAlchemy 2 | Bidirectional | Health check probe `/health/ready`; transactional rollbacks; connection pool retries. |
| **Google Gemini API** | HTTPS via `google-genai` Python SDK | Outbound (Backend only) | Strict timeout (<= 15s); automatic fallback to deterministic narrative & checklist (`AI-008`). |
| **Windows OS Network Stack** | `psutil`, `dnspython`, `asyncio`, OS ping/gateway APIs | Local read-only | Per-probe exception isolation; reports `capability_unavailable` instead of fake data (`LM-014`). |
| **Optional Packet Inspector** | `Scapy` / `tshark` subprocess | Local read-only (Opt-in) | Disabled by default; fails closed if privileges or Npcap missing (`LM-010`, `SEC-004`). |

### 5.4 Communications Interfaces
- **Browser ↔ Backend**: HTTPS REST JSON (`/api/v1/...`) + WSS WebSockets (`/ws/v1/stream`) for low-latency live telemetry and simulation updates, with automatic fallback to HTTP polling (`/api/v1/telemetry/latest`) if WebSockets are unavailable on the hosting proxy (`NFR-012`, `DEC-002`).
- **Local Agent ↔ Backend**: Outbound-only HTTPS POST (`/api/v1/agents/{agent_id}/telemetry`, `/api/v1/agents/{agent_id}/heartbeat`) with Bearer token authentication, gzip compression support, and idempotency keys for offline buffer flushes (`LM-008`, `LM-009`).

---

## 6. Core System Workflows

### 6.1 Real Local Monitoring Workflow
1. **Enrollment**: Authenticated user creates a device record in **Device Center** and receives a one-time agent enrollment token (`FR-011`, `SEC-002`).
2. **Local Configuration**: User configures the standalone Python agent locally via environment variables or local config file (`NETPHANTOM_SERVER_URL`, `NETPHANTOM_AGENT_TOKEN`, probe targets, `ENABLE_PACKET_INSPECTION=false`).
3. **Measurement Cycle**: Every probe interval (default: 5 seconds, configurable 2s–60s), the async agent executes isolated collectors:
   - Interface stats (`psutil`),
   - Default gateway ping/reachability,
   - Multi-target latency, jitter, and packet loss,
   - DNS resolution queries (`dnspython`) against system + reference resolvers,
   - External internet connectivity check,
   - Optional header-only flow summary (ONLY if explicitly opted in locally).
4. **Resilient Transmission**: Agent tags payload with `source_type="REAL_AGENT"`, UTC timestamp, host ID, and sequence UUID, then sends over HTTPS. If internet is down, records buffer in a bounded local queue and flush upon recovery (`LM-009`).
5. **Ingestion & Streaming**: Backend validates schema via Pydantic v2, persists to PostgreSQL, evaluates real-time anomaly detection (`PhantomDetect`), and broadcasts live updates to subscribed UI clients.

### 6.2 Virtual Network Simulation Workflow (`PhantomSim`)
1. **Topology Creation**: User loads a built-in benchmark preset or builds a custom topology in React Flow with virtual endpoints, routers, servers, DNS services, and links (`FR-013`, `SIM-002`, `SIM-003`).
2. **Validation & Initialization**: Backend validates graph constraints (node limits, valid parameter ranges) and initializes an isolated `SimulationRun` with a deterministic PRNG seed and `source_type="SIMULATED_ENGINE"`.
3. **Tick Execution**: On each simulation tick (default 1s), NetworkX computes active paths from clients to DNS and target servers; link utilization, queueing latency, jitter, packet loss, and DNS resolution outcomes are computed deterministically (`SIM-004`, `SIM-006`).
4. **Fault Injection**: User injects one or more faults (DNS failure, packet loss, added latency, congestion, or link/node failure) live or on schedule (`SIM-005`). Ground-truth fault metadata is stored separately for evaluation and UI scenario indicators, never leaked to the RCA engine as a cheat input (`SIM-008`).
5. **Observation & Diagnosis**: Simulated telemetry flows into the same anomaly detection and root cause pipeline (strictly tagged `SIMULATED_ENGINE`), updating topology link colors, live charts, and PhantomAI investigations in real time.

### 6.3 Hybrid AI Diagnostic Workflow (`PhantomAI`)

```mermaid
flowchart TD
    Telemetry["Validated Telemetry Window\n(Strictly Real OR Simulated — Never Mixed)"] --> Layer1
    Layer1["Layer 1: Anomaly Detection\nIsolation Forest + Rolling Baseline Z-Score\n(Scikit-learn, NumPy, Pandas)"]
    Layer1 -->|"Anomaly Score & Feature Deviations"| Layer2
    Layer2["Layer 2: Dependency Correlation\nBlast Radius & Shared Upstream Analysis\n(NetworkX)"]
    Layer2 -->|"Correlated Node/Link Graph"| Layer3
    Layer3["Layer 3: Deterministic Root Cause Engine\nEvidence Rules + Explainable Confidence Breakdown\n(Custom Python + Pydantic v2 DiagnosticBundle)"]
    Layer3 --> CheckGemini{"Gemini API\nAvailable & Configured?"}
    CheckGemini -->|"Yes"| Layer4["Layer 4: Google Gemini Narrative Layer\n(google-genai SDK, Strict Grounding Prompt)\nExplanation + Troubleshooting + Scoped Chat"]
    CheckGemini -->|"No / Timeout / Error"| Fallback["Deterministic Fallback Formatter\nStructured Cause Summary + Evidence Table +\nRule-Based Troubleshooting Checklist"]
    Layer4 --> PostVal["Pydantic Output Validation &\nProvenance Tag Attachment"]
    Fallback --> PostVal
    PostVal --> UI["PhantomAI UI & Diagnostic History"]
```

---

## 7. Functional Requirements Summary

The authoritative specification of all **73 functional requirements** resides in [03_FUNCTIONAL_REQUIREMENTS.md](file:///d:/NETPhantom/docs/03_FUNCTIONAL_REQUIREMENTS.md). Summary distribution:

| Category | ID Range | Count | Confirmed | Proposed | Core Scope |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Platform & 10 UI Modules** | `FR-001` – `FR-033` | 33 | 26 | 7 | Provenance isolation, 10 application modules, auth/demo mode, read-only safety |
| **Local Monitoring Agent** | `LM-001` – `LM-014` | 14 | 11 | 3 | Windows async probes, DNS/gateway/WAN checks, offline buffering, opt-in packet stats |
| **Virtual Simulation Engine** | `SIM-001` – `SIM-012` | 12 | 9 | 3 | Standalone engine, 4 node types, 5 fault modes, NetworkX propagation, presets |
| **PhantomAI & Diagnostics** | `AI-001` – `AI-014` | 14 | 12 | 2 | 4-layer pipeline, Isolation Forest, NetworkX RCA, confidence scoring, Gemini grounding & fallback |
| **Total** | | **73** | **58** | **15** | |

---

## 8. Non-Functional & Security Requirements Summary

The authoritative measurable targets for all **38 non-functional and security requirements** reside in [04_NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/NETPhantom/docs/04_NON_FUNCTIONAL_REQUIREMENTS.md).

| Domain | ID Range | Count | Key Measurable Commitments |
| :--- | :--- | :---: | :--- |
| **Performance** | `NFR-001` – `NFR-006` | 6 | LCP <= 2.5s desktop / 3.5s 4G; API p95 <= 250ms; RCA engine <= 1.5s; Agent <= 3% CPU & 120 MB RAM |
| **Scalability & Capacity** | `NFR-007` – `NFR-009` | 3 | Up to 50 nodes / 100 links per simulation at 1s tick (<= 150ms compute); configurable retention policies |
| **Reliability & Resilience** | `NFR-010` – `NFR-013` | 4 | 100% deterministic RCA uptime without Gemini; 50 MB / 24h agent offline buffer; WS → polling fallback |
| **Usability & Accessibility** | `NFR-014` – `NFR-017` | 4 | Mobile `360px`–Desktop `1920px+` zero overflow; WCAG 2.1 AA contrast; < 2s visual Real vs. Sim distinction |
| **Maintainability & Ops** | `NFR-018` – `NFR-024` | 7 | Modular monolith; OS-abstracted agent; >= 80% core engine test coverage; Docker Compose reproducibility |
| **Security & Privacy** | `SEC-001` – `SEC-014` | 14 | Zero hardcoded secrets; hashed scoped agent tokens; TLS; opt-in local packet capture; SSRF & prompt-injection defenses |

---

## 9. Data Collection, Isolation & Storage Requirements

1. **Strict Provenance Partitioning (`FR-001`)**:
   - Every telemetry table, anomaly record, incident record, and diagnostic report MUST include a non-null `source_type` enum (`REAL_AGENT` | `SIMULATED_ENGINE`) and corresponding foreign key (`agent_id` for real; `simulation_run_id` for simulated, enforced by database `CHECK` constraint so a row can never belong to both or neither).
2. **Baseline Isolation**:
   - Isolation Forest models and rolling statistical baselines for a real device MUST be fitted exclusively on that real device's historical `REAL_AGENT` metrics; simulated baselines are isolated per `simulation_run_id` / topology.
3. **PostgreSQL & TimescaleDB Evaluation (`ADR-004`)**:
   - Standard PostgreSQL 16+ with composite B-tree indexes `(source_type, entity_id, recorded_at DESC)` and optional native declarative range partitioning is the baseline design.
   - TimescaleDB is **not required in v1** because projected single-deployment ingestion volume (e.g., 1–20 agents at 5s intervals ≈ 17,280 to 345,600 rows/day) sits well within standard PostgreSQL capacity and avoids extension incompatibility on managed cloud / Embarko environments.
4. **Retention & Cleanup (`NFR-009`)**:
   - Automated scheduled pruning retains raw real telemetry for 7 days (configurable), simulated raw telemetry for 72 hours (while preserving scenario summaries and diagnostic incidents for 90 days).

---

## 10. API Integration Requirements

1. **Versioning & Contract**: All REST endpoints live under `/api/v1/` with auto-generated OpenAPI 3.1 schemas derived from Pydantic v2 models.
2. **Core API Domains** (detailed endpoint contracts designed in Phase 1):
   - `/api/v1/auth/*` — Operator authentication, session validation, demo-viewer token.
   - `/api/v1/agents/*` — Enrollment, token rotation/revocation, heartbeat, telemetry ingestion, allowlisted diagnostic command queue.
   - `/api/v1/telemetry/*` — Filtered time-series queries (mandatory `source_type` scope), interface stats, DNS diagnostics, path traces.
   - `/api/v1/simulations/*` — Topology CRUD, scenario presets, lifecycle control (`start`/`pause`/`stop`/`reset`), fault injection.
   - `/api/v1/anomalies/*` — Anomaly feed, feature attribution details, status transitions.
   - `/api/v1/diagnostics/*` — Trigger deterministic RCA, retrieve evidence bundles, invoke Gemini narrative/chat, export reports.
   - `/api/v1/analytics/*` — Segmented reliability KPIs, percentile latency distributions, incident trend aggregations.
   - `/ws/v1/stream` — Real-time subscription channel (with automatic client downgrade to polling per `NFR-012`).
3. **Google Gemini API Integration**:
   - Uses official `google-genai` Python SDK exclusively on the backend.
   - Model name configurable via environment variable (e.g., `GEMINI_MODEL`, defaulting to a fast cost-efficient Gemini Flash model — confirmed in `DEC-004`).
   - Structured JSON output validation via Pydantic v2 for report sections; streaming or bounded response for conversational Q&A.

---

## 11. Error Handling & Resilience Requirements

1. **Consistent Error Envelope (`NFR-013`)**: All API errors return `{ "error": { "code", "message", "details", "request_id", "timestamp" } }` using semantic HTTP status codes (`400`, `401`, `403`, `404`, `409`, `422`, `429`, `500`, `503`).
2. **Partial Probe Failures (`LM-014`)**: If one local probe fails (e.g., ICMP blocked by corporate firewall or `tshark` unavailable), other probes continue unaffected; UI renders an explicit badge ("ICMP Probe Unavailable — Using TCP Fallback") rather than zeros or stale numbers.
3. **Stale Agent Detection**: If an agent misses 3 consecutive heartbeats (default > 30s), status transitions to `DEGRADED` / `OFFLINE`, live gauges freeze with a clear "Last updated X ago — Agent Offline" banner, and no synthetic readings are interpolated.
4. **AI Service Failures (`AI-008`)**: Gemini timeouts, 429 rate limits, invalid API keys, or malformed responses trigger immediate transparent fallback with a non-intrusive status chip ("Deterministic Mode — AI Narrative Unavailable").

---

## 12. Accessibility, Responsive Design & Testing Requirements

### 12.1 Accessibility & Responsive Design
- Mobile-first breakpoints (`360px`, `640px`, `768px`, `1024px`, `1280px`, `1536px`) ensuring all 10 modules are genuinely usable on smartphones (including touch-friendly topology inspection and fault injection toggles on mobile).
- WCAG 2.1 AA contrast ratios, keyboard-accessible controls, semantic landmarks, screen-reader ARIA labels for live alerts, and `prefers-reduced-motion` support (`NFR-014`–`NFR-016`).

### 12.2 Testing Requirements

| Test Tier | Tooling | Mandatory Coverage / Scope |
| :--- | :--- | :--- |
| **Backend & Engine Unit Tests** | Pytest, `pytest-asyncio` | >= 80% coverage on `PhantomSim` and deterministic `PhantomAI` RCA engine; >= 70% on FastAPI services; deterministic fault-injection accuracy suite. |
| **Local Agent Tests** | Pytest + OS adapter mocks | Probe parsers, offline queue persistence, retry/idempotency, read-only enforcement, opt-in packet-capture gate. |
| **Frontend Unit & Component Tests** | Vitest + React Testing Library | Real vs. Simulated badge rendering, offline/empty states, fault-injection controls, chart data formatting, mobile layout components. |
| **End-to-End Integration Tests** | Playwright | Critical journeys: Preset simulation → fault injection → anomaly detection → deterministic & AI diagnosis → report export; Mobile `390x844` viewport layout checks. |
| **Security & Static Analysis** | `ruff`, `mypy`, `tsc`, `pip-audit`, `npm audit` | Zero high/critical unresolved vulnerabilities; CI gate via GitHub Actions. |

---

## 13. Acceptance Criteria Overview

Project-level release acceptance requires passing all measurable criteria in [07_ACCEPTANCE_CRITERIA.md](file:///d:/NETPhantom/docs/07_ACCEPTANCE_CRITERIA.md), including:
- 100% pass rate on `P0` functional requirements (`FR`, `LM`, `SIM`, `AI`).
- Verified zero-fabrication audit of Local Agent telemetry.
- Verified >= 85% root cause identification accuracy across the 5 benchmark PhantomSim fault scenarios.
- Verified end-to-end deterministic operation with `GEMINI_API_KEY` intentionally unset.
- Verified security checklist (secret scan, auth tests, packet-capture opt-in gate, zero host mutation).
- Verified responsive mobile rendering and working Embarko deployment/demo walkthrough.

---

## 14. Key Assumptions & Open Decisions Cross-Reference

Full tracking tables are maintained in [09_RISKS_AND_ASSUMPTIONS.md](file:///d:/NETPhantom/docs/09_RISKS_AND_ASSUMPTIONS.md):
- **Critical Open Decision (`DEC-001` / `DEC-002`)**: Embarko hosting platform constraints (reported single-process 256 MB RAM ceiling, lack of native managed PostgreSQL, and reported WebSocket proxy limitations) must be verified directly against Embarko's official deployment workflow before finalizing Phase 1 hosting topology.
- **Open Decision (`DEC-003`)**: Authentication & Judge Demo Experience (proposed: operator login for real agent registration/settings + instant read-only/sandboxed Demo Mode for PhantomSim so judges can test immediately).
- **Open Decision (`DEC-004`)**: Default Gemini model selection and rate-limit budget for live demos.
- **Open Decision (`DEC-005`)**: Whether optional packet inspection (`Scapy`/`tshark`) is deferred to Phase 4B/P2 stretch or required in MVP Core.
