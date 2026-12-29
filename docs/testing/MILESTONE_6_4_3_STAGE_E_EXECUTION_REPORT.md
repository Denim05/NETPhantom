# NetPhantom — Milestone 6.4.3 (Stage E) Execution Report
## Live Browser Acceptance Verification & Professional Product Quality Audit (`/detect`)

- **Milestone:** `6.4.3 — Stage E (Live Browser Acceptance + Professional Product Design & UI/UX Quality Audit)`
- **Product Module:** PhantomDetect (`/detect`) — *Signal Telemetry Chamber*
- **Design Identity:** `PHANTOM GLASS — ORBIT SPATIAL INTELLIGENCE` (`ADR-020`, `ADR-032`, `ADR-036`, `ADR-038`, `ADR-039`, `ADR-044`–`ADR-047`)
- **Execution Mode:** Verification & Audit ONLY — **ZERO** modifications to accepted Stage A, B, C, or D source files, shared spatial infrastructure, backend, agent, schema, or `package.json`; **ZERO** Git commits or pushes.
- **Report Date:** `2026-12-29`
- **Overall Acceptance Verdict:** **CONDITIONAL PASS (0 P0 Blockers; 4 P1 Accessibility/Layout/Fallback Findings Documented for Authorized Polish)**
  - **Architecture, WebGL2 Lifecycle (10× Loop, Peak Contexts = 1), Security/Provenance Isolation, Performance Budgets, and All Automated Engineering Gates:** **PASS**
  - **UI/UX Visual Ergonomics & Accessibility (`axe-core` + Visual Screenshot Audit):** **4 P1 + 3 P2 + 1 P3 findings** discovered through real Chromium rendering and documented transparently in Section 7 for authorized remediation without altering protected architecture in Stage E.

---

## 1. Preflight & Live Test Environment Fingerprint (§2)

| Dimension | Verified Value |
| :--- | :--- |
| **Operating System** | `Windows 11` (`Microsoft Windows NT 10.0.26300.0`, `20` logical CPUs) |
| **Browser & Engine** | `Google Chrome 159.0.8154.113` (`V8 15.9.128.73`, headless-new via raw Chrome DevTools Protocol `websockets`) |
| **Browser-Measured GPU / WebGL2** | `WebGL 2.0 (OpenGL ES 3.0 Chromium)` · `GLSL ES 3.00` · Vendor: `Google Inc. (Intel)` · Renderer: `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A78B) Direct3D11 vs_5_0 ps_5_0, D3D11)` · `MAX_TEXTURE_SIZE = 16384` · `WEBGL_lose_context = true` · **`isSoftwareRasterizer = false` (Hardware GPU)** |
| **Node / npm** | `Node v22.21.1` / `npm 11.6.2` |
| **Local Staging Backend** | FastAPI `0.1.0-foundation` (`http://127.0.0.1:8000`, `realtime_transport_mode: http_polling`, `ai_mode: deterministic_fallback`) |
| **Local Staging Database** | Docker `postgres:16-alpine` (`PostgreSQL 16.16`, Alembic `0001_initial_schema (head)`, `localhost:5434`) |
| **Local Production Preview** | `vite preview` (`http://127.0.0.1:4173`, built with `VITE_API_BASE_URL=http://127.0.0.1:8000` during browser pass; **0** production `embarko.app` requests; default `dist/` restored in Step 5) |
| **Accessibility Engine** | `axe-core 4.14.1` (staged strictly in scratch outside repository; zero `package.json` edits) |
| **Seeded Live Staging Data** | Genuine Operator (`stage_e_op@netphantom.local`) via real `POST /api/v1/agents/enroll` + `POST /api/v1/agents/{id}/telemetry` (`6` persisted `REAL_AGENT` anomalies) + real PhantomSim `DNS_FAILURE` fault (`5` persisted `SIMULATED_ENGINE` anomalies, `1` correlated incident `c753a059-c84b-467f-9875-39b85226802f`), plus authenticated Demo Sandbox simulation (`5` Demo simulated anomalies) |
| **Git Baseline** | Branch `main`, `HEAD = 21599acfb27cc4e024c172916643dca3fdf8a445` (unchanged before and after Stage E) |

---

## 2. Live Chromium Functional Verification Matrix (§3 — 20/20 Areas Audited)

| # | Requirement | Status | Live Chromium Evidence |
| :---: | :--- | :---: | :--- |
| 1 | Initial page load | **PASS** | `/login` loaded cleanly (`FCP = 136 ms`, `LCP = 320 ms`, `0` console/page errors) |
| 2 | Lazy route loading | **PASS** | `/login` downloaded **`0`** `PhantomDetectChamber` chunks (`loginAudit.lazyDetectOr3dRequests = []`); `PhantomDetectChamber-*.js` (`30,689 B` transfer, `6.6 ms`) loaded only on navigation to `/detect` |
| 3 | Lazy 3D scene loading | **PASS** | `AnomalySignalScene-*.js` (`14,484 B` transfer, `4.4 ms`) loaded strictly after WebGL ownership; `--disable-webgl --disable-webgl2` pass recorded `0` `AnomalySignalScene` requests on `/detect` |
| 4 | WebGL2 availability | **PASS** | Hardware `WebGL 2.0` (`Intel UHD Graphics D3D11`, `renderMode = "webgl"`, `hasCanvas = true`) |
| 5 | `SpatialEnvironmentShell` ownership | **PASS** | `data-environment-id="phantom-detect-chamber"`, `peakActive = 1`, `currentlyActive = 1`, `window.__NP_DETECT_STATS__()` live |
| 6 | `REAL_AGENT` / `SIMULATED_ENGINE` separation | **PASS** | Operator `/detect` rendered both `REAL AGENT` (`6` rows) and `SIMULATED` (`5` rows) in disjoint West Emerald / East Violet hemispheres; provenance filter switched cleanly `ALL (11) -> REAL_AGENT (6) -> SIMULATED_ENGINE (5) -> ALL (11)` with exact `source_type` query params |
| 7 | Anomaly selection & inspection | **PASS** | Clicking `"DNS Resolution Failure"` fired on-demand `GET /api/v1/diagnostics/anomalies/{id}` and opened `DetectForensicInspector` (`05_operator_forensic_inspector.png`) |
| 8 | Device selection | **PASS** | Clicking `"Devices (17)"` tab → `"Inspect"` opened Device Forensic Inspector (`hasFilterLedgerBtn = true`, `hasOpenAnomaliesLabel = true`) |
| 9 | Camera presets (`1`–`4`) & distinct reset (`R`) | **PASS** | `2` pressed `CAM-02` (`aria-pressed="true"`); `R` preserved `CAM-02` (`true`); typing `1` inside `SearchInput` suppressed shortcut (`CAM-02` remained `true`); `1` switched to `CAM-01` (`true`) |
| 10 | Detection scan (`POST /api/v1/diagnostics/detect`) | **PASS** | Operator scan returned HTTP `200` with live receipt `"Detection scan complete: 30 samples evaluated, 0 created, 20 updated, 0 resolved."`; Demo Sandbox scan returned `"Detection scan complete: 24 samples evaluated, 0 created, 15 updated, 0 resolved."` |
| 11 | Forensic inspector (`ADR-045` & `ADR-031`) | **PASS** | Verified `Layer 1 Detector Score (0.00–1.00) — Not a Calibrated Probability`, `Observed vs. Rolling MAD Baseline`, and on-demand `"Load Correlated Evidence"` (`GET /api/v1/diagnostics/incidents/{id}`) displaying `Evidence-Strength Composite Score — Not a Calibrated Probability` *(note vertical crowding finding `E643-F02`)* |
| 12 | CSS 3D fallback | **PASS (with P1)** | Activated cleanly on unrecovered context loss (`fallbackReason="context-lost"`) and `--disable-webgl --disable-webgl2` (`hasCss3dStage=true`, `hasCanvas=false`, `pageErrors=[]`). Two P1 defects found: `fallbackReason="release-failed"` with `THREE.WebGLRenderer` console error on policy-disabled WebGL (`E643-F03`) and HUD occlusion over `DetectCss3DStage` (`E643-F04`) |
| 13 | Mobile bottom sheet (`390×844`) | **PASS (with P2)** | Mounted at `defaultSnap="half"` (`hasDesktopDock=false`); expanding set `role="dialog"`, `aria-modal="true"`, paused WebGL completely (`expandedIdleFrameDelta5s = 0`), and `Escape` collapsed back to `"half"` (`04` & `06` PNGs). `3` tab pills measured `34 px` height (`E643-F06`) |
| 14 | Authentication expiry (`401`) | **PASS** | Intercepting auxiliary `GET /api/v1/devices` with HTTP `401` immediately cleared auth state and redirected to `/login` (`auxiliary401RedirectedToLogin = true`, `pathAfter401 = "/login"`) |
| 15 | Demo Sandbox restrictions | **PASS** | Direct navigation to `/detect?source=REAL_AGENT` coerced URL to `/detect?source=SIMULATED_ENGINE`, hid provenance dropdown, displayed Demo Sandbox lock badge, and issued **`0`** backend `REAL_AGENT`, `/api/v1/agents`, `/state`, or production requests (`07_demo_sandbox_1440x900.png`) |
| 16 | Loading states | **PASS** | Suspense fallback and loading skeletons verified during lazy chunk mount and Vitest suites |
| 17 | Empty states | **PASS** | Verified in live Demo Sandbox before session creation (`07_demo_sandbox_1440x900.png`) and via synthetic empty `GET /anomalies` (`hasEmptyTitle = true`, `freshness = "EMPTY WINDOW"`) |
| 18 | Stale telemetry states | **PASS (Vitest + Live Note)** | Verified in `phantom-detect-stage-d.test.tsx` Test #10 (`STALE DATA` badge on `polling.status === "degraded"`). In live Chrome synthetic `500` probe, production `QueryClient` `retry: 1` (`main.tsx:13`) kept the query in its 1s retry backoff during the 1.0s check window; see §7 limitation note |
| 19 | Error states (`429`, `500`, `403`, `404`) | **PASS** | Live Chrome `429` scan interception rendered `"Rate limit exceeded (429)"` `role="alert"` without wiping the chamber; `500` + `Retry` recovered all `11` rows (`recoveredRowsAfterRetry = 11`); `403`/`404`/`500` also verified deterministically in Stage D & diagnostics Vitest suites |
| 20 | Browser refresh & direct route navigation | **PASS** | `Page.reload` directly on `/detect` restored `/detect` in `renderMode="webgl"` with `peakActive=1`, `currentlyActive=1`, `0` console/page errors |

---

## 3. WebGL Lifecycle Verification (§4)

### 3.1 Managed Cross-Route 10-Cycle Loop (`/` → `/detect` → `/settings` → `/detect` × 10)
- **Global Invariant (`<= 1` Active WebGL Context at Any Instant):** **PASS (`maxPeakActiveAcrossAllCycles = 1` across all 10 cycles and all 30 sequential context allocations)**.
- **Per-Cycle Confirmation:** Every cycle (`1`..`10`, `~2.24 s/cycle`) incremented `totalCreated` by `3` (`/`, `/detect`, `/detect`) while maintaining `peakActive = 1` and confirming loss of every outgoing context (`lostCount = 3, 6, 9, ..., 30`).
- **Route Unmount Release Timing (`/detect` → `/settings`):** Active contexts dropped from `1` to **`0`** in **`15.7 ms`** (`<< 500 ms` fail-closed barrier; `currentlyActive = 0`, `lostCount = 31`).
- **Post-GC JS Heap Stability (`Runtime.getHeapUsage` after `HeapProfiler.collectGarbage`):**
  - Before 10× loop: `20.35 MB`
  - After 10× loop: `28.60 MB`
  - Net drift: **`+8.25 MB`** (`<= 15.0 MB` budget — **PASS**)
- **Console / Page Errors during Pass 1 (including 10× loop):** **`0` console errors, `0` page errors, `multipleThreeWarning = false`**.
- **Responsive Resize Stability (`1440×900` → `1366×768` → `768×1024` → `390×844`):** `responsiveNoUnmountLedger = { totalCreated: 1, peakActive: 1, currentlyActive: 1, lostCount: 0 }` — **ZERO** WebGL context recreation across all 4 responsive transitions.

### 3.2 WebGL Context Loss, Recovery & Fallback Transitions
- **Recoverable Loss (`WEBGL_lose_context.loseContext()` → `restoreContext()`):**
  - Entered `duringLossMode = "restoring"` with `webgl-restoring-banner` visible (`true`), then recovered cleanly to `afterRestoreMode = "webgl"`. (**PASS**)
- **Unrecovered Loss (`loseContext()` without restore, waited `4.2 s` > `3.0 s` recovery timeout + `500 ms` teardown barrier):**
  - Transitioned cleanly to `renderModeAfterTimeout = "css3d-fallback"`, `fallbackReason = "context-lost"`, `hasDetectCss3dStage = true`, `hasRetry3dButton = true`. (**PASS**)
- **Policy/Flag-Disabled WebGL (`--disable-webgl --disable-webgl2`):**
  - `DetectCss3DStage` mounted cleanly (`hasCanvas = false`, `pageErrors = []`), **however** `fallbackReason` reported `"release-failed"` (instead of `"webgl-unsupported"`) with `THREE.WebGLRenderer` console errors because Chrome still exposes the `window.WebGL2RenderingContext` global constructor when WebGL is flag-disabled — logged as **`E643-F03` (P1)**.

---

## 4. Browser Performance Measurements (§5)

All measurements below were captured live in Google Chrome `159.0.8154.113` on hardware `Intel(R) UHD Graphics (D3D11)` and strictly separate **WebGL resource counts**, **CPU-side geometry buffer estimates**, **texture/render-target estimates**, and **JS heap usage** (never presenting resource counts as GPU VRAM in MB):

| Profile | Viewport (DPR / CPU) | Overflow | Frame Time `p50` / `p95` / `p99` | Derived FPS `p50` / `p95` | Idle 5s Frames | WebGL Resource Counts (`drawCalls` / `geoms` / `tex` / `tris`) | CPU Geometry Estimate | Texture & RT Estimate | JS Heap (V8) | Budget Verdict |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | ---: | ---: | ---: | :---: |
| **Desktop** | `1440×900` (`1.0x`, `1×`) | `0 px` | `6.1` / `12.2` / `18.2 ms` | `163.9` / `82.0` | `2` | `35` (`<=140`) / `49` (`<=160`) / `6` (`<=12`) / `5,662` | `0.13 MiB` (`137,180 B` `<=10 MiB`) | `11.00 MiB` (`11,534,336 B` `<=12 MiB`) | `42.21 MB` | **PASS** |
| **Laptop** | `1366×768` (`1.0x`, `1×`) | `0 px` | `6.1` / `12.2` / `12.2 ms` | `163.9` / `82.0` | `3` | `40` (`<=140`) / `49` (`<=160`) / `6` (`<=12`) / `6,086` | `0.13 MiB` (`137,180 B` `<=10 MiB`) | `11.00 MiB` (`11,534,336 B` `<=12 MiB`) | `29.61 MB` | **PASS** |
| **Tablet** | `768×1024` (`1.5x`, `1×`) | `0 px` | `6.2` / `18.2` / `18.4 ms` | `161.3` / `54.9` | `2` | `29` (`<=120`) / `49` (`<=140`) / `6` (`<=10`) / `5,334` | `0.13 MiB` (`137,180 B` `<=10 MiB`) | `5.00 MiB` (`5,242,880 B` `<=6 MiB`) | `25.83 MB` | **PASS** |
| **Mobile (Resize)** | `390×844` (`1.25x`, `4×`) | `0 px` | `6.1` / `12.2` / `24.3 ms` | `163.9` / `82.0` | `1` (`0` expanded) | `37` (`<=50`) / `44` (`<=60`) / `5` (`<=6`) / `2,466` | `0.07 MiB` (`72,804 B` `<=10 MiB`) | `0.75 MiB` (`786,432 B` `<=2 MiB`) | `26.20 MB` | **PASS** |
| **Mobile (Cold)** | `390×844` (`1.25x`, `4×`) | `0 px` | — | — | `3` | `41` (`<=50`) / `31` (`<=60`) / `4` (`<=6`) / `2,738` | `0.07 MiB` (`72,804 B` `<=10 MiB`) | `0.75 MiB` (`786,432 B` `<=2 MiB`) | — | **PASS** |

- **Initial & Lazy Resource Timings:**
  - `/login` FCP: **`136 ms`**, LCP: **`320 ms`**.
  - `/` → `/detect` total route + lazy WebGL2 scene mount: **`842.4 ms`**.
  - `PhantomDetectChamber-*.js`: `30,689 B` transfer (`117,281 B` decoded) in `6.6 ms`.
  - `AnomalySignalScene-*.js`: `14,484 B` transfer (`45,393 B` decoded) in `4.4 ms`.
  - `three-core-*.js`: `196,631 B` transfer (`765,195 B` decoded) in `31.7 ms` (shared lazy vendor chunk).
  - `r3f-drei-vendor-*.js`: `127,654 B` transfer (`378,411 B` decoded) in `22.8 ms` (shared lazy vendor chunk).
- **Reduced Motion (`prefers-reduced-motion: reduce`):** Kept `renderMode = "webgl"` with `data-reduced-motion = "true"` (never forced CSS fallback); `idleFrameDelta5s = 2` (see `E643-F08` for HTTP polling re-render invalidation).

---

## 5. Accessibility Verification (`axe-core 4.14.1` WCAG 2.2 AA — §6)

Executed genuine `axe.run(..., { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })` across 5 live states + a dedicated audit scoped strictly to `[data-testid="phantom-detect-chamber"]`:

| Audit Context | Passes | Incomplete | Violations | Affected Nodes & Root Cause |
| :--- | :---: | :---: | :---: | :--- |
| **`phantom-detect-chamber` Scoped (`1440×900`)** | — | — | **`1`** | `label-content-name-mismatch` (`serious`, WCAG 2.1 SC 2.5.3): `1` node — `button[aria-label="Toggle analytical dock (D)"]` (`DetectSpatialHud.tsx:1936`) whose visible label is `"Full"` / `"Expand"` / `"Minimize"` (`E643-F01`). **Zero** contrast, ARIA, landmark, or heading violations inside PhantomDetect! |
| **Full Page `1440×900` Default** | `31` | `2` | **`1`** (`5` nodes) | Same `1` node in `DetectSpatialHud.tsx` + `4` pre-existing `AppShell.tsx` chrome buttons (`Collapse sidebar`, `System transport`, `Notifications`, `Account menu` — `E643-F05`) |
| **Full Page `1440×900` Inspector Open** | `31` | `2` | **`1`** (`5` nodes) | Identical `5` nodes; **0 new violations** introduced by `DetectForensicInspector` |
| **Full Page `390×844` Mobile Half** | `26` | `1` | **`1`** (`1` node) | Pre-existing `AppShell.tsx` `Notifications` button only (**`0` violations inside PhantomDetect on mobile!**) |
| **Full Page `390×844` Mobile Expanded** | `25` | `1` | **`0`** | **ZERO violations** (`role="dialog"`, `aria-modal="true"`, `Escape` collapse verified) |
| **Full Page `1440×900` CSS 3D Fallback** | `31` | `2` | **`1`** (`5` nodes) | Identical `5` nodes; **0 new violations** inside `DetectCss3DStage` |

- **Mobile Touch Targets (`390×844`):** `29 / 32` interactive elements inside `phantom-detect-chamber` met `>= 44×44 px`; `3` tab buttons (`Anomaly Ledger (6)`, `Signal History`, `Devices (9)`) measured `34 px` tall (`< 44 px`, WCAG 2.2 SC 2.5.8 — logged as `E643-F06`).

---

## 6. Security & Provenance Verification (§7)

- **Demo Sandbox Zero-`REAL_AGENT` Audit (Pass 2 + Follow-Up):**
  - Across `16` backend API requests emitted on `/detect?source=REAL_AGENT` (including live Demo Detection Scan), **`0`** requests targeted `REAL_AGENT`, `/api/v1/agents`, `real:`, or passive `/simulations/sessions/{id}/state`, and **`0`** requests targeted `embarko.app`.
  - Browser URL was immediately coerced from `/detect?source=REAL_AGENT` to `/detect?source=SIMULATED_ENGINE`, provenance `<Select>` remained absent, and the Demo Sandbox lock badge remained visible.
- **Operator Provenance & Actor Isolation:**
  - `REAL_AGENT` (`6` rows) and `SIMULATED_ENGINE` (`5` rows) remained strictly tagged, physically separated across West Emerald / East Violet hemispheres, and individually filterable with cross-provenance inspector clearing.
  - PostgreSQL 16 E2E suite (`tests/test_diagnostics_api_e2e.py`, `14/14` pass) re-confirmed Demo `403`, cross-operator IDOR `403`, per-actor `429`, and actor-scoped realtime isolation.
- **Authentication Expiry & Assets:**
  - Live `401` on auxiliary `GET /api/v1/devices` cleared `AUTH_QUERY_KEY` and redirected cleanly to `/login` once.
  - Zero secrets in built assets, zero ground-truth fields (`fault_id`, `fault_type`, `FaultScenario`) exposed in DOM or responses, zero console/page errors during normal Pass 1 & Pass 2 runs.

---

## 7. Professional Product Design & UI/UX Quality Audit (Part II — §8–§16)

All 9 rendered PNG screenshots (`01` through `09` in `m643_stage_e_evidence/`) were visually inspected alongside `frontend/src/styles/tokens.css`, `AppShell.tsx`, `DetectSpatialHud.tsx`, and `DetectCss3DStage.tsx`.

### 7.1 What Meets NetPhantom Professional Standards
- **Design System Token Fidelity (§9, §11):** Uses committed `tokens.css` variables exclusively (`#060911` obsidian app canvas, `#0E1525` solid analytical dock/inspector wells for WCAG AAA contrast, `#10B981` emerald `REAL_AGENT` vs. `#8B5CF6` violet `SIMULATED_ENGINE` vs. `#F59E0B` amber `DEMO_SANDBOX`, and restrained Phantom Glass L1/L2 chrome without nested glass layers).
- **Typography & Hierarchy (§10):** Clean left-aligned engineering typography using self-hosted `Space Grotesk` (`PhantomDetect`, `Signal Forensics Dock`), `Inter` (body, labels), and `JetBrains Mono` (`tabular-nums` scores `0.95`, `0.98`, UTC timestamps, `N >= 20`, `CAM-01`..`CAM-04`). Zero generic marketing fluff.
- **Iconography & Technical Authenticity (§13–§14):** Consistent Lucide + custom NetPhantom SVG icons (`IconSpectralNode`, `IconProvenanceReal`, `IconProvenanceSim`, `IconReadOnlyShield`) paired with non-color-only severity badges (`CRITICAL`, `HIGH`, `MED`, `LOW`), genuine persisted telemetry, explicit `ADR-045` & `ADR-031` uncalibrated-score disclosures, and an honest centered empty state (`07_demo_sandbox_1440x900.png`).
- **3D Spatial Architecture (`01`, `03`, `07`):** On `768×1024` (`03_tablet_768x1024_operator.png`) and `1440×900` (`01_desktop_1440x900_operator.png`), the Split-Hemisphere Polar Signal Telemetry Chamber reads unmistakably as an authentic network telemetry stage — clearly separating emerald Real Local links on the West from violet Simulated Lab nodes on the East across concentric severity rings.

### 7.2 Visual, Ergonomic & Accessibility Findings Identified in Actual Screenshots (Defect Register — §17)

| ID | Sev | Affected Component | Evidence | Description & Reproduction | Risk | Recommended Correction | Blocks Final Sign-Off? |
| :---: | :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| **`E643-F01`** | **P1** | `DetectSpatialHud.tsx:1936` | `axe-core 4.14.1` (`detectChamberOnlyViolationsCount = 1`) | Dock toggle button renders visible text `"Full"` / `"Expand"` / `"Minimize"` while `aria-label="Toggle analytical dock (D)"` omits that visible text (`WCAG 2.1 SC 2.5.3 label-content-name-mismatch`, impact `serious`). | Voice-control users saying *"Click Full"* cannot activate the dock toggle; fails strict `axe-core` WCAG 2.2 AA zero-violation gate. | Match `aria-label` to visible label prefix (e.g., `"Full analytical dock (D)"` / `"Expand analytical dock (D)"` / `"Minimize analytical dock (D)"`) or omit overriding `aria-label` and use `title` for shortcut hint. | **YES (1-line authorized fix)** |
| **`E643-F02`** | **P1** | `PhantomDetectChamber.tsx:266`, `DetectSpatialHud.tsx:1853-1884` | Screenshots `02_laptop_1366x768_operator.png` & `05_operator_forensic_inspector.png` | Because `dockState` defaults to `"compact"` at all desktop/laptop heights (`<= 900 px`), the Top Bar + Filter Ribbon (`~185–245 px`) and Bottom Dock (`~325 px`) squeeze the 3D Chamber center to `~140 px` on `1366×768` laptops (wrapping the Top Bar onto 3 rows with `[|]` orphaned on row 3) AND clip the right-hand `DetectForensicInspector` vertically into a `~220 px` slit (`05`) cutting off `"Tier: Deterministic Rule Threshold"` and hiding MAD σ evidence below the fold. | Severely degrades both the 3D spatial presence on standard `1366×768` laptops and forensic investigation ergonomics whenever the inspector opens. | 1) Mirror Milestone 6.4.2 `OverviewPage`: default `dockState` to `"collapsed"` when `viewportDims.height < 820` (e.g. `1366×768`). 2) Auto-collapse dock (or overlay inspector with full `max-h-[calc(100%-120px)]`) when `inspectorOpen && selection.kind !== "none"` so the Forensic Inspector displays score + MAD baseline + incident link without cramped clipping. 3) Tighten Top Bar spacing at `1366px` so `[|]` stays on row 2. | **YES (UX/layout)** |
| **`E643-F03`** | **P1** | `SpatialEnvironmentShell.tsx` (shared M6.4.1) | `webglDisabledFallback`: `fallbackReason="release-failed"`, `consoleErrors` (`THREE.WebGLRenderer`) | Under Chrome `--disable-webgl --disable-webgl2`, `window.WebGL2RenderingContext` still exists globally, so non-allocating capability detection grants ownership, `<Canvas>` throws inside `ErrorBoundary`, and teardown reports `"release-failed"` (500ms timeout) instead of `"webgl-unsupported"` while logging WebGLRenderer errors. | Users with enterprise-policy-disabled WebGL see a `"WebGL Context Release Failed"` message instead of clean `"WebGL Unavailable"` fallback and experience a 500ms stall + error logs. | In `SpatialEnvironmentShell`'s `CanvasCreationBoundary` / `SpatialSceneErrorBoundary`, call `confirmNoContextAllocated()` when `THREE.WebGLRenderer` fails prior to context creation (matching `"Error creating WebGL context"`), releasing ownership immediately with `fallbackReason = "webgl-unsupported"`. *(Requires shared M6.4.1 authorization.)* | **YES (or document as M6.4.1 shared follow-up)** |
| **`E643-F04`** | **P1** | `DetectCss3DStage.tsx` / `Css3DSpatialFallback.tsx` | Screenshot `08_webgl_disabled_css3d_fallback.png` | When CSS 3D fallback activates on desktop (`1440×900`), `DetectCss3DStage` is centered in `Plane 0` (`absolute inset-0 z-0`) directly underneath Plane 2 Top Bar (`~185 px`) and Plane 3 Compact Dock (`~325 px`), visually clipping the top camera bar and bottom cards behind the floating HUD overlays. | Interactive fallback cards in the top/bottom of `DetectCss3DStage` are visually occluded and partially unclickable until the user manually collapses the dock. | Add safe vertical padding / scrollable center viewport inset (`pt-[190px] pb-[64px]`) for `DetectCss3DStage` when rendered inside desktop `Css3DSpatialFallback`, and auto-collapse `dockState` on `mode === "css3d-fallback"`. | **YES (fallback usability)** |
| **`E643-F05`** | **P2** | `AppShell.tsx` (pre-existing global shell) | `axe-core 4.14.1` (`4` nodes on desktop, `1` on mobile) | `4` pre-existing `AppShell` buttons (`Collapse rail`, `Live · HTTP Sync`, `Notifications`, `Stage E Operator`) fail `WCAG 2.1 SC 2.5.3` (`label-content-name-mismatch`) because their `aria-label` overrides do not contain their visible text. | Fails page-wide `axe-core` audit even when `/detect` itself has zero violations. | Align `AppShell.tsx` button `aria-label` attributes with visible labels in a dedicated global shell accessibility pass (outside Milestone 6.4.3 scope). | No (pre-existing global shell) |
| **`E643-F06`** | **P2** | `DetectSpatialHud.tsx:948-970` (`DetectAnalyticalWell` tabs) | `mobileTouchTargets` (`34 px < 44 px`), screenshot `04_mobile_390x844_half.png` | On mobile `390×844`: (1) the 3 tab buttons (`Anomaly Ledger (6)`, `Signal History`, `Devices (9)`) are `34 px` tall (`< 44 px` SC 2.5.8 target); (2) in `half` snap, stacked header/search/filter/tab/sort controls fill the entire half-sheet before the first anomaly card appears; (3) the mobile camera pill bar shows a horizontal scrollbar bar beneath `CAM-01`/`CAM-02`. | Slightly tight mobile touch height on tabs and extra scroll needed to see the first anomaly card in `half` snap. | Add `min-h-[44px]` to mobile tab buttons (`isMobileSheet`), collapse mobile Search/Severity/Sort behind a compact `"Filters"` toggle in `half` snap so the first anomaly card renders immediately above the fold, and hide scrollbar on `HardwareCameraControls` inner track. | No (recommended polish) |
| **`E643-F07`** | **P2** | `DetectArchitectureMeshes.tsx` & `DetectSpatialHud.tsx:1693-1765` | Screenshots `01`, `02`, `03`, `07` | (1) Cyan flat hexagonal caps on red 3D anomaly pillars read visually flat compared to the realistic PBR hardware pedestals, and outer East/West hardware silhouettes are slightly under-lit against `#060911`. (2) Search placeholder (`"Search loaded paç"`) and Provenance select (`"All Sources (Disjoin"`) truncate slightly at `1440px`/`1366px`. (3) On tablet `768×1024` (`03`), the ledger `Investigate` button requires horizontal scroll inside the table. | Minor visual polish & text truncation; reduces first-glance industrial realism slightly. | Replace bright cyan pillar caps with brushed metallic collars + restrained severity rim rings; boost studio rim `Lightformer` intensity slightly; shorten placeholder to `"Search page..."` and select label to `"All Sources"`; make tablet `768px` use compact card rows or hide `TIER`/`DETECTED` columns below `1024px`. | No (polish) |
| **`E643-F08`** | **P3** | `AnomalySignalScene.tsx` / `useRealtimePolling.ts` | `benchmarks[*].idleFrameDelta = 1..3` over `5.0 s`; `reducedMotionCheck.idleFrameDelta5s = 2` | While undisturbed for 5s, global 2s HTTP polling updates `useUiStore.polling` (`lastSyncAt`), triggering a lightweight React re-render and `1–3` demand frames (`0.2–0.6 fps`) rather than strict `0` frames (note: expanded mobile sheet achieves strict `0` frames via `frameloop="never"`). | Negligible GPU cost (`~0.4 fps`), slightly above strict `0` undisturbed demand frame target. | Memoize `AnomalySignalScene` props / avoid passing rapidly-changing `lastSyncAt` into the 3D scene `viewModel` or select only `polling.status` (not `polling` object reference) inside `PhantomDetectChamber.tsx`. | No (minor optimization) |

---

## 8. Engineering Quality Gates vs. Stage D Baseline (§19)

| Gate | Command | Exit Code | Stage D Baseline | Stage E Verified Result | Delta |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **TypeScript Strict Check** | `cd frontend; npm run typecheck` | **`0`** | `0` errors | **`0` errors** | Unchanged |
| **ESLint** | *(Checked `frontend/package.json`)* | N/A | Not configured | **Not configured in `package.json`** *(reported transparently)* | Unchanged |
| **Full Frontend Vitest** | `cd frontend; npm test -- --run --no-file-parallelism` | **`0`** | `19/19` files, `154/154` tests | **`19/19` files, `154/154` tests** (`124.36s`) | Unchanged |
| **Production Vite Build** | `cd frontend; npm run build` | **`0`** | `2,998` modules, `index` `121.35 kB` gz, `Scene` `14.18 kB` gz | **`2,998` modules**, `index-ttULDrLh.js` **`121.35 kB` gz**, `PhantomDetectChamber-BetjQlF-.js` `30.39 kB` gz, `AnomalySignalScene-COFDg_gQ.js` **`14.18 kB` gz**, `0` static 3D imports | Unchanged |
| **Backend Ruff Lint** | `cd backend; .\.venv\Scripts\ruff.exe check app main.py` | **`0`** | `0` errors | **`0` errors** | Unchanged |
| **Backend Strict Mypy** | `cd backend; .\.venv\Scripts\mypy.exe app main.py` | **`0`** | `0` issues (`81` files) | **`0` issues across `81` files** | Unchanged |
| **Backend Core Pytest** | `pytest -q tests/test_simulation_core.py tests/test_phantomdetect_core.py tests/test_phantomai_core.py` | **`0`** | `33/33` passed | **`33/33` passed** (`6.91s`) | Unchanged |
| **Backend PostgreSQL 16 E2E** | `DATABASE_URL=...localhost:5434/netphantom pytest -q tests/test_diagnostics_api_e2e.py` | **`0`** | `14/14` passed | **`14/14` passed** (`22.25s`) | Unchanged |
| **Windows Local Agent** | `cd agent; .\.venv\Scripts\python.exe -m pytest -q` | **`0`** | `54/54` passed | **`54/54` passed** (`9.58s`) | Unchanged |
| **Live Chromium WebGL2 Suite** | 4-pass Chrome `159.0.8154.113` + follow-up probe | **`0`** | Not executed in Stage D | **Executed live (`9` screenshots, `10×` WebGL loop, `axe-core 4.14.1`, Demo & Operator audits)** | **NEW Stage E** |

---

## 9. Environmental & Testing Limitations

1. **Physical Mobile Hardware & GPU Process Memory:** Mobile `390×844` benchmarks were executed via Chrome DevTools device emulation (`DPR 1.25`, `4×` CPU throttle) on Windows Intel UHD Graphics rather than a physical iOS/Android GPU; Chrome Task Manager GPU-process VRAM was not directly accessible via CDP, so texture/geometry memory is explicitly reported as CPU-side buffer and texture/render-target estimates alongside V8 JS heap (`Runtime.getHeapUsage`).
2. **Production `QueryClient` `retry: 1` Backoff During Synthetic `500` Probe:** In live Chrome, `frontend/src/main.tsx:13` sets `retry: 1` (~`1s` retry delay before settling `isError=true`), so the `1.0s` synthetic `500` probe window caught the query mid-retry before `ErrorPanel` appeared (subsequent `Retry` recovered all `11` rows cleanly; immediate `500` alert rendering is verified deterministically in `diagnostics-integration.test.tsx`).
3. **ESLint:** Not installed or configured in `frontend/package.json`; TypeScript `tsc --noEmit` strict checking (`0` errors) and static security/immutability audits were executed instead.
4. **Local Staging Seed Data:** One local staging Operator (`stage_e_op@netphantom.local`) and test telemetry rows were created strictly inside the local Docker PostgreSQL 16 container (`localhost:5434`); zero production resources were contacted.

---

## 10. Git Governance & Immutability Verification (§20)

- **Branch:** `main`
- **Git `HEAD` Before Stage E:** `21599acfb27cc4e024c172916643dca3fdf8a445`
- **Git `HEAD` After Stage E:** `21599acfb27cc4e024c172916643dca3fdf8a445`
- **Git Commit Executed:** **NO**
- **Git Push Executed:** **NO**
- **Accepted Stage A / B / C / D Source Modifications:** **ZERO** (`11/11` Stage A–C files and `4/4` Stage D files verified byte-identical via SHA-256; all `15` protected repository paths show empty `git diff --stat HEAD`).
- **Stage E Artifacts Added:**
  - `docs/testing/MILESTONE_6_4_3_STAGE_E_EXECUTION_REPORT.md`
  - `artifacts/NETPHANTOM_MILESTONE_6_4_3_STAGE_E_REVIEW.zip` (report, both raw Chrome JSON logs, all `9` high-resolution PNG screenshots, and SHA-256 + CRC-32 `MANIFEST.json`).

**Next Recommended Action:** Review the 4 documented P1 findings (`E643-F01`, `E643-F02`, `E643-F03`, `E643-F04`) and optional P2 polish items (`E643-F06`, `E643-F07`) and advise whether to authorize a narrowly scoped Stage E.1 Polish & Accessibility Remediation patch before final Milestone 6.4.3 sign-off.
