# NetPhantom — Milestone 6.4.5: Live Chromium & WebGL Acceptance Report (Post-Review Corrected)

- **Milestone:** `Phase 6.4 — Milestone 6.4.5` (Live Chromium & WebGL Acceptance Verification — Independent Review Corrections Applied)
- **Overall Acceptance Gate Verdict:** **CONDITIONAL / BLOCKED FOR FULL 8-ENVIRONMENT ACCEPTANCE**
  - **Live Chromium WebGL2 Foundation Lifecycle & Performance Harness:** **PASS** (`peakActiveGlobalContexts: 1`, `peakActiveManagedContexts: 1`, `currentlyActiveContexts: 0`, `lostContexts: 14/14`, `perf_stage_activeAfter: 0`, `multiple_three_warning_present: false`, throwing `stopRendering()` + idempotent retryable recovery verified in live Chrome).
  - **Authenticated 8-Environment Spatial UX & Per-Route Performance:** **BLOCKED** because (1) local Docker Desktop / PostgreSQL 16 staging backend is unavailable (authentication was not bypassed and `0` production requests were made), and (2) Milestones `6.4.2`–`6.4.4` have not yet been implemented (6 of 8 spatial environments do not yet exist).
- **Governance:** Verification-only. Zero application source, backend, database, API, or dependency changes. Zero commits or pushes. Milestone 6.4.2 has NOT started.

---

## 1. Independent Review Corrections Resolved

| Finding | Previous Issue | Root Cause & Exact Resolution | Corrected Live Chrome Measurement |
| :--- | :--- | :--- | :--- |
| **`P0` — Global WebGL Ownership** | `peakActiveContexts: 2` | Previous harness Test C created a second `THREE.WebGLRenderer` while `activeGl` was alive. Instrumented every created context with full `contextLedger` distinguishing `managed-app` vs `harness` contexts, created, active, and lost counts. | `totalCreatedContexts: 14`, **`peakActiveGlobalContexts: 1`**, **`peakActiveManagedContexts: 1`**, `currentlyActiveContexts: 0`, `lostContexts: 14/14`. |
| **`P0` — Performance-Stage Teardown Leak** | `perf_stage_teardown.activeAfter: 1` | Previous harness called `SpatialContextManager.resetForTests()` in Test D without tearing down Test C's `activeGl`. Every renderer created in the harness is now explicitly torn down and confirmed `isContextLost() === true`. | **`perf_stage_activeAfter: 0`**, `currentlyActiveContexts: 0`, all `14/14` contexts confirmed `isLost: true` in `contextLedger`. |
| **`P1` — Throwing `stopRendering()` Recovery in Chrome** | `stopCalls: 0`, `recovered: false` | Executed controlled async recovery on a real `THREE.WebGLRenderer` in live Chrome: `stopRendering()` throws on attempt 1, succeeds on attempt 2, is NOT repeated on attempt 3; `gl.dispose()` runs once (idempotent); `forceContextLoss()` retries safely; Route C blocked until real `WEBGL_lose_context` confirms `isContextLost() === true`. | **`stopCalls: 2`**, **`disposeCalls: 1`**, **`forceLossCalls: 3`**, `gateAfterTd1: "release-failed"`, `routeCGrantedEarly: false`, `routeCBlockedReason: "release-failed"`, `retry1Unlocked: false`, `retry2Unlocked: true`, `realActiveLostAfterRecovery: true`, `routeCGrantedAfterRecovery: true`. |
| **`P1` — Three.js Multiple-Instance Mismatch** | `THREE.WARNING: Multiple instances of Three.js` & `estimatedGeometryBufferBytes: 0` | Harness imported raw `/node_modules/three/build/three.module.js` while `gpu-metrics.ts` used Vite's `/node_modules/.vite/deps/three.js`. Aligned harness to the single canonical `/node_modules/.vite/deps/three.js` instance. | **`multiple_three_warning_present: false`**, **`estimatedGeometryBufferBytes: { uniqueGeometries: 1, uniqueBackingBuffers: 5, estimatedBytes: 1864 }`** (shared `BoxGeometry` across 16-instance `InstancedMesh` + standalone plinth `Mesh` counted once). |

---

## 2. Test Environment & Browser/GPU Capabilities (Actual Measured)

| Property | Measured Value |
| :--- | :--- |
| **Operating System** | `Windows 11 (10.0.26300)` |
| **Browser** | `Chrome/159.0.8154.113` (`HeadlessChrome/159.0.0.0`, V8 `15.9.128.73`) |
| **WebGL / GLSL Version** | `WebGL 2.0 (OpenGL ES 3.0 Chromium)` / `WebGL GLSL ES 3.00` |
| **GPU Vendor / Renderer** | `Google Inc. (Intel)` / `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A78B) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| **Max Texture Size / `WEBGL_lose_context`** | `16,384 × 16,384` / **Available (`true`)** |
| **Frontend Server** | Local Vite dev server (`http://127.0.0.1:5173`, `VITE_API_BASE_URL=http://127.0.0.1:8000`) |
| **Production API Requests Made** | **`0`** |
| **Mobile Testing Method** | Chrome CDP `Emulation.setDeviceMetricsOverride` (`390×844`, `DPR=2`, `mobile=true`) — **emulation only, NOT physical hardware** |

---

## 3. Separate PASS / FAIL / BLOCKED Verification Summary

### PASS (Verified in Live Google Chrome `159.0.8154.113`)
- **Global Single-WebGL-Context Ownership (`14/14` contexts accounted for):** `peakActiveGlobalContexts: 1`, `peakActiveManagedContexts: 1`, `currentlyActiveContexts: 0`, `lostContexts: 14`.
- **10× Repeated Ownership & Teardown Barrier Cycles:** `10/10` cycles confirmed `released: true`, `confirmedBy: "sync-isContextLost"`, `isLostAfter: true`, `activeAfter: 0`.
- **Performance-Stage Final Teardown:** `released: true`, `confirmedBy: "sync-isContextLost"`, `activeAfter: 0`.
- **Real `WEBGL_lose_context` Loss & Restoration:** `lostEventFired: true`, `preventDefaultCalled: true`, `isLostDuringLoss: true`, `restoredEventFired: true`, `isLostAfterRestore: false`, `lossTestCleanedUp: true` *(controlled extension test, not a physical GPU driver crash)*.
- **Real Throwing `stopRendering()` + Idempotent Retryable Manual Recovery:** `stopCalls: 2`, `disposeCalls: 1`, `forceLossCalls: 3`, `gateAfterTd1: "release-failed"`, `routeCGrantedEarly: false`, `retry1Unlocked: false`, `retry2Unlocked: true`, `realActiveLostAfterRecovery: true`, `routeCGrantedAfterRecovery: true`.
- **Single Canonical Three.js Instance & Non-Zero Geometry Deduplication:** `multiple_three_warning_present: false`, `estimatedGeometryBufferBytes: { uniqueGeometries: 1, uniqueBackingBuffers: 5, estimatedBytes: 1864 }`.
- **Viewports, Emulated Mobile, Reduced Motion & WebGL Disabled:** `1920×1080`, `1366×768`, `390×844` emulated mobile (`scrollWidth === 390`), `prefers-reduced-motion: reduce` matched, `--disable-webgl --disable-webgl2` cleanly disabled (`webgl2Context: false`, `webgl1Context: false`), `0` uncaught exceptions.

### FAIL
- **None** in the executed frontend-only live Chromium foundation suite.

### BLOCKED
- **All 8 Authenticated Spatial Environments (`/`, `/detect`, `/ai`, `/history`, `/sim`, `/local-monitor`, `/devices`, `/settings`):** Blocked by (1) unavailable local Docker Desktop / PostgreSQL 16 staging backend (auth not bypassed; zero production requests), and (2) Milestones `6.4.2`–`6.4.4` not yet implemented (6 of 8 environments do not yet have their 3D scenes).
- **Chrome Task Manager GPU-Process Memory:** Not exposed via headless CDP; requires interactive desktop Chrome Task Manager during final Milestone 6.4.5 sign-off.

---

## 4. Live Chromium Performance Measurements (`1280×720` Instanced PBR Stage)

| Metric | Actual Measured Value | Category |
| :--- | :--- | :--- |
| **Average FPS** | **`86.9 FPS`** (`59` sampled `rAF` deltas) | Live Browser Frame Timing |
| **Frame Time p50 / p95 / p99** | **`6.1 ms` / `6.2 ms` / `321.2 ms`** | Steady-state p95 `6.2 ms`; first-frame shader compile p99 `321.2 ms` |
| **Draw Calls / Triangles** | **`2` draw calls / `204` triangles** | `gl.info.render` (16-instance `InstancedMesh` + standalone plinth `Mesh`) |
| **Renderer Resource Counts (`gl.info.memory`)** | **`geometries: 1`, `textures: 3`** | **Integer resource counts ONLY (NOT MB)** |
| **Estimated Geometry Buffer Memory** | **`1,864 B`** (`uniqueGeometries: 1`, `uniqueBackingBuffers: 5`) | CPU-side deduplicated `ArrayBuffer` byte-range estimate (`gpu-metrics.ts`) |
| **Estimated Texture & Shadow Memory** | **`8,388,608 B` (`8.00 MiB`)** (`resolvedTextureBytes: 8,388,608 B`, `multisampleRenderbufferBytes: 0 B`) | CPU-side estimate (`1024×1024` shadow render target, `2` attachments) |
| **Browser GPU-Process Memory** | **BLOCKED / UNMEASURED** | Headless CDP does not expose OS GPU-process working set |
| **JS Heap (Before → After 10× Cycles + GC)** | **`4.67 MB` → `23.50 MB` (`performance.memory`); CDP `JSHeapUsedSize`: `13.31 MB`** | Post-GC CDP heap `13.31 MB` (initial delta reflects first Vite ESM import of `three` + spatial modules) |
