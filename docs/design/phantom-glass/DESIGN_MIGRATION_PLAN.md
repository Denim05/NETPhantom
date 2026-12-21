# NetPhantom — Phantom Glass Phased Design Migration Plan

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-08` |
| **Status** | Proposed Execution Roadmap (**PENDING STAKEHOLDER APPROVAL**) |
| **Principle** | Additive, Non-Destructive, Feature-Flagged / Reversible Per Stage — Zero Rewrite of Milestone 3.5 |
| **Date** | `2026-12-22` |

---

## 1. Guiding Migration Rules

1. **Zero Rewrite of Milestone 3.5 (`6dce523`)**: Preserve all 11 routes, Zustand store structure, TanStack Query hooks, `api-client.ts`, `use-realtime-polling.ts`, and all 14 passing frontend Vitest suites.
2. **Opt-In Surface Upgrade**: Existing `<Panel>` defaults to `surface="solid"`. Glass is applied intentionally only to approved chrome, hero, drawer, modal, and spatial HUD slots.
3. **Never Bundle 3D Before Phase 5 Data Exists**: Do NOT install `three`, `@react-three/fiber`, or `@react-three/drei` until Phase 5 (`PhantomSim`) produces live `TopologyGraphDTO` telemetry from PostgreSQL/NetworkX—guaranteeing every 3D object represents real application data from day one!
4. **Clean Rollback**: Every visual enhancement lives behind additive CSS custom properties (`tokens.css`) and `GlassSurface` / `solidSurfaces` fallback classes, enabling instant rollback to pure solid surfaces with a single class toggle (`html.solid-surfaces`).

---

## 2. Recommended Four-Wave Implementation Order

```mermaid
flowchart LR
    W1["Wave 1 (Optional Pre-Phase 4 or Parallel)\nTokens + GlassSurface + SpotlightCard\n+ Close 4 Missing Phase 2 Primitives\n(0 new npm dependencies!)"]
    W2["Wave 2 (Shell & Overlay Polish)\nApply Glass L1/L2/L3 to Header,\nLogin, Drawers, Modals, Popovers\n+ Settings 'Solid Surfaces' Toggle"]
    W3["Wave 3 (Phase 5 Core)\nInstall @xyflow/react v12\nBuild TopologyGraphDTO + 2D Editor\n+ Mobile List & Bottom Sheet"]
    W4["Wave 4 (Phase 5 Stretch / Spatial Gate)\nInstall three + R3F v9 + drei\nLazy 3D Spatial Viewport\n+ 6 Procedural Hardware Models"]

    W1 --> W2 --> W3 --> W4
```

### Wave 1 — Foundation Tokens, Optical Primitives & Phase 2 Component Parity (`0` New Dependencies)
- **Files Added/Updated**:
  - Extend `frontend/src/styles/tokens.css` with `--bg-ambient-field`, `--glass-l1/l2/l3-*`, `--glass-sheen-*`, `--motion-*`, `@supports (backdrop-filter)`, `prefers-reduced-transparency`, `html.solid-surfaces`, and `@media print` overrides.
  - Create `ui/glass-surface.tsx` (with dev-mode nested-glass guard) and `ui/spotlight-card.tsx` (pure CSS pointer highlight, disabled on touch/reduced-motion).
  - Extract the **4 deferred Phase 2 primitives** (`ui/pagination.tsx`, `ui/filter-bar.tsx`, `ui/time-range-control.tsx`, `ui/combobox.tsx`) to bring the library to **22/22 full `06_COMPONENT_SPECIFICATION.md` parity**.
  - Add `solidSurfaces` preference toggle to `stores/ui-store.ts` (and `Settings → Preferences`).
- **Verification Gate**: `tsc --noEmit`, unit tests for `GlassSurface` fallback/contrast classes & all 4 new primitives, `vite build` (`+ <= 6 kB` gzip delta).

### Wave 2 — Selective Optical Upgrade of Approved Shell & Overlay Surfaces (`0` New Dependencies)
- **Surfaces Upgraded**:
  - `AppShell.tsx`: `--bg-ambient-field` canvas backdrop + `glass-l1` sticky top utility bar.
  - `LoginPage.tsx`: `SpotlightCard` + `glass-l2` on Operator & Demo Sandbox entry cards (preserving symmetrical badge alignment & crisp inputs).
  - `dialog.tsx`, `dropdown-menu.tsx`, `select.tsx`, `tooltip.tsx`, `toaster.tsx`: `glass-l3` on modals/popovers/toasts and `glass-l2` on drawers/bottom sheets (automatically upgrading helper text to `--text-secondary`).
  - `OverviewPage.tsx`, `PhantomTracePage.tsx`, `PhantomAIPage.tsx`: `glass-l1`/`glass-l2` strictly on headers/verdict/path stage shells while keeping Recharts plot wells, Data Tables, and Tier 1 Observed Facts 100% opaque.
- **Verification Gate**: Live Desktop (`1440×900`) & Mobile (`390×844`) browser visual QA + `axe-core` contrast audit + `prefers-reduced-transparency` + `prefers-reduced-motion` + `@media print` verification.

### Wave 3 — Phase 5 Core: Canonical `TopologyGraphDTO` & Accessible 2D React Flow Editor
- **Approved Dependency Installed (Only When Phase 5 Begins)**: `@xyflow/react` (`^12.x`, already approved in Phase 0 tech stack).
- **Deliverables**:
  - `components/topology/types.ts` (`TopologyGraphDTO`) mapped directly to Phase 5 FastAPI simulation endpoints (`simulated_networks`, `simulation_nodes`, `simulation_links`, live ticks).
  - Lazy-loaded 2D React Flow editor (`canvas2d/`) with custom flat/glass nodes, directional edges, `nodesFocusable` keyboard navigation, and the synced **Accessible Node & Link Directory**.
  - Mobile `< 768px` **Node/Link List + `80vh` Bottom Sheet Fault Injector** (`10_PHANTOMSIM_DESIGN.md`).
  - `SpatialHudOverlay` (`glass-l1` floating transport & inspector shell).

### Wave 4 — Phase 5 Spatial Gate: Realistic 3D Infrastructure Viewport (Architecture Approved via `ADR-021`/`ADR-022`; Deferred Until Phase 5)
- **Visual Direction Reference**: Relay AI Agent Ops (`DRIBBBLE_VISUAL_RESEARCH.md` Section 1.1) — recognizable physical network hardware, realistic cabling, controlled lighting/depth, and NetPhantom provenance identity.
- **Approved Spatial Surfaces (Data-Bound Only)**:
  1. `PhantomSim`: Main interactive 3D topology experience synchronized with accessible 2D React Flow editor.
  2. `Device Center`: Optional spatial device inspection.
  3. `Overview`: Small, restrained network visualization rendered only when live topology data exists.
- **Dependencies Deferred Until Phase 5 (DO NOT install in Phase 4)**:
  - `three` (`^0.172+`), `@types/three` (devDep)
  - `@react-three/fiber` (`^9.x` — React 19 native!)
  - `@react-three/drei` (`^10.x` R3F v9-compatible — granular named imports ONLY!)
- **Deliverables**:
  - Strictly `React.lazy(() => import('./spatial3d/SpatialTopologyCanvas'))` mounted ONLY when desktop/tablet user toggles `3D Spatial` (or opens optional spatial inspection).
  - All 6 recognizable hardware models (`Router`, `Switch`, `Server Rack`, `Wireless AP`, `Workstation`, `IoT Device`) + realistic curved cables with live LED health, utilization rings, directional instanced traffic flow, `OrbitControls` + presets, raycast selection synced to Zustand, and automatic WebGL context-loss fallback to 2D React Flow.

---

## 3. Risks, Trade-Offs & Mitigations

| Risk | Severity | Trade-Off / Mitigation |
| :--- | :---: | :--- |
| **Over-blurring degrades NOC readability** | High | Hard `<= 4` layer budget; `Panel` defaults `"solid"`; tables, charts, inputs, and Tier 1 evidence permanently exempt from blur. |
| **React 19 + R3F/Drei peer mismatch** | Medium | Pin `@react-three/fiber@^9` and matching `@react-three/drei` major release; defer installation until Wave 4 after verifying peer tree cleanly with `npm ls`. |
| **3D bundle slows Embarko static load** | Medium | Enforce `React.lazy()` + Vite `manualChunks` (`spatial-3d-vendor`); verified via build output assertion that main entry chunks import zero Three.js symbols. |
| **Scope distraction from Phase 4/5/6 core features** | High | **Recommendation**: Execute Wave 1 & Wave 2 only as a bounded, focused styling milestone (or integrate Wave 1–2 cleanly right before/alongside Phase 4–5) so real Local Monitoring Agent (Phase 4), PhantomSim Engine (Phase 5), and PhantomAI (Phase 6) stay on schedule for the Embarko Student Challenge! |
