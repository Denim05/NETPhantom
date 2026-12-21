# NetPhantom — Project Charter

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-01` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Status** | Draft — Pending Stakeholder Approval |
| **Date** | `2026-12-21` |
| **Product Name** | **NetPhantom** |
| **Tagline** | *See What Your Network Hides.* |
| **Category** | AI-Powered Network Monitoring, Diagnostics & Root Cause Analysis Platform |
| **Target Event** | Embarko Student Challenge |

---

## 1. Executive Summary

**NetPhantom** is a production-minded, AI-assisted network monitoring, simulation, and root cause analysis platform designed to transform raw network telemetry into evidence-backed diagnostic explanations. Unlike traditional monitoring tools that surface isolated metrics or noisy threshold alerts without explaining *why* a failure occurred, NetPhantom combines:

1. **Real Local Device Monitoring**: An independently running, lightweight Python agent that collects authentic OS-level interface statistics, latency, jitter, packet loss, DNS resolution diagnostics, gateway checks, and internet connectivity telemetry—never inventing or faking real measurements.
2. **Virtual Network Simulation (`PhantomSim`)**: A decoupled, reproducible simulation engine enabling interactive topology design, controlled fault injection (DNS outage, packet loss, latency, congestion, link/node failures), and live cascading impact observation.
3. **Hybrid Intelligent Diagnostics (`PhantomAI` & `PhantomDetect`)**: A four-layer diagnostic pipeline pairing Scikit-learn Isolation Forest anomaly detection, NetworkX topology correlation, a deterministic custom Python root cause engine with Pydantic v2 schema validation, and the Google Gemini API for grounded explanations and troubleshooting guidance—with full operational continuity if Gemini is unavailable.

---

## 2. Problem Statement

Users—ranging from students and developers debugging home or campus connectivity to junior IT engineers investigating service degradations—frequently encounter disruptive network symptoms:

- Unexpected latency spikes and erratic jitter.
- Intermittent or sustained packet loss.
- DNS resolution delays and failures (`NXDOMAIN`, `SERVFAIL`, timeouts).
- Link congestion and bandwidth saturation.
- Unstable connections and silent upstream gateway/ISP outages.
- Unusual traffic patterns and host connectivity drops.

Existing tools suffer from two major gaps:

1. **Telemetry Without Explanation**: Low-level utilities (`ping`, `nslookup`, `tracert`, Wireshark) and basic dashboards show *what* metrics changed, but leave users to manually correlate gateway health, DNS behavior, upstream dependencies, and historical baselines to determine *why*.
2. **Fragile Demo/Learning Environments**: Testing root cause analysis safely against live failures is difficult without breaking real production networks. Conversely, purely simulated toys fail to diagnose real local connectivity issues.

**NetPhantom solves both** by strictly separating—yet analyzing with one unified diagnostic engine—real local device telemetry and reproducible virtual network simulations.

---

## 3. Project Purpose & Vision

### 3.1 Product Vision
Deliver a visually distinctive, dark-first cybersecurity and network intelligence web platform paired with a safe, read-only local agent that lets anyone inspect live network health, reproduce complex failures in a virtual topology, and receive transparent, evidence-grounded root cause diagnoses on desktop or mobile.

### 3.2 Primary Objectives

| Objective ID | Objective | Origin | Success Measure |
| :--- | :--- | :--- | :--- |
| **OBJ-01** | Deliver authentic, real-time local device network diagnostics on Windows via an independent Python agent. | Confirmed | Real measurements collected and transmitted securely with zero fabricated live metrics (`FR-002`, `LM-001`–`LM-008`). |
| **OBJ-02** | Deliver a standalone, deterministic virtual network simulation engine with interactive topology editing and fault injection. | Confirmed | Reproducible simulation of all 5 required fault modes with observable multi-hop impact (`SIM-001`–`SIM-008`). |
| **OBJ-03** | Build an explainable hybrid AI/ML root cause engine grounded in deterministic evidence and graph correlation. | Confirmed | Deterministic RCA + Isolation Forest + NetworkX achieves >= 85% accuracy across benchmark simulation scenarios, with 100% continuity when Gemini is offline (`AI-001`–`AI-008`). |
| **OBJ-04** | Enforce strict separation between real and simulated telemetry across storage, APIs, AI context, and UI. | Confirmed | Zero cross-contamination; explicit provenance badges visible on every screen (`FR-001`, `NFR-017`). |
| **OBJ-05** | Achieve premium SaaS visual polish and full responsive mobile usability for the Embarko Student Challenge. | Confirmed | WCAG 2.1 AA dark-first UI with zero horizontal overflow at 360px mobile viewport and working live deployment (`NFR-014`, `NFR-015`). |
| **OBJ-06** | Maintain rigorous security, privacy, and read-only host safety posture. | Confirmed | Zero hardcoded secrets, zero automated network configuration changes, explicit local opt-in required for optional packet inspection (`SEC-001`–`SEC-005`). |

---

## 4. Project Scope Summary

### 4.1 In-Scope Core Deliverables (Confirmed Baseline)
1. **Responsive Web Application** implementing 10 clearly scoped modules:
   - Overview Dashboard, Local Monitor, Device Center, PhantomSim, PhantomTrace, PhantomDetect, PhantomAI, Diagnostic History, Analytics and Reports, Settings.
2. **Modular Monolith Backend API** (FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, PostgreSQL, WebSockets + resilient fallback).
3. **Standalone Local Monitoring Agent** (Python 3.12+, Windows primary with Linux/macOS abstraction layer; `psutil`, `dnspython`, `asyncio`, optional permission-gated `Scapy`/`tshark`).
4. **Decoupled Virtual Network Simulation Engine** (Python + NetworkX, independently testable without UI/web server).
5. **Hybrid AI/ML Diagnostic Pipeline** (Scikit-learn Isolation Forest, NumPy/Pandas, NetworkX, custom deterministic Python RCA engine, Google GenAI SDK / Gemini API).
6. **Automated Test Suite, Documentation & Embarko Deployment Package**.

### 4.2 Explicitly Out-of-Scope (v1)
- Automated remediation or OS network/firewall/DNS/router configuration changes (strictly prohibited by Engineering Rule 7).
- Unconsented or background deep packet payload capture / DPI / TLS decryption.
- Enterprise SNMP/NetFlow/sFlow/BGP switch management or multi-region Kubernetes microservice clusters.
- Native iOS/Android mobile monitoring agents (mobile experience is delivered via responsive web application).
- Intrusion Prevention System (IPS) blocking or offensive network scanning/exploitation tools.

*(Detailed MVP vs. Stretch vs. Out-of-Scope breakdowns are documented in [06_MVP_SCOPE_AND_PRIORITIES.md](file:///d:/NETPhantom/docs/06_MVP_SCOPE_AND_PRIORITIES.md).)*

---

## 5. Approved Technology Baseline

Changes to this baseline require a documented Architectural Decision Record (ADR) and explicit stakeholder approval.

| Layer | Approved Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, Zustand, TanStack Query, React Flow, Recharts, Lucide React |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, WebSockets |
| **Local Agent** | Python 3.12+, `psutil`, `Scapy` (optional), `dnspython`, `tshark` (optional), `asyncio` |
| **AI / ML** | Google GenAI Python SDK (`google-genai`), Gemini API, Scikit-learn (Isolation Forest), NetworkX, NumPy, Pandas |
| **Database** | PostgreSQL (TimescaleDB evaluated in `ADR-004` — deferred unless justified) |
| **Testing** | Pytest, Vitest, React Testing Library, Playwright |
| **Infrastructure** | Git, GitHub, Docker, Docker Compose, GitHub Actions, Embarko deployment workflow (capabilities to be verified prior to Phase 1 lock-in) |

---

## 6. Stakeholders & Governance

| Role | Responsibility |
| :--- | :--- |
| **Project Owner / Human Reviewer** | Final authority on phase gates, scope approvals, open decisions, API credentials, and Embarko challenge submission. |
| **Principal Software Architect** | System architecture, modularity boundaries, ADRs, security posture, and cross-document consistency. |
| **Full-Stack & Network Engineering Team** | Backend API, PostgreSQL schema, React 19 frontend, local Windows monitoring agent, and simulation engine implementation. |
| **AI/ML Engineering Lead** | Isolation Forest modeling, NetworkX correlation, deterministic RCA engine, Pydantic validation, and Gemini grounding guardrails. |
| **QA & Release Lead** | Automated test suites, security auditing, performance verification, and demonstration readiness. |

### SDLC Phase-Gate Governance Rule (Confirmed)
Development strictly follows **10 sequential phases (Phase 0 through Phase 9)**:
- No phase may begin until the prior phase's deliverables and acceptance checklist are reviewed and explicitly approved by the human reviewer.
- No premature coding, dependency installation, or placeholder UI generation is permitted during Phase 0.

---

## 7. Non-Negotiable Engineering Rules

1. **No unnecessary features** — maintain strict MVP discipline.
2. **No premature coding** — architecture and UX precede implementation.
3. **No fake live metrics** — never display synthetic values as real measurements.
4. **No hardcoded API keys** and **no exposed credentials**.
5. **No unauthorized packet capture** — disabled by default; requires explicit local opt-in and OS consent.
6. **No automatic network configuration changes** — strictly read-only host monitoring and advisory diagnostics.
7. **Strict real vs. simulated data separation** across database, APIs, ML training baselines, AI prompts, and UI.
8. **Modular monolith architecture** with separately running local agent and independently testable simulation engine.
9. **Verify before claiming** — never invent Embarko integrations or unverified deployment capabilities.

---

## 8. Charter References

- Master SRS: [02_SOFTWARE_REQUIREMENTS_SPECIFICATION.md](file:///d:/NETPhantom/docs/02_SOFTWARE_REQUIREMENTS_SPECIFICATION.md)
- Detailed Functional Requirements: [03_FUNCTIONAL_REQUIREMENTS.md](file:///d:/NETPhantom/docs/03_FUNCTIONAL_REQUIREMENTS.md)
- Detailed Non-Functional & Security Requirements: [04_NON_FUNCTIONAL_REQUIREMENTS.md](file:///d:/NETPhantom/docs/04_NON_FUNCTIONAL_REQUIREMENTS.md)
- SDLC Roadmap: [08_PROJECT_ROADMAP.md](file:///d:/NETPhantom/docs/08_PROJECT_ROADMAP.md)
- Risks, Assumptions & Open Decisions: [09_RISKS_AND_ASSUMPTIONS.md](file:///d:/NETPhantom/docs/09_RISKS_AND_ASSUMPTIONS.md)
- Architectural Decision Records: [10_TECHNOLOGY_DECISIONS.md](file:///d:/NETPhantom/docs/10_TECHNOLOGY_DECISIONS.md)
