# NetPhantom — Acceptance Criteria & Traceability Matrix

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-07` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Status** | Draft — Pending Stakeholder Approval |
| **Date** | `2026-12-21` |

---

## 1. Purpose

This document defines objective, verifiable **Acceptance Criteria (`AC-###`)** in Given/When/Then format for Phase 0 sign-off and overall v1.0 release verification, followed by a **Requirement Traceability Matrix (RTM)** linking requirements to phases and verification methods.

---

## 2. Phase 0 Gate Acceptance Criteria

| ID | Criterion | Verification |
| :--- | :--- | :--- |
| **AC-000A** | **Given** Phase 0 execution is complete, **When** inspecting `d:\NETPhantom\docs\`, **Then** all 12 required markdown documents (`01_PROJECT_CHARTER.md` through `12_GLOSSARY.md`) exist, contain zero placeholder TODO sections, and use consistent Requirement IDs (`FR`, `LM`, `SIM`, `AI`, `NFR`, `SEC`, `RSK`, `ASM`, `DEC`, `ADR`). | File & cross-reference audit |
| **AC-000B** | **Given** Phase 0 strict SDLC governance rules, **When** inspecting the workspace root, **Then** zero frontend code, backend services, dependency installations (`node_modules`, `venv`), or placeholder UI pages have been generated. | Workspace directory check |
| **AC-000C** | **Given** all requirements in `02`–`04` and `09`, **When** reviewed by the stakeholder, **Then** Confirmed requirements, Proposed requirements, Technical Assumptions, and Open Decisions are explicitly separated and no unverified Embarko deployment capability is claimed as fact. | Human stakeholder review |

---

## 3. Core Product Acceptance Criteria (`AC-001` – `AC-024`)

### 3.1 Data Provenance & Integrity

| ID | Linked Reqs | Given / When / Then |
| :--- | :--- | :--- |
| **AC-001** | `FR-001`, `NFR-017` | **Given** both a Real Local Agent and a PhantomSim run are active simultaneously, **When** viewing Overview Dashboard, PhantomDetect, PhantomAI, Diagnostic History, or Analytics, **Then** every chart, record, and badge unmistakably identifies `REAL AGENT` vs. `SIMULATED`, and database queries verify zero rows mix `agent_id` and `simulation_run_id`. |
| **AC-002** | `FR-002`, `LM-014` | **Given** a registered local agent is stopped for > 30 seconds, **When** an operator views Local Monitor, **Then** status transitions to `OFFLINE` with exact last-seen timestamp, live charts stop appending synthetic values, and zero invented metrics are returned by `/api/v1/telemetry/*`. |

### 3.2 Real Local Device Monitoring (Windows Agent)

| ID | Linked Reqs | Given / When / Then |
| :--- | :--- | :--- |
| **AC-003** | `LM-001`–`LM-007`, `FR-007` | **Given** the Python local agent runs on Windows 10/11 with a valid scoped token, **When** 5 probe cycles execute, **Then** Local Monitor displays authentic `psutil` interface counters, measured latency/jitter/packet loss, real `dnspython` query latencies & RCODEs, detected default gateway reachability, and external WAN reachability matching independent OS command checks within normal measurement variance. |
| **AC-004** | `LM-008`, `SEC-002`, `SEC-003` | **Given** an enrolled local agent, **When** inspecting active listening sockets on the Windows host (`netstat -ano`), **Then** the agent opens 0 inbound listening ports, communicates strictly outbound with Bearer auth, and an immediate revocation of its token in Device Center causes subsequent pushes to receive HTTP `401 Unauthorized`. |
| **AC-005** | `LM-009`, `NFR-011` | **Given** the local agent is running and internet connectivity is temporarily disabled for 60 seconds and then restored, **When** connectivity returns, **Then** the agent uploads buffered outage telemetry batches cleanly with zero duplicate database rows and preserves the real outage window in Local Monitor. |
| **AC-006** | `LM-014` | **Given** the agent runs under a standard non-administrator Windows user account without Npcap installed, **When** started with default flags, **Then** it operates stably without crashing, falls back cleanly to unprivileged measurements, and reports explicit capability flags. |
| **AC-007** | `LM-010`, `LM-011`, `SEC-004`, `SEC-005` | **Given** default configuration, **When** inspecting agent runtime and web Settings, **Then** packet inspection is `DISABLED`, cannot be toggled on from the web UI, and static code review confirms zero OS network mutation commands exist in the codebase. |

### 3.3 Virtual Network Simulation (`PhantomSim`)

| ID | Linked Reqs | Given / When / Then |
| :--- | :--- | :--- |
| **AC-008** | `SIM-001`, `SIM-004` | **Given** the standalone `simulation` Python package is invoked twice via Pytest with identical topology, fault schedule, and PRNG seed `42`, **When** comparing output series over 60 ticks, **Then** both runs produce 100% identical metric outputs without starting FastAPI or React. |
| **AC-009** | `FR-013`, `FR-014`, `SIM-002`, `SIM-003`, `SIM-007` | **Given** a user opens PhantomSim, **When** loading any of the 5 curated presets or creating a custom topology with `endpoint`, `router`, `server`, and `dns_service` nodes, **Then** the topology validates, persists, and renders interactively in React Flow. |
| **AC-010** | `FR-015`, `FR-016`, `SIM-005`, `SIM-006` | **Given** a running multi-hop simulation, **When** injecting each of the 5 required faults (DNS failure, packet loss, latency spike, congestion, connection failure) one by one, **Then** degraded links and affected downstream nodes update visually in real time and emit expected degraded telemetry tagged `SIMULATED_ENGINE`. |

### 3.4 Anomaly Detection & Hybrid Root Cause Analysis (`PhantomDetect` & `PhantomAI`)

| ID | Linked Reqs | Given / When / Then |
| :--- | :--- | :--- |
| **AC-011** | `AI-001`, `AI-002`, `FR-020`, `FR-021` | **Given** a 20+ tick healthy baseline followed by an injected packet loss or latency anomaly, **When** Isolation Forest + rolling baseline scoring runs, **Then** an anomaly is created in PhantomDetect within 2 cycles displaying the anomaly score, observed value vs. baseline range, and contributing features. |
| **AC-012** | `AI-003`, `AI-004`, `SIM-008`, `SIM-011` | **Given** the automated evaluation harness runs all 5 benchmark fault scenarios (with ground-truth fault logs strictly hidden from the RCA engine), **When** deterministic RCA + NetworkX correlation evaluates each scenario, **Then** primary root cause classification accuracy is **>= 85%** and blast-radius affected nodes match the graph topology. |
| **AC-013** | `AI-005`, `AI-006`, `FR-023` | **Given** any generated root cause diagnosis, **When** inspecting the API JSON and PhantomAI UI, **Then** the payload passes Pydantic v2 strict validation, includes a deterministic `0.00–1.00` confidence score with itemized sub-factors, and cites exact recorded metric values and timestamps. |
| **AC-014** | `AI-007`, `AI-010`, `SEC-009` | **Given** Gemini API is configured and a user asks PhantomAI Chat a question referencing an active incident (including an adversarial prompt attempting to fabricate a metric), **When** Gemini responds, **Then** the response stays grounded strictly in the provided `DiagnosticEvidenceBundle`, refuses to invent uncollected metrics, and includes safe read-only troubleshooting advice. |
| **AC-015** | `AI-008`, `FR-025`, `NFR-010` | **Given** `GEMINI_API_KEY` is intentionally unset or Gemini returns HTTP 503/timeout, **When** triggering a root cause investigation and report export, **Then** PhantomAI completes in `<= 1.5s`, displays `Deterministic Mode`, and delivers the complete root cause, confidence breakdown, blast-radius graph, evidence table, and rule-based troubleshooting checklist with zero HTTP 500 errors. |

### 3.5 Path Diagnostics, History, Analytics & Reporting

| ID | Linked Reqs | Given / When / Then |
| :--- | :--- | :--- |
| **AC-016** | `FR-017`, `FR-018` | **Given** active telemetry from a real agent or simulation, **When** opening PhantomTrace, **Then** hop-by-hop latency/loss and DNS resolver diagnostics (query domain, RCODE, RTT, fallback comparison) render accurately. |
| **AC-017** | `FR-026`, `FR-027` | **Given** >= 2 historical incidents exist, **When** filtering Diagnostic History by `source_type` and root cause and selecting two incidents to compare, **Then** matching records return accurately and side-by-side timeline/metric comparison renders cleanly. |
| **AC-018** | `FR-028`, `FR-029`, `AI-012` | **Given** stored telemetry and a diagnosed incident, **When** viewing Analytics and exporting a report, **Then** segmented p50/p95/p99 trend charts render accurately and downloaded `.md` and `.json` diagnostic reports pass schema checks with full evidence citations. |

### 3.6 Security, Performance, UI/UX & Challenge Readiness

| ID | Linked Reqs | Given / When / Then |
| :--- | :--- | :--- |
| **AC-019** | `SEC-001`, `SEC-006`–`SEC-014` | **Given** the CI security pipeline runs before release, **Then** secret scanning detects 0 exposed keys, `pip-audit`/`npm audit` show 0 unmitigated critical/high flaws, RBAC tests confirm demo viewers cannot register/revoke real agents, and probe target injection tests pass 100%. |
| **AC-020** | `NFR-001`–`NFR-006` | **Given** benchmark suites execute against the built production app, **Then** API p95 `<= 250ms`, deterministic RCA `<= 1.5s`, Lighthouse LCP `<= 2.5s` desktop / `<= 3.5s` 4G, and Windows local agent soak test stays `<= 3%` avg CPU and `<= 120 MB` RSS. |
| **AC-021** | `NFR-012` | **Given** WebSocket upgrade requests are blocked by a reverse proxy or hosting runtime, **When** loading the web app, **Then** the UI automatically downgrades to HTTP polling within 5 seconds and continues updating live telemetry and simulations cleanly. |
| **AC-022** | `NFR-014`, `NFR-015`, `NFR-016` | **Given** Playwright renders all 10 routes at `360x800` (mobile), `768x1024` (tablet), and `1440x900` (desktop), **Then** `document.documentElement.scrollWidth <= window.innerWidth` on every route, `axe-core` reports 0 WCAG 2.1 AA contrast/critical violations, and primary mobile workflows remain touch-usable. |
| **AC-023** | `NFR-020` | **Given** GitHub Actions CI runs on the release commit, **Then** Pytest (`>= 80%` coverage on `simulation` & `ai_engine`, `>= 70%` backend), Vitest, and Playwright E2E suites all pass green. |
| **AC-024** | Challenge Req 1–6 | **Given** the final Phase 9 deployment, **Then** the live web application is accessible via its verified Embarko deployment URL, Demo Sandbox Mode works immediately for judges, and the real Windows agent demonstration is verified end-to-end with authentic metrics. |

---

## 4. Requirement Traceability Matrix (RTM)

| Requirement Group | Requirement IDs | Target Implementation Phase | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **Provenance & Core Shell** | `FR-001`–`FR-006`, `FR-030`–`FR-033` | Phase 2 (Design) → Phase 3 (Foundation) | `AC-001`, `AC-002`, `AC-019`, `AC-022` |
| **Local Monitoring Agent & Console** | `FR-007`–`FR-012`, `LM-001`–`LM-014` | Phase 4 (Local Monitoring Agent) | `AC-002`–`AC-007` |
| **Virtual Network Simulator** | `FR-013`–`FR-016`, `SIM-001`–`SIM-012` | Phase 5 (Simulation Engine) | `AC-008`–`AC-010` |
| **Path & DNS Diagnostics** | `FR-017`–`FR-019` | Phase 4 (Real) & Phase 5 (Sim) | `AC-007`, `AC-016` |
| **ML Detection & Hybrid RCA** | `FR-020`–`FR-025`, `AI-001`–`AI-014` | Phase 6 (AI/ML & RCA) | `AC-011`–`AC-015` |
| **History, Analytics & Reports** | `FR-026`–`FR-029` | Phase 7 (Analytics & Reporting) | `AC-017`, `AC-018` |
| **Performance, Security & Quality** | `NFR-001`–`NFR-024`, `SEC-001`–`SEC-014` | Continuous + Phase 8 (Testing & Hardening) | `AC-019`–`AC-023` |
| **Deployment & Challenge Demo** | Embarko Workflow & Docs | Phase 9 (Deployment & Final Demo) | `AC-024` |
