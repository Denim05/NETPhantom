# NetPhantom — Phase 6.4 Product Experience Architecture
## Phantom Glass: Orbit Spatial Intelligence — Full 3D Spatial Application

- **Document ID:** `NP-P64-01` *(Revised for Full 3D Spatial Vision)*
- **Phase:** `6.4.0` (Planning & Architecture — No Implementation Authorized)
- **Baseline Commit:** `21599ac` (`main`)
- **Product Identity:** **NETPHANTOM — PHANTOM GLASS: ORBIT SPATIAL INTELLIGENCE**
- **Tagline:** *"See What Your Network Hides."*

---

## 1. Executive Product Vision — Full 3D Spatial Application

NetPhantom is a **FULL 3D SPATIAL APPLICATION**, NOT a conventional 2D SaaS dashboard with occasional 3D widgets embedded in cards.

Following Phase 6.3.1's completion of NetPhantom's verified intelligence engine (`PhantomDetect`, `PhantomAI`, PostgreSQL 16 persistence, and actor-isolated realtime delivery), Phase 6.4 transforms **every primary module** (`/`, `/detect`, `/ai`, `/history`, `/sim`, `/local-monitor`, `/devices`, `/settings`) into its own purposeful, physically lit 3D spatial environment framed by floating Phantom Glass surfaces and crisp accessible DOM analytical wells.

### Core Product Thesis
1. **Every Route Is a Living Spatial Environment:** Moving between Overview, PhantomDetect, PhantomAI, Diagnostic History, PhantomSim, Local Monitor, Device Center, and Settings transitions the operator between **8 distinct, purpose-built 3D environments** (never a flat 2D card grid and never one generic wallpaper repeated everywhere).
2. **Spatial Depth + Analytical Precision:** 3D hardware, topology, sigma deviation horizons, and temporal corridors provide immediate spatial comprehension, while accessible DOM-rendered floating glass/solid panels deliver crisp numbers, Tier 1 Observed Evidence, Recharts graphs, and interactive controls.
3. **Full Spatial Continuity on Mobile:** Mobile devices preserve the spatial identity with touch-optimized simplified 3D LOD scenes + draggable Spatial Glass Bottom Sheets (and a CSS 3D perspective layered stage if WebGL is unavailable — never reverting to a generic flat 2D admin dashboard).

---

## 2. Audit of Current Committed Implementation (`21599ac`) & Architectural Conflicts

| Audit Area | Current Committed State (`21599ac`) | Identified Conflict / Gap | Phase 6.4 Full-3D Resolution |
| :--- | :--- | :--- | :--- |
| **Partial 3D vs. Full 3D App** | Only `LocalMonitorPage` and `PhantomSimPage` have 3D stages; Overview, PhantomDetect, PhantomAI, History, Device Center, and Settings are conventional 2D card pages. | Breaks the Full 3D Spatial Application vision and creates jarring visual discontinuity between routes. | Upgrade **all 8 primary modules** to distinct, lazy-loaded 3D spatial environments wrapped in one shared `SpatialEnvironmentShell` (`ADR-033`). |
| **3D Hardware Catalog & LOD** | 10 high-detail procedural PBR models (`hardware-registry.ts`); no Cloud Gateway (`NP-3D-CGW-01`), no mobile LOD tier, no 3D diagnostic signal primitives. | Missing simulated/edge gateway hardware model, mobile LOD geometry optimization, and blind 3D anomaly/blast-radius visualization. | Add 11th asset `NP-3D-CGW-01` (for `SIMULATED_ENGINE` / documented virtual upstream-edge topologies only — never fabricated for `REAL_AGENT`) + dual-LOD (`high` / `mobile-lod`) across all 11 models (`ADR-034`) + blind `DiagnosticSignalOverlay` (`ADR-035`). |
| **Iconography System** | Generic `lucide-react` icons used ad-hoc across pages. | Generic icons fail to express cybersecurity and networking primitives consistently. | Standardize `lucide-react` (`1.5px` stroke) for UI controls + **18 bespoke NetPhantom Technical SVG icons** (`ADR-032`). Zero emojis; zero second icon library. |
| **WebGL Resource Discipline** | Uncoordinated per-page `<Canvas>` setup; continuous `useFrame` loops risk battery/GPU burn across 8 routes. | Naive 3D rollout across 8 routes would waste idle GPU or leak WebGL contexts on route navigation. | Enforce the **Global Single-WebGL-Context Invariant** — *"At any instant, NetPhantom permits no more than one active application WebGL context globally, across all routes, transitions, ErrorBoundary replacements, and recovery operations"* — via `SpatialEnvironmentShell`'s 7-step fail-closed context-release teardown barrier (`gl.dispose()` + `gl.forceContextLoss()` + `isContextLost() === true` within `500 ms`), paired with **`frameloop="demand"` default** (`ADR-037`). |
| **Mobile Experience** | Mobile currently drops to flat 2D schematics/lists (`<768px`). | Conflicts with mobile spatial continuity directive. | Ship touch-optimized **simplified 3D LOD scenes + Spatial Glass Bottom Sheets** by default on WebGL mobile (`ADR-038`), with **CSS 3D Perspective Spatial Fallback** when WebGL is absent. |
| **Stage 6 Minor Polish** | `CAM-04` pill label wrap, Design Lab breadcrumb fallback, `LocalMonitorPage` defaulting to `"static"`. | Deferred Stage 6 polish debt. | Resolved cleanly in Milestone 6.4.1. |

---

## 3. Non-Negotiable Epistemic & Provenance Guarantees

- **5-Tier Epistemic Honesty:** Tier 1 Observed Facts always sit in opaque `#0E1525` DOM wells inside floating spatial docks; Layer 3 Evidence-Strength scores always carry the `ADR-031` uncalibrated disclosure; Tier 4 AI synthesis strictly separates `GEMINI_GROUNDED` vs `DETERMINISTIC_FALLBACK`; Tier 5 displays the read-only safety disclaimer.
- **Unbreakable Provenance Separation & Real-Host Accuracy:** Emerald (`#10B981`) for `REAL_AGENT`, Electric Violet (`#8B5CF6`) for `SIMULATED_ENGINE`, Amber (`#F59E0B`) for `DEMO_SANDBOX`. Zero fake telemetry when offline (`NO ACTIVE AGENT` / `UNMEASURED`). For `REAL_AGENT`, 3D scenes strictly depict the canonical 4-hop local host chain (`local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target`, per `correlator.py`), explicitly marking `upstream_wan` and `external_target` as **inferred / probe-boundary** hops rather than claiming direct observation of an upstream Cloud Gateway appliance.
- **ADR-012 Blindness:** Zero `FaultScenario` / `fault_handle_id` / `fault_type` data ever enters PhantomDetect, PhantomAI, or any 3D diagnostic overlay.
