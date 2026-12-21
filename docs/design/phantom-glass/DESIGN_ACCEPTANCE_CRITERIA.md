# NetPhantom — Phantom Glass Design Acceptance Criteria

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-09` |
| **Status** | Proposed Acceptance Contract (**GATES FUTURE IMPLEMENTATION IF APPROVED**) |
| **Extends** | `docs/design/17_DESIGN_ACCEPTANCE_CRITERIA.md` (`DAC-001`–`DAC-016`) |
| **Date** | `2026-12-22` |

---

## 1. Measurable Acceptance Gates (`PG-AC-001` – `PG-AC-018`)

Every criterion below is objective, testable, and mandatory before any Phantom Glass implementation wave can be declared complete:

### A. Glass Material & Optical Discipline
| ID | Acceptance Criterion | Verification Method |
| :--- | :--- | :--- |
| **`PG-AC-001`** | Glass Level 1 (`10–14px` blur, `3–5%` white veil), Level 2 (`16–22px`, `5–8%`), and Level 3 (`24–30px`, `8–12%`) are defined exclusively via CSS custom properties in `tokens.css` and consumed via `GlassSurface` / `Panel`. | Token & grep audit |
| **`PG-AC-002`** | **Zero nested glass-on-glass elements** (`backdrop-filter` ancestor containing a `backdrop-filter` descendant) exist on any route. | Automated DOM/computed-style test + dev warning |
| **`PG-AC-003`** | **At most 4 simultaneous `backdrop-filter` surfaces** are visible in any viewport at one time; Data Tables (`ui/table.tsx`), Recharts plot wells, form `<Input>`s, and PhantomAI Tier 1 Observed Facts render **zero `backdrop-filter`**. | Computed-style DOM check across all 10 routes |
| **`PG-AC-004`** | Solid fallback cascade activates cleanly under `@supports not (backdrop-filter: blur(1px))`, `@media (prefers-reduced-transparency: reduce)`, `@media (forced-colors: active)`, Settings `Solid Surfaces` toggle, and `@media print` (`UX-DEC-03`). | CSS media emulation + Playwright visual verification |

### B. Brand, Provenance & Epistemic Integrity
| ID | Acceptance Criterion | Verification Method |
| :--- | :--- | :--- |
| **`PG-AC-005`** | `Space Grotesk`, `Inter`, and `JetBrains Mono` (`tabular-nums`) self-hosted WOFF2 fonts (`DEC-008`, `UX-DEC-01`) and the `4px` spacing grid remain 100% preserved. | Computed font-family & network audit (0 external font requests) |
| **`PG-AC-006`** | `REAL AGENT` (Emerald), `SIMULATED` (Violet), and `DEMO SANDBOX` (Amber) provenance rails and badges remain unmistakably distinct and never tint across provenance boundaries (`FR-001`, `DEC-006`). | Visual QA across Overview, Local Monitor, Device Center, PhantomSim, PhantomAI |
| **`PG-AC-007`** | All 5 PhantomAI epistemic tiers (`Observed Fact`, `ML Finding`, `Rule-Based Conclusion`, `AI-Generated Explanation`, `Unverified Recommendation`) remain visually distinct with zero fabricated telemetry or confidence scores. | PhantomAI component & E2E verification |

### C. Component Parity & Zero External Animation Bloat
| ID | Acceptance Criterion | Verification Method |
| :--- | :--- | :--- |
| **`PG-AC-008`** | All **22/22** primitives from `06_COMPONENT_SPECIFICATION.md` exist as reusable `ui/` exports (closing `Pagination`, `FilterBar`, `TimeRangeControl`, and `Combobox`) with Vitest coverage. | Component inventory & Vitest suite |
| **`PG-AC-009`** | Zero unnecessary third-party animation frameworks (`gsap`, `ogl`, `framer-motion`) are installed; `SpotlightCard` and `GlassSurface` run natively via CSS + React (`<= +6 kB` gzip core bundle delta). | `package.json` audit + `vite build` bundle comparison |

### D. Spatial Visualization (2D React Flow + Optional 3D R3F — Wave 3 & Wave 4)
| ID | Acceptance Criterion | Verification Method |
| :--- | :--- | :--- |
| **`PG-AC-010`** | 2D React Flow and optional 3D Spatial Mode consume the **identical `TopologyGraphDTO`** backed by PostgreSQL/FastAPI — zero hardcoded decorative nodes or disconnected 3D meshes. | Unit + integration test asserting 1:1 node/link parity |
| **`PG-AC-011`** | All 6 reusable low-poly procedural 3D hardware models (`Router`, `Switch`, `Server`, `Wireless AP`, `Workstation`, `IoT Endpoint`) render under `<= 120` triangles each via instanced draw calls (`<= 25` total draw calls at 50 nodes / 100 links). | Three.js `renderer.info.render.calls` & triangle assertion |
| **`PG-AC-012`** | Clicking a node or link in 3D Spatial Mode updates shared Zustand `selectedTopologyElement`, highlights the element, opens the exact same Inspector Drawer as 2D mode, and supports health states, camera presets (`OrbitControls` + keyboard `R`/`+/-`), and directional traffic pulses driven by `activeLoadMbps`. | Interactive browser E2E test |
| **`PG-AC-013`** | Simulated WebGL unavailability (`webglcontextlost` / disabled WebGL2) automatically falls back to 2D React Flow with a calm informational notice and zero uncaught errors. | Fault-injection browser test |
| **`PG-AC-014`** | `three`, `@react-three/fiber`, and `@react-three/drei` are strictly code-split into a lazy chunk (`spatial-3d-vendor`) producing **0 bytes downloaded** on `/login`, `/`, `/local-monitor`, `/devices`, `/settings`, and mobile `< 768px`. | Vite build manifest & DevTools Network waterfall check |

### E. Responsive & WCAG 2.2 AA Verification
| ID | Acceptance Criterion | Verification Method |
| :--- | :--- | :--- |
| **`PG-AC-015`** | All text over Glass Level 1/2/3 surfaces passes **WCAG 2.2 AA (`>= 4.5:1`)** even over worst-case underlying accents (verified by promoting secondary/muted text inside `L2`/`L3` to `--text-secondary` `#A3B3C9`), and all interactive borders remain `>= 3.0:1`. | Automated `axe-core` scan + contrast formula check |
| **`PG-AC-016`** | Enabling OS `prefers-reduced-motion: reduce` OR Settings `Reduced Motion` disables pointer spotlights, pauses 3D traffic pulses (rendering static directional chevrons), snaps camera presets, and zeroes CSS motion. | Media-emulation browser test |
| **`PG-AC-017`** | Mobile viewports (`360px`, `390px`) exhibit **`0px` horizontal overflow**, `>= 44×44px` touch targets, `<= 10px` glass cap on sticky chrome only, and default PhantomSim to **Mobile Node/Link List + `80vh` Bottom Sheet** without mounting WebGL 3D. | Mobile Chrome/Playwright viewport matrix |
| **`PG-AC-018`** | Full keyboard-only operation succeeds across all 10 routes including the **Accessible Node & Link Directory** on PhantomSim (`Tab`, `Enter`, `Esc`, `Ctrl+\`) with zero focus trapped or obscured (`WCAG 2.2 SC 2.4.11 & 2.5.7`). | Manual keyboard traversal + Playwright focus audit |
