# NetPhantom — Phase 6.4.0 Independent Architectural Review Package
## PHANTOM GLASS: ORBIT SPATIAL INTELLIGENCE (Full 3D Spatial Application)

- **Document ID:** `NP-P64-REVIEW`
- **Repository Baseline:** `21599acfb27cc4e024c172916643dca3fdf8a445` (`main`, Milestone 6.3.1 committed locally)
- **Implementation Authorization Status:** **NOT AUTHORIZED — PHASE 6.4.0 PLANNING ONLY (PENDING INDEPENDENT ARCHITECTURAL APPROVAL)**
- **ADR Status:** **`ADR-032` through `ADR-039` are ALL `PROPOSED — PENDING INDEPENDENT APPROVAL`**

---

## 1. Complete Document Inventory (`docs/phase-6-4/`, 14 Core Planning Documents + Review Package)

| # | Filename | Doc ID | Core Contents & Full-3D Alignment |
| :--- | :--- | :--- | :--- |
| 1 | `PHASE_6_4_PRODUCT_EXPERIENCE.md` | `NP-P64-01` | Full 3D Spatial Application vision, `21599ac` audit & conflict resolution, epistemic & provenance guarantees |
| 2 | `PHASE_6_4_VISUAL_DIRECTION.md` | `NP-P64-02` | Explicit Full-3D vs. 2D+widgets architectural contrast + all **8 distinct module 3D environments** + Mobile spatial continuity |
| 3 | `PHASE_6_4_DESIGN_SYSTEM.md` | `NP-P64-03` | 5-plane Z-depth spatial layering, midnight navy palette, Space Grotesk / Inter / JetBrains Mono, 3-tier Phantom Glass, 18 bespoke technical SVG icons |
| 4 | `PHASE_6_4_3D_SCENE_ARCHITECTURE.md` | `NP-P64-04` | All 8 lazy-loaded 3D scenes, shared `SpatialEnvironmentShell`, 7-step WebGL context-release teardown barrier (`forceContextLoss()` + `isContextLost()` + fail-closed gate), 7-step context-loss recovery, `frameloop="demand"`, dual-LOD |
| 5 | `PHASE_6_4_HARDWARE_ASSET_SPECIFICATION.md` | `NP-P64-05` | PBR material calibration matrix, 11 procedural hardware models (`+NP-3D-CGW-01` for simulated/virtual edge), Bezier conduits, blind Diagnostic Signal Overlay, dual-LOD & CSS 3D fallback triggers |
| 6 | `PHASE_6_4_INTERACTION_DESIGN.md` | `NP-P64-06` | Orbit camera ergonomics, `CAM-01..04` + topology presets, hover/focus dimming, `[EV-ID]` cross-panel 3D focus, keyboard shortcuts |
| 7 | `PHASE_6_4_MODULE_INTEGRATION.md` | `NP-P64-07` | All 8 3D environments bound strictly to committed `/api/v1/*` APIs & actor-scoped Embarko HTTP polling (`M63-F02`), 4-hop `REAL_AGENT` chain, zero backend changes |
| 8 | `PHASE_6_4_RESPONSIVE_STRATEGY.md` | `NP-P64-08` | Desktop/Tablet full 3D + Mobile simplified 3D LOD (`<= 16` visible focus nodes on PhantomSim + searchable Bottom Sheet roster, `<= 60` draw calls, DPR `<= 1.25`) + CSS 3D non-WebGL fallback |
| 9 | `PHASE_6_4_PERFORMANCE_BUDGET.md` | `NP-P64-09` | Target budgets vs. measured baseline (`21599ac`), separated GPU metrics (geometry bytes, texture bytes, integer `gl.info.memory` counts, Chrome Task Manager GPU-process MB), reproducible CDP/Playwright procedures, teardown barrier, 0% idle GPU, 0 bytes Embarko RAM |
| 10 | `PHASE_6_4_ACCESSIBILITY.md` | `NP-P64-10` | **WCAG 2.2 Level AA** testable criteria across all 8 3D environments & Spatial Bottom Sheet, keyboard/DOM parity, `prefers-reduced-motion` (3D static, not CSS fallback), `prefers-reduced-transparency` |
| 11 | `PHASE_6_4_IMPLEMENTATION_ROADMAP.md` | `NP-P64-11` | 5 atomic sub-milestones (`6.4.1`–`6.4.5`), `DiagnosticSignalOverlay` ownership split (6.4.1 primitive / 6.4.3 PhantomSim integration), rollback discipline, and human approval gates |
| 12 | `PHASE_6_4_TESTING_AND_ACCEPTANCE.md` | `NP-P64-12` | Automated Vitest/TS/Build/Backend/Agent gates, testable 7-step teardown-barrier & separated GPU-metrics audit, live 8-module × 6-viewport browser QA |
| 13 | `PHASE_6_4_ARCHITECTURAL_DECISIONS.md` | `NP-P64-13` | Proposed `ADR-032` through `ADR-039` (all marked `PROPOSED — PENDING INDEPENDENT APPROVAL`) |
| 14 | `PHASE_6_4_PLANNING_REPORT.md` | `NP-P64-14` | Executive planning report, revision summary, governance verification |
| 15 | `PHASE_6_4_INDEPENDENT_REVIEW_PACKAGE.md` | `NP-P64-REVIEW` | This independent architectural review summary |
| 16 | `PHASE_6_4_INDEPENDENT_REVIEW_RESPONSE.md` | `NP-P64-RESPONSE` | Finding-by-finding response matrix for Phase 6.4.0 independent review corrections |

---

## 2. Summary of the Full 3D Product Direction

NetPhantom is architected as a **Full 3D Spatial Cybersecurity Application** — NOT a conventional 2D dashboard with isolated 3D widgets:
- **Eight Distinct 3D Environments:** Overview (*Orbital Command Chamber*), PhantomDetect (*Signal Telemetry Chamber*), PhantomAI (*Forensic Blast-Radius Lab*), Diagnostic History (*Chronological Forensic Vault*), PhantomSim (*Enterprise Spatial Topology Arena*), Local Monitor (*Flagship Hardware Studio*), Device Center (*3D Hardware Showroom & Fleet Bay*), and Settings (*System Control & Calibration Chamber*).
- **Five-Plane Z-Depth Model:** Full-viewport Three.js/R3F v9 stage (`Plane 0`) + edge vignette (`Plane 1`) + floating Phantom Glass L1/L2 HUD (`Plane 2`) + opaque `#0E1525` DOM analytical wells (`Plane 3` — guaranteeing `>= 15:1` contrast for Tier 1 evidence, tables, and Recharts) + elevated Glass L3 modals/sheets (`Plane 4`).
- **Mobile Spatial Identity:** Touch-optimized simplified 3D LOD scenes (`mobile-lod`, `<= 60` draw calls, `frameloop="demand"`) paired with a draggable Spatial Glass Bottom Sheet; CSS 3D perspective layered stage when WebGL is unavailable — never a flat 2D admin table.

---

## 3. Proposed ADRs Summary (`ADR-032` – `ADR-039`)

All eight decisions below are strictly **PROPOSED — PENDING INDEPENDENT APPROVAL**:

| ADR | Title | Status |
| :--- | :--- | :--- |
| **`ADR-032`** | Unified Dual-Layer SVG Iconography (`lucide-react` 1.5px + 18 bespoke NetPhantom SVGs; zero emojis / zero second icon library) | **PROPOSED — PENDING INDEPENDENT APPROVAL** |
| **`ADR-033`** | Full 3D Spatial Application Across All 8 Primary Modules Under Strict Global Single-WebGL-Context Teardown-Barrier Discipline (`<= 1` active context target + `forceContextLoss()` & `isContextLost()` confirmation + fail-closed gate) | **PROPOSED — PENDING INDEPENDENT APPROVAL** |
| **`ADR-034`** | Procedural 11th PBR Asset (`NP-3D-CGW-01` Cloud Gateway for Virtual/Simulated Edge) & Dual-LOD (`high` / `mobile-lod`) Procedural Geometry | **PROPOSED — PENDING INDEPENDENT APPROVAL** |
| **`ADR-035`** | Strict Blindness of All 3D Diagnostic Visualizations (`ADR-012` extension — zero `FaultScenario` / `fault_handle_id` inputs) | **PROPOSED — PENDING INDEPENDENT APPROVAL** |
| **`ADR-036`** | Zero Heavy Post-Processing Pipeline (calibrated PBR contrast + `ACESFilmicToneMapping`, zero default `UnrealBloomPass`) | **PROPOSED — PENDING INDEPENDENT APPROVAL** |
| **`ADR-037`** | Demand-Driven Rendering (`frameloop="demand"`) as the Platform Default (0% idle GPU across static/analytical routes) | **PROPOSED — PENDING INDEPENDENT APPROVAL** |
| **`ADR-038`** | Mobile Simplified 3D Default (`<= 16` Visible Focus Nodes on PhantomSim + Searchable Bottom Sheet Roster) + CSS 3D Perspective Non-WebGL Fallback | **PROPOSED — PENDING INDEPENDENT APPROVAL** |
| **`ADR-039`** | Zero Backend Schema, Dependency, or Transport Changes in Phase 6.4 | **PROPOSED — PENDING INDEPENDENT APPROVAL** |

---

## 4. Existing Approved ADR & UX Decision Compatibility Matrix

| Prior Approved Decision | Relationship to Phase 6.4 Proposals | Conflict / Action Required |
| :--- | :--- | :--- |
| **`DEC-001` / `OPT-DEC-01` (PostgreSQL 16 + 256 MiB Embarko)** | Fully preserved by `ADR-039` (0 bytes backend RAM overhead, zero migrations). | None |
| **`DEC-003` (Operator Auth & Demo Sandbox Isolation)** | Fully preserved; Demo Sandbox renders locked amber Real bay on 3D Overview & `PermissionGate` on Local Monitor. | None |
| **`DEC-004` / `OPT-DEC-04` (Optional Gemini + Deterministic Fallback)** | Fully preserved; calm amber Deterministic Mode banner & SystemCoreScene intelligence indicator. | None |
| **`DEC-006` (Honest Offline States & Explicit `[SIMULATED]` Labels)** | Fully preserved; unlit `#334155` hardware LEDs when offline, explicit `[SIMULATED]` monolith & capsule seals. | None |
| **`ADR-012` (Blind Ground-Truth Isolation)** | Extended cleanly by `ADR-035` to all 3D diagnostic overlays. | None |
| **`ADR-019` (Embarko HTTP Polling Transport)** | Fully preserved by `ADR-039` + actor-scoped `real:overview:<uid>` (`M63-F02`). | None |
| **`ADR-020` / `UX-DEC-04` (3-Tier Phantom Glass + Solid Fallbacks)** | Fully preserved; Plane 3 analytical wells enforce solid `#0E1525` behind tables & Tier 1 evidence. | None |
| **`ADR-021` / `ADR-022` (Shared Topology & Hardware Profiles)** | Extended cleanly by `ADR-034` (`+NP-3D-CGW-01` + dual-LOD). | None |
| **`ADR-029` / `ADR-031` (Optional ML Packaging & Uncalibrated Confidence)** | Fully preserved; `is_calibrated_probability: false` label mandatory in 3D PhantomAI HUD. | None |
| **`UX-DEC-01` / `UX-DEC-03` (Self-Hosted WOFF2 & Dark-Only + Light Print CSS)** | Fully preserved; `@media print` hides WebGL canvases cleanly. | None |
| **`UX-DEC-07` (Mobile `<768px` List + Bottom Sheet)** | **EXPLICIT EVOLUTION (`ADR-038`):** Supersedes the 2D-list-only mobile default by mounting simplified `mobile-lod` 3D scenes above the draggable Spatial Glass Bottom Sheet (retaining bottom-sheet ergonomics). | **Requires explicit approval of `ADR-038` to supersede `UX-DEC-07`'s 2D-only mobile rule.** |

---

## 5. Architecture & Performance Risks

| Risk ID | Risk Description | Severity | Mitigation Planned |
| :--- | :--- | :--- | :--- |
| **`R-64-01`** | Rapid navigation across 8 3D routes could accumulate unreleased WebGL contexts or GPU buffers. | High | Single `SpatialEnvironmentShell` enforcing the 7-step teardown barrier (`gl.dispose()` -> `gl.forceContextLoss()` -> `isContextLost() === true`, fail-closed gate on timeout/error) + mandatory 10× route-loop heap, context, and separated GPU-memory audit in Milestone 6.4.5. |
| **`R-64-02`** | Mobile low-end GPUs (`360px` Android) may stall or drop frames on complex multi-node topologies. | High | `mobile-lod` geometry (`250–650` tris), DPR capped `1.25`, zero shadow map pass (baked floor contact disc), `<= 60` draw calls, `frameloop="demand"`, and automatic CSS 3D non-WebGL fallback on `webglcontextlost`. |
| **`R-64-03`** | Translucent Glass panels over bright 3D specular highlights could reduce text contrast below WCAG AA. | Medium | Plane 1 edge vignette + mandatory opaque `#0E1525` Plane 3 wells for all tables, Tier 1 evidence, charts, and inputs + `@media (prefers-reduced-transparency: reduce)` solid override. |
| **`R-64-04`** | Bundle size bloat from authoring 8 distinct 3D environments. | Medium | Shared `hardware-library`, `materials.ts`, and `NetworkLightingRig` chunks; every route scene lazy-loaded via `React.lazy` (`<= 16 kB` gzip per scene; zero Three.js in main entry chunk). |

---

## 6. Unresolved Questions for Independent Reviewer / Stakeholder

- **Mobile Topology Limit (Resolved in Spec):** Mobile `PhantomSim` caps visible 3D focus nodes at **16** (core + selected/anomalous cluster) with a searchable/jumpable full node & link roster in the Spatial Glass Bottom Sheet, preserving 100% of underlying simulation state (`ADR-038`).
- **Remaining Open Questions for Reviewer:**
  1. **`UX-DEC-07` vs. `ADR-038` Mobile Override:** Confirm approval to supersede `UX-DEC-07`'s mobile 2D-list default with simplified `mobile-lod` 3D + draggable Spatial Glass Bottom Sheet.
  2. **Settings 3D Core Interactivity:** Confirm recommended behavior where clicking modules on `SystemCoreScene` focuses the matching Settings section (zero mutating actions in 3D).

---

## 7. Milestone 6.4.1 Acceptance Gates (When Authorized)

Milestone 6.4.1 (`SpatialEnvironmentShell` with 7-step context-release teardown barrier, fail-closed timeout/error gate, StrictMode/ErrorBoundary/rapid-route handling, 7-step context-loss recovery, CSS 3D fallback, accessible Mobile Spatial Bottom Sheet, 18 Technical SVG Icons, `NP-3D-CGW-01` + Dual-LOD across all 11 hardware models, reusable blind `DiagnosticSignalOverlay` primitive + unit tests, Stage 6 polish) MUST pass ALL gates before Milestone 6.4.2 is authorized:
- **Automated:** `npm run typecheck` (0 errors), `npm test -- --run` (100% pass including new unit tests for all 11 dual-LOD models, 18 icons, `SpatialEnvironmentShell` WebGL/CSS-3D fallback, and `ADR-012` blindness on `DiagnosticSignalOverlay`), `npm run build` within chunk budgets (`index <= 130 kB`, `hardware-library <= 16 kB`, zero eager Three.js).
- **Regression:** Backend Ruff/Mypy/Alembic/95 PG16 tests and Local Agent 54 tests remain 100% green.
- **Mobile & Performance:** `mobile-lod` triangle count verified `<= 650` per model, `frameloop="demand"` idle pause verified, `CAM-04` pill zero-wrap verified at `1024px` and `360px`.
- **Rollback:** Atomic frontend-only commit cleanly revertible via `git revert` with zero backend/schema coupling.
- **Human Gate:** Explicit human sign-off required before starting Milestone 6.4.2.

---

## 8. Explicit Implementation Authorization Status

- **Phase 6.4.0 Planning:** **COMPLETE**
- **Milestone 6.4.1 Implementation:** **NOT AUTHORIZED — STOPPED AT INDEPENDENT ARCHITECTURAL REVIEW GATE**
- **Code / Dependency / Schema / Git Changes:** **NONE**
