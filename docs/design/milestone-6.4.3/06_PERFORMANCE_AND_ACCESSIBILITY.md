# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 06 — Performance Budgets, Benchmark Protocol & WCAG 2.2 AA Accessibility

- **Document ID:** `NP-M643-06`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Threshold Policy:** Preserves all approved Phase 6.4.0 (`NP-P64-08`) and Milestone 6.4.2 quantitative performance budgets unchanged — **zero weakening of acceptance thresholds**.

---

## 1. Quantitative Performance Budgets

### 1.1 Bundle Size Ceilings (Production `vite build`)
| Asset Chunk | Ceiling (Gzip) | Strategy |
| :--- | ---: | :--- |
| Main Entry (`index-*.js`) | **`<= 130 kB`** | **ZERO static imports of `three-core`, `r3f-drei-vendor`, `hardware-library`, or `AnomalySignalScene`.** Verified on `/login` (`0` lazy 3D requests). |
| Main Stylesheet (`index-*.css`) | **`<= 48 kB`** | Reuse existing Phantom Glass CSS tokens; zero new stylesheet libraries. |
| Lazy Scene (`AnomalySignalScene-*.js`) | **`<= 16 kB`** | Only `AnomalySignalScene.tsx`, `DetectArchitectureMeshes.tsx`, and `detect-layout.ts`. |
| Shared `hardware-library-*.js` | **`<= 16 kB`** | Unchanged shared lazy chunk (`6.31 kB` gzip measured in M6.4.2). |
| Shared `three-core-*.js` / `r3f-drei-vendor-*.js` | **`<= 205 kB` / `<= 135 kB`** | Unchanged shared vendor chunks; **zero** duplicate Three.js instances (`multipleThreeWarning === false`). |

### 1.2 Runtime Rendering & GPU Resource Ceilings (Hardware WebGL 2.0)

| Metric | Desktop (`1920×1080`, `1×` CPU) | Compact (`1366×768`, `1×` CPU) | Tablet (`768×1024`, `DPR 1.5`) | Mobile (`390×844`, `DPR 1.25`, `4×` CPU) — Live Resize & Cold Mount |
| :--- | ---: | ---: | ---: | ---: |
| **Interactive Frame Time `p50` / `p95`** | `<= 16.7 ms` / `<= 25.0 ms` | `<= 16.7 ms` / `<= 25.0 ms` | `<= 16.7 ms` / `<= 28.0 ms` | `<= 20.0 ms` / `<= 33.3 ms` |
| **Draw Calls (`gl.info.render.calls`)** | **`<= 140`** | **`<= 140`** | **`<= 120`** | **`<= 50`** (both Live Resize & Cold Mount!) |
| **Active Geometries (`gl.info.memory.geometries`)** | **`<= 160`** | **`<= 160`** | **`<= 140`** | **`<= 60`** |
| **Active Textures (`gl.info.memory.textures`)** | **`<= 12`** | **`<= 12`** | **`<= 10`** | **`<= 6`** |
| **Estimated Geometry Buffer Bytes** | **`<= 10.0 MiB`** | **`<= 10.0 MiB`** | **`<= 8.0 MiB`** | **`<= 4.0 MiB`** |
| **Estimated Texture & Target Bytes** | **`<= 12.0 MiB`** | **`<= 12.0 MiB`** | **`<= 6.0 MiB`** | **`<= 2.0 MiB`** |
| **Undisturbed 5s Idle Frames (`frameloop="demand"`)** | `<= 3` (`0` ideal) | `<= 3` (`0` ideal) | `<= 3` (`0` ideal) | `<= 3` (`0` when `SpatialBottomSheet` is `expanded`) |
| **Horizontal Overflow (`scrollWidth <= innerWidth`)** | **`0 px`** | **`0 px`** | **`0 px`** | **`0 px`** |

### 1.3 WebGL Context & Memory Lifecycle Ceilings
- **Responsive Transition Without Unmount (Desktop → Compact → Tablet → Mobile):** `totalCreated === 1`, `peakActive === 1`, `lostCount === 0`, zero material pool disposal during transitions, directional shadow target explicitly released on Tablet → Mobile transition (`textureEstimate <= 2.0 MiB`).
- **10× Managed Cross-Route Loop (`/` ↔ `/detect` ↔ `/settings`):**
  - `peakActiveContexts <= 1` at every instant across all 10 cycles (proving managed-to-managed `OverviewCommandScene` ↔ `AnomalySignalScene` handoff via `SpatialContextManager`'s `500 ms` `isContextLost() === true` barrier!).
  - `currentlyActive === 0` after navigating to `/settings` (`100%` of created contexts confirmed lost).
  - Post-GC CDP JS heap drift **`<= 15.0 MB`**.
  - Zero `consoleErrors`, zero `pageErrors`, `multipleThreeWarning === false`.

---

## 2. Standardized Live Chromium Benchmark Protocol

All Milestone 6.4.3 browser performance numbers MUST be gathered following the exact protocol established in Milestone 6.4.2 (never fabricated or projected from design docs):
1. Serve production `vite build` via `vite preview` connected strictly to local staging FastAPI + local PostgreSQL 16 (`0` production requests).
2. Run hardware-accelerated Google Chrome WebGL 2.0 (`isSoftwareRasterizer === false`; log exact Chrome version, V8 version, GPU vendor/renderer, OS, CPU count).
3. For each viewport profile (`1920×1080`, `1366×768`, `768×1024`, `390×844` Live Resize, and `390×844` Cold Mount):
   - Exclude initial **`2.0 s` warm-up**.
   - Measure **`5.0 s` undisturbed idle** frame delta (`window.__NP_DETECT_STATS__().resourceCounts.frame`).
   - Measure **`10.0 s` interactive camera/orbit sweep** frame-time percentiles (`N`, `p50`, `p95`, `p99` ms) and capture `window.__NP_DETECT_STATS__()`.
   - Capture visual PNG screenshot and verify zero layout overlap and zero horizontal overflow (`scrollWidth <= innerWidth`).
4. Execute dedicated passes for:
   - `prefers-reduced-motion: reduce` (must keep `renderMode === "webgl"` static — NEVER CSS fallback).
   - `--disable-webgl --disable-webgl2` (must transition cleanly to `DetectCss3DStage` with `pageErrors === []`).
   - `10×` managed cross-route loop (`/` → `/detect` → `/settings` → `/`) measuring WebGL context ledger and post-GC CDP JS heap drift.
   - Demo Sandbox zero-`REAL_AGENT`-request network audit AND authenticated Operator journey (if staging agent is available; otherwise explicitly log as deferred).

---

## 3. WCAG 2.2 AA Accessibility & Assistive-Tech Architecture

| Requirement | WCAG Criterion | Milestone 6.4.3 Implementation Design |
| :--- | :--- | :--- |
| **Non-Text Canvas Isolation** | `1.1.1`, `4.1.2` | 3D `<Canvas>` carries `aria-hidden="true"` and `tabIndex={-1}`. **Every** piece of signal, anomaly, severity, score, baseline, and device data is exposed via semantic DOM landmarks, ARIA tables, buttons, and `DetectSpatialHud` / `DetectCss3DStage`. |
| **Color-Independent Encoding** | `1.4.1` | Never communicate severity, provenance, or detector tier by color alone: every 3D pillar pairs color with radial ring + pillar height + geometric tier collar; every DOM row pairs color with explicit text badges (`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`, `REAL AGENT`/`SIMULATED`, `RULE_THRESHOLD`/`ZSCORE_FALLBACK`/`ISOLATION_FOREST`). |
| **Text & Surface Contrast** | `1.4.3`, `1.4.11` | All Tier 1 numeric telemetry, anomaly ledger cells, snapshots, and `σ` bars render inside opaque `#0E1525` wells (`>= 7:1` AAA contrast for `#F8FAFC` text; `>= 4.5:1` AA for muted labels). Glass surfaces (`Plane 2`) support one-click `.solid-surfaces` high-contrast override (`ADR-020`). |
| **Full Keyboard Operability** | `2.1.1`, `2.1.2` | Every camera preset, filter, pagination control, anomaly inspection, device focus, and PhantomAI handoff is 100% keyboard operable (`Tab`, `Enter`, `Space`, `1`–`4`, `R`, `[`, `]`, `I`, `D`, `Escape`) with zero keyboard traps and strict `isEditableOrModalFocus()` exclusions. |
| **Focus Visibility** | `2.4.7`, `2.4.11` | `2px` `#38BDF8` (`--border-focus`) focus-visible outlines on all interactive controls; sticky dock headers never obscure focused rows. |
| **Modal Dialog Isolation (Mobile)** | `2.4.3`, `4.1.2` | `SpatialBottomSheet` in `expanded` snap enforces `role="dialog"`, `aria-modal="true"`, focus containment, and `Escape -> half` dismissal. |
| **Live Announcements** | `4.1.3` | Dedicated `aria-live="polite"` status region announces camera preset switches, filter result totals, manual detection scan receipts, and anomaly selection changes; errors use `role="alert"`. |
| **Reduced Motion** | `2.3.3` | Honors both OS `prefers-reduced-motion: reduce` and `uiStore.reducedMotion` — 1-frame camera snaps, static LEDs/halos, zero continuous motion while keeping full WebGL 3D clarity. |
| **Touch Target Sizing** | `2.5.8` | Minimum `44×44 px` touch targets on mobile camera pills, scope switches, sheet snap handles, and anomaly action buttons. |
| **Print Accessibility** | `UX-DEC-03` | Clean light-theme `@media print` stylesheet via `DetectPrintSummary` preserving full anomaly ledger, inspected snapshot, and `ADR-031` disclosure. |
