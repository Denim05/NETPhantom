# NetPhantom — Information Architecture & Navigation Design

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-04` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Version** | `1.0.0` |
| **Workflow Stage** | Step 2 — Information Architecture |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-001`–`FR-033`, `DEC-003`, `DEC-006`, `NFR-014`, `NFR-017` |

---

## 1. Site Map & Module Hierarchy

All 10 planned application modules are organized into **4 logical operational groups** matching how engineers actually monitor, simulate, diagnose, and review networks—eliminating flat 10-item menus that feel cluttered or arbitrary.

```mermaid
flowchart TB
    Root["NetPhantom Application Shell"]

    Root --> AuthGate["Auth / Entry Gate (/login)\nOperator Login + 1-Click Demo Sandbox"]
    Root --> Shell["Authenticated / Demo Workspace"]

    Shell --> G1["MONITOR (Live & Inventory)"]
    G1 --> M1["1. Overview Dashboard (/)"]
    G1 --> M2["2. Local Monitor (/local-monitor)"]
    G1 --> M3["3. Device Center (/devices)"]

    Shell --> G2["SIMULATE & TRACE"]
    G2 --> M4["4. PhantomSim (/sim)"]
    G2 --> M5["5. PhantomTrace (/trace)"]

    Shell --> G3["INTELLIGENCE"]
    G3 --> M6["6. PhantomDetect (/detect)"]
    G3 --> M7["7. PhantomAI (/ai)"]

    Shell --> G4["RECORDS & SYSTEM"]
    G4 --> M8["8. Diagnostic History (/history)"]
    G4 --> M9["9. Analytics & Reports (/analytics)"]
    G4 --> M10["10. Settings (/settings)"]
```

---

## 2. Application Chrome Anatomy

```text
+---------------------------------------------------------------------------------------------------+
| [Optional 32px DEMO SANDBOX BAR: Amber tint] Demo Sandbox Active (Simulated Only) [Operator Login]|
+--------------------+------------------------------------------------------------------------------+
| NetPhantom [Mark]  | Breadcrumb: Monitor / Local Monitor   [Env: Split | Real | Sim]  [WS: Live]  |
|                    |                                       [Bell (2)]  [User / Demo Menu]     |
+--------------------+------------------------------------------------------------------------------+
| MONITOR            | PAGE HEADER (Sticky or inline top of workspace)                              |
|  * Overview        | H1: Page Title   [Provenance Badge: REAL AGENT or SIMULATED]                 |
|    Local Monitor   | Subtitle: Concise operational context    [Secondary Action] [Primary Action] |
|    Device Center   +------------------------------------------------------------------------------+
|                    |                                                                              |
| SIMULATE & TRACE   | MAIN SCROLLABLE WORKSPACE                                                    |
|    PhantomSim      | (12-column responsive CSS grid; 24px desktop / 16px mobile gutters)          |
|    PhantomTrace    |                                                                              |
|                    |                                                                              |
| INTELLIGENCE       |                                                                              |
|    PhantomDetect 2 |                                                                              |
|    PhantomAI       |                                                                              |
|                    |                                                                              |
| RECORDS & SYSTEM   |                                                                              |
|    History         |                                                                              |
|    Analytics       |                                                                              |
|    Settings        |                                                                              |
|--------------------|                                                                              |
| Agent: Offline     |                                                                              |
| [Collapse Rail <<] |                                                                              |
+--------------------+------------------------------------------------------------------------------+
```

### 2.1 Left Sidebar Navigation (`232px` expanded / `64px` icon rail)
- **Active Item Visual**: `--bg-hover` (`#1B2740`) background, `--text-primary` text, crisp `2px` vertical Electric Blue bar on left edge (never loud glowing boxes).
- **Live Counters**: Subtle numeric count pill on `PhantomDetect` (active open anomalies) and active green pulse dot (static dot under `prefers-reduced-motion`) on `Local Monitor` ONLY when a real agent is `ONLINE`.
- **Sidebar Footer Status Card**: Compact single-row status readout showing Real Agent state (`1 Online` or `Offline`) + collapse toggle (`Ctrl+\` shortcut).
- **Demo Sandbox Adaptation (`DEC-003`)**: In Demo Sandbox mode, `Local Monitor` remains visible in navigation so judges can inspect its honest `No Local Agent Connected — Demo Sandbox` explanation and Windows setup docs, while operator-only controls (Enroll Agent, Revoke Token, System Mutations) display clear `Operator Login Required` locks (`403` enforced server-side).

### 2.2 Top Utility Bar (`52px` desktop / `56px` mobile)
Left-to-right fixed slots:
1. **Mobile Menu Button (`< 1024px` only)**: Opens `280px` slide-over drawer (`44×44px` touch target).
2. **Breadcrumbs**: Group / Current Module / Optional Entity (e.g., `Intelligence / PhantomAI / INC-8421`). Truncates gracefully to current screen title on mobile.
3. **Global Environment Scope Switcher (`FR-003`)**: Segmented control (`Split View` | `Real` | `Simulated`) on cross-environment pages (`Overview`, `Device Center`, `PhantomTrace`, `PhantomDetect`, `History`, `Analytics`). On single-environment pages (`Local Monitor` = locked `REAL AGENT`, `PhantomSim` = locked `SIMULATED`), displays a locked provenance pill so users never misinterpret scope.
4. **Global System Status Chip**: Compact interactive popover showing:
   - Real-time Transport: `Live · WS` (green dot) or `Live · HTTP Sync` (blue dot — calm normal state on Embarko per `DEC-002`).
   - AI Engine State: `Gemini Ready` or `Deterministic Mode` (neutral/amber info chip — never red alarm!).
5. **Notification Center (`Bell`)**: Opens a `360px` popover listing recent high/critical anomalies, agent offline transitions, and completed diagnostic reports, each explicitly tagged `REAL AGENT` or `SIMULATED` with 1-click navigation.
6. **User / Demo Menu**:
   - Operator: Display name, role (`Admin`/`Operator`), link to `Settings`, `Sign Out`.
   - Demo Sandbox: `Demo Sandbox` amber badge, session expiry countdown, `Switch to Operator Login`, `Reset Demo Session`.

### 2.3 Page Header & Contextual Actions Pattern
Every screen starts with an identical predictable header zone (`max-height ~72px`):
- **Left**: `H1` (`Space Grotesk 22px`) + inline Provenance Badge + 1-line technical subtitle (entity ID, last updated timestamp, or active window).
- **Right**: At most **1 Primary Action button** (`--accent-primary`) and **1–2 Secondary Actions** (ghost/outline buttons or time-range select). Secondary controls collapse into a `MoreHorizontal` overflow menu on mobile (`< 640px`).

### 2.4 Mobile Navigation Strategy (`< 1024px`)
- **Bottom Quick Navigation Bar (`56px`, `< 768px` only)**: 4 highest-frequency mobile destinations + `More` drawer trigger (`Overview`, `PhantomSim`, `PhantomDetect`, `PhantomAI`, `Menu`), each `>= 48×48px` touch zone.
- **Full Navigation Drawer (`280px` slide-over)**: Exposes all 10 modules in the exact 4 groups, plus Environment Switcher and Global Status strip.

---

## 3. Strict Visual Non-Mixing Rules (`FR-001`, `DEC-006`)

To guarantee zero visual ambiguity between real local measurements and virtual simulations:
1. **No Combined KPI Averages**: Overview Dashboard NEVER averages a real laptop's 18 ms RTT with a simulated workstation's 196 ms RTT. They occupy structurally separated zones with distinct headers and badges.
2. **Scoped Tables & Charts**: Every table listing entities or incidents includes an explicit `Source` column rendering `REAL AGENT` (Emerald) or `SIMULATED` (Violet). Analytics charts require selecting either `REAL_AGENT` or `SIMULATED_ENGINE` via a top segmented tab—never plotting both on one chart axis.
3. **Top Accent Rail on Simulated Workbenches**: Active `PhantomSim` views and simulated `PhantomAI` investigations display a subtle `2px` Violet (`#8B5CF6`) top border along their workspace container so provenance remains unmistakable even while scrolling deeply down the page.
4. **Demo Sandbox Guardrail**: Whenever `session_mode === "DEMO_SANDBOX"`, the `32px` Amber top strip persists across every route (`Demo Sandbox · Simulated Network & PhantomAI Only · Real Agent Controls Locked`).

---

## 4. Cross-Module Drill-Down Map

| Origin Module | Trigger Action | Destination Module & Preserved Context |
| :--- | :--- | :--- |
| **Overview Dashboard** | Click Real Agent status card | `Local Monitor` pre-selected to that `agent_id` |
| **Overview Dashboard** | Click active simulation card | `PhantomSim` attached to that `session_id` |
| **Overview Dashboard** | Click alert in Recent Activity | `PhantomDetect` or `PhantomAI` pre-selected to `anomaly_id` / `incident_id` |
| **Local Monitor** | Click "Inspect Path & DNS" | `PhantomTrace` scoped to `device_id` (`REAL_AGENT`) |
| **Device Center** | Click "Open Live Console" (real) or "View in Topology" (sim) | `Local Monitor` or `PhantomSim` focused on node |
| **PhantomSim** | Click "Trace Route" on a virtual endpoint | `PhantomTrace` scoped to virtual `device_id` (`SIMULATED_ENGINE`) |
| **PhantomSim** | Click "Diagnose Active Faults" or anomaly banner | `PhantomAI` triggering `/api/v1/diagnostics/investigate` for `session_id` |
| **PhantomDetect** | Click "Investigate with PhantomAI" on an anomaly | `PhantomAI` loaded with full `DiagnosticEvidenceBundle` |
| **PhantomAI** | Click "Export Report" | `Analytics & Reports` report preview/download modal (`.md` / `.json` / print-PDF) |
| **Diagnostic History** | Select 2 incidents → "Compare" | Side-by-side comparison view inside `Diagnostic History` |
