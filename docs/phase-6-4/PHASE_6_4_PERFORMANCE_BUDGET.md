# NetPhantom — Phase 6.4 Performance & Embarko Constraints Budget
## Full 3D Spatial Performance · Single-Context Hygiene · 256 MiB Backend Preservation

- **Document ID:** `NP-P64-09` *(Revised for Full 3D Spatial Vision)*
- **Honesty Boundary:** Only the Vite production chunk sizes from commit `21599ac` are **currently measured**. All Phase 6.4 runtime GPU, FPS, draw-call, and heap-drift figures below are **Target Acceptance Budgets** to be empirically measured and verified in Milestone 6.4.5 — never reported as achieved performance prior to measurement.
- **Hard Infrastructure Constraints:**
  - **Backend Memory Ceiling (Embarko):** `<= 256 MiB` RSS zero-swap (Phase 6.4 adds **0 bytes** of backend RAM overhead; `MEM-03`–`MEM-05` gates remain mandatory for optional ML deployment).
  - **Realtime Transport:** Embarko HTTP polling (`ADR-019`) — zero mandatory WebSockets, zero Redis/Kafka/Celery.
  - **Frontend Delivery:** Static Vite production bundle (`dist/`), self-hosted WOFF2 fonts, zero external CDN runtime dependencies.

---

## 1. Frontend Bundle & Lazy Chunk Budget (Measured `21599ac` vs. Phase 6.4 Target Ceiling)

| Chunk / Asset | Measured Baseline (`21599ac`, gzip) | Phase 6.4 Target Ceiling (gzip) | Enforcement Rule |
| :--- | :--- | :--- | :--- |
| Main App Entry (`index-*.js`) | `106.51 kB` *(Measured)* | `<= 130 kB` | **ZERO** Three.js / R3F / Drei imports in main entry chunk; `SpatialEnvironmentShell` lazy-loads route scenes via `React.lazy`. |
| CSS Bundle (`index-*.css`) | `36.73 kB` *(Measured)* | `<= 48 kB` | Tailwind CSS 4 purged tokens + Phantom Glass + CSS 3D fallback classes. |
| `three-core` (shared lazy) | `196.09 kB` *(Measured)* | `<= 205 kB` | Loaded once and cached across all 8 routes. |
| `r3f-drei-vendor` (shared lazy) | `128.18 kB` *(Measured)* | `<= 135 kB` | Tree-shaken Drei imports (`OrbitControls`, `Html`, `ContactShadows` only). |
| `hardware-library` (shared lazy) | `4.32 kB` *(Measured)* | `<= 16 kB` | All 11 procedural PBR hardware models (`+NP-3D-CGW-01`) with `high` & `mobile-lod` tiers. |
| Per-Module Scene Chunks (8 lazy scenes) | `4.16 kB` (`PhantomSimScene`, *Measured*) | `<= 16 kB` each | Each module scene imports shared `hardware-library`, `materials.ts`, and `NetworkLightingRig` — zero duplicated geometries or materials. |
| Custom Technical SVG Icons (`netphantom-icons`) | `0 kB` *(Not yet built)* | `<= 4 kB` | Pure inline SVG paths, zero external icon dependency added. |

---

## 2. Runtime GPU, Frame-Rate & WebGL Context Target Budgets *(Pending 6.4.5 Measurement)*

| Metric | Desktop Target (`>=1024px`) | Tablet Target (`768–1023px`) | Mobile Target (`360–767px`, Simplified 3D LOD) |
| :--- | :--- | :--- | :--- |
| **Simultaneous Active WebGL Contexts (Global Invariant)** | **`<= 1` at any instant** | **`<= 1` at any instant** | **`<= 1` at any instant** (`0` in CSS 3D fallback) |
| **Canvas DPR Clamping** | `[1, 2]` (`[1, 1.75]` compact) | `[1, 1.5]` | `[1, 1.25]` |
| **Shadow Policy** | `PCFSoftShadowMap 1024²` | `PCFSoftShadowMap 512²` | Baked radial contact disc (zero realtime shadow map pass) |
| **Interactive Frame Rate** | `>= 55 FPS` (50-node arena) | `>= 45 FPS` | `>= 45 FPS` (simplified `mobile-lod`, `<= 16` focus nodes) |
| **Idle Render Rate (Demand-Paused / Hidden Tab / Expanded Mobile Sheet)** | **0 renders/sec** (`frameloop="demand"`) | **0 renders/sec** | **0 renders/sec** |
| **Draw Calls** | `<= 180` (instanced ports/louvers/monoliths) | `<= 150` | `<= 60` (`mobile-lod` meshes) |
| **Renderer Resource Counts (`gl.info.memory`)** | `geometries <= 220`, `textures <= 16` | `geometries <= 180`, `textures <= 12` | `geometries <= 80`, `textures <= 8` |
| **Estimated Geometry Buffer Memory** | `<= 16 MB` | `<= 12 MB` | `<= 6 MB` |
| **Estimated Texture & Shadow Memory** | `<= 16 MB` (incl. `1024²` shadow map) | `<= 8 MB` (incl. `512²` shadow map) | `<= 4 MB` (contact disc only) |
| **Browser GPU-Process Memory (Chrome Task Manager)** | `<= 140 MB` delta over baseline tab | `<= 110 MB` delta | `<= 80 MB` delta |
| **Post-Processing Passes** | **0** (`ADR-036` — zero default UnrealBloom) | **0** | **0** |
| **10× Route-Loop Post-GC JS Heap Drift** | `<= 15 MB` | `<= 15 MB` | `<= 10 MB` |

---

## 3. Reproducible Performance Measurement Methodology (Milestone 6.4.5)

All measurements MUST be executed against the production Vite build (`npm run preview`) with deterministic Playwright / Chrome DevTools Protocol (CDP) instrumentation across two hardware profiles:
- **Desktop Profile:** `1920×1080` & `1440×900`, `DPR=1..2`, Chromium with hardware/ANGLE WebGL enabled.
- **Mobile Profile:** `390×844` & `360×800`, `DPR=1.25`, CDP `Emulation.setCPUThrottlingRate(4)` (4× CPU slowdown).

| Metric | Reproducible Measurement Procedure | Pass Condition |
| :--- | :--- | :--- |
| **WebGL Context Count & Teardown Barrier** | Instrument `HTMLCanvasElement.prototype.getContext` and `SpatialEnvironmentShell` gate in Playwright/Vitest across 10× 8-route loops, React StrictMode double-mount, ErrorBoundary swaps (mandatory fail-closed barrier, zero bypass), and rapid route changes (`A->B->C`). Verify outgoing `gl.getContext().isContextLost() === true` BEFORE incoming `<Canvas>` mounts, and verify fail-closed CSS 3D fallback when release confirmation exceeds the canonical `500 ms` timeout. | Peak simultaneous non-lost contexts `<= 1` at every timestamp; zero premature gate releases. |
| **Draw Calls** | Expose read-only `window.__NP_RENDER_STATS__` (dev/QA flag only) reading `gl.info.render.calls` during 50-node desktop and 16-node mobile scenes. | Calls `<= 180` desktop / `<= 60` mobile. |
| **Renderer Resource Counts (`gl.info.memory`)** | Read `gl.info.memory.geometries` and `gl.info.memory.textures` directly from Three.js `WebGLInfo` (reported strictly as integer resource counts — NEVER as MB). | `geometries <= 220` desktop / `<= 80` mobile; `textures <= 16` desktop / `<= 8` mobile; zero monotonic growth after route cycling. |
| **Estimated Geometry Buffer Memory** | Traverse active scene `BufferGeometry` objects, counting each unique `BufferGeometry` allocation **once** and deduplicating shared `BufferAttribute` / `InterleavedBuffer` backing typed arrays (`attr.array`) so shared buffers are never double-counted. Sum `byteLength` across all unique vertex attributes, `geometry.index` buffers, and instance buffers (`InstancedBufferAttribute`, `InstancedMesh.instanceMatrix`, `instanceColor`) where allocated. | `<= 16 MB` desktop / `<= 6 MB` mobile. |
| **Estimated Texture & Shadow Memory** | Deduplicate active `Texture` and `WebGLRenderTarget` allocations by object identity and sum per-allocation byte estimates from actual dimensions (`width`, `height`, `depth`), actual pixel `format`/`type`/`internalFormat`, actual per-level mipmap chain dimensions (when mipmaps are generated/allocated — NOT a universal `1.33×` multiplier), cube-map faces (`6` faces for `CubeTexture`), array/3D texture layers, compressed block formats (block dimensions × bytes-per-block where used), render-target color/depth/stencil attachments, and multisampling (`samples` / MSAA renderbuffers) where applicable. | `<= 16 MB` desktop / `<= 4 MB` mobile. |
| **Browser GPU-Process Memory** | Record Chrome Task Manager `GPU Process` memory before opening NetPhantom and after exercising all 8 3D routes (reported strictly separately as a browser-level process metric — NEVER conflated with CPU-side estimates or Three.js resource counts). | Delta `<= 140 MB` desktop / `<= 80 MB` mobile. |
| **Interactive FPS** | Record a 5-second Chrome DevTools Performance trace (`requestAnimationFrame` frame deltas) during continuous orbit drag and `RUNNING` 50-node simulation (or 16-node mobile focus). | Median/p50 FPS `>= 55` desktop, `>= 45` mobile. |
| **Idle Rendering** | Sample `gl.info.render.frame` at `t=0s` and `t=5s` while undisturbed on all 6 demand-driven routes, paused `PhantomSim`, offline `Local Monitor`, hidden tab (`visibilityState="hidden"`), and expanded mobile sheet. | `frameDelta === 0` (0 renders/sec). |
| **JS Heap Drift** | Execute `HeapProfiler.collectGarbage` via CDP before and after 10× consecutive navigation through all 8 routes (`/ -> /detect -> /ai -> /history -> /sim -> /local-monitor -> /devices -> /settings`). | Post-GC `JSHeapUsedSize` delta `<= 15 MB` desktop / `<= 10 MB` mobile. |

> **GPU Memory Estimation Limitations:** JavaScript/WebGL2 cannot directly query exact physical VRAM bytes allocated by the OS GPU driver (`gl.info.memory` reports integer object counts only). CPU-side geometry and texture byte totals are deterministic lower-bound estimates derived from inspected Three.js buffer and texture metadata. Unsupported or unavailable allocation details — including GPU driver internal alignment/tiling padding, opaque external/browser-managed textures, default canvas backbuffer/MSAA swap-chain allocations not exposed as `WebGLRenderTarget`, and compiled shader/program caches — are explicitly excluded from CPU-side estimates and captured separately at process granularity by Chrome Task Manager `GPU Process` memory.

---

## 4. Mandatory Resource Disposal & Teardown Barrier Rules

1. Every `THREE.BufferGeometry`, `THREE.Material`, `THREE.InstancedMesh`, `Texture`, and `NetPhantomPbrMaterials` instance created in a route scene MUST be disposed deterministically in its paired `useEffect` unmount cleanup, followed by `gl.dispose()` and explicit `gl.forceContextLoss()` + `isContextLost() === true` confirmation before releasing `activeWebGLOwnerId` (`SpatialEnvironmentShell` 7-step teardown barrier).
2. `SpatialEnvironmentShell` hooks `document.visibilitychange`, `IntersectionObserver`, and mobile bottom-sheet `expanded` state so invisible canvases immediately halt rendering.
