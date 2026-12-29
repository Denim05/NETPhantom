# NetPhantom — Phase 6.4 Accessibility & Epistemic Clarity Specification
## WCAG 2.2 Level AA · Keyboard-First Spatial Parity · Spatial Bottom-Sheet Accessibility

- **Document ID:** `NP-P64-10` *(Revised for WCAG 2.2 Level AA)*
- **Compliance Target:** **WCAG 2.2 Level AA** (matching `docs/design/16_ACCESSIBILITY_GUIDELINES.md`) across all 8 primary modules, all 8 3D spatial environments, CSS 3D non-WebGL fallbacks, modals, charts, and mobile spatial bottom sheets.
- **Verification Honesty Boundary:** Design-time color contrast ratios (`>= 4.5:1` text, `>= 3.0:1` UI/focus) are mathematically verified in `16_ACCESSIBILITY_GUIDELINES.md`. **Runtime WCAG 2.2 Level AA conformance is NOT claimed yet** and requires passing automated `axe-core` scans, keyboard traversal, and screen-reader checks in Milestone 6.4.5.

---

## 1. Testable WCAG 2.2 Level AA Criteria

| Accessibility Area | WCAG 2.2 Criterion | Testable Phase 6.4 Requirement |
| :--- | :--- | :--- |
| **Keyboard Navigation** | SC 2.1.1, 2.1.2, 2.4.3 | All 8 routes, camera presets (`1–4`, `R`), inspector toggles (`I`), dialogs, and node/monolith/hop selectors are 100% operable via keyboard (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Esc`, `Arrow` keys) with zero keyboard traps and logical visual focus order. |
| **Focus Visibility & Not Obscured** | SC 2.4.7, 2.4.11, 2.4.13 | Every interactive element renders `:focus-visible { outline: 2px solid #60A5FA; outline-offset: 2px; }` (`7.17:1` contrast). Scrollable HUD/table containers apply `scroll-padding-top: 96px` and `scroll-padding-bottom: 72px` so focused elements are never hidden behind sticky top bars or mobile bottom sheets. |
| **Target Sizing** | SC 2.5.8 (AA), Mobile UX | Minimum interactive hit area `>= 24×24px` on desktop and **`>= 44×44px`** on mobile (`<768px`) for all camera pills, bottom-sheet snap controls, pagination buttons, and nav items. |
| **Dragging Movements Alternative** | SC 2.5.7 (AA) | Orbit camera drag, Edit Mode node drag, and Spatial Bottom Sheet vertical drag ALL have 1-click/keyboard button alternatives (`CAM-01..04` / `Overview` presets, coordinate nudge/inspector inputs, and explicit `Peek / Half / Expanded` snap buttons). |
| **Screen-Reader Parity** | SC 1.1.1, 4.1.2, 4.1.3 | WebGL `<Canvas>` carries `aria-hidden="true"`. Every 3D scene renders a paired keyboard-navigable semantic DOM roster (`role="button"`, `aria-pressed`, descriptive `aria-label` with device, provenance, status, and anomaly summary). Orbit gauges expose `role="meter"` (`aria-valuenow`, `aria-valuetext`); errors use `role="alert"`; status/loading uses `role="status"`. |
| **Contrast & Non-Color Encoding** | SC 1.4.1, 1.4.3, 1.4.11 | Text contrast `>= 4.5:1` (`#F1F5F9` on `#0E1525` = `16.63:1`); UI borders/controls `>= 3.0:1`. Status/provenance/severity NEVER rely on color alone — paired with explicit text labels and distinct technical SVG icons. Dense tables & Tier 1 evidence sit strictly on solid `#0E1525` Plane 3 wells. |
| **Reduced Motion & Reduced Transparency** | `prefers-reduced-motion`, `prefers-reduced-transparency` | `prefers-reduced-motion: reduce` keeps the 3D WebGL scene mounted, static, and directly manipulable (`frameloop="demand"`, 1-frame camera snaps, zero LED/conduit pulse, static loading fills) — it **never** forces a WebGL-capable user into CSS fallback. `prefers-reduced-transparency: reduce` overrides all Glass L1/L2/L3 tiers to opaque `#0E1525` / `#141D31` with `#2A3A57` borders. |
| **Spatial Bottom-Sheet Accessibility** | SC 2.1.1, 2.5.7, 4.1.2 | Mobile Spatial Glass Bottom Sheet exposes `role="region"` (or `role="dialog"` when `expanded`), `aria-label`, `aria-expanded`, keyboard-accessible `Peek / Half / Expanded` snap buttons (`>= 44×44px`), `Esc` to collapse from `expanded`, and restores focus cleanly when dismissed. |

---

## 2. Print & Epistemic Clarity

- **Print Stylesheet (`UX-DEC-03`):** `@media print` hides WebGL canvases and `.no-print` spatial nav chrome while rendering clean light-mode Tier 1–5 incident dossiers and evidence tables.
- **Epistemic Clarity:**
  - **Tier 1 (`OBSERVED FACT`):** Solid `#0E1525` table, `tabular-nums`, exact UTC timestamps.
  - **Evidence-Strength Score (`ADR-031`):** Explicit text *"Uncalibrated Evidence-Strength Score — Not a Probability"* + `role="meter"`.
  - **Tier 4 (`AI-GENERATED EXPLANATION`):** Explicit `GEMINI_GROUNDED` vs. `DETERMINISTIC_FALLBACK` badge.
  - **Tier 5 (`UNVERIFIED RECOMMENDATION`):** Mandatory read-only safety disclaimer.
