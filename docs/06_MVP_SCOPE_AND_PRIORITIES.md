# NetPhantom — MVP Scope & Prioritization Matrix

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-06` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Status** | Draft — Pending Stakeholder Approval |
| **Date** | `2026-12-21` |

---

## 1. Prioritization Strategy (MoSCoW)

To deliver a genuinely functional, architecturally rigorous, and visually polished application for the **Embarko Student Challenge** without falling into scope creep or half-built features, every requirement is prioritized into four strict tiers:

- **`P0 — Must Have (MVP Core)`**: Non-negotiable capabilities required for a complete, honest, end-to-end working product across Real Monitoring, PhantomSim, and PhantomAI.
- **`P1 — Should Have (MVP Enhanced)`**: High-value polish, analytics, reporting, and comparison features targeted for completion in Phases 6–7 once P0 stability is proven.
- **`P2 — Could Have (Stretch / Optional)`**: Valuable extensions implemented only if P0 and P1 pass testing ahead of schedule (e.g., optional packet inspection module, JSON topology export/import).
- **`P3 — Won't Have in v1 (Out of Scope)`**: Explicitly deferred to post-competition releases or prohibited by engineering rules.

---

## 2. Module-by-Module MVP Scope Allocation

| # | Module | P0 (MVP Core) | P1 (MVP Enhanced) | P2 (Stretch) |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Overview Dashboard** | Segmented Real vs. Simulated KPI cards, health status, active alert feed with drill-down (`FR-004`, `FR-005`) | Synchronized global time-range selector `15m`–`7d` (`FR-006`) | Customizable KPI widget layout |
| **2** | **Local Monitor** | Live real Windows agent telemetry (interfaces, latency, jitter, packet loss, DNS, gateway, WAN) + probe target config (`FR-007`, `FR-008`, `LM-001`–`LM-009`, `LM-014`) | On-demand allowlisted diagnostic check trigger (`FR-009`, `LM-013`) | Linux/macOS native agent packaging (adapter structure already in P0) |
| **3** | **Device Center** | Segmented Real Agent & Virtual Node lists; agent enrollment & token revocation (`FR-010`, `FR-011`) | Rich Device Detail drawer with uptime timeline & capabilities (`FR-012`) | Multi-agent tagging & bulk filtering |
| **4** | **PhantomSim** | Interactive React Flow builder (4 node types + links), 5 presets, all 5 fault injection modes, deterministic PRNG ticks, live impact observation (`FR-013`–`FR-016`, `SIM-001`–`SIM-009`) | Topology validation diagnostics & automated RCA accuracy harness (`SIM-010`, `SIM-011`) | Topology JSON export/import (`SIM-012`) |
| **5** | **PhantomTrace** | End-to-end path/hop breakdown + DNS resolution diagnostics panel (`FR-017`, `FR-018`) | Multi-resolver historical DNS diff chart | Optional local opt-in `Scapy`/`tshark` header-only flow summary (`FR-019`, `LM-010`) |
| **6** | **PhantomDetect** | Isolation Forest + baseline anomaly feed, explainable feature attribution, anomaly status workflow (`FR-020`, `FR-021`, `AI-002`) | Configurable sensitivity profiles (`Conservative`/`Balanced`/`Sensitive`) (`FR-022`) | Custom per-metric alert suppression windows |
| **7** | **PhantomAI** | Full 4-layer hybrid RCA workspace, NetworkX blast-radius graph, explainable confidence breakdown, grounded Gemini narrative + scoped chat, 100% deterministic offline fallback (`FR-023`–`FR-025`, `AI-001`–`AI-010`, `AI-014`) | Historical incident similarity matching + cold-start transparency (`AI-011`, `AI-013`) | Multi-turn conversation archive export |
| **8** | **Diagnostic History** | Searchable, filterable incident & diagnostic archive strictly tagged Real vs. Simulated (`FR-026`) | Chronological incident timeline & side-by-side incident comparison (`FR-027`) | Annotated operator post-mortem notes |
| **9** | **Analytics & Reports** | *(Placeholder avoided — basic incident summary stats available via History until Phase 7 builds full module)* | Segmented p50/p95/p99 latency, loss & DNS analytics + Markdown/JSON/print-PDF diagnostic report export (`FR-028`, `FR-029`, `AI-012`) | Scheduled summary digest export |
| **10** | **Settings** | System health status (DB, Gemini state, WS/polling mode), token management, privacy disclosure, auth & Demo Sandbox Mode (`FR-030`, `FR-032`, `FR-033`) | Persisted UI preferences (timezone, density, reduced motion) (`FR-031`) | Custom retention duration UI controls |

---

## 3. Proposed MVP Core Feature Summary (`v1.0-MVP` Minimum Bar)

For NetPhantom to qualify as a complete, shippable competition MVP, **all 8 pillars below MUST be live and verified**:

1. **Unambiguous Dual-Environment Architecture**: Strict `REAL_AGENT` vs. `SIMULATED_ENGINE` separation in PostgreSQL, FastAPI, ML models, and React UI (`FR-001`, `FR-002`).
2. **Working Real Windows Local Agent**: Standalone Python agent collecting authentic `psutil`, ICMP/TCP RTT, jitter, packet loss, `dnspython`, default gateway, and external WAN connectivity telemetry with offline buffering and scoped token auth (`LM-001`–`LM-009`, `LM-011`, `LM-012`, `LM-014`).
3. **Interactive PhantomSim Lab**: React Flow topology builder with 4 node types, 5 curated presets, deterministic seeded engine, all 5 fault injection modes, and real-time multi-hop failure propagation (`FR-013`–`FR-016`, `SIM-001`–`SIM-009`).
4. **Path & DNS Diagnostics (`PhantomTrace`)**: Clear stage-by-stage path health and DNS resolver diagnostic inspector (`FR-017`, `FR-018`).
5. **ML Anomaly Detection (`PhantomDetect`)**: Scikit-learn Isolation Forest + statistical rolling baselines with feature-level explainability (`FR-020`, `FR-021`, `AI-002`).
6. **Hybrid Explainable Root Cause Engine + Gemini (`PhantomAI`)**: NetworkX blast-radius correlation, deterministic Python RCA engine with Pydantic v2 validation and transparent confidence scoring, Gemini grounded explanation + scoped assistant, and verified offline fallback (`FR-023`–`FR-025`, `AI-001`–`AI-010`).
7. **Diagnostic History, Analytics & Exportable Reports**: Searchable archive (`FR-026`), segmented reliability trends (`FR-028`), and evidence-cited report export (`FR-029`).
8. **Production-Grade Security, Design & Mobile Polish**: Dark-first cybersecurity SaaS design system, WCAG AA contrast, responsive mobile experience (`360px+`), Demo Sandbox Mode for instant judge exploration, zero hardcoded secrets, and verified Embarko deployment workflow (`SEC-001`–`SEC-014`, `NFR-014`–`NFR-017`).

---

## 4. Explicit Out-of-Scope Boundaries (`P3`)

| Excluded Item | Reason for Exclusion | Revisit Horizon |
| :--- | :--- | :--- |
| **Automated Network Remediation** (changing DNS, flushing routes, editing firewalls) | Violates Engineering Rule 7 & safety boundary (`FR-033`, `SEC-005`). | Permanently out of scope |
| **Raw Packet Payload Capture / DPI / TLS Decryption** | Severe privacy & security risk (`SEC-004`, `SEC-011`); NetPhantom is a diagnostic intelligence platform, not a wiretapping suite. | Permanently out of scope |
| **Native iOS / Android Mobile Agents** | Mobile OS sandboxes restrict raw network telemetry; responsive web app fulfills mobile experience requirements cleanly. | Post-v1 research |
| **SNMP / NetFlow / Enterprise Switch Integrations** | Adds heavy protocol complexity unrelated to core local-agent + virtual-sim mission. | v2.0 Enterprise Edition |
| **Microservices / Kafka / Kubernetes / TimescaleDB** | Violates modularity-without-bloat principle (`ADR-001`, `ADR-004`); unnecessary for single-deployment scale. | Only if sustained telemetry exceeds PostgreSQL limits |
| **Multi-Tenant Billing, OAuth Enterprise SSO, Team Workspaces** | Distracts from core diagnostic quality and student challenge evaluation criteria. | v2.0 SaaS expansion |
| **Linux & macOS Binary Installers** | Windows is primary target for v1; OS adapter abstraction (`NFR-019`) ensures clean post-v1 portability without delaying MVP. | v1.1 |

---

## 5. Scope-Control Rules

1. **Zero Half-Built Pages**: No module may be shipped as a mocked or static placeholder page. Every route exposed in navigation MUST be backed by real backend APIs and authentic/deterministic data.
2. **P0 Gate Before P1/P2**: Phase 4 (Local Agent), Phase 5 (PhantomSim), and Phase 6 (PhantomAI) P0 requirements MUST pass automated acceptance tests before spending effort on P2 stretch features such as `Scapy`/`tshark` optional packet summaries (`LM-010`) or topology JSON import/export (`SIM-012`).
3. **Demo-Ready Fallback**: Even if P2 optional packet inspection is deferred beyond v1 launch, `PhantomTrace` cleanly documents the opt-in architecture without exposing broken buttons.
