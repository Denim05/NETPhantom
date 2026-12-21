# NetPhantom — Device Center Design Specification (Module 3)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-09` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Module / Route** | Module 3 — Device Center (`/devices`) |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-010`–`FR-012`, `DEC-003`, `SEC-002`, `SEC-011`, `SEC-014` |

---

## 1. User Objective

Provide a unified yet strictly provenance-segmented inventory of all real monitored devices and virtual simulation nodes—enabling operators to enroll/revoke Windows local agents, filter endpoints by type or health, and inspect rich device metadata, interfaces, telemetry history, and linked incidents inside a slide-over inspector without losing list context.

---

## 2. Page Hierarchy & Low-Fidelity Wireframe

```text
+------------------------------------------------------------------------------------+
| PAGE HEADER                                                                        |
| H1: Device Center                                     [+ Enroll Local Agent (Op)]  |
| Subtitle: Manage real local monitoring agents and virtual simulation inventory     |
+------------------------------------------------------------------------------------+
| PROVENANCE TABS (Strictly Separated — Never Blended in One Default List)           |
| [ Real Local Agents (2) ]   [ Virtual Simulation Nodes (14) ]                      |
+------------------------------------------------------------------------------------+
| FILTER TOOLBAR                                                                     |
| [ Search name, IP, node key... ]  [Status: All v]  [Type: All v]  [Density: Comf v]|
+------------------------------------------------------------------------------------+
| DEVICE INVENTORY TABLE (Left 100%, or compresses cleanly beside 460px Right Drawer)|
| +--------------------------------------------------------------------------------+ |
| | Device Name & ID | Source | Type | Status | IP / MAC | Last Seen | Inc | Act  | |
| |--------------------------------------------------------------------------------| |
| | DevLaptop-Win11  | [REAL] | Host | ONLINE | 192.168..| 4s ago    |  0  | [...] | |
| | LabPC-Room204    | [REAL] | Host | OFFLINE| 10.0.4.18| 2h ago    |  1  | [...] | |
| +--------------------------------------------------------------------------------+ |
| Pagination: Showing 1–2 of 2                                                       |
+------------------------------------------------------------------------------------+
                                   ||  (Click any row -> Opens 460px Right Drawer)
                                   \/
+--------------------------------------------------+
| DEVICE DETAIL DRAWER (460px Desktop / Bottom Mbl)|
| H2: DevLaptop-Win11    [REAL AGENT] [ONLINE] [X] |
| Tabs: [ Overview ] [ Telemetry ] [ Incidents ]   |
|--------------------------------------------------|
| Key Metadata (Mono):                             |
| • Agent ID: 2c8d3e41... [Copy]                   |
| • OS: Windows 11 23H2 · Agent v1.0.0             |
| • Primary IP: 192.168.1.42 [Copy]                |
| • MAC: A4:5E:60:**:**:** (Masked per privacy)    |
| • Token Prefix: np_agt_9f2a...                   |
| • Capabilities: psutil ✓ · dns ✓ · ping ✓        |
| • Packet Inspection: Disabled (Local Opt-In)     |
|--------------------------------------------------|
| Active Interfaces Summary                        |
| Mini Latency Sparkline (Last 1h — REAL AGENT)    |
|--------------------------------------------------|
| Footer Actions:                                  |
| [Open Local Monitor] [PhantomTrace] [Revoke Tkn] |
+--------------------------------------------------+
```

---

## 3. High-Fidelity Layout & Visual Specification

- **Mandatory Tab Separation (`FR-010`)**:
  - Tab 1: **`Real Local Agents`** (Emerald `Radio` icon) — Operator-only live data; in Demo Sandbox mode, Tab 2 (`Virtual Simulation Nodes`) is active by default and Tab 1 displays a calm lock icon + `Operator Login Required` empty gate (`DEC-003`).
  - Tab 2: **`Virtual Simulation Nodes`** (Violet `FlaskConical` icon) — Lists nodes grouped/filterable by `Simulated Network` topology (`endpoint`, `router`, `server`, `dns_service`).
- **Inventory Table Columns**:
  - `Device`: Human name (`Inter 13px medium`) + secondary `node_key` or short UUID (`JetBrains Mono 12px --text-muted`).
  - `Source`: Explicit `REAL AGENT` or `SIMULATED` pill.
  - `Type`: Crisp icon + label (`Host`, `Endpoint`, `Router`, `Server`, `DNS Service`).
  - `Status`: Semantic shape + label (`ONLINE`, `DEGRADED`, `OFFLINE`, `PENDING`, `REVOKED`).
  - `IP & MAC`: `JetBrains Mono` IPv4/IPv6 with click-to-copy icon; MAC shown masked or exact per local privacy setting (`SEC-011`) or `Unavailable` when not applicable to virtual nodes.
  - `Last Seen`: Relative timestamp with UTC tooltip (`Never` if `PENDING`).
  - `Active Incidents`: Numeric badge linking to filtered `PhantomAI` / `Diagnostic History`.
  - `Actions`: Overflow dropdown (`Inspect Details`, `Open Local Monitor / PhantomSim`, `Trace Path`, `Revoke Token` [Operator + Real only]).
- **Device Detail Slide-Over Drawer (`FR-012`)**:
  - **Tab A — Overview**: Connection details, OS/capabilities checklist, read-only packet capture flag, network interface summary table, and token prefix (never full raw token!).
  - **Tab B — Telemetry History**: Compact `180px` Recharts latency & packet-loss chart for the last `1h` / `24h` (`connectNulls={false}`) + link to full console.
  - **Tab C — Related Incidents**: Chronological list of open/resolved incidents involving this device with confidence score and 1-click `Open in PhantomAI`.
- **Agent Enrollment Dialog (`FR-011`, `SEC-002`)**:
  - Step 1: Form (`Agent Name`, default probe targets, interval `2–60s`).
  - Step 2: **One-Time Credential Reveal Screen** (`--bg-inset` monospace box with `Copy Token` and `Copy Windows Start Command` buttons, explicit warning banner: *"This token is hashed server-side and cannot be viewed again"*, checkbox `"I have stored this token securely"` enabling `Done`).
- **Token Revocation Dialog**: Destructive confirmation modal naming the exact agent, explaining immediate `401` disconnect and audit log entry (`SEC-014`).

---

## 4. Component Inventory

- Provenance Tabs (`underline`), Search Field, Status/Type Select Filters, Table Density Toggle
- High-Density Data Table + Pagination
- Right Slide-Over Detail Drawer (with nested `Overview | Telemetry | Incidents` tabs)
- Agent Enrollment Two-Step Modal & Destructive Revocation Modal
- Copy-to-Clipboard Monospace Snippets with `Check` confirmation

---

## 5. Primary & Secondary Actions

- **Primary Action**: `+ Enroll Local Agent` (Operator only; hidden/locked in Demo Sandbox).
- **Secondary Actions**: `Inspect Details` (row click), `Open Local Monitor` / `Open in PhantomSim`, `Trace in PhantomTrace`, `Revoke Token`.

---

## 6. Interaction Behavior

- Selecting a row highlights it (`#112240` tint + `2px` left blue edge) and slides open the Detail Drawer without destroying table scroll or active filters.
- URL syncs `?tab=real|simulated&device=<uuid>&q=...` so deep links from Overview or PhantomAI open directly to the selected device drawer.

---

## 7. Required UI States

| State | Exact Behavior |
| :--- | :--- |
| **Loading State** | 5-row skeleton table preserving exact column widths; drawer shows structured metadata + chart skeleton. |
| **Empty State (No Real Agents)** | `"No local agents enrolled yet"` with `+ Enroll Local Agent` CTA and link to Virtual Simulation Nodes. |
| **Empty State (No Search Matches)** | `"No devices match your current filters"` + `Reset Filters` outline button. |
| **Offline / Pending / Revoked States** | Distinct neutral status chips: `PENDING (Awaiting first heartbeat)`, `OFFLINE (Last seen 2h ago)`, `REVOKED (Token invalidated — read-only history preserved)`. |
| **Error State** | Panel error with `request_id` + `Retry`; Demo Sandbox attempting Real tab renders calm `Operator Authentication Required` gate. |

---

## 8. Responsive Behavior

- **`1280px–1920px`**: Full 8-column table + `460px` slide-over drawer.
- **`768px–1023px`**: Hides `MAC` and `Last Seen` into Detail Drawer; keeps 5 scannable columns.
- **`360px–767px` (Mobile)**:
  - Table converts into clean stacked **Device Cards** (Row 1: Name + Status dot/label; Row 2: Type + Provenance badge + Mono IP; Row 3: Last seen + Incident count).
  - Filter dropdowns move into a single `Filters` bottom sheet trigger.
  - Device Detail Drawer opens as an `85vh` bottom sheet with full-width footer action buttons (`44px` height).
