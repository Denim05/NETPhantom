# NETPHANTOM — PHASE 5.4 SCOPE REVALIDATION
## Audit-Only Architecture & Gap Assessment

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-AUDIT-P54` |
| **Date** | `2026-12-22` |
| **Branch / Baseline** | `main` at `78d048f` (Milestone 5.3: `4aa01b8`, CI Repair: `5f6e5a6`, Warning Cleanup: `78d048f`) |
| **Source Plan Audited** | `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` (`NP-PLAN-P5`, preserved untracked) |
| **Implementation Report Audited** | `docs/testing/MILESTONE_5_3_PHANTOMSIM_3D_SPATIAL_REPORT.md` |
| **Authorization Status** | **AUDIT ONLY** — Zero production code, schema, or dependency changes made. |

---

## Executive Recommendation

> **RECOMMENDATION: PROCEED WITH A REDUCED MILESTONE 5.4 SCOPE**

**Rationale:**  
In the original Phase 5 plan (`NP-PLAN-P5`), Milestone 5.3 was scoped as a 2D-only React Flow workbench and Milestone 5.4 was scoped to introduce the opt-in lazy 3D spatial topology mode plus Overview / Device Center integration. Because Milestone 5.3 was upgraded and delivered as a **3D-first Spatial Network Workbench** (`4aa01b8`), **roughly 80% of the original Milestone 5.4 scope is already complete, tested, and verified in CI (`5f6e5a6` / `78d048f`)**.

Re-running the original Milestone 5.4 scope would duplicate completed work. Conversely, deferring Milestone 5.4 entirely would leave two genuine, high-value gaps unclosed before Milestone 5.5 (Phase 5 Final Acceptance):
1. **Live Overview & Device Center integration verification** (explicitly required by original Milestone 5.4, wired at the API layer but not yet visually integrated with spatial hardware inspection or E2E verified against live Phase 5 persisted sessions).
2. **Custom Topology Spatial Editing & Persistent Layout** (add/remove nodes & links, link parameter editing, and accessible 3D floor repositioning persisted via existing `PUT /api/v1/simulations/networks/{id}` — explicitly noted as deferred in Milestone 5.3 §8).

This reduced Milestone 5.4 scope requires **zero PostgreSQL schema changes**, **zero Alembic migrations**, **zero new backend API endpoints**, and **zero new npm/pip dependencies**.

---

## 1. Original Milestone 5.4 Objectives (Extracted from `NP-PLAN-P5`)

Verified directly from `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` (lines 85–91):

- **Original Title:** *Milestone 5.4 — Opt-In Lazy 3D Spatial Topology Mode (`ADR-021`/`ADR-022`) & Overview / Device Center Integration*
- **Original Scope:**
  1. Add opt-in desktop `2D Graph | 3D Spatial` view toggle in PhantomSim consuming the exact same `TopologyGraphDTO` and existing 10-model PBR hardware library (`hardware_profile` mapping), with link health beams, node inspection click targets, and automatic WebGL/mobile fallback.
  2. Verify `Overview` (`Simulated` KPI block) and `Device Center` (`Virtual Simulation Nodes` tab) display live persisted `SIMULATED_ENGINE` data while keeping `Real Local Agents` and `Local Monitor` untouched.
- **Original Acceptance Criteria:**
  1. 3D topology remains strictly lazy-loaded desktop-only (`0` `<canvas>` on mobile `<768px`).
  2. Clicking any node in 2D or 3D synchronizes the exact same Concept C inspector and fault controls.

---

## 2. Current Milestone 5.3 Implementation Inventory (Verified Against Codebase)

Inspected directly in `frontend/src/` and `backend/app/` at `78d048f`:

| Capability | Verified File(s) | Status in `4aa01b8` / `78d048f` |
| :--- | :--- | :--- |
| 3D Network Scene | `frontend/src/components/spatial/phantomsim/PhantomSimScene.tsx`, `NetworkEnvironment.tsx`, `NetworkLightingRig.tsx` | **Implemented & verified** across 4 desktop/tablet viewports (`1920×1080` to `768×1024`). |
| 10-Model PBR Hardware Library Integration | `hardware-library.tsx` (`HardwareModelMesh`), `layout.ts` (`resolveHardwareModelForNode`), `NetworkDeviceModel.tsx` | **Implemented & verified** with shared `NetPhantomPbrMaterials` (disposed on unmount) + explicit schematic fallback for external/internet nodes. |
| Spatial Device Positioning | `layout.ts` (`computeSpatialNodePositions`) | **Implemented & verified** (`5 ms` for 50 nodes / 100 links). |
| 3D Network Connections | `NetworkConnection.tsx` | **Implemented & verified** (`NORMAL`, `DEGRADED`, `DISCONNECTED`, `UNKNOWN`; directional pulse only when `RUNNING` and `!reducedMotion`; `TubeGeometry` disposed cleanly). |
| Device & Link Selection | `NetworkDeviceModel.tsx`, `NetworkConnection.tsx`, `DeviceSelectionController.tsx`, `NetworkDeviceSelector.tsx` | **Implemented & verified** (3D click, 2D SVG click, directory click, `Escape` deselect). |
| 6 Camera Presets + Reset & Fit | `layout.ts` (`computeCameraPresetPose`), `SpatialCameraController.tsx`, `NetworkTelemetryOverlay.tsx` | **Implemented & verified** (`OVERVIEW`, `NETWORK_CENTER`, `GATEWAY`, `SECURITY`, `SERVER_RACK`, `SELECTED_DEVICE`, smooth interruptible damping, reduced-motion snap). |
| Session Lifecycle Controls | `SimulationControlDeck.tsx`, `PhantomSimPage.tsx` | **Implemented & verified** (`Create Session`, `Start`, `Pause`, `Resume`, `Step`, `Reset`, `Stop`, `1x/2x/5x` speed, HTTP 2s polling while `RUNNING`). |
| 5 Fault Modes + ADR-012 Isolation | `FaultInjectionPanel.tsx`, `phantomsim-store.ts`, `backend/app/repositories/fault_truth_repo.py` | **Implemented & verified** (mandatory confirmation dialog, opaque `fault_handle_id` receipts, zero `fault_type` leaks in telemetry/events/logs). |
| Genuine Persisted Telemetry | `FloatingTelemetryPanel.tsx`, `SpatialTelemetryTimeline.tsx` | **Implemented & verified** (Orbit `RadialHealthGauge`, `EditorialStatTile`, opaque Recharts timelines from PostgreSQL `network_metrics`). |
| Accessible 2D Fallback | `SpatialNetworkCanvas.tsx` (`AccessibleTopology2DFallback`) | **Implemented & verified** (keyboard-focusable SVG nodes/links sharing exact same DTOs + synchronized `SpatialInspector`). |
| Mobile Static Schematic Fallback | `PhantomSimPage.tsx`, `NetworkDeviceSelector.tsx`, `HardwareSchematicFallback.tsx` | **Implemented & verified** (`0` `<canvas>` at `390×844` & `360×800`, bottom-sheet inspector, zero horizontal overflow). |
| WebGL Lazy Loading | `SpatialNetworkCanvas.tsx`, `frontend/vite.config.ts` | **Implemented & verified** (`PhantomSimScene` `9.33 kB`, `r3f-drei-vendor` `380.44 kB`, `three-core` `764.66 kB` strictly deferred off initial load & mobile). |
| Custom Network Basic Editing | `NetworkScenarioGallery.tsx`, `SpatialInspector.tsx` | **Partial**: Create fixed 4-node lab, clone preset, delete custom network, and edit node `label`/`ip_label`/`base_latency_ms` implemented; node/link add/remove & layout repositioning not yet implemented. |
| Overview & Device Center Integration | `OverviewPage.tsx`, `DeviceCenterPage.tsx`, `backend/app/services/telemetry_service.py` | **Partial**: Backend queries & frontend tabs exist from Phase 3, but have not been visually upgraded with spatial hardware inspection or E2E verified against live Phase 5 simulation sessions. |

---

## 3. Completed-Versus-Pending Matrix

Classification key:  
**[A]** Required by original Milestone 5.4 | **[B]** Already completed in Milestone 5.3 | **[C]** New optional enhancement (justified by audit) | **[D]** Out of scope

| Capability / Item | Classification | Current State | Disposition for Milestone 5.4 |
| :--- | :---: | :--- | :--- |
| Lazy-loaded 3D Spatial Topology Mode (`ADR-021`/`022`) | **[B]** | Complete (`4aa01b8`) | **Preserve — do not duplicate** |
| 10-Model PBR Hardware Mapping + Schematic Fallback | **[B]** | Complete (`4aa01b8`) | **Preserve — do not duplicate** |
| `3D Spatial \| 2D Fallback` Synchronized View Toggle | **[B]** | Complete (`4aa01b8`) | **Preserve — do not duplicate** |
| 6 Camera Presets, Reset, Fit & Reduced-Motion Snap | **[B]** | Complete (`4aa01b8`) | **Preserve — do not duplicate** |
| Mobile `<768px` Zero-WebGL Static Schematics + Bottom Sheet | **[B]** | Complete (`4aa01b8`) | **Preserve — do not duplicate** |
| `Overview` (`Simulated` KPI block) Live Simulation Verification | **[A]** | API wired; E2E unverified with live M5.2/5.3 sessions | **Include in Reduced 5.4** |
| `Device Center` (`Virtual Simulation Nodes` tab + Spatial Hardware Drawer) | **[A]** | Table wired; lacks `SpatialHardwareViewport` & live E2E | **Include in Reduced 5.4** |
| Custom Topology Node/Link Add, Remove & Link Parameter Editing | **[C]** | Only node label/IP/base latency editable today | **Include in Reduced 5.4** |
| Freeform 3D Floor Drag-Reposition + Keyboard Nudge + Collision Guard | **[C]** | Deferred in M5.3 §8; `pos_x`/`pos_y` already persisted | **Include in Reduced 5.4** |
| Large Topology (25–50 Node) Readability & Label LOD Polish | **[C]** | Basic `<=16` cutoff exists; dense cluster tuning helpful | **Include in Reduced 5.4** |
| Installing `@xyflow/react` v12 (React Flow) | **[D]** | Superseded by 3D-First + Accessible SVG 2D fallback | **Exclude (unnecessary dependency)** |
| Live Local-Agent Topology Auto-Discovery / Blending with Sim | **[D]** | Violates strict `REAL_AGENT` / `SIMULATED_ENGINE` separation | **Exclude** |
| Phase 6 `PhantomTrace` / `PhantomDetect` / Phase 7 `PhantomAI` | **[D]** | Future phases | **Exclude** |

---

## 4. Genuine Remaining Engineering Gaps

Only gaps verified against the original plan (`NP-PLAN-P5`) or actual Milestone 5.3 code:

1. **Overview & Device Center Live Simulation Integration (`[A]`)**:
   - `OverviewPage.tsx` displays the `Simulated` KPI block via `GET /api/v1/telemetry/overview`, and `DeviceCenterPage.tsx` displays `Virtual Simulation Nodes` via `GET /api/v1/devices?source_type=SIMULATED_ENGINE`.
   - Neither page has been verified E2E against active Milestone 5.2/5.3 persisted simulation sessions, and `DeviceCenterPage.tsx` does not yet surface the existing lazy `SpatialHardwareViewport` (from the 10-model PBR library) or a quick jump link to inspect a virtual node inside `/sim`.
2. **Custom Topology Structural Editing (`[C]`)**:
   - Users can clone any preset or create a fixed 4-node custom lab, and edit an existing node's `label`, `ip_label`, and `base_latency_ms`.
   - Users cannot yet add a new node (picking `node_type` & `hardware_profile`), remove a node (with cascading link cleanup), add a link between two nodes, delete a link, or edit link `bandwidth_mbps` / `base_latency_ms` / `base_jitter_ms` / `base_packet_loss_pct` in the UI, even though `PUT /api/v1/simulations/networks/{id}` already supports full atomic graph replacement and validation.
3. **3D Spatial Repositioning & Layout Persistence (`[C]`)**:
   - `simulation_nodes.pos_x` and `simulation_nodes.pos_y` are already persisted in PostgreSQL and mapped deterministically by `computeSpatialNodePositions()`.
   - Adding an opt-in **Edit Layout** toggle for custom (non-preset) topologies allows pointer raycast dragging on the studio floor (`y = 0`) + accessible keyboard nudging (`ArrowUp/Down/Left/Right`) + minimum-distance collision clamping, with explicit **Save Layout** calling `PUT /api/v1/simulations/networks/{id}` (never mutating read-only presets).
4. **Large Topology (25–50 Node) Readability (`[C]`)**:
   - `PhantomSimScene.tsx` currently hides all non-selected labels when `nodes.length > 16`. Adding subtle hover/focus highlight dimming of unrelated links and optional "Show Gateway/Core Labels" keeps 50-node / 100-link topologies readable without frame drops.

---

## 5. Proposed Reduced Milestone 5.4 Architecture

All work builds strictly on top of existing Milestone 5.2 & 5.3 modules with zero duplicate simulation engines:

- **Spatial Editing Controller (`frontend/src/components/spatial/phantomsim/SpatialLayoutEditor.tsx`)**:
  - Activated only when `editMode === true` AND `!network.is_preset`.
  - Uses R3F pointer events on an invisible `y = 0` studio floor plane to reposition the selected custom node in world `(x, z)` space, automatically pausing `OrbitControls` during drag and applying a minimum `2.2`-unit separation clamp (`enforceMinNodeSpacing`) to prevent hardware overlap.
  - Exposes accessible keyboard nudge buttons / arrow-key shortcuts (`±0.5` world units) in `SpatialInspector` for screen-reader and keyboard-only operators.
  - Tracks `dirtyDraftNetwork` in `usePhantomSimStore` with explicit **Save Changes** (`PUT /api/v1/simulations/networks/{id}`) and **Discard** actions — never mutating backend state silently.
- **Custom Topology Builder Controls (`frontend/src/components/phantomsim/TopologyEditDrawer.tsx` or tab in `SpatialInspector`)**:
  - Add Node (validates `<= 50` nodes, unique `node_key`, `node_type`, `hardware_profile`, `ip_label`).
  - Remove Node (automatically removes incident links in draft before validation).
  - Add / Edit / Remove Link (validates `<= 100` links, `source !== target`, positive bandwidth, `0–100%` loss).
- **Overview & Device Center Integration**:
  - `DeviceCenterPage.tsx`: In the `Virtual Simulation Nodes` drawer, mount the existing lazy `SpatialHardwareViewport` (desktop `>=768px`, static `HardwareSchematicFallback` on mobile `<768px`) mapped to the device's `hardware_profile` / `device_type`, plus an "Open in PhantomSim" link to `/sim`.
  - `OverviewPage.tsx`: Verify live `Simulated` KPI block updates cleanly when a PhantomSim session runs, while `Real Local` remains 100% isolated (`NO_ACTIVE_AGENT` / real-only).

---

## 6. Database & API Impact

| Layer | Impact |
| :--- | :--- |
| **PostgreSQL Schema** | **ZERO changes.** `simulation_nodes.pos_x`, `pos_y`, `config`, and `simulation_links.*` already exist in `0001_initial_schema.py`. |
| **Alembic Migrations** | **ZERO migrations.** Remains at `0001_initial_schema (head)`. |
| **Backend REST APIs** | **ZERO new endpoints.** Reuses `PUT /api/v1/simulations/networks/{network_id}`, `GET /api/v1/telemetry/overview`, `GET /api/v1/devices?source_type=SIMULATED_ENGINE`, and `GET /api/v1/telemetry/series?source_type=SIMULATED_ENGINE`. |
| **Frontend Dependencies** | **ZERO new packages.** Uses existing React 19, Three.js, R3F v9, Drei v10, Zustand, TanStack Query, Tailwind CSS 4. |
| **Local Agent** | **ZERO changes.** |

---

## 7. Security & Provenance Implications

- **Preset Read-Only Enforcement**: Edit Layout and Add/Remove Node/Link controls are disabled on `is_preset === true` networks (UI + backend `403` defense-in-depth); operators must clone a preset first.
- **RBAC & Demo Sandbox Isolation**: Demo Sandbox users can only edit/save custom topologies they cloned/created within their own sandbox session; cross-operator edits remain blocked with HTTP `403`.
- **REAL_AGENT / SIMULATED_ENGINE Separation**: Device Center strictly keeps `Real Local Agents` and `Virtual Simulation Nodes` on separate tabs/queries; Overview never blends real and simulated KPIs.
- **ADR-012 Blind Ground-Truth Isolation**: Zero fault metadata added to any topology, device, or overview DTO.

---

## 8. Performance Considerations

- **256 MB Backend Envelope**: Unchanged — zero new backend dependencies, zero new background loops.
- **Frontend Bundle**: Zero new libraries; `three-core` (`764.66 kB`) and `r3f-drei-vendor` (`380.44 kB`) remain strictly lazy-loaded desktop-only (`0` bytes on mobile `<768px`).
- **3D Drag Performance**: Raycast floor plane is mounted only while `editMode && draggingNodeKey !== null`; zero per-frame React state churn during normal viewing.
- **50-Node / 100-Link Target**: Collision spacing clamp runs in $O(N)$ (`N <= 50`, `< 0.1 ms` per drag event).

---

## 9. Testing & Acceptance Criteria (For Proposed Reduced 5.4)

1. **Automated Unit & Component Tests (`vitest`)**:
   - Minimum-spacing collision clamp & world-to-persisted coordinate round-trip (`pos_x`/`pos_y`).
   - Add/remove node & link draft validation (`<=50` nodes, `<=100` links, self-loop rejection, preset read-only guard).
   - Keyboard nudge repositioning accessibility.
   - `DeviceCenterPage` renders `SIMULATED_ENGINE` devices with static schematic fallback on `<768px` and never mixes `REAL_AGENT` rows.
2. **Backend Regression**: Full PostgreSQL 16 suite (`61/61`) + `ruff` + strict `mypy` remain 100% green.
3. **Live Browser Verification**:
   - Clone preset → Edit Layout (reposition + add/remove node/link) → Save (`PUT`) → Reload page → verify persisted coordinates & structure → Start session & confirm simulation steps cleanly.
   - Verify `Overview` (`Simulated` block) and `Device Center` (`Virtual Simulation Nodes` tab + hardware drawer) reflect live persisted simulation metrics at desktop (`1440×900`) and mobile (`390×844`, `0` `<canvas>`).

---

## 10. Dependencies & Risks

| Risk | Likelihood | Mitigation |
| :--- | :---: | :--- |
| Editing a custom topology while a session is active causes node/link ID mismatch | Medium | Lock structural editing while a session is `RUNNING` (require `STOP` or start a fresh session after saving topology changes). |
| World `(x, z)` ↔ persisted `(pos_x, pos_y)` scale drift on repeated saves | Low | Persist normalized studio coordinates directly (`pos_x = x * 40`, `pos_y = z * 40`) with inverse projection verified by unit round-trip test. |
| Mobile `<768px` accidentally mounting WebGL in Device Center drawer | Low | Reuse `SpatialHardwareViewport` which already enforces `<768px` static `HardwareSchematicFallback`. |

---

## 11. Recommended Milestone Breakdown (Remaining Phase 5)

1. **Milestone 5.4 (Reduced Scope — Recommended)**:
   - Custom topology structural editing (add/remove nodes & links, link parameters) + opt-in 3D floor drag/keyboard repositioning with collision guard & `PUT` persistence.
   - `Overview` & `Device Center` live simulation integration + spatial hardware drawer verification.
   - Large-topology (25–50 node) readability polish.
2. **Milestone 5.5 (Unchanged from `NP-PLAN-P5`)**:
   - Full Phase 5 end-to-end verification across all 5 presets and all 5 fault modes (Operator + Demo Sandbox), 50-node/100-link performance & 256 MB memory verification, ADR-012 blind audit, full regression sweep, and `docs/testing/PHASE_5_PHANTOMSIM_ACCEPTANCE_REPORT.md`.

---

## 12. Explicit Exclusions

The following are **explicitly excluded** from Milestone 5.4:
- Installing `@xyflow/react` (React Flow) — superseded by Milestone 5.3's 3D-first workbench + accessible 2D SVG fallback.
- Any PostgreSQL schema changes or Alembic migrations.
- Any new backend REST endpoints or WebSocket transport requirements.
- Any Local Agent changes or live-agent-to-simulation blending.
- Any Phase 6 (`PhantomTrace` / `PhantomDetect`) or Phase 7 (`PhantomAI`) features.
- Rewriting or redesigning any accepted Milestone 5.3 component.
