# NetPhantom — Phantom Glass Design Decisions & ADR Proposals

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-10` |
| **Status** | **APPROVED (`2026-12-22`) — Waves 1–2 Authorized (Option A); `ADR-021`/`ADR-022` Architecture Approved for Phase 5** |
| **Extends** | `docs/architecture/12_TECHNICAL_DECISIONS.md` (`ADR-011`–`ADR-019`) & `docs/design/17_DESIGN_ACCEPTANCE_CRITERIA.md` (`UX-DEC-01`–`UX-DEC-03`) |
| **Date** | `2026-12-22` |

> [!NOTE]
> **Approved Governance Status (`2026-12-22`)**: Stakeholder formally approved `UX-DEC-04`–`UX-DEC-07`, `ADR-020`, `ADR-021`/`ADR-022` (architecture approval for Phase 5 only — no 3D installed or implemented in Waves 1–2), and `ADR-023` **Option A** (implement Phantom Glass Waves 1–2 prior to Phase 4).

---

## 1. Proposed UX Design Decisions (`UX-DEC-04` – `UX-DEC-07`)

### `UX-DEC-04` — Amend `DAC-003`: Adopt Disciplined 3-Tier Optical Glass ("Phantom Glass")
- **Status**: `PROPOSED`
- **Previous Baseline**: `01_DESIGN_PHILOSOPHY.md` (Section 2) & `17_DESIGN_ACCEPTANCE_CRITERIA.md` (`DAC-003`) prohibited `backdrop-filter` outside modal scrims.
- **Proposal**: Replace the blanket `backdrop-filter` prohibition with the **3-Tier Optical Glass Budget** (`Level 1`: `12px` / `4%`, `Level 2`: `18px` / `6.5%`, `Level 3`: `26px` / `9.5%`) composited over obsidian dark alpha bases (`0.78–0.84`), strictly capped at `<= 4` simultaneous translucent layers, banning nested glass-on-glass, keeping tables/charts/inputs/Tier-1-evidence opaque, and providing automatic solid fallbacks (`@supports`, `prefers-reduced-transparency`, `forced-colors`, `@media print`, and an explicit Settings `Solid Surfaces` toggle).
- **Trade-Off**: Adds elevated visual depth and product distinctiveness for the Embarko Student Challenge while mathematically preserving WCAG 2.2 AA contrast (`>= 5.6:1` on `L2`/`L3` when muted labels promote to `--text-secondary`).

### `UX-DEC-05` — Native CSS/React Implementation Instead of External React Bits Peer Engines
- **Status**: `PROPOSED`
- **Proposal**: Do **NOT** install `gsap`, `ogl`, or `framer-motion` for React Bits visual effects. Implement the two genuinely valuable visual patterns (`GlassSurface` + pointer-tracked `SpotlightCard`) natively in TypeScript + Tailwind CSS 4 (`~4–6 kB` gzip total, zero external license/engine overlap), and reject distracting gimmicks (`DecryptedText`, `ElectricBorder`, `Particles` background, jelly `DotGrid`).
- **Trade-Off**: Zero third-party animation bloat (`~75–100 kB` gzip saved) and 100% control over `prefers-reduced-motion`, touch disabling, and WCAG contrast.

### `UX-DEC-06` — Close Remaining 4 Phase 2 Reusable Primitives Alongside Wave 1
- **Status**: `PROPOSED`
- **Proposal**: Extract `Pagination` (`2.15`), `FilterBar` (`2.18`), `TimeRangeControl` (`2.19`), and `Combobox` (`2.5`) into `frontend/src/components/ui/` during Wave 1 to bring the live library to **22/22 parity** with `docs/design/06_COMPONENT_SPECIFICATION.md`.
- **Trade-Off**: Eliminates inline duplication across Device Center, Overview, Diagnostic History, and Analytics before Phases 4–7 add live datasets.

### `UX-DEC-07` — Mobile Spatial Ergonomics Guardrail (`< 768px` Stays List + Bottom Sheet)
- **Status**: `PROPOSED`
- **Proposal**: Keep `10_PHANTOMSIM_DESIGN.md` & `15_RESPONSIVE_DESIGN.md` locked: mobile phones (`360px`–`767px`) ALWAYS default to the touch-optimized **Mobile Topology List + `80vh` Bottom Sheet** (with optional 2D read-only `Preview Map`), and **never auto-load or auto-mount WebGL 3D Spatial Mode** on `< 768px`.
- **Trade-Off**: Guarantees zero mobile GPU throttling, instant cellular page loads, and `0px` horizontal overflow while reserving 3D Spatial Mode for desktop/tablet workstations.

---

## 2. Proposed Architecture Decisions (`ADR-020` – `ADR-023`)

### `ADR-020` — Additive Optical Token Layer & Runtime Solid-Surface Fallback Architecture
- **Status**: `PROPOSED`
- **Decision**: Keep all existing Milestone 3.5 solid tokens (`--bg-app`, `--bg-sidebar`, `--bg-surface`, `--bg-elevated`) as first-class fallback tokens in `tokens.css`; layer Phantom Glass tokens (`--glass-l1/l2/l3-*`) strictly inside `@supports (backdrop-filter: blur(1px))` with automatic opt-out under `prefers-reduced-transparency`, `forced-colors`, `html.solid-surfaces`, and `@media print`.
- **Risk**: Low — non-breaking additive CSS with 1-click rollback.

### `ADR-021` — Dual-View Lazy Spatial Visualization Stack (`@xyflow/react` v12 + Opt-In `@react-three/fiber` v9)
- **Status**: `PROPOSED (DEFERRED TO PHASE 5 — DO NOT INSTALL DEPENDENCIES YET)`
- **Decision**:
  1. Use approved **`@xyflow/react` v12** (route-lazy `topology-2d-vendor`, `~55–65 kB` gzip) as the primary accessible 2D topology editor and PhantomAI blast-radius graph in Phase 5.
  2. Add **`three` + `@react-three/fiber` v9 (React 19 native) + tree-shaken `@react-three/drei`** strictly behind an opt-in **`React.lazy` dynamic chunk (`spatial-3d-vendor`, `~175–235 kB` gzip)** loaded ONLY when a desktop/tablet user toggles `3D Spatial` on a live `TopologyGraphDTO`.
  3. Construct all 6 hardware models (`Router`, `Switch`, `Server`, `Wireless AP`, `Workstation`, `IoT Endpoint`) as low-poly procedural/instanced Three.js geometries (`< 120` tris each, `<= 25` total draw calls, `frameloop="demand"` when paused, automatic WebGL context-loss fallback to 2D React Flow).
- **Trade-Off**: Preserves Embarko static site fast initial load (`0 kB` 3D penalty on initial routes) and React 19 stability while delivering a genuinely data-driven 3D spatial view.

### `ADR-022` — Non-Breaking Hardware Profile Mapping on Existing `simulation_nodes` Schema
- **Status**: `PROPOSED (ZERO DB SCHEMA CHANGE TODAY)`
- **Context**: Existing PostgreSQL migration `simulation_nodes` constrains `node_type IN ('endpoint', 'router', 'server', 'dns_service')` (`backend/app/models/simulation.py`) and includes `config: JSONB` and `pos_x`/`pos_y`.
- **Decision**: Represent the 6 visual 3D hardware models (`router`, `switch`, `server`, `wireless_ap`, `workstation`, `iot_endpoint`) cleanly via `simulation_nodes.config.hardware_profile` (with deterministic fallback from `node_type`) during Phase 5—requiring **zero breaking database migration** now. Only add `switch`, `wireless_ap`, or `iot_endpoint` to `device_type_enum` later if Phase 5+ NetworkX routing math requires distinct Layer-2/wireless forwarding equations.
- **Trade-Off**: Zero schema churn, 100% compatibility with already-verified Milestone 3.2/3.3 migrations and 40/40 PostgreSQL tests.

### `ADR-023` — Recommended Sequencing Against Phase 4–6 Competition Schedule
- **Status**: `PROPOSED FOR STAKEHOLDER SELECTION`
- **Options**:
  - **Option A (Recommended — High Impact, Low Schedule Risk)**: Execute **Phantom Glass Waves 1–2** (`0` new npm deps: glass tokens, `GlassSurface`, `SpotlightCard`, 4 missing Phase 2 primitives, selective optical polish of shell/login/modals/drawers) as a tight, bounded sprint right after Phase 3 approval—THEN proceed directly into **Phase 4 (Real Local Monitoring Agent)** and **Phase 5 (PhantomSim + 2D React Flow + Wave 4 Opt-In 3D Spatial Viewport)** so 3D ships directly wired to live simulation data!
  - **Option B (Core-Functionality First)**: Proceed directly to **Phase 4 (Local Agent)** & **Phase 5 (PhantomSim 2D)** on the clean Milestone 3.5 visual baseline, then apply Phantom Glass Waves 1–2 + 3D Spatial (Wave 4) together during a dedicated visual polish milestone before Phase 8 testing.

---

## 3. Decision Sign-Off Checklist (For Human Review)

| ID | Summary | Recommended Default | Stakeholder Verdict |
| :--- | :--- | :--- | :---: |
| **`UX-DEC-04`** | Amend `DAC-003` to allow Disciplined 3-Tier Phantom Glass (`L1`/`L2`/`L3`) | Approve | **APPROVED (`2026-12-22`)** |
| **`UX-DEC-05`** | Native CSS/React (`GlassSurface`, `SpotlightCard`) instead of installing `gsap`/`ogl`/`framer-motion` | Approve | **APPROVED (`2026-12-22`)** |
| **`UX-DEC-06`** | Extract 4 deferred Phase 2 primitives (`Pagination`, `FilterBar`, `TimeRangeControl`, `Combobox`) | Approve | **APPROVED (`2026-12-22`)** |
| **`UX-DEC-07`** | Keep Mobile `< 768px` on List + Bottom Sheet (no auto-mounted WebGL 3D on mobile) | Approve | **APPROVED (`2026-12-22`)** |
| **`ADR-020`** | Additive CSS glass tokens + automatic solid-surface fallback cascade | Approve | **APPROVED (`2026-12-22`)** |
| **`ADR-021`** | Phase 5 Dual-View Spatial Architecture (`@xyflow/react` v12 + lazy opt-in R3F v9 / Three.js) | Approve for Phase 5 | **APPROVED (Phase 5 Arch Only)** |
| **`ADR-022`** | Map 6 hardware silhouettes via `simulation_nodes.config.hardware_profile` (zero schema break) | Approve | **APPROVED (Phase 5 Arch Only)** |
| **`ADR-023`** | Sequencing choice: **Option A** (Waves 1–2 glass polish next, then Phase 4→5+3D) vs. **Option B** (Phase 4→5 first, glass later) | **Option A** | **APPROVED: OPTION A** |
