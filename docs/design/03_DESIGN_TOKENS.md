# NetPhantom — Complete Design Tokens Specification

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-03` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Version** | `1.0.0` |
| **Implementation Target** | Tailwind CSS 4 (`@theme` CSS Custom Properties) + shadcn/ui variable mapping |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `DEC-008`, `NFR-014`, `NFR-015`, `NFR-016`, `NFR-017` |

---

## 1. Color Token Architecture (Mathematically Verified for WCAG 2.2 AA)

Every foreground/background and interactive border contrast ratio below was computed directly using the WCAG 2.2 relative luminance formula (`(L1 + 0.05) / (L2 + 0.05)`).

### 1.1 Surfaces & Borders

| Token | Hex | Role | Contrast / Usage Rule |
| :--- | :--- | :--- | :--- |
| `--bg-app` | `#060911` | Primary application canvas background | Deepest midnight obsidian layer |
| `--bg-sidebar` | `#0A0F1A` | Left navigation rail & mobile drawer | Separated by `1px solid var(--border-subtle)` |
| `--bg-surface` | `#0E1525` | Primary content panels, data tables, chart frames | Default flat operational container |
| `--bg-elevated` | `#141D31` | Modals, slide-over drawers, tooltips, popovers, dropdowns | Separated by `1px solid var(--border-default)` |
| `--bg-hover` | `#1B2740` | Interactive row/button hover & active list highlight | Supports all text tokens at `>= 4.51:1` |
| `--bg-inset` | `#090E1A` | Code blocks, CLI command copy boxes, chart plot wells, input fields | Subtle recessed surface |
| `--border-subtle` | `#1E2A42` | Panel frames, section dividers, table horizontal rules | Non-interactive structural delimiter |
| `--border-default` | `#2A3A57` | Elevated menus, secondary button outlines, active panel highlight | Medium structural contrast |
| `--border-input` | `#566E96` | Text inputs, selects, checkboxes, interactive control outlines | **`3.53:1` on `--bg-surface` / `3.25:1` on `--bg-elevated` (Passes WCAG 2.2 1.4.11 >= 3.0:1)** |
| `--border-focus` | `#60A5FA` | Keyboard focus ring (`2px solid`, `2px offset`) | **`7.17:1` on `--bg-surface` / `7.83:1` on `--bg-app`** |

### 1.2 Typography Text Tokens

| Token | Hex | Contrast on `--bg-app` | Contrast on `--bg-surface` | Contrast on `--bg-hover` | WCAG 2.2 Status |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `--text-primary` | `#F1F5F9` | `18.17:1` | `16.63:1` | `13.59:1` | Pass AAA |
| `--text-secondary` | `#A3B3C9` | `9.34:1` | `8.54:1` | `6.98:1` | Pass AA / AAA |
| `--text-muted` | `#7C8FA9` | `6.03:1` | `5.52:1` | `4.51:1` | Pass AA (All Surfaces) |
| `--text-disabled` | `#586982` | `3.56:1` | `3.26:1` | `2.66:1` | Exempt (Disabled controls only; never for readable hints) |
| `--text-on-accent` | `#FFFFFF` | — | `5.17:1` on `--accent-primary` | `6.70:1` on `--accent-primary-hover` | Pass AA |

### 1.3 Brand Accents & Semantic Status Tokens

| Category | Fill / Border Token | Text / Foreground Token | Tinted Surface Token | Verified Contrast |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Action (Electric Blue)** | `--accent-primary: #2563EB`<br>`--accent-primary-hover: #1D4ED8` | `--accent-blue-text: #60A5FA`<br>`--text-on-accent: #FFFFFF` | `--accent-blue-tint: #112240` | `#FFFFFF` on `#2563EB` = `5.17:1`<br>`#60A5FA` on `--bg-surface` = `7.17:1`<br>`#93C5FD` on `#112240` = `8.78:1` |
| **Secondary / Sim / AI (Violet)** | `--accent-violet: #6D28D9`<br>`--accent-violet-border: #8B5CF6` | `--accent-violet-text: #A78BFA`<br>`--accent-violet-pill: #C4B5FD` | `--accent-violet-tint: #22173D` | `#FFFFFF` on `#6D28D9` = `7.10:1`<br>`#C4B5FD` on `#22173D` = `9.04:1` |
| **Success / Healthy** | `--status-success: #10B981` | `--status-success-text: #34D399`<br>`--status-success-pill: #6EE7B7` | `--status-success-tint: #0B2922` | `#34D399` on `--bg-surface` = `9.48:1`<br>`#6EE7B7` on `#0B2922` = `10.17:1` |
| **Warning / Degraded** | `--status-warning: #F59E0B` | `--status-warning-text: #FBBF24`<br>`--status-warning-pill: #FCD34D` | `--status-warning-tint: #2D210B` | `#FBBF24` on `--bg-surface` = `10.91:1`<br>`#FCD34D` on `#2D210B` = `10.92:1` |
| **Critical / Outage / Danger** | `--status-critical: #DC2626`<br>`--status-critical-hover: #B91C1C`<br>`--status-critical-border: #EF4444` | `--status-critical-text: #F87171`<br>`--status-critical-pill: #FCA5A5` | `--status-critical-tint: #341319` | `#FFFFFF` on `#DC2626` = `4.83:1`<br>`#FCA5A5` on `#341319` = `8.83:1` |
| **Information** | `--status-info: #0284C7` | `--status-info-text: #38BDF8`<br>`--status-info-pill: #93C5FD` | `--status-info-tint: #112240` | `#38BDF8` on `--bg-surface` = `8.50:1`<br>`#93C5FD` on `#112240` = `8.78:1` |
| **Neutral / Offline / Unavailable** | `--status-neutral-border: #566E96` | `--status-neutral-text: #CBD5E1` | `--status-neutral-tint: #1B2538` | `#CBD5E1` on `#1B2538` = `10.34:1`<br>`#566E96` on `--bg-surface` = `3.53:1` |

### 1.4 Provenance & Epistemic Tier Token Mapping

| Semantic Label | Background | Text | Border | Icon |
| :--- | :--- | :--- | :--- | :--- |
| **`REAL AGENT`** | `#0B2922` | `#6EE7B7` | `#10B981` | `Radio` |
| **`SIMULATED`** | `#22173D` | `#C4B5FD` | `#8B5CF6` | `FlaskConical` |
| **`DEMO SANDBOX`** | `#2D210B` | `#FCD34D` | `#D97706` | `ShieldCheck` |
| **Tier 1: Observed Fact** | `#112240` | `#93C5FD` | `#3B82F6` | `Database` |
| **Tier 2: ML Finding** | `#0F2933` | `#67E8F9` | `#06B6D4` | `Radar` |
| **Tier 3: Deterministic Rule** | `#0B2922` | `#6EE7B7` | `#10B981` | `Scale` |
| **Tier 4: AI Explanation (Gemini)** | `#22173D` | `#C4B5FD` | `#8B5CF6` | `Sparkles` |
| **Tier 5: Unverified Recommendation** | `#2D210B` | `#FCD34D` | `#D97706` | `ClipboardCheck` |

### 1.5 Data Visualization Palette (Color-Blind Aware + High Contrast)
| Series | Token | Hex | Contrast on `--bg-surface` | Dash / Marker Pairing |
| :--- | :--- | :--- | :---: | :--- |
| Series 1 (Primary Latency / RX) | `--chart-1` | `#60A5FA` (Blue) | `7.17:1` | Solid line `2px` |
| Series 2 (p95 / Simulated / Secondary) | `--chart-2` | `#A78BFA` (Violet) | `6.69:1` | Dashed `4 3` |
| Series 3 (Gateway / TX / Healthy) | `--chart-3` | `#2DD4BF` (Teal) | `9.79:1` | Solid `1.75px` |
| Series 4 (Jitter / Warning Threshold) | `--chart-4` | `#FBBF24` (Amber) | `10.91:1` | Dotted `2 3` |
| Series 5 (Packet Loss / Failures) | `--chart-5` | `#FB7185` (Rose) | `6.77:1` | Solid + circle point markers |
| Gridlines | `--chart-grid` | `#1E2A42` | Subtle | `1px dashed 3 3` |

---

## 2. Typography Tokens (`DEC-008`)

```css
:root {
  --font-display: 'Space Grotesk', system-ui, sans-serif;
  --font-sans: 'Inter', system-ui, -apple-system, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
}
```

| Style Token | Family | Size | Weight | Line Height | Tracking | Usage |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `type-page-title` | `Space Grotesk` | `22px` (`1.375rem`) | `600` | `28px` (`1.27`) | `-0.02em` | Top-level screen title (`H1`) |
| `type-section-title` | `Space Grotesk` | `16px` (`1rem`) | `600` | `22px` (`1.375`) | `-0.015em` | Panel & drawer headings (`H2`) |
| `type-card-title` | `Inter` | `14px` (`0.875rem`) | `600` | `20px` (`1.43`) | `-0.005em` | Card headers, chart titles (`H3`) |
| `type-body` | `Inter` | `14px` (`0.875rem`) | `400` | `20px` (`1.43`) | `0` | Prose, AI explanations, checklists |
| `type-body-sm` | `Inter` | `13px` (`0.8125rem`) | `400` | `18px` (`1.38`) | `0` | Table cells, filter bars, secondary copy |
| `type-label` | `Inter` | `12px` (`0.75rem`) | `500` | `16px` (`1.33`) | `+0.01em` | Form labels, table column headers, tabs |
| `type-micro` | `Inter` | `11px` (`0.6875rem`) | `600` | `14px` (`1.27`) | `+0.04em` | Uppercase provenance & severity badges |
| `type-kpi-lg` | `JetBrains Mono` | `24px` (`1.5rem`) | `600` | `28px` (`1.17`) | `-0.02em` | Primary KPI figure (`tabular-nums`) |
| `type-kpi-md` | `JetBrains Mono` | `18px` (`1.125rem`) | `600` | `24px` (`1.33`) | `-0.015em` | Secondary metric readout (`tabular-nums`) |
| `type-mono-data` | `JetBrains Mono` | `13px` (`0.8125rem`) | `400` | `18px` (`1.38`) | `0` | IPs, hostnames, numeric table cells (`tabular-nums`) |
| `type-mono-sm` | `JetBrains Mono` | `12px` (`0.75rem`) | `400` | `16px` (`1.33`) | `0` | Timestamps, axis ticks, DNS RCODEs, node keys |

---

## 3. Layout, 4px Spacing Scale, Elevation & Motion

### 3.1 4px Base Spacing Scale
| Token | Value | Primary Application |
| :--- | :---: | :--- |
| `--space-1` | `4px` | Icon-to-label gap in badges, tight stacked micro-metadata |
| `--space-2` | `8px` | Button icon gap, inline badge spacing, compact table vertical cell padding |
| `--space-3` | `12px` | Form label-to-input stack, compact card padding, comfortable table vertical padding |
| `--space-4` | `16px` | Standard panel padding, mobile page gutter, grid gap between cards/panels |
| `--space-5` | `20px` | Elevated modal/drawer internal padding |
| `--space-6` | `24px` | Desktop page gutter, vertical gap between major page sections |
| `--space-8` | `32px` | Empty-state vertical breathing room |

### 3.2 Shell & Grid Dimensions
| Structural Region | Dimension | Behavior |
| :--- | :--- | :--- |
| **Demo Sandbox Banner** (when active) | Height `32px` (desktop), `auto` min `36px` (mobile) | Full-width pinned above header; amber tint `#2D210B` |
| **Top Utility Header** | Height `52px` (desktop), `56px` (mobile) | Sticky top (`z-30`), `1px solid --border-subtle` bottom border |
| **Desktop Sidebar (Expanded)** | Width `232px` (`>= 1280px`) | Fixed left rail (`--bg-sidebar`), collapsible to `64px` |
| **Tablet / Compact Sidebar** | Width `64px` icon rail (`1024px–1279px`) | Expandable overlay or toggle; tooltips on hover/focus |
| **Mobile Navigation** | Slide-over drawer `280px` + 4-item bottom quick bar (`56px`) | `< 1024px` (`360px`–`1023px`) |
| **Max Content Width** | `1440px` (standard dashboards & settings); `100%` fluid (PhantomSim canvas & wide trace tables) | Centered with `24px` desktop / `16px` mobile gutters |
| **Grid System** | 12-column CSS Grid (`gap: 16px` desktop, `12px` mobile) | Collapses cleanly to 4-col (`768px`) and 1-col (`360px–767px`) |
| **Table Row Density** | Compact: `36px` height (`8px 12px` cell padding)<br>Comfortable (default): `44px` height (`10px 14px` cell padding) | Operator toggle persisted in `users.preferences` (`FR-031`) |

### 3.3 Radii, Controlled Shadows & Motion
- **Radii**: `--radius-sm: 4px` (badges, code tags), `--radius-md: 6px` (buttons, inputs, table containers), `--radius-lg: 8px` (panels/cards), `--radius-xl: 10px` (dialogs/drawers).
- **Shadows** (restrained — never bright neon outer glows):
  - `--shadow-none`: `none` (default for all inline panels/cards).
  - `--shadow-popover`: `0 8px 24px -4px rgba(0, 0, 0, 0.55), 0 0 0 1px #2A3A57`.
  - `--shadow-modal`: `0 20px 48px -12px rgba(0, 0, 0, 0.72), 0 0 0 1px #2A3A57`.
- **Motion**:
  - `--duration-fast: 120ms` (hover, focus, toggle), `--duration-base: 180ms` (drawer/modal enter, tab switch), `--easing-standard: cubic-bezier(0.2, 0, 0, 1)`.
  - **`@media (prefers-reduced-motion: reduce)`** and user Settings toggle (`FR-031`): sets all transitions/animations to `0.01ms` and disables live dashed-edge flow motion in React Flow.
