# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 08 — Phased Implementation Plan & Dependencies

- **Document ID:** `NP-M642-08`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Authorization Gate:** `ADR-040` through `ADR-043` are **APPROVED** and all six independent review corrections have been applied across Documents `01`–`09`. Implementation MUST NOT begin until explicit implementation authorization is issued.

---

## 1. Prerequisites & Verified Dependencies

| Dependency | Current Status | Notes |
| :--- | :--- | :--- |
| **Milestone 6.4.1 Spatial Foundation** | Implemented & awaiting final acceptance (`87/87` Vitest + corrected live Chrome WebGL2 foundation harness) | Provides `SpatialEnvironmentShell`, `SpatialContextManager`, `Css3DSpatialFallback`, `SpatialBottomSheet`, `DiagnosticSignalOverlay`, `hardware-library.tsx` (11 dual-LOD models), `frontend/src/components/icons/netphantom-icons.tsx` (18 SVGs), and `gpu-metrics.ts`. |
| **Phase 6.3.1 Backend & Diagnostics APIs** | Committed at `21599ac` (`main`) | Provides `/telemetry/overview`, `/telemetry/series`, `/agents`, `/devices`, `/simulations/networks`, `/simulations/networks/{id}`, `/simulations/sessions`, `/diagnostics/anomalies`, `/diagnostics/incidents`, `/diagnostics/incidents/{id}`, `/settings/system`, and actor-scoped `/realtime/poll`. Zero backend work needed (`ADR-039`). |
| **Installed Frontend Packages** | Committed in `frontend/package.json` | React 19, TypeScript 5.8, Vite 6, Tailwind CSS 4, Three.js `^0.188.0`, R3F `^9.8.2`, Drei `^10.7.9`, Recharts `^3.11.3`, TanStack Query `^5.71.0`, Zustand `^5.0.3`, Lucide `^0.487.0`. **Zero new packages.** |
| **Viewport Safe-Area Meta (`frontend/index.html`)** | Currently `width=device-width, initial-scale=1.0` | Planned one-line update during Step 4 to append `, viewport-fit=cover` so mobile `env(safe-area-inset-*)` values resolve cleanly on notched devices. |

---

## 2. Ordered Implementation Workstreams (Once Authorized)

```mermaid
flowchart LR
    W1["Step 1: Presets, View-Model & Layout\n(overview-presets.ts\noverview-view-model.ts\noverview-layout.ts)"] --> W2["Step 2: Lazy 3D Architecture & Scene\n(OverviewArchitectureMeshes.tsx\nOverviewCommandScene.tsx)"]
    W1 --> W3["Step 3: CSS 3D Stage & Spatial HUD\n(OverviewCss3DStage.tsx\nOverviewSpatialHud.tsx)"]
    W2 --> W4["Step 4: OverviewPage Integration\n(SpatialEnvironmentShell +\nSpatialBottomSheet + Queries + index.html)"]
    W3 --> W4
    W4 --> W5["Step 5: Automated Suite, Lazy-Chunk Audit\n& Live Chromium Verification"]
```

### Step 1 — Pure Presets, Provenance View-Model & Deterministic Layout (`overview-presets.ts`, `overview-view-model.ts`, `overview-layout.ts`)
- Implement `overview-presets.ts` (zero Three.js): canonical camera presets (`CAM-01`..`CAM-05`), distinct `1`–`4` & `R` reset bindings, `OverviewSelection` union, and `isEditableOrModalFocus(event)` guard.
- Implement `overview-view-model.ts` (zero Three.js): strictly provenance-separated `RealWingViewModel` and `SimulatedWingViewModel` mapped strictly from verified `frontend/src/lib/types.ts` interfaces (`OverviewTelemetryResponse`, `AgentSummaryResponse`, `TelemetrySeriesPoint`, `DeviceResponse`, `NetworkDetailResponse`, `SessionSummaryResponse`, `AnomalySummaryResponse`, `IncidentSummaryResponse`, optional on-demand `IncidentDetailResponse`, `SystemSettingsResponse`, `PollingStatusState`).
- Integrate committed `computeDeterministicReadiness()` (`orbit-telemetry.tsx`) for `REAL_AGENT` (with non-finite/negative input sanitization) and pure `computeSimulatedReadiness()` for `SIMULATED_ENGINE`, both explicitly labeled as **Deterministic Readiness (0–100) — NOT SLA uptime or calibrated probability**.
- Implement `ADR-042` deterministic Simulated cluster selection (`<= 12` desktop/tablet, `<= 6` mobile) and `REAL_AGENT` 4-hop chain builder (`local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target` with `inferredBoundary: true`).
- Implement `ObservableDiagnosticSignal[]` builder strictly validated by `assertBlindDiagnosticSignal()` (`ADR-012`).
- Implement `overview-layout.ts` (imported exclusively by the lazy 3D scene) with deterministic 3D coordinates and `CAM-01`..`CAM-05` vectors.

### Step 2 — Lazy 3D Architectural Meshes & Scene (`OverviewArchitectureMeshes.tsx`, `OverviewCommandScene.tsx`)
- Build reusable, properly disposed architectural meshes: `CentralNetworkCore`, `NetworkHealthRingArc` (dual independent semicircles per `ADR-041`), instanced `InfrastructureOrbitFloor`, `ProbeBoundaryMarker`, `DemoSandboxLockBarrier`, and `SystemStatusBridge`.
- Assemble `OverviewCommandScene` using shared `createNetPhantomMaterials("hardware_studio")`, `HardwareModelMesh` (`detailLevel`), `DiagnosticSignalOverlay`, `OverviewCameraController` (`frameloop="demand"`, `CAM-01`..`CAM-05`, distinct `R` view-reset, reduced-motion 1-frame snap), and `OverviewLifecycleBridge` (registering `{ gl, scene, stopRendering, disposeResources }` + `ResizeObserver` `invalidate()`).
- Verify zero eager imports of `OverviewCommandScene`, `OverviewArchitectureMeshes`, or `overview-layout` outside the `React.lazy` boundary.

### Step 3 — CSS 3D Stage & Accessible Spatial HUD (`OverviewCss3DStage.tsx`, `OverviewSpatialHud.tsx`)
- Build `OverviewCss3DStage` (zero Three.js) for `Css3DSpatialFallback` so WebGL-disabled/failed-recovery states preserve the twin-wing spatial architecture and hardware schematics with 0 bytes of lazy 3D JS fetched.
- Build `OverviewSpatialHud` (zero Three.js): Top Command Strip (`CAM-01..04` + Reset View button, `TimeRangeControl`, `Enroll Agent`), Wing Readiness Capsules (`RadialHealthGauge` + honest tabular KPIs & availability freshness per `ADR-043`), contextual `GlassInspector` (device / probe boundary / incident with on-demand detail / subsystem views), Lower Tabbed Plane 3 Solid Analytical Dock (Live Telemetry Recharts for BOTH Real & Simulated, Active Incidents & Anomalies, Activity Timeline), and keyboard-accessible DOM Entity Roster.

### Step 4 — `OverviewPage.tsx` Integration, Safe-Area Meta & Mobile Bottom Sheet
- Replace the legacy 2D grid in `frontend/src/pages/OverviewPage.tsx` with `SpatialEnvironmentShell` wrapping lazy `OverviewCommandScene`, `OverviewSpatialHud`, `OverviewCss3DStage`, `SpatialBottomSheet` (mobile `< 768px`, `defaultSnap` `"peek"` on `< 700px` height else `"half"`, reconciled above `56px` mobile nav bar), and `EnrollAgentDialog`.
- Wire the missing `REAL_AGENT` telemetry series query, `listAgents()`, `listDevices()`, read-only `getSimNetwork()`, provenance-separated `listAnomalies()` / `listIncidents()`, and on-demand `getIncidentDetail()` strictly enforcing Demo Sandbox zero-`REAL_AGENT`-request isolation.
- Append `viewport-fit=cover` to `frontend/index.html` and apply `100dvh` + `env(safe-area-inset-*)` spacing cleanly.
- Ensure all `87` existing frontend tests (`App.test.tsx`, Milestone 3.5–6.4.1 tests) remain 100% green.

### Step 5 — Verification, Verified Lazy-Chunk Audit & Review Package
- Add comprehensive `overview-chamber.test.tsx` unit & integration suite covering all 6 test suites in Document `07` §1.
- Run `npm run typecheck`, `npm test -- --run`, and `npm run build`, auditing every eager and lazy chunk against Document `06` §2.1 ceilings.
- Execute live Chromium verification following Document `06` §4's standardized warm-up/duration/hardware-profile/percentile protocol (separating frontend-only vs. authenticated staging backend checks honestly) and deliver Milestone 6.4.2 Execution Report + Review ZIP before requesting commit or Milestone 6.4.3 authorization.

---

## 3. Rollback Strategy

- Milestone 6.4.2 is strictly **frontend-only** with zero backend, database, or dependency coupling (`ADR-039`).
- All new files reside under `frontend/src/components/spatial/overview/`; only `frontend/src/pages/OverviewPage.tsx` and `frontend/index.html` (`viewport-fit=cover`) are modified.
- Reverting the atomic Milestone 6.4.2 commit restores the prior verified `OverviewPage.tsx` cleanly without affecting any API, store, or Phase 6.3.1/6.4.1 capability.
