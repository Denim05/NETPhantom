# NetPhantom — Accessibility Guidelines (WCAG 2.2 Level AA)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-16` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Target Standard** | **WCAG 2.2 Level AA** (Superset of Phase 0 `NFR-015` WCAG 2.1 AA) |
| **Status** | Design-Time Specification — Runtime Browser Audit Scheduled for Phases 3 & 8 |
| **Date** | `2026-12-21` |
| **Traceability** | `NFR-014`, `NFR-015`, `NFR-016`, `03_DESIGN_TOKENS.md`, `06_COMPONENT_SPECIFICATION.md` |

---

## 1. Honesty Notice on Accessibility Verification Status

> **Important Verification Boundary**: At Phase 2 (design-system stage), **color contrast ratios have been mathematically computed and verified** using the WCAG 2.2 relative luminance formula (`Section 2`). However, **no runtime accessibility pass is claimed yet**. Full conformance with WCAG 2.2 Level AA MUST be verified against rendered DOM output in Phase 3 and Phase 8 via automated `axe-core` Playwright scans, keyboard-only traversal, and screen-reader testing (NVDA on Windows / VoiceOver on iOS).

---

## 2. Mathematically Verified Contrast Matrix (WCAG 2.2 SC 1.4.3 & 1.4.11)

All ratios below were calculated directly against `03_DESIGN_TOKENS.md` hex values:

| Foreground Token | Background Token | Computed Ratio | WCAG 2.2 Threshold | Design Verification |
| :--- | :--- | :---: | :---: | :--- |
| `--text-primary` (`#F1F5F9`) | `--bg-app` (`#060911`) | **`18.17:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `--text-primary` (`#F1F5F9`) | `--bg-surface` (`#0E1525`) | **`16.63:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `--text-secondary` (`#A3B3C9`) | `--bg-surface` (`#0E1525`) | **`8.54:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `--text-muted` (`#7C8FA9`) | `--bg-hover` (`#1B2740`) | **`4.51:1`** | >= 4.5:1 (Text) | Pass (AA — worst-case surface) |
| `--text-on-accent` (`#FFFFFF`) | `--accent-primary` (`#2563EB`) | **`5.17:1`** | >= 4.5:1 (Text) | Pass (AA) |
| `--text-on-accent` (`#FFFFFF`) | `--accent-primary-hover` (`#1D4ED8`) | **`6.70:1`** | >= 4.5:1 (Text) | Pass (AA) |
| `--text-on-accent` (`#FFFFFF`) | `--accent-violet` (`#6D28D9`) | **`7.10:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `--text-on-accent` (`#FFFFFF`) | `--status-critical` (`#DC2626`) | **`4.83:1`** | >= 4.5:1 (Text) | Pass (AA) |
| `REAL AGENT` (`#6EE7B7`) | `#0B2922` | **`10.17:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `SIMULATED` (`#C4B5FD`) | `#22173D` | **`9.04:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `DEMO SANDBOX` (`#FCD34D`) | `#2D210B` | **`10.92:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `CRITICAL Badge` (`#FCA5A5`) | `#341319` | **`8.83:1`** | >= 4.5:1 (Text) | Pass (AAA) |
| `--border-input` (`#566E96`) | `--bg-surface` (`#0E1525`) | **`3.53:1`** | >= 3.0:1 (Non-text 1.4.11) | Pass (AA) |
| `--border-input` (`#566E96`) | `--bg-elevated` (`#141D31`) | **`3.25:1`** | >= 3.0:1 (Non-text 1.4.11) | Pass (AA) |
| `--border-focus` (`#60A5FA`) | `--bg-surface` (`#0E1525`) | **`7.17:1`** | >= 3.0:1 (Focus 2.4.13) | Pass (AA+) |
| Chart Series 1–5 (`#60A5FA`–`#FB7185`) | `--bg-surface` (`#0E1525`) | **`6.69:1`–`10.91:1`** | >= 3.0:1 (Graphics) | Pass (AA+) |

---

## 3. Non-Color Status Encoding (WCAG 2.2 SC 1.4.1)

Color is NEVER the sole communicator of operational status, severity, or provenance:
- **Health States**: `ONLINE` (solid dot + `CheckCircle2` + text), `DEGRADED` (amber triangle + `AlertTriangle` + text), `CRITICAL / FAILED` (red octagon/X + `XCircle` + text), `OFFLINE` (hollow ring + `WifiOff` + text), `UNAVAILABLE` (dashed slate outline + `HelpCircle` + `—`).
- **Provenance**: `REAL AGENT` (`Radio` + text), `SIMULATED` (`FlaskConical` + text), `DEMO SANDBOX` (`ShieldCheck` + text).
- **Charts**: Every multi-series Recharts panel distinguishes lines via stroke dash patterns (`solid`, `4 3` dashed, `2 3` dotted) + interactive tooltips + clickable legend labels.
- **PhantomSim Edges**: Healthy links use solid stroke, congested/loss links use dashed stroke + numeric pill, partitioned links use dotted stroke + `X DOWN` marker.

---

## 4. Keyboard Navigation & WCAG 2.2 Focus Requirements

### 4.1 Focus Appearance & Not-Obscured Rules (SC 2.4.7, 2.4.11, 2.4.13)
- **Visible Focus Ring**: Every interactive element renders `:focus-visible { outline: 2px solid #60A5FA; outline-offset: 2px; }` (`7.17:1` contrast). Never strip outlines (`outline: none`) without replacing them.
- **Focus Not Obscured (WCAG 2.2 SC 2.4.11)**: Because NetPhantom uses a sticky `52px` top bar (and optional `32px` Demo bar + `56px` mobile bottom bar), all scrollable containers apply `scroll-padding-top: 96px` and `scroll-padding-bottom: 72px` so keyboard-focused rows/inputs are NEVER hidden behind sticky headers or bottom bars!
- **Skip Navigation Link**: First focusable DOM element on every page is `<a href="#main-content" class="sr-only focus:not-sr-only ...">Skip to main content</a>`.

### 4.2 Keyboard Shortcuts & Traversal Map
| Scope | Key | Action |
| :--- | :--- | :--- |
| Global | `Tab` / `Shift+Tab` | Logical visual reading order (Skip Link → Sidebar → Top Bar → Page Actions → Main Content). |
| Global | `Ctrl + \` | Toggle desktop sidebar collapse. |
| Tables & Queues | `/` | Focus page search field (when not typing in an input). |
| PhantomDetect Queue | `J` / `K` or `↑` / `↓` | Select next/previous anomaly and update Explainability panel. |
| Tabs / Segmented Controls | `←` / `→`, `Home`, `End` | Switch tabs cleanly per WAI-ARIA Tabs Pattern. |
| Dialogs / Drawers / Popovers | `Esc` | Dismiss overlay and restore focus to exact trigger button. |
| PhantomSim Canvas | Accessible Node/Link Directory | Complete keyboard-accessible alternative to canvas drag-and-drop (select node/edge, edit config, inject/clear faults, start/pause simulation via keyboard alone — satisfying WCAG 2.2 SC 2.5.7 Dragging Movements!). |

---

## 5. Semantic HTML, ARIA & Screen-Reader Architecture

- **Document Landmarks**: Exactly one `<header>` (top utility bar), one `<nav aria-label="Primary navigation">` (sidebar/mobile nav), one `<main id="main-content">` (unique `<h1>` per page), and optional `<aside>` for inspectors.
- **Live Regions**:
  - Critical failures & form submission errors: `role="alert"` (`aria-live="assertive"`).
  - Real-time anomaly notification toasts & agent status changes: `role="status"` (`aria-live="polite"`).
  - Live-updating numeric KPI ticks (`18.4 ms` changing every 1s–5s): **DO NOT** set `aria-live` on ticking gauges (prevents screen-reader speech flooding!).
- **Data Visualizations**: Every Recharts panel provides `<figure aria-label="...">` summarizing metric, unit, min/max/avg, and window, plus a keyboard-accessible **`View Data Table`** toggle exposing exact tabular data to assistive technologies.
- **Accessible Dialogs & Drawers**: Built on Radix UI primitives (`shadcn/ui`) guaranteeing `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, background `inert` / focus trap, and deterministic focus return.

---

## 6. Forms, Validation, Touch Targets & Reduced Motion

- **Form Accessibility (SC 3.3.1, 3.3.2, 3.3.3)**: Every input uses an explicit visible `<label>` (never placeholder-only labels), displays expected format hints (`e.g., 1.1.1.1 or example.com`), marks invalid fields with `aria-invalid="true"`, binds clear human-readable recovery messages via `aria-describedby`, and focuses the first invalid field upon submit failure.
- **Target Size (WCAG 2.2 SC 2.5.8)**:
  - Desktop compact controls: minimum `28×28px` (exceeds WCAG 2.2 `24×24px` AA floor) with `>= 4px` spacing.
  - Mobile/Tablet (`< 1024px`) touch targets: **`>= 44×44px`** across all primary buttons, drawer closes, tabs, filter triggers, and bottom-nav items.
- **Reduced Motion (SC 2.3.3)**: Respects both OS `@media (prefers-reduced-motion: reduce)` and user Settings preference (`FR-031`), disabling live status pulse rings, skeleton shimmer movement, React Flow dashed-edge flow animations, and drawer slide choreography (switching to instant/opacity fades).
