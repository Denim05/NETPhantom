# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 01 — Overview Spatial Experience Specification

- **Document ID:** `NP-M642-01`
- **Milestone:** `6.4.2` — Orbital Command Chamber (`/` Overview Route)
- **Visual Direction:** `PHANTOM GLASS — ORBIT SPATIAL INTELLIGENCE`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Approved Architecture Dependencies:** Phase 6.4.0 (`ADR-032`–`ADR-039`), Milestone 6.4.2 Architectural Decisions (`ADR-040`–`ADR-043`, **APPROVED**), Milestone 6.4.1 Spatial Foundation (`SpatialEnvironmentShell`, `SpatialContextManager`, `Css3DSpatialFallback`, `SpatialBottomSheet`, `DiagnosticSignalOverlay`, `hardware-library.tsx`, `frontend/src/components/icons/netphantom-icons.tsx`, `gpu-metrics.ts`), Phase 6.3.1 Intelligence & Diagnostics APIs (`21599ac`).
- **Governance Notice:** Documentation-only planning package. Zero frontend, backend, database, or dependency modifications have been made; zero runtime verification is claimed.

---

## 1. Product Purpose & Spatial Command Center Thesis

The **Orbital Command Chamber** (`/`) is NetPhantom's primary command environment—the first operational view an operator, administrator, or Demo Sandbox evaluator enters after authentication.

It replaces the current Phase 3–5 2D card grid in `frontend/src/pages/OverviewPage.tsx` (which currently renders two stacked 2D cards, an empty `data={[]}` chart placeholder for `REAL_AGENT`, and a static Phase 4–6 placeholder box for active anomalies/incidents) with a **living, physically grounded 3D architectural command floor** integrated with restrained Phantom Glass spatial HUD layers and crisp, opaque analytical DOM wells.

### 1.1 Architectural Paradigm (What This Is — and Is NOT)

| Design Attribute | Rejected Anti-Pattern | Orbital Command Chamber Standard |
| :--- | :--- | :--- |
| **Primary Canvas** | Flat scrolling page of SaaS KPI cards with a decorative spinning 3D globe or router card tucked in a corner. | Full-workspace (`calc(100dvh - 52px - H_demo)` on desktop `>= 1024px`; `calc(100dvh - 56px - H_demo)` on tablet `768–1023px`; `calc(100dvh - 56px - H_demo - 56px - safe-area)` on mobile `< 768px`, where `H_demo = 32px` in Demo Sandbox else `0px`) **3D architectural command floor** (`Plane 0`) where every physical structure, orbital ring, hardware chassis, conduit, and floor signal halo encodes live PostgreSQL-backed telemetry or diagnostic state. |
| **Provenance Integrity (`ADR-041`)** | Blending real local host metrics and virtual simulation metrics into one combined "Global Health 94%" ring. | **Twin-Wing Meridian Architecture:** A physical brushed-obsidian provenance divider bisects the command chamber into the **Emerald Real Local Wing (`REAL_AGENT`)** on the left and the **Electric-Violet Simulated Lab Wing (`SIMULATED_ENGINE`)** on the right. Health rings, KPIs, hardware, and threat overlays NEVER blend across provenance boundaries (`DEC-006`). |
| **Lighting & Atmosphere** | Glowing cyberpunk neon grids, heavy `UnrealBloomPass`, frosted cards stacked 5 layers deep. | Calibrated `hardware_studio` PBR lighting (`ACESFilmicToneMapping`, zero default post-processing bloom per `ADR-036`), dark matte architectural slate floor (`#060911` void), anodized obsidian/titanium hardware, recessed 2–4 mm state diodes, and directional specular glass rims. |
| **Analytical Legibility** | Putting dense tables, latency curves, or timestamps inside tiny blurred 3D billboards. | **Five-Plane Z-Depth Model:** 3D hardware and spatial relationships live on `Plane 0`; floating Glass L1/L2 chrome frames `Plane 2`; dense telemetry charts, incident rows, and activity timelines sit inside crisp **opaque `#0E1525` Plane 3 DOM wells** (`>= 15.8:1` primary text contrast). |
| **Epistemic Honesty (`ADR-043`)** | Fabricating "99.98% uptime", pulsing green LEDs when offline, presenting a heuristic score as a calibrated probability, or inventing an observed upstream Cloud Gateway on a Windows machine. | Offline/empty zones render unlit slate `#334155` diodes, `UNMEASURED` / `NO ACTIVE AGENT` states, deterministic readiness scores explicitly labeled as **Deterministic Readiness (0–100) — NOT SLA uptime and NOT a calibrated probability**, and honest `REAL_AGENT` 4-hop topology (`local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target` with explicit translucent probe-boundary markers). |

---

## 2. Spatial Zoning & Five-Plane Composition

```mermaid
flowchart TB
    subgraph P0["Plane 0 (z-0): Full-Workspace 3D Orbital Command Chamber (or CSS 3D Fallback)"]
        direction LR
        RW["Left Wing: REAL_AGENT Bay\n- Central Real Core Half-Arc (Deterministic Readiness)\n- Local Host (NP-3D-WS-01) + Gateway (NP-3D-GW-01)\n- Translucent Probe-Boundary Markers (DNS / WAN / Target)\n- Real DiagnosticSignalOverlay (Blind, ADR-012)\n- Demo Sandbox: Frosted Amber Isolation Barrier"]
        MER["Obsidian Provenance Meridian\n(Zero-Blend Structural Divider\n+ System Status Bridge)"]
        SW["Right Wing: SIMULATED_ENGINE Bay\n- Central Simulated Core Half-Arc (Deterministic Readiness)\n- Active Virtual Fleet Orbit (<= 12 Desktop / <= 6 Mobile, ADR-042)\n- Simulated Bezier Conduits\n- Simulated DiagnosticSignalOverlay (Blind, ADR-012)"]
        RW --- MER --- SW
    end

    P1["Plane 1 (z-10, pointer-events-none): Radial Edge Legibility Vignette"]
    P2["Plane 2 (z-20): Floating Glass L2 Spatial Chrome\n- Top Command Strip (Time Window, CAM-01..04 + Reset View, Enroll Agent)\n- Twin Wing Readiness Capsules (Orbit RadialHealthGauge — Real & Simulated)\n- Right Contextual GlassInspector (Selected Device / Probe / Incident / Subsystem)"]
    P3["Plane 3 (z-20, Solid #0E1525 Wells inside Lower Command Dock)\n- Tabbed Analytical Dock: Live Telemetry Trends | Active Incidents & Anomalies | Activity Timeline"]
    P4["Plane 4 (z-40/50): Glass L3 Overlays\n- EnrollAgentDialog Modal | Mobile SpatialBottomSheet (peek / half / expanded)"]

    P0 --> P1 --> P2 --> P3 --> P4
```

---

## 3. Mapping the Nine Core Functional Components

Every required component in the Orbital Command Chamber has an explicit spatial embodiment, functional purpose, and live committed backend data contract (all fields verified against `frontend/src/lib/types.ts` and `frontend/src/lib/api-client.ts`):

| # | Core Component | Spatial Embodiment (Plane 0 + HUD) | Functional Purpose | Verified Committed Data Source |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Central Network Core** | Sculpted obsidian-and-smoked-glass central plinth bisected by the Provenance Meridian (`ADR-041`), supporting two strictly independent hemisphere indicators (Real Core & Simulated Core). | Anchors the command floor; provides instant peripheral read on whether Real monitoring and Simulated lab are active, degraded, offline, or locked. | `GET /api/v1/telemetry/overview` (`real.status`, `simulated.status`) |
| 2 | **Infrastructure Orbit** | Precision concentric recessed metallic floor tracks (`r = 1.8u` / `3.4u` Real; `r = 2.0u` / `3.6u` Simulated) around each wing core, positioning infrastructure devices by architectural tier (Core/Gateway inner ring → Compute/Endpoints outer arc). | Organizes real and simulated infrastructure spatially by topological role rather than arbitrary grid placement. | `GET /api/v1/agents`, `GET /api/v1/devices?source_type=*`, `GET /api/v1/simulations/networks`, `GET /api/v1/simulations/networks/{network_id}` |
| 3 | **Network Health Ring** | Twin physical recessed beveled arcs embedded in the command plinth (`Real Readiness Arc` emerald/amber/crimson/slate; `Simulated Readiness Arc` violet/amber/crimson/slate) paired with top-corner Orbit `RadialHealthGauge` DOM meters (`role="meter"`). | Communicates **Deterministic Readiness (0–100)** per provenance without ever blending Real and Simulated health, and without misrepresenting the heuristic as SLA uptime or calibrated probability. | Real: committed `computeDeterministicReadiness()` (`orbit-telemetry.tsx`) using `agents` + latest `REAL_AGENT` `TelemetrySeriesPoint`; Sim: `computeSimulatedReadiness()` using `overview.simulated` + blind active `SIMULATED_ENGINE` anomalies/incidents (exact formulas in Doc `05` §3) |
| 4 | **Live Telemetry Layer** | Compact wing-bound numeric HUD capsules (Avg Latency, Jitter, Packet Loss, Throughput RX/TX, Authentic Availability/Freshness) + Plane 3 solid Recharts trend dock (`TelemetryChartFrame`, `connectNulls={false}`). | Surfaces exact tabular-numeral measurements (`JetBrains Mono`) for latency, jitter, packet loss, throughput, and real agent/session availability without inventing synthetic uptime percentages (`ADR-043`). | `GET /api/v1/telemetry/overview`, `GET /api/v1/telemetry/series?source_type=*&window=*`, `GET /api/v1/agents`, `GET /api/v1/simulations/sessions` |
| 5 | **Threat Intelligence Layer** | Blind 3D `DiagnosticSignalOverlay` floor propagation halos (severity-coded `LOW`/`MEDIUM`/`HIGH`/`CRITICAL` hues) around affected hardware nodes + Threat Pulse count in Command Strip & Dock. | Highlights active statistical/ML anomalies detected by PhantomDetect on their exact spatial hardware nodes (`ADR-012` blind — zero `FaultScenario` inputs). | `GET /api/v1/diagnostics/anomalies?source_type=*` (client-filtered to active `OPEN` / `INVESTIGATING` statuses) |
| 6 | **Incident Focus** | Elevated crimson/amber vertical root-beacon pin (`DiagnosticSignalOverlay` `isSuspectedRoot=true`) on the incident's mapped `primary_device_id` (and refined by on-demand `blast_radius.suspected_root_entity` when inspected) + Incident Focus Dock list; selecting an incident transitions smoothly to `CAM-05` and opens contextual `GlassInspector` with 1-click deep link to `/ai?incident=<id>`. | Bridges high-level command situational awareness directly into PhantomAI root-cause forensics. | `GET /api/v1/diagnostics/incidents?source_type=*&limit=10` (`IncidentSummaryResponse`) + on-demand `GET /api/v1/diagnostics/incidents/{incident_id}` (`IncidentDetailResponse`) on selection |
| 7 | **Device Cluster** | Interactive 3D PBR hardware models (`HardwareModelMesh` with `detailLevel="high" | "mobile-lod"`) arranged along each wing's Infrastructure Orbit (`NP-3D-WS-01` + `NP-3D-GW-01` + translucent `ProbeBoundaryMarker` nodes in Real wing; representative virtual fleet capped at `<= 12` desktop / `<= 6` mobile per `ADR-042`, with full roster in inspector/Bottom Sheet/PhantomSim). | Gives operators physical recognition of real Windows host/gateway hardware versus virtual fleet assets, clickable to inspect OS, IP, model code, and status. | `GET /api/v1/agents`, `GET /api/v1/devices?source_type=*`, `GET /api/v1/simulations/networks/{network_id}`, `GET /api/v1/simulations/sessions` |
| 8 | **Network Activity Timeline** | Collapsible Plane 3 solid Activity Timeline inside the Lower Command Dock + subtle single-frame provenance pulse on the meridian when a fresh cursor event arrives via Embarko HTTP polling. | Chronological operational stream of real agent heartbeats/status changes, simulation session events, and new anomalies/incidents. | `useUiStore.notifications` (fed by actor-scoped `GET /api/v1/realtime/poll`) + recent `detected_at` / `opened_at` diagnostic timestamps |
| 9 | **System Status Layer** | Rear architectural **Runtime Status Bridge** at the north end of the Provenance Meridian with three restrained micro-diodes (PostgreSQL 16 DB, Embarko HTTP Polling Transport, Intelligence Engine Mode: Gemini vs. Deterministic) synced to a compact status strip. | Gives continuous verification that backend DB, polling transport, and AI engine are healthy or operating in deterministic offline fallback. | `GET /api/v1/settings/system` (`SystemSettingsResponse`) + `useUiStore.polling` (`PollingStatusState`) |

---

## 4. Operational Modes & Responsive Viewport Choreography

1. **Desktop Split Scope (`>= 1280px`, Default for Operator, Admin, and Demo Sandbox per `UX-DEC-02`):**
   - Full dual-wing Orbital Command Chamber visible simultaneously (`CAM-01`).
   - Workspace height: `calc(100dvh - 52px - H_demo)` (`H_demo = 32px` in Demo Sandbox else `0px`).
   - In **Demo Sandbox**, the Left (`REAL_AGENT`) Wing is physically enclosed behind a translucent frosted-amber glass isolation barrier (`LOCKED IN DEMO SANDBOX`) with dimmed unlit hardware silhouettes, **zero `REAL_AGENT` HTTP requests issued**, and a crisp *"Switch to Operator Login"* action in the Real wing capsule.
2. **Compact Desktop & Tablet (`1024–1279px` & `768–1023px`):**
   - `1024–1279px` (`1024×768` / `1366×768` laptops): Lower Analytical Dock defaults to `compact` height; `GlassInspector` opens only when an entity is selected, preserving `>= 60%` unobstructed central 3D focal area.
   - `768–1023px` (`768×1024` tablet): Workspace height `calc(100dvh - 56px - H_demo)`; `detailLevel="high"`, `DPR [1, 1.5]`, `512²` soft shadow, slide-over `GlassInspector`.
3. **Focused Single-Wing Scope (`real` or `simulated`, via AppShell Environment Switcher or Camera Presets):**
   - Smooth `340 ms` damped camera glide frames exclusively the selected wing (`CAM-02` Real Wing or `CAM-03` Simulated Wing), collapsing the opposing wing's HUD capsule without unmounting or recreating the WebGL context.
4. **Mobile (`360px – 767px`, `ADR-038` — Reconciled with `AppShell` + `SpatialBottomSheet`):**
   - Defaults to single-wing simplified 3D (`detailLevel="mobile-lod"`, `DPR [1, 1.25]`, `frameloop="demand"`, zero shadow map pass; Demo Sandbox defaults to `simulated` per `UX-DEC-02`) paired with Milestone 6.4.1's `SpatialBottomSheet` (`peek / half / expanded`).
   - Available inner shell height after `AppShell`'s `56px` top header, optional `32px` Demo banner, `56px` fixed bottom quick-nav bar, and device safe areas is `H_shell = calc(100dvh - 56px - H_demo - 56px - env(safe-area-inset-top) - env(safe-area-inset-bottom))`.
   - Reconciled 3D stage visibility across `SpatialBottomSheet`'s committed snap heights (exact pixel math and short-viewport/resize rules documented in Doc `04` §4.2):
     - **`peek`** (`clamp(148px, 24vh, 220px)`): **~71–72%** of `H_shell` (`464–529px` on `360×800` / `390×844`) remains interactive 3D stage.
     - **`half`** (`clamp(280px, 52vh, 540px)`): **~37–40%** of `H_shell` (`240–293px` on `360×800` / `390×844`) remains interactive 3D stage; on short viewports (`innerHeight < 700px`), `OverviewPage` initializes `defaultSnap="peek"` so the 3D stage remains comfortably interactive on first load.
     - **`expanded`** (`fixed inset-x-0 bottom-0 z-40`, `clamp(420px, 86vh, 92vh)`): overlays above the `z-30` mobile nav bar with full WCAG 2.2 modal isolation (`inert` + `aria-hidden="true"` + focus trap) and **automatically pauses 3D rendering (`frameloop="never"`)**.
5. **Honest Empty, Offline, Loading & Error States:**
   - **Loading:** Neutral obsidian spatial chamber with subtle radial floor grid and skeleton HUD wells (`aria-busy="true"`).
   - **No Active Agent (`REAL_AGENT`):** Unlit `#334155` gateway/workstation diodes, unlit Real Readiness Ring, `NO ACTIVE AGENT` / `UNMEASURED` (`score: null`), and primary `Enroll Windows Agent` CTA (for authorized operators).
   - **No Active Simulation (`SIMULATED_ENGINE`):** Standby fleet silhouette plinths with unlit diodes, `NO ACTIVE SIMULATION` / `UNMEASURED` (`score: null`), and `Open PhantomSim` CTA.
   - **API Error / Unreachable:** Preserves the calm chamber frame with a non-blocking Plane 2 `ErrorPanel` (displaying `ApiError.message`, `requestId`, and `Retry`) without crashing the 3D scene.
