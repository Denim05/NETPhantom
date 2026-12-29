# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 02 — Spatial Scene Architecture

- **Document ID:** `NP-M642-02`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Primary Route:** `/` (`frontend/src/pages/OverviewPage.tsx`)
- **Lazy 3D Entry Module:** `frontend/src/components/spatial/overview/OverviewCommandScene.tsx` (strictly lazy-loaded via `React.lazy`, ZERO eager Three.js imports in `index-*.js`)
- **WebGL Lifecycle Owner:** `SpatialEnvironmentShell` + `SpatialContextManager` (Milestone 6.4.1)

---

## 1. Scene Hierarchy & Global Single-Context Integration

`OverviewCommandScene` MUST mount exclusively inside Milestone 6.4.1's `SpatialEnvironmentShell`. It NEVER instantiates its own unmanaged `<Canvas>`, NEVER probes WebGL directly (`P0-01`), and registers its Three.js `gl`, `scene`, `stopRendering`, and `disposeResources` callbacks via `SpatialSceneRenderProps.registerRenderer`.

Because `OverviewPage.tsx` renders `<React.Suspense><LazyOverviewCommandScene /></React.Suspense>` exclusively inside `SpatialEnvironmentShell`'s `renderScene` callback—which is invoked ONLY when `fallbackReason === null && hasOwnership === true`—neither `OverviewCommandScene-*.js` nor the shared lazy 3D vendor chunks (`three-core`, `r3f-drei-vendor`, `hardware-library`) are fetched over the network on `/login`, when WebGL is unsupported, or when `staticMode === true`.

```mermaid
flowchart TD
    PAGE["OverviewPage.tsx\n(Queries + Provenance ViewModel + Selection State)"]
    PAGE --> SHELL["SpatialEnvironmentShell\n(environmentId='overview-command-chamber'\ndesiredFrameloop='demand'\nSpatialContextManager Global Gate)"]
    SHELL -->|"WebGL Granted"| LAZY["React.Suspense -> OverviewCommandScene.tsx\n(Lazy Vite Chunk <= 16 kB gzip +\nShared Cached three-core/r3f-drei/hardware-library)"]
    SHELL -->|"WebGL Unsupported / Failed Recovery /\nFail-Closed Gate / User Static Mode"| FALLBACK["Css3DSpatialFallback\n(OverviewCss3DStage: Layered Twin-Wing\nPerspective Plinth + Technical SVG Schematics)"]
    SHELL -->|"Mobile < 768px"| SHEET["SpatialBottomSheet\n(Peek / Half / Expanded Modal Isolation;\nPauses 3D frameloop='never' when Expanded)"]
    SHELL -->|"Plane 2 / Plane 3"| HUD["OverviewSpatialHud.tsx\n(Command Strip + Wing Readiness Capsules +\nGlassInspector + Lower Analytical Dock)"]

    LAZY --> CANVAS["R3F Canvas\n(frameloop='demand' | 'never', dpr clamped,\nACESFilmicToneMapping, zero UnrealBloomPass)"]
    CANVAS --> CTRL["OverviewLifecycleBridge\n(registerRenderer + ResizeObserver invalidate() +\nstopRendering() idempotent freeze flag)"]
    CANVAS --> RIG["OverviewLightingRig\n(Calibrated hardware_studio + emerald/violet wing rims)"]
    CANVAS --> CAM["OverviewCameraController\n(Damped OrbitControls + 340ms CAM-01..05 Lerp +\n1-frame snap under reducedMotion)"]
    CANVAS --> FLOOR["ChamberArchitectureFloor\n(Matte Obsidian Deck + Concentric Orbit Tracks +\nProvenance Meridian + System Status Bridge)"]
    CANVAS --> CORE["CentralNetworkCore\n(Dual Hemisphere Plinth + Independent Real & Sim Readiness Rings)"]
    CANVAS --> REAL_WING["RealLocalBayGroup\n(NP-3D-WS-01 + NP-3D-GW-01 + Probe-Boundary Markers\n+ Demo Sandbox Frosted Amber Barrier)"]
    CANVAS --> SIM_WING["SimulatedFleetBayGroup\n(Instanced Pedestals + <=12 Desktop / <=6 Mobile Hardware Models\n+ Bezier Topology Conduits)"]
    CANVAS --> SIG["DiagnosticSignalOverlay (Reused from M6.4.1)\n(Blind Observable Halos & Suspected-Root Beacons — ADR-012)"]
```

---

## 2. Coordinate Space & Spatial Layout Blueprint

All dimensions use Three.js world units (`1.0u ≈ 0.5m`), centered on the **Central Network Core** at `(0, 0, 0)` with the camera positioned south (`+Z`) looking north (`-Z`):

| Spatial Zone | World Coordinates `(x, y, z)` | Footprint / Radius | Structural Elements |
| :--- | :--- | :--- | :--- |
| **Central Network Core (`ADR-041`)** | `(0, 0, 0)` | `r = 1.65u`, `h = 0.28u` | Split beveled obsidian monolith plinth; **Left semicircle (`π/2 .. 3π/2`)** = Real Deterministic Readiness Ring; **Right semicircle (`-π/2 .. π/2`)** = Simulated Deterministic Readiness Ring; recessed central meridian slot separating both rings by `0.24u`. |
| **Provenance Meridian** | `x = 0`, `z ∈ [-5.4, +4.2]` | `w = 0.16u`, `h = 0.04u` | Brushed graphite flush architectural strip dividing the command deck cleanly into Left (`x < 0`, `REAL_AGENT`) and Right (`x > 0`, `SIMULATED_ENGINE`). |
| **System Status Bridge** | `(0, 0.22, -4.8)` | `w = 3.2u`, `d = 0.55u` | Elevated low-profile anodized bar behind the Core holding 3 micro-modules: **PostgreSQL 16** (`x = -0.95`), **Embarko Polling** (`x = 0`), **Intelligence Engine** (`x = +0.95`). |
| **Left Wing — Real Local Bay (`REAL_AGENT`)** | Center `(-4.4, 0, 0.2)` | Inner ring `r = 1.8u`; Outer arc `r = 3.4u` | Canonical 4-hop chain aligned left-to-north: `local_nic` (`NP-3D-WS-01` at `(-5.8, 0, 1.4)`), `default_gateway` (`NP-3D-GW-01` at `(-3.8, 0, 0.2)`), and **explicit translucent `ProbeBoundaryMarker` nodes** for `dns_resolver` (`(-4.8, 0, -2.0)`), `upstream_wan` (`(-2.8, 0, -2.0)`), and `external_target` (`(-3.8, 0, -3.4)`). Connected by matte dark conduits. In Demo Sandbox, wrapped in a low-profile frosted amber perimeter barrier (`y = 0..1.4`). |
| **Right Wing — Simulated Fleet Bay (`SIMULATED_ENGINE`, `ADR-042`)** | Center `(+4.4, 0, 0.2)` | Inner ring `r = 2.0u`; Outer ring `r = 3.6u` | Core simulated infrastructure on inner orbit (`NP-3D-GW-01`, `NP-3D-RTR-01`, `NP-3D-FW-01`, `NP-3D-SW-01`), compute/endpoints on outer orbit (`NP-3D-RACK-01`, `NP-3D-SRV-01`, `NP-3D-AP-01`, `NP-3D-WS-01`, `NP-3D-LAP-01`, `NP-3D-IOT-01`), mapped from `SimulationNodeResponse.hardware_profile` (`SimHardwareProfileId`) or `resolveAssetForDeviceType(device.device_type)`. Capped at `<= 12` visible representative cluster models on Desktop/Tablet (`<= 6` on Mobile `mobile-lod`). |

---

## 3. Demand-Driven Render Loop (`frameloop="demand"`) & Animation Discipline

Per `ADR-037`, `OverviewCommandScene` MUST run in **`frameloop="demand"`** (never continuous 60 FPS idle loops):

1. **Idle Rest (`0` renders/sec):** When the user is not dragging OrbitControls, no camera preset lerp is in flight, and no new telemetry/incident data or viewport resize has arrived, Three.js executes **zero** frames (`gl.info.render.frame` delta `=== 0` over `5.0 s`).
2. **Triggered `invalidate()` Sources (Bounded & Deterministic):**
   - User pointer/touch orbit, pan, zoom (`OrbitControls` `onChange` calls `invalidate()`).
   - Camera preset (`CAM-01`..`CAM-05`) or `R` view-reset transition (`340 ms` damped lerp via `useFrame` calling `invalidate()` ONLY while distance-to-target `> 0.005`, then automatically halting).
   - Container resize (`ResizeObserver` on the Plane 0 stage container—covering mobile `SpatialBottomSheet` `peek ↔ half` snap changes, orientation changes, and desktop sidebar collapse/expand) updates projection aspect and triggers a single `invalidate()` pass.
   - Fresh backend query data (`overview`, `series`, `incidents`, `anomalies`, `agents`, `devices`, `simNetworks`, `simNetworkDetail`, `simSessions`, `systemSettings`) or `environmentScope` / `selection` change triggers a single `invalidate()` pass.
   - Under `prefers-reduced-motion: reduce`: camera transitions snap in **1 single frame** (`0` multi-frame lerp), and all subtle LED heartbeat pulses are disabled while WebGL 3D remains mounted and directly manipulable (`P64-CRIT-02`).
3. **Hard Stop on Teardown (`stopRendering()`):**
   - `OverviewLifecycleBridge` holds a mutable ref `stoppedRef.current = false`.
   - When `SpatialContextManager` invokes `stopRendering()`, it synchronously sets `stoppedRef.current = true`, disables `OrbitControls`, cancels any pending camera transition, and calls `gl.setAnimationLoop(null)`.
   - All `useFrame` hooks guard `if (stoppedRef.current) return;` on line 1.
   - Consistent with Milestone 6.4.1 idempotent teardown tracking, `stopRendering()` is pure and safe against repeated invocation.

---

## 4. Resource Ownership, Reuse & Deterministic Disposal

1. **Shared Material Pool:** Instantiate **one** `NetPhantomPbrMaterials` instance per mount via `createNetPhantomMaterials("hardware_studio")`, extended with **one** lightweight `OverviewChamberMaterials` pool (matte obsidian floor, orbital track anodized steel, emerald/violet/amber/crimson readiness-arc materials, translucent probe-boundary smoked glass, Demo Sandbox frosted amber barrier). Both pools expose `.dispose()` called inside `registerRenderer({ disposeResources })` AND React unmount cleanup.
2. **Shared & Instanced Geometries:**
   - Floor orbit tick marks (`48` radial calibration ticks per wing) use a single `THREE.InstancedMesh` (`1` draw call).
   - Device pedestals under all wing hardware models use a single `THREE.InstancedMesh` (`1` draw call).
   - `DiagnosticSignalOverlay` shares 4 memoized geometries (`haloGeometry`, `rootRingGeometry`, `stemGeometry`, `beaconGeometry`) already disposed on unmount.
   - All custom Bezier `TubeGeometry` conduits and beveled `RingGeometry` readiness arcs are memoized by layout inputs and explicitly `.dispose()`d on change/unmount.
3. **Dual-LOD Mobile Parity (`ADR-034`, `ADR-038`):**
   - Desktop (`>= 1280px`): `detailLevel="high"`, `PCFSoftShadowMap 1024²`, `DPR [1, 2]`, both wings visible in `split` scope.
   - Compact Desktop (`1024–1279px`): `detailLevel="high"`, `PCFSoftShadowMap 1024²`, `DPR [1, 1.75]`.
   - Tablet (`768–1023px`): `detailLevel="high"`, `PCFSoftShadowMap 512²`, `DPR [1, 1.5]`.
   - Mobile (`360–767px`): `detailLevel="mobile-lod"`, **zero realtime shadow map pass** (single instanced baked floor contact disc), `DPR [1, 1.25]`, renders ONLY the active mobile wing (`real` or `simulated`, `<= 6` hardware nodes) to stay strictly within `<= 50` target (`<= 60` hard cap) draw calls.

---

## 5. Lighting & Material Restraint

| Light / Environment Source | Parameters | Purpose |
| :--- | :--- | :--- |
| **Ambient Fill** | `#94A3B8`, intensity `0.42` | Prevents pure-black crushed chassis shadows while keeping chamber obsidian. |
| **Overhead Key (`DirectionalLight`)** | Position `[2, 10, 6]`, color `#E2E8F0`, intensity `1.85`, `castShadow` (`1024²` desktop / `512²` tablet / disabled mobile) | Soft architectural overhead cast shadows anchoring hardware onto plinths. |
| **Real Wing Rim (`DirectionalLight`)** | Position `[-9, 3.5, -2]`, color `#10B981`, intensity `0.55` (dimmed to `0.15` when offline; `#F59E0B` at `0.35` in Demo Sandbox) | Subtle metallic edge catch distinguishing `REAL_AGENT` wing without flooding the scene in green neon. |
| **Simulated Wing Rim (`DirectionalLight`)** | Position `[9, 3.5, -2]`, color `#8B5CF6`, intensity `0.55` (dimmed to `0.15` when idle) | Subtle metallic edge catch distinguishing `SIMULATED_ENGINE` wing. |
| **Procedural `<Environment>` (`Lightformer`)** | Resolution `256` desktop / `128` mobile; 3 restrained overhead & flank studio softboxes | Believable anisotropic metallic sheen on `brushedTitanium`, `obsidianMetal`, and `smokedGlass`. |
| **Post-Processing** | **NONE** (`ADR-036`) | Zero `EffectComposer` or `UnrealBloomPass`; crisp visual separation via PBR roughness/metalness contrast + `ACESFilmicToneMapping` (`exposure: 1.05`). |
