# NetPhantom — Phase 6.4.0 Planning Report
## Phantom Glass: Orbit Spatial Intelligence — Full 3D Spatial Application

- **Document ID:** `NP-P64-14` *(Revised for Full 3D Spatial Vision)*
- **Phase:** `6.4.0` (UI/UX Integration Architecture & Visual Experience Planning)
- **Committed Repository Baseline:** `21599acfb27cc4e024c172916643dca3fdf8a445` (`main`)
- **Product Direction:** **FULL 3D SPATIAL APPLICATION** across all 8 primary modules (desktop, tablet, and mobile simplified 3D — NOT a conventional 2D dashboard with occasional 3D widgets).
- **Execution Mode:** Strictly Planning & Architecture Documentation Only
- **Status:** **COMPLETE — AWAITING INDEPENDENT HUMAN APPROVAL FOR PHASE 6.4.1**

---

## 1. Summary of Full 3D Spatial Planning Revisions

Following the product vision clarification establishing NetPhantom as a **Full 3D Spatial Application**, all conflicting 2D-first and "zero-WebGL on analytical/mobile routes" sections across the Phase 6.4.0 planning package were reviewed and aligned into one coherent full-3D architecture:

1. **All 8 Primary Modules Now Have Distinct 3D Environments (`ADR-033`):**
   - `/` **Overview** → *Orbital Command Chamber* (`OverviewCommandScene`)
   - `/detect` **PhantomDetect** → *Signal Telemetry Chamber* (`AnomalySignalScene`)
   - `/ai` **PhantomAI** → *Forensic Blast-Radius Lab* (`DiagnosticBlastScene`)
   - `/history` **Diagnostic History** → *Chronological Forensic Vault* (`ForensicVaultScene`)
   - `/sim` **PhantomSim** → *Enterprise Spatial Topology Arena* (`PhantomSimScene` + blind `DiagnosticSignalOverlay`)
   - `/local-monitor` **Local Monitor** → *Flagship Hardware Studio* (`SpatialHardwareViewport`)
   - `/devices` **Device Center** → *3D Hardware Showroom & Fleet Bay* (`HardwareShowroomScene`)
   - `/settings` **Settings** → *System Control & Calibration Chamber* (`SystemCoreScene`)
2. **Explicit Architectural Distinction Documented:** `PHASE_6_4_VISUAL_DIRECTION.md` §1 and `PHASE_6_4_DESIGN_SYSTEM.md` §1 formally distinguish NetPhantom's 5-plane Z-depth spatial interface from a conventional 2D dashboard with 3D widgets, keeping text, Tier 1 Observed Evidence, charts, and controls razor-sharp via accessible DOM analytical wells integrated into floating spatial glass surfaces.
3. **Mobile Spatial Continuity (`ADR-038`):** Mobile (`<768px`) defaults to **touch-optimized simplified 3D LOD scenes** (`detailLevel="mobile-lod"`, DPR `[1, 1.25]`, `<= 60` draw calls target, `<= 16` visible focus nodes on PhantomSim with a searchable/jumpable full roster, `frameloop="demand"`) paired with a draggable, keyboard-accessible **Spatial Glass Bottom Sheet**. When WebGL is unavailable, fails bounded context restoration, or the user selects a separate static mode, a **CSS 3D Perspective Spatial Fallback** preserves spatial depth without ever falling back to a flat 2D admin table. (`prefers-reduced-motion` keeps WebGL 3D mounted and static.)
4. **Global Single-WebGL & Demand-Driven Performance (`ADR-033`, `ADR-036`, `ADR-037`):** NetPhantom targets `<= 1` active WebGL `<Canvas>` via `SpatialEnvironmentShell`'s 7-step context-release teardown barrier (`gl.dispose()` -> `gl.forceContextLoss()` -> `webglcontextlost` & `isContextLost() === true` confirmation -> fail-closed CSS 3D fallback on timeout/error without silently releasing `activeWebGLOwnerId`; global uniqueness remains an architectural target until proven by Milestone 6.4.1/6.4.5 tests), 7-step bounded context-loss recovery, `frameloop="demand"` default on 6 static/analytical environments (0% idle GPU target), dual-LOD procedural geometry (`+NP-3D-CGW-01` for simulated/virtual edge only), zero heavy post-processing bloom, separated GPU memory instrumentation (geometry buffer bytes, texture/shadow bytes, integer `gl.info.memory` resource counts, and Chrome Task Manager GPU-process MB), and **0 bytes** of backend Embarko RAM overhead. `REAL_AGENT` scenes strictly depict the canonical 4-hop chain (`local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target`, marking inferred upstream hops honestly).

---

## 2. Complete 14-Document Package (`docs/phase-6-4/`)

| # | Document | Alignment Status |
| :--- | :--- | :--- |
| 1 | `PHASE_6_4_PRODUCT_EXPERIENCE.md` | Aligned — Full 3D Spatial Application thesis & `21599ac` gap audit |
| 2 | `PHASE_6_4_VISUAL_DIRECTION.md` | Aligned — Explicit Full-3D vs 2D+widgets contrast + all 8 module 3D environments + Mobile spatial |
| 3 | `PHASE_6_4_DESIGN_SYSTEM.md` | Aligned — 5-plane Z-depth layering, Phantom Glass tokens, typography, 18 bespoke SVG icons |
| 4 | `PHASE_6_4_3D_SCENE_ARCHITECTURE.md` | Aligned — 8 distinct lazy 3D scenes, `SpatialEnvironmentShell`, 7-step context-release teardown barrier (`forceContextLoss()` + `isContextLost()`), 6 edge cases, dual-LOD, demand rendering |
| 5 | `PHASE_6_4_HARDWARE_ASSET_SPECIFICATION.md` | Aligned — 11 PBR models (`+NP-3D-CGW-01`), Bezier conduits, blind Diagnostic Signal Overlay |
| 6 | `PHASE_6_4_INTERACTION_DESIGN.md` | Aligned — Orbit controls, camera presets, `[EV-ID]` cross-panel 3D focus, keyboard parity |
| 7 | `PHASE_6_4_MODULE_INTEGRATION.md` | Aligned — All 8 3D environments bound strictly to committed `/api/v1/*` APIs |
| 8 | `PHASE_6_4_RESPONSIVE_STRATEGY.md` | Aligned — Desktop/Tablet full 3D + Mobile simplified 3D LOD & Spatial Bottom Sheet + CSS 3D non-WebGL fallback |
| 9 | `PHASE_6_4_PERFORMANCE_BUDGET.md` | Aligned — Target budgets vs. `21599ac` baseline, separated GPU metrics (geometry bytes, texture bytes, integer `gl.info.memory` counts, Chrome GPU-process MB), teardown-barrier & heap verification |
| 10 | `PHASE_6_4_ACCESSIBILITY.md` | Aligned — **WCAG 2.2 Level AA** testable criteria, accessible DOM & Bottom Sheet parity, static 3D under reduced motion |
| 11 | `PHASE_6_4_IMPLEMENTATION_ROADMAP.md` | Aligned — 5 phased milestones (`6.4.1` – `6.4.5`), `DiagnosticSignalOverlay` ownership split (6.4.1 primitive / 6.4.3 PhantomSim integration) |
| 12 | `PHASE_6_4_TESTING_AND_ACCEPTANCE.md` | Aligned — Automated Vitest/TS/Build/Backend/Agent gates, testable 7-step teardown-barrier & separated GPU-metrics audit, live 8-module × 6-viewport browser QA |
| 13 | `PHASE_6_4_ARCHITECTURAL_DECISIONS.md` | Aligned — Eight formal ADR proposals (`ADR-032` – `ADR-039`, all `PROPOSED — PENDING INDEPENDENT APPROVAL`) |
| 14 | `PHASE_6_4_PLANNING_REPORT.md` | Aligned — Executive sign-off package |
| 15 | `PHASE_6_4_INDEPENDENT_REVIEW_PACKAGE.md` | Aligned — Independent architectural review summary |
| 16 | `PHASE_6_4_INDEPENDENT_REVIEW_RESPONSE.md` | Aligned — Finding-by-finding independent review response matrix |

---

## 3. Governance & Boundary Compliance Confirmed

- [x] **Zero** application source files modified (`frontend/src/`, `backend/app/`, `agent/`).
- [x] **Zero** dependencies installed or modified (`package.json`, `requirements.txt`).
- [x] **Zero** database migrations or backend API modifications.
- [x] **Zero** `git commit`, `git push`, or Phase 6.4.1 implementation started.

---

## 4. Requested Human Approval Decisions

1. Approve the revised Full-3D Phase 6.4.0 planning package (`docs/phase-6-4/`, 14 documents).
2. Approve proposed **`ADR-032` through `ADR-039`**.
3. Authorize **Milestone 6.4.1** (Shared `SpatialEnvironmentShell` + CSS 3D fallback + Mobile Spatial Bottom Sheet, 18 Technical SVG icons, `NP-3D-CGW-01` + dual-LOD across all 11 models, blind `DiagnosticSignalOverlay`, and Stage 6 polish).
