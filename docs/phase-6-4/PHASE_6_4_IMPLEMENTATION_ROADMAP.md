# NetPhantom — Phase 6.4 Implementation Roadmap
## Controlled Milestone Sequencing for Full 3D Spatial Rollout

- **Document ID:** `NP-P64-11` *(Revised for Full 3D Spatial Vision)*
- **Authorization Rule:** Phase 6.4.0 is **planning only**. Each implementation milestone below requires explicit human authorization before execution.

---

## 1. Milestone Breakdown (Full 8-Module 3D Spatial Delivery)

### Milestone 6.4.1 — Shared Spatial Engine Core, Technical Iconography, `NP-3D-CGW-01`, Dual-LOD Hardware Library & Reusable `DiagnosticSignalOverlay` Primitive
- **Scope:**
  - Create `frontend/src/components/icons/netphantom-icons.tsx` (18 bespoke technical SVG icons, 24×24 grid, `1.5px` stroke, zero emojis, zero new packages).
  - Build `SpatialEnvironmentShell.tsx` (global single-WebGL-context serialized teardown-before-mount handoff gate, WebGL probe, 7-step bounded `webglcontextlost` recovery lifecycle, `IntersectionObserver` + visibility pause, `frameloop="demand"` scheduler, mobile LOD tier detector, and **CSS 3D Perspective Spatial Fallback** triggered ONLY on unsupported WebGL, failed context restoration, or explicit user static-mode toggle) + accessible mobile draggable **Spatial Glass Bottom Sheet** primitive.
  - Extend `hardware-registry.ts` & `hardware-library.tsx` with 11th procedural PBR asset **`NP-3D-CGW-01` (Cloud Gateway)** (for `SIMULATED_ENGINE` / virtual edge nodes only) and `"mobile-lod"` simplified geometry variants across all 11 models (plus matching schematic in `HardwareSchematicFallback.tsx`).
  - Build and unit-test the reusable blind `DiagnosticSignalOverlay.tsx` primitive (floor blast halos, suspected-root beacon, severity pins, `ADR-012` blindness prop contracts, resource disposal) + `isBlastPath` support in `NetworkConnection.tsx` — **without** wiring into `PhantomSimPage` yet (integration belongs to Milestone 6.4.3).
  - Resolve deferred Stage 6 minor polish (`CAM-04` pill wrap, Design Lab breadcrumb fallback, desktop default 3D on `LocalMonitorPage`).
- **Exit Gate:** `tsc --noEmit`, Vitest tests for all 11 dual-LOD models, 18 icons, `SpatialEnvironmentShell` serialized context handoff + 7-step recovery + CSS-3D fallback, `DiagnosticSignalOverlay` unit tests, and Vite build within chunk ceilings.

### Milestone 6.4.2 — 3D PhantomAI Diagnostic Lab & 3D PhantomDetect Investigation Environment
- **Scope:**
  - Build **Environment 3 (`DiagnosticBlastScene`)** in `PhantomAIPage.tsx`: full 3D Forensic Blast-Radius Lab (`SIMULATED_ENGINE` graph + `REAL_AGENT` canonical 4-hop `local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target` chain with explicit inferred-boundary markers) integrated with floating 5-Tier Epistemic spatial layers, clickable `[EV-xxxx]` cross-linking (Tier 4 -> Tier 1 solid dock -> 3D camera node focus), and mobile simplified 3D + Bottom Sheet.
  - Build **Environment 2 (`AnomalySignalScene`)** in `PhantomDetectPage.tsx`: 3D Radial Anomaly Horizon (`2σ / 3σ / 5σ+` rings + severity pillars bound to `/api/v1/diagnostics/anomalies`) paired with Recharts severity timeline, paginated anomaly ledger, and structured Baseline vs. Observed sigma comparison bars.
- **Exit Gate:** Full Vitest integration tests (3D scene mounts, mobile LOD, CSS-3D non-WebGL fallback, `[EV-ID]` cross-link, `ADR-012` blindness, `ADR-031` uncalibrated score label), `tsc --noEmit`, Vite build.

### Milestone 6.4.3 — 3D Overview Command Chamber, 3D Diagnostic History Vault & PhantomSim / Local Monitor Cohesion
- **Scope:**
  - Build **Environment 1 (`OverviewCommandScene`)** in `OverviewPage.tsx`: Orbital Command Chamber with dual Real Local (`local_nic + default_gateway + probe-boundary markers`) & Simulated Fleet bays, floating Orbit `RadialHealthGauge` capsules, live Active Incidents feed, and Anomaly Pulse (strictly preserving Real vs. Simulated separation & Demo Sandbox real-bay lock).
  - Build **Environment 4 (`ForensicVaultScene`)** in `DiagnosticHistoryPage.tsx`: Chronological 3D Temporal Corridor of obsidian-and-glass incident monoliths synced to the paginated forensic DOM ledger and Quick Evidence Preview Drawer.
  - Integrate the already-built `DiagnosticSignalOverlay` from Milestone 6.4.1 into **Environment 5 (`PhantomSimPage.tsx` / `PhantomSimScene`)** with live `/api/v1/diagnostics/*` queries + mobile `<= 16` focus-node simplified 3D LOD + searchable node-jump Bottom Sheet, and elevate **Environment 6 (`LocalMonitorPage.tsx`)** with live `REAL_AGENT` incident alerts in the Orbit Diagnostic Rail + mobile simplified 3D plinth.
- **Exit Gate:** Vitest integration suites + Demo Sandbox `403`/isolation tests + zero `REAL_AGENT` leakage.

### Milestone 6.4.4 — 3D Device Center Showroom, 3D Settings Control Chamber & Spatial Shell Unification
- **Scope:**
  - Build **Environment 7 (`HardwareShowroomScene`)** in `DeviceCenterPage.tsx`: interactive 3D Hardware Showroom & Fleet Bay with turntable inspection across real enrolled devices and simulated virtual assets.
  - Build **Environment 8 (`SystemCoreScene`)** in `SettingsPage.tsx`: calm, demand-rendered 3D System Runtime Core Assembly (PostgreSQL 16, Embarko HTTP Polling, Gemini/Deterministic Intelligence modules) integrated with floating spatial preference and Admin Audit Log panels.
  - Unify `AppShell` navigation chrome with subtle translucent spatial framing (`Glass Level 2`) and smooth route-transition camera/scene teardown.
- **Exit Gate:** All 8 module environments verified via Vitest, TypeScript, and Vite production bundle audit.

### Milestone 6.4.5 — Full 6-Viewport Live Browser QA, GPU Memory & Performance Audit, and Final Acceptance
- **Scope:**
  - Live browser verification across **all 8 modules** and **all 6 canonical viewports** (`1920×1080`, `1440×900`, `1024×768`, `768×1024`, `390×844`, `360×800`) against live FastAPI + PostgreSQL 16 (Operator + Admin + Demo Sandbox).
  - Verify global single-WebGL-context teardown across 10× full route loops, idle `frameloop="demand"` GPU rest, mobile simplified 3D FPS & touch ergonomics, 7-step WebGL context-loss recovery & CSS 3D fallback, `prefers-reduced-motion` (3D stays mounted & static), `prefers-reduced-transparency`, and WCAG 2.2 Level AA compliance (`axe-core` + keyboard + screen-reader parity).
  - Deliver `docs/testing/MILESTONE_6_4_FINAL_ACCEPTANCE_REPORT.md` with captured browser evidence across all 8 3D environments (desktop + mobile).

---

## 2. Rollback Requirements & Human Approval Gates

### Rollback Discipline (Per Sub-Milestone)
- Every sub-milestone (`6.4.1` through `6.4.5`) is strictly **frontend-only** (zero database migrations, zero backend API contract changes, zero dependency changes).
- Each sub-milestone must land as a self-contained, atomic commit after passing its automated and manual exit gates, allowing instant `git revert <commit>` rollback without affecting Phase 6.3.1 backend persistence or APIs.
- New 3D environments wrap existing page functionality inside `SpatialEnvironmentShell` so disabling WebGL or reverting a route's 3D scene component cleanly restores the previous verified UI without breaking data fetching, RBAC, or provenance isolation.

### Mandatory Human Approval Gates
- **Gate 6.4.0 → 6.4.1:** Independent architectural approval of the 14 planning documents + `ADR-032` through `ADR-039` (CURRENT GATE — implementation NOT yet authorized).
- **Gate 6.4.1 → 6.4.2:** Sign-off on `SpatialEnvironmentShell`, 18 icons, `NP-3D-CGW-01` + dual-LOD, `DiagnosticSignalOverlay`, and chunk budgets.
- **Gate 6.4.2 → 6.4.3:** Sign-off on 3D `PhantomAI` Blast Lab & 3D `PhantomDetect` Signal Chamber + mobile LOD verification.
- **Gate 6.4.3 → 6.4.4:** Sign-off on 3D `Overview`, 3D `History`, `PhantomSim` overlay, and `Local Monitor` cohesion.
- **Gate 6.4.4 → 6.4.5:** Sign-off on 3D `Device Center`, 3D `Settings`, and `AppShell` spatial unification.
- **Gate 6.4.5 (Final Phase 6.4 Acceptance):** Sign-off on live 8-module × 6-viewport browser QA, 10× route-loop WebGL disposal audit, and full regression suites.

---

## 3. Dependency Flow

```mermaid
flowchart LR
    M640["6.4.0 Full 3D Planning\n(Current — Awaiting Approval)"] --> M641["6.4.1 Spatial Core, Icons,\nNP-3D-CGW-01 & Dual-LOD"]
    M641 --> M642["6.4.2 3D PhantomAI Lab &\n3D PhantomDetect Chamber"]
    M642 --> M643["6.4.3 3D Overview, 3D History,\nPhantomSim & Local Monitor"]
    M643 --> M644["6.4.4 3D Device Showroom,\n3D Settings & Shell Unification"]
    M644 --> M645["6.4.5 6-Viewport QA,\nGPU Audit & Final Acceptance"]
```
