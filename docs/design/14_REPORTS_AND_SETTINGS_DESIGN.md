# NetPhantom — Diagnostic History, Analytics & Reports, and Settings Design (Modules 8, 9 & 10)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-14` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Modules / Routes** | Module 8 (`/history`), Module 9 (`/analytics`), Module 10 (`/settings`) |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-026`–`FR-033`, `AI-011`, `AI-012`, `DEC-003`, `DEC-004`, `DEC-006`, `SEC-001`, `SEC-004`, `SEC-014` |

---

# PART A — MODULE 8: DIAGNOSTIC HISTORY (`/history`)

## A.1 User Objective
Enable engineers to search, filter, audit, and compare historical incidents across Real and Simulated environments—reviewing chronological timelines, cited evidence, and recurring patterns without ever confusing archived simulated examples with real device incidents (`DEC-006`).

## A.2 Low-Fidelity Wireframe
```text
+------------------------------------------------------------------------------------+
| H1: Diagnostic History      [Env: All | Real | Sim]   [Compare Selected (2)]       |
+------------------------------------------------------------------------------------+
| FACET FILTER BAR                                                                   |
| [ Search title, cause, device... ] [Source v] [Cause v] [Severity v] [Status v]    |
| [ Date Range: Last 7 Days (UTC) v ]                               [Clear Filters]  |
+------------------------------------------------------------------------------------+
| INCIDENT ARCHIVE TABLE (Selectable rows for 2-incident comparison)                 |
| [ ] | ID     | Source      | Severity | Root Cause       | Conf | Opened  | Stat |
| [x] | INC-84 | [SIMULATED] | HIGH     | LINK_CONGESTION  | 91%  | 15:26   | OPEN |
| [x] | INC-79 | [SIMULATED] | HIGH     | LINK_CONGESTION  | 88%  | Yest    | RES  |
| [ ] | INC-72 | [REAL AGENT]| CRITICAL | DNS_RESOLUTION.. | 94%  | 2d ago  | RES  |
+------------------------------------------------------------------------------------+
| Pagination: Showing 1–20 of 42                                                     |
+------------------------------------------------------------------------------------+
   (Click row -> Slide-Over Incident Detail & Timeline Drawer)
   (Click "Compare Selected (2)" -> Side-by-Side Comparison View: Delta Metrics & Cause)
```

## A.3 High-Fidelity Spec, Component Inventory & Interactions
- **Strict Provenance Visibility (`DEC-006`)**: Every row carries an explicit `REAL AGENT` (Emerald) or `SIMULATED` (Violet) badge. Any pre-seeded archived demo incident displays an additional muted `Sample Archive` tag alongside `SIMULATED`.
- **Slide-Over Incident Detail Drawer (`500px` desktop / `85vh` bottom sheet mobile)**:
  - Summary Verdict (`Root Cause`, `Confidence %`, `Status`),
  - Chronological **Investigation Timeline** (`Baseline Healthy → Anomaly Onset → Fault Injected [if sim, shown strictly post-hoc in History] → PhantomAI Diagnosed → Resolved`),
  - Cited Evidence Snapshot (`diagnostic_evidence` rows remain readable even after 7-day raw telemetry pruning per `03_DATABASE_ERD.md`),
  - Direct actions: `Open Full Investigation in PhantomAI`, `Export Report`.
- **Side-by-Side Comparison Panel (`FR-027`)**: Checking exactly 2 rows enables `Compare Selected (2)` in the toolbar, opening a clean 2-column comparison sheet highlighting deltas in peak latency, peak packet loss, duration, affected device count, and confidence breakdown (with a subtle amber warning if the user chooses to compare 1 Real incident against 1 Simulated incident).
- **States**: Skeleton rows on load; `"No incidents match filters"` empty state with `Reset Filters`; offline banner if Real agent is disconnected (history remains 100% browsable); standard `request_id` error card.
- **Responsive**: Desktop 8-col table → Tablet 5-col table → Mobile stacked incident cards with checkbox toggle and bottom-sheet filters/details (`0px` overflow).

---

# PART B — MODULE 9: ANALYTICS & REPORTS (`/analytics`)

## B.1 User Objective
Present segmented, statistically meaningful reliability trends (`p50`/`p95`/`p99` latency, packet loss, DNS failure rates, incident root-cause breakdown, device health) and provide a clean, evidence-backed **Diagnostic Report Export** workflow (`.md`, `.json`, and print-to-PDF).

## B.2 Low-Fidelity Wireframe
```text
+------------------------------------------------------------------------------------+
| H1: Analytics & Reports                                 [Export Diagnostic Report] |
| Mandatory Provenance Segment: [ REAL AGENT Analytics ] [ SIMULATED Lab Analytics ] |
| Time Range: [ 24h | 7d | 30d | Custom Range (UTC) v ]   [Device / Topology: All v] |
+------------------------------------------------------------------------------------+
| SEGMENTED RELIABILITY KPI STRIP (4 Columns — Never Blended Across Sources!)        |
| Latency p50 / p95 / p99 | Avg Packet Loss | DNS Failure Rate | Resolved MTTR / Cnt |
| 18.2 / 34.0 / 61.5 ms   | 0.4%            | 1.2%             | 4m 12s · 6 inc      |
+------------------------------------------------------------------------------------+
| PRIMARY CHARTS ROW (6 + 6 Columns — Every Chart Has Title, Unit, Window & Legend)  |
| +--------------------------------------+ +---------------------------------------+ |
| | Latency Percentiles (p50/p95/p99 ms) | | Packet Loss (%) & DNS Failure Rate (%)| |
| | Subtitle: Last 7d · REAL AGENT       | | Subtitle: Last 7d · REAL AGENT        | |
| | [Recharts Multi-Line w/ Crosshair]   | | [Recharts Grouped Area/Bar]           | |
| +--------------------------------------+ +---------------------------------------+ |
+------------------------------------------------------------------------------------+
| DIAGNOSTIC OUTCOMES & DEVICE HEALTH ROW (6 + 6 Columns)                            |
| +--------------------------------------+ +---------------------------------------+ |
| | Incidents by Root Cause Category     | | Device Health & Uptime Table          | |
| | [Recharts Horizontal Bar Chart]      | | Device | Uptime % | Avg RTT | Inc Cnt | |
| | • LINK_CONGESTION          (4)       | | Laptop | 99.4%    | 18.4 ms |   2     | |
| | • DNS_RESOLUTION_FAILURE   (2)       | |                                       | |
| +--------------------------------------+ +---------------------------------------+ |
+------------------------------------------------------------------------------------+
```

## B.3 High-Fidelity Spec, Report Export Workflow & States
- **Strict Non-Blending Tabs (`FR-028`)**: Analytics forces choosing either **`REAL AGENT Analytics`** or **`SIMULATED Lab Analytics`** at the top tab bar (Demo Sandbox defaults to `SIMULATED` and locks `REAL AGENT` behind `Operator Login`).
- **Chart Standards (Section 11)**: Every chart renders labeled Y-axes (`ms`, `%`, `Incidents`), readable X-axis timestamps in configured timezone, clickable legend, synchronized crosshair tooltip, explicit observation window subtitle, and a subtle `Table View` toggle for screen-reader accessibility (`16_ACCESSIBILITY_GUIDELINES.md`).
- **Export Report Modal (`FR-029`, `AI-012`)**:
  - Allows selecting any diagnosed incident (or current analytics summary window).
  - Shows a live structured preview containing: Provenance Header (`REAL AGENT` or `SIMULATED`), Executive Summary, Generation Mode (`Gemini Flash` or `Deterministic Fallback`), Cited Metric Evidence Table, NetworkX Blast Radius, Itemized Confidence Breakdown, and Read-Only Troubleshooting Checklist.
  - Export actions: `Download Markdown (.md)`, `Download JSON (.json)`, and `Print / Save PDF` (using a dedicated clean `@media print` monochrome stylesheet with `#0F172A` ink on white paper!).
- **States**: Chart skeletons on initial fetch; `"Not enough telemetry recorded in this window to compute percentiles"` empty state; offline notice on Real tab when agent is currently offline (historical metrics remain plotted with hard end gap); `Retry` error card.
- **Responsive**: `6 + 6` charts collapse to `12 + 12` on `< 1024px`, `200px` chart height on mobile, `2×2` KPI grid, and full-width export buttons (`44px`) inside mobile modal.

---

# PART C — MODULE 10: SETTINGS (`/settings`)

## C.1 User Objective
Give operators clean, transparent control over account settings, local agent enrollment/revocation, monitoring preferences, notifications, UI preferences, and security/integration visibility—**while guaranteeing zero raw API keys or database credentials are ever exposed to the browser (`SEC-001`)**.

## C.2 Low-Fidelity Wireframe
```text
+------------------------------------------------------------------------------------+
| H1: Settings                                                                       |
| Subtitle: Account, agent credentials, integration status, and workspace preferences|
+-------------------+----------------------------------------------------------------+
| VERTICAL SETTINGS | SETTINGS CONTENT PANE (max-w-[780px] for crisp reading)          |
| SUB-NAV (210px)   |                                                                |
|                   | SECTION: Integrations & System Health                          |
| • Account         | +------------------------------------------------------------+ |
| • Agent Tokens    | | Google Gemini API        [CONFIGURED · gemini-2.5-flash]   | |
| • Integrations    | | API Key: Managed server-side (never exposed to browser)    | |
| • Monitoring      | | Timeout: 15s · Automatic Deterministic Fallback: Enabled   | |
| • Notifications   | +------------------------------------------------------------+ |
| • Preferences     | | Real-Time Transport      [Active: Live · WebSocket / Poll] | |
| • Security & Audit| | Database Status          [PostgreSQL 16 · Connected]       | |
|                   | | Retention Schedule       [Real 7d · Sim 72h · Incidents 90d] | |
|                   | +------------------------------------------------------------+ |
+-------------------+----------------------------------------------------------------+
```

## C.3 Section-by-Section Functional Design
1. **Account (`FR-030`)**: Operator display name, email, role badge (`Admin` / `Operator`), password update form (current + new password validated for strength), and active session logout. *(In Demo Sandbox: shows `Demo Sandbox Session` info card + `Operator Login` button; mutating sections are locked).*
2. **Agent Enrollment & Revocation (`FR-011`, `SEC-002`)**: Lists enrolled agents with non-secret `token_prefix` (`np_agt_9f2a...`), enrollment date, last heartbeat, read-only `Packet Inspection Opt-In` indicator (`Disabled` / `Local Host Opt-In Active`), `+ Enroll New Agent` button, and destructive `Revoke` button with confirmation dialog.
3. **Integrations & System Health (`FR-030`, `DEC-004`, `SEC-001`)**:
   - **Gemini Status**: Displays ONLY status badge (`Configured` / `Fallback Mode`), active `GEMINI_MODEL` name (non-secret), timeout (`15s`), and fallback guarantee. **Zero key input field and zero raw secret text ever shown in DOM.**
   - **Transport Status**: Shows `WebSocket` vs `HTTP Polling Fallback` (`DEC-002`) cleanly.
   - **PostgreSQL & Retention Policy**: Read-only operational health and configured pruning windows (`Real 7d`, `Sim 72h`, `Incidents 90d`).
4. **Monitoring Preferences**: Default probe interval bounds (`2–60s`), default anomaly sensitivity preset (`Conservative` / `Balanced` / `Sensitive`), and clear **Read-Only Safety Policy** statement (`SEC-005`: NetPhantom never alters OS network configurations).
5. **Notification Preferences**: Toggle in-app toast & notification center alerts by severity threshold (`Critical Only` | `High & Critical` | `All Anomalies`) and agent offline alerts.
6. **Application Preferences (`FR-031`)**: Timezone selector (`UTC` or browser local IANA TZ), table density (`Comfortable 44px` | `Compact 36px`), live chart pause/resume toggle, and `Reduce Motion` override synced with OS `prefers-reduced-motion`.
7. **Security & Audit (`SEC-011`, `SEC-014`)**:
   - Privacy Data Disclosure summary explaining exactly what telemetry leaves the local host (and confirming zero packet payload capture).
   - Optional MAC address masking toggle (`AA:BB:CC:**:**:**`).
   - Read-only **Recent Security Audit Log** table (`Admin` role only: logins, token enrollments/revocations, config changes, packet opt-in events).

## C.4 States & Responsive Behavior
- **Loading**: Settings form field skeletons; **Saving**: Pessimistic inline button spinner + success toast (`Preferences saved`); **Validation Error**: Inline field errors; **Demo Sandbox**: Non-sensitive System Health & UI Preferences remain readable while Operator-only tabs display clear `Operator Login Required` locks (`403` enforced server-side).
- **Responsive**: Desktop `210px` left sub-nav collapses into a horizontally scrollable tab strip (or Select dropdown on `360px`) above full-width stacked settings cards with `44px` mobile form controls.
