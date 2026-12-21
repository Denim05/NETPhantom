# NetPhantom — Architectural & Technology Decisions (ADRs)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-10` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Status** | Approved Phase 0 Baseline (Updated `2026-12-21`) |
| **Date** | `2026-12-21` |

---

## Governance Rule

All technologies documented below strictly adhere to the **Approved Technology Baseline** defined in the Project Charter. **No technology has been substituted.** Where deployment constraints (such as Embarko runtime limits) create architectural trade-offs, they are documented transparently as open verification points requiring stakeholder approval before any deviation.

---

## ADR-001 — Modular Monolith Backend + Separate Local Agent + Decoupled Simulation Package

- **Status**: `Accepted (Confirmed Baseline)`
- **Context**: NetPhantom must ingest live local device telemetry, run stateful virtual network simulations, execute ML/graph root cause analysis, serve a responsive React SPA, and remain clean, maintainable, and deployable by a student engineering team without DevOps bloat.
- **Decision**: Adopt a **3-Unit Clean Architecture**:
  1. **Backend Modular Monolith (FastAPI)**: Single deployable Python service organized into strict internal domain packages (`api`, `core`, `ingestion`, `simulation`, `ai_engine`, `models`, `reports`) communicating via typed Python interfaces and Pydantic v2 DTOs—no message brokers or microservices.
  2. **Standalone Local Monitoring Agent (`agent/`)**: Independently executed Python 3.12+ process running on the user's Windows device, communicating strictly outbound over HTTPS (`LM-008`).
  3. **Independently Testable Simulation & AI Core**: `simulation` and `ai_engine` modules maintain zero imports from FastAPI/HTTP layers (`NFR-018`) so they can be instantiated, benchmarked, and unit-tested standalone via Pytest.
- **Consequences**: Fast iteration, simple Docker Compose development, clear ownership boundaries, zero distributed-systems failure modes, and effortless future extraction if scaling ever warrants it.

---

## ADR-002 — Frontend Stack: React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, Zustand, TanStack Query, React Flow, Recharts, Lucide React

- **Status**: `Accepted (Confirmed Baseline)`
- **Context**: NetPhantom demands a distinctive, dark-first cybersecurity SaaS aesthetic, live-updating telemetry charts, an interactive network topology graph editor, and smooth responsive mobile performance.
- **Decision**:
  - **React 19 + TypeScript + Vite**: Strict type safety aligned with backend OpenAPI schemas and rapid production bundling with route-level code splitting (`NFR-001`).
  - **Tailwind CSS 4 + shadcn/ui + Lucide React**: Full control over custom dark midnight navy/obsidian tokens, electric blue/violet accents, accessible Radix primitives, and crisp iconography without rigid third-party theme lock-in.
  - **TanStack Query (Server State) + Zustand (Client/UI State)**: Clean separation between cached API telemetry/incidents (with built-in polling fallback support) and transient UI state (environment filter, active topology editor selection, live stream buffer).
  - **React Flow**: Purpose-built interactive node/edge canvas for **PhantomSim** and **PhantomAI** blast-radius subgraphs, supporting custom dark-mode node cards and touch pan/zoom.
  - **Recharts**: Declarative React charting for latency percentiles, jitter, packet loss, and throughput time-series.
- **Consequences**: Heavy visualization libraries (`React Flow`, `Recharts`) MUST be lazy-loaded per route in Phase 3/5/7 to meet initial bundle target (`NFR-001 <= 350 KB gzipped`).

---

## ADR-003 — Backend Stack: Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic

- **Status**: `Accepted (Confirmed Baseline)`
- **Context**: The backend shares Python's native AI/ML (`scikit-learn`, `networkx`, `numpy`, `pandas`, `google-genai`) and networking ecosystems while needing high-throughput async I/O, strict validation, and maintainable relational schema evolution.
- **Decision**: Standardize on **Python 3.12+**, **FastAPI** (native async HTTP + WebSockets + OpenAPI 3.1), **Pydantic v2** (fast Rust-backed strict validation for telemetry ingestion, diagnostic evidence bundles, and Gemini output verification), **SQLAlchemy 2** (typed async ORM + parameterized queries preventing SQL injection), and **Alembic** (versioned migrations).
- **Consequences**: Single language across backend, simulation engine, ML pipeline, and local monitoring agent—maximizing code reuse (e.g., shared Pydantic telemetry schemas) and engineering velocity.

---

## ADR-004 — Database: PostgreSQL 16+ (TimescaleDB Evaluation)

- **Status**: `Accepted (Confirmed Baseline — TimescaleDB Deferred)`
- **Context**: NetPhantom stores relational entities (users, agents, tokens, topologies, incidents, diagnostic reports, audit logs) alongside time-series telemetry from real local agents and active simulations. The brief explicitly instructs: *"Consider TimescaleDB only if justified by metric storage requirements."*
- **Evaluation**:
  - Projected ingestion rate for v1: 1–20 local agents at 5-second cadence = `0.2–4 writes/sec` (`17K–345K rows/day`), plus bounded simulation runs (`<= 50 nodes × 1 tick/sec`, auto-paused after 15m idle, retained 72h).
  - Total active telemetry rows under default retention (`NFR-009`) stay well under **5 million rows**—easily handled by standard PostgreSQL 16+ with composite B-tree indexes `(source_type, entity_id, recorded_at DESC)` and `BRIN` indexes on timestamps.
  - Managed cloud free-tier PostgreSQL providers and lightweight Docker setups universally support standard PostgreSQL, whereas **TimescaleDB** requires custom C extensions that restrict hosting compatibility and add operational complexity.
- **Decision**: Use **standard PostgreSQL 16+** with strict `CHECK` constraints separating `REAL_AGENT` vs. `SIMULATED_ENGINE` foreign keys, optimized composite indexes, and scheduled retention pruning (`NFR-009`). Re-evaluate TimescaleDB only if sustained production load exceeds `1,000+ writes/sec` or `> 50M` active rows.
- **Open Verification**: Verify PostgreSQL hosting path for Embarko deployment (`DEC-001` — external managed PostgreSQL via `DATABASE_URL` vs. Embarko-native storage; zero silent substitution to SQLite).

---

## ADR-005 — Four-Layer Hybrid AI/ML Architecture (`PhantomAI` & `PhantomDetect`)

- **Status**: `Accepted (Confirmed Baseline)`
- **Context**: Pure LLM-based network diagnosis suffers from hallucinations, opaque confidence numbers, API fragility, and inability to compute multivariate baseline statistics reliably. Conversely, pure threshold rules fail to correlate subtle anomalies or explain diagnoses clearly to users.
- **Decision**: Enforce a strict **4-Layer Pipeline** (`AI-001`–`AI-008`):
  1. **Anomaly Detection**: `scikit-learn` (`IsolationForest`) + `NumPy`/`Pandas` rolling z-score/IQR statistics (with cold-start guardrails when `< 20` samples).
  2. **Graph Correlation**: `NetworkX` path/ancestor/cut-vertex traversal identifying shared upstream infrastructure faults and downstream blast radius.
  3. **Deterministic Root Cause Engine**: Custom Python evidence evaluation computing primary/secondary hypotheses, exact cited metrics, and a mathematically transparent confidence breakdown (`0.00–1.00`), strictly validated via **Pydantic v2**.
  4. **Generative Explanation Layer**: `google-genai` Python SDK calling **Google Gemini API** strictly downstream of Layer 3, consuming ONLY the validated JSON `DiagnosticEvidenceBundle`. Gemini explains findings, answers scoped follow-up questions, and drafts human-readable checklists—never inventing telemetry.
- **Consequences**: 100% deterministic reliability when Gemini is offline (`NFR-010`), auditability of every confidence score, and verifiable >= 85% accuracy on blind simulation tests.

---

## ADR-006 — Local Monitoring Agent: Windows-First Async Architecture with OS Adapter & Privacy-First Packet Gate

- **Status**: `Accepted (Confirmed Baseline)`
- **Context**: Authentic device diagnostics require running directly on the user's host OS without requiring admin rights for basic metrics, without opening inbound ports, and without violating user privacy.
- **Decision**:
  - Build a standalone Python 3.12+ `asyncio` agent targeting **Windows 10/11** first, isolating OS-specific probes behind a `PlatformNetworkAdapter` ABC (`NFR-019`) to support future Linux/macOS adapters cleanly.
  - Core P0 probes use `psutil` (interface stats), `dnspython` (DNS resolver diagnostics), Windows default gateway discovery, and safe unprivileged ICMP/TCP RTT probes (`LM-002`–`LM-007`, `LM-014`).
  - Telemetry transmission is **outbound-only HTTPS** with scoped hashed Bearer tokens and a bounded local SQLite/JSONL offline ring buffer (`LM-008`, `LM-009`).
  - `Scapy` and `tshark` packet inspection (`LM-010`) is strictly **opt-in locally (`ENABLE_PACKET_INSPECTION=false` default)**, non-triggerable from the web UI, header-metadata-only, and scheduled as P2 stretch (`DEC-005`).
- **Consequences**: Works out-of-the-box for standard Windows users with zero firewall holes, survives real internet outages without losing evidence, and upholds strict privacy and read-only safety (`SEC-004`, `SEC-005`).

---

## ADR-007 — Real-Time Transport: WebSockets Primary with Automatic HTTP Polling Fallback

- **Status**: `Accepted (Approved 2026-12-21 — DEC-002)`
- **Context**: The approved stack mandates FastAPI WebSockets for real-time telemetry and simulation updates. However, external research indicates Embarko's hosting proxy may restrict persistent WebSocket connections (`RSK-002`).
- **Decision**: Implement full **FastAPI WebSockets (`/ws/v1/stream`)** as the primary real-time transport, and wrap frontend live subscriptions in a resilient transport adapter (backed by TanStack Query) that automatically downgrades to **HTTP short-polling** (`2s–3s` interval) if WebSocket upgrade fails twice (`NFR-012`).
- **Consequences**: 100% adherence to the approved WebSocket stack in local/Docker/standard deployments AND guaranteed uninterrupted real-time UX on Embarko or restrictive corporate/campus proxies.

---

## ADR-008 — Testing & Quality Automation Stack

- **Status**: `Accepted (Confirmed Baseline)`
- **Context**: A multi-layer networking + ML + interactive canvas platform requires automated regression prevention across Python engines, React components, and mobile/desktop user journeys.
- **Decision**: Standardize on **Pytest** (+ `pytest-asyncio`, `pytest-cov`) for backend, agent, simulation, and RCA accuracy harness; **Vitest + React Testing Library** for frontend component and state tests; **Playwright** (+ `axe-core`) for desktop/mobile E2E journeys and accessibility checks; all automated in **GitHub Actions** alongside `ruff`, `mypy`, `tsc`, `pip-audit`, `npm audit`, and secret scanning.
- **Consequences**: High confidence at every phase gate with measurable quality criteria (`NFR-020`).

---

## ADR-009 — Data Provenance Isolation via Schema-Level Enforcement

- **Status**: `Accepted (Confirmed Baseline)`
- **Context**: Mixing real and simulated network telemetry is an absolute anti-pattern (`FR-001`, Engineering Rule 8).
- **Decision**: Enforce provenance at **four independent layers**:
  1. **Database**: Non-null `source_type` enum (`REAL_AGENT` | `SIMULATED_ENGINE`) + SQL `CHECK` constraint ensuring `REAL_AGENT` rows reference `agent_id` (and `simulation_run_id IS NULL`) while `SIMULATED_ENGINE` rows reference `simulation_run_id` (and `agent_id IS NULL`).
  2. **API**: Explicit `source_type` parameter/field in every telemetry, anomaly, incident, and analytics contract.
  3. **ML/AI**: Entity baseline cache keys prefixed with `source_type`; Gemini system prompts explicitly announce whether findings come from a real host or virtual simulation.
  4. **UI**: Distinct visual badges, color tokens, and environment headers (`NFR-017`).
- **Consequences**: Makes accidental cross-contamination structurally impossible.

---

## ADR-010 — Deployment & Embarko Verification Strategy

- **Status**: `Approved with Verification Required (DEC-001 — Verified in Phase 1 docs/architecture/11_DEPLOYMENT_ARCHITECTURE.md)`
- **Context**: NetPhantom uses Docker + Docker Compose for reproducible local/portable infrastructure AND must deploy live using the official **Embarko Student Challenge** workflow without inventing unverified capabilities.
- **Decision**:
  1. Maintain **Docker + Docker Compose** (`Dockerfile`s for backend/frontend + `docker-compose.yml` with PostgreSQL) as the canonical reproducible engineering runtime (`NFR-022`).
  2. At the start of **Phase 1**, explicitly verify Embarko's live quickstart/deployment specifications (memory limit, Python package ceiling, static+API process model, environment variable injection, external PostgreSQL connectivity, WebSocket status).
  3. Record the verified Embarko deployment blueprint in Phase 1 architecture docs before writing deployment scripts in Phase 9—never claiming unsupported platform features.
- **Consequences**: Eliminates last-minute Phase 9 deployment surprises while keeping architecture honest and cleanly portable.
