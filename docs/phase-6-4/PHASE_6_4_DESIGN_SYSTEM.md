# NetPhantom — Phase 6.4 Design System Specification
## Phantom Glass: Orbit Spatial Intelligence (Full 3D Spatial System)

- **Document ID:** `NP-P64-03` *(Revised for Full 3D Spatial Vision)*
- **Source of Truth Alignment:** Extends `frontend/src/styles/tokens.css`, `docs/design/03_DESIGN_TOKENS.md`, and `ADR-020` (zero breaking token renames).

---

## 1. Spatial Layering Model (Z-Depth Architecture)

Unlike a conventional 2D dashboard where components sit on one flat plane, NetPhantom organizes every screen into **five physical Z-depth planes**:

| Depth Plane | Z-Layer | Surface Treatment | Purpose |
| :--- | :--- | :--- | :--- |
| **Plane 0 — Spatial 3D Environment** | `z-0` | Full-viewport Three.js / R3F v9 `<Canvas>` (or CSS 3D perspective non-WebGL fallback) | Module-specific 3D hardware, topology, signal horizon, temporal corridor, or runtime core |
| **Plane 1 — Ambient Vignette & Depth Framing** | `z-10` (`pointer-events-none`) | Subtle radial edge vignette (`--bg-spatial-vignette`) | Anchors floating HUD legibility without obscuring the central 3D subject |
| **Plane 2 — Floating Spatial Chrome (Glass L1/L2)** | `z-20` | `GlassSurface` L1/L2 (`blur 10–16px`, specular top edge, `1px` rim) | Spatial navigation rail, camera preset bar, floating verdict capsules, collapsible `GlassInspector` |
| **Plane 3 — Crisp Analytical Wells (Solid Level 0)** | `z-20` (nested inside Spatial Chrome) | Opaque `#0E1525` / `#090E1A` (`100%` opacity, `1px solid #1E2A42`) | **MANDATORY** inside HUD docks for Tier 1 Observed Evidence, anomaly ledgers, Recharts, and form inputs so 3D motion never degrades text contrast |
| **Plane 4 — Elevated Spatial Overlays (Glass L3)** | `z-40 / z-50` | `GlassSurface` L3 (`blur 22px`, `--shadow-modal`) | Confirmation modals, fault injection dialogs, mobile expanded sheets, contextual tooltips |

---

## 2. Color System (Restrained Midnight Navy & Near-Black)

### 2.1 Surface, Stage & Specular Tokens
| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `--bg-app` | `#060911` | Deep obsidian spatial void & 3D scene fog/clear color |
| `--bg-sidebar` | `#0A0F1A` | Translucent-capable spatial navigation rail |
| `--bg-surface` | `#0E1525` | Solid Plane 3 analytical wells, Tier 1 evidence, tables |
| `--bg-elevated` | `#141D31` | Active rows, selected tabs, inspector headers |
| `--bg-hover` | `#1B2740` | Interactive hover elevation |
| `--bg-inset` | `#090E1A` | Recessed metric wells, inputs, `[EV-ID]` chips |
| `--bg-spatial-vignette` | `radial-gradient(ellipse at center, transparent 48%, rgba(6,9,17,0.72) 100%)` | Edge legibility vignette over full-viewport 3D canvas |
| `--glass-specular-top` | `linear-gradient(90deg, transparent, rgba(255,255,255,0.14), transparent)` | Top-edge directional light catch on floating spatial panels |

### 2.2 Text Hierarchy (WCAG 2.2 Level AA Verified Against `#0E1525`)
| Token | Hex | Contrast | Usage |
| :--- | :--- | :--- | :--- |
| `--text-primary` | `#F1F5F9` | `15.8:1` (AAA) | Headings, primary values, hardware model names |
| `--text-secondary` | `#A3B3C9` | `8.4:1` (AAA) | Body text, explanations, inspector metadata |
| `--text-muted` | `#7C8FA9` | `5.3:1` (AA) | Axis ticks, column headers, timestamps |
| `--text-disabled` | `#586982` | `3.2:1` | Disabled controls only |

### 2.3 Semantic & Provenance Accent Tokens (Accents Only — Never Full Backgrounds)
| Semantic Role | Solid | Text / Pill | Subtle Tint | Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Primary / Focus** | `#2563EB` | `#60A5FA` | `#112240` | Active camera focus, selected node halo, primary buttons |
| **Real Agent (`REAL_AGENT`)** | `#10B981` | `#6EE7B7` | `#0B2922` | Real host provenance rail, healthy links/LEDs, optimal readiness |
| **Simulated (`SIMULATED_ENGINE`)** | `#6D28D9` | `#C4B5FD` | `#22173D` | Simulated provenance rail, PhantomSim world, Tier 4 AI badge |
| **Warning / Demo Sandbox** | `#F59E0B` | `#FCD34D` | `#2D210B` | Degraded telemetry, Demo Sandbox boundary, Deterministic Mode, Tier 5 |
| **Critical / Fault** | `#DC2626` | `#FCA5A5` | `#341319` | Critical anomaly, gateway unreachable, suspected root beacon |

---

## 3. Typography (Self-Hosted WOFF2 Only — `UX-DEC-01`)

- **Editorial Headings:** `Space Grotesk` (`500`, `600`, `700`), `-0.02em` tracking, restrained scale (`22px` page title, `15px` panel title — never oversized hero banners).
- **Interface Text:** `Inter` (`400`, `500`, `600`) at `12px–14px`.
- **Telemetry & Identifiers:** `JetBrains Mono` (`400`, `500`, `600`) with mandatory `font-variant-numeric: tabular-nums` on all KPIs, timestamps, IP addresses, scores, sigma deviations, and `EV-ID` tags.

---

## 4. Three-Tier Phantom Glass & Automatic Solid Fallback (`ADR-020`)

| Level | CSS Surface | Backdrop Filter | Border & Specular | Spatial Role |
| :--- | :--- | :--- | :--- | :--- |
| **Solid (Plane 3)** | `#0E1525` (`100%`) | None | `1px solid #1E2A42` | Dense tables, Tier 1 Observed Evidence, charts, form inputs |
| **Glass Level 1** | `rgba(14, 21, 37, 0.72)` | `blur(10px) saturate(125%)` | `1px solid rgba(148,163,184,0.16)` + top specular | Contextual floating sub-panels, Tier 4 AI card, timeline drawers |
| **Glass Level 2** | `rgba(17, 26, 46, 0.64)` | `blur(16px) saturate(140%)` | `1px solid rgba(148,163,184,0.22)` + top specular | Floating 3D HUD toolbars, top verdict capsules, `GlassInspector`, spatial sidebar |
| **Glass Level 3** | `rgba(12, 19, 34, 0.84)` | `blur(22px) saturate(150%)` | `1px solid rgba(148,163,184,0.28)` + `--shadow-modal` | Dialogs, fault confirmation modals, expanded mobile spatial sheets |

Under `@media (prefers-reduced-transparency: reduce)` or browsers without `backdrop-filter`, all Glass tiers fall back automatically to opaque `#0E1525` / `#141D31` with `#2A3A57` borders.

---

## 5. Spatial Motion, Perspective & Interaction States

- **Spatial Perspective Tokens (for DOM transitions & non-WebGL spatial fallback):**
  - `--spatial-perspective: 1100px`
  - `--spatial-tilt-subtle: 1.5deg` (disabled under `prefers-reduced-motion`)
- **Motion Tokens:** `--motion-fast: 120ms`, `--motion-standard: 200ms`, `--motion-spatial: 340ms` (`cubic-bezier(0.22, 1, 0.36, 1)`), `--motion-hardware: 480ms`, `--motion-data: 280ms`.
- **Reduced Motion:** Clamps CSS transitions to `<= 10ms`, snaps 3D cameras instantaneously (1 frame), and freezes LED/conduit pulses while keeping the 3D WebGL scene mounted, static, and directly manipulable. (CSS 3D fallback is NEVER triggered solely by `prefers-reduced-motion`.)

---

## 6. Iconography Standard (Unified Dual-Layer SVG Architecture — `ADR-032`)

Retain `lucide-react` strictly for generic UI controls (`14px–16px`, uniform `strokeWidth={1.5}`) and introduce **18 bespoke NetPhantom Technical SVG Icons** (`frontend/src/components/icons/netphantom-icons.tsx`, 24×24 grid, `1.5px` stroke):
`IconSpectralNode`, `IconEnterpriseGateway`, `IconEdgeRouter`, `IconManagedSwitch`, `IconFirewallAppliance`, `IconServerRack`, `IconCloudGateway`, `IconWirelessAp`, `IconDnsResolver`, `IconBlastRadius`, `IconProvenanceReal`, `IconProvenanceSim`, `IconEpistemicFact`, `IconAnomalySigma`, `IconDeterministicRule`, `IconGroundedAi`, `IconReadOnlyShield`, `IconPacketConduit`.

**Zero emoji icons, zero Unicode symbol hacks, zero second icon libraries.**

---

## 7. Data Visualization & Chart Standards (Recharts Inside Spatial Docks)

- Palette: `#60A5FA` (latency), `#A78BFA` (jitter/simulated), `#2DD4BF` (throughput), `#FBBF24` (degraded), `#FB7185` (critical/loss).
- Charts always sit inside Plane 3 solid `#0E1525` wells within floating spatial docks, use horizontal `#1E2A42` dashed gridlines, JetBrains Mono `11px` ticks, and `connectNulls={false}` (never interpolating fake zeros over missing telemetry).
