# NetPhantom — Phase 6.4 Responsive Strategy
## Full 3D Spatial Continuity Across Desktop, Tablet & Mobile

- **Document ID:** `NP-P64-08` *(Revised for Full 3D Spatial Vision)*
- **Core Directive:** Mobile MUST preserve NetPhantom's **3D Spatial Identity**. Do **not** revert mobile to a conventional flat 2D admin dashboard as the default experience.

---

## 1. Breakpoint & Spatial Adaptation Matrix

| Viewport Tier | Width | 3D Rendering Mode | HUD / Panel Choreography | Touch & Input Ergonomics |
| :--- | :--- | :--- | :--- | :--- |
| **Wide & Standard Desktop** | `>= 1280px` | Full high-detail 3D environments (`detailLevel="high"`, DPR `[1, 2]`, `PCFSoftShadowMap 1024²`) | Full-viewport 3D stage + floating top/side `Glass Level 2` HUD + docked `340px` `GlassInspector` + crisp Plane 3 solid tables | Orbit/Pan/Zoom mouse + full keyboard shortcuts (`R`, `1–4`, `I`, `Esc`) |
| **Compact Desktop** | `1024px – 1279px` | Full high-detail 3D environments (`detailLevel="high"`, DPR `[1, 1.75]`) | Collapsible `64px` icon rail + toggleable `GlassInspector` so the 3D scene retains `>= 65%` viewport width | Mouse + keyboard; `CAM-01..04` zero-wrap pill strip |
| **Tablet** | `768px – 1023px` | Full 3D spatial environments (`detailLevel="high"`, DPR `[1, 1.5]`, `512²` soft shadow) | Adaptive 3D viewport (`55–65%` height) + slide-over spatial `GlassInspector` drawer | 1-finger orbit, 2-finger pinch/pan, `44×44px` preset pills |
| **Mobile (WebGL Capable — Default)** | `360px – 767px` | **Simplified 3D Spatial Scene (`detailLevel="mobile-lod"`, DPR `[1, 1.25]`, `frameloop="demand"`, floor contact disc, `<= 60` draw calls)** | Upper/background touch-interactive 3D spatial canvas (`42–50%` visible focal zone) paired with a draggable **Spatial Glass Bottom Sheet** (`peek / half / expanded` snap points) housing crisp readable diagnostics, filters, and controls | Single-finger orbit & tap-to-inspect; `44×44px` touch controls; bottom spatial nav dock; zero horizontal page scroll |
| **Non-WebGL Fallback (Any Viewport)** | All widths | **CSS 3D Perspective Spatial Stage** (`perspective(1100px)`, layered glass cards, subtle depth plinths, precision SVG hardware schematics) — triggered ONLY by unsupported WebGL, failed bounded context restoration, or explicit user static-mode toggle | Identical floating spatial glass chrome + solid analytical docks — preserving spatial depth without WebGL | Full keyboard & touch parity + safe *"Retry 3D Renderer"* action where applicable |

---

## 2. Module-by-Module Mobile Spatial Behavior (`360px – 767px`)

1. **Overview (`/`):** Simplified 3D single-focus bay (switching cleanly between Real Local host+gateway+boundary bay and Simulated fleet via the mobile Real/Simulated spatial pill switcher; Demo Sandbox defaults to Simulated per `UX-DEC-02`) + Spatial Glass Bottom Sheet holding Orbit `RadialHealthGauge` and Active Incidents.
2. **PhantomDetect (`/detect`):** Simplified 3D Anomaly Signal Horizon showing top active severity pillars + Bottom Sheet containing paginated anomaly cards and structured Baseline vs. Observed sigma bars.
3. **PhantomAI (`/ai`):** Simplified 3D Blast-Radius Stage (canonical 4-hop `local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target` chain for `REAL_AGENT`, or focused sub-graph of `suspected_root_entity` + direct neighbors for `SIMULATED_ENGINE`) + Bottom Sheet with tabbed 5-Tier Epistemic views (Verdict & Score, Evidence & `[EV-ID]` Citations, Explanation & Q&A, Tier 5 Guidance).
4. **Diagnostic History (`/history`):** Simplified 3D Temporal Corridor (tap/swipe monoliths along depth rail) + Bottom Sheet with search, provenance/status filters, and paginated incident cards.
5. **PhantomSim (`/sim`):** Simplified 3D mobile-LOD topology capped at **maximum 16 visible focus nodes** (core infrastructure + selected/anomalous cluster) paired with a **searchable/jumpable full node & link roster** inside the Spatial Glass Bottom Sheet. **The complete underlying simulation and topology state remains 100% intact** — tapping any node in the Bottom Sheet roster smoothly refocuses the visible 16-node mobile spatial cluster onto that target (`UX-DEC-07` spatialized!).
6. **Local Monitor (`/local-monitor`):** Simplified 3D `NP-3D-GW-01` / `NP-3D-WS-01` touch-rotatable studio plinth (`CAM-01..04` swipeable pills) + Bottom Sheet with Orbit Readiness Gauge and live Gateway/DNS/ICMP metrics.
7. **Device Center (`/devices`):** Single-device 3D mobile-LOD showroom pedestal + Bottom Sheet fleet switcher & hardware metadata inspector.
8. **Settings (`/settings`):** Calm 3D mobile-LOD System Core header + Spatial Glass preference/audit sheets.

---

## 3. Reduced Motion & Battery Protection on Mobile

- Whenever `prefers-reduced-motion: reduce` is active (OS or NetPhantom Settings toggle), mobile 3D scenes **remain WebGL-mounted and directly manipulable**, but stay completely static (`frameloop="demand"` with instantaneous 1-frame camera snaps and zero continuous animation). It does NOT force CSS fallback.
- When the bottom sheet is dragged to `expanded` (`>= 85%` viewport coverage), the background 3D `<Canvas>` automatically pauses rendering until the sheet collapses back to `half`/`peek`.
