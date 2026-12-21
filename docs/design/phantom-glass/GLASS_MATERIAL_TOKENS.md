# NetPhantom — Phantom Glass Material & Motion Token Specification

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-02` |
| **Status** | Design Review Proposal (**NOT YET APPLIED TO `tokens.css`**) |
| **Target File (If Approved)** | `frontend/src/styles/tokens.css` (Additive extension over Milestone 3.5 baseline) |
| **Date** | `2026-12-22` |
| **Traceability** | `03_DESIGN_TOKENS.md`, `16_ACCESSIBILITY_GUIDELINES.md`, `DEC-008`, `UX-DEC-01`, `UX-DEC-03` |

---

## 1. Three-Tier Glass Material System

Each glass level satisfies the mandated optical transparency and blur bands while **compositing a dark midnight-slate base scrim underneath the white specular tint**. Without this dark alpha anchor, raw `3%–12%` white glass over bright chart traces or 3D nodes fails WCAG 2.2 AA contrast.

### 1.1 Canonical Material Matrix

| Material Tier | Blur Range (Canonical) | White Specular Veil | Dark Base Anchor (Composite) | Border / Top Edge Highlight | Shadow Depth | Approved Surfaces |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Level 1 (`--glass-l1`)**<br>*Architectural Chrome* | `10–14px`<br>(**`12px`**) | **`4%`** (`rgba(255, 255, 255, 0.04)`) | `rgba(10, 15, 26, 0.78)` | `1px solid rgba(148, 163, 184, 0.14)`<br>Top hairline: `inset 0 1px 0 rgba(255, 255, 255, 0.07)` | `0 4px 16px -4px rgba(2, 6, 16, 0.42)` | Sticky top utility bar, sidebar rail backdrop, PhantomSim HUD toolbars, Overview environment zone headers, PhantomTrace path cards |
| **Level 2 (`--glass-l2`)**<br>*Interactive & Inspector* | `16–22px`<br>(**`18px`**) | **`6.5%`** (`rgba(255, 255, 255, 0.065)`) | `rgba(14, 21, 37, 0.80)` | `1px solid rgba(148, 163, 184, 0.20)`<br>Top hairline: `inset 0 1px 0 rgba(255, 255, 255, 0.11)` | `0 12px 32px -8px rgba(2, 6, 16, 0.58)` | Login / Demo entry cards, Slide-Over Detail Drawers, PhantomAI Verdict & Confidence cards, PhantomDetect Explainability panel, 3D Spatial Inspector HUD |
| **Level 3 (`--glass-l3`)**<br>*Modal & Command Focus* | `24–30px`<br>(**`26px`**) | **`9.5%`** (`rgba(255, 255, 255, 0.095)`) | `rgba(18, 27, 46, 0.84)` | `1px solid rgba(148, 163, 184, 0.26)`<br>Top hairline: `inset 0 1px 0 rgba(255, 255, 255, 0.16)` | `0 24px 56px -12px rgba(0, 0, 0, 0.76), 0 0 0 1px rgba(42, 58, 87, 0.75)` | Enrollment & Revoke Dialogs, Export Report Preview Modal, Dropdown Menus, Select Popovers, Tooltips, Notification Popover, Toasts |

### 1.2 Proposed CSS Custom Properties (`@theme` Additive Block)

```css
/* PROPOSED — DO NOT MERGE UNTIL PHANTOM GLASS APPROVAL (UX-DEC-04 / ADR-020) */
:root {
  /* --- Ambient Canvas Light Field (Layer 0) --- */
  --bg-ambient-field:
    radial-gradient(60% 45% at 12% 0%, rgba(37, 99, 235, 0.08) 0%, transparent 70%),
    radial-gradient(50% 40% at 88% 4%, rgba(124, 58, 237, 0.06) 0%, transparent 72%),
    var(--bg-app);

  /* --- Glass Level 1: 10–14px blur, 3–5% white tint --- */
  --glass-l1-blur: 12px;
  --glass-l1-bg: linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.045) 0%,
      rgba(255, 255, 255, 0.03) 100%
    ),
    rgba(10, 15, 26, 0.78);
  --glass-l1-border: rgba(148, 163, 184, 0.14);
  --glass-l1-specular: inset 0 1px 0 rgba(255, 255, 255, 0.07);
  --glass-l1-shadow: 0 4px 16px -4px rgba(2, 6, 16, 0.42);
  --glass-l1-fallback: #0A0F1A; /* Existing --bg-sidebar */

  /* --- Glass Level 2: 16–22px blur, 5–8% white tint --- */
  --glass-l2-blur: 18px;
  --glass-l2-bg: linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.075) 0%,
      rgba(255, 255, 255, 0.05) 100%
    ),
    rgba(14, 21, 37, 0.80);
  --glass-l2-border: rgba(148, 163, 184, 0.20);
  --glass-l2-specular: inset 0 1px 0 rgba(255, 255, 255, 0.11);
  --glass-l2-shadow: 0 12px 32px -8px rgba(2, 6, 16, 0.58);
  --glass-l2-fallback: #0E1525; /* Existing --bg-surface */

  /* --- Glass Level 3: 24–30px blur, 8–12% white tint --- */
  --glass-l3-blur: 26px;
  --glass-l3-bg: linear-gradient(
      180deg,
      rgba(255, 255, 255, 0.11) 0%,
      rgba(255, 255, 255, 0.08) 100%
    ),
    rgba(18, 27, 46, 0.84);
  --glass-l3-border: rgba(148, 163, 184, 0.26);
  --glass-l3-specular: inset 0 1px 0 rgba(255, 255, 255, 0.16);
  --glass-l3-shadow: 0 24px 56px -12px rgba(0, 0, 0, 0.76);
  --glass-l3-fallback: #141D31; /* Existing --bg-elevated */

  /* --- Optical Provenance Top Sheen (Non-Blending Edge Reflections) --- */
  --glass-sheen-real: linear-gradient(90deg, rgba(16, 185, 129, 0.90) 0%, rgba(52, 211, 153, 0.25) 100%);
  --glass-sheen-simulated: linear-gradient(90deg, rgba(139, 92, 246, 0.90) 0%, rgba(167, 139, 250, 0.25) 100%);
  --glass-sheen-demo: linear-gradient(90deg, rgba(217, 119, 6, 0.90) 0%, rgba(252, 211, 77, 0.25) 100%);
  --glass-spotlight-tint: rgba(96, 165, 250, 0.09);

  /* --- Extended Optical / Spatial Palette (Strictly Compatible with Phase 2 Tokens) --- */
  --optical-cyan-edge: #22D3EE;    /* Active healthy spatial data flow pulse */
  --optical-blue-core: #3B82F6;    /* Selected node rim & focus aura */
  --optical-violet-ai: #A78BFA;    /* Simulated / Tier 4 AI specular edge */
  --optical-grid-line: rgba(86, 110, 150, 0.16); /* 2D/3D spatial reference grid */
  --optical-scrim: rgba(3, 6, 14, 0.68);
}
```

---

## 2. Worst-Case WCAG 2.2 Contrast Proof Across All 3 Glass Tiers

Because a translucent surface can slide over a lighter underlying visual (e.g., an active `#60A5FA` chart curve or a `#2563EB` button), we compute the **worst-case composited background luminance** when each glass layer sits directly over `#2563EB` (brightest UI accent fill) vs. normal `#060911` canvas:

| Glass Tier | Normal Composite Over `#060911` | Worst-Case Over `#2563EB` | `--text-primary` (`#F1F5F9`) Worst-Case | `--text-secondary` (`#A3B3C9`) Worst-Case | `--text-muted` (`#7C8FA9`) Normal / Worst | Verdict |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Level 1** (`0.78` dark + `0.04` white) | `#121824` | `#192746` | **`13.9:1`** (AAA) | **`7.1:1`** (AAA) | `5.3:1` / `4.6:1` (AA) | **Pass AA+** |
| **Level 2** (`0.80` dark + `0.065` white) | `#1A2233` | `#202E4C` | **`12.4:1`** (AAA) | **`6.3:1`** (AA+) | `4.8:1` / `4.1:1`* | **Pass AA** (*use `--text-secondary` on Level 2/3 over active 3D canvas) |
| **Level 3** (`0.84` dark + `0.095` white) | `#242D3E` | `#283651` | **`11.0:1`** (AAA) | **`5.6:1`** (AA+) | `4.3:1`* / `3.8:1`* | **Rule**: On Level 3 modals/popovers, helper labels MUST use `--text-secondary` (`#A3B3C9`, `>= 5.6:1`), reserving `--text-muted` strictly for opaque surfaces! |

> [!TIP]
> **Critical Contrast Engineering Finding**: Notice that raising white glass opacity to `9.5%` on Level 3 pushes `--text-muted` (`#7C8FA9`) slightly under `4.5:1` (`4.3:1`). Therefore, Phantom Glass mandates a **token pairing rule**: inside `glass-l2` and `glass-l3` containers, muted/secondary copy promotes automatically to `#A3B3C9` (`--text-secondary`, `>= 5.6:1` even over bright accents), guaranteeing **zero WCAG 2.2 SC 1.4.3 regressions**!

---

## 3. Mandatory Fallback Cascade (`@supports`, Accessibility & Print)

```css
/* Canonical glass utility contract (PROPOSED) */
.glass-l1 {
  background: var(--glass-l1-fallback);
  border: 1px solid var(--border-subtle);
}

@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
  .glass-l1 {
    background: var(--glass-l1-bg);
    border-color: var(--glass-l1-border);
    box-shadow: var(--glass-l1-specular), var(--glass-l1-shadow);
    backdrop-filter: blur(var(--glass-l1-blur)) saturate(125%);
    -webkit-backdrop-filter: blur(var(--glass-l1-blur)) saturate(125%);
  }
}

/* Automatic fallback for users requesting opaque surfaces or high-contrast OS modes */
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  .glass-l1,
  .glass-l2,
  .glass-l3 {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  .glass-l1 { background: var(--glass-l1-fallback) !important; }
  .glass-l2 { background: var(--glass-l2-fallback) !important; }
  .glass-l3 { background: var(--glass-l3-fallback) !important; }
}

/* Explicit operator toggle in Settings -> Preferences (stored alongside reduced_motion) */
html.solid-surfaces .glass-l1,
html.solid-surfaces .glass-l2,
html.solid-surfaces .glass-l3 {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

/* UX-DEC-03 Print Protection: Glass ALWAYS collapses to crisp ink-on-paper */
@media print {
  .glass-l1, .glass-l2, .glass-l3 {
    background: #FFFFFF !important;
    backdrop-filter: none !important;
    box-shadow: none !important;
    border-color: #CBD5E1 !important;
  }
}
```

---

## 4. Typography & Spacing Preservation (`DEC-008`, `UX-DEC-01`)

Phantom Glass preserves **100%** of the approved Phase 2 typography and 4px layout grid without modification:
- **Headings / Brand**: `Space Grotesk` (weights 500, 600, 700, self-hosted WOFF2).
- **Interface Copy**: `Inter` (weights 400, 500, 600, self-hosted WOFF2).
- **Telemetry / Technical Data**: `JetBrains Mono` (weights 400, 500, 600, `tabular-nums`, self-hosted WOFF2).
- **Spacing Foundation**: `4px` base unit (`--space-1` through `--space-8`), `232px` / `64px` sidebar, `52px` / `56px` utility bar, `32px` Demo Sandbox rail, `1440px` max content measure (`100%` fluid on PhantomSim).
- **Border Radii**: `--radius-sm: 4px`, `--radius-md: 6px`, `--radius-lg: 8px`, `--radius-xl: 10px` (refined `+2px` to `12px` permitted ONLY on `glass-l3` floating modals and Login hero panels so specular corners feel optically milled without turning into bubbly consumer cards).

---

## 5. Animation & Motion Token System

| Token | Value | Purpose | Reduced-Motion Behavior |
| :--- | :--- | :--- | :--- |
| `--motion-micro` | `120ms cubic-bezier(0.2, 0, 0, 1)` | Button hover, focus ring, tab pill slide, specular rim fade | `0.01ms` |
| `--motion-surface` | `200ms cubic-bezier(0.16, 1, 0.3, 1)` | Glass drawer slide-over, modal scale-fade (`0.985 → 1`), popover enter | Instant opacity swap |
| `--motion-evidence` | `420ms cubic-bezier(0.2, 0, 0, 1)` | `[EV-#]` citation cross-highlight flash in PhantomAI Tier 1 table | Static 1px blue border highlight |
| `--motion-flow-nominal` | `2400ms linear infinite` | Healthy topology edge / 3D traffic pulse speed (scales inversely with utilization/delay) | Static directional chevron markers |
| `--motion-flow-degraded` | `4200ms linear infinite` | Congested / lagging link motion (visibly slower/heavier packet traversal!) | Static amber/red dashed + chevron markers |
| `--motion-spring-camera` | `damping: 0.08` (Three.js OrbitControls) | Smooth damped 3D camera orbit & focus-on-node transition (`500ms` ease-out) | Instant camera snap to target preset |

### 5.1 Prohibited Motion Anti-Patterns
- **NO** continuous looping blur animation (animating `backdrop-filter: blur(...)` triggers full GPU repaint every frame and destroys battery/FPS!).
- **NO** scrambling/decrypting text animations on live metrics, IP addresses, or error messages (breaks rapid SRE scanning and screen readers).
- **NO** parallax scrolling or tilt-3D distortion on data tables or operational cards.
