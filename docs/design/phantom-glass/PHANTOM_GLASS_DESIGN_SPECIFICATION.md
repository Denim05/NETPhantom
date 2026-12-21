# NetPhantom — Phantom Glass Design Specification

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-01` |
| **Visual Direction** | **NETPHANTOM — PHANTOM GLASS** (*"See What Your Network Hides."*) |
| **Phase / Gate** | Design Review Proposal (Post-Milestone 3.6 — **NOT YET IMPLEMENTED**) |
| **Version** | `1.0.0-proposal` |
| **Date** | `2026-12-22` |
| **Baseline Audited** | Phase 2 Docs (`01`–`17`), Phase 1 ADRs (`ADR-011`–`ADR-019`), Milestone 3.5 Commit `6dce523` |
| **Approval Status** | **PENDING HUMAN STAKEHOLDER APPROVAL — ZERO CODE/STYLE CHANGES APPLIED** |

> [!IMPORTANT]
> **Strict Proposal Boundary**: This document suite defines a proposed architectural evolution of NetPhantom's visual language. **No production UI styling, CSS tokens, React components, backend APIs, database schemas, or npm dependencies have been modified.** Existing Milestone 3.5 implementation (`6dce523`) remains untouched pending explicit approval of the ADRs in [DESIGN_DECISIONS_AND_ADR_PROPOSALS.md](file:///d:/NETPhantom/docs/design/phantom-glass/DESIGN_DECISIONS_AND_ADR_PROPOSALS.md).

---

## 1. Executive Summary & Evolution Rationale

Milestone 3.5 established a disciplined, WCAG-verified, dark-first cybersecurity foundation modeled on Linear, Grafana, Datadog, Cloudflare, and GitHub (`01_DESIGN_PHILOSOPHY.md`–`17_DESIGN_ACCEPTANCE_CRITERIA.md`). Every foundational invariant—strict `REAL AGENT` vs. `SIMULATED` vs. `DEMO SANDBOX` provenance isolation, zero fabricated telemetry, 5-tier PhantomAI epistemic separation, self-hosted typography (`Space Grotesk`, `Inter`, `JetBrains Mono`), and responsive mobile ergonomics—is proven and working end-to-end.

**Phantom Glass** elevates this foundation from *flat midnight surfaces* into an **architectural optical-depth cybersecurity engineering workspace** inspired by precision optical instruments, spatial NOC displays, and modern desktop OS translucency—while **preserving 100% of NetPhantom's engineering credibility, contrast discipline, and anti-clutter rigor**.

### 1.1 What Phantom Glass IS vs. What Phantom Glass IS NOT

| Phantom Glass IS | Phantom Glass IS NOT |
| :--- | :--- |
| **Layered optical depth** using 3 strictly calibrated glass tiers (`Level 1`, `Level 2`, `Level 3`) with crisp 1px specular top hairlines | Generic "AI-generated neon glassmorphism" with rainbow blurs behind unreadable text |
| **Selective translucency** applied only to structural chrome, floating overlays, and spatial HUD panels (`<= 3–4` active backdrop layers per viewport) | Applying `backdrop-filter: blur()` to every table cell, card, input, and badge indiscriminately |
| **Data-first legibility**: dense tables, Recharts plot wells, code/CLI snippets, and Tier 1 observed evidence stay on opaque/high-contrast recessed surfaces | Blurry transparent charts or low-contrast text sitting over busy animated backgrounds |
| **Data-bound spatial visualization**: optional 3D React Three Fiber view rendering the exact same `TopologyGraphDTO` as the accessible 2D React Flow editor | Decorative spinning 3D globes, fake cyber-spheres, or disconnected particle toys |
| **Zero-regression accessibility**: every glass tier composited over an obsidian alpha base meeting WCAG 2.2 AA (`>= 4.5:1` text, `>= 3.0:1` UI borders) with automatic solid fallbacks | Unreadable translucent cards breaking under `prefers-reduced-transparency` or mobile GPUs |

---

## 2. Stage A — Repository & Documentation Audit Findings

Before designing Phantom Glass, every file in `docs/design/` (17 documents), `docs/architecture/` (`01`–`12`), `docs/deployment/` (`01`–`05`), and `frontend/src/` was audited directly against source code.

### 2.1 Audited Baseline Metrics (`frontend/`, Commit `6dce523`)

| Audit Dimension | Verified Current State | Evidence Path |
| :--- | :--- | :--- |
| **Design Documents** | 17 Phase 2 docs (`NP-DES-01`–`NP-DES-17`) + 12 Phase 1 architecture docs + 5 deployment validation docs | `docs/design/`, `docs/architecture/`, `docs/deployment/` |
| **Approved Decisions Preserved** | `DEC-001`–`DEC-008`, `ADR-011`–`ADR-019`, `OPT-DEC-01`–`OPT-DEC-05`, `UX-DEC-01`–`UX-DEC-03` | `docs/architecture/12_TECHNICAL_DECISIONS.md`, `docs/design/17_DESIGN_ACCEPTANCE_CRITERIA.md` |
| **Typography (`DEC-008`, `UX-DEC-01`)** | Self-hosted WOFF2 via `@fontsource/space-grotesk`, `@fontsource/inter`, `@fontsource/jetbrains-mono` | `frontend/package.json`, `frontend/src/main.tsx` |
| **Application Shell & Routes** | 1 Entry Gate (`/login`) + all 10 approved modules (`/`, `/local-monitor`, `/devices`, `/sim`, `/trace`, `/detect`, `/ai`, `/history`, `/analytics`, `/settings`) | `frontend/src/App.tsx`, `frontend/src/components/layout/AppShell.tsx` |
| **Styling & Tokens** | Tailwind CSS 4 + `@theme` CSS custom properties + `.bg-topology-dots` + `reduced-motion` + light `@media print` (`UX-DEC-03`) | `frontend/src/styles/tokens.css` |
| **React Flow / 3D Integration** | **None installed yet** (`@xyflow/react`, `three`, `@react-three/fiber`, `@react-three/drei` absent from `package.json`); `/sim` renders an honest static Phase 5 workbench preview | `frontend/package.json`, `frontend/src/pages/PhantomSimPage.tsx` |
| **Production Bundle Baseline** | `index.js`: `64.70 kB` gzip (`251.10 kB` raw); `react-vendor`: `83.68 kB` gzip; `radix-vendor`: `44.92 kB` gzip; `charts-vendor`: `123.54 kB` gzip; `index.css`: `31.05 kB` gzip (Total JS+CSS gzip: **`347.85 kB`**) | `frontend/vite.config.ts`, Milestone 3.6 `vite build` output |
| **Accessibility Implementation** | Skip link, `scroll-padding-top/bottom`, semantic landmarks, Radix modal focus traps, WCAG 2.2 AA contrast tokens, `aria-label` on collapsed sidebar links, Table View chart toggle, non-color status icons | `frontend/src/styles/tokens.css`, `AppShell.tsx`, `telemetry-chart-frame.tsx` |

### 2.2 Resolution of Component Inventory Discrepancy (`16` vs. `22` Primitives)

An audit of `frontend/src/components/ui/` against `docs/design/06_COMPONENT_SPECIFICATION.md` resolved the count discrepancy completely:

- **Previous Milestone 3.5 report ("16 components under `frontend/src/components/ui/`")** counted **TypeScript source files** (16 non-test `.tsx` files in `ui/`).
- **Those 16 files actually export 61 named React components**, plus **5 shell/domain components** across 4 non-UI files (`NetPhantomLogo`, `AppShell`, `PageHeader`, `EnrollAgentDialog`, `RevokeAgentDialog`) — **66 total exported components**.
- **Mapping against the 22 specified primitives in `06_COMPONENT_SPECIFICATION.md` Section 2**:
  - **18 of 22 specified categories are implemented** (consolidated cleanly into 14 of the 16 `ui/` files: e.g., `button.tsx` implements both `2.1 Buttons` and `2.2 Icon Buttons`; `input.tsx` implements `2.3 Inputs` + `2.4 Search Fields`; `dialog.tsx` implements `2.11 Dialogs` + `2.12 Drawers & Bottom Sheets`; `state-panels.tsx` implements `2.20 Empty`, `2.21 Skeleton`, and `2.22 Error` states).
  - **2 additional foundation primitives** were implemented beyond the original 22 (`card.tsx` `Panel` with provenance top rails, and `switch.tsx` `Switch`).
  - **4 of 22 specified primitives are currently inline or deferred** (not yet extracted as standalone `ui/` primitives):
    1. `2.15 Pagination` — not yet built as a shared `<Pagination />` primitive.
    2. `2.18 Filters (Facet Bar)` — currently authored inline in `DeviceCenterPage.tsx` and `DiagnosticHistoryPage.tsx`.
    3. `2.19 Date & Time-Range Controls` — segmented time buttons currently authored inline in `OverviewPage.tsx` and `AnalyticsReportsPage.tsx` (custom date-range popover pending).
    4. `2.5 Searchable Combobox` — standard Radix `Select` exists in `select.tsx`, while searchable Combobox (`> 10` entities) is not yet extracted.

Full line-by-line mapping lives in [COMPONENT_ARCHITECTURE.md](file:///d:/NETPhantom/docs/design/phantom-glass/COMPONENT_ARCHITECTURE.md).

---

## 3. Current Design vs. Proposed Phantom Glass Comparison

| Dimension | Current Phase 2 / M3.5 Baseline | Proposed Phantom Glass Evolution | Compatibility Impact |
| :--- | :--- | :--- | :--- |
| **Canvas Backdrop** | Solid `#060911` midnight navy (`--bg-app`) | `#060911` base with ultra-subtle static radial ambient light field (`<= 6%` electric blue/violet luminance at viewport corners; disabled on print/reduced-transparency) so optical glass has real depth cues | Preserves `#060911` identity & OLED comfort |
| **Navigation Chrome** | Flat solid `#0A0F1A` sidebar & `#0A0F1A/95` header | **Glass Level 1** (`12px` blur, `4%` white specular veil over `#0A0F1A/78`) on sticky top header & floating HUD controls; sidebar uses subtle obsidian glass with `1px` specular inner edge | Zero layout shift; exact `232px/64px` & `52px/56px` geometry kept |
| **Operational Panels** | Flat solid `#0E1525` (`--bg-surface`) + `1px #1E2A42` | **Hybrid Surface Strategy**: Hero KPI headers, Login cards, and floating Spatial HUD cards use **Glass Level 1/2** (`--glass-l1` / `--glass-l2`) with 1px top specular light catch; dense Data Tables, Recharts plot wells, and Tier 1 Raw Evidence stay on **opaque recessed `--bg-surface` / `--bg-inset`** | Preserves 100% tabular readability & 60 FPS scrolling |
| **Modals, Drawers & Popovers** | Flat `#141D31` (`--bg-elevated`) + `2px` scrim blur | **Glass Level 3** (`26px` blur, `9%` white veil over `#141D31/84`, `1px` prismatic top highlight, soft dark depth shadow) for Command Drawers, Detail Sheets, Tooltips, and Agent Enrollment Dialogs | High focal separation without neon glow bloat |
| **Provenance Taxonomy** | Emerald (`REAL AGENT`), Violet (`SIMULATED`), Amber (`DEMO SANDBOX`) with 2px solid top rails | **Preserved verbatim** — enhanced with subtle refractive edge luminescence (`<= 14%` opacity inner top sheen matching rail color) that never blurs or lowers badge contrast | Zero provenance ambiguity; `FR-001` & `DEC-006` intact |
| **Typography & Spacing** | `Space Grotesk` / `Inter` / `JetBrains Mono` (`DEC-008`, `UX-DEC-01`) + `4px` spacing scale | **100% Preserved** — zero font swaps, zero spacing-scale changes, `tabular-nums` strictly retained | Zero typographic churn |
| **Topology Visualization** | Static Phase 5 placeholder in `PhantomSimPage.tsx` | **Dual-View Synchronized Topology**: Accessible 2D **React Flow** editor (default) + opt-in lazy-loaded **3D Spatial Mode (React Three Fiber)** sharing one canonical `TopologyGraphDTO` and live telemetry state | Data-driven only; WebGL & mobile fallback built in |
| **Policy Alignment (`DAC-003`)** | Strictly forbade `backdrop-filter` except modal scrim | **Proposed Amendment (`UX-DEC-04` / `ADR-020`)**: Replace blanket blur ban with a **Strict 3-Tier Optical Glass Budget** (`<= 4` simultaneous translucent layers, solid fallback contract, opaque data wells) | Requires explicit human approval before any CSS edit |

---

## 4. Optical Depth Hierarchy & Layering Architecture

```mermaid
flowchart TB
    L0["Layer 0: Obsidian Ambient Field\n#060911 base + subtle static deep-navy light gradient (0px blur)"]
    L1["Layer 1: Opaque High-Density Data Surfaces\nData Tables, Recharts Plot Wells, Tier 1 Raw Evidence, Code Snippets (#090E1A / #0E1525)"]
    L2["Layer 2: Glass Level 1 — Architectural Chrome & Containers\n10–14px blur · 3–5% white tint · Sticky Header, Hero Summary Shells, Topology HUD"]
    L3["Layer 3: Glass Level 2 — Interactive Elevations & Inspectors\n16–22px blur · 5–8% white tint · Slide-Over Device/AI Drawers, Hover Spotlights, Spatial Node Inspector"]
    L4["Layer 4: Glass Level 3 — Modal Focus & Command Surfaces\n24–30px blur · 8–12% white tint · Dialogs, Dropdown Menus, Popovers, Toasts, Tooltip Cards"]

    L0 --> L1 --> L2 --> L3 --> L4
```

### 4.1 Five Non-Negotiable Engineering Rules of Phantom Glass

1. **No Glass-on-Glass Stacking**: Never nest a `backdrop-filter` element inside another `backdrop-filter` element (causes double GPU compositing passes, visual muddiness, and Chrome/Safari frame drops). Nested child boxes inside a Glass Level 1/2 panel MUST use opaque or alpha-flat `--bg-inset` surfaces.
2. **Data Wells Stay Opaque**: `Table`, `TelemetryChartFrame` plot wells, `PhantomAI` Tier 1 raw evidence rows, CLI commands, and form `<Input>` fields NEVER use `backdrop-filter`. Text contrast and rapid visual scanning override aesthetics.
3. **Provenance Before Ornament**: Glass tinting MUST NEVER tint a `REAL AGENT` container violet or a `SIMULATED` container emerald. Ambient lighting stays neutral midnight-blue (`#060911`–`#0B162C`) while semantic rails remain locked to Emerald (`REAL`), Violet (`SIMULATED`), and Amber (`DEMO SANDBOX`).
4. **Honest Fallbacks Everywhere**: Browsers lacking `backdrop-filter`, users with `prefers-reduced-transparency: reduce` or `forced-colors: active`, print stylesheets (`@media print`), and low-tier mobile GPUs fall back cleanly to our existing WCAG-verified Milestone 3.5 solid tokens (`#0A0F1A`, `#0E1525`, `#141D31`).
5. **Every Motion Signal Encodes State**: Motion is reserved for real state transitions (modal/drawer arrival, live link traffic flow proportional to `active_load_mbps`, fault severity onset, smooth number transitions when appropriate)—never gratuitous idle bouncing or hacker-movie scrambling on readable data.

---

## 5. Module-by-Module Visual Application Matrix

| Module | Glass Level Usage | Opaque / Protected Surfaces | Spatial / Motion Enhancement |
| :--- | :--- | :--- | :--- |
| **`/login` Entry Gate** | Level 2 on Operator & Demo cards; subtle static ambient canvas field | Form inputs, error alerts, live health badges | Subtle pointer-tracked specular rim highlight (`SpotlightSurface`, native CSS/pointer coords — zero extra lib) |
| **`/` Overview Dashboard** | Level 1 on sticky header & Environment Zone headers; Level 2 on Demo Quick Tour strip | Recharts plot wells, Active Incidents table rows, KPI numbers (`tabular-nums`) | Calm `180ms` state transitions; subtle severity border pulse on new Critical incidents (disabled under reduced motion) |
| **`/local-monitor`** | Level 1 on Stage-by-Stage Gateway/DNS/WAN strip; Level 2 on Probe Config drawer | `psutil` interface table, DNS resolver comparison table, Recharts | Live heartbeat freshness tick (zero `aria-live` spam); real probe capability chips |
| **`/devices`** | Level 2 on 460px Device Detail Drawer / mobile bottom sheet | Inventory table & mobile device cards | Row selection left-edge highlight + smooth drawer slide |
| **`/sim` PhantomSim** | Level 1 on Transport Bar & collapsible Palette/Inspector HUD overlays floating cleanly over canvas | Topology dot canvas / WebGL viewport, numeric input fields | **Dual 2D React Flow + Optional 3D Spatial R3F Viewport** (`SPATIAL_VISUALIZATION_ARCHITECTURE.md`) |
| **`/trace` PhantomTrace** | Level 1 on Connectivity Path stage cards (`NIC -> Gateway -> DNS -> Target`) | Hop-by-hop monospace table, DNS chart, trace timeline | Directional healthy/degraded/failed link connectors; dashed neutral `UNAVAILABLE` card |
| **`/detect` PhantomDetect** | Level 2 on right Explainability Inspector panel & cold-start progress strip | Anomaly queue table, Recharts baseline corridor | Smooth horizontal σ deviation bars |
| **`/ai` PhantomAI** | Level 2 on Verdict Header + Confidence Card + Scoped Chat Drawer; Level 1 subtle violet tint on Tier 4 AI Narrative card | **Tier 1 Observed Facts Table stays 100% opaque high-contrast**; Tier 5 Read-Only checklist stays crisp amber-bordered opaque/low-alpha | Clickable `[EV-#]` citation cross-highlight flash (`400ms` calm highlight, static under reduced motion) |
| **`/history` & `/analytics`** | Level 2 on Incident Detail Drawer, Comparison Sheet, and Export Report Preview Modal | Incident archive table, Recharts percentile charts, `@media print` monochrome export | Table View chart toggle; clean print-to-PDF override |
| **`/settings`** | Level 1 on Settings sub-nav container; Level 3 on Revoke Confirmation & Enrollment Modals | Forms, Audit Log table, non-secret status boxes | Zero visual noise; maximum security clarity |

---

## 6. Document Index (`docs/design/phantom-glass/`)

1. [PHANTOM_GLASS_DESIGN_SPECIFICATION.md](file:///d:/NETPhantom/docs/design/phantom-glass/PHANTOM_GLASS_DESIGN_SPECIFICATION.md) *(this document)* — Master vision, Stage A audit reconciliation, optical hierarchy, module matrix.
2. [GLASS_MATERIAL_TOKENS.md](file:///d:/NETPhantom/docs/design/phantom-glass/GLASS_MATERIAL_TOKENS.md) — Exact Level 1/2/3 CSS custom properties, specular reflections, extended colors, motion tokens, WCAG math & fallback rules.
3. [COMPONENT_ARCHITECTURE.md](file:///d:/NETPhantom/docs/design/phantom-glass/COMPONENT_ARCHITECTURE.md) — 16-file / 61-export vs. 22-primitive reconciliation, preserve/improve/new component inventory, proposed directory architecture.
4. [SPATIAL_VISUALIZATION_ARCHITECTURE.md](file:///d:/NETPhantom/docs/design/phantom-glass/SPATIAL_VISUALIZATION_ARCHITECTURE.md) — Three.js / R3F v9 / Drei / React Flow v12 evaluation, canonical `TopologyGraphDTO`, 6 hardware 3D models, WebGL & mobile fallback.
5. [REACT_BITS_RESEARCH.md](file:///d:/NETPhantom/docs/design/phantom-glass/REACT_BITS_RESEARCH.md) — Verified evaluation of React Bits components, license (`MIT + Commons Clause`), peer dependencies, a11y, GPU cost, and build-vs-adopt verdicts.
6. [DRIBBBLE_VISUAL_RESEARCH.md](file:///d:/NETPhantom/docs/design/phantom-glass/DRIBBBLE_VISUAL_RESEARCH.md) — Structured visual research synthesis across cybersecurity, NOC monitoring, and 3D spatial interfaces (strictly reference-only).
7. [PERFORMANCE_AND_ACCESSIBILITY_REVIEW.md](file:///d:/NETPhantom/docs/design/phantom-glass/PERFORMANCE_AND_ACCESSIBILITY_REVIEW.md) — GPU compositor budgets, bundle impact modeling, Embarko static asset fit, WCAG 2.2 AA & reduced-transparency/motion guarantees.
8. [DESIGN_MIGRATION_PLAN.md](file:///d:/NETPhantom/docs/design/phantom-glass/DESIGN_MIGRATION_PLAN.md) — Phased, zero-regression implementation order, rollback strategy, and dependency gating.
9. [DESIGN_ACCEPTANCE_CRITERIA.md](file:///d:/NETPhantom/docs/design/phantom-glass/DESIGN_ACCEPTANCE_CRITERIA.md) — Measurable visual, optical, spatial, performance, and accessibility verification gates (`PG-AC-001`–`PG-AC-018`).
10. [DESIGN_DECISIONS_AND_ADR_PROPOSALS.md](file:///d:/NETPhantom/docs/design/phantom-glass/DESIGN_DECISIONS_AND_ADR_PROPOSALS.md) — Formal ADR & UX-DEC proposals (`UX-DEC-04`–`UX-DEC-07`, `ADR-020`–`ADR-023`) requiring human approval prior to implementation.
