# NetPhantom — Phantom Glass Performance & Accessibility Review

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-07` |
| **Status** | Pre-Implementation Risk & Compliance Review (**NOT YET RUNTIME-VERIFIED**) |
| **Targets** | WCAG 2.2 Level AA (`NFR-015`), 60 FPS Interaction, Zero Initial Bundle Bloat (`NFR-001`), Embarko Static Hosting |
| **Date** | `2026-12-22` |

---

## 1. GPU Compositing & Rendering Performance Analysis

Translucent `backdrop-filter: blur()` and WebGL2 canvases can quickly ruin an engineering tool if unconstrained. Phantom Glass enforces strict quantitative rendering budgets:

### 1.1 `backdrop-filter` Layer Budget
| Metric | Unconstrained Glassmorphism (Anti-Pattern) | NetPhantom Phantom Glass Budget | Enforcement Mechanism |
| :--- | :--- | :--- | :--- |
| **Simultaneous `backdrop-filter` layers per viewport** | 15–40 cards + nested tooltips | **`<= 4` simultaneous layers** (e.g., Sticky Header `L1` + 1 Inspector Drawer `L2` + 1 Modal/Toast `L3`) | `GlassSurface` defaults `Panel` to `"solid"`; dev-mode warning forbids nested glass-on-glass |
| **Animated `backdrop-filter` radius** | Animating `blur(0px -> 24px)` on hover/open | **STRICTLY FORBIDDEN** (triggers full texture reallocation every frame) | Animate only `opacity` and `transform` (`translate3d` / `scale`) on GPU compositor |
| **Scrollable Data Tables & Charts** | Blurred translucent table rows | **0 `backdrop-filter` layers inside scrolling tables or Recharts plot wells** | Keeps table scrolling locked at 60 FPS even with 100+ rows on integrated laptop GPUs |
| **Mobile (`< 768px`) GPU Policy** | Full `26px` blur across scrolling cards | **Level 1 (`10px` cap) on sticky header & bottom bar ONLY**; scrolling cards remain solid `--bg-surface`; bottom sheets use `16px` cap or solid fallback | Protects mobile Safari/Chrome frame times & battery life |

### 1.2 Production Bundle Size Impact Modeling (Compared Against Milestone 3.6 Baseline)

| Asset Chunk | Current M3.5/3.6 Measured (Gzip) | Proposed Phantom Glass CSS + Native UI (Gzip) | Proposed Phase 5 2D React Flow (Lazy Chunk) | Proposed Optional 3D R3F/Three (Lazy Chunk) | Loaded on `/login` & `/`? |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `index.css` | `31.05 kB` | `+~1.5 kB` (`32.6 kB`) | `+~3.0 kB` (lazy) | `0 kB` | Yes (`+1.5 kB`) |
| `index.js` | `64.70 kB` | `+~4.0 kB` (`68.7 kB` — `GlassSurface`, `SpotlightCard`, 4 extracted Phase 2 primitives) | `0 kB` | `0 kB` | Yes (`+4.0 kB`) |
| `react-vendor.js` | `83.68 kB` | Unchanged | Unchanged | Unchanged | Yes |
| `radix-vendor.js` | `44.92 kB` | Unchanged | Unchanged | Unchanged | Yes |
| `charts-vendor.js` | `123.54 kB` | Unchanged (candidate for route-lazy split) | Unchanged | Unchanged | Only chart routes |
| `topology-2d-vendor.js` (`@xyflow/react`) | *Not installed* | `0 kB` | `~55–65 kB` | `0 kB` | **NO** (lazy on `/sim`, `/ai`) |
| `spatial-3d-vendor.js` (`three`, `@react-three/fiber` v9, tree-shaken `drei`) | *Not installed* | `0 kB` | `0 kB` | `~175–235 kB` | **NO** (loaded ONLY when user explicitly clicks `3D Spatial`!) |

**Key Finding**: Core Phantom Glass (`Tokens` + `GlassSurface` + `SpotlightCard` + 4 missing Phase 2 primitives) adds **`< 6 kB` gzip** to the initial bundle (zero third-party React Bits animation packages!). Heavy 3D packages (`~175–235 kB` gzip) stay **100% isolated behind dynamic `import()`** so initial First Contentful Paint / LCP on Embarko static hosting experiences **zero regression**.

### 1.3 Backend / Embarko 256 MB Memory Impact
- **Zero backend memory impact**: Phantom Glass and optional 3D Spatial visualization run 100% client-side in the browser and consume existing REST/HTTP-polling DTOs (`TopologyGraphDTO` aligns directly with PostgreSQL `simulation_nodes` & `simulation_links`). Embarko's 256 MB backend runtime (`OPT-DEC-01`–`05`) is completely unaffected.

---

## 2. WCAG 2.2 Level AA Accessibility Review & Mitigations

> [!IMPORTANT]
> **Honest Compliance Posture**: Contrast math and structural safeguards below are verified at design-review time. Runtime browser `axe-core` scans, keyboard-only traversal, 200% zoom reflow, and NVDA/VoiceOver checks MUST pass during implementation before claiming live WCAG 2.2 AA compliance.

| WCAG 2.2 Criterion | Potential Risk Introduced by Glass / 3D | Mandatory Phantom Glass Safeguard |
| :--- | :--- | :--- |
| **SC 1.4.3 Contrast (Minimum >= 4.5:1)** | Translucent `9.5%` white glass (`Level 3`) sliding over bright accents lowers `--text-muted` (`#7C8FA9`) to `~3.8–4.3:1`. | Dark composite alpha anchor (`0.78–0.84`) + mandatory token rule promoting secondary/helper text inside `glass-l2`/`glass-l3` to `--text-secondary` (`#A3B3C9`, **`>= 5.6:1` worst-case**). |
| **SC 1.4.11 Non-Text Contrast (>= 3.0:1)** | Faint glass hairline borders (`rgba(148,163,184,0.14)`) do not meet `3.0:1` for interactive inputs/controls. | Glass specular hairlines are reserved strictly for non-interactive container framing; ALL interactive inputs, selects, checkboxes, and buttons retain opaque `--border-input` (`#566E96`, `3.53:1`) and `--border-focus` (`#60A5FA`, `7.17:1`). |
| **SC 1.4.1 Use of Color** | 3D LED bars and glowing link pulses risk communicating health via color alone. | Every 3D/2D degraded or faulted node/link pairs color with distinct **geometry/pattern + icon markers** (solid vs. dashed vs. broken gap + `AlertTriangle` / `X` / `HelpCircle` billboards + Inspector text labels). |
| **SC 2.3.3 Animation from Interactions** | Spotlight glow, drawer transitions, and 3D packet movement can trigger vestibular discomfort. | Respects BOTH `@media (prefers-reduced-motion: reduce)` and persisted user `reduced_motion` setting: freezes 3D packets to static directional chevrons, disables pointer spotlight tracking, snaps camera presets instantly, and reduces CSS transitions to `0.01ms`. |
| **Reduced Transparency & Forced Colors** | Users with low vision or Windows High Contrast Mode cannot read translucent surfaces. | Automatic CSS cascade (`@media (prefers-reduced-transparency: reduce), (forced-colors: active)`) plus an explicit **Settings → Preferences → Solid Surfaces** toggle cleanly strips `backdrop-filter` and restores solid Milestone 3.5 tokens (`#0A0F1A`, `#0E1525`, `#141D31`). |
| **SC 2.4.11 Focus Not Obscured** | Floating Glass L1 HUD toolbars over PhantomSim could cover keyboard-focused elements. | Preserve `scroll-padding-top: 96px` / `scroll-padding-bottom: 72px`; HUD overlays dock strictly along non-overlapping outer margins with keyboard focus order preceding canvas. |
| **SC 2.5.7 Dragging Movements & 3D Keyboard Access** | WebGL `<canvas>` elements are opaque black boxes to screen readers and keyboard-only users. | 1) 2D **React Flow** (`nodesFocusable`, `edgesFocusable`, arrow-key movement) remains the default primary editor.<br>2) Both 2D and 3D views share the **Accessible Node & Link Directory** (complete keyboard/screen-reader table listing every node, link, health state, RTT, loss, and fault action!).<br>3) `<canvas>` receives `role="img"` + descriptive `aria-label` summarizing topology counts and active anomalies while interactive controls live in semantic DOM overlays. |
| **SC 2.5.8 Target Size (>= 24×24 desktop / >= 44×44 mobile)** | Compact floating 3D camera pills on small screens. | Desktop HUD icon buttons `>= 32×32px` with `>= 4px` gaps; all touch-viewport controls `>= 44×44px`; 3D mode omitted on `< 768px` phones in favor of touch-native List + Bottom Sheet. |
