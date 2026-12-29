# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 08 — Staged Implementation Plan & Delivery Sequence

- **Document ID:** `NP-M643-08`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — DO NOT EXECUTE UNTIL EXPLICIT IMPLEMENTATION AUTHORIZATION IS GRANTED`
- **Approved ADRs:** `ADR-001` through `ADR-047` (`ADR-044` through `ADR-047` formally **APPROVED**).
- **Strict Scope:** PhantomDetect (`/detect`) ONLY. Accepted Milestone `6.4.2` source files and `useRealtimePolling.ts` remain **100% untouched**.

---

## 1. Mandatory Preflight Gate (Before Editing Any Source File)

1. Verify Git `HEAD` and working tree preserve all accepted Milestone `6.4.1` and `6.4.2` work untouched.
2. Confirm `SpatialContextManager.ts`, `SpatialEnvironmentShell.tsx`, `HardwareGeometryPool`, and `OverviewCommandScene.tsx` pass all `104/104` baseline Vitest tests and `tsc --noEmit` (`0` errors).
3. Confirm `backend/`, `agent/`, and `frontend/package.json` have zero unauthorized modifications.

---

## 2. Five-Stage Implementation Sequence

```mermaid
flowchart LR
    A["Stage A\nPure TS Foundation\n(0 Three.js)\ndetect-presets.ts\ndetect-view-model.ts\ndetect-resource-lifecycle.ts"]
    --> B["Stage B\nLazy 3D Spatial Scene\ndetect-layout.ts\nDetectArchitectureMeshes.tsx\nAnomalySignalScene.tsx"]
    --> C["Stage C\nSpatial HUD, Fallback\n& Mobile Sheet\nDetectCss3DStage.tsx\nDetectSpatialHud.tsx"]
    --> D["Stage D\nPage Integration\n& Verified APIs\nPhantomDetectPage.tsx\n(Preserve existing tests!)"]
    --> E["Stage E\nTests, Build & Live\nChrome WebGL2\ndetect-chamber.test.tsx\nBenchmarks & Report"]
```

### Stage A — Pure TypeScript Foundation (Zero Three.js Runtime Imports)
- **Create:**
  1. `frontend/src/components/spatial/detect/detect-presets.ts`
  2. `frontend/src/components/spatial/detect/detect-view-model.ts`
  3. `frontend/src/components/spatial/detect/detect-resource-lifecycle.ts` *(self-contained — zero shared generic refactor and zero modifications to Milestone 6.4.2 files)*
- **Stage Exit Gate:** `tsc --noEmit` clean; zero Three.js imports; pure logic covers hemisphere isolation, explicit Session-Selection & Provenance Validation Contract (Document `05` §4), `ADR-046` cluster caps (`<= 24` / `<= 12`), `ADR-012` blindness guard, `P64-CRIT-01` 4-hop Real chain, exception-safe teardown + `pendingReplacedDisposals` retry + shadow-target release.

### Stage B — Lazy 3D Signal Telemetry Chamber Scene
- **Create:**
  1. `frontend/src/components/spatial/detect/detect-layout.ts`
  2. `frontend/src/components/spatial/detect/DetectArchitectureMeshes.tsx`
  3. `frontend/src/components/spatial/detect/AnomalySignalScene.tsx`
- **Key Controls:**
  - Mount `<Canvas>` exclusively inside `SpatialEnvironmentShell` (`frameloop="demand"`).
  - Register `DetectSceneResourceOwner.disposeAll` synchronously inside `onCreated` with `markManagerRegistered()`.
  - Share `HardwareGeometryPool` via `HardwareGeometryPoolContext.Provider`.
  - Use `InstancedMesh` for anomaly severity pillars (`<= 5` draw calls), polar ticks (`1` call), device pedestals (`1` call), mobile contact discs (`1` call), and waveform timestamp needles (`1` call).
  - Update the 3D Signal-Field Waveform Ribbon in-place (`positionAttr.needsUpdate = true`) without per-poll geometry churn.
  - Release directional-light shadow maps explicitly on `isMobileLod === true` or `shadowSize` change.
  - Expose read-only `window.__NP_DETECT_STATS__()`.
- **Stage Exit Gate:** `vite build` confirms `AnomalySignalScene-*.js <= 16 kB` gzip and `index-*.js` has ZERO static 3D imports.

### Stage C — CSS 3D Fallback, Spatial HUD & Mobile Bottom Sheet
- **Create:**
  1. `frontend/src/components/spatial/detect/DetectCss3DStage.tsx`
  2. `frontend/src/components/spatial/detect/DetectSpatialHud.tsx`
- **Key Controls:**
  - Plane 2 floating Glass L1/L2 chrome (`DetectTopCommandBar`, `DetectFilterBar`, contextual `AnomalyForensicInspector` inside `GlassInspector`).
  - Plane 3 opaque `#0E1525` Lower Analytical Dock (`Anomaly Ledger`, `Signal History & Baseline` separate Real/Simulated Recharts charts, `Affected Devices & Clusters`).
  - Mobile `SpatialBottomSheet` body (`DetectMobileSheetContent`) and clean light `@media print` summary (`DetectPrintSummary`).
  - Full WCAG 2.2 AA contrast, ARIA landmarks, `aria-live="polite"`, and non-color-only severity/tier/provenance encoding.

### Stage D — Verified Data Integration (`PhantomDetectPage.tsx`)
- **Modify:** `frontend/src/pages/PhantomDetectPage.tsx` ONLY (zero edits to `useRealtimePolling.ts`, `api-client.ts`, `types.ts`, `App.tsx`, `SpatialContextManager.ts`, Milestone `6.4.2` overview files, or `backend/`).
- **Key Controls:**
  - Preserve every existing test hook and semantic behavior verified by `frontend/src/pages/diagnostics-integration.test.tsx` (e.g., `"PhantomDetect"`, anomaly listing, snapshot inspector display, 500 error Retry, `Pagination`, `"Investigate"` -> `/ai?incident=...`!).
  - Implement the explicit Session-Selection & Provenance Validation Contract (Document `05` §4): Operator `REAL_AGENT` discovery (`getTelemetrySeries` / `listAnomalies`), Operator & Demo Sandbox `SIMULATED_ENGINE` selection (`listSimSessions`), strict source-session provenance agreement, source-switch state clearing, and explicit `"Run Detection Scan"` (`POST /api/v1/diagnostics/detect`, permitted for both Operators/Admins and Demo Sandbox viewers against their own validated accessible session).
  - Keep `useRealtimePolling.ts` untouched: rely on existing `15_000 ms` TanStack Query refetch (`refetchIntervalInBackground: false`), existing `["diagnostics"]` invalidation, manual Refresh, and explicit Run Detection Scan (zero duplicate polling loops).
  - Add committed `detector_method` filter, URL deep-linking (`?anomaly=`, `?device=`, `?session=`, `?source=`), read-only `getTelemetrySeries` / `listDevices` / `getSimNetwork` context queries, and keyboard controller (`1`–`4`, `R`, `[`, `]`, `I`, `D`, `Escape`) with `isEditableOrModalFocus()` guards.
  - Enforce zero `REAL_AGENT` requests in Demo Sandbox and zero `getSimSessionState()` calls on passive mount.

### Stage E — Verification, Live Chrome Benchmarks & Review Package
- **Create:**
  1. `frontend/src/components/spatial/detect/detect-chamber.test.tsx` (all 8 test suites from Doc `07`).
  2. `docs/testing/MILESTONE_6_4_3_EXECUTION_REPORT.md`.
- **Run & Verify:**
  - `npm run typecheck`, full Vitest suite (`16/16` files), production `vite build`, backend `ruff`/`mypy`/`pytest`, agent `pytest`.
  - Live Chrome WebGL2 benchmarks across Desktop `1920×1080`, Compact `1366×768`, Tablet `768×1024`, Mobile `390×844` Live Resize & Cold Mount, Reduced Motion, WebGL-Disabled CSS 3D fallback, and **`10×` `/` ↔ `/detect` ↔ `/settings` managed cross-route loop**.
  - Stop cleanly without committing/pushing and deliver a verified independent review ZIP with SHA-256 and CRC checks.

---

## 3. Canonical Phase 6.4 Milestone Roadmap (Post-Milestone 6.4.3 Out of Scope)

All milestones after `6.4.3` below are strictly **outside the Milestone 6.4.3 scope** and require separate planning/implementation authorization:

| Milestone | Scope & Route(s) | Status | WebGL Managed Coverage |
| :--- | :--- | :--- | :--- |
| **`6.4.1`** | Spatial Foundation & Shared Environment Shell (`SpatialEnvironmentShell`, `SpatialContextManager`, 11-asset dual-LOD PBR library, `DiagnosticSignalOverlay`, `SpatialBottomSheet`, `Css3DSpatialFallback`) | **ACCEPTED** | Foundation layer |
| **`6.4.2`** | Overview — *Orbital Command Chamber* (`/`) | **ACCEPTED** | `1 / 8` primary routes (`/`) |
| **`6.4.3`** | **PhantomDetect — *Signal Telemetry Chamber* (`/detect` ONLY)** | **PLANNING APPROVED (Implementation Pending Authorization)** | `2 / 8` primary routes (`/`, `/detect`) — managed `/` ↔ `/detect` handoff verified |
| **`6.4.4`** | **PhantomAI — *Forensic Blast-Radius Lab* (`/ai`)** | *Future — Out of Scope* | `3 / 8` primary routes |
| **`6.4.5`** | **Diagnostic History — *Chronological Forensic Vault* (`/history`)** | *Future — Out of Scope* | `4 / 8` primary routes |
| **`6.4.6`** | **Legacy WebGL Route Migrations & Remaining Modules:** migrate `/sim` (`PhantomSimPage`), `/local-monitor` (`LocalMonitorPage`), `/devices` (`DeviceCenterPage` 3D inspector), and `/settings` (`SettingsPage`) onto `SpatialEnvironmentShell` (retiring/wrapping `/design-lab`) | *Future — Out of Scope* | `8 / 8` primary routes (all legacy unmanaged `<Canvas>` mounts eliminated) |
| **`6.4.7`** | **Final Global All-8-Route Single-Context WebGL Acceptance Verification & Phase 6.4 Closure** | *Future — Out of Scope* | Global all-route compliance verified end-to-end |
