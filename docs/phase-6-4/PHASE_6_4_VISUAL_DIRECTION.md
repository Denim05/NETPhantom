# NetPhantom — Phase 6.4 Visual Direction & Full 3D Environments
## Phantom Glass: Orbit Spatial Intelligence — Full 3D Spatial Application

- **Document ID:** `NP-P64-02` *(Revised for Full 3D Spatial Vision)*
- **Canonical Identity:** **NETPHANTOM — PHANTOM GLASS: ORBIT SPATIAL INTELLIGENCE**
- **Product Paradigm:** **Full 3D Spatial Application** — NOT a conventional 2D dashboard with occasional 3D widgets.

---

## 1. Full 3D Spatial Interface vs. Conventional 2D Dashboard with 3D Widgets

To eliminate architectural ambiguity across design and engineering, the following contrast is binding:

| Dimension | Conventional 2D Dashboard + 3D Widgets *(REJECTED)* | NetPhantom Full 3D Spatial Application *(MANDATORY)* |
| :--- | :--- | :--- |
| **Primary Viewport Canvas** | Flat scrolling page of stacked 2D cards with a boxed 3D canvas tucked inside one card. | **Persistent full-viewport 3D spatial environment** (unique per module) acting as the living spatial stage behind and around floating glass/solid operational HUD layers. |
| **Module Coverage** | 3D only on Local Monitor & PhantomSim; Overview, Detect, History, Devices, Settings remain flat 2D grids. | **All 8 primary modules** (`/`, `/detect`, `/ai`, `/history`, `/sim`, `/local-monitor`, `/devices`, `/settings`) inhabit distinct, purposeful 3D spatial environments sharing one coherent industrial design language. |
| **UI Integration** | Controls sit outside and separate from the 3D scene in standard admin sidebars and boxes. | Navigation, camera controls, inspectors, charts, and diagnostic evidence float with physical depth, perspective framing, specular glass edges, and synchronized 3D camera/focus coupling. |
| **Mobile Experience** | Reverts to a flat 2D admin table/list dashboard. | Preserves the **spatial identity** with touch-optimized simplified 3D LOD scenes + spatial glass bottom sheets (and CSS 3D perspective layered surfaces if WebGL is unavailable). |
| **Visual Discipline** | Either boring flat boxes OR loud neon cyberpunk clutter. | Restrained obsidian & midnight navy lighting, physically believable industrial hardware materials, crisp DOM-rendered typography/tables for Tier 1 evidence, zero fake data or neon bloom. |

---

## 2. Core Visual Language Principles

1. **Cohesive Spatial Architecture, Distinct Module Atmospheres:** Every module shares NetPhantom's obsidian studio materials, typography, and semantic color tokens, yet each module has its own **purpose-built 3D spatial environment and camera choreography** — never one generic rotating background pasted behind every screen.
2. **Crisp DOM Legibility Over 3D Depth:** Long text, Tier 1 Observed Evidence tables, Recharts curves, and interactive forms always render in accessible DOM layers styled as floating spatial panels (`Glass Level 1/2` chrome framing high-contrast solid `#0E1525` data wells) so 3D depth enhances comprehension without ever compromising readability.
3. **Earned Semantic Lighting:**
   - **Real Local (`REAL_AGENT`):** Emerald (`#10B981`) rim/seal & authentic hardware LEDs (unlit slate `#334155` when offline).
   - **Simulated Lab (`SIMULATED_ENGINE`):** Electric Violet (`#8B5CF6`) rim/seal & `[SIMULATED]` indicator.
   - **Demo Sandbox (`DEMO_SANDBOX`):** Amber (`#F59E0B`) boundary & locked real-agent spatial bay.
   - **Critical Diagnostics:** Crimson (`#EF4444`) floor halos & root-cause beacons strictly driven by `/api/v1/diagnostics/*`.

---

## 3. All 8 Module-Specific 3D Spatial Environments (Visual Direction References)

### Environment 1 — 3D Overview Command Environment (`/`) — *Orbital Command Chamber*
- **3D Scene Composition:** A wide, architectural dual-bay command floor (`min-h-[calc(100vh-4rem)]` full spatial canvas). Left bay stages the **Real Local Host & Gateway Pair** (`NP-3D-WS-01` local host + `NP-3D-GW-01` local gateway + translucent boundary markers for `dns_resolver` / `upstream_wan` probe reachability — never fabricating an observed Cloud Gateway appliance; dimmed & unlit when offline or sealed behind frosted amber lock-glass in Demo Sandbox). Right bay stages a compact **Simulated Fleet Horizon** (clustered `NP-3D-RACK-01`, `NP-3D-RTR-01`, `NP-3D-SW-01`, and optional `NP-3D-CGW-01` reflecting real `/api/v1/simulations/sessions` count).
- **Lighting & Materials:** Balanced `hardware_studio` key light with subtle emerald key rim over the Real wing and violet rim over the Simulated wing, reflected softly on a dark brushed-slate floor (`roughness 0.52`).
- **Spatial HUD Integration:** Top-left & top-right floating `Glass Level 2` Command Capsules housing Orbit `RadialHealthGauge` and live telemetry KPIs; lower floating **Dock Deck** containing the crisp Active Incidents feed (`/api/v1/diagnostics/incidents`) and Anomaly Pulse (`/api/v1/diagnostics/anomalies`) — clicking any incident smoothly pans the 3D camera toward its provenance bay before navigating to `/ai?incident=<id>`.

### Environment 2 — 3D PhantomDetect Investigation Environment (`/detect`) — *Signal Telemetry Chamber*
- **3D Scene Composition:** Dark forensic bay featuring a **3D Radial Anomaly Horizon**: affected devices from `/api/v1/diagnostics/anomalies` appear as PBR hardware silhouettes positioned along calibrated concentric sigma rings (`2σ`, `3σ`, `5σ+`), with vertical signal telemetry pillars whose height and amber/crimson indicator band directly encode real persisted `anomaly_score` and `severity`. When zero anomalies exist, the bay shows a calm flat calibrated baseline horizon (`N >= 20` cold-start rings).
- **Lighting & Materials:** `neutral_inspection` overhead studio light with crisp rim highlights on anomalous hardware silhouettes and matte dark radial calibration tracks on the floor.
- **Spatial HUD Integration:** Top floating Detection Ribbon (`Glass L2`), left-docked paginated **Anomaly Ledger** (solid inner table + severity timeline Recharts frame), and right-docked **Baseline vs. Observed Sigma Inspector** (`GlassInspector` replacing raw JSON with horizontal deviation bars). Selecting a row smoothly orbits the 3D camera onto that anomalous device pillar.

### Environment 3 — 3D PhantomAI Diagnostic Laboratory (`/ai`) — *Forensic Blast-Radius Lab*
- **3D Scene Composition:** Cinematic `diagnostic_focus` investigation chamber occupying the primary spatial field.
  - For `SIMULATED_ENGINE` incidents: loads the interactive 3D topology of the incident's network, automatically framing `blast_radius.suspected_root_entity` with a recessed crimson/amber floor propagation ring, vertical `ROOT` telemetry pin, elevated `affected_link_ids` Bezier conduits, and softly dimmed unaffected nodes (`opacity 0.38`).
  - For `REAL_AGENT` incidents: stages the canonical **4-Hop Local Host Diagnostic Chain** defined in `correlator.py` (`local_nic` [`NP-3D-WS-01`] -> `default_gateway` [`NP-3D-GW-01`] -> `{dns_resolver, upstream_wan}` -> `external_target`). Directly observed hops (`local_nic`, `default_gateway`) render as solid PBR hardware, while `dns_resolver`, `upstream_wan`, and `external_target` render as **explicitly labeled Inferred / Probe-Boundary nodes** (translucent smoked-glass boundary markers) so NetPhantom never claims to observe or own upstream ISP/cloud infrastructure.
- **Spatial HUD Integration:** Floating 5-Tier Epistemic spatial layers orbiting the focal 3D stage:
  - Top floating **Verdict & Uncalibrated Evidence-Strength Capsule** (`Glass L2`, permanent `ADR-031` disclosure + workflow actions).
  - Right floating **Tier 4 Grounded Synthesis & Scoped Q&A Drawer** (`Glass L1`, clickable `[EV-xxxx]` pills that focus the 3D node AND highlight the matching row in Tier 1).
  - Bottom-left docked **Tier 1 Observed Evidence Solid Dock** + **Tier 2 Linked Anomalies** + **Tier 5 Read-Only Safety Rail**.

### Environment 4 — 3D Diagnostic History Environment (`/history`) — *Chronological Forensic Vault*
- **3D Scene Composition:** A recessed perspective **3D Temporal Corridor** where persisted incidents from `/api/v1/diagnostics/incidents` are rendered as precision vertical obsidian-and-glass timeline monoliths arrayed along a receding depth axis (chronological order, subtle emerald/violet provenance edge rails, severity diode on top cap). Clicking or hovering any monolith glides the camera smoothly down the corridor to bring that incident's evidence slab into focal foreground.
- **Lighting & Materials:** Cool gallery-style `technical_rim` overhead light strips creating gentle depth fog (`#060911`) down the timeline horizon.
- **Spatial HUD Integration:** Top floating Archive Filter Bar (search, provenance, status, severity), docked foreground **Paginated Forensic Ledger** (solid `#0E1525` surface), and slide-over **Quick Evidence Preview Drawer** with 1-click transition into the PhantomAI 3D Lab.

### Environment 5 — 3D PhantomSim Network World (`/sim`) — *Enterprise Spatial Topology Arena*
- **3D Scene Composition:** Preserves and elevates the full interactive 3D hardware floor (`<= 50` PBR nodes, `<= 100` curved Bezier traffic conduits, `Edit Mode` drag/add/connect, 6 camera presets) now enhanced with the strictly blind `DiagnosticSignalOverlay` (driven exclusively by `/api/v1/diagnostics/*` — zero `FaultScenario` leakage per `ADR-012`) and a floating 1-click **"Open Active Incident in PhantomAI"** spatial pill.

### Environment 6 — 3D Local Monitor Environment (`/local-monitor`) — *Flagship Hardware Studio*
- **3D Scene Composition:** Intimate macro-inspection plinth staging the monitored Windows machine's authentic 3D PBR hardware (`NP-3D-GW-01` / `NP-3D-WS-01`) with `CAM-01..CAM-04` optical camera presets (zero label wrap), real-time state-bound LEDs (`ONLINE` emerald, `OFFLINE` unlit slate `#334155`), and interactive hardware callouts (`WAN`, `LAN`, `SEC`) flanked by the floating Orbit Diagnostic Rail (`RadialHealthGauge`, live gateway/DNS/ICMP telemetry, and active `REAL_AGENT` incidents).

### Environment 7 — 3D Device Center (`/devices`) — *Hardware Showroom & Fleet Bay*
- **3D Scene Composition:** A precision **3D Hardware Inspection Bay** featuring a rotating studio pedestal (demand-driven orbit) showcasing the selected real enrolled device or simulated virtual hardware asset (`NP-3D-GW-01` through `NP-3D-IOT-01`, plus `NP-3D-CGW-01` for simulated/virtual edge nodes) alongside subtle background silhouette pedestals of adjacent fleet devices.
- **Spatial HUD Integration:** Left floating Provenance-Segmented Fleet Roster (`REAL_AGENT` vs. `SIMULATED_ENGINE`, Demo Sandbox locked to simulated), right floating `GlassInspector` showing OS/IP, model code (`NP-1U-SW24`), live health status, recent anomalies, and 1-click jump to Local Monitor or PhantomSim.

### Environment 8 — 3D Settings Environment (`/settings`) — *System Control & Calibration Chamber*
- **3D Scene Composition:** Calm, architectural dark-glass control chamber housing a **3D System Runtime Core Assembly** — three precision stacked anodized hardware modules representing NetPhantom's verified runtime subsystems: (1) **PostgreSQL 16 Data Core** (emerald diode when connected), (2) **Embarko HTTP Polling Transport Module** (electric blue indicator), and (3) **Intelligence Engine Core** (violet indicator when Gemini configured, warm amber indicator in Deterministic Mode).
- **Spatial HUD Integration:** Floating layered spatial preference panels (`Glass L2` framing solid form controls) for Appearance/Motion/Transparency, Detection Sensitivity, System Runtime Telemetry (read-only), and Admin Security Audit Logs (`GET /api/v1/audit-logs`).

### Environment 9 (Cross-Cutting) — Mobile Spatial Experience (`<768px`)
- **Scene Composition:** Full-bleed top/background **Simplified 3D Spatial Viewport** (touch-orbitable low-poly LOD hardware/corridor/chain, capped DPR `1.0–1.25`, demand-driven rendering) seamlessly paired with a draggable **Spatial Glass Bottom Sheet** (`peek / half / expanded` snap states) housing crisp tabular telemetry, filters, and controls.
- **Non-WebGL Spatial Fallback:** When a mobile browser lacks WebGL or loses context, renders a **CSS 3D Perspective Layered Stage** (`perspective(1000px)`, subtle `rotateX/translateZ` hardware plinth cards + precision SVG hardware schematics) — preserving NetPhantom's spatial depth without ever reverting to a generic flat 2D admin table.
