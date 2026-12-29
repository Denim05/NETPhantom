# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 01 — Product Experience & Visual Composition Specification

- **Document ID:** `NP-M643-01`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Route:** `/detect` (`PhantomDetectPage` ONLY)
- **Product Identity:** **NETPHANTOM — PHANTOM GLASS: ORBIT SPATIAL INTELLIGENCE**
- **Baseline:** Git `HEAD` `21599acfb27cc4e024c172916643dca3fdf8a445` (`21599ac`), accepted Milestones `6.4.1` (Spatial Foundation) and `6.4.2` (Orbital Command Chamber)
- **Approved Governance:** `ADR-001` through `ADR-047` (`ADR-044` through `ADR-047` formally **APPROVED**).

---

## 1. Product Purpose & Spatial Differentiation

**PhantomDetect (`/detect`)** is NetPhantom's **Layer 1 Anomaly Detection & Signal Forensics Environment**. Where Milestone 6.4.2's **Orbital Command Chamber (`/`)** provides a Twin-Wing Meridian executive overview of network readiness across Real and Simulated environments, PhantomDetect places the operator directly inside a **Concentric Signal Telemetry Chamber** built to expose subtle statistical deviations, hard-failure threshold breaches, multi-tier detector agreement, and historical signal behavior in real time.

### Core Design Principles
1. **Genuine Spatial Environment — Not a 2D Table with 3D Decoration:** The 3D Polar Telemetry Well occupies the primary viewport (`100%` of the route stage), using radial severity horizons, vertical anomaly score pillars, physical hardware silhouettes, and a rear 3D telemetry waveform ribbon to communicate network signal state at a glance.
2. **Information-Driven Geometry Only:** Every 3D element maps deterministically to a persisted backend field (`severity`, `anomaly_score`, `detector_method`, `status`, `source_type`, `device_id`, `detected_at`, and `TelemetrySeriesPoint` values). Zero decorative particle storms, zero arbitrary waveforms, and zero default post-processing bloom (`ADR-036`).
3. **Unbreakable Provenance Separation (`DEC-006`, `ADR-044`):** `REAL_AGENT` and `SIMULATED_ENGINE` anomalies never occupy the same physical sector, never blend into a combined score, and never share a single waveform ribbon.
4. **Epistemic Precision (`ADR-012`, `ADR-031`, `ADR-035`, `ADR-045`):**
   - Layer 1 `anomaly_score` (`0.00–1.00`) is explicitly labeled as a **Detector Anomaly Score** — never as calibrated failure probability or SLA downtime.
   - Per-feature MAD deviation scores (`σ`) and baseline sample counts (`sample_count`, `cold_start_active`) are displayed **only** when loaded from `GET /api/v1/diagnostics/anomalies/{id}` (never fabricated for unselected list items).
   - Zero simulation ground truth (`FaultScenario`, `fault_handle_id`, `fault_type`) ever enters the Signal Telemetry Chamber.

---

## 2. Visual Concept — The Concentric Signal Telemetry Chamber

```mermaid
flowchart TD
    subgraph Chamber["Signal Telemetry Chamber (Plane 1: 3D PBR Spatial World)"]
        North["North 3-Tier Detection Monument\n(Tier A: RULE_THRESHOLD | Tier B: ZSCORE_FALLBACK | Tier C: ISOLATION_FOREST)"]
        Divider["North-South Obsidian Provenance Meridian (X = 0)"]
        West["West Hemisphere (X < 0 · Emerald #10B981)\nREAL_AGENT Signals & Canonical 4-Hop Chain\n(Frosted Amber Lock Barrier in Demo Sandbox)"]
        East["East Hemisphere (X > 0 · Electric Violet #8B5CF6)\nSIMULATED_ENGINE Signals & Topology Conduits"]
        Well["Concentric Severity & Anomaly-Intensity Horizons\nOuter R=5.25u (Baseline/LOW) -> R=3.85u (MEDIUM) -> R=2.50u (HIGH) -> Core R=1.25u (CRITICAL)"]
        Ribbon["Rear 3D Signal-Field Waveform Ribbon\n(Driven Strictly by GET /api/v1/telemetry/series + Anomaly Timestamp Needles)"]
        North --- Divider
        West --- Well
        East --- Well
        Well --- Ribbon
    end

    subgraph Plane2["Plane 2: Floating Phantom Glass Chrome (Glass L1/L2)"]
        TopBar["Chamber Header: Camera Presets (1-4 + R) · Provenance/Severity/Status/Tier Filters · TimeWindow · Refresh / Scan"]
        Inspector["Contextual Anomaly Forensic GlassInspector (Opens on Explicit Selection Only)\nObserved vs MAD Baseline · Feature Contributions (sigma) · Linked Incident & ADR-031 Disclosure"]
    end

    subgraph Plane3["Plane 3: Opaque Analytical Dock (#0E1525, WCAG AAA Text)"]
        Tab1["Tab 1: Anomaly Ledger (Server-Paginated Table + Search + Investigate -> /ai)"]
        Tab2["Tab 2: Signal History & Baseline (Separate Real & Simulated Recharts Waveforms)"]
        Tab3["Tab 3: Affected Devices & Clusters (Grouped Rollup + 1-Click 3D Camera Focus)"]
    end

    Chamber --> Plane2
    Chamber --> Plane3
```

### Spatial Communication Mapping
| Network Signal Concept | 3D Spatial Representation | Grounded Backend Field(s) |
| :--- | :--- | :--- |
| **Provenance Isolation** | West Hemisphere (`X < 0`, Emerald `#10B981`) vs. East Hemisphere (`X > 0`, Electric Violet `#8B5CF6`), physically bisected by anodized Obsidian Meridian (`X = 0`). | `AnomalySummaryResponse.source_type`, `DeviceResponse.source_type` |
| **Demo Sandbox Restriction** | Low-profile frosted amber lock perimeter (`#F59E0B`) across West Hemisphere; zero `REAL_AGENT` HTTP requests emitted. | `AuthSessionResponse.session_mode === "DEMO_SANDBOX"` |
| **Severity Escalation** | Concentric radial ring placement: `CRITICAL` on Core Well (`R = 1.25u`), `HIGH` on Inner Ring (`R = 2.50u`), `MEDIUM` on Mid Ring (`R = 3.85u`), `LOW` / Healthy Devices on Outer Horizon (`R = 5.25u`). | `AnomalySummaryResponse.severity` |
| **Anomaly Intensity** | Vertical machined pillar rising above each anomalous device (`height = 0.45u + anomaly_score * 2.15u`), capped cleanly at `2.60u`. | `AnomalySummaryResponse.anomaly_score` (`0.0..1.0`) |
| **Active vs. Recovered State** | `OPEN` / `INVESTIGATING` pillars stand upright at full metallic contrast + optional `DiagnosticSignalOverlay` halo; `RESOLVED` / `DISMISSED` anomalies collapse to recessed translucent `0.18u` floor discs (still selectable for forensics). | `AnomalySummaryResponse.status` |
| **Detector Tier Attribution** | Geometric collar silhouette on each pillar + illuminated vertical blade on North 3-Tier Monument (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`). | `AnomalySummaryResponse.detector_method` |
| **Historical Signal Behaviour** | Rear curved 3D Signal-Field Ribbon plotted strictly from persisted `latency_avg_ms`, `packet_loss_pct`, and `jitter_ms` samples, intersected by vertical needle markers at anomaly `detected_at` timestamps. Flat matte obsidian if `items.length === 0`. | `TelemetrySeriesResponse.items`, `AnomalySummaryResponse.detected_at` |
| **Device & Network Relationships** | Reused PBR hardware models (`NP-3D-*`) anchored on device pedestals; floor conduits show static topology links (`SIMULATED_ENGINE`) or canonical 4-hop local chain with translucent probe-boundary markers (`REAL_AGENT`, `P64-CRIT-01`). Arched correlation arc connects anomalies sharing an `incident_id` upon selection. | `DeviceResponse`, `NetworkDetailResponse.links`, `AnomalySummaryResponse.incident_id` |

---

## 3. Multi-Viewport Spatial Composition

### 3.1 Desktop (`>= 1280px`, Reference `1920×1080` & `1366×768`)
- **Viewport Allocation:** `SpatialEnvironmentShell` fills the full main content height (`calc(100dvh - 56px)` below `AppShell` TopBar).
- **Unobstructed 3D Focal Area:** Minimum `>= 60%` clear spatial center at `1920×1080` (`>= 55%` at `1366×768` with Lower Dock defaulting to `compact` height on `<= 1366px`, mirroring Milestone 6.4.2's verified zero-overlap pattern).
- **Top Spatial Command Bar (Plane 2, Glass L1):**
  - Left: Module title (`PhantomDetect · Signal Telemetry Chamber`), Epistemic Tier 2 badge (`LAYER 1 · MULTI-TIER DETECTION`), active session provenance pill, and `N >= 20` cold-start guard chip.
  - Center: `HardwareCameraControls` (`CAM-01` Chamber, `CAM-02` Critical Core, `CAM-03` Signal Ribbon, `CAM-04` Tier Core) + distinct `Reset (R)` button.
  - Right: `TimeWindow` control (`15m`, `1h`, `6h`, `24h`, `7d` — scopes historical Signal-Field Ribbon & Recharts telemetry), Refresh button, and explicit `"Run Detection Scan"` trigger (permitted for both Operators/Admins and Demo Sandbox viewers strictly against their own validated, provenance-matching accessible session per Document `05` §4).
- **Floating Compact Filter Ribbon (Plane 2, Glass L1):**
  - `SearchInput` (page-scoped client search), Severity `Select`, Status `Select`, Detector Tier `Select` (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`), Provenance `Select` (hidden/locked to `SIMULATED_ENGINE` in Demo Sandbox), and compact counter chips (`Open`, `Critical/High`, `Active Tiers`, `Page Total`).
- **Right Contextual Forensic Inspector (`GlassInspector`, Plane 2, Glass L2, `380px` width):**
  - Mounted **ONLY** when an anomaly, device, or detector tier is explicitly selected (`selection.kind !== "none"`).
  - Contains opaque `#0E1525` Tier 1 Evidence wells for `observed_snapshot`, `baseline_snapshot`, horizontal `σ` deviation bars (`feature_contributions`), linked `Incident` summary with permanent `ADR-031` uncalibrated disclosure, and direct `"Investigate in PhantomAI"` / `"Focus in 3D"` actions.
- **Lower Analytical Dock (Plane 3, Opaque `#0E1525`, `expanded` / `compact` / `collapsed`):**
  - Houses **Anomaly Ledger** (server-paginated table), **Signal History & Baseline** (separate Real/Simulated Recharts waveforms), and **Affected Devices & Clusters**.

### 3.2 Tablet (`768px – 1279px`, Reference `768×1024`)
- Full 3D WebGL Polar Chamber (`lodTier="tablet"`, `dpr=[1, 1.5]`, `512×512` directional shadow map).
- Filter bar wraps cleanly to two compact rows (`scrollWidth <= innerWidth`).
- Lower Analytical Dock defaults to `compact`; selecting an anomaly opens the Forensic Inspector as a right overlay drawer (`340px`, dismissible via `Escape` or Close button) so the 3D well remains legible.

### 3.3 Mobile (`< 768px`, Reference `390×844` & `390×620`, `ADR-038`)
- **Full Spatial Continuity:** Renders touch-optimized simplified 3D Signal Telemetry Chamber (`detailLevel="mobile-lod"`, `dpr=[1, 1.25]`, `castShadow=false`, zero shadow render target, `<= 45` draw calls).
- **Single-Hemisphere Focus:** Renders ONLY the active provenance hemisphere (`SIMULATED_ENGINE` by default in Demo Sandbox; Operator can toggle `Real Local` / `Simulated Lab` via top segmented control) capped at `<= 12` visible anomaly pillars to protect mobile GPU budgets and touch target spacing.
- **Spatial Glass Bottom Sheet (`SpatialBottomSheet`):**
  - `defaultSnap="half"` on `height >= 700px` (`390×844`), `defaultSnap="peek"` on short viewports (`< 700px`, e.g., `390×620`).
  - `expanded` snap enforces modal isolation (`role="dialog"`, `aria-modal="true"`, `Escape -> half`) and automatically pauses WebGL (`frameloop="never"`, `0` idle frames).
  - Houses compact Filter controls, Anomaly Ledger cards, Signal History chart, Affected Devices roster, and inline Anomaly Snapshot Inspector.
- **Safe-Area Clearance:** Positioned cleanly above `AppShell`'s `56px` mobile bottom navigation bar with `env(safe-area-inset-bottom)` clearance (`viewport-fit=cover` already enabled in `frontend/index.html`).

---

## 4. Complete Application State Matrix

| State | 3D Chamber Visual Behaviour | HUD & Analytical Dock Presentation |
| :--- | :--- | :--- |
| **Initial Loading** | Matte obsidian chamber floor, concentric rings, and unlit neutral Tier Monument render immediately (`frameloop="demand"`); zero fake pillars. | Non-blocking skeleton strips inside Lower Dock; `aria-busy="true"` status region; filter controls remain interactive. |
| **Healthy / Zero Anomalies (Active Telemetry)** | Outer horizon displays monitored hardware devices with calm Emerald (Real) or Violet (Simulated) status LEDs; zero anomaly pillars; rear Signal-Field Ribbon renders genuine smooth telemetry contour. | Clean `EmptyState` inside Anomaly Ledger: *"No anomalies detected for active filters"* with live `N >= 20` cold-start explanation and quick links to PhantomSim or Local Monitor. |
| **No Active Agent & No Active Simulation** | Chamber rings rendered in muted obsidian/graphite (`#334155`); Rear Signal-Field Ribbon flat (`UNMEASURED`); zero fabricated devices or waves. | Clear provenance-specific onboarding actions: `"Enroll Windows Agent"` (Operators only, hidden in Demo Sandbox) and `"Launch PhantomSim Scenario"`. |
| **Demo Sandbox Active** | West (`REAL_AGENT`) hemisphere sealed by low-profile frosted amber `DemoSandboxSectorBarrier`; East (`SIMULATED_ENGINE`) hemisphere fully live and interactive. | Top Demo Sandbox banner preserved; Provenance filter locked to `SIMULATED_ENGINE`; zero `REAL_AGENT` HTTP calls emitted. |
| **Active Anomalies (`OPEN` / `INVESTIGATING`)** | Anomalous devices positioned on their severity ring with height-scaled pillars, tier collars, and `DiagnosticSignalOverlay` halos; highest-severity anomaly highlighted cleanly. | Counters update live; Anomaly Ledger sorts newest-first (`detected_at DESC`) with severity badges, provenance tags, and `"Investigate"` triggers. |
| **Recovered / Resolved (`RESOLVED` / `DISMISSED`)** | Pillars drop to recessed translucent `0.18u` floor rings (never visually confused with active critical pillars); selectable for historical forensics when status filter includes `RESOLVED`/`DISMISSED`. | Muted `RESOLVED` / `DISMISSED` status badges in Ledger; inspection still displays persisted `observed_snapshot`, `baseline_snapshot`, and `feature_contributions`. |
| **Partial / Full API Error (`403`, `429`, `5xx`, Network Offline)** | Last successfully loaded chamber state preserved with a calm stale-data indicator; if initial load failed, chamber displays neutral unlit floor rather than crashing. | Localized `role="alert"` error banner with exact HTTP status guidance (`403` permission scope, `429` rate limit with retry-after guidance, `5xx` service unavailable, `request_id` display) and explicit `Retry` button. |
| **Stale Data (`polling.status === "degraded"` or `> 60s` since last sync)** | Subtle amber status diode on Chamber Header (`Stale · Retrying`); 3D scene remains fully navigable for offline inspection of cached snapshots. | Last sync UTC timestamp prominently shown; manual `Refresh` triggers immediate TanStack Query refetch. |
| **WebGL Unavailable / Context Release Failed** | `SpatialEnvironmentShell` activates `DetectCss3DStage` (zero-Three.js CSS 3D Perspective Polar Well) automatically with zero page crash. | Full Plane 2 & Plane 3 functionality preserved identically; fallback badge clearly explains reason (`WebGL unavailable`, `Static mode`, or `Recovery paused`). |
| **Print Stylesheet (`@media print`)** | 3D canvas and interactive glass chrome hidden cleanly (`UX-DEC-03`). | `DetectPrintSummary` renders clean black-on-white tabular summary of active filters, anomaly counters, loaded anomalies, and currently inspected snapshot + `ADR-031` disclosure. |
