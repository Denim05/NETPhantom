# NetPhantom — Design Philosophy, UX Research & Data Presentation Standards

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-01` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Workflow Stage** | Step 1 — Product & UX Research + Section 11 Data Standards |
| **Traceability** | `FR-001`–`FR-033`, `NFR-014`–`NFR-017`, `DEC-003`, `DEC-006`, `DEC-008` |

---

## 1. Step 1 — Product & UX Research Synthesis

Before specifying any visual tokens or layouts, the design team audited all 12 Phase 0 requirements documents (`docs/`) and all 12 Phase 1 architecture specifications (`docs/architecture/`). Below are the concrete UX realities shaping every design decision in NetPhantom.

### 1.1 Core User Needs by Persona
1. **Developers & Power Users (`UC-001`, `UC-002`)**: Need rapid answer to *"Is my Wi-Fi router, DNS resolver, or ISP broken right now?"* without parsing raw terminal dumps. Require immediate visual separation between healthy hops and failing hops.
2. **Networking Learners & Instructors (`UC-003`, `UC-004`)**: Need an approachable yet technically authentic topology workbench where injecting a single fault visibly reveals cascading multi-hop effects and verifiable root-cause logic.
3. **Junior IT / Support Engineers (`UC-007`, `UC-008`)**: Need high-density, scannable tabular inventories, multi-filter incident archives, side-by-side incident comparison, and clean exportable evidence reports.
4. **Embarko Challenge Judges (`UC-010`, `DEC-003`)**: Evaluate on both desktop and mobile within 3–5 minutes. Cannot be expected to install a Windows Python agent just to verify functionality—yet must immediately see authentic engineering honesty (no fake live numbers) and frictionless 1-click access to PhantomSim + PhantomDetect + PhantomAI.

### 1.2 Architectural Constraints Driving UX Decisions
| Technical Constraint (Phase 1) | Direct UX Design Requirement |
| :--- | :--- |
| **Strict `REAL_AGENT` vs. `SIMULATED_ENGINE` Isolation (`FR-001`, `ADR-011`)** | Real and simulated metrics MUST NEVER share a single KPI figure, chart series, or unlabeled table. Every view declares provenance at both page and panel level. |
| **Zero Fabricated Live Telemetry (`FR-002`, `DEC-006`)** | Local Monitor and Overview's Real block MUST have purposeful, dignified `NO_ACTIVE_AGENT` and `OFFLINE (Last seen X ago)` states instead of dummy gauges. |
| **Embarko WebSocket Restriction (`DEC-002`, `11_DEPLOYMENT_ARCHITECTURE.md`)** | Header/Settings must communicate transport mode calmly (`Live · WS` or `Live · Sync 2s`) without alarming red disconnect banners when operating cleanly in HTTP Polling Fallback. |
| **Windows Non-Admin & Optional P2 Packet Gate (`LM-014`, `DEC-005`)** | UI MUST cleanly distinguish **`UNAVAILABLE / NOT MEASURED`** (neutral slate + info tooltip) from **`FAILED`** (critical red), e.g., when ICMP is firewalled and TCP fallback is active, or when local packet capture is intentionally disabled. |
| **Isolation Forest Cold Start (`N < 20`, `AI-013`)** | PhantomDetect must display an explicit `Baseline Warming Up (12/20 samples)` progress state rather than hiding detection status or emitting noisy alerts. |
| **4-Layer Hybrid AI + Deterministic Offline Fallback (`AI-001`–`AI-008`)** | PhantomAI is an **evidence-first investigation workbench**, never a generic chatbot. It MUST visually separate 5 epistemic tiers (Observed Facts, ML Findings, Rule Conclusions, AI Explanations, Unverified Recommendations) and run cleanly in `Deterministic Mode` when Gemini is offline. |
| **Mobile `360px`–`390px` Usability (`NFR-014`)** | Desktop node-link graph canvases break on narrow touchscreens. PhantomSim MUST provide a purposeful mobile-first Node/Link List + Bottom Sheet fault injector rather than shrinking the React Flow canvas. |

### 1.3 Six Core Usability Problems Solved by This Design
1. **Provenance Confusion** → Solved via non-negotiable visual taxonomy: Emerald (`REAL AGENT`), Violet (`SIMULATED`), Amber (`DEMO SANDBOX`) paired with icons and page-level context bars.
2. **Alert Fatigue Without Explanation** → Solved via progressive disclosure: KPI strip → Anomaly deviation breakdown → NetworkX blast radius → Evidence-cited PhantomAI workbench.
3. **LLM Trust Deficit** → Solved via strict visual compartmentalization of deterministic evidence vs. Gemini prose (`13_PHANTOMAI_DESIGN.md`).
4. **First-Visit Dead End** → Solved via 1-click Demo Sandbox launch banner directly accessible from the login/landing gate and empty Local Monitor view.
5. **Visual Noise & Card Soup** → Solved via flat midnight panels with 1px hairline dividers, crisp typographic hierarchy, and high-signal tabular layouts rather than repetitive rounded glow-cards.
6. **Unusable Mobile Graphs & Tables** → Solved via responsive table column prioritization / mobile stacked rows and dedicated PhantomSim mobile list + bottom sheet workspace.

---

## 2. Design Principles & Industry Benchmarks

NetPhantom synthesizes proven operational design patterns from five industry leaders—without copying any single product:

| Reference | Principle Adopted for NetPhantom |
| :--- | :--- |
| **Linear** | Calm dark surface layering, crisp `1px` borders, restrained `6px–8px` border radius, keyboard-first interaction clarity, zero decorative clutter. |
| **Grafana** | High-legibility time-series visualization, explicit units and observation windows on every panel, synchronized hover crosshairs, tabular numeric alignment. |
| **Datadog** | Incident-to-evidence drill-down workflows, trace/hop timelines, facet-based log/incident filtering, side-by-side comparison ergonomics. |
| **Cloudflare** | Clear infrastructure topology hierarchy, crisp service health strips, unambiguous operational status badges, clean configuration/token management flows. |
| **GitHub** | Predictable persistent navigation, clear breadcrumbs, consistent table headers and action toolbars, calm empty/error/permission banners. |

### Explicit Anti-Patterns Prohibited Across All Modules
- **NO** multi-color radial background gradients or glowing neon borders on cards.
- **NO** pervasive glassmorphism (`backdrop-blur` reserved strictly for modal backdrops, never routine cards).
- **NO** oversized marketing hero headings (`48px+`) inside operational tool views.
- **NO** decorative sparklines or donut charts lacking axes, units, timestamps, or real backing data.
- **NO** repetitive 4-equal-card grids repeated blindly on every screen; every screen uses the layout geometry best suited to its task.
- **NO** fake buttons, dead links, or non-functional filters.
- **NO** status communicated through color alone.

---

## 3. Data Presentation Standards (Section 11)

Every numeric metric, timestamp, chart, and identifier across all 10 modules MUST obey these formatting contracts:

| Data Type | Canonical Format & Unit | Typography | Example | Null / Unavailable Rule |
| :--- | :--- | :--- | :--- | :--- |
| **Latency / RTT / Jitter** | Milliseconds (`ms`), 1 decimal for `< 100`, integer for `>= 100` | `JetBrains Mono`, `tabular-nums` | `18.4 ms`, `184 ms` | `—` (`Not measured` tooltip) — never `0.0 ms`! |
| **Packet Loss** | Percentage (`%`), 1 decimal (`0.0%`–`100.0%`) | `JetBrains Mono`, `tabular-nums` | `0.0%`, `14.5%` | `—` (`Probe unavailable`) |
| **Bandwidth / Throughput** | Auto-scale `Kbps` (`< 1,000`), `Mbps` (`1–999.9`), `Gbps` (`>= 1,000`) with 1 decimal | `JetBrains Mono`, `tabular-nums` | `842 Kbps`, `14.2 Mbps`, `1.2 Gbps` | `—` |
| **Link Utilization / CPU / Memory** | Percentage (`%`), integer or 1 decimal (`0%`–`100%`) | `JetBrains Mono`, `tabular-nums` | `98.4%`, `2.1%` | `—` |
| **Timestamps & Time Zones** | Relative in compact tables (`14s ago`, `4m ago`) with exact ISO/local tooltip (`2026-12-21 15:26:05 UTC` or user TZ from `FR-031`); full `HH:mm:ss` in charts & timelines | `JetBrains Mono`, `tabular-nums` | `15:26:05 UTC` | `Never` (for `PENDING` agents) |
| **IP Addresses & MACs** | Full IPv4/IPv6 CIDR or anonymized MAC (`AA:BB:CC:**:**:**` when masked) with 1-click copy icon | `JetBrains Mono` | `192.168.1.1`, `10.10.0.14` | `Unavailable` |
| **Device & Entity IDs** | Human label primary (`DevLaptop-Win11`); truncated short ID (`2c8d3e41`) or `node_key` (`rtr-core-1`) secondary in monospace | `Inter` + `JetBrains Mono` | `Core Router · rtr-core-1` | Required on all records |
| **Confidence Scores** | Deterministic integer percentage (`0%–100%`) derived from `confidence_score * 100`, ALWAYS accompanied by 4-factor breakdown trigger (`signal`, `corroboration`, `topology`, `samples`) | `JetBrains Mono` bold | `91% Confidence` | Display `Low (< 45%)` + `Insufficient Evidence` badge |
| **Incident / Anomaly Severity** | 4 fixed tiers with mandatory icon + text + tint: `CRITICAL`, `HIGH`, `MEDIUM`, `LOW` | `Inter` 11px uppercase semibold | `[OctagonAlert] CRITICAL` | Required enum |
| **DNS RCODE** | Exact uppercase DNS RCODE badge (`NOERROR`, `TIMEOUT`, `SERVFAIL`, `NXDOMAIN`) | `JetBrains Mono` 11px | `SERVFAIL` | `NOT_QUERIED` |

### Mandatory Chart Labeling Rules
Every Recharts visualization across NetPhantom MUST include:
1. **Explicit Panel Title** stating *what* is measured (e.g., `End-to-End Latency & Jitter`).
2. **Observation Window & Provenance Subtitle** (e.g., `Last 1h · 5s interval · REAL AGENT`).
3. **Labeled Y-Axis with Unit** (e.g., `ms`, `%`, `Mbps`) and **Readable X-Axis Timestamps** in user timezone.
4. **Interactive Legend** (click to solo/toggle series) + **Synchronized Crosshair Tooltip** showing exact timestamp, metric value with unit, and baseline threshold if applicable.
5. **Gap Integrity**: Missing telemetry windows (e.g., agent offline) render as **actual visual breaks** (`connectNulls={false}`), NEVER smoothed lines connecting across an outage!

### Mandatory Provenance Visual Grammar
| Provenance Context | Badge Label | Icon (Lucide) | Color Semantics | Visual Placement |
| :--- | :--- | :--- | :--- | :--- |
| **Real Local Monitoring** | `REAL AGENT` | `Radio` | Emerald (`#6EE7B7` on `#0B2922`, `#10B981` border) | Top environment strip + panel header + every real table row/report header |
| **Virtual Network Simulation** | `SIMULATED` | `FlaskConical` | Violet (`#C4B5FD` on `#22173D`, `#8B5CF6` border) | Top environment strip + subtle 2px violet top accent line on simulated workbenches + every sim row/chart/report |
| **Judge Demo Sandbox Session** | `DEMO SANDBOX` | `ShieldCheck` | Amber (`#FCD34D` on `#2D210B`, `#D97706` border) | Persistent slim top session bar (`32px`) explaining sandbox boundaries + "Operator Login" action |
