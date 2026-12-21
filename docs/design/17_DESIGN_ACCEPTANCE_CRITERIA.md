# NetPhantom — Phase 2 Design Audit & Acceptance Criteria

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-17` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Workflow Stage** | Step 7 — Professional Design Audit & Phase 2 Exit Gate |
| **Version** | `1.0.0` |
| **Status** | Approved Phase 2 Baseline (`2026-12-21`, Commit `1f0561d`) |
| **Date** | `2026-12-21` |
| **Traceability** | `01_DESIGN_PHILOSOPHY.md`–`16_ACCESSIBILITY_GUIDELINES.md`, `AC-001`, `AC-015`, `AC-022` |

---

## 1. Step 7 — Formal Design Audit & Revisions Made

Before submitting Phase 2 for human review, the design system and all 10 module specifications were audited across **13 professional product design dimensions**. Concrete weaknesses uncovered during the audit and the exact design revisions applied are documented below.

### 1.1 Audit Findings & Revisions Applied

| # | Audit Dimension | Initial Weakness / Risk Identified | Revision Applied in Phase 2 Specs | Status |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Color Contrast (Non-Text Borders)** | Initial interactive border `#475D82` calculated at only `2.74:1` on `--bg-surface` (`#0E1525`), failing WCAG 2.2 SC 1.4.11 (`>= 3.0:1`). | Introduced dedicated `--border-input: #566E96` (`3.53:1` on main / `3.25:1` on elevated) and upgraded neutral badge border to `#566E96` (`03_DESIGN_TOKENS.md`, `16_ACCESSIBILITY_GUIDELINES.md`). | **Resolved (Math Verified)** |
| **2** | **Button Hover Contrast Trap** | Using lighter `#3B82F6` on hover with `#FFFFFF` text drops contrast to `3.68:1` (fails AA). | Locked primary button fill to `#2563EB` (`5.17:1`) and darkened hover state to `#1D4ED8` (`6.70:1`) (`03_DESIGN_TOKENS.md`, `06_COMPONENT_SPECIFICATION.md`). | **Resolved (Math Verified)** |
| **3** | **Card Soup / Visual Density** | Early Overview & Local Monitor drafts used 4 separate floating KPI cards per row, creating redundant borders and wasted vertical space. | Refactored KPI blocks into unified single-container **4-metric horizontal strips separated by `1px` vertical hairlines**, matching Linear/Grafana precision (`07_DASHBOARD_DESIGN.md`, `08_LOCAL_MONITOR_DESIGN.md`). | **Resolved** |
| **4** | **Sticky Chrome Obscuring Focus** | Sticky `52px` header + `32px` Demo Sandbox banner + `56px` mobile bottom bar could cover focused rows/inputs during keyboard Tabbing (violating WCAG 2.2 SC 2.4.11). | Mandated `scroll-padding-top: 96px` and `scroll-padding-bottom: 72px` on scrollable containers (`16_ACCESSIBILITY_GUIDELINES.md`). | **Resolved (Spec Locked)** |
| **5** | **Desktop Graph Unusable on Mobile** | Attempting to drag React Flow nodes on a `360px` phone fails ergonomics and violates WCAG 2.2 SC 2.5.7 (Dragging Movements). | Redesigned `< 768px` PhantomSim around a first-class **Mobile Node/Link List + `80vh` Bottom Sheet Fault Injector** with an optional read-only `Preview Map` tab, plus desktop Accessible Node/Link Directory (`10_PHANTOMSIM_DESIGN.md`, `15_RESPONSIVE_DESIGN.md`). | **Resolved** |
| **6** | **PhantomAI Epistemic Ambiguity** | Placing Gemini narrative right beside raw metrics without explicit provenance labeling risks presenting AI prose as confirmed telemetry. | Enforced **5 distinct visual epistemic tiers** (`Observed Fact`, `ML Finding`, `Rule-Based Conclusion`, `AI-Generated Explanation`, `Unverified Recommendation`) + interactive `[EV-#]` citation chips cross-highlighting raw rows (`13_PHANTOMAI_DESIGN.md`). | **Resolved** |
| **7** | **Failed vs. Unavailable Confusion** | Showing `0.0 ms` or red indicators when ICMP is blocked on non-admin Windows or when `tshark` is opted out misleads operators. | Defined strict visual contrast between **`FAILED`** (Red `#EF4444` + `XCircle`) and **`UNAVAILABLE / NOT MEASURED`** (Dashed slate `#566E96` + `HelpCircle` + `—`) (`11_PHANTOMTRACE_DESIGN.md`). | **Resolved** |
| **8** | **Real vs. Simulated Contamination Risk** | Allowing Analytics charts or Device Center to list Real and Simulated entities in one unlabeled table invites accidental misreading. | Enforced mandatory separated provenance tabs in `Device Center` & `Analytics`, split non-blended zones on `Overview`, and `2px` Emerald vs. Violet top workspace rails (`04_INFORMATION_ARCHITECTURE.md`, `07`, `09`, `14`). | **Resolved** |
| **9** | **Live Ticker Screen-Reader Flood** | Placing `aria-live` on 1s–5s updating latency gauges renders the app unusable with NVDA/VoiceOver. | Explicitly prohibited `aria-live` on ticking metric readouts; reserved `aria-live="polite"` for discrete anomaly/status events and `aria-live="assertive"` for errors (`16_ACCESSIBILITY_GUIDELINES.md`). | **Resolved** |
| **10** | **Demo Judge First-Visit Dead End** | Landing on an empty Local Monitor with no agent connected could make a judge think the app is broken. | Added 1-click `Enter Demo Sandbox` on `/login`, dismissible 3-scenario quick launch strip on Overview, and honest educational preview on Local Monitor in Demo mode (`05_USER_JOURNEYS.md`, `08_LOCAL_MONITOR_DESIGN.md`). | **Resolved** |

### 1.2 Remaining Items Explicitly Deferred to Runtime Implementation Audits (Phases 3 & 8)
1. **Runtime Accessibility Verification**: Token contrast ratios are verified mathematically, NOT via browser DOM scans. Automated `axe-core` Playwright audits, NVDA/VoiceOver screen-reader runs, and 200% text-zoom reflow checks MUST execute during Phases 3 and 8 before claiming WCAG 2.2 AA compliance.
2. **Chart Legibility Under Dense High-Variance Spikes**: Y-axis auto-domain clamping vs. outlier spikes in Recharts (`10 ms` baseline spiking to `2000 ms`) will be tuned with real/simulated datasets in Phases 4–5.
3. **Typography Loading Performance**: Self-hosting or preloading subsetted `Space Grotesk`, `Inter`, and `JetBrains Mono` WOFF2 fonts (`font-display: swap`) will be verified against `NFR-001` LCP targets in Phase 3 & Phase 8.

---

## 2. Measurable Design Acceptance Criteria (`DAC-001` – `DAC-016`)

These criteria gate Phase 2 sign-off and serve as the frontend implementation verification contract for Phases 3–8:

| ID | Criterion | Verification Method |
| :--- | :--- | :--- |
| **DAC-001** | All 17 Phase 2 design documents exist under `docs/design/` with consistent tokens, component contracts, and zero contradictions against Phase 0 SRS or Phase 1 Architecture. | Phase 2 doc audit |
| **DAC-002** | Every text token (`--text-primary`, `--text-secondary`, `--text-muted`) achieves `>= 4.5:1` and every interactive border/graphic (`--border-input`, `--border-focus`, chart series) achieves `>= 3.0:1` by WCAG 2.2 luminance math. | Verified in `03` & `16`; re-verified in Phase 8 `axe-core` |
| **DAC-003** | Zero decorative neon glow cards, glassmorphic bloat, or generic template layouts appear in any screen specification or implemented UI. | Visual design review (Phase 3–8) |
| **DAC-004** | `Space Grotesk` (headings), `Inter` (UI copy), and `JetBrains Mono` (`tabular-nums` telemetry/IPs/timestamps) are consistently applied per `DEC-008`. | Token & computed-style check |
| **DAC-005** | `REAL AGENT` (Emerald + `Radio`), `SIMULATED` (Violet + `FlaskConical`), and `DEMO SANDBOX` (Amber + `ShieldCheck`) provenance indicators appear unmistakably on every data-bearing view; real and simulated metrics never blend into one KPI or chart. | Screen spec & E2E audit |
| **DAC-006** | Local Monitor and Overview display dignified `NO_ACTIVE_AGENT` / `OFFLINE` states (`—` values, hard chart gaps `connectNulls={false}`) with zero fabricated live measurements. | Offline-agent E2E test |
| **DAC-007** | PhantomSim supports all 4 node types, all 5 fault modes, deterministic transport controls (`Start/Pause/Resume/Step/Reset/Speed`), and switches cleanly to **Mobile Node/Link List + Bottom Sheet** on `< 768px`. | Playwright `360px` & `1440px` E2E |
| **DAC-008** | PhantomTrace visually separates `FAILED` (red) from `UNAVAILABLE / NOT MEASURED` (dashed neutral slate + `—`) and displays read-only local opt-in disclosure for P2 packet metadata. | Component & visual review |
| **DAC-009** | PhantomDetect displays ML method (`ISOLATION_FOREST` vs `ZSCORE_FALLBACK`), anomaly score, observed-vs-baseline σ deviation bars, and explicit `N < 20` cold-start progress. | Component & cold-start test |
| **DAC-010** | PhantomAI visually separates all **5 epistemic tiers** (`Observed Facts`, `ML Findings`, `Rule-Based Conclusions`, `AI-Generated Explanations`, `Unverified Recommendations`), cross-highlights `[EV-#]` citations, and operates cleanly in `Deterministic Mode` when Gemini is offline. | PhantomAI E2E + offline-Gemini test |
| **DAC-011** | All 10 modules define complete Loading, Empty, Offline, and Error states plus Primary/Secondary actions. | Verified across Docs `07`–`14` |
| **DAC-012** | All 7 viewports (`360px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`, `1920px`) render with `0px` unwanted horizontal page overflow and `>= 44×44px` mobile touch targets. | Playwright viewport matrix (Phase 8) |
| **DAC-013** | 1-click Demo Sandbox journey enables an unauthenticated judge to open NetPhantom, enter Demo, run a preset simulation, inject a fault, see PhantomDetect trigger, and inspect PhantomAI diagnosis in `<= 7` clear interactions without exposing real agent controls. | Judge walkthrough E2E test |
| **DAC-014** | Every chart renders explicit title, observation period, provenance badge, labeled axes with units, interactive legend, crosshair tooltip, and screen-reader `View Data Table` option. | Chart component test |
| **DAC-015** | Settings exposes zero raw secrets (`GEMINI_API_KEY`, `DATABASE_URL`, full agent tokens) and protects destructive token revocations behind confirmation dialogs. | Security UI audit |
| **DAC-016** | Strict Phase 2 boundary maintained: zero dependencies installed, zero frontend/backend code created during Phase 2. | Git & workspace inspection |

---

## 3. Approved UX Design Decisions (`UX-DEC-01` – `UX-DEC-03`)

Approved by stakeholder on `2026-12-21` alongside Phase 2 sign-off (`1f0561d`):

1. **`UX-DEC-01` — `APPROVED` (Font Delivery)**: Self-host `Space Grotesk`, `Inter`, and `JetBrains Mono` locally as WOFF2 font files via `@fontsource` (zero third-party font CDN dependency; guaranteed Embarko CSP compatibility).
2. **`UX-DEC-02` — `APPROVED` (Demo Sandbox Overview Default)**: Default Demo Sandbox Overview to `Split View` on desktop (`>= 1280px`) and `Simulated` tab on mobile (`< 768px`).
3. **`UX-DEC-03` — `APPROVED` (Dark-Only UI + Light Print Reports)**: Ship a dark-only application interface in v1 paired with a clean monochrome light `@media print` stylesheet for exported diagnostic reports.

Approved by stakeholder on `2026-12-22` alongside Phase 3 final sign-off (`d32444a`) and Phantom Glass Waves 1–2 authorization (amending `DAC-003` from blanket blur ban to the disciplined 3-tier optical budget):

4. **`UX-DEC-04` — `APPROVED` (Phantom Glass 3-Tier Optical System / `ADR-020`)**: Adopt calibrated Level 1 (`12px`/4%), Level 2 (`18px`/6.5%), and Level 3 (`26px`/9.5%) optical glass exclusively on approved chrome, drawers, modals, popovers, and HUD surfaces with automatic solid fallbacks; keep tables, chart plot wells, form inputs, and Tier 1 Observed Facts permanently opaque.
5. **`UX-DEC-05` — `APPROVED` (Native CSS/React Optical Primitives)**: Build `GlassSurface` and `SpotlightCard` natively in TypeScript + Tailwind CSS 4 with zero third-party animation dependencies (`gsap`/`ogl`/`framer-motion`).
6. **`UX-DEC-06` — `APPROVED` (Complete 22/22 Component Parity)**: Extract `Pagination`, `FilterBar`, `TimeRangeControl`, and searchable `Combobox` into `frontend/src/components/ui/`.
7. **`UX-DEC-07` — `APPROVED` (Mobile `< 768px` Spatial Ergonomics)**: Preserve Mobile List + Bottom Sheet behavior below `768px` with zero auto-mounted 3D WebGL on smartphones.

---

## 4. Phase 2 Completion Checklist

- [x] Phase 1 approved decisions (`ADR-011`–`ADR-018`) recorded and Phase 1 committed (`e1b3ceb`).
- [x] Step 1–7 human-led product design workflow executed sequentially without skipping steps.
- [x] All 17 design documents created inside `docs/design/` (`01_DESIGN_PHILOSOPHY.md` through `17_DESIGN_ACCEPTANCE_CRITERIA.md`).
- [x] Complete color, typography (`DEC-008`), 4px spacing, layout, shadow, and motion token system mathematically verified for WCAG 2.2 AA contrast.
- [x] All 22 reusable components specified across all 7 attributes (Purpose, Variants, Sizes, States, Interaction, Accessibility, Responsive).
- [x] Complete low-fi wireframes + high-fi screen specs authored for all 10 modules (including Loading, Empty, Offline, and Error states).
- [x] Mobile practical alternative designed for PhantomSim (`List + Bottom Sheet`) and responsive adaptation mapped across all 7 breakpoints (`360px`–`1920px`).
- [x] 5-tier epistemic visual separation established for PhantomAI (`Observed Facts`, `ML Findings`, `Rule-Based Conclusions`, `AI-Generated Explanations`, `Unverified Recommendations`).
- [x] Professional design audit completed with concrete weaknesses documented and revised, and runtime browser accessibility audit explicitly deferred to Phases 3 & 8 (no premature pass claimed).
- [x] Zero dependencies installed, zero application code created, zero contradictions against approved Phase 1 architecture.
  - [x] **Stakeholder Approved (`2026-12-21`)** — Phase 2 and `UX-DEC-01`–`UX-DEC-03` accepted; Phase 3 authorized.
