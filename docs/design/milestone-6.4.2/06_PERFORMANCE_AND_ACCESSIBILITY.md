# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 06 — Performance Architecture, Lazy Chunk Accounting & WCAG 2.2 Level AA Accessibility

- **Document ID:** `NP-M642-06`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Honesty Boundary:** Only the current working-tree Vite production chunk sizes in §2.1 are **currently measured** (`frontend/dist/assets/`). Every runtime FPS, percentile frame-time, draw-call, GPU-memory, and heap-drift number below is a **Target Acceptance Budget** to be empirically measured during Milestone 6.4.2 implementation & Milestone 6.4.5 live browser verification — NEVER claimed as measured results during planning.

---

## 1. WebGL Lifecycle & Resource Governance (Milestone 6.4.1 Contract)

`OverviewPage.tsx` MUST wrap `OverviewCommandScene` inside Milestone 6.4.1's `SpatialEnvironmentShell`:
- **Global Single-Active-WebGL-Context Invariant:** At any instant, NetPhantom permits **no more than one active application WebGL context globally**, across all routes, transitions, ErrorBoundary replacements, and recovery operations.
- **Zero Unmanaged Probes (`P0-01`):** `OverviewCommandScene` never creates probe `<canvas>` elements; capability detection uses `SpatialEnvironmentShell`'s stateless non-allocating API check.
- **Explicit Lifecycle & Fail-Closed Teardown (`P0-02`):** `CanvasCreationBoundary` marks `"canvas-creating"` synchronously before `<Canvas>` mounts; `OverviewLifecycleBridge` registers `{ gl, scene, stopRendering, disposeResources }` on `onCreated`; route unmount, StrictMode cycle, or `SpatialSceneErrorBoundary` replacement executes the mandatory 7-step fail-closed barrier (`500 ms` timeout, actual `getContext() !== null && isContextLost() === true` confirmation, idempotent `stopRendering()` tracking).
- **Bounded Context-Loss Recovery & CSS 3D Fallback Continuity:** Unexpected `webglcontextlost` pauses rendering and attempts bounded restoration (`<= 3,000 ms`, max `2` automatic attempts). Only if WebGL is unsupported, bounded restoration fails, the teardown gate enters `"release-failed"`, or the user selects static mode does `SpatialEnvironmentShell` mount `OverviewCss3DStage` inside `Css3DSpatialFallback`—preserving `selection`, `environmentScope`, `timeWindow`, and `activeDockTab` without data loss.

---

## 2. Verified Lazy Chunk Accounting & Production Bundle Budgets

### 2.1 Actual Current Build Chunk Inventory (`frontend/vite.config.ts` & `frontend/dist/assets/`)

Rollup `manualChunks` in `frontend/vite.config.ts` splits five vendor chunks (`three-core`, `r3f-drei-vendor`, `charts-vendor`, `radix-vendor`, `react-vendor`) while dynamic `import()` creates per-route lazy chunks. The current measured working-tree baseline and Milestone 6.4.2 target ceilings are:

| Chunk / Asset | Load Phase | Current Measured Size (Raw / Gzip) | Milestone 6.4.2 Ceiling (Gzip) | Accounting & Deferral Rule |
| :--- | :--- | :--- | :--- | :--- |
| **`index-*.js`** | Initial entry (eager) | `413.16 kB` / **`104.00 kB`** | **`<= 130 kB`** | Contains `OverviewPage`, `OverviewSpatialHud`, `OverviewCss3DStage`, `overview-view-model.ts`, `overview-presets.ts`. MUST contain **ZERO** `three`, `@react-three/*`, or `OverviewCommandScene` imports. |
| **`index-*.css`** | Initial entry (eager) | `127.45 kB` / **`36.46 kB`** | **`<= 48 kB`** | Purged Tailwind CSS 4 + Phantom Glass + print stylesheet + safe-area utilities. |
| **`react-vendor-*.js`** | Initial entry (eager) | `258.26 kB` / **`81.77 kB`** | Unchanged (zero new deps) | React 19, React DOM, React Router. |
| **`radix-vendor-*.js`** | Initial entry (eager) | `133.14 kB` / **`43.76 kB`** | Unchanged (zero new deps) | Radix UI dialogs/menus/tooltips. |
| **`charts-vendor-*.js`** | Initial entry (eager) | `434.30 kB` / **`123.76 kB`** | Unchanged (zero new deps) | Recharts / D3 used by `TelemetryChartFrame` in Overview & Local Monitor. |
| **`three-core-*.js`** | **Shared Lazy 3D** | `746.74 kB` / **`189.38 kB`** | **`<= 205 kB`** | Loaded once on first WebGL-capable 3D route and cached across all 8 routes. **0 B fetched** on `/login` or when WebGL is disabled / `staticMode === true`. |
| **`r3f-drei-vendor-*.js`** | **Shared Lazy 3D** | `371.53 kB` / **`124.31 kB`** | **`<= 135 kB`** | Shared R3F v9 / Drei v10 / three-stdlib runtime. **0 B fetched** in CSS 3D fallback. |
| **`hardware-library-*.js`** | **Shared Lazy 3D** | `20.81 kB` / **`5.02 kB`** | **`<= 16 kB`** | All 11 dual-LOD procedural hardware models (`high` & `mobile-lod`). Reused verbatim. |
| **`OverviewCommandScene-*.js`** *(Planned)* | **Route Lazy 3D** | *Not yet built* *(ref: `PhantomSimScene`: `4.06 kB` gzip)* | **`<= 16 kB`** | Bundles `OverviewCommandScene.tsx` + `OverviewArchitectureMeshes.tsx` + `overview-layout.ts` exclusively via `React.lazy` inside `renderScene()`. |

> **Honest Total Lazy 3D Transfer Accounting:** On a cold browser cache's first visit to `/` (WebGL-capable), total lazy 3D JavaScript transferred is `OverviewCommandScene-*.js` (`<= 16 kB` gzip) **plus** the one-time cached shared 3D runtime (`three-core` `189.38 kB` + `r3f-drei-vendor` `124.31 kB` + `hardware-library` `5.02 kB` = **`~318.71 kB` gzip**). Subsequent navigations to `/sim`, `/local-monitor`, `/detect`, `/ai`, `/history`, `/devices`, or `/settings` reuse the cached shared 3D runtime and fetch only their own `<= 16 kB` gzip scene chunk. On `/login` or whenever `Css3DSpatialFallback` is active, **0 bytes** of any lazy 3D chunk are fetched.

---

## 3. Measurable Runtime Performance Target Budgets (Aligned 1-to-1 with Document `07`)

| Metric Category | Desktop (`1920×1080` & `1440×900`, `DPR 1..2`) | Compact Desktop (`1366×768` & `1024×768`, `DPR <= 1.75`) | Tablet (`768×1024`, `DPR <= 1.5`) | Mobile (`390×844` & `360×800`, `DPR 1.25`, `4×` CPU throttle) |
| :--- | :--- | :--- | :--- | :--- |
| **Simultaneous Active WebGL Contexts** | **`<= 1` globally** (`0` after unmount) | **`<= 1` globally** (`0` after unmount) | **`<= 1` globally** (`0` after unmount) | **`<= 1` globally** (`0` in CSS 3D fallback / unmount) |
| **Idle Render Rate (`frameloop="demand"`, `5.0 s` window)** | **`0` renders/sec** (`frameDelta === 0`) | **`0` renders/sec** (`frameDelta === 0`) | **`0` renders/sec** (`frameDelta === 0`) | **`0` renders/sec** (incl. `SpatialBottomSheet` `expanded`) |
| **Interactive Frame Time — `p50` (Median)** | **`<= 18.2 ms`** (`>= 55 FPS`) | **`<= 18.2 ms`** (`>= 55 FPS`) | **`<= 22.2 ms`** (`>= 45 FPS`) | **`<= 22.2 ms`** (`>= 45 FPS`) |
| **Interactive Frame Time — `p95`** | **`<= 25.0 ms`** (`>= 40 FPS`) | **`<= 25.0 ms`** (`>= 40 FPS`) | **`<= 30.0 ms`** (`>= 33 FPS`) | **`<= 33.3 ms`** (`>= 30 FPS`) |
| **Interactive Frame Time — `p99`** | **`<= 33.3 ms`** (`>= 30 FPS`) | **`<= 33.3 ms`** (`>= 30 FPS`) | **`<= 40.0 ms`** (`>= 25 FPS`) | **`<= 45.0 ms`** (`>= 22 FPS`) |
| **Draw Calls (`gl.info.render.calls`)** | **`<= 140`** (hard cap `<= 180`) | **`<= 140`** (hard cap `<= 180`) | **`<= 120`** (hard cap `<= 150`) | **`<= 50`** (hard cap `<= 60`; single active wing, `<= 6` `mobile-lod` nodes) |
| **Renderer Resource Counts (`gl.info.memory` — Integers ONLY)** | `geometries <= 160`, `textures <= 12` | `geometries <= 160`, `textures <= 12` | `geometries <= 140`, `textures <= 10` | `geometries <= 60`, `textures <= 6` |
| **Estimated Geometry Buffer Memory (`estimateGeometryBufferBytes`)** | **`<= 10 MB`** | **`<= 10 MB`** | **`<= 8 MB`** | **`<= 4 MB`** |
| **Estimated Texture & Shadow Memory (`estimateTextureAndTargetBytes`)** | **`<= 12 MB`** (incl. `1024²` shadow map; `resolvedTextureBytes` separate from MSAA) | **`<= 12 MB`** (incl. `1024²` shadow map) | **`<= 6 MB`** (incl. `512²` shadow map) | **`<= 2 MB`** (baked contact disc; zero shadow map pass) |
| **Browser GPU-Process Memory Delta (Chrome Task Manager)** | **`<= 120 MB`** over baseline tab | **`<= 120 MB`** over baseline tab | **`<= 100 MB`** over baseline tab | **`<= 70 MB`** over baseline tab |
| **10× Route-Loop Post-GC JS Heap Drift** | **`<= 15 MB`** | **`<= 15 MB`** | **`<= 15 MB`** | **`<= 10 MB`** |

> **GPU Metric Separation Rule (`NP-P64-09` / `P64-MAJ-06`):** `gl.info.memory` (`geometries`, `textures`) MUST ALWAYS be reported strictly as integer object counts—NEVER as megabytes. CPU-side buffer/texture estimates (`gpu-metrics.ts`) and Chrome Task Manager `GPU Process` memory MUST ALWAYS be reported in separate columns.

---

## 4. Standardized Benchmark Protocol (Warm-Up, Duration, Hardware Profile & Percentiles)

All live Chromium measurements (executed against the production build via `npm run preview`, never dev-mode HMR) MUST follow this exact protocol (enforced identically in Document `07` §3):

1. **Warm-Up Phase (Strictly Excluded from Metrics):**
   - Load `/` with authenticated data hydrated, wait for first committed WebGL render (`gl.info.render.frame >= 1`), and execute a **`2.0 s` warm-up** including one `CAM-01 -> CAM-02 -> CAM-01` preset sweep so JIT compilation, WebGL shader program linking, and initial shadow-map allocation settle prior to measurement.
2. **Measurement Windows:**
   - **Idle Demand Pause Window (`5.0 s`):** After warm-up settles, sample `gl.info.render.frame` at `t = 0.0 s` and `t = 5.0 s` across four idle conditions: (a) undisturbed visible tab, (b) `document.visibilityState === "hidden"`, (c) scrolled offscreen (`IntersectionObserver`), and (d) mobile `SpatialBottomSheet` `expanded`. Pass requires `frameDelta === 0`.
   - **Interactive Orbit & Preset Sweep Window (`10.0 s`):** Continuously drive scripted OrbitControls drag sweeps plus `CAM-01 -> CAM-02 -> CAM-03 -> CAM-04 -> CAM-01` transitions for **`10.0 s`**, capturing every `requestAnimationFrame` delta $\Delta t_i$ via Chrome DevTools / CDP Performance trace.
   - **10× Route-Loop Stability Window:** Navigate `/` → `/sim` → `/local-monitor` → `/` **`10` consecutive cycles** (`500 ms` dwell per route), invoking CDP `HeapProfiler.collectGarbage` immediately after warm-up (baseline) and after cycle 10.
3. **Mandatory Percentile Reporting:**
   - Report sample count `N`, **`p50` (median)**, **`p95`**, and **`p99`** frame times in milliseconds (`ms`), alongside derived `p50` and `p95` FPS (`1000 / ms`). Mean FPS alone is NOT an acceptable acceptance metric.
4. **Mandatory Hardware & Runtime Profile Disclosure:**
   - Every benchmark report MUST record: OS & version, exact Chromium version, `WEBGL_debug_renderer_info` (`UNMASKED_VENDOR_WEBGL` & `UNMASKED_RENDERER_WEBGL`), hardware GPU vs. ANGLE/SwiftShader software-rasterizer classification, host CPU model / core count / RAM, viewport dimensions, DPR, and CDP CPU throttle multiplier (`1×` desktop/tablet, `4×` mobile).
   - **Software Rasterizer Gate:** Results captured on SwiftShader / software WebGL are valid for WebGL lifecycle, draw-call, resource-count, and heap-drift verification, but MUST be explicitly flagged and CANNOT substitute for hardware-accelerated GPU FPS sign-off.

---

## 5. WCAG 2.2 Level AA Accessibility Specification

Runtime WCAG 2.2 Level AA compliance will NOT be claimed until automated `axe-core`, keyboard-only traversal, and screen-reader parity verification pass. The following testable requirements govern Milestone 6.4.2 implementation:

| Accessibility Requirement | WCAG 2.2 Criterion | Concrete Implementation in Orbital Command Chamber |
| :--- | :--- | :--- |
| **Screen-Reader DOM Parity for 3D Canvas** | SC 1.1.1, 4.1.2 | WebGL `<Canvas>` container has `aria-hidden="true"`. Paired **Spatial Entity Roster** inside `OverviewSpatialHud` exposes every interactive Real host/gateway/probe boundary, Simulated fleet device, active incident, and System Status subsystem as semantic `<button>` elements with `aria-pressed`, descriptive `aria-label` (including provenance + status + anomaly count), and keyboard navigation. |
| **Accessible Meters & Epistemic Labels** | SC 4.1.2, 4.1.3 | Both Wing Readiness Capsules render `RadialHealthGauge` with `role="meter"`, `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow`, `aria-valuetext`, and explicit deterministic-readiness disclosure (never SLA uptime or probability). Polling updates, scope switches, and selection focus changes announce calmly via `aria-live="polite"`; API failures render `role="alert"`. |
| **Keyboard Navigation, Character-Key Safety & Zero Traps** | SC 2.1.1, 2.1.2, 2.1.4, 2.4.3 | Full keyboard control via `Tab` / `Shift+Tab`, `1`–`4` (`CAM-01..04`), `R` (Reset Current Camera View), `[` / `]` entity stepping, `I` inspector toggle, `D` dock toggle, and `Esc` close. Single-key shortcuts are strictly suppressed by `isEditableOrModalFocus(e)` whenever modifiers, editable inputs, or `[aria-modal="true"]` dialogs are active, and every shortcut has a visible button equivalent. |
| **Focus Visibility & Not Obscured** | SC 2.4.7, 2.4.11, 2.4.13 | `:focus-visible { outline: 2px solid #60A5FA; outline-offset: 2px; }` on every interactive button/tab/row. Analytical Dock, `GlassInspector`, and `SpatialBottomSheet` scroll containers apply `scroll-padding-top: 72px` and `scroll-padding-bottom: calc(72px + env(safe-area-inset-bottom, 0px))`. |
| **Dragging Movements Alternative & Target Size** | SC 2.5.7, 2.5.8 | Orbit camera drag has `CAM-01..04` + Reset View button and keyboard alternatives; Mobile `SpatialBottomSheet` drag has `>= 44×44px` `Peek / Half / Expanded` buttons and modal `inert` + `aria-hidden` isolation + focus trap + focus restoration (inherited directly from Milestone 6.4.1). |
| **Contrast & Non-Color Encoding** | SC 1.4.1, 1.4.3, 1.4.11 | All dense data (telemetry charts, incident rows, activity timeline, inspector tables) sit strictly inside opaque Plane 3 `#0E1525` wells (`#F1F5F9` text = `15.8:1` contrast). Provenance and severity ALWAYS pair color with text badges (`REAL AGENT`, `SIMULATED`, `CRITICAL`, `DEGRADED`, `OFFLINE`) and distinct `frontend/src/components/icons/netphantom-icons.tsx` SVGs. |
| **Reduced Motion (`prefers-reduced-motion: reduce`)** | Motion Safety (`P64-CRIT-02`) | Keeps the 3D WebGL Orbital Command Chamber **mounted, static, and directly manipulable** (`frameloop="demand"`, 1-frame instant camera snaps, zero LED pulse, zero ambient drift). **NEVER** switches WebGL-capable users to CSS 3D fallback solely for reduced motion! |
| **Reduced Transparency (`prefers-reduced-transparency: reduce`)** | Visual Legibility (`ADR-020`) | All `GlassSurface` L1/L2/L3 floating capsules, inspector, and bottom sheet automatically fall back to opaque `#0E1525` / `#141D31` with crisp `#2A3A57` borders. |
| **Print Stylesheet (`UX-DEC-03`)** | Print Ergonomics | `@media print` hides the 3D canvas (`Plane 0`) and `.no-print` camera chrome while rendering clean light-mode Overview summary metrics and active incidents table. |
