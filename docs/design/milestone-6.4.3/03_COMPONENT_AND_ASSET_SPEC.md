# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 03 — Component Inventory, Asset Reuse & Props Specification

- **Document ID:** `NP-M643-03`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Dependency Policy:** **ZERO** new npm packages (`ADR-039`). Reuses all approved Milestone 6.4.1 and 6.4.2 spatial primitives, PBR hardware models, icons, and UI components without modifying accepted Milestone 6.4.2 source files.

---

## 1. Existing Reusable Components (Audit-Verified in Repository)

Every component below has been verified directly in `frontend/src/` and will be reused without duplication:

| Component / Module | Verified Path | Role in Milestone 6.4.3 |
| :--- | :--- | :--- |
| **`SpatialEnvironmentShell`** | `components/spatial/SpatialEnvironmentShell.tsx` | Exclusive WebGL ownership gate, viewport LOD tiering, demand pause, ErrorBoundary fail-closed teardown, mobile `SpatialBottomSheet` host, CSS 3D fallback orchestrator. |
| **`SpatialContextManager`** | `components/spatial/SpatialContextManager.ts` | Global single-WebGL-context coordinator, `500 ms` `isContextLost() === true` confirmation barrier, per-handle idempotent `stopRendering`, bounded recovery. |
| **`HardwareGeometryPool`** | `components/spatial/hardware-geometry-pool.ts` | Strictly bounded (`maxEntries=96`, finite-validated) scene-scoped `BufferGeometry` pool shared by all hardware models inside `AnomalySignalScene`. |
| **`HardwareModelMesh`** | `components/spatial/hardware-library.tsx` | Reuses all 11 procedural PBR models (`detailLevel="high" | "mobile-lod"`); `NP-3D-CGW-01` strictly restricted to `SIMULATED_ENGINE`. |
| **`createNetPhantomMaterials`** | `components/spatial/materials.ts` | Shared PBR material factory (`hardware_studio` preset). |
| **`DiagnosticSignalOverlay`** | `components/spatial/DiagnosticSignalOverlay.tsx` | Blind `ADR-012`/`ADR-035` observable severity rings + suspected-root beacons (`assertBlindDiagnosticSignal`). |
| **`gpu-metrics.ts` & `scene-disposal.ts`** | `components/spatial/gpu-metrics.ts`, `scene-disposal.ts` | `collectRendererResourceCounts`, `estimateGeometryBufferBytes`, `estimateTextureAndTargetBytes`, and zero-Three.js duck-typed `disposeObject3DResources`. |
| **`Css3DSpatialFallback`** & **`SpatialBottomSheet`** | `components/spatial/Css3DSpatialFallback.tsx`, `SpatialBottomSheet.tsx` | Non-WebGL CSS 3D framing & mobile modal-isolated (`role="dialog"`, `aria-modal="true"`) bottom sheet. |
| **Orbit Spatial UI Primitives** | `components/spatial/primitives.tsx` | `HardwareCameraControls`, `GlassInspector`, `RadialHealthGauge`, `OrbitTelemetryCard`. |
| **NetPhantom Technical Icons** | `components/icons/netphantom-icons.tsx` | 18 custom 24×24 (`1.5px` stroke) icons (`ADR-032`), including Provenance Seal, Detector Tiers, DNS/Gateway/Blast icons. |
| **Design System Primitives** | `components/ui/*` | `Badge`, `ProvenanceBadge`, `EpistemicTierBadge`, `Button`, `SearchInput`, `Select`, `Pagination`, `EmptyState`, `TimeRangeControl`. |
| **`useRealtimePolling` & `useUiStore`** | `hooks/use-realtime-polling.ts`, `stores/ui-store.ts` | Existing Embarko HTTP polling cursor & global `timeWindow`, `reducedMotion`, `solidSurfaces`, `environmentScope`, `polling` status. |

---

## 2. New Milestone 6.4.3 Modules to Create (Implementation Phase Only)

All new files live under `frontend/src/components/spatial/detect/` (plus updating `frontend/src/pages/PhantomDetectPage.tsx` and adding `detect-chamber.test.tsx`):

### 2.1 `detect-presets.ts` (Pure TypeScript — 0 Three.js Imports)
- **Camera Presets (`DetectCameraPresetId`):**
  - `"chamber"` (`CAM-01`, shortcut `1`): Elevated isometric overview of the full Polar Telemetry Well, both hemispheres, and rear Signal-Field Ribbon.
  - `"critical_core"` (`CAM-02`, shortcut `2`): Tight low-angle forensic view centered on the `CRITICAL` (`R=1.25u`) & `HIGH` (`R=2.50u`) inner horizons.
  - `"signal_ribbon"` (`CAM-03`, shortcut `3`): Oblique sweep along the rear 3D Signal-Field Waveform Ribbon and temporal anomaly needles.
  - `"tier_core"` (`CAM-04`, shortcut `4`): Focused architectural view of the North 3-Tier Detection Monument (`RULE_THRESHOLD` / `ZSCORE_FALLBACK` / `ISOLATION_FOREST`).
  - `"entity_focus"` (`CAM-05`, shortcut `null` — auto-engaged on explicit anomaly or device focus): Smooth camera framing on the selected pillar or hardware node.
- **Typed Selection Union (`DetectSelection`):**
  ```ts
  export type DetectSelection =
    | { kind: "none" }
    | { kind: "anomaly"; anomalyId: string; deviceId: string; source: DataSourceType }
    | { kind: "device"; deviceId: string; source: DataSourceType }
    | { kind: "detector_tier"; method: DetectorMethod };
  ```
- **Keyboard & Focus Exclusions:** Reuses the exact verified Milestone 6.4.2 guard contract (`hasOpenModalDialog()`, `isEditableOrModalFocus(event)`) checking `<input>`, `<textarea>`, `<select>`, `[contenteditable="true"]`, modifier keys (`ctrlKey`, `metaKey`, `altKey`), and open Radix/ARIA dialogs (`[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"]`).

### 2.2 `detect-view-model.ts` (Pure TypeScript — 0 Three.js Imports)
- **Strict Provenance-Disjoint Structures:**
  - `RealHemisphereVM` (`source_type: "REAL_AGENT"`, locked state in Demo Sandbox, canonical 4-hop local probe boundaries per `P64-CRIT-01`, Real anomalies, Real devices, Real telemetry series summary).
  - `SimulatedHemisphereVM` (`source_type: "SIMULATED_ENGINE"`, Simulated anomalies, Simulated devices, optional static topology links, Simulated telemetry series summary).
- **Deterministic Cluster Cap (`ADR-046`):**
  - Caps 3D anomaly pillars to **`<= 24`** on Desktop/Tablet and **`<= 12`** on Mobile (`mobile-lod`), prioritizing:
    1. Currently selected anomaly (always guaranteed visible in 3D when on the loaded page).
    2. Active `OPEN` / `INVESTIGATING` anomalies sorted by `severity` rank (`CRITICAL > HIGH > MEDIUM > LOW`) → `anomaly_score` descending → `detected_at` descending.
    3. `RESOLVED` / `DISMISSED` anomalies if slots remain.
  - Exposes `overflowAnomalyCount` so the HUD displays a crisp `"+N additional anomalies on ledger page"` badge whenever the page contains more than the 3D spatial cap.
- **Compile-Time & Runtime `ADR-012` Blindness Guard:**
  - `assertBlindDetectRecord()` rejects any object containing `fault_handle_id`, `fault_id`, `fault_type`, `faultScenario`, or `groundTruth`.
- **Hardware Asset Resolver:**
  - Maps `DeviceResponse.metadata.hardware_profile` (when valid in `hardware-registry.ts` and `NP-3D-CGW-01` strictly disallowed for `REAL_AGENT`) → fallback by `DeviceResponse.device_type` (`HOST` → `NP-3D-WS-01`, `ROUTER` → `NP-3D-RTR-01`, `SERVER` → `NP-3D-SRV-01`, `DNS_SERVICE` → `NP-3D-SRV-01`, `ENDPOINT` → `NP-3D-LAP-01`).
- **Active Detector Tier Telemetry:**
  - Summarizes per-tier counts across loaded items (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`) plus honest `N >= 20` cold-start guard status (and exact `baseline_snapshot.sample_count` when an anomaly detail is selected).

### 2.3 `detect-resource-lifecycle.ts` (Pure TypeScript — Self-Contained, 0 Three.js Runtime Imports)
- Implements a **self-contained** `DetectSceneResourceOwner` dedicated exclusively to `AnomalySignalScene` (no shared generic base class extracted; accepted `overview-resource-lifecycle.ts` remains untouched):
  - Separates persistent pools (`pbrMaterials`, `chamberMaterials`, `hardwareGeometryPool`, `staticGeometries`) from responsive LOD geometries (`horizonRings`, `deviceRim`, `ribbonGeometry`).
  - Retains any failed replaced responsive geometries in `pendingReplacedDisposals` for automatic retry on subsequent transitions and `finalize()`.
  - Independent `try/catch` isolation across every resource + `releaseDirectionalLightShadowTargets()` (`shadow.map` and `shadow.mapPass`).
  - Stable `disposeAll` callback registered with `SpatialContextManager`, coordinating `markManagerRegistered()` so React child unmount never double-disposes manager-owned resources.

### 2.4 `DetectArchitectureMeshes.tsx` & `AnomalySignalScene.tsx` (Lazy 3D Chunk Only)
- **`PolarTelemetryWellFloor`:** Matte obsidian deck, `X = 0` Obsidian Provenance Meridian, 4 concentric severity horizon rings (`R = 1.25u, 2.50u, 3.85u, 5.25u`), `InstancedMesh` calibration ticks (`1` draw call), `InstancedMesh` device pedestals (`1` draw call), and mobile `InstancedMesh` contact discs (`1` draw call).
- **`DetectionTierMonument`:** North 3-blade translucent glass + titanium monument (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`) with clickable blades selecting `{ kind: "detector_tier", method }` and honest active/standby illumination. Mounted on desktop/tablet, and on mobile when `cameraPreset === "tier_core"`.
- **`InstancedAnomalyPillars`:** Batched `InstancedMesh` severity pillars (`<= 5` draw calls for all 24 anomalies) with height proportional to `anomaly_score`, distinct detector-tier collars, and click/hover `instanceId` picking.
- **`SignalFieldWaveformRibbon`:** In-place updated `THREE.BufferGeometry` 3D contour strip along rear arc `R = 6.2u` driven strictly by `TelemetrySeriesResponse.items`, paired with an `InstancedMesh` of anomaly `detected_at` needle markers (`1` draw call).
- **`RelationshipConduits`:** Floor conduits for static `SIMULATED_ENGINE` links (from read-only `getSimNetwork`) or canonical `REAL_AGENT` 4-hop chain with translucent `ProbeBoundaryMarker` nodes (`P64-CRIT-01`), plus an elevated arched Correlation Arc connecting co-incident anomalies when an anomaly with `incident_id` is selected.
- **`DemoSandboxSectorBarrier`:** Sleek low-profile (`0.46u`) frosted amber perimeter sealing the West `REAL_AGENT` hemisphere in Demo Sandbox.

### 2.5 `DetectCss3DStage.tsx` (Zero-Three.js Fallback)
- CSS 3D perspective (`perspective: 1100px; rotateX(54deg)`) Polar Telemetry Well mirroring the exact 4 concentric severity rings, West/East provenance divider, clickable anomaly pillar chips (height-scaled by `anomaly_score`), North Tier Monument indicators, and Demo Sandbox frosted lock badge.
- Provides 100% keyboard focusability (`Tab`, `Enter`, `Space`) and identical selection sync with `DetectSpatialHud`.

### 2.6 `DetectSpatialHud.tsx` (Zero-Three.js Plane 2 & Plane 3 DOM Chrome)
- **`DetectTopCommandBar`:** Camera presets `1`–`4` + distinct `Reset (R)`, `TimeRangeControl`, Refresh, optional `"Run Detection Scan"` button (when accessible `session_id` exists).
- **`DetectFilterBar`:** `SearchInput`, Severity, Status, Detector Tier (`RULE_THRESHOLD` / `ZSCORE_FALLBACK` / `ISOLATION_FOREST`), Provenance (locked in Demo Sandbox), and compact counter strip (`Open`, `Critical/High`, `Active Tiers`, `Cold-Start Guard: N >= 20`).
- **`AnomalyForensicInspector` (inside `GlassInspector`):**
  - Renders **Tier 1 Observed Evidence** in opaque `#0E1525` wells:
    1. Header: `anomaly_type`, `ProvenanceBadge`, `SeverityBadge`, `WorkflowStatus`, `detector_method`, `anomaly_score` (`0.00–1.00`, explicitly labeled *"Layer 1 Detector Score — Not Calibrated Probability"*), `detected_at` (UTC).
    2. **Feature Contributions (`σ` Z-Scores):** Sorted horizontal deviation bars for every key in `detail.feature_contributions`, highlighting features exceeding the balanced threshold (`>= 2.8σ`).
    3. **Observed vs. Rolling MAD Baseline Comparison Table:** Side-by-side table pairing `observed_snapshot[k]` with `baseline_snapshot.medians[k]` and `± baseline_snapshot.mads[k]`, plus explicit `sample_count` & `cold_start_active` badge (`N >= 20` status).
    4. **Linked Incident & Actions:** If `incident_id` is present, shows correlated incident badge + on-demand `"Load Correlated Evidence"` button (fetches `GET /api/v1/diagnostics/incidents/{id}` only when clicked, displaying `ADR-031` disclosure) + `"Investigate in PhantomAI"` (`/ai?incident=...`) + `"Focus Device in 3D"` button. If `incident_id` is `null`, offers `"Correlate & Investigate"` (`POST /api/v1/diagnostics/analyze`).
- **`DetectAnalyticalDock` (Plane 3 Opaque `#0E1525`):**
  - **Tab 1 — Anomaly Ledger:** Full server-paginated table (`Pagination` with `limit`/`offset`, client page sort toggle with honest `"Current Page"` label, keyboard row navigation, `Investigate` action).
  - **Tab 2 — Signal History & Baseline:** Recharts `ComposedChart` rendering separate `REAL_AGENT` (locked card in Demo Sandbox) and `SIMULATED_ENGINE` time series (`latency_avg_ms`, `jitter_ms`, `packet_loss_pct`) with vertical `ReferenceLine` markers at anomaly `detected_at` timestamps.
  - **Tab 3 — Affected Devices & Clusters:** Device-grouped summary list with hardware profile name, open anomaly count, highest severity, peak `anomaly_score`, and `"Focus 3D"` button.
- **`DetectMobileSheetContent`** & **`DetectPrintSummary`**: Dedicated mobile `SpatialBottomSheet` body and light print stylesheet summary (`UX-DEC-03`).

---

## 3. Asset & Budget Allocation Summary

| Asset / Resource | Source | Desktop / Tablet | Mobile LOD |
| :--- | :--- | :--- | :--- |
| Hardware Appliances (`NP-3D-*`) | Existing `hardware-library.tsx` + `HardwareGeometryPool` | Max `2` high-detail hero + orbital `mobile-lod` | All `mobile-lod` (`<= 8` unique devices) |
| Anomaly Severity Pillars | New `InstancedMesh` (`DetectArchitectureMeshes.tsx`) | `<= 24` instances (`<= 5` draw calls) | `<= 12` instances (`<= 4` draw calls) |
| Signal-Field Waveform Ribbon | New in-place `BufferGeometry` (`60` / `32` segs) | `1–2` draw calls (`1` per visible hemisphere) | `1` draw call (active hemisphere only) |
| Polar Floor, Rings, Ticks & Pedestals | New `InstancedMesh` + shared rings | `~9` draw calls | `~7` draw calls |
| North 3-Tier Detection Monument | New procedural glass/titanium blades | `7` draw calls | `0` default (`7` only on `CAM-04`) |
| `DiagnosticSignalOverlay` | Existing Milestone 6.4.1 component | Active on top `<= 6` `HIGH`/`CRITICAL` anomalies | Active on selected / top `<= 3` critical anomalies |
| External `.glb` / `.gltf` / Texture Files | **NONE** | `0 B` | `0 B` |
