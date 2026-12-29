# NetPhantom — Phase 6.4 Architectural Decision Records (ADRs)
## Proposed Decisions (`ADR-032` – `ADR-039`) for Full 3D Spatial Architecture

- **Document ID:** `NP-P64-13` *(Revised for Full 3D Spatial Vision)*
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL** (None of `ADR-032`–`ADR-039` are approved yet)
- **Prior Approved Baseline:** `ADR-001` through `ADR-031` preserved unchanged.

---

### `ADR-032` — Unified Dual-Layer SVG Iconography (No Secondary Icon Package)
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL**
- **Context:** Generic `lucide-react` icons alone cannot communicate precision cybersecurity and networking concepts (WAN Gateway, DNS Resolver, Blast Radius, Provenance Seal, Epistemic Tiers 1–5), while adding a second icon library bloats bundles and introduces stroke-weight inconsistency.
- **Decision:** Keep `lucide-react` strictly for generic UI chrome at uniform `strokeWidth={1.5}` and introduce one bespoke internal SVG module (`frontend/src/components/icons/netphantom-icons.tsx`) with 18 technical icons on a 24×24 optical grid (`1.5px` stroke). Strictly prohibit emojis and Unicode symbol hacks.
- **Consequences:** `< 4 kB` gzip, zero new npm dependencies, uniform optical weight.

### `ADR-033` — Full 3D Spatial Application Across All 8 Primary Modules Under Strict Global Single-WebGL-Context Discipline
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL**
- **Context:** NetPhantom's product vision is a **Full 3D Spatial Application**, not a conventional 2D dashboard with occasional 3D widgets. However, calling `gl.dispose()` alone does not guarantee destruction of the underlying browser WebGL context, risking transient dual contexts during route transitions, React StrictMode cycles, lazy loading, ErrorBoundary swaps, or context-loss recovery.
- **Decision:** Every one of the 8 primary routes (`/`, `/detect`, `/ai`, `/history`, `/sim`, `/local-monitor`, `/devices`, `/settings`) renders its own **distinct, lazy-loaded 3D spatial environment** wrapped in `SpatialEnvironmentShell`. `SpatialEnvironmentShell` enforces a **7-step explicit context-release teardown barrier**: stop rendering/invalidate frames, dispose scene geometries/materials/textures, dispose renderer (`gl.dispose()`), explicitly release the WebGL context via `gl.forceContextLoss()`, confirm `isContextLost() === true` (plus `webglcontextlost` lifecycle signal), and **only then** clear `activeWebGLOwnerId` to allow the next `<Canvas>` to mount — failing closed to CSS 3D fallback if release confirmation times out or errors.
- **Consequences:** Genuine full-3D spatial continuity across all 8 modules with an explicit, testable context-release barrier designed to prevent dual active WebGL contexts (empirically verified in Milestone 6.4.1/6.4.5 before claiming runtime proof).

### `ADR-034` — Procedural 11th PBR Asset (`NP-3D-CGW-01` Cloud Gateway for Virtual/Simulated Edge) & Dual-LOD Procedural Geometry
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL**
- **Context:** Representing simulated or explicitly documented virtual upstream-edge nodes (`SIMULATED_ENGINE` / `PhantomSim` WAN presets) and rendering mobile 3D geometry efficiently requires a Cloud Gateway asset and mobile-lightweight geometry without shipping multi-megabyte `.glb` downloads. (`REAL_AGENT` scenes strictly depict the canonical 4-hop local chain from `correlator.py` and never fabricate an observed Cloud Gateway.)
- **Decision:** Author `NP-3D-CGW-01` procedurally inside `hardware-library.tsx` using the shared `NetPhantomPbrMaterials` factory (strictly for simulated or explicitly documented virtual edge representations), and add a `detailLevel: "high" | "mobile-lod"` prop across all 11 hardware models (`250–650` tris in mobile LOD vs. `1,200–3,200` tris on desktop, using `InstancedMesh` for repeated ports/louvers).
- **Consequences:** Compact `< 16 kB` gzip hardware library target, instant offline load, smooth mobile 3D rendering, honest `REAL_AGENT` provenance, and full original MIT IP clarity.

### `ADR-035` — Strict Blindness of All 3D Diagnostic Visualizations (`ADR-012` Extension)
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL**
- **Context:** Rendering anomalies, blast-radius rings, and historical incident monoliths inside 3D environments creates risk of accidental coupling to hidden simulation ground truth (`FaultScenario`).
- **Decision:** `DiagnosticSignalOverlay`, `DiagnosticBlastScene`, `AnomalySignalScene`, `ForensicVaultScene`, and `OverviewCommandScene` MUST bind **exclusively** to persisted `/api/v1/diagnostics/*` and observable `/api/v1/telemetry/*` responses. Any reference to `fault_handle_id`, `fault_type`, or `FaultScenario` is forbidden and enforced via TypeScript types + unit tests.
- **Consequences:** Preserves `ADR-012` end-to-end through every 3D scene.

### `ADR-036` — Zero Heavy Post-Processing Pipeline (Physical PBR Realism Over Neon Bloom)
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL**
- **Context:** `EffectComposer` + multisample `UnrealBloomPass` multiplies GPU fill-rate costs (especially on mobile and integrated laptop GPUs) and pushes the interface toward neon gaming visuals.
- **Decision:** Achieve cinematic spatial realism strictly through calibrated PBR `metalness`/`roughness` contrast, `ACESFilmicToneMapping`, soft shadows (desktop) / contact discs (mobile), and restrained 3-point studio lighting — **zero** default post-processing bloom.
- **Consequences:** Restrained enterprise hardware look, high frame rates across all 8 environments, low thermal/battery impact.

### `ADR-037` — Demand-Driven Rendering (`frameloop="demand"`) as the Platform Default
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL**
- **Context:** Running continuous 60 FPS `useFrame` loops across 8 full-3D routes would unnecessarily drain battery and CPU/GPU cycles when scenes are static or unobserved.
- **Decision:** Default 6 of the 8 environments (`Overview`, `PhantomDetect`, `PhantomAI`, `History`, `Device Center`, `Settings`) — plus paused `PhantomSim`, offline `Local Monitor`, hidden browser tabs, and mobile expanded sheets — to `frameloop="demand"`, rendering frames ONLY during user orbit/interaction, `340ms` camera transitions, or live telemetry/diagnostic updates.
- **Consequences:** Full 3D visual presence on every route with **~0% idle GPU usage**.

### `ADR-038` — Mobile Simplified 3D Default (`<= 16` Visible Focus Nodes) + CSS 3D Perspective Non-WebGL Fallback
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL** *(Explicitly supersedes mobile 2D-list default of `UX-DEC-07` while preserving Bottom Sheet touch ergonomics)*
- **Context:** Dropping mobile to a flat 2D admin dashboard breaks NetPhantom's Full 3D Spatial identity, while rendering 50-node desktop topologies directly on `360px` screens hurts usability and GPU stability. Furthermore, `prefers-reduced-motion` must keep WebGL 3D static rather than disabling it.
- **Decision:** On WebGL-capable mobile viewports (`< 768px`), render touch-optimized **simplified 3D spatial scenes** (`detailLevel="mobile-lod"`, DPR `[1, 1.25]`, `frameloop="demand"`, `<= 60` draw calls target) paired with a draggable, keyboard-accessible **Spatial Glass Bottom Sheet**. For `PhantomSim` on mobile, cap visible 3D focus nodes to **maximum 16 nodes** (core infrastructure + selected/anomalous cluster) with a **searchable/jumpable full node & link roster** in the Bottom Sheet while keeping the complete underlying simulation & topology state intact. Activate **CSS 3D Perspective Spatial Fallback** ONLY on unsupported WebGL, failed bounded context restoration, or explicit user static-mode selection.
- **Consequences:** Cohesive spatial identity across every device class with accessible, touch-friendly diagnostics and bounded mobile GPU load.

### `ADR-039` — Zero Backend Schema, Dependency, or Transport Changes in Phase 6.4
- **Status:** **PROPOSED — PENDING INDEPENDENT APPROVAL**
- **Context:** Phase 6.3.1 passed independent security and concurrency verification with `0001_initial_schema (head)`, Embarko HTTP polling (`ADR-019`), and unchanged `backend/requirements.txt`.
- **Decision:** Phase 6.4 modifies frontend spatial architecture only, consuming committed `/api/v1/*` REST and HTTP polling contracts with zero new dependencies, zero backend RAM overhead, and zero database migrations.
- **Consequences:** Preserves the 256 MiB Embarko budget and all Milestone 6.3.1 security guarantees untouched.
