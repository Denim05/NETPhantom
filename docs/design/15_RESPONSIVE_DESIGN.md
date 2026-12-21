# NetPhantom — Responsive Design Architecture

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-15` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `NFR-014`, `UC-010`, `RSK-011`, `03_DESIGN_TOKENS.md`, `10_PHANTOMSIM_DESIGN.md` |

---

## 1. Responsive Engineering Philosophy

NetPhantom is **not** a desktop dashboard shrunk down with horizontal scrollbars. Every core monitoring, fault-injection, anomaly-triage, and PhantomAI investigation workflow is deliberately adapted across **7 reference viewports** (`360px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`, `1920px`) with **zero unwanted horizontal page overflow (`document.documentElement.scrollWidth <= window.innerWidth`)**.

---

## 2. Seven-Viewport Breakpoint Matrix

| Viewport | Tailwind Tier | Shell Navigation | Content Grid & Gutter | Primary Layout Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **`360px`** (Compact Mobile) | Base (`< sm`) | `56px` top bar + `280px` slide-over nav drawer + `56px` bottom 5-slot quick bar | 1-col fluid, `12px` gutter (`px-3`), `12px` gap | Stacked cards, `2×2` KPI grids, PhantomSim defaults to **Mobile Node/Link List + Bottom Sheet**, `44×44px` min touch targets. |
| **`390px`** (Modern Mobile, e.g. iPhone) | Base (`< sm`) | Same as `360px` | 1-col fluid, `16px` gutter (`px-4`), `12px` gap | Generous breathing room for stacked evidence cards, mobile Path Spine (`PhantomTrace`), and `85vh` PhantomAI chat sheet. |
| **`768px`** (Tablet Portrait) | `md:` | `52px` top bar + collapsible `280px` overlay drawer (bottom bar hidden) | 12-col grid (commonly `12` or `6+6`), `20px` gutter | Tables show 5 priority columns; PhantomSim shows full React Flow canvas with top add-bar and slide-over Inspector drawer; KPI strips stay 4-across. |
| **`1024px`** (Small Laptop / Tablet Landscape) | `lg:` | Persistent `64px` compact icon sidebar (expandable) + `52px` top bar | 12-col grid, `20px` gutter | Overview `6+6` Split Zones fit comfortably; PhantomDetect uses `6+6` Master-Detail; PhantomSim uses `48px` add-strip + canvas + `300px` inspector. |
| **`1280px`** (Standard Laptop) | `xl:` | Expanded `232px` left sidebar + `52px` top bar | 12-col grid, `24px` gutter, `max-w-[1440px]` | Full multi-pane ergonomics: Overview `6+6` & `8+4`, Local Monitor `7+5`, PhantomDetect `7+5`, PhantomAI `8+4` & `7+5`, full 8-col tables. |
| **`1440px`** (Standard Desktop) | `xl:` / `2xl:` | Expanded `232px` left sidebar + `52px` top bar | 12-col grid, `24px` gutter, `max-w-[1440px]` | Optimal spacious density; PhantomSim expands to full-bleed fluid 3-pane workbench (`200px` palette + canvas + `340px` inspector). |
| **`1920px`** (Large Monitor) | `2xl:` | Expanded `232px` left sidebar + `52px` top bar | Standard views centered at `max-w-[1440px]` (prevents unreadable 180-char lines); PhantomSim & wide trace tables scale fluidly up to `100%` | Protects typographic readability (`60–75ch` max prose measure in PhantomAI & Settings) while giving Topology Canvas maximum workspace. |

---

## 3. Component-Level Adaptation Rules

### 3.1 Sidebar Transformation
- `>= 1280px`: `232px` fixed left sidebar (user-collapsible to `64px` icon rail via toggle or `Ctrl+\`).
- `1024px–1279px`: Defaults to `64px` icon rail with instant tooltips on hover/focus and expand button (avoids starving main data tables).
- `< 1024px`: Sidebar unmounts from document flow into a focus-trapped `280px` slide-over drawer triggered by the top-left `Menu` icon (`44×44px`).
- `< 768px`: Adds a fixed `56px` bottom navigation bar (`padding-bottom: env(safe-area-inset-bottom)`) featuring `Overview`, `Sim`, `Detect`, `AI`, and `More` (opens full 10-module drawer). Main content adds `pb-[72px]` so footer actions are never hidden behind the bottom bar.

### 3.2 Responsive Data Tables (`0px` Page Overflow)
Two clean strategies depending on table purpose:
1. **Card Transformation (`< 768px`)** — Used for **Device Center**, **PhantomDetect**, **Diagnostic History**, and **PhantomAI Observed Facts**: Each row renders as a structured operational card (`--bg-surface`, `1px solid --border-subtle`, `12px` padding) with top status/provenance row, primary label, and 2-column monospace key/value pairs.
2. **Priority Columns + Tap-to-Detail (`768px–1023px`)** — Shows the 4–5 most diagnostic columns (`Name`, `Source`, `Status`, `Primary Metric`, `Action`), placing secondary metadata (`MAC`, `Agent Version`, `Exact UTC`) inside the slide-over Detail Drawer.
3. **Contained Scroll Exception (Strict)**: Only dense technical interface tables (`psutil` interface counters inside Local Monitor) may scroll inside a clearly shadowed `overflow-x-auto` wrapper with sticky first column—never causing body-level horizontal scroll.

### 3.3 Responsive Recharts Visualization
- Every chart wraps in `<ResponsiveContainer width="100%" height={isMobile ? 200 : 240}>`.
- On `< 640px`:
  - X-axis reduces to `3–4` clean `HH:mm` ticks (preventing overlapping date strings).
  - Y-axis width tightens to `38px` (`11px JetBrains Mono`).
  - Legend moves below the chart plot in a clean wrapped row.
  - Crosshair tooltips lock within viewport bounds (`allowEscapeViewBox={{ x: false, y: false }}`) so tapping near the right edge of a `360px` phone never clips tooltip numbers off-screen.

### 3.4 Touch Targets & Mobile Ergonomics
- **Touch Target Floor**: Every interactive button, tab, select, checkbox row, fault toggle, drawer close icon, and bottom-nav item MUST be **`>= 44×44 CSS px`** on `< 1024px` (exceeding WCAG 2.2 SC 2.5.8 `24×24px` minimum and matching iOS/Material ergonomics).
- **Input Font Size**: Text/search/numeric inputs use `16px` (`text-base`) on mobile touchscreens to prevent iOS Safari viewport zoom jumps.
- **Drawers → Bottom Sheets**: All desktop right-hand drawers (`Device Detail`, `PhantomDetect Explainability`, `PhantomAI Chat`, `PhantomSim Inspector`, `Filter Panel`) automatically render as `85vh` bottom sheets on `< 768px` with sticky headers, explicit `44×44px` Close `X` button, and internal scroll containment (`overscroll-behavior: contain`).

### 3.5 Mobile Topology Alternative (`PhantomSim`)
- Forcing React Flow node creation/edge dragging onto a `360px` phone causes mis-taps and frustration (`RSK-011`).
- On `< 768px`, **PhantomSim** defaults to the **Structured Topology List View** (`10_PHANTOMSIM_DESIGN.md` Section 2.2):
  1. Compact `44px` transport controls (`Start/Pause`, `Step`, `Reset`, `Speed`, `Preset Picker`).
  2. Live `Virtual Links` and `Virtual Nodes` lists color-and-icon coded by health (`UP`, `DEGRADED`, `CRITICAL`, `DOWN`) showing real-time utilization, RTT, and packet loss.
  3. Tapping any link or node opens a touch-friendly **Bottom Sheet** with live metrics and 1-tap **Fault Injection** controls for all 5 fault modes.
  4. Secondary segmented toggle `Preview Map` lets mobile users visually inspect the live React Flow graph in read-only pinch-to-zoom mode whenever desired.

### 3.6 Content Prioritization Order (Mobile Fold)
On narrow screens, every module puts the **diagnostic verdict and primary action above the fold**:
- **Overview**: Environment Tab (`Sim` / `Real`) → Health Status & `2×2` KPIs → Active Incidents → Trend Chart.
- **Local Monitor**: Agent Status + Gateway/DNS/WAN 3-row spine → `2×2` Metrics → Charts → Interfaces.
- **PhantomAI**: Root Cause Verdict + Deterministic Confidence → Cited Observed Facts → AI/Deterministic Explanation → Affected Path → Recommendations → Sticky `Ask PhantomAI` bar.
