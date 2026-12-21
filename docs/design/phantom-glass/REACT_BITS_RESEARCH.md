# NetPhantom — React Bits Component Library Research & Adoption Assessment

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-05` |
| **Source Researched** | React Bits Official Site (`https://www.reactbits.dev/`, `https://www.reactbits.dev/get-started/introduction`, GitHub `DavidHDev/react-bits`) |
| **Research Date** | `2026-12-22` |
| **Status** | Stage B Research Assessment (**ZERO REACT BITS CODE OR PEER DEPS INSTALLED**) |

---

## 1. Library Architecture, Distribution & Licensing Verification

Based on official React Bits documentation (`reactbits.dev/get-started/introduction`):
- **Distribution Model**: Source-code ownership model (like `shadcn/ui`) — installed individually via `npx shadcn@latest add @react-bits/<Component>-TS-TW` or manual copy-paste into project components. There is **no monolithic `react-bits` npm runtime dependency**.
- **Stack Compatibility**: Provides **TypeScript + Tailwind CSS (`-TS-TW`)** variants compatible with React 19 + Vite + Tailwind CSS 4.
- **Licensing (CRITICAL LEGAL CHECK)**:
  - **Free Tier**: Licensed under **MIT + Commons Clause**. Allows free integration, modification, and deployment in personal, open-source, competition (Embarko Student Challenge), and commercial SaaS applications like NetPhantom. Prohibits reselling or redistributing the components themselves as a standalone UI kit/template library.
  - **Pro Tier (`pro.reactbits.dev`)**: Commercial paid blocks — **explicitly out of scope** for NetPhantom.
- **Peer Dependency Footprint Warning**: Individual React Bits components pull heavy peer dependencies (`ogl`, `gsap`, `motion`/`framer-motion`, or `three`). Adopting multiple React Bits effects with mismatched animation engines (`gsap` + `ogl` + `framer-motion` simultaneously) would bloat the Vite bundle and conflict with our strict CSS-token & reduced-motion discipline.

---

## 2. Candidate Component Evaluation Matrix

Every candidate component was evaluated against **7 mandatory engineering dimensions** (Source, Intended Use, License, Dependencies, Accessibility, GPU/Bundle Performance Cost, and Native vs. Adopt Verdict):

| # | Component & Source | Intended NetPhantom Use | License | Peer Dependencies | Accessibility Implications | Performance Cost | Verdict & Rationale |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **`SpotlightCard`**<br>`reactbits.dev/components/spotlight-card` | Subtle electric-blue/violet pointer light catch on `/login` entry cards and PhantomSim preset picker cards | MIT + Commons Clause | **None** (pure React + CSS radial-gradient) | Decorative only (`pointer-events: none` overlay); must respect `prefers-reduced-motion` and never obscure text contrast | **Negligible** (~1 kB, CSS variable update on mousemove) | **BUILD NATIVE (Inspired by React Bits)** — ~45 LOC native Tailwind/CSS component (`ui/spotlight-card.tsx`) gives exact token alignment (`--glass-spotlight-tint`), automatic touch-device disable, and zero external license boilerplate. |
| **2** | **`GlassSurface`**<br>`reactbits.dev/components/glass-surface` | Optical frosted/refractive glass container | MIT + Commons Clause | Uses SVG `<feDisplacementMap>` chromatic refraction filter (Chromium-heavy; inconsistent in Firefox/Safari) | Complex SVG refraction filters distort underlying text/borders if misconfigured and ignore `prefers-reduced-transparency` unless wrapped | **Moderate–High** (SVG displacement filter causes heavy GPU rasterization on resize/scroll) | **BUILD NATIVE (`ui/glass-surface.tsx`)** — Standard CSS `backdrop-filter: blur(12|18|26px) saturate(125%)` with our 3 calibrated Phantom Glass tokens + `@supports` & `prefers-reduced-transparency` fallbacks is vastly faster, cross-browser reliable, and WCAG-provable. |
| **3** | **`DotGrid`**<br>`reactbits.dev/backgrounds/dot-grid` | Subtle architectural background grid on `/login` or empty workspace | MIT + Commons Clause | **`gsap`** (`~25–30 kB` gzip) + HTML5 Canvas spring physics loop | Spring-repulsion jelly physics distracts neurodivergent/vestibular-sensitive users (WCAG 2.3.3); unnecessary on operational NOC tools | **High** (continuous `requestAnimationFrame` canvas physics + GSAP bundle) | **REJECT — PRESERVE NATIVE `.bg-topology-dots`** — NetPhantom already ships a zero-JS, zero-GPU-loop static CSS dot matrix (`.bg-topology-dots`) in `tokens.css`. Never add jelly cursor physics to a cybersecurity platform. |
| **4** | **`Aurora`**<br>`reactbits.dev/backgrounds/aurora` | Ambient deep-midnight atmospheric glow behind `/login` hero gate only | MIT + Commons Clause | **`ogl`** (WebGL shader library, `~15 kB` gzip) | Continuous shifting WebGL aurora must pause completely under `prefers-reduced-motion` and stay `<= 8%` luminance | **Moderate** (persistent WebGL shader context on `/login`) | **BUILD NATIVE STATIC CSS GRADIENT** — Our 2-layer static CSS `--bg-ambient-field` (`6–8%` deep electric-blue/violet radial gradient) delivers calm midnight atmosphere at **0 kB JS, 0 WebGL contexts, and 0% idle GPU**. |
| **5** | **`Particles`**<br>`reactbits.dev/backgrounds/particles` | Background constellation effect | MIT + Commons Clause | **`ogl`** (WebGL) | Decorative floating dots resemble generic AI landing pages and compete visually with real network topology nodes! | **Moderate–High** (continuous WebGL render loop) | **REJECT** — Violates our core principle (*"Every network visualization must represent real application data"*). Reserve particles strictly for real `activeLoadMbps` link traffic inside the data-driven 3D Spatial Viewport! |
| **6** | **`ElectricBorder`**<br>`reactbits.dev/animations/electric-border` | Highlighting active faults or cards | MIT + Commons Clause | SVG turbulence filter + continuous `requestAnimationFrame` / CSS animation | Flashing crackling borders risk WCAG 2.3.1 (flashing/seizure caution) and look like a gaming/crypto template rather than Linear/Cloudflare | **High** (per-frame SVG filter repaint) | **REJECT** — Contradicts commercial cybersecurity credibility. Use crisp `2px` semantic provenance rails + calm severity borders instead. |
| **7** | **`CountUp`**<br>`reactbits.dev/text-animations/count-up` | Smooth initial roll-in for static summary counts (e.g., Analytics 7-day incident totals) | MIT + Commons Clause | **`motion` / `framer-motion`** (`~35 kB` gzip) | Must NEVER be used on live-polling 1s–5s telemetry (`latencyMs`, `packetLossPct`) or screen readers (`aria-live`); must jump instantly under `prefers-reduced-motion` | **Unjustified if pulling `framer-motion`** just for one counter | **NATIVE LIGHTWEIGHT HOOK (Optional, Static Totals Only)** — If ever desired for initial Analytics totals, a 25-line `requestAnimationFrame` hook respecting `prefers-reduced-motion` costs `0.4 kB` vs. `35 kB` for `framer-motion`; keep live telemetry crisp instant `tabular-nums` updates. |
| **8** | **`DecryptedText`**<br>`reactbits.dev/text-animations/decrypted-text` | Hacker-style glyph scramble on headings or text | MIT + Commons Clause | `motion` or pure React intervals | **Severe A11y hazard**: Screen readers read scrambled garbage unless ARIA-duplicated; slows operator scannability; reads as sci-fi gimmick | Low–Moderate (interval re-renders) | **REJECT** — Explicitly conflicts with our SRE voice & calm forensic brand identity (`02_BRAND_IDENTITY.md`). |
| **9** | **`AnimatedList` / `ClickSpark`**<br>`reactbits.dev/components/animated-list` | List item entrance / click particles | MIT + Commons Clause | `motion` (`~35 kB` gzip) / Canvas | Click sparks add visual clutter to enterprise controls; list animations must never delay keyboard navigation | Moderate | **REJECT `ClickSpark`; USE NATIVE CSS TRANSITIONS FOR LISTS** — Standard `--motion-surface` (`200ms`) CSS transitions handle discrete list arrivals cleanly at `0 kB` extra JS. |

---

## 3. Summary Engineering Verdict on React Bits

1. **Disciplined Outcome**: Out of 9 evaluated React Bits patterns, **0 external peer libraries (`gsap`, `ogl`, `framer-motion`) are needed** for Phantom Glass!
2. **Design Patterns Adopted Natively (`0 kB` Third-Party Bloat)**:
   - **Pointer-tracked specular rim highlight** (inspired by `SpotlightCard`) → built natively in `ui/spotlight-card.tsx` using pure CSS custom properties (`--spot-x`, `--spot-y`), automatically disabled on touchscreens and `prefers-reduced-motion`.
   - **Layered translucent optical depth** (inspired by `GlassSurface`) → built natively in `ui/glass-surface.tsx` using calibrated `backdrop-filter` Levels 1–3 with dark WCAG alpha anchors and `@supports` / `prefers-reduced-transparency` solid fallbacks.
3. **Why This Wins**: We achieve the crisp, tactile polish that makes React Bits admired while saving **~75–100 kB gzip** of overlapping animation engines, avoiding MIT+Commons Clause sub-licensing edge cases, and keeping 100% WCAG 2.2 AA & 60 FPS control in our own TypeScript/CSS tokens.
