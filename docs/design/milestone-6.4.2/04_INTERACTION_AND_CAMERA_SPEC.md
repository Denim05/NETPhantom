# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 04 — Interaction, Camera Choreography & Mobile Composition Specification

- **Document ID:** `NP-M642-04`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Design Standard:** WCAG 2.2 Level AA (SC 2.1.1 Keyboard, SC 2.1.2 No Keyboard Trap, SC 2.1.4 Character Key Shortcuts, SC 2.5.7 Dragging Alternatives, SC 2.5.8 Target Size) + `PHASE_6_4_INTERACTION_DESIGN.md`

---

## 1. Camera Presets & Spatial Framing

Every camera movement is strictly bounded (preventing floor clipping or disorienting upside-down orbits) and uses a single unified `OverviewCameraController` (`OrbitControls` + damped `340 ms` target interpolation, or **1-frame instant snap** under `prefers-reduced-motion: reduce`).

Camera shortcuts have **strictly unique, non-duplicated key bindings** (`1`–`4` select fixed presets `CAM-01`..`CAM-04`; `R` resets manual orbit/pan/zoom drift back to the **currently active preset**):

| Preset ID | Canonical Code | Label | Keyboard Shortcut | Camera Position `(x, y, z)` | LookAt Target `(x, y, z)` | Framing Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `chamber` | **`CAM-01`** | **Command Overview** | **`1`** | `[0, 6.8, 12.2]` | `[0, 0.2, -0.4]` | Balanced dual-wing framing showing Central Core, Real Wing, Simulated Wing, and System Status Bridge simultaneously. |
| `real_wing` | **`CAM-02`** | **Real Local Wing** | **`2`** | `[-4.8, 3.6, 5.8]` | `[-4.4, 0.25, -0.6]` | Intimate framing of `local_nic` (`NP-3D-WS-01`), `default_gateway` (`NP-3D-GW-01`), and translucent `ProbeBoundaryMarker` nodes (or frosted amber Demo Sandbox barrier). |
| `sim_wing` | **`CAM-03`** | **Simulated Fleet** | **`3`** | `[4.8, 3.8, 6.2]` | `[4.4, 0.25, -0.2]` | Framing of virtual infrastructure orbit, conduits, and active simulation signals. |
| `system_core` | **`CAM-04`** | **System Core** | **`4`** | `[0, 2.8, -0.2]` | `[0, 0.22, -4.4]` | Direct inspection of the north System Status Bridge (PostgreSQL 16, Embarko Polling, Intelligence Mode) and twin Deterministic Readiness Rings. |
| `entity_focus` | **`CAM-05`** | **Focused Entity** | *(triggered on select; no numeric hotkey)* | `[entity.x + 2.1, entity.y + 2.3, entity.z + 3.4]` | `[entity.x, entity.y + 0.25, entity.z]` | Dynamic framing around any selected hardware device, probe boundary marker, or incident's mapped target entity. |

- **Distinct `R` Key Behavior (`Reset Current Camera View`):** Pressing `R` (or clicking the **Reset View** control beside `CAM-01..04`) smoothly returns the camera from any manual drag/zoom/pan offset back to the canonical coordinates of the **currently active preset** (`CAM-01`..`CAM-04`, or `CAM-05` if an entity is currently focused; defaults to `CAM-01` if no preset is active). It does **NOT** duplicate `1` (`CAM-01`) when another preset or entity is active.

### OrbitControls Ergonomic Constraints
- `enableDamping={!reducedMotion}`, `dampingFactor={0.07}`.
- `minPolarAngle={Math.PI / 8}` (`22.5°` overhead limit), `maxPolarAngle={Math.PI / 2.22}` (`81°`, prevents clipping beneath the obsidian command floor).
- `minDistance={3.2}`, `maxDistance={20.0}`.
- `enablePan={true}` on desktop/tablet (clamped to `x ∈ [-8, 8], z ∈ [-6, 6]`), `enablePan={false}` on mobile `< 768px` (single-finger orbit + pinch zoom prevents accidental page scroll hijack).
- Any manual user pointer/touch drag immediately cancels an active preset lerp so the camera NEVER fights operator input.

---

## 2. Core Interaction State Machine

```mermaid
stateDiagram-v2
    [*] --> ChamberOverview: Route '/' mount (CAM-01 on Desktop / Active Wing on Mobile)
    ChamberOverview --> WingFocused: Scope switch (Real/Sim) or CAM-02/03/04 (keys 2/3/4)
    ChamberOverview --> EntitySelected: Click 3D device / DOM roster item / Incident row (CAM-05)
    WingFocused --> EntitySelected: Select device, probe marker, or incident (CAM-05)
    WingFocused --> ChamberOverview: Press '1' (CAM-01) or select Split Scope
    WingFocused --> WingFocused: Press 'R' (Reset current preset coordinates)
    EntitySelected --> EntitySelected: Select another device, subsystem, or incident; press 'R' to re-center CAM-05
    EntitySelected --> DeepLinkTransition: Click "Open in PhantomAI" / "Open Local Monitor" / "Open PhantomSim"
    EntitySelected --> ChamberOverview: Press 'Esc' or close GlassInspector
    DeepLinkTransition --> [*]: SpatialContextManager 7-step teardown barrier (<= 500 ms) -> Next Route
```

### Selection & Inspection Model (`OverviewSelection`)
Selection state is managed locally in `OverviewPage.tsx` (preserving clean state across WebGL context restoration, CSS 3D fallback, and breakpoint resizes):
- `{ kind: "none" }` — Default command overview; `GlassInspector` closed.
- `{ kind: "device"; source: DataSourceType; entityKey: string; deviceId?: string }` — Transitions to `CAM-05`, dims non-related nodes softly (`opacity 0.55` only within that wing), opens `GlassInspector` showing `DeviceIdentityPlate`, OS/IP/model code (`DeviceResponse` / `AgentSummaryResponse` / `SimulationNodeResponse`), live latency/loss/freshness, active anomalies on that device, and deep link (`/local-monitor`, `/sim`, or `/devices`).
- `{ kind: "probe-boundary"; hopKey: "dns_resolver" | "upstream_wan" | "external_target" }` — Transitions to `CAM-05` on the translucent marker in Real Wing, opens `GlassInspector` displaying observed probe RTT / `dns_rcode` / `internet_reachable` alongside an explicit epistemic notice: *"Inferred / Probe-Boundary Hop — NetPhantom observes probe responses only and does not claim ownership or direct instrumentation of upstream ISP/cloud devices."*
- `{ kind: "incident"; incidentId: string; source: DataSourceType; targetEntityKey: string | null }` — Transitions to `CAM-05` on the mapped `primary_device_id` node (or wing center if outside the `ADR-042` cluster cap), triggers on-demand `api.getIncidentDetail(incidentId)` (reusing PhantomAI's query key `["diagnostics", "incident-detail", incidentId]`), highlights the incident in the Lower Analytical Dock, and opens `GlassInspector` displaying `severity`, `status`, `root_cause_category`, `ADR-031` uncalibrated evidence-strength score (`is_calibrated_probability === false`), `evidence_count` (plus `blast_radius.affected_node_keys.length` ONLY once `IncidentDetailResponse` loads), and primary CTA **"Investigate in PhantomAI"** (`/ai?incident=<id>`).
- `{ kind: "subsystem"; subsystem: "postgres" | "polling" | "intelligence" }` — Transitions to `CAM-04`, opens `GlassInspector` with read-only runtime metadata from `SystemSettingsResponse` and `useUiStore.polling`, plus link to `/settings`.

---

## 3. Hover, Focus & Visual Feedback Rules

| Interaction | 3D Stage Feedback | DOM / Accessible Feedback |
| :--- | :--- | :--- |
| **Pointer Hover on 3D Hardware** | Cursor switches to `pointer`; hovered pedestal rim shifts subtly to `#60A5FA`; no bouncy scale-ups or neon outlines. | Compact non-blocking tooltip tag or live status line announces `<Device Name> · <Provenance> · <Status>`. |
| **Selected Entity** | Camera smoothly glides (`340 ms`, or 1-frame snap under reduced motion) to `CAM-05`; crisp `#2563EB` selection halo beneath pedestal. | Paired item in DOM Entity Roster receives `aria-pressed="true"`; `GlassInspector` opens with focus moved cleanly to inspector heading (`tabIndex={-1}`). |
| **Incident-to-Node Focus** | Clicking an incident row in Lower Command Dock (or Mobile Bottom Sheet) transitions to `CAM-05` on the mapped `primary_device_id` node (or wing center if outside the `<= 12` / `<= 6` cap) and pulses `DiagnosticSignalOverlay` once via `invalidate()`. | Inspector displays `IncidentSummaryResponse` immediately, enriches with `IncidentDetailResponse` (`blast_radius`) upon resolution, and provides *"Open Full 5-Tier Dossier in PhantomAI"*. |
| **Scope Switch (`Split` / `Real` / `Simulated`)** | Synchronizes with `useUiStore.environmentScope`: `split -> CAM-01`, `real -> CAM-02`, `simulated -> CAM-03`. Does NOT unmount or recreate `<Canvas>`. | Non-selected wing capsule minimizes; polite `aria-live="polite"` status announces active scope. |
| **Scene Route Transition** | Clicking deep links (`/local-monitor`, `/sim`, `/detect`, `/ai`, `/devices`, `/settings`) unmounts `OverviewPage`, triggering `SpatialEnvironmentShell` -> `SpatialContextManager.beginTeardown()` 7-step fail-closed barrier (`500 ms` timeout, `isContextLost() === true`) BEFORE the incoming route can allocate a WebGL context. | Standard React Router transition with zero lingering context leaks. |

---

## 4. Complete Keyboard & Mobile Composition Specification

### 4.1 Desktop Keyboard Shortcuts & Input-Focus Exclusions

All Overview single-key shortcuts pass through a single deterministic guard function **`isEditableOrModalFocus(event)`** defined in `overview-presets.ts`. Shortcuts (`1`, `2`, `3`, `4`, `R`, `I`, `D`, `[`, `]`) are **strictly ignored** whenever ANY of the following holds:
1. **Modifier key active:** `event.ctrlKey || event.metaKey || event.altKey` is true (guarantees zero conflict with browser reload `Ctrl+R`, browser tab switching `Ctrl+1..4`, or `AppShell.tsx`'s `Ctrl+\` sidebar toggle).
2. **IME composition or handled event:** `event.isComposing === true` or `event.defaultPrevented === true`.
3. **Editable / form control focus:** `event.target` or `document.activeElement` is (or resides inside) `<input>`, `<textarea>`, `<select>`, `[contenteditable="true"]`, `[role="textbox"]`, `[role="searchbox"]`, `[role="combobox"]`, or `[role="spinbutton"]`.
4. **Modal dialog active:** Any element matching `[role="dialog"][aria-modal="true"]` is currently mounted in the document (including `EnrollAgentDialog`, `AppShell` slide-over navigation drawer, or `SpatialBottomSheet` in `expanded` state; `Esc` remains exclusively handled by the active modal/sheet).

Every shortcut has a visible, pointer- and keyboard-activatable button equivalent (WCAG 2.2 SC 2.1.4 & SC 2.5.7):

| Key | Action | Distinct Behavior & WCAG 2.2 Justification |
| :--- | :--- | :--- |
| **`1`** | Select **`CAM-01`** (Command Overview) | Switches camera preset to dual-wing Command Overview (`SC 2.5.7`). |
| **`2`** | Select **`CAM-02`** (Real Local Wing) | Switches camera preset to Real Local Wing (`SC 2.5.7 / SC 2.1.1`). |
| **`3`** | Select **`CAM-03`** (Simulated Fleet Wing) | Switches camera preset to Simulated Fleet Wing (`SC 2.5.7 / SC 2.1.1`). |
| **`4`** | Select **`CAM-04`** (System Status Core) | Switches camera preset to north System Status Bridge (`SC 2.5.7 / SC 2.1.1`). |
| **`R`** | **Reset Current Camera View** | Resets manual orbit/pan/zoom drift back to the **currently active preset's** canonical coordinates (`CAM-01`..`CAM-05`; defaults to `CAM-01`). Distinct from `1`! |
| **`I`** | Toggle `GlassInspector` | Opens/closes contextual inspector panel (`SC 2.1.1`). |
| **`D`** | Cycle Lower Analytical Dock | Cycles Dock height: `collapsed -> compact -> expanded -> compact` (`SC 2.1.1`). |
| **`[` / `]`** | Cycle Spatial Entities | Selects previous / next entity in the accessible DOM Entity Roster and focuses `CAM-05` (`SC 2.1.1`). |
| **`Esc`** | Dismiss / Collapse | If an `[aria-modal="true"]` dialog or `expanded` mobile bottom sheet is open, defers to that modal's `Esc` handler; otherwise clears `selection` and closes `GlassInspector` (`SC 2.1.2`). |

---

### 4.2 Mobile Composition (`360px – 767px`), Safe-Area Handling & Viewport Resize Behavior

Overview's mobile composition reconciles `AppShell.tsx` (`56px` top header + optional `32px` Demo Sandbox banner + `56px` fixed bottom quick-nav bar at `z-30`) with Milestone 6.4.1's `SpatialEnvironmentShell.tsx` (`flex-col` container with `flex-1 min-h-0` Plane 0 stage) and `SpatialBottomSheet.tsx` (committed snap height classes `peek`, `half`, `expanded`)—eliminating any overlap or impossible percentage sum:

#### A. Exact Shell & Snap-State Height Budget

Define the mobile Overview container height (sitting cleanly between `AppShell`'s top header and fixed bottom quick-nav bar):

`H_shell = calc(100dvh - 56px - H_demo - 56px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))`  
*(with `100vh` fallback for older engines; `H_demo = 32px` when `session_mode === "DEMO_SANDBOX"` else `0px`)*

| Bottom Sheet Snap State | Committed `SpatialBottomSheet` Positioning & Height | Visible 3D Stage (`flex-1 min-h-0`) on `390×844` (Operator `H_shell=732px` / Demo `700px`) | Visible 3D Stage on `360×800` (Operator `H_shell=688px` / Demo `656px`) | 3D Render & Accessibility State |
| :--- | :--- | :--- | :--- | :--- |
| **`peek`** | `relative` flex child (above mobile nav bar); `h-[24vh] min-h-[148px] max-h-[220px]` (`203px` @ 844 / `192px` @ 800) | **`529px` (`72%` of `H_shell`)** / **`497px` (`71%`)** | **`496px` (`72%` of `H_shell`)** / **`464px` (`71%`)** | Interactive `mobile-lod` 3D (`frameloop="demand"`); shows active wing Readiness summary & open incidents count badge. |
| **`half`** *(Default on `innerHeight >= 700px`)* | `relative` flex child (above mobile nav bar); `h-[52vh] min-h-[280px] max-h-[540px]` (`439px` @ 844 / `416px` @ 800) | **`293px` (`40%` of `H_shell`)** / **`261px` (`37%`)** | **`272px` (`40%` of `H_shell`)** / **`240px` (`37%`)** | Interactive `mobile-lod` 3D (`frameloop="demand"`); tabbed Plane 3 solid content: Readiness & Telemetry, Incidents & Threats, Devices (complete fleet), Activity & System. |
| **`expanded`** | `fixed inset-x-0 bottom-0 z-40` modal over `z-30` backdrop & mobile nav bar; `h-[86vh] min-h-[420px] max-h-[92vh]` (`726px` @ 844 / `688px` @ 800) | **Covered (`0%` active)** | **Covered (`0%` active)** | **`frameloop="never"` (`0` renders/sec)** via `SpatialEnvironmentShell`; switches to `role="dialog"` (`aria-modal="true"`), marks background DOM `inert` + `aria-hidden="true"`, traps focus, `Esc` collapses to `half`. |

> **Reconciliation Note vs. Phase 6.4.0 (`NP-P64-08`):** Phase 6.4.0 describes a `42–50%` visual focal zone relative to an uncluttered canvas. Once `AppShell.tsx`'s persistent `112px` (`144px` in Demo Sandbox) mobile navigation bars and `SpatialBottomSheet.tsx`'s committed `52vh` `half` height are accounted for without modifying Milestone 6.4.1 components, `half` yields **`37–40%` of `H_shell` (`240–293px`)** and `peek` yields **`71–72%` of `H_shell` (`464–529px`)**. On short mobile viewports (`window.innerHeight < 700px`), `OverviewPage` initializes `mobileSheet.defaultSnap` to **`"peek"`** so the 3D Orbital Command Chamber never starts compressed below `240px` while `half` and `expanded` remain 1 tap (`>= 44×44px`) away.

#### B. Safe-Area Handling (`env(safe-area-inset-*)`)
- **Viewport Meta Prerequisite:** `frontend/index.html` currently declares `<meta name="viewport" content="width=device-width, initial-scale=1.0" />`. Milestone 6.4.2 updates this to `width=device-width, initial-scale=1.0, viewport-fit=cover` so notched/rounded iOS & Android devices expose real `env(safe-area-inset-*)` values (gracefully falling back to `0px` on desktop and non-notched browsers).
- **Horizontal Safe Areas:** Floating mobile Plane 2 pills (Real/Simulated toggle, `CAM-01..04` strip) apply `padding-left: max(12px, env(safe-area-inset-left))` and `padding-right: max(12px, env(safe-area-inset-right))` so landscape notches never clip buttons.
- **Bottom Safe Area:**
  - In **`peek` and `half`**, the Overview shell sits strictly above the `56px + env(safe-area-inset-bottom)` bottom navigation bar—zero overlap between the sheet and `AppShell`'s bottom quick nav.
  - In **`expanded`** (`fixed inset-x-0 bottom-0 z-40`), the bottom sheet's scrollable content well applies `padding-bottom: calc(16px + env(safe-area-inset-bottom))` and `scroll-padding-bottom: calc(72px + env(safe-area-inset-bottom))` so home-indicator gesture bars never obscure controls or focused elements (WCAG 2.2 SC 2.4.11).

#### C. Viewport Resize, Dynamic Address Bar & Orientation Behavior
1. **Dynamic Browser Chrome (`100dvh`):** Using `100dvh` (with `100vh` fallback) tracks mobile Safari/Chrome URL-bar collapse/expand smoothly without double vertical scrollbars or clipped sheets.
2. **Canvas Aspect & Demand Re-render on Resize:** `OverviewLifecycleBridge` observes the Plane 0 container via `ResizeObserver`. Every resize—whether from `peek ↔ half` sheet height transitions, portrait ↔ landscape rotation, or soft-keyboard show/hide—updates the R3F camera aspect/viewport and triggers a single `invalidate()` frame so the 3D chamber re-frames crisply with zero stretching.
3. **Breakpoint Crossing Continuity (`< 768px ↔ >= 768px`):** `SpatialEnvironmentShell` dynamically updates `lodTier` (`mobile` / `tablet` / `desktop`), `detailLevel` (`mobile-lod` / `high`), and `dpr` on `window.resize` without unmounting the WebGL context. `OverviewPage` keeps `selection`, `environmentScope`, `timeWindow`, and `activeDockTab` in React/Zustand state across resizes.
4. **Short-Viewport / Landscape / Soft-Keyboard Guard (`innerHeight < 600px` on `< 768px`):** The Plane 0 stage enforces `min-h-[160px]`; if a user opens an input filter inside the bottom sheet and the soft keyboard reduces visual viewport height, `SpatialBottomSheet` scroll containment keeps the active input visible (`scroll-padding-bottom`) while `Peek / Half / Expanded` buttons remain reachable.
