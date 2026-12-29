# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 03 — Component & 3D Asset Specification

- **Document ID:** `NP-M642-03`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Asset Policy:** 100% original NetPhantom procedural Three.js PBR assets + Milestone 6.4.1 `frontend/src/components/icons/netphantom-icons.tsx` (18 technical SVGs) + `lucide-react` (`1.5px` stroke). Zero external `.glb` downloads, zero new npm packages, zero emojis.

---

## 1. Planned File & Module Structure (Milestone 6.4.2 Scope Only)

All new Overview spatial modules live under `frontend/src/components/spatial/overview/`. Pure TypeScript modules imported by the HUD or CSS 3D fallback contain **zero** Three.js imports so Rollup cleanly splits all Three.js/R3F scene code into a single lazy chunk (`OverviewCommandScene-*.js <= 16 kB` gzip) without hoisting Three.js into `index-*.js`:

| Planned File | Responsibility | Verified Vite Chunk Placement |
| :--- | :--- | :--- |
| `frontend/src/components/spatial/overview/overview-presets.ts` | Pure TypeScript constants & helpers: canonical camera preset metadata (`CAM-01`..`CAM-05`), `OverviewSelection` discriminated union, and `isEditableOrModalFocus(event)` keyboard guard. **Zero Three.js imports.** | Main app entry (`index-*.js`, `< 1.5 kB` gzip; budgeted inside `<= 130 kB` ceiling) |
| `frontend/src/components/spatial/overview/overview-view-model.ts` | Pure, unit-testable TypeScript selector mapping verified committed API responses (`overview`, `series`, `agents`, `devices`, `simNetworks`, `simNetworkDetail`, `simSessions`, `anomalies`, `incidents`, `selectedIncidentDetail`, `systemSettings`, `polling`, `notifications`) into strictly provenance-separated view models (`OverviewChamberViewModel`), calling committed `computeDeterministicReadiness()` (Real) and `computeSimulatedReadiness()` (Simulated). **Zero Three.js imports.** | Main app entry (`index-*.js`, `< 4 kB` gzip; budgeted inside `<= 130 kB` ceiling) |
| `frontend/src/components/spatial/overview/overview-layout.ts` | Pure deterministic 3D coordinate & camera-vector generator for Real 4-hop bay, Simulated orbital cluster (`<= 12` desktop / `<= 6` mobile per `ADR-042`), `CAM-01`..`CAM-05` vectors, and entity focus bounds. Imported **exclusively** by `OverviewCommandScene.tsx` & `OverviewArchitectureMeshes.tsx`. | Lazy **`OverviewCommandScene-*.js`** chunk (budgeted inside `<= 16 kB` gzip) |
| `frontend/src/components/spatial/overview/OverviewArchitectureMeshes.tsx` | Reusable procedural architectural meshes: `CentralNetworkCore`, `NetworkHealthRingArc`, `InfrastructureOrbitFloor` (instanced ticks + pedestals), `ProbeBoundaryMarker` (translucent inferred hop geometry), `DemoSandboxLockBarrier`, and `SystemStatusBridge`. Imported **exclusively** by `OverviewCommandScene.tsx`. | Lazy **`OverviewCommandScene-*.js`** chunk (budgeted inside `<= 16 kB` gzip) |
| `frontend/src/components/spatial/overview/OverviewCommandScene.tsx` | Lazy-loaded R3F v9 `<Canvas>` scene assembling lighting, camera controller (`CAM-01`..`CAM-05` + `R` view reset), floor architecture, `CentralNetworkCore`, `RealLocalBayGroup`, `SimulatedFleetBayGroup`, `SystemStatusBridge`, and Milestone 6.4.1's blind `DiagnosticSignalOverlay`. Dynamically imports shared lazy `three-core`, `r3f-drei-vendor`, and `hardware-library` chunks. | Lazy **`OverviewCommandScene-*.js`** chunk (`<= 16 kB` gzip) |
| `frontend/src/components/spatial/overview/OverviewCss3DStage.tsx` | Purpose-built CSS 3D Perspective fallback content passed into Milestone 6.4.1's `Css3DSpatialFallback` (twin-wing architectural blueprint plinths, honest real 4-hop chain schematic, simulated fleet cluster schematic, independent deterministic readiness arcs). **Zero Three.js imports.** | Main app entry (`index-*.js`, `< 3 kB` gzip) |
| `frontend/src/components/spatial/overview/OverviewSpatialHud.tsx` | Plane 2 / Plane 3 accessible DOM HUD: Top Command Strip (`TimeRangeControl`, `CAM-01..04` + Reset View button, `Enroll Agent`), Twin Wing Readiness Capsules (`RadialHealthGauge`), Contextual `GlassInspector`, Lower Tabbed Analytical Dock (Live Telemetry `TelemetryChartFrame`, Active Incidents & Anomalies, Activity Timeline), and keyboard-navigable accessible DOM Entity Roster. **Zero Three.js imports.** | Main app entry (`index-*.js`) |
| `frontend/src/pages/OverviewPage.tsx` | Updated route container composing `SpatialEnvironmentShell` + `React.lazy(() => import("@/components/spatial/overview/OverviewCommandScene"))` + `OverviewSpatialHud` + `OverviewCss3DStage` + `SpatialBottomSheet` (mobile `< 768px`) + `EnrollAgentDialog`. | Route page (`index-*.js`) |

---

## 2. Detailed 3D Asset & Visual Encoding Specification

### 2.1 Central Network Core & Independent Deterministic Readiness Rings (`ADR-041`)
- **Geometry:** Chamfered octagonal/cylindrical obsidian core pedestal (`CylinderGeometry(1.55, 1.68, 0.24, 32)` on desktop/tablet; `16` segments on `mobile-lod`) with a recessed central graphite meridian groove (`0.24u` wide) physically splitting the top deck into two halves.
- **Readiness Ring Encoding (Strictly Provenance-Isolated; Deterministic Readiness 0–100, NOT SLA Uptime):**
  - **Left Semicircle Arc (`REAL_AGENT`):** Built from `RingGeometry(1.18, 1.38, 28, 1, Math.PI / 2, arcSweep)` where `arcSweep = (score / 100) * Math.PI` when `score !== null`.
    - `OPTIMAL` (`80–100`): `#10B981` (emissive `0.65`, restrained — never neon flood).
    - `DEGRADED` (`50–79`): `#F59E0B` (emissive `0.75`).
    - `CRITICAL` (`0–49`): `#EF4444` (emissive `0.90`).
    - `UNMEASURED` (`score === null`: `OFFLINE` / `PENDING` / `REVOKED` / `NO_ACTIVE_AGENT` / missing probe evidence): Empty unlit track (`#1E2A42` / `#334155`, emissive `0.05`) — zero synthetic fill!
    - `LOCKED_IN_DEMO_SANDBOX`: Segmented muted amber track (`#F59E0B` at `opacity 0.28`, `score === null`).
  - **Right Semicircle Arc (`SIMULATED_ENGINE`):** Built from `RingGeometry(1.18, 1.38, 28, 1, -Math.PI / 2, arcSweep)` mapped from `computeSimulatedReadiness()`:
    - `OPTIMAL` (`80–100`): `#8B5CF6` (emissive `0.65`).
    - `DEGRADED` (`50–79`): `#F59E0B` (emissive `0.75`).
    - `CRITICAL` (`0–49`): `#EF4444` (emissive `0.90`).
    - `UNMEASURED` (`score === null`, e.g., `NO_ACTIVE_SIMULATION`): Unlit `#1E2A42` / `#334155` track.

### 2.2 Hardware Asset Mapping & Provenance Rules (`hardware-registry.ts` Reuse)

All hardware asset IDs and triangle ceilings below match `HARDWARE_ASSET_REGISTRY` in `frontend/src/components/spatial/hardware-registry.ts` verbatim:

| Wing & Role | Canonical Asset ID | Provenance & API Mapping Rule | Triangle Budget (`high` / `mobile-lod`) |
| :--- | :--- | :--- | :--- |
| **Real Local Host (`local_nic`)** | `NP-3D-WS-01` (or `NP-3D-LAP-01` if `device.metadata` / `agent.os_name` explicitly indicates portable form factor; default `NP-3D-WS-01`) | Observed directly via `psutil` + `REAL_AGENT` (`AgentSummaryResponse` / `DeviceResponse`) | `<= 1,500` / `<= 460` (`<= 1,400` / `<= 440` laptop) |
| **Real Default Gateway (`default_gateway`)** | `NP-3D-GW-01` | Observed via Windows default gateway ICMP probe (`TelemetrySeriesPoint.gateway_rtt_ms`, `gateway_loss_pct`) | `<= 2,200` / `<= 520` |
| **Real Upstream Hops (`dns_resolver`, `upstream_wan`, `external_target`)** | **`ProbeBoundaryMarker`** *(New translucent smoked-glass precision prism + etched ring)* | **Inferred / Probe-Boundary ONLY** (`P64-CRIT-01`). NEVER rendered as `NP-3D-CGW-01` or fabricated owned appliance. | `<= 180` / `<= 96` |
| **Simulated Core Infrastructure** | `NP-3D-GW-01`, `NP-3D-RTR-01`, `NP-3D-SW-01`, `NP-3D-FW-01` | Mapped from `SimulationNodeResponse.hardware_profile` (`SimHardwareProfileId`) or `resolveAssetForDeviceType(device.device_type)`. Note: `NP-3D-CGW-01` is registered in `HARDWARE_ASSET_REGISTRY` with `simulatedOrVirtualOnly: true` (not currently in committed `SimHardwareProfileId` union) and is reserved strictly for simulated/virtual edge topologies—never fabricated for `REAL_AGENT` and never invented from unsupported API fields. | `<= 2,600` / `<= 540` (`NP-3D-CGW-01`: `<= 2,000` / `<= 560`) |
| **Simulated Compute / Endpoints** | `NP-3D-RACK-01`, `NP-3D-SRV-01`, `NP-3D-AP-01`, `NP-3D-WS-01`, `NP-3D-LAP-01`, `NP-3D-IOT-01` | Mapped from `SimulationNodeResponse.hardware_profile` (`NetworkDetailResponse`) or fallback `resolveAssetForDeviceType(device.device_type)` | `<= 3,200` / `<= 620` |

### 2.3 Device Cluster Scaling & Representative Selection (`ADR-042` — Approved)
To protect draw-call budgets (`<= 140` target / `<= 180` hard cap desktop; `<= 50` target / `<= 60` hard cap mobile) when a PhantomSim topology has up to 50 nodes:
- **Overview Desktop/Tablet Cap (`<= 12` physical 3D nodes in Simulated Wing):** Deterministically selects nodes in priority order: (1) any node matching an open/investigating `SIMULATED_ENGINE` incident's `primary_device_id` (plus `blast_radius.suspected_root_entity` / `affected_node_keys` when `IncidentDetailResponse` is loaded for the selected incident), (2) any node matching an active `AnomalySummaryResponse.device_id`, (3) gateway/router/firewall/switch/server core nodes (`is_gateway === true` or `node_type !== "endpoint"`), (4) remaining endpoints in deterministic `node_key` order up to `12`. Displays an honest `+N more in PhantomSim` spatial badge whenever `totalNodes > 12`.
- **Overview Mobile Cap (`<= 6` physical 3D nodes when Simulated wing is active):** Same deterministic priority ordering (`<= 6` models at `detailLevel="mobile-lod"`), with full searchable device & incident roster in `SpatialBottomSheet`.

### 2.4 Blind Threat Intelligence & Incident Focus Overlay (`ADR-012` / `ADR-035`)
- Reuses Milestone 6.4.1's `DiagnosticSignalOverlay` verbatim without modification.
- `overview-view-model.ts` constructs `ObservableDiagnosticSignal[]` **exclusively** from `AnomalySummaryResponse`, `IncidentSummaryResponse`, and (on selection) `IncidentDetailResponse` (`entityKey`, `position`, `severity`, `isSuspectedRoot`, `evidenceTag`).
- Compile-time `never` guards + runtime `assertBlindDiagnosticSignal()` guarantee zero `fault_handle_id`, `fault_id`, `fault_type`, `faultScenario`, or `groundTruth` data ever enters Overview's 3D overlay.

### 2.5 System Status Bridge (North Meridian Assembly)
Three low-profile machined aluminum plinth blocks (`0.82 × 0.14 × 0.36u` each) mounted on the north meridian bridge, each carrying a single 3 mm recessed LED + crisp DOM tooltip/inspector binding:
1. **PostgreSQL 16 Module:** Emerald `#10B981` when `systemSettings.database_status === "connected"`, Crimson `#EF4444` when `"degraded"`, Slate `#334155` while loading.
2. **Embarko Transport Module:** Electric Blue `#38BDF8` when `polling.status === "connected"`, Amber `#F59E0B` when `"degraded"`, Slate `#334155` when `"paused"` or `"idle"`.
3. **Intelligence Engine Module:** Violet `#A78BFA` when `systemSettings.ai_mode === "gemini_configured"`, Warm Amber `#F59E0B` when `"deterministic_fallback"` (calmly communicating deterministic readiness, never an error state).

---

## 3. Iconography & HUD Component Reuse (`ADR-032`)

All Overview HUD chrome reuses existing approved components and Milestone 6.4.1's 18 bespoke icons:
- **Bespoke Technical Icons (`frontend/src/components/icons/netphantom-icons.tsx`):** `IconSpectralNode`, `IconProvenanceReal`, `IconProvenanceSim`, `IconEnterpriseGateway`, `IconEdgeRouter`, `IconManagedSwitch`, `IconFirewallAppliance`, `IconServerRack`, `IconCloudGateway`, `IconDnsResolver`, `IconBlastRadius`, `IconAnomalySigma`, `IconDeterministicRule`, `IconGroundedAi`, `IconReadOnlyShield`, `IconPacketConduit`.
- **Spatial & UI Primitives (`frontend/src/components/spatial/` & `frontend/src/components/ui/`):** `GlassSurface` (L1/L2), `GlassInspector`, `DeviceIdentityPlate`, `HardwareCameraControls`, `RadialHealthGauge`, `TelemetryChartFrame` (`connectNulls={false}`), `TimeRangeControl`, `ProvenanceBadge`, `StatusIndicator`, `ErrorPanel`, `EnrollAgentDialog`.
