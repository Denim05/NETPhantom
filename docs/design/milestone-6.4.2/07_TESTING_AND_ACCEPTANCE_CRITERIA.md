# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 07 — Testing & Acceptance Criteria

- **Document ID:** `NP-M642-07`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Verification Discipline:** Mocked/jsdom unit tests and live Chromium browser tests MUST always be reported separately. Zero runtime verification is claimed during this planning milestone. All thresholds in §2 and §3 align 1-to-1 with Document `06`.

---

## 1. Automated Unit & Integration Test Matrix (Vitest + Testing Library)

All tests below will live in `frontend/src/components/spatial/overview/overview-chamber.test.tsx` and MUST pass alongside all `87` existing frontend tests:

| Test Suite | Required Assertions |
| :--- | :--- |
| **1. Pure View-Model Provenance Separation & Readiness Formulas (`overview-view-model.ts`)** | - `RealWingViewModel` and `SimulatedWingViewModel` never share or average latency, packet loss, jitter, throughput, or readiness scores.<br>- Exact `computeDeterministicReadiness()` verification: healthy probe scores `>= 80` (`OPTIMAL`), missing `gatewayRttMs` incurs `-35`, non-`"NOERROR"` `dnsRcode` incurs `-30`, packet loss incurs `min(35, pct * 1.5)`, excess latency `> 20 ms` incurs `min(15, (ms - 20)/8)`; offline / `NO_ACTIVE_AGENT` / all-null probes return `score: null` (`UNMEASURED`); `NaN`/`±Infinity`/negative inputs sanitize cleanly to `null`.<br>- Exact `computeSimulatedReadiness()` verification: `NO_ACTIVE_SIMULATION` returns `score: null` (`UNMEASURED`); active latency/loss/blind-diagnostic severity penalties clamp cleanly to `[0, 100]` without spurious missing-gateway penalties.<br>- UI captions explicitly state **"Deterministic Readiness (0–100)"** and never display synthetic `"99.98% uptime"` (`ADR-043`).<br>- `REAL_AGENT` 4-hop chain marks `dns_resolver`, `upstream_wan`, and `external_target` as `inferredBoundary: true` and NEVER assigns `NP-3D-CGW-01`.<br>- Simulated representative cluster (`ADR-042`) deterministically prioritizes `IncidentSummaryResponse.primary_device_id` → active `AnomalySummaryResponse.device_id` → core nodes → endpoints and caps at `<= 12` (desktop/tablet) / `<= 6` (mobile) while reporting `hiddenOverflowCount`. |
| **2. Strict Demo Sandbox Zero-`REAL_AGENT`-Request Isolation** | - Under `session_mode === "DEMO_SANDBOX"` (`can_access_real_agents: false`), `OverviewPage` issues **ZERO** requests to `/api/v1/agents`, `/api/v1/telemetry/series?source_type=REAL_AGENT`, `/api/v1/devices?source_type=REAL_AGENT`, `/api/v1/diagnostics/anomalies?source_type=REAL_AGENT`, `/api/v1/diagnostics/incidents?source_type=REAL_AGENT`, or real incident detail endpoints.<br>- Real wing renders locked amber state + *"Switch to Operator Login"* action; Simulated wing renders live telemetry, topology (`getSimNetwork`), and incidents cleanly.<br>- Mobile (`390px`) Demo Sandbox defaults to `simulated` scope per `UX-DEC-02`. |
| **3. Verified API Contracts & ADR-012 / ADR-035 Blindness** | - Overview never calls `getSimSessionState()` on passive mount (read-only `listSimNetworks` / `getSimNetwork` / `listSimSessions` only).<br>- Incident list binds strictly to `IncidentSummaryResponse` fields (`primary_device_id`, `evidence_count`, `confidence_score`, `is_calibrated_probability: false`); `blast_radius` renders ONLY after on-demand `getIncidentDetail(incidentId)` resolves.<br>- `DiagnosticSignalOverlay` signals pass `assertBlindDiagnosticSignal()` and contain zero `fault_handle_id`, `fault_id`, `fault_type`, `faultScenario`, or `groundTruth` fields.<br>- Incident inspector displays permanent `ADR-031` disclosure (*"Evidence-Strength Score (Uncalibrated) — Not a Probability"*). |
| **4. Operational Edge States** | - Loading skeleton (`aria-busy="true"`).<br>- Offline real agent (`NO ACTIVE AGENT` + `Enroll Windows Agent` CTA).<br>- Empty simulated lab (`NO ACTIVE SIMULATION` + `Open PhantomSim` CTA).<br>- Partial diagnostics `500` error shows inline `ErrorPanel` with `requestId` & `Retry` without crashing the Overview chamber.<br>- Total API failure renders recoverable top `ErrorPanel`. |
| **5. Spatial Lifecycle, CSS 3D Fallback & Reduced Motion** | - `OverviewPage` mounts `OverviewCommandScene` exclusively through `SpatialEnvironmentShell` (`desiredFrameloop="demand"`).<br>- Under `prefers-reduced-motion: reduce`, WebGL scene remains mounted & static (`data-render-mode="webgl"`, `frameloop="demand"`, 1-frame camera snaps, NEVER CSS fallback).<br>- Under unsupported WebGL or failed restoration, `OverviewCss3DStage` renders cleanly inside `Css3DSpatialFallback` while preserving `selection` and `timeWindow`, and zero lazy 3D scene chunks are invoked.<br>- Unmounting Overview triggers `SpatialContextManager.beginTeardown()` cleanly (`500 ms` fail-closed `isContextLost() === true` barrier) before another route can mount. |
| **6. Interaction, Non-Duplicate Keyboard Shortcuts & Mobile Composition** | - Selecting an incident row transitions to `CAM-05`, fetches `getIncidentDetail`, opens `GlassInspector`, and exposes deep link `/ai?incident=<id>`.<br>- Keyboard verification: `1` selects `CAM-01`, `2` selects `CAM-02`, `3` selects `CAM-03`, `4` selects `CAM-04`, **`R` resets the currently active preset** (proving `R` while on `CAM-02` re-centers `CAM-02` rather than jumping to `CAM-01`), `I` toggles inspector, `D` cycles dock, `[`/`]` steps entities, `Esc` dismisses.<br>- Input & modal exclusion verification: shortcuts are strictly ignored when focus is inside `<input>`, `<textarea>`, `<select>`, `[contenteditable="true"]`, `[role="textbox"]`, `[role="combobox"]`, when `Ctrl`/`Meta`/`Alt` is pressed (`Ctrl+R`, `Ctrl+1`), or when `[aria-modal="true"]` (`EnrollAgentDialog` / `expanded` `SpatialBottomSheet`) is open.<br>- Mobile (`390×844`, `360×800`, and short `390×620`) mounts `SpatialBottomSheet` (`peek / half / expanded`, modal `inert` + focus trap when `expanded`, pauses 3D `frameloop="never"`, respects bottom-nav clearance and safe-area insets). |

---

## 2. Static, Verified Lazy-Chunk & Cross-Repo Regression Gates

| Gate | Command | Mandatory Pass Criterion (Aligned with Document `06` §2.1) |
| :--- | :--- | :--- |
| **TypeScript Strict** | `npm run typecheck` (`tsc --noEmit`) | `0` errors |
| **Vitest Suite** | `npm test -- --run` | `100%` passing (`87` existing + all new Milestone 6.4.2 tests) |
| **Production Build & Lazy Chunk Audit** | `npm run build` (`vite build`) | Clean build verifying:<br>- `index-*.js <= 130 kB` gzip (**ZERO** `three`, `@react-three/*`, or `OverviewCommandScene` code)<br>- `index-*.css <= 48 kB` gzip<br>- New lazy `OverviewCommandScene-*.js <= 16 kB` gzip<br>- Shared lazy 3D chunks preserved within ceilings (`three-core <= 205 kB`, `r3f-drei-vendor <= 135 kB`, `hardware-library <= 16 kB` gzip)<br>- Network trace on `/login` and `--disable-webgl` confirms **0 bytes** of lazy 3D chunks fetched |
| **Backend & Agent Regression** | Backend `ruff`, `mypy`, PG16 `pytest`; Agent `pytest` | `0` changes, `0` regressions |

---

## 3. Live Chromium Acceptance Criteria (Milestone 6.4.2 Implementation Exit Gate)

Executed against `npm run preview` with authenticated local staging backend (FastAPI + PostgreSQL 16) following Document `06` §4's standardized benchmark protocol (**`2.0 s` warm-up excluded**, **`5.0 s` idle window**, **`10.0 s` interactive sweep**, **mandatory `N / p50 / p95 / p99` reporting**, and **full OS / Chromium / `UNMASKED_VENDOR_WEBGL` / `UNMASKED_RENDERER_WEBGL` / CPU / throttle disclosure**; SwiftShader results flagged and never substituted for hardware GPU FPS sign-off):

| Acceptance Dimension | Desktop (`1920×1080` & `1440×900`, `DPR 1..2`) | Compact Desktop (`1366×768` & `1024×768`, `DPR <= 1.75`) | Tablet (`768×1024`, `DPR <= 1.5`) | Mobile (`390×844` & `360×800`, `DPR 1.25`, `4×` CPU throttle) |
| :--- | :--- | :--- | :--- | :--- |
| **WebGL Ownership & Teardown (`10×` route loop)** | `peakActiveManagedContexts <= 1`, `0` after unmount | `peakActiveManagedContexts <= 1`, `0` after unmount | `peakActiveManagedContexts <= 1`, `0` after unmount | `peakActiveManagedContexts <= 1`, `0` after unmount / fallback |
| **Idle Demand Pause (`5.0 s` window)** | `frameDelta === 0` (visible, hidden, offscreen) | `frameDelta === 0` | `frameDelta === 0` | `frameDelta === 0` (incl. `SpatialBottomSheet` `expanded`) |
| **Interactive Frame Time (`10.0 s` sweep)** | `p50 <= 18.2 ms` (`>= 55 FPS`), `p95 <= 25.0 ms`, `p99 <= 33.3 ms` | `p50 <= 18.2 ms` (`>= 55 FPS`), `p95 <= 25.0 ms`, `p99 <= 33.3 ms` | `p50 <= 22.2 ms` (`>= 45 FPS`), `p95 <= 30.0 ms`, `p99 <= 40.0 ms` | `p50 <= 22.2 ms` (`>= 45 FPS`), `p95 <= 33.3 ms`, `p99 <= 45.0 ms` |
| **Draw Calls (`gl.info.render.calls`)** | `<= 140` (hard cap `<= 180`) | `<= 140` (hard cap `<= 180`) | `<= 120` (hard cap `<= 150`) | `<= 50` (hard cap `<= 60`; `<= 6` `mobile-lod` nodes) |
| **`gl.info.memory` (Integer Counts ONLY)** | `geometries <= 160`, `textures <= 12` | `geometries <= 160`, `textures <= 12` | `geometries <= 140`, `textures <= 10` | `geometries <= 60`, `textures <= 6` |
| **Estimated Geometry / Texture Memory (`gpu-metrics.ts`)** | `<= 10 MB` geom / `<= 12 MB` tex | `<= 10 MB` geom / `<= 12 MB` tex | `<= 8 MB` geom / `<= 6 MB` tex | `<= 4 MB` geom / `<= 2 MB` tex |
| **Chrome Task Manager GPU-Process Delta** | `<= 120 MB` | `<= 120 MB` | `<= 100 MB` | `<= 70 MB` |
| **10× Route-Loop Post-GC JS Heap Drift** | `<= 15 MB` | `<= 15 MB` | `<= 15 MB` | `<= 10 MB` |
| **Layout, Console & Fallback Checks** | Zero console errors, zero `Multiple instances of Three.js` warnings, `>= 60%` focal 3D unobstructed | Zero console errors, `CAM-01..04` zero label wrap, `>= 60%` focal 3D unobstructed | Zero horizontal overflow, slide-over inspector functional | Zero horizontal overflow (`scrollWidth <= viewport`), bottom sheet reconciled across `peek/half/expanded` + orientation resize + safe-area |

Additional mandatory browser exit gates:
1. **WebGL Disabled (`--disable-webgl`):** Renders `OverviewCss3DStage` cleanly inside `Css3DSpatialFallback` with **0 bytes** of lazy 3D chunks downloaded.
2. **Reduced Motion (`prefers-reduced-motion: reduce`):** Keeps WebGL 3D mounted and static (`0` idle frames, 1-frame camera snaps, NEVER CSS 3D fallback).
3. **Accessibility Audit (`axe-core`):** Zero critical or serious violations on `/` across Operator and Demo Sandbox sessions, plus verified keyboard-only traversal.
