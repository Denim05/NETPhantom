# NetPhantom — Component Library & Interaction Specification

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-06` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Version** | `1.0.0` |
| **Workflow Stage** | Step 4 — Interaction Design & Step 5 — Component System |
| **Implementation Baseline** | shadcn/ui (Radix UI primitives) + Tailwind CSS 4 + Lucide React + Recharts |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `NFR-014`–`NFR-017`, `SEC-007`, `03_DESIGN_TOKENS.md`, `16_ACCESSIBILITY_GUIDELINES.md` |

---

## 1. Global Interaction Patterns & State Feedback

| Pattern | Standard Behavior |
| :--- | :--- |
| **Form Validation** | Validate inline on blur after first edit and on submit; show explicit field-level error text (`#F87171` + `AlertCircle` icon) linked via `aria-describedby`; never clear valid fields on server `422` validation error. |
| **Success Feedback** | Non-destructive actions (saved filter, copied CLI command, injected fault, updated preference) trigger a subtle bottom-right toast (`3.5s` auto-dismiss, pausable on hover/focus) or inline `Check` confirmation (`1.5s`). Destructive/security actions (token revocation) require explicit Dialog confirmation first. |
| **Optimistic vs. Pessimistic Updates** | UI preference toggles and anomaly status labels update optimistically with rollback on error. Security mutations (agent enrollment, token revocation), fault injection, and RCA runs use pessimistic inline loading spinners (`aria-busy="true"`) until server confirmation. |
| **Loading Discipline** | Show layout-matched skeletons (`--bg-hover` subtle shimmer, static under reduced motion) on initial route fetch; on background telemetry polling ticks, update numeric figures in-place with `tabular-nums`—NEVER flash skeletons during live refreshes. |

---

## 2. Reusable Component Catalog (All 22 Primitives)

Every component below defines all 7 mandatory engineering attributes: **(1) Purpose, (2) Variants, (3) Sizes, (4) States, (5) Interaction Behavior, (6) Accessibility, (7) Responsive Behavior**.

### 2.1 Buttons
1. **Purpose**: Trigger primary, secondary, or destructive actions with unambiguous visual hierarchy.
2. **Variants**: `primary` (`#2563EB` fill, `#FFFFFF` text), `secondary` (`--bg-elevated` fill, `1px solid --border-default`), `outline` (transparent, `1px solid --border-input`), `ghost` (transparent, `--bg-hover` on hover), `destructive` (`#DC2626` fill, `#FFFFFF` text), `violet-action` (`#6D28D9` fill, reserved strictly for PhantomSim / PhantomAI specific triggers).
3. **Sizes**: `sm` (`28px` height desktop, `px-2.5`, `12px`), `md` (default `36px` height, `px-3.5`, `13px`), `lg` (`44px` height, `px-5`, `14px`).
4. **States**: `default`, `hover` (`#1D4ED8` for primary), `active` (`scale-[0.99]`), `focus-visible` (`2px solid #60A5FA` offset `2px`), `loading` (replaces leading icon with `Loader2` spinner, locks width, sets `disabled`), `disabled` (`opacity-50`, `cursor-not-allowed`, `--text-disabled`).
5. **Interaction**: Single-click activates; prevents double-submission while `loading`.
6. **Accessibility**: Native `<button type="button|submit">`, `aria-busy` during async loading, contrast `>= 4.83:1` on all solid variants.
7. **Responsive**: On `< 640px`, primary form/modal buttons expand to `min-h-[44px]` (`w-full` in dialogs/bottom sheets); toolbar buttons use `min-h-[44px]` hit areas.

### 2.2 Icon Buttons
1. **Purpose**: Compact icon-only triggers (sidebar collapse, copy IP/token, close drawer, table row actions).
2. **Variants**: `ghost` (default), `outline`, `destructive-ghost`.
3. **Sizes**: `sm` (`28×28px` desktop), `md` (`36×36px` desktop), `touch` (`44×44px` mobile/tablet).
4. **States**: `default`, `hover` (`--bg-hover`), `focus-visible` (`2px #60A5FA`), `disabled`.
5. **Interaction**: Displays a `Tooltip` on hover/keyboard focus (`300ms` delay) clarifying the icon action.
6. **Accessibility**: Mandatory `aria-label` (never icon-only without label); `aria-expanded` / `aria-pressed` when toggling UI state.
7. **Responsive**: Automatically switches to `44×44px` minimum hit target on touch breakpoints (`< 1024px`).

### 2.3 Inputs (Text, Password, Numeric)
1. **Purpose**: Capture structured operator text, emails, hostnames/IPs, PRNG seeds, and numeric fault parameters.
2. **Variants**: `default` (`Inter`), `mono` (`JetBrains Mono` for IPs, domains, seeds, latency ms), `password` (with show/hide `Eye` icon button), `with-unit` (right-aligned non-editable unit suffix e.g., `ms`, `%`, `Mbps`).
3. **Sizes**: `sm` (`32px`), `md` (`36px` desktop / `44px` mobile).
4. **States**: `default` (`--bg-inset`, `1px solid --border-input #566E96`), `hover`, `focus` (`border: #60A5FA`, `box-shadow: 0 0 0 2px rgba(96,165,250,0.25)`), `invalid` (`border: #EF4444` + error helper), `read-only` (`--bg-surface`), `disabled`.
5. **Interaction**: Supports Enter submit; numeric inputs reject invalid non-numeric chars and clamp/validate against API bounds (`interval 2–60s`, `loss 0–100%`).
6. **Accessibility**: Explicit `<label htmlFor>`, `aria-invalid="true"`, `aria-describedby` linking hint and error text.
7. **Responsive**: Full-width (`100%`) inside mobile forms; `font-size: 16px` on iOS mobile inputs to prevent browser auto-zoom.

### 2.4 Search Fields
1. **Purpose**: Instant client/server filtering in Device Center, Diagnostic History, PhantomDetect, and PhantomSim node palettes.
2. **Variants**: `inline-toolbar` (fixed `240px–320px` desktop), `full-width`.
3. **Sizes**: `sm` (`32px`), `md` (`36px` desktop / `44px` mobile).
4. **States**: `empty`, `typing` (shows `X` clear button), `searching` (trailing spinner for server debounced `250ms` query), `focus`.
5. **Interaction**: Debounced `250ms` for API queries; `/` keyboard shortcut focuses page search when no input is focused; `Esc` clears or blurs.
6. **Accessibility**: `role="searchbox"`, `aria-label`, clear button labeled `"Clear search"`.
7. **Responsive**: Expands to full width on `< 768px` stacked above filter pills.

### 2.5 Selects & Comboboxes
1. **Purpose**: Single selection from bounded lists (device selector, simulation preset, fault type, sensitivity profile, timezone).
2. **Variants**: `standard` (Radix Select), `searchable` (Combobox for > 10 devices/scenarios), `with-provenance` (shows `REAL` / `SIM` dot + badge per option).
3. **Sizes**: `sm` (`32px`), `md` (`36px` desktop / `44px` mobile).
4. **States**: `closed`, `open` (`--bg-elevated`, `--shadow-popover`), `selected`, `disabled`, `invalid`.
5. **Interaction**: Arrow keys navigate, Enter selects, Esc closes, type-ahead jumps to item.
6. **Accessibility**: Radix ARIA listbox/option roles, `aria-expanded`, checked indicator uses `Check` icon (not color alone).
7. **Responsive**: On `< 640px`, long option lists (> 6 items) may open in a native-feeling bottom sheet drawer for thumb ergonomics.

### 2.6 Tabs
1. **Purpose**: Switch logically partitioned views without full page reload (e.g., `Real Local Agents` vs `Virtual Simulation Nodes` in Device Center; `Overview` / `Faults` / `Timeline` in PhantomSim inspector).
2. **Variants**: `underline` (GitHub/Linear crisp `2px` bottom Electric Blue indicator), `segmented` (`--bg-inset` pill track for mutually exclusive environment/window toggles).
3. **Sizes**: `sm` (`32px`), `md` (`38px`).
4. **States**: `inactive` (`--text-secondary`), `hover` (`--text-primary`), `active` (`--text-primary` + indicator), `disabled` (with lock icon in Demo Sandbox where applicable).
5. **Interaction**: Clicking switches content immediately; keyboard Left/Right arrows move focus cleanly across tabs.
6. **Accessibility**: `role="tablist"`, `role="tab"`, `aria-selected`, `role="tabpanel"`, `aria-controls`.
7. **Responsive**: Horizontally scrollable tab strip with edge fade (never causing page overflow) or compact 2-tab equal grid on mobile.

### 2.7 Badges (Status, Provenance & Epistemic Tiers)
1. **Purpose**: High-signal, compact classification tags carrying explicit meaning (never decorative fluff).
2. **Variants**:
   - **Provenance**: `real-agent` (Emerald + `Radio`), `simulated` (Violet + `FlaskConical`), `demo-sandbox` (Amber + `ShieldCheck`).
   - **Severity**: `critical` (Red + `OctagonAlert`), `high` (Amber/Orange + `AlertTriangle`), `medium` (Blue + `Info`), `low` (Slate + `MinusCircle`).
   - **Epistemic (PhantomAI)**: `observed-fact`, `ml-finding`, `rule-conclusion`, `ai-explanation`, `unverified-rec`.
   - **Technical Code**: `rcode` (`JetBrains Mono` uppercase: `NOERROR`, `SERVFAIL`, `TIMEOUT`).
3. **Sizes**: `xs` (`20px` height, `11px`), `sm` (`24px` height, `12px`).
4. **States**: Static display (default) or interactive removable filter pill (`X` button).
5. **Interaction**: Non-interactive unless explicitly styled as a filter chip or drill-down link.
6. **Accessibility**: All badges exceed `8.7:1` fg/bg contrast and pair icon + explicit text label (never color alone).
7. **Responsive**: `whitespace-nowrap`, wraps gracefully inside flex rows (`flex-wrap gap-1.5`).

### 2.8 Status Indicators
1. **Purpose**: Communicate live operational liveness (`ONLINE`, `DEGRADED`, `OFFLINE`, `RUNNING`, `PAUSED`, `WARMING_UP`, `UNAVAILABLE`).
2. **Variants**: `dot-with-label` (`8px` colored geometric indicator: solid circle `ONLINE`, hollow ring `OFFLINE`, triangle/bar `DEGRADED`, `X` `FAILED` + text label), `banner-strip` (full-width subtle callout for offline agent or deterministic AI mode).
3. **Sizes**: `inline` (`12px–13px`), `header-chip` (`28px` pill).
4. **States**: `healthy`, `degraded`, `critical`, `offline`, `unavailable`, `warming-up`.
5. **Interaction**: Optional click/hover reveals timestamp tooltip (`Last heartbeat 4s ago`).
6. **Accessibility**: Always uses text label + distinct shape/icon; live dot animation disabled under `prefers-reduced-motion`.
7. **Responsive**: Label always visible; timestamp secondary metadata hides into tooltip on `< 640px`.

### 2.9 Tooltips
1. **Purpose**: Clarify technical jargon, icon-only controls, exact UTC timestamps, and confidence sub-factor formulas.
2. **Variants**: `standard` (max `260px` width, `--bg-elevated`, `1px solid --border-default`), `metric-detail` (monospace key/value pairs).
3. **Sizes**: Auto-height (`px-2.5 py-1.5`, `12px`).
4. **States**: `hidden`, `open` (`300ms` hover delay, immediate on keyboard focus, `Esc` dismisses).
5. **Interaction**: Hoverable content (WCAG 1.4.13); never hides critical error messages or mandatory actions inside a hover-only tooltip.
6. **Accessibility**: Radix Tooltip (`role="tooltip"`, `aria-describedby`).
7. **Responsive**: On touch devices, critical explanations use a tappable `Info` popover instead of hover-only tooltips.

### 2.10 Dropdowns & Action Menus
1. **Purpose**: Group secondary contextual actions (row actions: Inspect, Trace, Revoke Token, Export Markdown/JSON; user menu).
2. **Variants**: `action-menu`, `multi-select-filter` (with checkboxes).
3. **Sizes**: `min-w-[180px]` to `240px`, item height `34px` desktop / `44px` mobile.
4. **States**: `default`, `highlighted` (`--bg-hover`), `destructive-item` (`#FCA5A5`), `disabled`.
5. **Interaction**: Click trigger opens; Arrow keys navigate; Enter executes; click outside or `Esc` closes and restores focus to trigger.
6. **Accessibility**: Radix DropdownMenu (`role="menu"`, `role="menuitem"`, focus restoration).
7. **Responsive**: Collision-aware positioning (`sideOffset=6`, viewport padding `8px`) so menus never clip off-screen on `360px`.

### 2.11 Dialogs (Modals)
1. **Purpose**: Focused high-stakes workflows requiring full attention (Agent Enrollment & One-Time Token display, Revoke Confirmation, Export Report Preview, Custom Topology Save).
2. **Variants**: `standard` (`max-w-[520px]`), `wide` (`max-w-[720px]` for report preview), `destructive-confirm` (`max-w-[440px]`).
3. **Sizes**: Fluid up to max-width, `max-h-[85vh]` with internal scrollable body and sticky header/footer.
4. **States**: `open` (`rgba(3,6,14,0.72)` scrim + subtle `backdrop-blur-[2px]`), `submitting`, `closed`.
5. **Interaction**: Traps focus inside dialog; `Esc` closes (except during active irreversible submit or unacknowledged one-time token warning unless explicitly cancelled).
6. **Accessibility**: `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby`, returns focus to invoking element on close.
7. **Responsive**: `w-[calc(100vw-24px)]` on `360px–639px`; footer buttons stack cleanly at `44px` height.

### 2.12 Drawers & Bottom Sheets
1. **Purpose**: Inspect contextual entity details without losing the underlying table or topology view (Device Detail Inspector, PhantomAI Chat Drawer, Mobile Navigation Drawer, Mobile PhantomSim Fault Sheet).
2. **Variants**: `right-sheet` (desktop `420px–520px` width), `left-nav` (`280px` mobile menu), `bottom-sheet` (mobile `< 768px`, `max-h-[85vh]` with drag handle and explicit Close button).
3. **Sizes**: Fixed desktop panel widths; full-width mobile bottom sheet.
4. **States**: `closed`, `open`, `loading-content`.
5. **Interaction**: Sticky header with close `X` (`44×44px` mobile); `Esc` or scrim click dismisses; preserves underlying page scroll position.
6. **Accessibility**: Focus trap, `aria-modal="true"`, explicit close button (never swipe-only dismissal on mobile!).
7. **Responsive**: Right-hand drawers automatically transform into bottom sheets on `< 768px`.

### 2.13 Toasts (Notifications)
1. **Purpose**: Non-blocking confirmation or transient error alerts (`Token revoked`, `Fault injected: DNS Timeout`, `Switched to HTTP Polling Sync`).
2. **Variants**: `info`, `success`, `warning`, `error`.
3. **Sizes**: `max-w-[380px]`, compact single or two-line body + optional 1-word action (`View`, `Retry`) + dismiss `X`.
4. **States**: `entering`, `visible` (`3.5s` info/success; `6s` or sticky for critical error), `paused-on-hover`, `dismissed`.
5. **Interaction**: Max 3 stacked toasts; hovering or focusing pauses auto-dismiss timer.
6. **Accessibility**: `role="status"` (`aria-live="polite"`) for info/success; `role="alert"` (`aria-live="assertive"`) for critical errors.
7. **Responsive**: Bottom-right on desktop (`24px` inset); top-center below header on mobile (`12px` inset, full width minus `24px`) so it never covers the bottom nav bar.

### 2.14 Data Tables
1. **Purpose**: High-density, scannable operational lists (Devices, Network Interfaces, DNS Checks, Anomalies, Diagnostic History, Audit Logs).
2. **Variants**: `standard`, `selectable` (row checkboxes for incident comparison), `expandable-row` (inline evidence preview).
3. **Sizes**: `comfortable` (`44px` row height, default) and `compact` (`36px` row height, persisted preference `FR-031`).
4. **States**: `loading` (skeleton rows), `populated`, `row-hover` (`--bg-hover`), `row-selected` (`#112240` tint + left blue border), `empty` (inline empty state).
5. **Interaction**: Sticky table header (`--bg-surface`), sortable columns (clear `ArrowUpDown` / `ArrowUp` / `ArrowDown` icon), right-aligned monospace numeric columns (`tabular-nums`), clicking a row opens its detail drawer or target route.
6. **Accessibility**: Semantic `<table><thead><tbody><th scope="col">`, `aria-sort="ascending|descending|none"`, keyboard focusable interactive rows.
7. **Responsive**: On `< 768px`, tables either adapt to **structured mobile record cards** (key/value stacked layout for History, Devices, Anomalies) OR prioritize 3 core columns with tap-to-open Detail Drawer—**never causing page-level horizontal scroll**.

### 2.15 Pagination
1. **Purpose**: Navigate multi-page server datasets (Diagnostic History, Anomalies, Audit Logs).
2. **Variants**: `numbered-bar` (`Showing 1–20 of 142 · Rows per page [20 v] · < Prev | 1 2 3 | Next >`).
3. **Sizes**: `36px` desktop / `44px` mobile touch buttons.
4. **States**: `first-page` (Prev disabled), `middle`, `last-page` (Next disabled), `loading`.
5. **Interaction**: Updates URL query params (`?page=2&limit=20`) so links and browser Back button preserve state.
6. **Accessibility**: `<nav aria-label="Pagination">`, `aria-current="page"` on active page button.
7. **Responsive**: Collapses page numbers on `< 640px` to `Page 2 of 8` between `44×44px` Prev/Next buttons.

### 2.16 Metric Displays (KPI Readouts)
1. **Purpose**: Surface exact single-value operational telemetry with provenance, unit, delta/baseline context, and freshness timestamp.
2. **Variants**: `kpi-tile` (compact panel inside a 1px-bordered horizontal strip or grid), `inline-stat` (label + mono value inside drawers).
3. **Sizes**: `sm` (`18px` mono value), `md` (`24px` mono value).
4. **States**: `healthy`, `degraded` (amber delta/badge), `critical` (red delta/badge), `stale/offline` (muted value + `Stale · 2m ago` chip), `unavailable` (`—` + explanation tooltip), `loading` (skeleton bar).
5. **Interaction**: Clicking a KPI tile with a linked drill-down (e.g., `Active Incidents`) navigates directly to the filtered target module.
6. **Accessibility**: Concise semantic grouping (`<dl>` or structured region with `aria-label`), never relying solely on red/green text for status.
7. **Responsive**: Horizontal multi-stat strips stack cleanly into 2-column grids on `360px–639px` (or 1-column when wide strings exist).

### 2.17 Charts (Recharts Contract)
1. **Purpose**: Reveal latency percentiles, packet loss bursts, jitter stability, throughput, and incident frequency over time.
2. **Variants**: `line-timeseries` (latency/jitter), `area-bar-loss` (packet loss % & failures), `multi-percentile-band` (`p50`/`p95`/`p99`), `horizontal-bar` (top root causes, feature deviation σ).
3. **Sizes**: Standard panel height `240px–280px` desktop, `200px` mobile; ResponsiveContainer `width="100%"`.
4. **States**: `live-updating` (smooth in-place append), `empty` (`No data recorded in selected window`), `gap-break` (`connectNulls={false}` showing real offline gaps), `loading`.
5. **Interaction**: Interactive legend toggles series visibility; hover/tap activates dark elevated crosshair tooltip with exact timestamp, unit, and series values; optional baseline reference line (`strokeDasharray="4 4"`).
6. **Accessibility**: Every chart wraps inside `<figure>` with visible title + unit + window subtitle, `aria-label` summary, AND a `View as Table` toggle (or accessible data summary) for screen readers.
7. **Responsive**: Reduces X-axis tick density on `< 640px` (4 ticks max), wraps legend below plot, disables hover-only clipping via constrained tooltip bounds.

### 2.18 Filters (Facet Bar)
1. **Purpose**: Narrow incidents, anomalies, and devices cleanly across multiple attributes without clutter.
2. **Variants**: `inline-bar` (Search + `Source` + `Severity` + `Status` + `Category` dropdown pills + `Clear all` button).
3. **Sizes**: `32px–36px` filter chips desktop / `44px` mobile.
4. **States**: `default`, `active-filter` (`#112240` tint + `#3B82F6` border + count badge), `removable`.
5. **Interaction**: Syncs filter state to URL query string; changing any filter resets pagination to page 1.
6. **Accessibility**: Grouped in `<section aria-label="Filters">`; active filter count announced cleanly.
7. **Responsive**: On `< 768px`, shows Search + single `Filters (N)` button opening a clean Bottom Sheet with all facets and `Apply` / `Reset` actions.

### 2.19 Date & Time-Range Controls
1. **Purpose**: Control telemetry and analytics observation windows synchronously (`FR-006`).
2. **Variants**: `preset-segmented` (`15m` | `1h` | `6h` | `24h` | `7d`), `date-range-popover` (start/end date-time inputs for Diagnostic History & Analytics).
3. **Sizes**: `32px` desktop / `40px–44px` mobile.
4. **States**: `active-preset`, `custom-range`, `invalid-range` (`End time must be after start time`).
5. **Interaction**: Displays active timezone suffix (`UTC` or operator local TZ from Settings `FR-031`).
6. **Accessibility**: Radio/segmented group semantics; clear keyboard date entry (never mouse-only calendar picker!).
7. **Responsive**: Collapses segmented presets into a compact Select dropdown (`Window: Last 1h v`) on `< 640px`.

### 2.20 Empty States
1. **Purpose**: Turn zero-data situations into clear, honest, actionable next steps—never blank panels or fake placeholder numbers.
2. **Variants**: `setup-required` (Local Monitor with no agent connected), `no-matches` (filtered table returns 0 rows + `Reset Filters` button), `healthy-zero` (`No open anomalies detected in the last 1h`), `sandbox-locked` (Demo mode explanation on operator-only views).
3. **Sizes**: Centered inside panel (`py-8 px-4`, `max-w-[440px]`).
4. **States**: Static informative display with at most 1 primary CTA and 1 secondary link.
5. **Interaction**: Action button directly opens the relevant workflow (e.g., `Enroll Local Agent`, `Open PhantomSim`, `Clear Filters`).
6. **Accessibility**: Semantic heading + descriptive paragraph + clear button label.
7. **Responsive**: Single-column centered layout with comfortable padding at `360px`.

### 2.21 Loading Skeletons
1. **Purpose**: Communicate initial data loading while preserving exact spatial layout (zero Cumulative Layout Shift).
2. **Variants**: `kpi-skeleton`, `table-rows-skeleton`, `chart-skeleton`, `detail-drawer-skeleton`.
3. **Sizes**: Exact pixel dimensions of target components.
4. **States**: Subtle pulse (`opacity 0.45 ↔ 0.75`, `1.6s`) on `--bg-hover`, completely static under `prefers-reduced-motion`.
5. **Interaction**: Non-interactive (`pointer-events-none`).
6. **Accessibility**: Parent container sets `aria-busy="true"` and `sr-only` status text (`Loading telemetry...`).
7. **Responsive**: Mirrors responsive grid column collapse identically.

### 2.22 Error States
1. **Purpose**: Communicate API failures, timeouts, permission denials (`403`), or probe unavailability calmly with concrete recovery actions.
2. **Variants**: `inline-banner` (non-blocking warning inside a panel, e.g., `Deterministic Mode` or `ICMP Unavailable`), `panel-error` (failed fetch with `Retry` button + copyable `request_id`), `permission-gate` (`403` Demo Sandbox notice with `Operator Login` link).
3. **Sizes**: Compact banner (`min-h-[40px]`) or panel-centered recovery card.
4. **States**: `retryable` (shows `Retry`), `non-retryable` (explains constraint clearly).
5. **Interaction**: `Retry` triggers clean TanStack Query refetch; never leaks raw stack traces (`NFR-013`).
6. **Accessibility**: `role="alert"` for blocking errors; `role="status"` for non-blocking degraded notices; paired icon + text.
7. **Responsive**: Action buttons wrap neatly beneath message text on `< 640px` (`min-h-[44px]`).
