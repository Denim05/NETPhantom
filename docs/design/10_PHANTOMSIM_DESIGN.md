# NetPhantom — PhantomSim Design Specification (Module 4)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-10` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Module / Route** | Module 4 — PhantomSim (`/sim`) |
| **Planned Implementation** | React Flow (Desktop/Tablet) + Mobile Topology List & Bottom Sheet (`< 768px`) |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-013`–`FR-016`, `SIM-001`–`SIM-012`, `NFR-007`, `NFR-014` |

---

## 1. User Objective

Provide a crisp, reproducible virtual network engineering workbench where operators, students, and Embarko judges can load benchmark presets or construct topologies (`endpoint`, `router`, `server`, `dns_service`), run deterministic seeded simulations, inject all 5 network fault modes live, observe real-time cascading link/node degradation, and trigger blind PhantomAI root-cause analysis—**always unmistakably labeled `SIMULATED`** and genuinely usable on smartphones.

---

## 2. Page Hierarchy & Low-Fidelity Wireframes

### 2.1 Desktop Workbench Wireframe (`>= 1024px`, Full-Bleed Fluid Layout)
```text
+======================================================================================+
| [2px Violet Top Provenance Bar #8B5CF6 — Always visible on PhantomSim]               |
+--------------------------------------------------------------------------------------+
| SIMULATION TRANSPORT TOOLBAR (52px)                                                  |
| [Preset/Topology: WAN Gateway Congestion v] [SIMULATED]                              |
| Controls: [▶ Start / ⏸ Pause] [⏭ Step] [↺ Reset] [Speed: 1x|2x|5x] [Seed: 42]       |
| Status: Tick 27 · Baseline Ready (25/20) · 1 Fault Active   [Investigate in AI ->]   |
+-------------+----------------------------------------------------+-------------------+
| NODE        | INTERACTIVE REACT FLOW TOPOLOGY CANVAS             | RIGHT INSPECTOR   |
| PALETTE     | (--bg-app dot grid #162033, Fit/Zoom/Minimap)      | (340px Tabbed)    |
| (200px      |                                                    | Tabs:             |
| collapsible)|   [EP-1]----\                  /----[DNS-1]        | [Config]          |
|             |              [RTR-EDGE]=======[RTR-CORE]           | [Faults (1)]      |
| Drag/Click  |   [EP-2]----/   (98% RED)      \----[SRV-APP]      | [Live Metrics]    |
| to Add:     |                                                    |                   |
| • Endpoint  |  [Inline Anomaly Alert Pill when triggered:]       | Selected Element: |
| • Router    |  "Anomaly Detected on 2 endpoints [Investigate ->]"| Edge: Edge->Core  |
| • Server    |                                                    | BW: 100 Mbps      |
| • DNS Svc   |----------------------------------------------------+ Util: 98.4%       |
|             | COLLAPSIBLE EVENT TIMELINE & HEALTH STRIP (150px)  | Delay: +184 ms    |
| [Save Copy] | Tick 27 | Anomaly: LATENCY_AND_LOSS (EP-1, EP-2)   |                   |
| [Validate]  | Tick 26 | Fault Injected: LINK_CONGESTION (1.45x)  | [+ Inject Fault]  |
|             | Tick 01 | Simulation Started (Seed 42)             | Active Faults:    |
|             |                                                    | • Congestion [X]  |
+-------------+----------------------------------------------------+-------------------+
```

### 2.2 Mobile Practical Alternative Wireframe (`360px` / `390px` — Zero Cramped Graph!)
```text
+------------------------------------------+
| H1: PhantomSim  [SIMULATED]              |
| [Scenario: WAN Gateway Congestion v]     |
+------------------------------------------+
| COMPACT TRANSPORT BAR (44px touch hits)  |
| [▶ Start / ⏸] [⏭] [↺] [1x v]  Tick 27   |
+------------------------------------------+
| VIEW TOGGLE (Default = List on Mobile)   |
| [ Nodes & Links (List) ] [ Preview Map ] |
+------------------------------------------+
| HEALTH SUMMARY STRIP (2x2 Grid)          |
| Nodes: 5 (2 Degraded) | Links: 4 (1 Crit)|
| Faults: 1 Active      | Baseline: Ready  |
+------------------------------------------+
| [IF ANOMALY: Full-Width Banner -> AI]    |
+------------------------------------------+
| VIRTUAL LINKS (Tap any row -> Sheet)     |
| • Edge -> Core  [CRITICAL]  98.4% · 184ms|
|   Active Fault: LINK_CONGESTION          |
| • EP-1 -> Edge  [HEALTHY]   22.0% · 4ms  |
+------------------------------------------+
| VIRTUAL NODES (Grouped by Type)          |
| • EP-1 (Endpoint)  [DEGRADED] 196ms 12%  |
| • RTR-Core (Router)[CRITICAL] 98.4% util |
| • DNS-1 (DNS Svc)  [HEALTHY]  NOERROR    |
+------------------------------------------+
| COLLAPSIBLE EVENT TIMELINE               |
+------------------------------------------+
        || (Tap any Node/Link -> 80vh Bottom Sheet)
        \/
+------------------------------------------+
| Edge: RTR-Edge -> RTR-Core   [Close X]   |
| Live Metrics | Inject Fault (5 Modes)    |
| [DNS] [Loss] [Latency] [Congest] [Down]  |
| Slider / Numeric Input + [Inject Fault]  |
+------------------------------------------+
```

---

## 3. High-Fidelity Visual Design Details

### 3.1 Custom React Flow Node Anatomy (`200px × 86px`, Crisp Flat Card)
No glowing neon frames; every virtual node uses `--bg-surface` (`#0E1525`), `1px` crisp border (`--border-default` healthy, `#F59E0B` degraded, `#EF4444` critical/down, `#60A5FA` selected), and 3 tight information rows:
- **Row 1**: Type icon (`Monitor` Endpoint, `Router` Router, `Server` Server, `Globe` DNS Service) + Node label (`Inter 13px semibold`) + health shape icon.
- **Row 2**: Virtual IP (`JetBrains Mono 11px --text-muted`) + `node_key`.
- **Row 3**: 2 live numeric tags (`JetBrains Mono 11px tabular-nums`), e.g., `196 ms · 12.0% loss` (Endpoint), `98.4% util` (Router), `NOERROR · 11 ms` (DNS).
- **Fault Indicator**: If a fault is active directly on the node, a compact top-right corner tag (`FAULT`) appears with icon (`Zap`).

### 3.2 Connection Edge Styling
- **Healthy (`UP`, util `< 70%`)**: `1.75px solid #475D82`, subtle floating pill label (`4.2 ms · 28%`) on hover/select.
- **Degraded (`DEGRADED` / Congested / Loss)**: `2.5px solid #F59E0B` (amber) or `#EF4444` (critical) with dashed dash-array pattern (`stroke-dasharray: 6 4`, subtle motion disabled under `prefers-reduced-motion`) and persistent pill showing exact utilization or loss %.
- **Partitioned (`DOWN` / `CONNECTION_FAILURE`)**: `2px dotted #EF4444` at `50%` opacity with central `X` icon badge (`DOWN`).

### 3.3 Fault Injection Controls (All 5 Modes — `SIM-005`)
Inside the Right Inspector (`Faults` tab) or Mobile Bottom Sheet:
1. **`DNS_FAILURE`** (valid on `dns_service` nodes): Mode select (`TIMEOUT` | `SERVFAIL` | `NXDOMAIN` | `SLOW`), `added_delay_ms`, `failure_rate_pct` (`0–100%`).
2. **`PACKET_LOSS`** (valid on links/routers): `loss_pct` (`1–100%`) slider + numeric input, `bursty` checkbox.
3. **`LATENCY_SPIKE`** (valid on links/routers/servers): `added_ms` (`10–2000 ms`), `added_jitter_ms` (`0–500 ms`).
4. **`LINK_CONGESTION`** (valid on links/routers): `traffic_load_multiplier` (`1.1x–3.0x`), `queue_buffer_ms` (`50–500 ms`).
5. **`CONNECTION_FAILURE`** (valid on any node or link): Instant hard-down toggle (`Bring Node/Link Down` / `Restore Connection`).

Each active fault displays in an **Active Faults** list with a `Clear Fault` button (`DELETE /simulations/sessions/{id}/faults/{fault_id}`) so users can watch live recovery back to baseline.

---

## 4. Component Inventory

- Simulation Transport Bar (`Start/Pause/Resume`, `Step +1`, `Reset`, `Speed 1x/2x/5x`, `Seed` display)
- Scenario Preset Selector (5 curated presets + Saved Custom Topologies + `Clone & Edit`)
- Collapsible Node Palette (Add `endpoint`, `router`, `server`, `dns_service`; Topology Validator)
- React Flow Canvas (Custom Node/Edge components, Fit View, Zoom +/-, Keyboard Focusable Nodes, Lazy-Loaded Chunk per `NFR-001`)
- Tabbed Right Inspector (`Config` | `Faults` | `Live Metrics` Recharts sparkline)
- Collapsible Event Timeline Panel (`Tick #`, `Event`, `Target`, `Impact`)
- Mobile Node/Link List View + `Preview Map` read-only zoom modal + `80vh` Bottom Sheet Fault Injector

---

## 5. Primary & Secondary Actions

- **Primary Actions**: `Start Simulation` / `Pause`, `Inject Fault`, `Investigate in PhantomAI` (highlighted once anomalies trigger).
- **Secondary Actions**: `Step +1 Tick`, `Reset Session`, `Clone Preset`, `Save Custom Topology`, `Clear Fault`, `Trace Selected Endpoint in PhantomTrace`.

---

## 6. Interaction Behavior

- **Editing vs. Running Lock**: Adding/deleting nodes or rewiring edges is permitted when simulation is `STOPPED` or `RESET` (prevents broken graph mutations mid-tick); if the user clicks a palette node while `RUNNING`, a clear inline hint offers `Pause & Edit Copy`. Fault injection and clearing operate **live** while `RUNNING` or `PAUSED`.
- **Idle Auto-Pause Feedback (`SIM-009`)**: If a session auto-pauses after 15 minutes of inactivity, the transport bar shows a neutral banner: `Simulation Auto-Paused (15m idle) · Click Resume to continue from Tick 184`.
- **Keyboard Accessibility on Canvas**: Users can tab through an accompanying **Accessible Node & Link Directory** (or arrow-key navigate selected nodes) to inspect parameters and inject faults without requiring mouse drag-and-drop.

---

## 7. Required UI States

| State | Exact Behavior |
| :--- | :--- |
| **Loading State** | Transport bar skeleton + centered canvas loading indicator (`Loading topology graph...`) while lazy React Flow chunk loads. |
| **Empty State (Fresh Custom Topology)** | Clean canvas overlay prompt: `"Drag or click a Router, DNS Service, Server, and Endpoint from the left palette—or load a curated preset"` + 1-click preset pills. |
| **Paused / Idle State** | Transport pill reads `PAUSED (Tick N)`; live chart freezes; `Resume` and `Step +1` remain enabled. |
| **Offline / Transport Fallback State** | In HTTP Polling mode (Embarko), ticks advance smoothly every `2s` via `step_to_now()` catch-up (`ADR-014`); zero red WebSocket error banners shown. |
| **Error State** | Topology validation failures (`SIM-010`, e.g., `> 50 nodes`, isolated endpoint warning) render inline above the canvas with specific offending `node_key` links; API errors show `Retry` + `request_id`. |

---

## 8. Responsive Behavior

- **`1440px–1920px`**: Full 3-pane workbench (`200px` palette + fluid React Flow canvas + `340px` inspector) + `150px` bottom Event Timeline.
- **`1024px–1279px`**: Node Palette collapses to a compact `48px` vertical add-strip; Right Inspector narrows to `300px`.
- **`768px–1023px` (Tablet)**: Palette moves to top quick-add bar; Inspector opens as a slide-over drawer when a node/edge is tapped.
- **`360px–767px` (Mobile)**: Switches by default to the **Mobile Topology List + Bottom Sheet** workflow (Section 2.2), guaranteeing `>= 44×44px` touch targets, `0px` horizontal overflow, and complete access to all 5 presets, all 5 fault injection modes, live health states, and PhantomAI launch. An optional `Preview Map` tab offers pinch-zoom read-only visual inspection.
