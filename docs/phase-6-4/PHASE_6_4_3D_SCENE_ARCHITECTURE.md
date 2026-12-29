# NetPhantom — Phase 6.4 3D Scene Architecture
## Full 3D Spatial Application · Three.js · React Three Fiber v9 · Drei v10

- **Document ID:** `NP-P64-04` *(Revised for Full 3D Spatial Vision)*
- **Approved Stack (Unchanged):** `three ^0.188.0`, `@react-three/fiber ^9.8.2`, `@react-three/drei ^10.7.9`
- **Core Architectural Principle:** Every primary NetPhantom route mounts a dedicated, lazy-loaded 3D spatial environment governed by the global single-WebGL-context invariant — *"At any instant, NetPhantom permits no more than one active application WebGL context globally, across all routes, transitions, ErrorBoundary replacements, and recovery operations"* — strictly separated from domain/API logic and blind to `FaultScenario` (`ADR-012`).

---

## 1. Eight Module-Specific 3D Environments (Global Single-WebGL-Context Discipline)

Giving **every primary module** its own distinct 3D environment delivers a genuine full-3D spatial application while remaining subject to NetPhantom's global invariant (**at any instant, NetPhantom permits no more than one active application WebGL context globally, across all routes, transitions, ErrorBoundary replacements, and recovery operations**), enforced via `SpatialEnvironmentShell`'s 7-step fail-closed context-release teardown barrier (§3.1):

| # | Route | 3D Scene Component (Lazy Chunk) | Lighting Rig | Spatial Subject & Data Binding | Render Loop Policy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `/` (**Overview**) | `OverviewCommandScene` | `hardware_studio` (dual emerald/violet wing rims) | Dual-wing command floor: Real Local host+gateway + probe-boundary markers + Simulated fleet cluster driven by `/api/v1/telemetry/overview` & `/simulations/sessions` | `frameloop="demand"` (animates only on camera focus/transition or live telemetry pulse) |
| 2 | `/detect` (**PhantomDetect**) | `AnomalySignalScene` | `neutral_inspection` | Concentric `2σ / 3σ / 5σ+` radar-free precision calibration rings with hardware silhouettes & vertical severity pillars bound to `/api/v1/diagnostics/anomalies` | `frameloop="demand"` (snaps/lerps on anomaly selection or new anomaly arrival) |
| 3 | `/ai` (**PhantomAI**) | `DiagnosticBlastScene` | `diagnostic_focus` | Interactive 3D Blast-Radius topology (`SIMULATED_ENGINE` graph or `REAL_AGENT` canonical 4-hop `local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target` chain with explicit inferred-boundary markers) bound strictly to `incident.blast_radius` & `evidence` | `frameloop="demand"` (animates on node/citation focus or subtle root beacon) |
| 4 | `/history` (**Diagnostic History**) | `ForensicVaultScene` | `technical_rim` | Perspective 3D Temporal Corridor of obsidian-and-glass incident monoliths ordered chronologically along depth axis bound to `/api/v1/diagnostics/incidents` | `frameloop="demand"` (camera glides along corridor when row/monolith selected) |
| 5 | `/sim` (**PhantomSim**) | `PhantomSimScene` *(Committed + Extended)* | `hardware_studio` | Interactive 50-node / 100-link enterprise network world + Edit Mode + blind `DiagnosticSignalOverlay` | Continuous ONLY when `session.status === "RUNNING"`; demand-paused when `PAUSED`/`STOPPED` |
| 6 | `/local-monitor` (**Local Monitor**) | `SpatialHardwareViewport` *(Committed + Polished)* | `hardware_studio` | Macro studio plinth for `NP-3D-GW-01` / `NP-3D-WS-01`, `CAM-01..04`, live LEDs & port callouts bound to `/api/v1/agents` & `/telemetry/series` | Continuous ONLY when agent `ONLINE` & visible; demand-paused when `OFFLINE` |
| 7 | `/devices` (**Device Center**) | `HardwareShowroomScene` | `spatial_ambient` | Interactive studio turntable pedestal showcasing selected real/virtual hardware asset (`NP-3D-GW-01`..`NP-3D-CGW-01`) with dimmed fleet pedestals | `frameloop="demand"` (renders on orbit drag, asset swap, or preset click) |
| 8 | `/settings` (**Settings**) | `SystemCoreScene` | `technical_rim` | Architectural 3-tier Runtime Core assembly (PostgreSQL 16 module, Embarko HTTP Polling module, Gemini/Deterministic Intelligence module) reflecting `/api/v1/settings/system` | `frameloop="demand"` (zero continuous GPU burn; updates cleanly on preference/system change) |

---

## 2. Shared Spatial Engine Core (`frontend/src/components/spatial/`)

To prevent code duplication and keep lazy chunks compact (`<= 12–16 kB` gzip per scene), all 8 environments compose from one shared spatial foundation:

```mermaid
flowchart TD
    SHELL["SpatialEnvironmentShell\n(ErrorBoundary + WebGL Probe + Visibility Pause + Mobile LOD Gate)"]
    SHELL -->|"WebGL Available"| CV["R3F Canvas\n(ACESFilmicToneMapping, Single Active Context, Adaptive DPR)"]
    SHELL -->|"WebGL Unavailable / Context Lost"| CSS3D["CSS 3D Perspective Spatial Fallback\n(Layered Glass + Perspective Plinth + Precision SVG Hardware)"]
    CV --> RIG["NetworkLightingRig\n(5 Calibrated Studio Presets)"]
    CV --> STAGE["Module Environment Floor\n(Studio Floor / Sigma Rings / Temporal Corridor / Plinth)"]
    CV --> CAM["SpatialCameraController\n(Damped Orbit + 340ms Preset Lerp + Touch Gestures)"]
    CV --> LIB["Shared 11-Asset PBR Hardware Library\n(hardware-library.tsx + LOD Simplified Variants)"]
    CV --> CON["NetworkConnection & DiagnosticSignalOverlay\n(Blind Observable Signals Only — ADR-012)"]
```

### Shared Spatial Foundation Extensions
1. **`SpatialEnvironmentShell.tsx`** *(new shared wrapper)*:
   - Probes WebGL capability once per session; detects `webglcontextlost`; pauses rendering when `document.visibilityState === "hidden"` or canvas leaves viewport (`IntersectionObserver`).
   - Passes `lodTier: "desktop" | "tablet" | "mobile"` to every 3D scene so mobile renders simplified geometry + lower DPR (`[1, 1.25]`, shadows off or baked contact disc) instead of dropping back to a flat 2D dashboard.
   - Renders `CSS 3D Perspective Spatial Fallback` ONLY when WebGL is unsupported or permanently lost.
2. **`materials.ts` (Shared Material Pool)**:
   - One `NetPhantomPbrMaterials` instance per active route, deterministically disposed on route unmount.
   - Zero heavy post-processing (`EffectComposer` / `UnrealBloomPass` prohibited by `ADR-036`) — crisp industrial aesthetics come from PBR metalness/roughness contrast + `ACESFilmicToneMapping`.
3. **`hardware-library.tsx` (Dual-LOD Procedural Geometry)**:
   - Supports `detailLevel?: "high" | "mobile-lod"` prop on all 11 hardware models (`NP-3D-GW-01`..`NP-3D-CGW-01`):
     - `"high"` (Desktop/Tablet): Full port matrices, louvers, rack rails, smoked glass bevels (`1,200–3,200` tris, instanced where repeated).
     - `"mobile-lod"` (Mobile `<768px`): Clean chamfered chassis silhouette, key metallic faceplate contrast, smoked-glass strip, and authentic state LED (`250–650` tris — `~4–5x` lighter GPU cost while preserving unmistakable hardware form factor!).

---

## 3. Global Single-WebGL-Context Invariant, Teardown Barrier & Context-Loss Lifecycle

### 3.1 Target Global Invariant (`<= 1` Active WebGL Context At Any Instant)
**Target Architectural Invariant:** At any instant, NetPhantom permits no more than one active application WebGL context globally, across all routes, transitions, ErrorBoundary replacements, and recovery operations (including `React.Suspense` lazy loading, scene replacement, and unmount cleanup). *(Honesty boundary: this invariant is a design requirement and must be empirically proven by Milestone 6.4.1/6.4.5 browser and teardown-barrier tests rather than assumed from `gl.dispose()` alone.)*

#### 7-Step Explicit Context-Release Teardown Barrier (`SpatialEnvironmentShell`)
Because `gl.dispose()` alone only frees Three.js internal caches and does **not** guarantee immediate destruction of the underlying browser `WebGLRenderingContext`/`WebGL2RenderingContext`, `SpatialEnvironmentShell` maintains a module-level singleton gate (`activeWebGLOwnerId: string | null`, `teardownInProgress: boolean`) and enforces an explicit **7-step teardown barrier** before any incoming `<Canvas>` may mount:
1. **Stop Rendering & Invalidate Pending Frame Work:** Cancel any scheduled `requestAnimationFrame` / `invalidate()` callbacks and freeze `useFrame` handlers immediately (`teardownInProgress = true`).
2. **Dispose Scene-Owned Resources:** Deterministically call `.dispose()` on all scene-owned `BufferGeometry`, `InstancedMesh`, `NetPhantomPbrMaterials`, `Texture`, and render targets.
3. **Dispose Renderer:** Call `gl.dispose()` on the Three.js `WebGLRenderer`.
4. **Explicitly Release the WebGL Context:** Invoke `gl.forceContextLoss()` (Three.js's supported `WEBGL_lose_context` wrapper) while setting an internal `intentionalTeardown = true` flag so the shell does **not** trigger `webglcontextlost` restoration during intentional unmount.
5. **Confirm Context Release:** Verify actual context release via **both** the `webglcontextlost` lifecycle signal (when fired synchronously/asynchronously on the outgoing `<canvas>`) AND `gl.getContext().isContextLost() === true` (with a bounded `500 ms` confirmation check).
6. **Release Gate & Notify Waiting Shells:** **Only after** context release is confirmed (`isContextLost() === true`), clear `activeWebGLOwnerId = null`, set `teardownInProgress = false`, and notify the next waiting `SpatialEnvironmentShell` to mount its `<Canvas>`.
7. **Fail-Closed Gate on Timeout/Error:** If context-release confirmation times out (`> 500 ms`) or throws an error, **do NOT silently clear `activeWebGLOwnerId`** while an old context may still be active. Keep the gate locked in `"release-failed"` state and fall back the incoming route cleanly to the **CSS 3D Perspective Spatial Fallback** with a safe manual retry option.

#### Mandatory Edge-Case Behavior
| Scenario | Required `SpatialEnvironmentShell` Behavior |
| :--- | :--- |
| **React StrictMode Mount/Unmount Cycles** | In dev StrictMode double-invoke (`mount -> unmount -> remount`), the first unmount executes the full 7-step teardown barrier; the second mount waits on the gate until `activeWebGLOwnerId === null` (`isContextLost() === true` confirmed) before creating a new context. |
| **ErrorBoundary Replacement** | `ErrorBoundary.componentDidCatch` unmounts the failed `<Canvas>` and executes the **exact same mandatory 7-step fail-closed teardown barrier** as normal route transitions: stop rendering, dispose scene resources and renderer, explicitly call `gl.forceContextLoss()`, confirm `isContextLost() === true` (within `500 ms`), and release `activeWebGLOwnerId` **only** after confirmation. If confirmation fails or times out (`> 500 ms`), the gate stays locked (fail-closed) and the shell activates the CSS 3D Perspective Spatial Fallback. No special ErrorBoundary path may bypass the global invariant. |
| **Rapid Route Changes (`A -> B -> C`)** | Each shell carries a monotonic `mountToken`; if Route B unmounts before Route A's teardown finishes, Route B cancels its pending mount subscription cleanly and Route C awaits the same single gate — preventing out-of-order double mounts. |
| **Context Loss During Route Teardown** | Because `intentionalTeardown = true` is set in Step 4, `webglcontextlost` does NOT call `event.preventDefault()` or enter `"restoring"` — it serves as confirmation for Step 5 and allows immediate clean gate release. |
| **Failed Context-Release Confirmation** | Gate remains fail-closed (never silently releasing while `isContextLost() === false`), activates **CSS 3D Perspective Spatial Fallback** for the active route, and logs a structured diagnostic warning. |
| **User-Triggered Renderer Retry** | Clicking *"Retry 3D Renderer"* (after `5s` cooldown, bounded retry budget) re-checks `activeWebGLOwnerId === null && !teardownInProgress` (or re-attempts `forceContextLoss()` if an orphaned context reference exists) before permitting a fresh `<Canvas>` mount. |

### 3.2 Bounded WebGL Context-Loss & Recovery Lifecycle (Unexpected Runtime Loss)
When a GPU driver reset or browser resource pressure fires an **unintentional** `webglcontextlost` (`intentionalTeardown === false`), `SpatialEnvironmentShell` executes one consistent 7-step lifecycle:
1. **Detect Context Loss:** `webglcontextlost` listener calls `event.preventDefault()` (mandatory per WebGL specification to permit browser restoration) and transitions shell state to `"restoring"`.
2. **Pause Scene Rendering:** Immediately suspend all `useFrame` / `invalidate()` work while preserving `selectedEntity`, `cameraPreset`, module state, and user navigation.
3. **Attempt Browser-Supported Restoration:** Wait for the `webglcontextrestored` event; upon receipt, re-instantiate `NetPhantomPbrMaterials` and geometries cleanly and resume rendering.
4. **Apply Bounded Recovery Policy:** Enforce a `3,000 ms` restoration timeout and a maximum of `2` automatic recovery attempts per session.
5. **Activate CSS 3D Fallback on Failure:** If restoration times out or exceeds the retry budget, execute the teardown barrier (`dispose()` + `forceContextLoss()` without `preventDefault()`, confirming `isContextLost() === true`) before releasing `activeWebGLOwnerId` and activating the **CSS 3D Perspective Spatial Fallback**.
6. **Preserve State:** Selected device, incident, camera preset, and route URL remain completely intact across restoration or fallback.
7. **Provide Safe Retry Path:** Render a non-alarming status pill (*"3D renderer paused — CSS 3D spatial view active"*) with an explicit **"Retry 3D Renderer"** button (guarded by a `5s` cooldown and bounded retry counter).

### 3.3 Demand-Driven Rendering & Instancing Guarantees
- **Demand-Driven Default (`frameloop="demand"`):** 6 of the 8 environments (`Overview`, `PhantomDetect`, `PhantomAI`, `History`, `Device Center`, `Settings`) run strictly in `frameloop="demand"`, triggering WebGL frames ONLY during user orbit/drag, camera transitions (`340ms`), or backend telemetry/incident updates — keeping idle GPU utilization at **~0%**.
- **Instanced Geometry:** Repeated meshes (24-port switch RJ45 arrays, 14 gateway louvers, temporal corridor pillars, sigma calibration ticks) use `THREE.InstancedMesh` to keep draw calls well under budget (`<= 180` desktop, `<= 60` mobile).
