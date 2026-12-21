# NetPhantom — Phantom Glass Component Architecture & Inventory Reconciliation

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-03` |
| **Status** | Design Review Proposal (**NOT YET IMPLEMENTED**) |
| **Audited Baseline** | `frontend/src/components/` at Commit `6dce523` vs. `docs/design/06_COMPONENT_SPECIFICATION.md` |
| **Date** | `2026-12-22` |

---

## 1. Authoritative Component Inventory Reconciliation (`16` Files / `61` Exports vs. `22` Primitives)

A direct source-code audit resolved the apparent mismatch between the Milestone 3.5 completion report (*"16 components under `frontend/src/components/ui/`"*) and the Phase 2 specification (*"All 22 Primitives"* in `06_COMPONENT_SPECIFICATION.md`):

### 1.1 Exact Current File & Export Audit (`frontend/src/components/`)

| Category | Source File | Exported Symbols | Export Count |
| :--- | :--- | :--- | :---: |
| **UI Primitive** | `ui/badge.tsx` | `Badge`, `ProvenanceBadge`, `SeverityBadge`, `EpistemicTierBadge` | 4 |
| **UI Primitive** | `ui/button.tsx` | `Button` (covers both text + `size="icon"|"icon-sm"` icon buttons) | 1 |
| **UI Primitive** | `ui/card.tsx` | `Panel`, `PanelHeader`, `PanelTitle`, `PanelBody` | 4 |
| **UI Primitive** | `ui/dialog.tsx` | `Dialog`, `DialogTrigger`, `DialogClose`, `DialogOverlay`, `DialogContent`, `DrawerContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogBody`, `DialogFooter` | 11 |
| **UI Primitive** | `ui/dropdown-menu.tsx` | `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator` | 6 |
| **UI Primitive** | `ui/input.tsx` | `Input`, `PasswordInput`, `SearchInput`, `FormField` | 4 |
| **UI Primitive** | `ui/metric-strip.tsx` | `MetricStrip` | 1 |
| **UI Primitive** | `ui/select.tsx` | `Select`, `SelectValue`, `SelectTrigger`, `SelectContent`, `SelectItem` | 5 |
| **UI Primitive** | `ui/state-panels.tsx` | `Skeleton`, `EmptyState`, `ErrorPanel`, `PermissionGate`, `OfflineBanner`, `MilestoneReadinessBanner` | 6 |
| **UI Primitive** | `ui/status-indicator.tsx` | `StatusIndicator` | 1 |
| **UI Primitive** | `ui/switch.tsx` | `Switch` | 1 |
| **UI Primitive** | `ui/table.tsx` | `TableContainer`, `Table`, `TableHead`, `TableBody`, `TableRow`, `TableHeaderCell`, `TableCell` | 7 |
| **UI Primitive** | `ui/tabs.tsx` | `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | 4 |
| **UI Primitive** | `ui/telemetry-chart-frame.tsx` | `TelemetryChartFrame` | 1 |
| **UI Primitive** | `ui/toaster.tsx` | `Toaster` | 1 |
| **UI Primitive** | `ui/tooltip.tsx` | `TooltipProvider`, `Tooltip`, `TooltipTrigger`, `TooltipContent` | 4 |
| **Subtotal (`ui/`)** | **16 non-test `.tsx` files** | **61 named UI component exports** | **61** |
| **Shell / Domain** | `brand/NetPhantomLogo.tsx` | `NetPhantomLogo` | 1 |
| **Shell / Domain** | `layout/AppShell.tsx` | `AppShell` | 1 |
| **Shell / Domain** | `layout/PageHeader.tsx` | `PageHeader` | 1 |
| **Shell / Domain** | `agents/AgentDialogs.tsx` | `EnrollAgentDialog`, `RevokeAgentDialog` | 2 |
| **Grand Total** | **20 component `.tsx` files** | **66 exported React components** | **66** |

### 1.2 Coverage Against the 22 Primitives Specified in `06_COMPONENT_SPECIFICATION.md`

| # | Phase 2 Spec Primitive (`06_COMPONENT_SPECIFICATION.md`) | Actual Status in M3.5 | Implementing File / Gap Note |
| :-: | :--- | :---: | :--- |
| 2.1 | Buttons | **Implemented** | `ui/button.tsx` |
| 2.2 | Icon Buttons | **Implemented** | `ui/button.tsx` (`size="icon" \| "icon-sm"`) |
| 2.3 | Inputs (Text, Password, Numeric) | **Implemented** | `ui/input.tsx` (`Input`, `PasswordInput`, `FormField`) |
| 2.4 | Search Fields | **Implemented** | `ui/input.tsx` (`SearchInput`) |
| 2.5 | Selects & Comboboxes | **Partial (Select Yes, Combobox Deferred)** | `ui/select.tsx` implements Radix `Select`; searchable Combobox deferred to Phase 4/5 |
| 2.6 | Tabs | **Implemented** | `ui/tabs.tsx` (`underline` + `segmented` variants) |
| 2.7 | Badges (Provenance, Severity, Epistemic) | **Implemented** | `ui/badge.tsx` |
| 2.8 | Status Indicators | **Implemented** | `ui/status-indicator.tsx` |
| 2.9 | Tooltips | **Implemented** | `ui/tooltip.tsx` |
| 2.10 | Dropdowns & Action Menus | **Implemented** | `ui/dropdown-menu.tsx` |
| 2.11 | Dialogs (Modals) | **Implemented** | `ui/dialog.tsx` (`DialogContent`) |
| 2.12 | Drawers & Bottom Sheets | **Implemented** | `ui/dialog.tsx` (`DrawerContent`, responsive right → bottom sheet) |
| 2.13 | Toasts | **Implemented** | `ui/toaster.tsx` |
| 2.14 | Data Tables | **Implemented** | `ui/table.tsx` (comfortable/compact density) |
| 2.15 | Pagination | **Not Yet Extracted** | Needed for Diagnostic History, Anomalies, and Admin Audit Logs |
| 2.16 | Metric Displays | **Implemented** | `ui/metric-strip.tsx` |
| 2.17 | Charts (Recharts Contract) | **Implemented** | `ui/telemetry-chart-frame.tsx` (includes Table View toggle & `connectNulls={false}`) |
| 2.18 | Filters (Facet Bar) | **Inline Only (Not Extracted)** | Currently inline in `DeviceCenterPage.tsx` & `DiagnosticHistoryPage.tsx` |
| 2.19 | Date & Time-Range Controls | **Inline Only (Not Extracted)** | Segmented presets inline in `OverviewPage.tsx` & `AnalyticsReportsPage.tsx`; custom range popover pending |
| 2.20 | Empty States | **Implemented** | `ui/state-panels.tsx` (`EmptyState`, `MilestoneReadinessBanner`) |
| 2.21 | Loading Skeletons | **Implemented** | `ui/state-panels.tsx` (`Skeleton`) |
| 2.22 | Error States | **Implemented** | `ui/state-panels.tsx` (`ErrorPanel`, `PermissionGate`, `OfflineBanner`) |
| *+1* | *Bonus: Operational Panel (`Panel`)* | **Implemented** | `ui/card.tsx` (with 2px `real`/`simulated`/`demo` provenance top rail) |
| *+2* | *Bonus: Toggle Switch (`Switch`)* | **Implemented** | `ui/switch.tsx` (Radix Switch for Settings preferences) |

**Exact Summary**: `18 / 22` specified primitives are implemented (17 complete + 1 partial `Select`-without-`Combobox`), `2` additional foundation primitives were added, and **`4` primitives (`Pagination`, `FilterBar`, `TimeRangeControl`, `Combobox`) should be extracted cleanly** alongside Phantom Glass adoption.

---

## 2. Phantom Glass Evolution Map: Preserve vs. Improve vs. Build New

### 2.1 Components to PRESERVE (Zero Optical Rewrite — Protect Readability & Stability)

| Component(s) | Why Preserve Opaque / Current Structure |
| :--- | :--- |
| `Table*` (`ui/table.tsx`) | High-density tabular scanning and 60 FPS vertical scrolling degrade under `backdrop-filter`; keep crisp opaque `--bg-surface` rows & sticky header. |
| `Input`, `PasswordInput`, `SearchInput`, `FormField`, `Switch` | Form legibility, WCAG 1.4.11 `3.53:1` input border contrast (`#566E96`), and iOS `16px` zoom prevention are already locked and verified. |
| `Badge`, `ProvenanceBadge`, `SeverityBadge`, `EpistemicTierBadge`, `StatusIndicator` | Already exceed `8.8:1`–`10.9:1` contrast with mandatory icon+text encoding; keep opaque tinted pills for unmistakable provenance recognition. |
| `TelemetryChartFrame` plot well | Chart plot canvas MUST stay opaque `--bg-inset` so Recharts lines (`--chart-1`–`5`) and gridlines maintain `>= 6.69:1` contrast. |
| `EmptyState`, `ErrorPanel`, `PermissionGate`, `OfflineBanner`, `Skeleton` | Operational honesty states already verified across desktop/mobile; only inherit outer container surface when hosted inside a Glass Panel. |
| `NetPhantomLogo` & `AgentDialogs` business logic | Brand emblem (`24×24` Spectral Node) and one-time token security/acknowledgment workflow stay 100% intact. |

### 2.2 Existing Components to IMPROVE (Opt-In Optical Props — Backward Compatible)

| Component | Proposed Enhancement | Glass Level | Default Behavior |
| :--- | :--- | :---: | :--- |
| `Panel` (`ui/card.tsx`) | Add optional `surface?: "solid" \| "glass-l1" \| "glass-l2"` prop + refined refractive provenance top sheen (`--glass-sheen-*`) + optional `spotlight?: boolean` subtle pointer rim highlight | `solid` (default) / `L1` / `L2` | Defaults to `"solid"` so existing tables/charts never accidentally inherit blur! |
| `AppShell` (`layout/AppShell.tsx`) | Apply `--bg-ambient-field` to outer root; apply `glass-l1` to sticky top utility header and floating HUD pills; add `solidSurfaces` toggle support in `ui-store.ts` | `L1` | Graceful solid fallback under `prefers-reduced-transparency` |
| `DialogContent` & `DrawerContent` (`ui/dialog.tsx`) | Upgrade dialog card to `glass-l3` (`26px` blur + `16%` top hairline) and right/bottom inspector drawer to `glass-l2` (`18px` blur); promote muted text inside to `--text-secondary` | `L3` (Dialog) / `L2` (Drawer) | Preserves Radix focus trap, `Esc` dismiss, and mobile bottom-sheet ergonomics |
| `DropdownMenuContent`, `SelectContent`, `TooltipContent`, `Toaster` | Upgrade floating popovers/menus/toasts to `glass-l3` with crisp `1px` specular border and deep elevation shadow | `L3` | Collision-aware positioning preserved |
| `MetricStrip` (`ui/metric-strip.tsx`) | Support optional subtle tabular value flash on live delta change (disabled under `reduced-motion`) while keeping `JetBrains Mono tabular-nums` and `—` null honesty | Inherits host | Zero skeleton flicker on background HTTP polling ticks |

### 2.3 New Components Required (Gap Closure + Phantom Glass + Spatial Ready)

| New Component | Directory Path | Purpose | Dependency Requirement |
| :--- | :--- | :--- | :--- |
| **`GlassSurface`** | `ui/glass-surface.tsx` | Canonical polymorphic optical wrapper enforcing `level: 1 \| 2 \| 3`, provenance top sheen, automatic solid fallback, and dev-mode warning against nested glass-on-glass | **Zero** (native CSS + React) |
| **`SpotlightCard`** | `ui/spotlight-card.tsx` | Native CSS radial-gradient pointer spotlight border/surface highlight (inspired by React Bits `SpotlightCard`, built natively in ~45 LOC without GSAP/OGL overhead; auto-disabled on touch & reduced motion) | **Zero** (native CSS custom properties `--spot-x/--spot-y`) |
| **`Pagination`** | `ui/pagination.tsx` | Closes Phase 2 `2.15` gap: server-backed pagination bar (`Showing 1–20 of N`, rows-per-page, mobile `Page X of Y` with `44×44px` buttons, URL sync) | **Zero** |
| **`FilterBar`** | `ui/filter-bar.tsx` | Closes Phase 2 `2.18` gap: composable Search + Facet pills + active count + mobile Bottom Sheet filter drawer + `Clear all` | Existing Radix `Dialog`/`Select` |
| **`TimeRangeControl`** | `ui/time-range-control.tsx` | Closes Phase 2 `2.19` gap: `15m\|1h\|6h\|24h\|7d` segmented presets + custom UTC/local range popover + mobile compact select | Existing Radix `DropdownMenu`/`Input` |
| **`Combobox`** | `ui/combobox.tsx` | Closes Phase 2 `2.5` gap: keyboard-searchable single-select with provenance badges (`REAL`/`SIM`) for selecting among >10 devices/topologies | **Zero** (or `cmdk` only if justified; native accessible ARIA combobox preferred) |
| **`TopologyViewportShell`** | `components/topology/TopologyViewportShell.tsx` | Unified 2D / 3D / Mobile-List topology orchestrator consuming `TopologyGraphDTO` and hosting lazy-loaded 2D React Flow & optional 3D R3F scene | Phase 5 (`@xyflow/react`) + Optional 3D (`three`, `@react-three/fiber`, `@react-three/drei`) |
| **`SpatialHudOverlay`** | `components/topology/SpatialHudOverlay.tsx` | Floating `glass-l1`/`glass-l2` camera presets (`Isometric`, `Top-Down`, `Reset`), traffic-flow legend, WebGL status pill, and Node/Link quick inspector docked over the topology canvas | **Zero** |

---

## 3. Proposed Frontend Directory Structure (Additive — Preserves M3.5)

```text
frontend/src/
  components/
    ui/
      ... (existing 16 verified files preserved)
      glass-surface.tsx          # NEW: 3-tier optical primitive + fallback guard
      spotlight-card.tsx         # NEW: Native pointer-rim highlight (Login/Hero/Preset cards)
      pagination.tsx             # NEW: Closes Phase 2 spec 2.15
      filter-bar.tsx             # NEW: Closes Phase 2 spec 2.18
      time-range-control.tsx     # NEW: Closes Phase 2 spec 2.19
      combobox.tsx               # NEW: Closes Phase 2 spec 2.5
    topology/                    # NEW (Phase 5 + Spatial Gate — Lazy Loaded)
      types.ts                   # Canonical TopologyGraphDTO + LiveTelemetryOverlay
      TopologyViewportShell.tsx  # Mode switcher: 2D Editor | 3D Spatial | Mobile List
      SpatialHudOverlay.tsx      # Glass L1/L2 camera & legend HUD
      canvas2d/                  # React Flow (@xyflow/react) custom nodes & edges
      spatial3d/                 # Lazy R3F Canvas, procedural hardware models, traffic pulses
      fallback/                  # Accessible Node/Link Directory + WebGL-unavailable banner
```

---

## 4. State Management Extension (`stores/ui-store.ts`)

Only **3 minimal, non-breaking UI preference fields** are proposed for Zustand `useUiStore`:
1. `solidSurfaces: boolean` (default `false`; auto-honors OS `prefers-reduced-transparency: reduce` and exposes a clean *"Reduce Transparency (Solid Surfaces)"* toggle in `Settings → Preferences`).
2. `topologyViewMode: "2d" | "3d" | "list"` (defaults to `"2d"` on `>= 768px` desktop/tablet and `"list"` on `< 768px` mobile; `"3d"` is strictly opt-in and auto-degrades to `"2d"`/`"list"` on WebGL unavailability).
3. `selectedTopologyElement: { kind: "node" | "link"; id: string } | null` — **single source of truth** synchronized instantaneously across 2D React Flow, 3D Spatial Canvas, Mobile List, and the Right Inspector Drawer!
