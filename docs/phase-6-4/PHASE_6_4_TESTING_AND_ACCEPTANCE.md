# NetPhantom — Phase 6.4 Testing & Acceptance Criteria
## Full 3D Spatial Verification Gates (Desktop, Tablet & Mobile)

- **Document ID:** `NP-P64-12` *(Revised for Full 3D Spatial Vision)*
- **Verification Philosophy:** Every 3D environment, interaction, accessibility parity control, GPU disposal invariant, and security boundary must be proven via automated suites and live multi-viewport browser evidence.

---

## 1. Automated Verification Matrix

| Test Layer | Tooling | Mandatory Pass Criteria |
| :--- | :--- | :--- |
| **TypeScript Static Check** | `npm run typecheck` (`tsc --noEmit`) | `0` errors across all frontend files |
| **Frontend Unit & Integration** | `npm test -- --run` (Vitest + Testing Library) | `100%` passing (existing `52` tests + new tests for all 8 3D environments, 11 dual-LOD models, 18 custom icons, `SpatialEnvironmentShell` **7-step teardown barrier** [verifying `gl.dispose()` + `forceContextLoss()` + `isContextLost() === true` before gate release, StrictMode double-mount, ErrorBoundary replacement, rapid route changes `A->B->C`, fail-closed timeout fallback] + 7-step unexpected context-loss recovery, CSS 3D non-WebGL fallback, mobile Spatial Bottom Sheet + `<= 16` focus-node roster, `[EV-ID]` citation cross-linking, `ADR-012` blindness, `ADR-031` uncalibrated score disclosure, Demo Sandbox isolation) |
| **Production Bundle Audit** | `npm run build` (`vite build`) | Clean build; main entry `index-*.js` gzip `<= 130 kB` with **zero** Three.js/R3F/Drei imported eagerly; each lazy scene chunk `<= 16 kB` gzip |
| **Backend Regression** | `ruff check`, `mypy app main.py`, `alembic current`, PG16 `pytest -q` | `0` lint/type errors, `0001_initial_schema (head)`, `95/95`+ PG16 tests passing |
| **Local Agent Regression** | `ruff check`, `pytest -q` | `0` lint errors, `54/54` tests passing |
| **ADR-012 Blindness Check** | AST + TypeScript prop contracts + Vitest | Confirm `DiagnosticSignalOverlay`, `DiagnosticBlastScene`, `AnomalySignalScene`, `ForensicVaultScene`, and `OverviewCommandScene` NEVER receive or render `fault_handle_id`, `fault_type`, or `FaultScenario` |

---

## 2. Live 6-Viewport Browser QA Across All 8 3D Environments

Milestone 6.4.5 must capture and verify live screenshots and runtime diagnostics across **all 8 primary routes** (`/`, `/detect`, `/ai`, `/history`, `/sim`, `/local-monitor`, `/devices`, `/settings`) on all 6 viewports against live FastAPI + PostgreSQL 16:

1. **`1920×1080` & `1440×900` (Desktop):** Verify full 3D environment uniqueness per module (no duplicated generic background), crisp DOM text/tables over floating Glass L1/L2 chrome, smooth orbit & preset camera transitions, zero clipping, `>= 55 FPS` during interaction.
2. **`1024×768` (Compact Desktop):** Verify `CAM-01..04` zero label wrap, collapsible sidebar & inspector, unobstructed 3D focal field.
3. **`768×1024` (Tablet):** Verify adaptive 3D canvas (`DPR <= 1.5`) + slide-over spatial `GlassInspector`.
4. **`390×844` & `360×800` (Mobile):** Verify **touch-optimized simplified 3D spatial scenes (`mobile-lod`, `<= 60` draw calls, max `16` visible focus nodes on PhantomSim with searchable/jumpable full roster)** render cleanly alongside the draggable **Spatial Glass Bottom Sheet**, `>= 44×44px` touch targets, zero horizontal page scroll, AND verify the **7-step WebGL context-loss lifecycle** transitions cleanly to **CSS 3D Perspective Spatial Fallback** only after bounded restoration fails (while `prefers-reduced-motion` keeps WebGL 3D mounted and static).

---

## 3. Hard Performance, GPU Hygiene & Security Acceptance Checklist

- [ ] **Teardown Barrier & Global Single WebGL Context Invariant:** Automated tests prove the `SpatialEnvironmentShell` 7-step teardown barrier holds `activeWebGLOwnerId` locked until `forceContextLoss()` + `isContextLost() === true` is confirmed (and fails closed to CSS 3D on `> 500 ms` timeout or error) across StrictMode double-mount, ErrorBoundary swaps (mandatory fail-closed barrier, zero bypass), and rapid `A->B->C` route changes; cycling all 8 routes 10× continuously NEVER leaves `> 1` active non-lost WebGL context (`HTMLCanvasElement.prototype.getContext` audit) and keeps post-GC JS heap drift `<= 15 MB` desktop / `<= 10 MB` mobile.
- [ ] **Separated GPU Metrics Audit:** Automated stats + Chrome Task Manager report deduplicated geometry buffer byte estimates (unique `BufferGeometry` & shared `BufferAttribute` deduplication + index/instance buffers), format/mip/face/layer/attachment/MSAA-aware texture byte estimates, `gl.info.memory` integer resource counts, and browser GPU-process memory **separately** (never reporting resource counts as MB or conflating CPU-side estimates with Chrome GPU-process memory).
- [ ] **Idle Demand Pause:** All 6 demand-driven scenes (`Overview`, `Detect`, `AI`, `History`, `Devices`, `Settings`) + paused `PhantomSim` / offline `Local Monitor` record `0` `gl.info.render.frame` increments over 5s when undisturbed, tab-hidden, or covered by an expanded mobile sheet.
- [ ] **7-Step Context-Loss Recovery:** Simulated `WEBGL_lose_context` pauses rendering, attempts bounded restoration (`<= 3s`), and only falls back to CSS 3D while preserving selected device/incident state and exposing a working *"Retry 3D Renderer"* action.
- [ ] **Zero Fake Telemetry & Honest Real-Host Chain:** Offline `Local Monitor` & `Overview` Real bay display `NO ACTIVE AGENT` / `UNMEASURED` with unlit slate hardware LEDs (`#334155`); `REAL_AGENT` 4-hop chain explicitly marks `dns_resolver`, `upstream_wan`, and `external_target` as inferred/probe boundaries.
- [ ] **Demo Sandbox Lock:** Demo Sandbox sees frosted amber locked Real bay on 3D Overview, `PermissionGate` on Local Monitor, zero `REAL_AGENT` filters, and zero `real:*` realtime polling channels.
- [ ] **WCAG 2.2 Level AA & Epistemic Parity:** Zero `axe-core` critical/serious violations across all 8 routes; keyboard-only traversal (`Tab`, `1–4`, `R`, `I`, `Esc`) + `scroll-padding` focus-not-obscured (SC 2.4.11); accessible DOM roster for every 3D scene; accessible Bottom Sheet snap buttons (`Peek/Half/Expanded`, SC 2.5.7/2.5.8); `ADR-031` uncalibrated score label visible; `prefers-reduced-motion` keeps WebGL 3D mounted & static; `prefers-reduced-transparency` falls back to opaque `#0E1525`.
- [ ] **Zero Console Errors:** Zero uncaught `console.error`, React error boundary crashes, or `404`/`500` API errors across Operator, Admin, and Demo Sandbox sessions.
