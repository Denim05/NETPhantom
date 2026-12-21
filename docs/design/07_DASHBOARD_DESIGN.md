# NetPhantom — Overview Dashboard Design Specification (Module 1)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-07` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Module / Route** | Module 1 — Overview Dashboard (`/`) |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-001`–`FR-006`, `DEC-003`, `DEC-006`, `NFR-014`, `NFR-017` |

---

## 1. User Objective

Provide an immediate, zero-ambiguity operational command summary across both **Real Local Monitoring** and **Virtual Simulation Lab**, allowing operators and judges to evaluate overall network health, detect active anomalies, observe recent performance trends, and jump directly into root-cause investigation within 2 seconds—**without ever blending Real and Simulated metrics into one figure**.

---

## 2. Page Hierarchy & Low-Fidelity Wireframe

```text
+------------------------------------------------------------------------------------+
| PAGE HEADER                                                                        |
| H1: Overview   [Env Switch: Split View | Real | Sim]   [Window: 1h v] [+ Quick Act]|
+------------------------------------------------------------------------------------+
| [IF DEMO SANDBOX — Dismissible 1-Row Quick Launch Strip]                           |
| "Try PhantomSim in 1 click:"  [DNS Outage Preset] [WAN Congestion] [Open PhantomAI]|
+------------------------------------------------------------------------------------+
| ZONE A — REAL LOCAL ENVIRONMENT [REAL AGENT]          (12 cols or 6 cols in Split) |
| +--------------------------------------------------------------------------------+ |
| | Agent Status: ONLINE (or OFFLINE / NO AGENT) | Monitored: 1 | Active Inc: 0    | |
| | Avg Latency: 18.4 ms | Packet Loss: 0.0% | Jitter: 2.3 ms | DNS: NOERROR 14ms  | |
| +--------------------------------------------------------------------------------+ |
| | [Recharts: Real Network Latency & Loss Trend — Last 1h · 5s · REAL AGENT]      | |
| +--------------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------------+
| ZONE B — VIRTUAL LAB ENVIRONMENT [SIMULATED]          (12 cols or 6 cols in Split) |
| +--------------------------------------------------------------------------------+ |
| | Active Sim: WAN Congestion (Tick 42) | Virtual Nodes: 5 | Active Inc: 1        | |
| | Avg Latency: 196 ms | Packet Loss: 12.0% | Jitter: 38.4 ms | Faults: 1 Active  | |
| +--------------------------------------------------------------------------------+ |
| | [Recharts: Simulated Network Trend — Last 1h · 1s · SIMULATED]                 | |
| +--------------------------------------------------------------------------------+ |
+------------------------------------------------------------------------------------+
| LOWER 12-COL SPLIT                                                                 |
| +--------------------------------------------+ +---------------------------------+ |
| | RECENT ANOMALIES & INCIDENTS (8 cols)      | | RECENT DIAGNOSTIC ACTIVITY (4c) | |
| | Dense table: Severity | Source | Entity |  | | Compact timeline feed:          | |
| | Cause / Metric | Confidence | Time | [->]  | | • PhantomAI RCA completed (91%) | |
| | (Every row tagged REAL AGENT or SIMULATED) | | • Fault injected: Congestion    | |
| +--------------------------------------------+ | • Agent heartbeat restored      | |
|                                                | Quick Actions:                  | |
|                                                | [Open Local Monitor]            | |
|                                                | [Launch PhantomSim]             | |
|                                                | [Run PhantomAI Investigation]   | |
|                                                +---------------------------------+ |
+------------------------------------------------------------------------------------+
```

---

## 3. High-Fidelity Layout & Visual Specification

### 3.1 Layout Structure (`12-Column Grid`, `16px` gap, `max-w-[1440px]`)
- **Top Control Row**: Page title `Overview` (`Space Grotesk 22px`), Environment View toggle (`Split View` default for Operator; `Simulated` focused with honest Real empty panel for Demo Sandbox), Synchronized Time-Range control (`15m | 1h | 6h | 24h | 7d` per `FR-006`), and `Quick Actions` dropdown.
- **Environment Split Zones (Desktop `>= 1280px`)**:
  - In `Split View`: Two distinct 6-column operational panels side-by-side — **Zone A (`REAL AGENT`)** on the left with a subtle `2px` Emerald top accent bar (`#10B981`), and **Zone B (`SIMULATED`)** on the right with a subtle `2px` Violet top accent bar (`#8B5CF6`).
  - Inside each zone:
    1. **Compact Operational Health Header**: Overall status badge (`Healthy` / `Degraded` / `Critical` / `Offline`), active monitored device count, active incident count, and `"Open Console →"` link.
    2. **Unified 4-Metric Horizontal Strip** (separated by crisp `1px solid --border-subtle` vertical hairlines instead of 4 redundant nested floating cards!): `Avg Latency (ms)`, `Packet Loss (%)`, `Jitter (ms)`, `DNS / Gateway Health`, each displaying exact timestamp freshness (`Updated 4s ago`).
    3. **Primary Performance Trend Chart** (`220px` height Recharts dual-axis line/bar showing Latency `ms` + Packet Loss `%`, strictly labeled with unit, window, and provenance badge; `connectNulls={false}`).
  - In `Real Only` or `Simulated Only`: Selected zone expands cleanly to full 12 columns with an enlarged `280px` chart and wider KPI strip.
- **Lower Operational Row (`8 + 4` columns on `>= 1280px`)**:
  - **Left (8 cols) — Active Incidents & Anomalies Table**: High-signal table displaying at most 6 newest active items (`Severity`, `Source`, `Entity`, `Root Cause / Deviation`, `Confidence`, `Detected`, `Investigate →`). Clicking any row jumps straight to `PhantomAI` or `PhantomDetect`.
  - **Right (4 cols) — Recent Diagnostic Activity & Quick Actions**: Chronological feed of the last 6 cross-module events (RCA runs, fault injections, agent status changes, report exports), anchored by 3 clean utility buttons (`Enroll / Open Local Monitor`, `Launch PhantomSim`, `Open PhantomAI`).

---

## 4. Component Inventory

- Segmented Environment Filter (`FR-003`) & Time-Range Selector (`FR-006`)
- Provenance Badges (`REAL AGENT`, `SIMULATED`, `DEMO SANDBOX`)
- Unified Metric Strip (`JetBrains Mono tabular-nums`, units, relative timestamps)
- Recharts Time-Series Trend Panels (`220px–280px` height, interactive legend, crosshair tooltip)
- Operational Incident Summary Table (`comfortable`/`compact` density)
- Chronological Activity Feed List
- Quick Action Buttons & Dismissible Demo Launch Bar

---

## 5. Primary & Secondary Actions

- **Primary Actions**:
  - `Investigate →` on any active incident/anomaly (navigates directly to `PhantomAI` with `incident_id` / `anomaly_id`).
  - `Launch Demo Scenario` (in Demo Sandbox quick bar) or `Open PhantomSim`.
- **Secondary Actions**:
  - Switch Time Window (`15m`–`7d`), Switch Environment Filter (`Split` / `Real` / `Sim`), `Open Local Monitor`, `Enroll Agent`, `View All History`.

---

## 6. Interaction Behavior

- **Live Telemetry Updates**: Subscribes via `useRealtimeStream` (WebSocket primary or 2s/3s HTTP polling fallback). Numeric KPI values update silently in place without layout shift; new anomalies highlight briefly with a `600ms` subtle background fade (disabled under `prefers-reduced-motion`).
- **Zero Fake Metrics Enforcement (`FR-002`, `DEC-006`)**: Real zone KPIs come strictly from `GET /api/v1/telemetry/overview -> real`. If `real.status === "NO_ACTIVE_AGENT"` or `"OFFLINE"`, the metric strip displays `—` (never `0 ms`) and replaces the chart plot with the honest Offline/Setup state below.

---

## 7. Required UI States

| State | Exact Behavior |
| :--- | :--- |
| **Loading State** | Exact-height skeleton strips for Zone A, Zone B, 220px chart wells, and 4 table rows (`aria-busy="true"`). Never re-triggered on background polls. |
| **Empty State (Real — No Agent Enrolled / Demo Sandbox)** | Zone A renders clean inset callout: `No Local Agent Connected` (or `Real Agent Controls Locked in Demo Sandbox`), explaining that no simulated values are shown here, with button `Enroll Windows Agent` (Operator) or `Switch to Operator Login` (Demo). |
| **Empty State (Simulated — No Active Run)** | Zone B renders `No Active Simulation Running` with 2 immediate 1-click preset launch buttons (`DNS Outage`, `WAN Congestion`). |
| **Offline State (Real Agent Disconnected > 30s)** | Zone A header badge switches to `OFFLINE · Last heartbeat 4m ago`; KPIs display last verified values in muted `--text-secondary` with explicit `Stale` chip; chart stops appending right at the disconnect timestamp (`connectNulls={false}`). |
| **Error State** | Per-zone error recovery panel (`Unable to load overview metrics · Request ID: ...`) with `Retry` button; a failure in one zone never breaks rendering of the other zone. |

---

## 8. Responsive Behavior

- **`1440px` / `1920px`**: `6 + 6` side-by-side Split Zones, `8 + 4` lower split, full `232px` sidebar.
- **`1024px` / `1280px`**: `64px` compact icon sidebar (`1024px`) so `6 + 6` zones remain crisp without cramping.
- **`768px` (Tablet)**: Zone A and Zone B stack vertically (`12 cols` each); lower row stacks `12 + 12`; KPI strip stays 4-across.
- **`360px` / `390px` (Mobile)**:
  - Top bar shows compact `Real | Simulated` tab switcher (avoiding endless scrolling across both stacked environments on a phone).
  - KPI strip adapts cleanly to a `2×2` grid (`12px` padding).
  - Active Incidents table transforms into stacked mobile incident cards (`Severity + Provenance` row, `Title + Cause`, `Confidence + Tap to Investigate`).
  - Zero horizontal page overflow (`0px`).
