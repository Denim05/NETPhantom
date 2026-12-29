# NetPhantom — Milestone 6.4.3 Stage E.1 Execution Report
## Accessibility, Responsive Layout & Spatial Fallback Remediation

| Field | Value |
|---|---|
| **Project** | NetPhantom — *See What Your Network Hides* |
| **Milestone / Stage** | Milestone 6.4.3 (PhantomDetect: Signal Telemetry Chamber) — **Stage E.1 Remediation** |
| **Execution Date (UTC)** | 2026-12-29 |
| **Git Branch** | `main` |
| **Git `HEAD` Before Stage E.1** | `21599acfb27cc4e024c172916643dca3fdf8a445` |
| **Git `HEAD` After Stage E.1** | `21599acfb27cc4e024c172916643dca3fdf8a445` (no commit, no push) |
| **Browser Verification Runtime** | Google Chrome `159.0.8154.113`, Windows 11 (`10.0.26300`), Intel UHD Graphics (`0x0000A78B`, ANGLE Direct3D11, WebGL 2.0) |
| **Staging Environment** | Local Vite Preview (`http://127.0.0.1:4173`) + Local FastAPI (`http://127.0.0.1:8000`) + Local Docker PostgreSQL 16 (`localhost:5434`); **0** `embarko.app` production requests |
| **Stage E.1 Verdict** | **PASS — ALL 6 AUTHORIZED FINDINGS RESOLVED (0 P0, 0 P1 IN SCOPE, 0 NEW P2, 0 STAGE A–D REGRESSIONS)** |

---

## 1. Executive Summary & Original Findings Disposition

Stage E delivered a **CONDITIONAL PASS** with 0 P0 defects, 4 P1 findings (`E643-F01`–`E643-F04`), 3 P2 findings (`E643-F05`–`E643-F07`), and 1 P3 finding (`E643-F08`). Stage E.1 explicitly authorized remediation of **six findings** (`E643-F01`, `E643-F02`, `E643-F03`, `E643-F04`, `E643-F06`, `E643-F07`) and explicitly deferred **`E643-F05`** (`AppShell.tsx`) and **`E643-F08`** (`AnomalySignalScene.tsx` idle polling).

| ID | Severity | Original Stage E Finding | Authorized in E.1? | Stage E.1 Status | Verification Evidence |
|---|---|---|---|---|---|
| **E643-F01** | P1 | WCAG 2.1 SC 2.5.3 `label-content-name-mismatch` on Analytical Dock toggle (`Full`/`Expand`/`Minimize` vs. `aria-label="Toggle analytical dock (D)"`) | **YES** | **CLOSED** | Live `axe-core 4.14.1` (`0` violations inside `phantom-detect-chamber`), DOM audit of all 3 states, unit regression test |
| **E643-F02** | P1 | Laptop `1366×768` Top Bar wrapped into 5 visual rows crushing the 3D Chamber and squashing `DetectForensicInspector` | **YES** | **CLOSED** | Live `1366×768` & `1440×900` screenshots + layout metrics: strictly `2` top rows (`110 px`), `row1Clipped: false`, `359 px` unobstructed 3D chamber (`543 px` with auto-collapsed dock when inspector opens) |
| **E643-F03** | P1 | Chrome with `--disable-webgl --disable-webgl2` still exposes `window.WebGL2RenderingContext`, causing `THREE.WebGLRenderer` errors, lazy 3D chunk download, 500 ms stall, and misleading `release-failed` fallback | **YES** | **CLOSED** | Live Chrome `--disable-webgl --disable-webgl2`: `hasWebGL2Constructor: true`, `fallbackReason="webgl-unsupported"`, `0` `THREE.WebGLRenderer` errors, `0` lazy 3D chunks, `0` WebGL contexts created, immediate provisional release; 3 new unit tests in M6.4.1 suite |
| **E643-F04** | P1 | Desktop CSS 3D fallback (`DetectCss3DStage`) occluded behind Plane 2 Top HUD and Plane 3 Analytical Dock, and overlay wrapper blocked middle pointer events | **YES** | **CLOSED** | Live `--disable-webgl` desktop/tablet/mobile screenshots + `document.elementFromPoint` hit-tests (`camBarBelowTopHud: true`, `camClickable: true`, `cardClickable: true`, clicking fallback card opens Forensic Inspector) |
| **E643-F05** | P2 | Shared `AppShell.tsx` header/sidebar buttons `label-content-name-mismatch` (3 nodes outside `phantom-detect-chamber`) | **NO (Excluded)** | **DEFERRED** | `AppShell.tsx` verified 100% untouched (`LastWriteTime 12/22/2026`); remains the sole full-page `axe-core` item on desktop |
| **E643-F06** | P2 | Mobile `390×844`: 3 tabs undersized (`34 px < 44 px`), anomaly cards pushed below the fold in `half` snap, visible horizontal scrollbar beneath camera controls | **YES** | **CLOSED** | Live `390×844` half & expanded screenshots: all 3 tabs `46 px`, `undersizedCount: 0`, 2 anomaly cards visible above the fold in `half` snap (`top: 571 px`), collapsible `Filters` drawer exposes all 5 controls, camera scrollbar hidden (`scrollbarWidth: "none"`) with scroll preserved |
| **E643-F07** | P2 | Flat bright cyan hex pillar caps, dark un-rimmed hardware pedestals, low outer silhouette contrast, `"Search loaded paç"` & `"All Sources (Disjoin"` truncation, tablet `768px` ledger horizontal overflow | **YES** | **CLOSED** | Live screenshots across `1440×900`, `1366×768`, `768×1024`: machined cobalt-steel torus crown rings, lifted titanium pedestals + instanced bevel rims, crisp outer horizon contrast, `"Search..."` & `"All Sources"` unclipped, tablet ledger `scrollWidth === clientWidth` (`712 === 712 px`, zero overflow) |
| **E643-F08** | P3 | Minor `1–3` idle demand frames during 5 s window in `AnomalySignalScene.tsx` | **NO (Excluded)** | **DEFERRED** | `AnomalySignalScene.tsx` verified byte-identical (`SHA-256 e0da8cb3ec92...`) |

---

## 2. Exact Technical Corrections Implemented

### 2.1 `E643-F01` — Accessible Analytical Dock Toggle (`DetectSpatialHud.tsx`)
- Replaced hardcoded `aria-label="Toggle analytical dock (D)"` with state-synchronized `dockToggleLabel` (`"Expand"` when `collapsed`, `"Full"` when `compact`, `"Minimize"` when `expanded`) and `aria-label={`${dockToggleLabel} analytical dock (D)`}`.
- Guaranteed WCAG 2.1 SC 2.5.3 compliance across every dock state while preserving keyboard shortcut `D`, click cycling (`collapsed → compact → expanded → collapsed`), focus behavior, and visual button styling.

### 2.2 `E643-F02` — Laptop `1366×768` Layout & Forensic Inspector Readability (`PhantomDetectChamber.tsx`, `DetectSpatialHud.tsx`)
- **Responsive 2-row Top Bar (`>= 1280px`):** Replaced excessive horizontal wrapping with responsive `xl` / `2xl` density scaling (`xl:flex-nowrap`, concise desktop lens names `Chamber` / `Critical` / `Ribbon` / `Tiers`, compact `< 2xl` `TimeRangeControl` buttons & icon button padding, `2xl`-scoped verbose epistemic subtitle and dock keyboard legend). Both `1366×768` and `1440×900` render strictly **2 visual rows** (`110 px` total height) with **zero right-edge clipping** (`row1Clipped: false` verified by DOM bounding-box checks: `inspectorToggleRight = 1347 <= 1356` at `1366px`, `1421 <= 1430` at `1440px`).
- **Balanced Compact Dock Height:** Applied responsive compact body bounds (`max-h-[168px] xl:max-h-[184px] 2xl:max-h-[240px]`), restoring **`359 px`** of unobstructed 3D chamber height at `1366×768` (more than `2.5×` the Stage E slit) and **`491 px`** at `1440×900`.
- **Automatic Dock Collapse & Restore on Forensic Inspector Open:** In `PhantomDetectChamber.tsx`, added `dockBeforeInspectorRef` so selecting an anomaly, device, or detector tier on desktop/tablet automatically collapses the dock (`compact → collapsed`), giving `DetectForensicInspector` the full vertical middle band (`543 px` at `1366×768`, `675 px` at `1440×900`) so Detector Score, Rolling MAD Baseline, Feature Contributions, Observed Snapshot, and Correlated Incident controls are fully readable. Dismissing selection (`Escape` or close button) restores the prior dock state; manual `D` or dock toggle clicks clear `dockBeforeInspectorRef` so user preference always wins. Mobile bottom-sheet behavior is untouched.

### 2.3 `E643-F03` — Safe WebGL Policy-Disabled Detection (`SpatialEnvironmentShell.tsx`)
- Preserved `detectWebGLCapability()` as **100% stateless and non-allocating** (`0` canvas creations, `0` `getContext()` calls), strictly upholding Milestone 6.4.1 `P0-01`.
- Added `probeOwnedWebGLContextSupport()` invoked **exclusively inside `SpatialContextManager.requestOwnership()`'s `onGranted` callback** (after exclusive global ownership is granted, and only when `webglSupportedOverride === undefined`):
  1. **Policy/flag-disabled WebGL (`getContext("webgl2") ?? getContext("webgl")` returns `null` or throws):** Caches `verifiedWebGLContextSupported = false`, sets `probeUnsupported = true` (preventing any state-reset loop), sets `fallbackReason = "webgl-unsupported"`, and immediately releases provisional ownership via `SpatialContextManager.beginTeardown(ownerId, "unmount", teardownTimeoutMs)` (`0 ms`, `confirmedBy: "never-mounted-canvas"`, `gateState: "idle"`, `activeWebGLOwnerId: null`). Zero `<Canvas>` creation, zero `THREE.WebGLRenderer` console errors, zero lazy 3D chunk fetches, zero 500 ms teardown stall, and zero misleading `release-failed` states.
  2. **Supported WebGL2 (`getContext()` returns a live context):** Immediately invokes `WEBGL_lose_context.loseContext()` and requires synchronous confirmation `ctx.isContextLost() === true` BEFORE mounting `<Canvas>` (strictly keeping global `peakActive <= 1`), then caches `verifiedWebGLContextSupported = true` for the remainder of the SPA session so subsequent route transitions (e.g., cycles 2–10) allocate zero extra probe contexts.
  3. **Unconfirmed probe context loss (fail-closed guard):** If a browser allocates a probe context that does not confirm `isContextLost() === true` synchronously, hands the probe handle to `SpatialContextManager`'s canonical 500 ms confirmation barrier — never permitting a second concurrent WebGL context.
- Preserved existing `ErrorBoundary` fail-closed behavior and `webglcontextlost` bounded recovery unchanged.

### 2.4 `E643-F04` — CSS 3D Fallback Safe Spatial Insets & Pointer Pass-Through (`Css3DSpatialFallback.tsx`, `SpatialEnvironmentShell.tsx`, `PhantomDetectChamber.tsx`, `DetectCss3DStage.tsx`)
- Added optional `fallbackViewportClassName` / `fallbackMaxWidthClassName` props on `SpatialEnvironmentShell` → `Css3DSpatialFallback` (`contentViewportClassName` / `contentMaxWidthClassName`), leaving existing M6.4.1 and M6.4.2 (`OverviewPage`) callers untouched at default `max-w-[460px]`.
- Wrapped `Css3DSpatialFallback`'s plinth inside a scrollable safe-inset container (`data-testid="css3d-fallback-viewport"`, `justify-start` + `my-auto` + `overflow-y-auto`) and passed responsive HUD clearance padding from `PhantomDetectChamber.tsx` (`pt-[214px] xl:pt-[114px]` + dock-state-aware bottom inset, mobile `pt-[156px] pb-3`) with `max-w-[940px]` framing.
- Added bounded internal scrolling (`max-h-[210px] overflow-y-auto`) on twin-hemisphere anomaly lists in `DetectCss3DStage.tsx`.
- Fixed pointer-event blocking on `PhantomDetectChamber.tsx`'s overlay container (`className="!pointer-events-none relative h-full w-full"`) so clicks and wheel scrolling in the unobstructed center reach both WebGL `<Canvas>` and `DetectCss3DStage` without any arbitrary z-index escalation.

### 2.5 `E643-F06` — Mobile `390×844` Usability (`DetectSpatialHud.tsx`)
- Raised all three mobile sheet tab buttons (`Anomaly Ledger`, `Signal History`, `Devices`) from `min-h-[34px]` to `min-h-[44px] flex-1 px-2 py-2` on a single full-width row (measured `46 px` live in Chrome; `0` undersized controls across the entire chamber).
- Refactored `DetectMobileSheetContent` into a compact single-row action bar (`ProvenanceBadge` + unclipped `Tiers 1/3` + `44 px` `Filters` toggle with `aria-expanded` / `aria-controls` + `44 px` `Run Scan`) backed by a collapsible `#detect-mobile-filters-drawer` containing Search, Severity, Status, Detector Tier, and Sort controls. Two full anomaly cards now appear immediately above the fold in `half` snap (`top: 571 px`).
- Added `[scrollbar-width:none] [&::-webkit-scrollbar]:hidden` directly to mobile `<HardwareCameraControls>` so no scrollbar renders beneath the camera pill strip while keeping horizontal touch scrolling enabled (`overflowX: "auto"`).

### 2.6 `E643-F07` — Visual & Responsive Polish (`DetectArchitectureMeshes.tsx`, `DetectSpatialHud.tsx`)
- **3D Pillar Crown Collars & Material Restraint:** Replaced flat bright cyan hexagonal caps (`cylinderGeometry`, `emissiveIntensity: 0.65`) on `RULE_THRESHOLD` pillars with machined metallic cobalt-steel beveled torus crown rings (`torusGeometry args={[0.15, 0.022, 8, 18]}`, `metalness: 0.84`, `roughness: 0.22`, `emissiveIntensity: 0.34`) seated flush at the pillar crown; refined `collarZscore`, `collarIsolationForest`, and `pillarActive` (`metalness: 0.56`, `roughness: 0.22`, `emissiveIntensity: 0.18`).
- **Pedestal Integration & Outer Silhouette Contrast:** Lifted `pedestalBase` (`#1c2940`, subtle `#0c1526` rim emissive `0.22`), added a single instanced machined metallic top bevel rim (`pedestalRimsRef`, `torusGeometry`, fixed capacity `32`, reusing `materials.pedestalRimDefault` upgraded to `#475d82` — strictly **`+1` geometry / `+1` instanced draw call**), and lifted `horizonLow` (`#3d5378`), `tickMetal` (`#33486b`), and `floorDeck` (`#090e1a`) for clean hardware silhouette separation.
- **Control Labels & Tablet Ledger:** Shortened Search placeholder to `"Search..."` and Provenance select option to `"All Sources"` (eliminating `"Search loaded paç"` and `"All Sources (Disjoin"` truncation across every viewport). Applied `hidden lg:table-cell` to secondary `Tier`, `Status`, and `Detected (UTC)` ledger columns so `768×1024` renders `Severity`, `Source`, `Device`, `Anomaly`, `Score`, and `Actions` with **zero horizontal overflow** (`scrollWidth: 712 === clientWidth: 712`), while all hidden fields remain one click away in `DetectForensicInspector`.

---

## 3. Source File Inventory & Exclusion Verification

### 3.1 Authorized Modified Production Source Files (6)

| File | Diff vs. Pre-E.1 Baseline | Findings Addressed |
|---|---|---|
| `frontend/src/components/spatial/SpatialEnvironmentShell.tsx` | `+157 / -3` | `E643-F03`, `E643-F04` |
| `frontend/src/components/spatial/Css3DSpatialFallback.tsx` | `+68 / -50` | `E643-F04` |
| `frontend/src/components/spatial/detect/DetectSpatialHud.tsx` | `+236 / -144` | `E643-F01`, `E643-F02`, `E643-F06`, `E643-F07` |
| `frontend/src/pages/PhantomDetectChamber.tsx` | `+50 / -4` | `E643-F02`, `E643-F04` |
| `frontend/src/components/spatial/detect/DetectCss3DStage.tsx` | `+4 / -1` | `E643-F04` |
| `frontend/src/components/spatial/detect/DetectArchitectureMeshes.tsx` | `+89 / -51` | `E643-F07` |

### 3.2 Updated & Expanded Test Files (4)

| File | Diff vs. Pre-E.1 Baseline | New / Updated Coverage |
|---|---|---|
| `frontend/src/components/spatial/milestone-641-spatial-foundation.test.tsx` | `+166 / -0` | +3 tests for `E643-F03` (policy-disabled 0 ms release + `webgl-unsupported`, supported WebGL2 owned probe loss + caching + `peakActive <= 1`, stuck probe fail-closed `release-failed`) |
| `frontend/src/components/spatial/detect/detect-hud-fallback.test.tsx` | `+93 / -2` | +2 tests + expanded mobile assertions for `E643-F01` (all 3 dock label states), `E643-F06` (`min-h-[44px]` tabs, collapsible mobile Filters drawer, suppressed scrollbar), and `E643-F07` (placeholders, provenance text, responsive tablet columns) |
| `frontend/src/components/spatial/detect/detect-scene.test.tsx` | `+26 / -2` | Updated `beforeEach` WebGL2 fixture to mock controllable `HTMLCanvasElement.prototype.getContext` + `resetWebGLProbeCacheForTests()` |
| `frontend/src/pages/phantom-detect-stage-d.test.tsx` | `+45 / -0` | +1 integration test (Test 16) verifying `E643-F02` auto-collapse/restore dock on inspector open/dismiss + manual `D` override, and `E643-F04` fallback safe insets & `!pointer-events-none` |

### 3.3 Excluded Modules Verified Untouched (Zero Modifications)
- `backend/` (0 modified files; `git diff --name-only -- backend/` empty)
- `agent/` (0 modified files; `git diff --name-only -- agent/` empty)
- `frontend/package.json` (0 dependency changes)
- `frontend/src/components/layout/AppShell.tsx` (`E643-F05` excluded; `LastWriteTime 12/22/2026 12:25:30 AM`)
- `frontend/src/components/spatial/SpatialContextManager.ts` (`LastWriteTime 12/26/2026 12:55:08 AM`)
- `frontend/src/components/spatial/detect/AnomalySignalScene.tsx` (`E643-F08` excluded; byte-identical SHA-256 `e0da8cb3ec92...`)
- Stage A pure TS modules (`detect-presets.ts` `b201722d29bc`, `detect-view-model.ts` `5946411cfd88`, `detect-layout.ts` `3d2567e8950b`, `detect-resource-lifecycle.ts` `08a70b1f22fc` — all 4 byte-identical to accepted Stage A archive)

---

## 4. Before / After Visual & Responsive Layout Comparison

All BEFORE and AFTER PNG captures are packaged inside `NETPHANTOM_MILESTONE_6_4_3_STAGE_E1_REVIEW.zip` (`screenshots/before/` and `screenshots/after/`) and were directly visually inspected.

| Scenario | BEFORE (Stage E) | AFTER (Stage E.1) | Improvement Summary |
|---|---|---|---|
| **Desktop `1440×900`** | `before/01_desktop_1440x900_operator.png` — 3 top rows, truncated `"Search loaded paç"` & `"All Sources (Disjoin"`, 2-row dock header, flat cyan hex pillar caps, un-rimmed pedestals | `after/01_desktop_1440x900_operator.png` — 2 crisp top rows (`110 px`), `row1Clipped: false`, `491 px` clear 3D chamber, `"Search..."` & `"All Sources"` unclipped, machined torus crown rings & pedestal bevel rims | Zero truncation, zero clipping, `+130 px` more 3D breathing space, markedly stronger industrial PBR craft |
| **Laptop `1366×768`** | `before/02_laptop_1366x768_operator.png` — 5 visual rows of top chrome (`~210 px`), Inspector button orphaned on row 3, tiny `~140 px` 3D slit | `after/02_laptop_1366x768_operator.png` — Strictly **2 rows** (`110 px`), `row1Clipped: false` (`inspectorToggleRight: 1347 <= 1356`), **`359 px`** clear 3D chamber (`2.5×` taller) | Full desktop-grade usability on standard 1366×768 laptops |
| **Forensic Inspector (`1440×900` & `1366×768`)** | `before/05_operator_forensic_inspector.png` — Dock stayed expanded/compact underneath, squashing inspector vertical viewport | `after/05_desktop_1440x900_forensic_inspector.png` & `after/05b_laptop_1366x768_forensic_inspector.png` — Dock auto-collapses (`43 px`), inspector spans `675 px` (`1440×900`) / `543 px` (`1366×768`); Escape restores `compact` | Detector Score, MAD baseline, feature σ bars, observed metrics & incident controls readable without squashing |
| **Tablet `768×1024`** | `before/03_tablet_768x1024_operator.png` — 9-column ledger overflowed horizontally (`ACTIONS` clipped off right edge) | `after/03_tablet_768x1024_operator.png` — 6 compact columns (`scrollWidth 712 === clientWidth 712`, `ledgerHorizontalOverflow: false`), `539 px` clear 3D chamber | Zero horizontal overflow; `Focus` & `Investigate` always visible |
| **Mobile `390×844` (`half` & `expanded`)** | `before/04_mobile_390x844_half.png` — Scrollbar under camera pills, 3× `34 px` tabs wrapped onto 2 lines, 0 anomaly cards visible above fold | `after/04_mobile_390x844_half.png` & `after/06_mobile_390x844_sheet_expanded.png` — Hidden camera scrollbar, 3× `46 px` tabs on 1 row, `0` undersized targets, **2 anomaly cards visible above fold** (`top: 571 px`), collapsible `Filters` drawer | Complete mobile touch compliance & immediate above-the-fold triage |
| **WebGL Disabled Fallback** | `before/08_webgl_disabled_css3d_fallback.png` — `release-failed`, 4 `THREE.WebGLRenderer` console errors, narrow card occluded behind Top HUD & Bottom Dock | `after/08_webgl_disabled_css3d_fallback.png`, `08b` (tablet), `08c` (mobile) — `webgl-unsupported`, `0` errors, `0` 3D chunks, wide 2-column Twin-Hemisphere stage framed cleanly between HUD (`172 px`) and Dock (`663 px`) | Genuine zero-occlusion interactive CSS 3D fallback across all breakpoints |
| **Demo Sandbox `1440×900`** | `before/07_demo_sandbox_1440x900.png` — 3 top rows | `after/07_demo_sandbox_1440x900.png` — 2 crisp rows, `0` backend `REAL_AGENT` requests, `?source=REAL_AGENT` coerced to `SIMULATED_ENGINE` | Strict provenance isolation & visual parity preserved |

---

## 5. Accessibility Audit Results (`axe-core 4.14.1`, WCAG 2.2 AA)

| Audit Scope | BEFORE (Stage E) | AFTER (Stage E.1) | Details |
|---|---|---|---|
| **Desktop `1440×900` — Inside `phantom-detect-chamber`** | **1 violation** (`label-content-name-mismatch` on Analytical Dock toggle) | **0 violations** (`22` rule passes) | All 3 dock toggle states verified live in DOM: `compact` → `"Full"` in `"Full analytical dock (D)"`; `expanded` → `"Minimize"` in `"Minimize analytical dock (D)"`; `collapsed` → `"Expand"` in `"Expand analytical dock (D)"` |
| **Desktop `1440×900` — Full Page (including shared `AppShell.tsx`)** | 1 rule / 4+ nodes (`AppShell` + Detect dock toggle) | 1 rule / 3 nodes (`AppShell.tsx` only: Collapse sidebar, System transport menu, Account menu) | Strictly the explicitly excluded `E643-F05` (`AppShell.tsx` untouched) |
| **Mobile `390×844` — Inside `phantom-detect-chamber`** | 0 axe violations, **3 undersized touch targets** (`34 px` tabs) | **0 violations** (`17` rule passes), **0 undersized touch targets** | All 3 mobile tabs measure `46 px × 116 px` (`>= 44 px`), `Filters` & `Run Scan` `>= 44 px`, expanded bottom sheet enforces `role="dialog"`, `aria-modal="true"`, Escape collapse |
| **Mobile `390×844` — Full Page** | 0 violations | **0 violations** | Clean across entire viewport |

---

## 6. WebGL Policy-Disabled Verification (`--disable-webgl --disable-webgl2`)

Executed in a dedicated headless Chrome `159.0.8154.113` process launched with `--disable-webgl --disable-webgl2` against the local staging preview and FastAPI backend:

| Metric | BEFORE (Stage E) | AFTER (Stage E.1) |
|---|---|---|
| `typeof window.WebGL2RenderingContext === "function"` | `true` | `true` |
| Active Render Mode (`data-render-mode`) | `"css3d-fallback"` | `"css3d-fallback"` |
| Fallback Reason (`data-fallback-reason`) | `"release-failed"` (misleading) | **`"webgl-unsupported"`** |
| Retry 3D Button Shown | `true` (misleading retry loop) | **`false`** (omitted when WebGL unsupported) |
| Browser `<canvas>` Elements Created | `1` (failed R3F canvas) | **`0`** |
| WebGL Contexts Created (`__NP_WEBGL_LEDGER__`) | `0` (failed after `THREE.WebGLRenderer` threw) | **`0`** |
| `THREE.WebGLRenderer` / WebGL Console Errors | **4 console errors** | **`0`** |
| Lazy 3D Chunks Fetched (`AnomalySignalScene` / `three-core`) | Fetched (`three-core` + `r3f-drei-vendor` + `AnomalySignalScene`) | **`0` requests** |
| Top Camera Controls Below Top HUD (`camBarRect.top >= topHudBottom`) | Occluded behind Top HUD | **`true`** (`229 px >= 172 px`) |
| `elementFromPoint` Hit-Test on Fallback Camera Bar | Blocked by HUD/overlay | **`true`** (`BUTTON:CAM-01 Chamber`) |
| `elementFromPoint` Hit-Test on Fallback Anomaly Card | Blocked by overlay | **`true`** (`BUTTON:Total Connectivity LossCRITI`) |
| Clicking Fallback Anomaly Card Opens Forensic Inspector | Blocked | **`true`** |

---

## 7. Global WebGL Lifecycle & 10-Cycle Ownership Evidence

Executed live across **10 consecutive `/detect ↔ /` (Overview) route cycles** at `1440×900` in real WebGL2 Chromium, followed by navigation to non-3D `/settings`:

| Lifecycle Metric | Stage E Baseline | Stage E.1 Result | Requirement |
|---|---|---|---|
| `maxPeakActive` across all 10 cycles | `1` | **`1`** | `<= 1` (Global Single-Context Invariant) |
| `totalCreated` across 10 cycles (+ initial boot + 1 once-per-session owned probe) | `22` | **`23`** (`1` probe confirmed lost before `<Canvas>` + `22` route mounts; `0` extra probes on cycles 2–10) | Cached probe; 1 context per mount |
| `currentlyActive` after navigating away to `/settings` | `0` | **`0`** (`lostCount: 23 / 23`) | Strictly `0` |
| `geometries` Cycle 1 → Cycle 10 | `49 → 49` | **`50 → 50`** (`+0` growth) | Zero geometry leak |
| `textures` Cycle 1 → Cycle 10 | `6 → 6` | **`6 → 6`** (`+0` growth) | Zero texture leak |
| V8 JS Heap (`usedJSHeapSize`) Cycle 1 → Cycle 10 | `~35 → ~42 MiB` | **`34.38 MiB → 39.06 MiB`** (GC sawtooth `29.46–55.68 MiB`, stable) | Bounded heap, zero monotonic leak |
| Session 1 Console Errors / Page Errors | `0 / 0` | **`0 / 0`** | Strictly `0` |

> **Engineering Observation (Pre-Existing M6.4.1 / M6.4.2 Suspense Timing — Out of Stage E.1 Scope):** During live harness testing, navigating away from landing route `/` within ~50–100 ms while `OverviewPage`'s `<React.Suspense><LazyOverviewCommandScene /></React.Suspense>` JS chunk was still downloading triggered M6.4.1's fail-closed `pending-canvas-timeout` (`release-failed`) because `CanvasCreationBoundary` called `markCanvasCreationStarted()` synchronously while `<React.Suspense>` was still suspended. Because `CanvasCreationBoundary` / `OverviewPage.tsx` / `SpatialContextManager.ts` are outside Stage E.1's authorized scope, this pre-existing fail-closed behavior was intentionally preserved untouched and recorded for future Milestone 6.4.x consideration.

---

## 8. Performance, Resource Budgets & Production Bundle Comparison

All GPU metrics strictly separate **WebGL integer resource counts**, **CPU geometry buffer estimates**, **texture / render-target estimates**, and **V8 JS heap**:

| Profile / Metric | Stage E Baseline | Stage E.1 Measured | Budget / Notes |
|---|---|---|---|
| **Desktop `1440×900` — `geometries` (WebGL int)** | `49` (`45` unique, `137.2 KiB` est.) | **`50`** (`46` unique, `152.3 KiB` est.) | `<= 160` (`+1` instanced `pedestalRimsRef` torus geometry) |
| **Desktop `1440×900` — `textures` (WebGL int)** | `6` (`11.00 MiB` RT + env est.) | **`6`** (`11.00 MiB` est.) | `<= 12` (`+0` change) |
| **Desktop `1440×900` — `drawCalls` (WebGL int)** | `35` (post-sweep `CAM-02` frustum) | **`137`** (full `CAM-01` 17-device + shadow pass) | Full-chamber un-culled `CAM-01` capture; `mobile_cold_mount` confirms exact `+1` instanced draw-call delta |
| **Desktop `1440×900` — Frame Delta / Approx FPS** | `6.10 ms` p50 (~163.9 FPS) | **`6.06 ms`** avg (~165.0 FPS) | Smooth native 165 Hz frame pacing |
| **Desktop `1440×900` — V8 JS Heap** | `42.21 MiB` | **`24.86 MiB`** (initial) | Bounded |
| **Laptop `1366×768` — Frame Delta / Approx FPS** | `6.10 ms` p50 (~163.9 FPS) | **`6.06 ms`** avg (~165.0 FPS) | `geometries: 65`, `textures: 6`, `heap: 41.13 MiB` |
| **Tablet `768×1024` — Frame Delta / Approx FPS** | `6.20 ms` p50 (~161.3 FPS) | **`6.25 ms`** avg (~160.0 FPS) | `geometries: 65`, `textures: 6` (`5.00 MiB` est.), `heap: 50.39 MiB` |
| **Mobile `390×844` Cold Mount — `geometries` / `textures` / `drawCalls`** | `31` / `4` (`0.75 MiB`) / `41` (`2,738` tris) | **`34` / `4` (`0.75 MiB`) / `42`** (`4,490` tris) | Exact `+1` draw call (`pedestalRimsRef`), `textures: 4 <= 6`, `0.75 MiB <= 2 MiB`, `geometries: 34 <= 100`, `heap: 21.20 MiB`, `164.1 FPS` |
| **Default Prod Bundle — Main Entry `index-*.js`** | `121.35 kB` gzip | **`118.28 kB` gzip** (`465.98 kB` raw) | `<= 130 kB` gzip; zero static Three.js/R3F/Drei imports |
| **Default Prod Bundle — Lazy `AnomalySignalScene-*.js`** | `14.18 kB` gzip | **`13.93 kB` gzip** (`44.89 kB` raw) | `<= 16 kB` gzip; strictly lazy-loaded |
| **Default Prod Bundle — `PhantomDetectChamber-*.js`** | `31.12 kB` gzip | **`30.40 kB` gzip** (`118.81 kB` raw) | Clean route split |

---

## 9. Automated Verification & Security Gate Summary

| Verification Gate | Command / Harness | Result |
|---|---|---|
| **TypeScript Static Check** | `cd frontend; npm run typecheck` (`tsc --noEmit`) | **PASS** — `0` errors |
| **Full Frontend Test Suite** | `cd frontend; npm test -- --run --no-file-parallelism` | **PASS** — **`19/19` test files, `160/160` tests passed** (`+6` new Stage E.1 tests; 0 regressions across M6.4.1, M6.4.2, Stage A–D) |
| **Default Production Vite Build** | `cd frontend; npm run build` (clean default env) | **PASS** — `index-CXnPu94q.js` `118.28 kB` gzip, `AnomalySignalScene-CtCFoZJQ.js` `13.93 kB` gzip |
| **Demo Sandbox Security Audit** | Live Chrome Session 3 (`1440×900`) | **PASS** — **`0` backend `REAL_AGENT` HTTP requests**, `?source=REAL_AGENT` coerced to `source=SIMULATED_ENGINE`, `0` console/page errors, `0` `embarko.app` requests |
| **Backend & Agent Impact Check** | `git diff --name-only -- backend/ agent/` | **PASS — 0 files modified** (backend `ruff`/`mypy`/33 core pytest/14 PG16 E2E and agent 54 pytest unaffected) |

---

## 10. Remaining Deferred Findings

1. **`E643-F05` (P2 — Explicitly Excluded from Stage E.1):** `frontend/src/components/layout/AppShell.tsx` retains 3 `label-content-name-mismatch` buttons (`Collapse sidebar`, `System transport`, `Account menu`). Tracked for a dedicated shared-shell accessibility pass outside Milestone 6.4.3.
2. **`E643-F08` (P3 — Explicitly Excluded from Stage E.1):** `frontend/src/components/spatial/detect/AnomalySignalScene.tsx` retains its minor `1–3` frame idle jitter behavior (no functional or visual impact; untouched per exclusion rule).
3. **Observational Note (Pre-Existing M6.4.1 Suspense Timing):** Unmounting a spatial route during the narrow `<React.Suspense>` lazy-chunk download window before `<Canvas>` mounts triggers M6.4.1's fail-closed `pending-canvas-timeout`. Not a Stage E.1 regression; recorded for future M6.4.x shell refinement.

---

## 11. Git Governance & Review Package Manifest

- **Repository Root:** `d:\NETPhantom`
- **Branch:** `main`
- **Git `HEAD` Before & After:** `21599acfb27cc4e024c172916643dca3fdf8a445`
- **Commits / Pushes Performed:** **NONE** (strictly compliant with §10 Git Governance)
- **Review Package:** `artifacts/NETPHANTOM_MILESTONE_6_4_3_STAGE_E1_REVIEW.zip` containing:
  - `MILESTONE_6_4_3_STAGE_E1_EXECUTION_REPORT.md`
  - `stage_e1_changes.patch` (complete unified diff of all 6 modified production files + 4 updated test files against accepted pre-E.1 baselines)
  - `evidence/m643_stage_e1_chrome_report.json` (raw Stage E.1 live Chromium JSON evidence)
  - `evidence/m643_stage_e_chrome_report.json` (raw Stage E baseline JSON for direct comparison)
  - `screenshots/before/` (9 Stage E BEFORE PNG captures)
  - `screenshots/after/` (12 Stage E.1 AFTER PNG captures including laptop inspector & tablet/mobile disabled-WebGL fallback)
  - `source/` (full copies of all 6 modified production files + 4 updated test files)
  - `MANIFEST.json` (complete file inventory with exact byte sizes, CRC-32, and SHA-256 digests)
