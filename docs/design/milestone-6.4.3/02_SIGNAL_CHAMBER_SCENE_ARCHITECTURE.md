# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 02 — 3D Spatial Scene Architecture & Resource Lifecycle

- **Document ID:** `NP-M643-02`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Core Runtime Stack:** React 19 + TypeScript + Vite 6 + Three.js + React Three Fiber v9 + Drei v10
- **Mandatory Foundation:** `SpatialEnvironmentShell`, `SpatialContextManager` (`500 ms` fail-closed `isContextLost() === true` teardown barrier), `HardwareGeometryPool` (strictly bounded), and self-contained `DetectSceneResourceOwner` (independently owned in `detect-resource-lifecycle.ts`, without extracting a shared generic abstraction or modifying accepted Milestone 6.4.2 files).

---

## 1. Module Isolation & Code-Splitting Architecture

Strict **Zero-Eager-3D-Import Invariant** (verified in Milestone 6.4.2 at `122.50 kB` gzip `index` bundle):

```text
frontend/src/components/spatial/detect/
├── detect-presets.ts              [PURE TS — 0 Three.js] Camera presets CAM-01..05, shortcuts, focus/modal guards
├── detect-view-model.ts           [PURE TS — 0 Three.js] Provenance-disjoint hemisphere models, ADR-012 guards, cluster cap
├── detect-resource-lifecycle.ts   [PURE TS — 0 Three.js] DetectSceneResourceOwner (exception-safe teardown + retry)
├── DetectCss3DStage.tsx           [PURE REACT/CSS — 0 Three.js] Non-WebGL CSS 3D perspective Polar Well fallback
├── DetectSpatialHud.tsx           [PURE REACT — 0 Three.js] Plane 2 Glass chrome, Forensic GlassInspector, Plane 3 Dock, PrintSummary
├── detect-layout.ts               [LAZY 3D CHUNK ONLY] Polar coordinates, hemisphere angles, camera poses, ribbon points
├── DetectArchitectureMeshes.tsx   [LAZY 3D CHUNK ONLY] Polar floor well, horizon rings, 3-Tier Monument, Signal-Field Ribbon, Instanced pillars
└── AnomalySignalScene.tsx         [LAZY 3D CHUNK ONLY — React.lazy default export] R3F Canvas mounted exclusively inside SpatialEnvironmentShell
```

- `PhantomDetectPage.tsx` statically imports ONLY `detect-presets.ts`, `detect-view-model.ts`, `DetectCss3DStage.tsx`, `DetectSpatialHud.tsx`, and `SpatialEnvironmentShell.tsx`.
- `AnomalySignalScene.tsx` is dynamically loaded via `React.lazy(() => import("@/components/spatial/detect/AnomalySignalScene"))` **ONLY** after `SpatialEnvironmentShell` confirms non-allocating WebGL API capability (`P0-01`) and `SpatialContextManager` grants exclusive global ownership.
- `/login` and non-3D routes fetch **0 bytes** of `AnomalySignalScene`, `three-core`, `r3f-drei-vendor`, or `hardware-library`.

---

## 2. Coordinate Space & Polar Chamber Geometry

All coordinates live in deterministic right-handed metric Three.js units (`1u ≈ 1m`), centered on the Polar Telemetry Well origin `[0, 0, 0]`:

```text
                             NORTH (Z = -5.6)
                    ┌─────────────────────────────────┐
                    │   3-TIER DETECTION MONUMENT     │
                    │ [Rule A]  [MAD Z B]  [IF ML C]  │
                    └────────────────┬────────────────┘
                                     │
         WEST HEMISPHERE (X < 0)     │     EAST HEMISPHERE (X > 0)
         REAL_AGENT (Emerald)        │     SIMULATED_ENGINE (Violet)
         Azimuth: 108° .. 252°       │     Azimuth: -72° .. +72°
                                     │
              ╭──────────────────────┼──────────────────────╮  Outer Horizon R = 5.25u (LOW / Healthy)
            ╭─┴──────────────────────┼──────────────────────┴─╮  Mid Ring    R = 3.85u (MEDIUM)
          ╭─┴────────────────────────┼────────────────────────┴─╮  Inner Ring R = 2.50u (HIGH)
        ╭─┴──────────────────────────┼──────────────────────────┴─╮  Core Well R = 1.25u (CRITICAL)
        │      [LOCAL NIC / GW]      │      [SIM ANOMALIES]       │
        ╰─┬──────────────────────────┼──────────────────────────┬─╯
          ╰─┬────────────────────────┼────────────────────────┬─╯
            ╰─┬──────────────────────┼──────────────────────┬─╯
              ╰──────────────────────┼──────────────────────╯
                                     │
                 Obsidian Provenance Meridian (X = 0, Z in [-5.8, +5.8])
                                     │
           ┌─────────────────────────┴─────────────────────────┐
           │    REAR / PERIMETER 3D SIGNAL-FIELD RIBBON        │
           │    Arc R = 6.2u (West = Real, East = Simulated)   │
           │    Height = Observable Latency / Loss / Jitter    │
           └───────────────────────────────────────────────────┘
                             SOUTH (Camera Side, Z > 0)
```

### Deterministic Placement Rules (`detect-layout.ts`)
1. **Hemisphere Separation (`X = 0` Meridian):**
   - `REAL_AGENT` nodes and anomalies strictly occupy angles `θ ∈ [112°, 248°]` (`X = cos(θ) * R < 0`, minimum clearance `|X| >= 0.45u` from the `X = 0` meridian).
   - `SIMULATED_ENGINE` nodes and anomalies strictly occupy angles `θ ∈ [-68°, +68°]` (`X = cos(θ) * R > 0`, minimum clearance `|X| >= 0.45u` from the `X = 0` meridian).
2. **Radial Severity Mapping:**
   - `CRITICAL` (active): `R = 1.25u` (Core Well).
   - `HIGH` (active): `R = 2.50u` (Inner Escalation Ring).
   - `MEDIUM` (active): `R = 3.85u` (Mid Deviation Ring).
   - `LOW` (active), `RESOLVED`/`DISMISSED`, or healthy monitored device: `R = 5.25u` (Outer Baseline Horizon).
3. **Angular Slot Determinism (Zero Jitter Across Polling Refreshes):**
   - Within each `(hemisphere, ring)` bucket, entities are sorted deterministically by `device_id` (ascending lexicographical UUID) and distributed evenly across the hemisphere's angular arc (`pad = 12°` from meridian boundaries).
   - Multiple anomalies on the **same device** cluster tightly around that device's pedestal on concentric micro-offsets (`±0.28u` tangential arc) rather than duplicating the physical hardware appliance!
4. **Canonical `REAL_AGENT` 4-Hop Fidelity (`P64-CRIT-01`):**
   - When `REAL_AGENT` devices/anomalies are active in the West Hemisphere, the chamber depicts the exact canonical host chain (`local_nic` → `default_gateway` → translucent inferred `dns_resolver` & `upstream_wan` → `external_target` probe-boundary markers). It NEVER fabricates an observed Cloud Gateway appliance (`NP-3D-CGW-01` is strictly prohibited in `REAL_AGENT` hemisphere).

---

## 3. Lighting Rig & PBR Material Architecture (`ADR-036`)

Calibrated enterprise studio realism with **zero `EffectComposer` / `UnrealBloomPass`**:
- **Background & Depth Fog:** `#060911` obsidian void with linear fog `[16, 42]`.
- **Key Directional Light:** `[2, 11, 6]`, color `#f1f5f9`, intensity `2.25`:
  - Desktop (`>= 1024px`): `castShadow = true`, `shadow-mapSize = 1024×1024`.
  - Tablet (`768px–1023px`): `castShadow = true`, `shadow-mapSize = 512×512`.
  - Mobile (`< 768px`): `castShadow = false`, `gl.shadowMap.enabled = false`, zero shadow render target allocated (and explicit `releaseDirectionalLightShadowTargets()` invoked on live Tablet → Mobile resize!).
- **Dual Hemisphere Rim Lights:**
  - West Rim `[-9, 3.6, -1.5]`: Emerald `#10b981` (intensity `0.85` when Real active, `0.25` idle) or muted Amber `#f59e0b` (`0.42`) in Demo Sandbox.
  - East Rim `[+9, 3.6, -1.5]`: Electric Violet `#8b5cf6` (intensity `0.85` when Simulated active, `0.30` idle).
- **Memoized Single-Frame PMREM Environment (`DetectEnvironmentRig`):**
  - `<Environment frames={1} resolution={isMobileLod ? 128 : 256}>` wrapped in `React.memo` with 3 studio `<Lightformer>` panels — renders **once on mount**, guaranteeing `0` idle cubemap renders.
- **Shared Material Pools:**
  - Reuses `createNetPhantomMaterials("hardware_studio")` for all 3D hardware models.
  - Adds one mount-scoped `createDetectChamberMaterials()` factory (matte obsidian floor deck, brushed titanium horizon inlays, emerald/violet hemisphere strips, smoked glass tier blades, frosted amber Demo barrier, severity emissive pillar materials, and conduit materials) — **zero per-frame or per-mesh inline material allocations**.

---

## 4. Instanced & Procedural 3D Primitives Architecture

To stay far below Desktop (`<= 140` draw calls, `<= 160` geometries) and Mobile (`<= 50` draw calls, `<= 60` geometries) budgets even with 24 visible anomalies:
1. **`InstancedMesh` Polar Calibration Ticks (`1` draw call):** 72 radial degree ticks along the outer horizon (`36` per visible hemisphere).
2. **`InstancedMesh` Device Pedestals (`1` draw call):** Machined circular pedestals beneath every visible device node (plus `1` `InstancedMesh` baked contact-shadow disc on mobile LOD).
3. **`InstancedMesh` Anomaly Severity Pillars (`1` draw call per severity/state batch — max `5` draw calls for all 24 anomalies!):**
   - Instance matrices encode `[x, y, z]` + vertical scale `[1, heightScale(anomaly_score), 1]`, while instance colors encode severity (`LOW`/`MEDIUM`/`HIGH`/`CRITICAL`) or muted ghost state (`RESOLVED`/`DISMISSED`).
   - Pointer hit-testing uses R3F `e.instanceId` mapped deterministically back to the exact `AnomalySummaryResponse.id` — O(1) lookup, zero per-pillar React mesh overhead!
4. **Dynamic 3D Signal-Field Waveform Ribbon (`1` draw call per visible hemisphere):**
   - Single pre-allocated indexed `THREE.BufferGeometry` ribbon (`N_segments = 60` desktop/tablet, `32` mobile) updated **in-place** via `positionAttr.needsUpdate = true` (zero per-poll `BufferGeometry` churn/reallocation!) strictly when `TelemetrySeriesResponse.items` changes.
   - Normalized elevation maps observed `latency_avg_ms` (primary ridge) and `packet_loss_pct` (color vertex attribute shifting from calm hemisphere hue → amber → crimson where loss > 0%).
   - Vertical anomaly timestamp needle ticks rendered as a single `InstancedMesh` (`1` draw call) anchored along the ribbon's time axis (`[t_min, t_max]`).
5. **Hardware Models (`HardwareModelMesh` + `HardwareGeometryPool`):**
   - Mounted inside `<HardwareGeometryPoolContext.Provider value={resourceOwner.persistent.hardwareGeometryPool}>`.
   - Desktop/Tablet: High-detail PBR for the currently selected device + primary gateway/highest-severity hero nodes (max `2` high-detail hero models at once); remaining orbital devices use `mobile-lod` (`4` primitives each, sharing `HardwareGeometryPool`).
   - Mobile: All visible hardware devices use `mobile-lod`.

---

## 5. Demand Rendering (`ADR-037`) & Resource Ownership Lifecycle

### 5.1 Demand Rendering Contract (`frameloop="demand"`)
- `OverviewLifecycleBridge` pattern reused as `DetectLifecycleBridge`:
  - Calls `invalidate()` strictly on a visual-only `invalidateKey` (excludes volatile `polling.lastSyncAt` timestamps so undisturbed idle approaches `0` frames/sec).
  - `DetectCameraController` triggers smooth `340 ms` damped transitions **strictly on `transitionKey` changes** (`cameraPreset`, `selectedEntityKey`, `cameraResetNonce`, `isMobileLod`), snapping in 1 frame when `reducedMotion === true` and stopping `invalidate()` immediately once settled (`dist <= 0.015`).
  - Automatically switches to `frameloop="never"` when browser tab is hidden, element is offscreen, or mobile `SpatialBottomSheet` is `expanded`.
  - Exposes read-only `window.__NP_DETECT_STATS__()` returning `SpatialRuntimeStats` (`collectRendererResourceCounts`, `estimateGeometryBufferBytes`, `estimateTextureAndTargetBytes`) for automated Chrome benchmarking.

### 5.2 Exception-Safe Resource Ownership (`DetectSceneResourceOwner`)
`detect-resource-lifecycle.ts` is kept **strictly self-contained** for the Detect scene (zero shared generic abstraction extracted and zero refactoring edits to accepted Milestone 6.4.2 source files). It independently implements the proven Milestone 6.4.2 lifecycle pattern (incorporating all P1-01, P1-02, and Final Hardening guarantees):

```mermaid
stateDiagram-v2
    [*] --> MountPending: SpatialEnvironmentShell requests ownership
    MountPending --> OwnedActive: SpatialContextManager grants + Canvas onCreated\n(markManagerRegistered, stable disposeAll)
    MountPending --> ReactFallbackDispose: Renderer init throws before onCreated\n(onReactUnmount -> finalize idempotently)
    OwnedActive --> ResponsiveSwap: Viewport crosses Desktop/Tablet/Mobile LOD
    ResponsiveSwap --> OwnedActive: stageResponsiveGeometries -> post-commit\ndisposeReplacedResponsiveSet (failed geos retained in\npendingReplacedDisposals for retry; persistent pools untouched;\nreleaseDirectionalLightShadowTargets on mobile)
    OwnedActive --> TeardownBarrier: Route change (/detect -> /) or ErrorBoundary
    TeardownBarrier --> ContextLostConfirmed: SpatialContextManager 7-step barrier:\nstopRendering -> stable disposeAll (independent try/catch\nper resource + retry pending) -> disposeObject3DResources\n-> gl.dispose -> forceContextLoss -> isContextLost()===true (<=500ms)
    TeardownBarrier --> FailClosedFallback: Timeout >500ms or unconfirmed loss\n(gate locked -> CSS 3D fallback -> bounded manual recovery)
    ContextLostConfirmed --> [*]
```

### 5.3 Cross-Route Global WebGL Ownership Boundary
- **Managed Handoff Verified in Milestone 6.4.3:** `/` (`OverviewCommandScene`) ↔ `/detect` (`AnomalySignalScene`) ↔ non-WebGL routes (`/settings`, `/history`, `/ai`, `/devices` list). Both `/` and `/detect` mount exclusively inside `SpatialEnvironmentShell` and obey `SpatialContextManager`'s `500 ms` `isContextLost() === true` barrier (`peakActiveContexts <= 1`).
- **Explicit Scope Boundary (Honest Governance):** `/sim`, `/local-monitor`, `/devices` (3D inspector), and `/design-lab` remain unmanaged legacy `<Canvas>` routes until Milestone `6.4.6` (with final global all-8-route verification in Milestone `6.4.7`). Milestone 6.4.3 will NOT claim global cross-app compliance across unmigrated legacy routes.
