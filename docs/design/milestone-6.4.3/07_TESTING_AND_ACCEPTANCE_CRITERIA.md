# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 07 — Testing Strategy, Automated Suites & Milestone Acceptance Criteria

- **Document ID:** `NP-M643-07`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Verification Principle:** Never claim runtime verification from planning documents. Every acceptance criterion below must be proven with actual executed commands, passing test logs, and live Chromium evidence during the implementation phase.

---

## 1. Automated Vitest Test Specification (`detect-chamber.test.tsx`)

All existing tests (`15` files / `104` tests, including `35` Milestone 6.4.1 spatial foundation tests, `17` Milestone 6.4.2 Overview tests, and `5` Milestone 6.3 `diagnostics-integration.test.tsx` tests) MUST remain 100% green, supplemented by **`8` dedicated Milestone 6.4.3 suites**:

| Suite | Scope & Mandatory Assertions |
| :--- | :--- |
| **Suite 1 — Pure TypeScript Foundation & Zero Eager Three.js** | Static `?raw` source assertions verifying `detect-presets.ts`, `detect-view-model.ts`, `detect-resource-lifecycle.ts`, `DetectCss3DStage.tsx`, `DetectSpatialHud.tsx`, and `PhantomDetectPage.tsx` contain **ZERO** static value imports of `"three"`, `"@react-three/fiber"`, or `"@react-three/drei"`. Verifies deterministic hemisphere placement (`X < 0` Real / `X > 0` Sim), `ADR-046` cluster caps (`<= 24` desktop / `<= 12` mobile), and `P64-CRIT-01` prohibition of `NP-3D-CGW-01` in `REAL_AGENT`. |
| **Suite 2 — Demo Sandbox Zero-`REAL_AGENT`-Request Isolation & Demo Detection Scan** | Mounts `PhantomDetectPage` under `DEMO_SANDBOX` session; spies on `globalThis.fetch`; asserts **ZERO** requests containing `REAL_AGENT`, `/api/v1/agents`, or `getSimSessionState`; asserts Provenance selector is hidden/locked to `SIMULATED_ENGINE`; asserts URL deep-link `?source=REAL_AGENT` is coerced to `SIMULATED_ENGINE`. Verifies Demo Sandbox viewer **can** explicitly click `"Run Detection Scan"` against their own accessible `is_demo_sandbox === true` simulated session (`POST /api/v1/diagnostics/detect`), displays honest progress/receipt, disables scan when no Demo session exists, and blocks/handles foreign or expired `?session=` UUIDs (`403`/`404`/`429`). |
| **Suite 3 — `ADR-012` Blindness, On-Demand Detail & `ADR-031` Disclosure** | Asserts `assertBlindDetectRecord()` throws on `fault_handle_id`, `fault_id`, `fault_type`, `faultScenario`, or `groundTruth`. Verifies `GET /api/v1/diagnostics/anomalies/{id}` is **NOT** called on initial list render, fires **strictly once** on explicit row/pillar selection, renders Observed vs. MAD Baseline + `σ` feature contributions + `sample_count`/`cold_start_active`, and displays permanent Layer 1 uncalibrated score disclaimer (and `ADR-031` disclosure when optional `getIncidentDetail` is loaded). |
| **Suite 4 — Session-Selection Contract, Server Filtering, Pagination, Scan & Error States** | Verifies Operator `REAL_AGENT` session discovery (from `getTelemetrySeries` / `listAnomalies`), Operator `SIMULATED_ENGINE` session selection (from `listSimSessions`), strict provenance-to-session agreement before `POST /detect` & `POST /analyze`, source-switch clearing of cross-provenance selections/filters, and refusal to dispatch unverified/inaccessible sessions. Verifies Severity, Status, Detector Method (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`), Provenance, and `device_id` filters reset `page=1` and pass exact query params; verifies `Pagination` (`limit`/`offset`); verifies `"Investigate"` (`POST /analyze` vs. direct `/ai?incident=...`); verifies `401`, `403`, `404`, `429`, `500`, and empty/unmeasured states with `Retry`. |
| **Suite 5 — Spatial Shell, CSS 3D Fallback & Reduced Motion** | Verifies `PhantomDetectPage` mounts inside `SpatialEnvironmentShell` (`environmentId="phantom-detect-chamber"`), activates `DetectCss3DStage` cleanly when WebGL is unavailable, supports full keyboard selection in fallback mode, and clears `activeWebGLOwnerId` on unmount. |
| **Suite 6 — Non-Duplicate Shortcuts (`1`–`4` vs `R`), Focus/Modal Exclusions & Mobile Sheet** | Verifies `2` selects `CAM-02`, `R` preserves `CAM-02` (`aria-pressed="true"`) while incrementing reset nonce, `[`/`]` cycles anomalies, `I` toggles inspector, `D` cycles dock, and shortcuts are strictly suppressed inside `<input>` (`SearchInput`), modifier keys (`Ctrl+R`), and open Radix dialogs. Verifies mobile `390×844` (`defaultSnap="half"`), `390×620` (`defaultSnap="peek"`), `expanded` modal (`role="dialog"`, `aria-modal="true"`), and `Escape -> half`. |
| **Suite 7 — Exception-Safe `DetectSceneResourceOwner` Lifecycle & Shadow Release** | Verifies Desktop ↔ Mobile LOD transitions keep persistent material pools + `HardwareGeometryPool` untouched; replaced responsive geometries dispose strictly once; throwing replaced geometries are retained in `pendingReplacedDisposals` and retried without repeating succeeded siblings or touching active geometries; throwing `finalize()` attempts every remaining resource + shadow `map`/`mapPass` independently and allows safe retry; React unmount does NOT double-dispose manager-owned resources; `SpatialContextManager.beginTeardown()` confirms `isContextLost() === true` within 500 ms. |
| **Suite 8 — Managed Cross-Route Handoff (`/` ↔ `/detect`)** | Mounts `/` (`OverviewPage`) followed by navigation to `/detect` (`PhantomDetectPage`) and back under `SpatialContextManager`, proving strict sequential ownership transfer (`activeWebGLOwnerId` changes ONLY after confirmed `isContextLost() === true` of outgoing route). |

---

## 2. Repository Regression & Build Verification Gates

| Gate | Command | Required Outcome |
| :--- | :--- | :--- |
| **TypeScript Strict Check** | `cd frontend; npm run typecheck` (`tsc --noEmit`) | `0` errors |
| **Frontend Vitest Suite** | `cd frontend; npx vitest run --no-file-parallelism` | `100%` test files & tests pass (`16/16` files, `>= 112` tests, zero regressions in `diagnostics-integration.test.tsx`, M6.4.1, M6.4.2) |
| **Production Vite Build** | `cd frontend; npm run build` | `0` errors, `0` circular chunk warnings; `index-*.js <= 130 kB` gzip with **ZERO static imports of 3D chunks**; `AnomalySignalScene-*.js <= 16 kB` gzip |
| **Backend Zero-Regression** | `ruff check app main.py`, `mypy app main.py`, `pytest -q tests/test_simulation_core.py tests/test_phantomdetect_core.py tests/test_phantomai_core.py` | `0` lint/type errors, `33/33` core tests pass, `git diff HEAD -- backend` empty |
| **Local Agent Zero-Regression** | `cd agent; .\.venv\Scripts\python.exe -m pytest -q` | `54/54` tests pass, `git diff HEAD -- agent` empty |

---

## 3. Live Chromium WebGL2 Acceptance Criteria

Executed against production `vite preview` + local staging FastAPI + local Docker PostgreSQL 16 (`0` production requests) on hardware WebGL 2.0:

1. **Zero Eager 3D Fetch on `/login`:** `loginLazy3dRequests === []`.
2. **Demo Sandbox Isolation on `/detect`:** `0` `REAL_AGENT` HTTP requests, `0` `getSimSessionState` calls, `0` production requests, West Hemisphere sealed by amber `DemoSandboxSectorBarrier`.
3. **Viewport Budgets Met Across All 5 Profiles:**
   - Desktop `1920×1080`: `drawCalls <= 140`, `geometries <= 160`, `textures <= 12`, `geom <= 10 MiB`, `tex <= 12 MiB`, `scrollWidth <= 1920`.
   - Compact `1366×768`: `drawCalls <= 140`, `geometries <= 160`, `scrollWidth <= 1366`, zero HUD overlap.
   - Tablet `768×1024`: `drawCalls <= 120`, `geometries <= 140`, `textures <= 10`, `tex <= 6 MiB`, `scrollWidth <= 768`.
   - Mobile `390×844` (Live Tablet → Mobile Resize, `4×` CPU): `drawCalls <= 50`, `geometries <= 60`, `textures <= 6`, `tex <= 2 MiB`, `scrollWidth === 390`, `responsiveNoUnmountLedger.totalCreated === 1`.
   - Mobile `390×844` (Cold Mobile Mount, `4×` CPU): `drawCalls <= 50`, `geometries <= 60`, `textures <= 6`, `tex <= 2 MiB`, `scrollWidth === 390`.
4. **Interactive Investigation Flow:** Selecting an anomaly in Chrome opens `GlassInspector`, displays real `observed_snapshot`, `baseline_snapshot`, and `feature_contributions` (`σ`), and `"Investigate"` navigates cleanly to `/ai?incident=...`.
5. **Managed Cross-Route Lifecycle (`10×` Loop: `/` → `/detect` → `/settings` → `/`):**
   - `peakActiveContexts <= 1` at every single cycle.
   - `currentlyActive === 0` after unmounting to `/settings` (`100%` of created contexts confirmed lost).
   - Post-GC CDP JS heap drift **`<= 15.0 MB`**.
   - `consoleErrors === []`, `pageErrors === []`, `multipleThreeWarning === false`.
6. **Reduced Motion & WebGL-Disabled Fallback:**
   - `prefers-reduced-motion: reduce` keeps `renderMode === "webgl"` with `data-reduced-motion="true"`.
   - `--disable-webgl --disable-webgl2` renders `DetectCss3DStage` cleanly with `hasCanvas === false` and `pageErrors === []`.
7. **Honest Deferred QA Disclosure:** Any live checks unavailable in the local test environment (e.g., physical mobile hardware, interactive Chrome Task Manager GPU Process memory, live `axe-core` scan, or authenticated live Windows `REAL_AGENT` capture if no active agent is enrolled) MUST be documented transparently as deferred — never claimed as passed or substituted by unit mocks.
