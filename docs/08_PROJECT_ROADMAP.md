# NetPhantom — SDLC Project Roadmap (Phases 0–9)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-08` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Status** | Approved Phases 0–2 — Phase 3 Active (Milestone 3.1) |
| **Date** | `2026-12-21` |

---

## 1. Phase-Gate Governance Protocol

NetPhantom follows a disciplined **10-phase Software Development Life Cycle (Phase 0 through Phase 9)**.

- **Mandatory Human Gate**: At the conclusion of every phase, deliverables and completion checklists are presented for explicit stakeholder review. **Execution never advances automatically to the next phase.**
- **Quality-First Progression**: Technical debt, placeholder/mock telemetry, or failing tests MUST NOT be deferred past their owning phase gate.

```mermaid
flowchart LR
    P0["Phase 0\nInitiation & SRS"] --> P1["Phase 1\nArchitecture"]
    P1 --> P2["Phase 2\nUI/UX & Design System"]
    P2 --> P3["Phase 3\nFoundation & Backend"]
    P3 --> P4["Phase 4\nReal Local Agent"]
    P4 --> P5["Phase 5\nPhantomSim Engine"]
    P5 --> P6["Phase 6\nPhantomAI & ML"]
    P6 --> P7["Phase 7\nAnalytics & Reports"]
    P7 --> P8["Phase 8\nTesting & Hardening"]
    P8 --> P9["Phase 9\nDeploy & Demo"]
```

---

## PHASE 0 — Project Initiation, Requirements Engineering & SRS

- **Objectives**: Establish product identity, problem scope, complete traceable requirements (`FR`, `LM`, `SIM`, `AI`, `NFR`, `SEC`), risks, assumptions, open decisions, ADRs, and SDLC governance before any code is written.
- **Detailed Tasks**:
  1. Inspect workspace state and verify clean baseline (`d:\NETPhantom`).
  2. Define scope boundaries, all 10 application modules, and real vs. simulated separation rules.
  3. Author all 12 Phase 0 documentation artifacts under `docs/`.
  4. Cross-audit requirement IDs, priorities, assumptions, and open decisions for consistency.
- **Deliverables**: `docs/01_PROJECT_CHARTER.md` through `docs/12_GLOSSARY.md`.
- **Dependencies**: Stakeholder Project Brief.
- **Acceptance Criteria**: `AC-000A`, `AC-000B`, `AC-000C` (all 12 docs complete, consistent, zero code generated, assumptions/open decisions separated).
- **Testing Procedures**: Documentation cross-reference audit checking ID uniqueness, RTM coverage, and absence of unverified claims.
- **Known Risks**: `RSK-001` (unverified Embarko runtime limits), `RSK-009` (ambiguity on Demo Mode auth).
- **Completion Checklist**:
  - [x] Workspace inspected before modifications
  - [x] All 12 `docs/` markdown specifications authored
  - [x] Confirmed, Proposed, Assumptions, and Open Decisions explicitly separated
  - [x] Zero dependencies installed and zero application code created
  - [x] Stakeholder review and approval to proceed to Phase 1 (Approved `2026-12-21` with `DEC-001`–`DEC-008`)

---

## PHASE 1 — System Architecture & Technical Design

- **Objectives**: Translate Phase 0 requirements into concrete system architecture, PostgreSQL schema/ERD, API contracts, security threat model, agent protocol, simulation data model, and verified Embarko deployment topology.
- **Detailed Tasks**:
  1. Verify official Embarko platform constraints (RAM cap, Postgres connectivity, WebSocket support, single vs. split app deployment) to resolve `DEC-001` and `DEC-002`.
  2. Design Modular Monolith package layout (`backend/`, `agent/`, `frontend/`) and strict import boundaries (`NFR-018`).
  3. Author relational PostgreSQL ERD & Alembic migration plan enforcing `source_type` (`REAL_AGENT` vs. `SIMULATED_ENGINE`) constraints (`FR-001`).
  4. Draft OpenAPI v1 REST contract + WebSocket event schema + HTTP polling fallback contract (`NFR-012`).
  5. Design Local Agent wire protocol, offline SQLite/JSONL buffer format, and `PlatformNetworkAdapter` abstraction (`LM-008`, `LM-009`, `NFR-019`).
  6. Design PhantomSim NetworkX graph schema, deterministic tick algorithm, and hidden ground-truth evaluation store (`SIM-001`–`SIM-008`).
  7. Design 4-layer PhantomAI Pydantic v2 schemas (`DiagnosticEvidenceBundle`, `RootCauseHypothesis`, `ConfidenceBreakdown`, Gemini prompt templates, fallback templates).
  8. Complete STRIDE security & privacy threat model covering `SEC-001`–`SEC-014`.
- **Deliverables**: Architecture specifications under `docs/architecture/` (System Design, Database ERD, API & WS Contracts, Agent Protocol, AI/ML Pipeline Spec, Security Threat Model, Deployment Blueprint).
- **Dependencies**: Approved Phase 0 + Stakeholder decisions on `DEC-001` through `DEC-005`.
- **Acceptance Criteria**: Every `P0` and `P1` requirement maps to a concrete table, module, API endpoint, and security control; zero unresolved critical architectural contradictions.
- **Testing Procedures**: Architectural design walkthrough, threat-model checklist review, schema constraint dry-run against `FR-001`.
- **Known Risks**: `RSK-001` (Embarko 256 MB RAM vs. ML libraries), `RSK-002` (WebSocket blocking on Embarko), `RSK-008` (telemetry table growth).
- **Completion Checklist**:
  - [x] Embarko hosting constraints verified against official documentation (`docs/architecture/11_DEPLOYMENT_ARCHITECTURE.md`)
  - [x] Modular monolith, agent, and simulator boundaries documented
  - [x] PostgreSQL ERD with `REAL_AGENT` / `SIMULATED_ENGINE` constraints complete
  - [x] REST, WebSocket, and polling fallback contracts defined
  - [x] 4-layer PhantomAI Pydantic schemas & threat model reviewed
  - [x] Stakeholder approval to proceed to Phase 2 (Approved `2026-12-21`; `ADR-011`–`ADR-018` recorded subject to validation gates)

---

## PHASE 2 — UI/UX Design & Design System

- **Objectives**: Design NetPhantom's distinctive, dark-first cybersecurity and network intelligence visual identity, responsive layout architecture, component library contract, and interactive wireframes for all 10 modules before frontend implementation.
- **Detailed Tasks**:
  1. Define design tokens: midnight navy/obsidian dark surfaces, electric blue & violet primary accents, semantic status palette (WCAG 2.1 AA validated), typography scale, spacing grid, and subtle motion curves (`prefers-reduced-motion` compliant).
  2. Design unambiguous visual differentiation system for `REAL AGENT` vs. `SIMULATED` badges, banners, and empty/offline states (`FR-001`, `FR-002`, `NFR-017`).
  3. Specify desktop (`1440px`), tablet (`768px`), and mobile (`360px`–`390px`) responsive wireframes and navigation architecture for all 10 modules (`NFR-014`).
  4. Design specialized interactive UX flows: React Flow topology builder + mobile touch sheet (`PhantomSim`), hop-by-hop path card (`PhantomTrace`), confidence breakdown + blast-radius viewer + chat drawer (`PhantomAI`), and incident comparison (`Diagnostic History`).
  5. Map shadcn/ui primitives, Recharts chart themes, and Lucide iconography conventions.
- **Deliverables**: Design System Specification, Token Palette (Tailwind CSS 4 theme blueprint), Information Architecture & User Flow Diagrams, Responsive Wireframes/Specs for all 10 modules under `docs/design/`.
- **Dependencies**: Approved Phase 1 (API data shapes and screen workflows).
- **Acceptance Criteria**: All color pairs pass WCAG 2.1 AA contrast check (`NFR-015`), all 10 modules have desktop & mobile specs with `>= 44px` mobile touch targets, zero generic admin template patterns.
- **Testing Procedures**: Automated contrast ratio verification, persona walkthrough (especially Mobile Judge `UC-010` and Real Offline State `UC-001-A2`).
- **Known Risks**: `RSK-011` (interactive React Flow canvas usability on mobile phones), `RSK-012` (scope creep across 10 modules).
- **Completion Checklist**:
  - [x] Dark-first token palette & typography verified mathematically for WCAG 2.2 AA (`docs/design/03_DESIGN_TOKENS.md`, `docs/design/16_ACCESSIBILITY_GUIDELINES.md`)
  - [x] Real vs. Simulated vs. Demo Sandbox visual provenance rules codified (`docs/design/04_INFORMATION_ARCHITECTURE.md`)
  - [x] Desktop, tablet, and mobile specs authored for all 10 modules across 7 breakpoints (`docs/design/07`–`15`)
  - [x] Empty, loading, offline, stale, and AI-fallback UI states designed across all 10 modules
  - [x] Stakeholder approval to proceed to Phase 3 (Approved `2026-12-21` with `UX-DEC-01`–`UX-DEC-03`; Phase 2 commit `1f0561d`)

---

## PHASE 3 — Application Foundation & Backend Integration

- **Objectives**: Initialize Git repository, monorepo workspace layout, Docker Compose environment, PostgreSQL + Alembic schema, FastAPI core infrastructure (auth, RBAC, logging, health checks, WS + polling framework), React 19 + Tailwind CSS 4 + shadcn/ui shell, and GitHub Actions CI skeleton.
- **Detailed Tasks**:
  1. Initialize Git repository, `.gitignore`, `.env.example`, `README.md`, and clean project directory layout (`backend/`, `frontend/`, `agent/`, `docs/`).
  2. Configure Docker Compose (`postgres`, `backend`, `frontend`) with non-root users and reproducible dev startup (`NFR-022`, `SEC-013`).
  3. Implement FastAPI app factory, Pydantic `BaseSettings`, structured JSON logging with secret redaction (`NFR-023`), RFC error envelope (`NFR-013`), security headers & CORS (`SEC-012`), and rate-limiting middleware (`SEC-010`).
  4. Implement SQLAlchemy 2 models and initial Alembic migrations for users, agents, tokens, telemetry tables (with `source_type` constraints), simulations, anomalies, incidents, and audit logs.
  5. Implement Operator Auth + RBAC (`SEC-006`) and Demo Sandbox Mode (`FR-032`), plus Settings & Device Center agent-enrollment APIs (`FR-011`, `FR-030`).
  6. Scaffold React 19 + TypeScript + Vite + Tailwind CSS 4 + shadcn/ui + Zustand + TanStack Query app shell implementing the Phase 2 design system, responsive navigation, Environment Switcher (`FR-003`), WebSocket-with-polling-fallback client (`NFR-012`), Overview Dashboard shell, Device Center UI, and Settings UI.
  7. Configure GitHub Actions CI (`ruff`, `mypy`, `pytest`, `tsc`, `vitest`, secret scan).
- **Deliverables**: Runnable full-stack foundation with PostgreSQL migrations, authenticated API, responsive dark-first UI shell, and green CI pipeline.
- **Dependencies**: Approved Phase 1 & Phase 2.
- **Acceptance Criteria**: `docker compose up` starts cleanly; auth, RBAC, agent token issuance/revocation, and audit logging pass integration tests; CI passes green; zero fake live metrics shown.
- **Testing Procedures**: Pytest auth/DB constraint tests, Vitest shell/provenance component tests, Playwright responsive shell check (`360px` and `1440px`), `gitleaks`/secret check.
- **Known Risks**: `RSK-006` (Real vs. Simulated data contamination in schema/API), `RSK-009` (Demo Sandbox Mode auth/security boundary).
- **Completion Checklist**:
  - [ ] Git repo initialized with clean commit history and `.env.example`
  - [ ] PostgreSQL migrations enforce strict `REAL_AGENT` vs `SIMULATED_ENGINE` constraints
  - [ ] Auth, RBAC, Demo Sandbox Mode, Device Center enrollment, and Settings functional
  - [ ] WebSocket + automatic HTTP polling fallback verified
  - [ ] CI pipeline green
  - [ ] Stakeholder approval to proceed to Phase 4

---

## PHASE 4 — Real Local Monitoring Agent & Local Monitor Console

- **Objectives**: Build the standalone Windows-first Python local monitoring agent collecting genuine host telemetry and integrate it end-to-end with the backend ingestion API, Local Monitor module, and Real-mode PhantomTrace module.
- **Detailed Tasks**:
  1. Implement standalone `agent/` Python package with `PlatformNetworkAdapter` (Windows implementation + stub interface for Linux/macOS) (`LM-001`, `NFR-019`).
  2. Implement async collectors: `psutil` interface stats (`LM-002`), latency/jitter/packet-loss probes (`LM-003`, `LM-004`), `dnspython` multi-resolver diagnostics (`LM-005`), Windows default gateway discovery & check (`LM-006`), external connectivity & failure detector (`LM-007`), and unprivileged fallback handling (`LM-014`).
  3. Implement secure outbound HTTPS push with scoped Bearer token, heartbeat loop, allowlisted on-demand diagnostic command polling, and bounded offline SQLite/JSONL buffer with idempotent replay (`LM-008`, `LM-009`, `LM-012`, `LM-013`).
  4. Implement optional opt-in packet-inspection scaffold (`LM-010`, `SEC-004`) strictly disabled by default, with local CLI consent gate and header-only aggregation (implementing P2 collection only if P0 agent probes pass soak tests cleanly).
  5. Build backend telemetry ingestion endpoints, staleness detector (3 missed heartbeats → `OFFLINE`), and probe target config API (`FR-008`).
  6. Build **Local Monitor** (`FR-007`–`FR-009`) and Real-mode **PhantomTrace** (`FR-017`–`FR-019`) UI screens with Recharts time-series, interface table, DNS resolver table, and explicit offline/stale/capability banners (`FR-002`).
- **Deliverables**: Working Windows local agent CLI, live ingestion pipeline, Local Monitor & Real-mode PhantomTrace modules, and Windows soak-test report.
- **Dependencies**: Approved Phase 3.
- **Acceptance Criteria**: `AC-002`, `AC-003`, `AC-004`, `AC-005`, `AC-006`, `AC-007`, `AC-016` (Real mode).
- **Testing Procedures**: Unit tests with mocked OS adapters, live Windows 10/11 verification comparing agent values to OS `ping`/`nslookup`, non-admin user run, intentional Wi-Fi disconnect/reconnect offline buffer test, 30-minute resource soak test (`<= 3%` CPU, `<= 120 MB` RSS), `netstat` zero-listening-port audit.
- **Known Risks**: `RSK-003` (Windows ICMP privilege/firewall blocks), `RSK-004` (Npcap/`tshark` availability), `RSK-007` (local outage loss of evidence without offline buffering).
- **Completion Checklist**:
  - [ ] Agent collects verified real telemetry with zero fabricated values
  - [ ] Non-admin Windows execution & offline buffer replay verified
  - [ ] Zero inbound ports & zero host mutation commands confirmed
  - [ ] Local Monitor & Real PhantomTrace render cleanly on desktop & mobile
  - [ ] Stakeholder approval to proceed to Phase 5

---

## PHASE 5 — Virtual Network Simulation Engine (`PhantomSim`)

- **Objectives**: Develop the standalone, deterministic virtual network simulation engine with interactive React Flow topology editing, 5 curated scenarios, 5 fault injection modes, live cascading propagation, and Simulated-mode PhantomTrace.
- **Detailed Tasks**:
  1. Implement standalone `backend/app/simulation/` pure-Python package using NetworkX with `endpoint`, `router`, `server`, and `dns_service` node models and link parameter models (`SIM-001`–`SIM-003`).
  2. Implement deterministic PRNG-seeded tick engine computing routed paths, utilization, queueing congestion delay, jitter, packet loss, DNS outcomes, and multi-hop failure propagation (`SIM-004`, `SIM-006`).
  3. Implement all 5 fault injection primitives (DNS failure, packet loss, latency/jitter, congestion, node/link failure) and separate hidden ground-truth fault log (`SIM-005`, `SIM-008`).
  4. Build 5 curated benchmark scenario presets, topology validation rules, lifecycle manager (`start`/`pause`/`resume`/`step`/`stop`/`reset` + auto-idle stop), and REST/WS API endpoints (`SIM-007`, `SIM-009`, `SIM-010`).
  5. Build **PhantomSim** React Flow interactive topology builder with custom dark-mode node/edge components, live status animations, fault-injection drawer (desktop sidebar + mobile bottom sheet), and live simulated telemetry panels with unambiguous `SIMULATED` badges (`FR-013`–`FR-016`).
  6. Extend **PhantomTrace** (`FR-017`, `FR-018`) and **Device Center** (`FR-010`) to inspect virtual paths and simulated nodes cleanly separated from real agents.
- **Deliverables**: Independently testable simulation package, 5 benchmark presets, Simulation APIs, interactive PhantomSim UI, and Simulated-mode PhantomTrace.
- **Dependencies**: Approved Phase 3 (and ideally Phase 4, though backend engine is cleanly decoupled).
- **Acceptance Criteria**: `AC-001`, `AC-008`, `AC-009`, `AC-010`, `AC-016` (Simulated mode), `NFR-007` (`<= 150ms` per tick at 50 nodes / 100 links).
- **Testing Procedures**: Standalone Pytest determinism test (seed repeatability), multi-hop fault propagation tests across all 5 fault modes, 50-node stress benchmark, Playwright E2E topology & fault-injection test (desktop + mobile).
- **Known Risks**: `RSK-011` (React Flow mobile UX), `RSK-010` (runaway background simulation tasks consuming server memory).
- **Completion Checklist**:
  - [ ] Standalone `simulation` package reaches >= 80% test coverage and deterministic replay passes
  - [ ] All 4 node types, 5 presets, and 5 fault modes working end-to-end
  - [ ] Ground-truth fault log isolated from inference paths
  - [ ] Interactive desktop canvas and touch-usable mobile controls verified
  - [ ] Stakeholder approval to proceed to Phase 6

---

## PHASE 6 — AI/ML Intelligence & Root Cause Analysis (`PhantomDetect` & `PhantomAI`)

- **Objectives**: Build the 4-layer hybrid AI diagnostic pipeline (Isolation Forest + NetworkX + Deterministic Python RCA + Google Gemini grounding with full offline fallback) and deliver the PhantomDetect and PhantomAI user workspaces.
- **Detailed Tasks**:
  1. Implement Layer 1 (`PhantomDetect`): Scikit-learn Isolation Forest + NumPy/Pandas rolling baseline z-score/IQR detector with cold-start handling (`AI-002`, `AI-013`) and strictly separated Real vs. Simulated entity baselines (`FR-001`).
  2. Implement Layer 2: NetworkX dependency & shared-upstream blast-radius correlator identifying common choke points across concurrent anomalies (`AI-004`).
  3. Implement Layer 3: Custom deterministic Python Root Cause Engine covering all 7 root cause classes, itemized explainable confidence scoring (`AI-003`, `AI-005`), Pydantic v2 `DiagnosticEvidenceBundle` validation (`AI-006`), and rule-based read-only troubleshooting checklists (`AI-009`).
  4. Build automated RCA accuracy harness (`SIM-011`) evaluating Layers 1–3 blindly against all 5 PhantomSim presets and verifying >= 85% classification accuracy (`AC-012`).
  5. Implement Layer 4: Google GenAI Python SDK (`google-genai`) integration with strict grounding prompts, context-size caps, 15s timeout, prompt-injection hardening, scoped conversational assistant (`AI-007`, `AI-010`, `AI-014`, `SEC-009`), and 100% seamless deterministic fallback (`AI-008`).
  6. Build **PhantomDetect** (`FR-020`–`FR-022`) and **PhantomAI** (`FR-023`–`FR-025`) UI modules, including feature attribution charts, interactive blast-radius subgraph, confidence factor breakdown, evidence citation table, and grounded AI chat drawer.
- **Deliverables**: Complete 4-layer AI/ML diagnostic core, RCA benchmark accuracy report, PhantomDetect & PhantomAI modules.
- **Dependencies**: Approved Phase 4 & Phase 5 (for testing on both real and simulated telemetry).
- **Acceptance Criteria**: `AC-011`, `AC-012`, `AC-013`, `AC-014`, `AC-015`, `NFR-004` (`<= 1.5s` deterministic RCA), `NFR-005`, `NFR-010`.
- **Testing Procedures**: Pytest blind benchmark accuracy test (>= 85%), cold-start test, offline-Gemini fault test (`GEMINI_API_KEY=""` and mocked HTTP 503), adversarial prompt-injection / hallucination check suite, `<= 1.5s` timing benchmark.
- **Known Risks**: `RSK-005` (Gemini quota exhaustion or hallucinated metrics), `RSK-013` (Isolation Forest false positives during cold start), `RSK-014` (prompt injection via hostnames or chat input), `RSK-001` (SciPy/scikit-learn memory footprint on Embarko).
- **Completion Checklist**:
  - [ ] >= 80% coverage on deterministic RCA & ML modules
  - [ ] Blind PhantomSim RCA benchmark achieves >= 85% accuracy
  - [ ] Offline deterministic fallback verified with zero errors
  - [ ] Prompt-injection & anti-hallucination tests pass
  - [ ] PhantomDetect & PhantomAI UIs complete and mobile-responsive
  - [ ] Stakeholder approval to proceed to Phase 7

---

## PHASE 7 — Diagnostic History, Analytics & Reporting

- **Objectives**: Deliver full historical incident exploration, incident comparison, segmented reliability trend analytics, and exportable evidence-based diagnostic reports, completing all 10 planned application modules.
- **Detailed Tasks**:
  1. Build backend historical search/filter, timeline reconstruction, incident similarity matching (`AI-011`), and side-by-side comparison endpoints (`FR-026`, `FR-027`).
  2. Build segmented PostgreSQL analytics aggregation queries (p50/p95/p99 latency percentiles, packet loss trends, DNS failure rates, incident categories, MTTR) strictly partitioned by `source_type` (`FR-028`).
  3. Build intelligent diagnostic report compiler (`AI-012`) supporting Markdown (`.md`), JSON (`.json`), and clean print-to-PDF browser styling in both Gemini-enhanced and deterministic modes (`FR-029`).
  4. Build **Diagnostic History** (`FR-026`, `FR-027`) and **Analytics and Reports** (`FR-028`, `FR-029`) UI modules and wire final synchronized Overview Dashboard time-range widgets (`FR-006`).
  5. Implement automated data retention cleanup task (`NFR-009`).
- **Deliverables**: Diagnostic History module, Analytics & Reports module, Report export engine, Retention job, completed 10-module web platform.
- **Dependencies**: Approved Phase 6.
- **Acceptance Criteria**: `AC-017`, `AC-018`, `NFR-002` (`<= 800ms` p95 analytics queries), `NFR-009`.
- **Testing Procedures**: PostgreSQL percentile query accuracy & timing tests, report export schema validation (both Gemini and deterministic modes), Playwright E2E history search, comparison, and report download tests.
- **Known Risks**: `RSK-008` (slow percentile aggregations without composite indexes).
- **Completion Checklist**:
  - [ ] All 10 planned application modules live with real/deterministic data (zero placeholders)
  - [ ] Incident search, timeline, and comparison verified
  - [ ] Segmented analytics charts and `.md`/`.json`/print report exports verified
  - [ ] Retention policy verified via unit tests
  - [ ] Stakeholder approval to proceed to Phase 8

---

## PHASE 8 — Testing, Security Hardening & Performance Optimization

- **Objectives**: Execute comprehensive end-to-end verification, security auditing, accessibility compliance checks, performance profiling, and memory optimization to guarantee production-grade quality.
- **Detailed Tasks**:
  1. Expand Playwright E2E test suite across all critical user journeys (`UC-001`–`UC-010`) and viewport matrix (`360x800`, `390x844`, `768x1024`, `1440x900`).
  2. Execute `axe-core` WCAG 2.1 AA accessibility & keyboard navigation audit across all 10 modules (`NFR-015`, `NFR-016`).
  3. Run Lighthouse performance audit and optimize Vite code-splitting (React Flow, Recharts lazy chunks) to hit `NFR-001`.
  4. Run backend load & memory profiling (including verifying memory footprint against Embarko's documented RAM ceiling `DEC-001`) and database `EXPLAIN ANALYZE` query tuning (`NFR-002`).
  5. Conduct full security audit against `SEC-001`–`SEC-014`: secret scan, `bandit`, `pip-audit`, `npm audit`, RBAC negative tests, command/SQL/prompt injection tests, SSRF probe validation tests, and static zero-host-mutation verification.
  6. Execute 30-minute Windows local agent soak test (`NFR-006`) and WS-blocked polling fallback verification (`AC-021`).
- **Deliverables**: QA & Test Coverage Report, Security Audit Report, Performance & Lighthouse Benchmark Report, Bug-fix commits.
- **Dependencies**: Approved Phase 7.
- **Acceptance Criteria**: `AC-019`, `AC-020`, `AC-021`, `AC-022`, `AC-023` all passing green with zero unresolved P0/P1 defects.
- **Testing Procedures**: Automated CI full gate (`pytest` + coverage, `vitest`, `playwright`, `axe-core`, `pip-audit`, `npm audit`, `gitleaks`) + manual penetration/usability checklist.
- **Known Risks**: `RSK-001` (memory optimization needed for Embarko runtime limits), `RSK-002` (WebSocket fallback under proxy restrictions), `RSK-014` (prompt injection defenses).
- **Completion Checklist**:
  - [ ] All 23 pre-deployment Acceptance Criteria (`AC-001`–`AC-023`) verified and documented
  - [ ] Zero critical/high security vulnerabilities or secret leaks
  - [ ] Mobile responsive matrix and WCAG 2.1 AA audits passed
  - [ ] Performance targets met or deviations explicitly documented
  - [ ] Stakeholder approval to proceed to Phase 9

---

## PHASE 9 — Deployment, Documentation & Final Demonstration

- **Objectives**: Deploy NetPhantom live using the verified Embarko deployment workflow, finalize user/developer documentation, and prepare a compelling live & recorded demonstration for the Embarko Student Challenge.
- **Detailed Tasks**:
  1. Execute verified Embarko deployment workflow (configuring environment variables safely—never committing secrets—and verifying database persistence and WS/polling transport live).
  2. Smoke-test live production URL across desktop and real mobile phones (iOS/Android browsers): verify Demo Sandbox Mode, PhantomSim fault injection, PhantomAI diagnosis, and live Windows local agent streaming to the live URL.
  3. Finalize `README.md`, Local Agent Windows Quick-Start Guide, Architecture Overview, and Challenge Submission documentation.
  4. Rehearse and record the official Embarko Challenge demo video showcasing both authentic local Windows diagnostics and live PhantomSim + PhantomAI root cause investigation, plus mobile responsiveness.
  5. Tag `v1.0.0` release in GitHub after final human sign-off.
- **Deliverables**: Live verified Embarko URL, finalized repository documentation, recorded demo script/assets, `v1.0.0` Git tag.
- **Dependencies**: Approved Phase 8.
- **Acceptance Criteria**: `AC-024` (live URL reachable, mobile verified, real + simulated workflows demonstrated truthfully, zero unverified claims).
- **Testing Procedures**: Live production post-deployment smoke suite (desktop + physical mobile device + real Windows agent connection test).
- **Known Risks**: `RSK-001` (production runtime limits under judge traffic), `RSK-005` (Gemini API quota during judging window — mitigated by deterministic fallback + rate limiting).
- **Completion Checklist**:
  - [ ] Live production deployment verified on Embarko URL
  - [ ] Real Windows agent + PhantomSim + PhantomAI + Mobile verified on live URL
  - [ ] Zero secrets committed; documentation accurate and up to date
  - [ ] Demo video & Embarko Student Challenge submission ready
  - [ ] Final stakeholder sign-off
