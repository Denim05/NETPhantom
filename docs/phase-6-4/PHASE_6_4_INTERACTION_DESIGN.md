# NetPhantom — Phase 6.4 Spatial Interaction Design
## Operational Navigation, Inspection & Diagnostic Drill-Down

- **Document ID:** `NP-P64-06`
- **Guiding Principle:** Every 3D and spatial interaction must answer a concrete operational question faster than a static table. Zero gratuitous motion; zero hidden critical controls.

---

## 1. Camera System & Spatial Navigation

### 1.1 Orbit Camera Ergonomics (`SpatialCameraController`)
- **Orbit:** Left-click drag (damping factor `0.08`, polar angle clamped `[0.22 rad, 1.38 rad]` so the camera never clips below the studio floor).
- **Pan:** Right-click drag / `Shift + Left-click drag` bounded within scene radius `R` so users can never lose the topology off-screen.
- **Zoom:** Scroll wheel / pinch clamped to `[minDistance = 2.8, maxDistance = 36]` (topology) or `[2.0, 8.5]` (single appliance).
- **Smooth Preset Transitions:** Camera position and look-at target interpolate smoothly over `340ms` (`cubic-bezier(0.22, 1, 0.36, 1)`). Under `prefers-reduced-motion: reduce`, camera snaps cleanly in `1` frame while preserving direct user orbit/pan/zoom and accessible DOM controls inside the live 3D scene.

### 1.2 Standard Camera Presets
- **Single Hardware Stage (`LocalMonitorPage` / `DeviceCenterPage`):**
  - `CAM-01 · Overview` (3/4 isometric studio angle)
  - `CAM-02 · WAN / Gateway` (close-up on WAN RJ45/SFP+ uplinks)
  - `CAM-03 · LAN Interfaces` (faceplate port matrix inspection)
  - `CAM-04 · Security Module` (bezel & diagnostic status block — fixed single-line `whitespace-nowrap` pill per Stage 6 polish item)
- **Topology & Blast-Radius Stages (`PhantomSimPage` / `PhantomAIPage`):**
  - `Overview` (auto-framed bounding sphere of all nodes)
  - `Top-Down` (orthographic-feel high elevation for dense 30–50 node graphs)
  - `Core Focus` (frames gateway/router/DNS backbone)
  - `Selected / Root Focus` (frames clicked device or `blast_radius.suspected_root_entity`)
  - `Edge Links` (low grazing angle emphasizing conduit health & congestion)
  - `Reset View` (`R` keyboard shortcut)

---

## 2. Hover, Selection & Focus Dimming Hierarchy

| Interaction State | 3D Hardware Visual Feedback | Connection Visual Feedback | HUD / Panel Feedback |
| :--- | :--- | :--- | :--- |
| **Idle (Default)** | Realistic studio reflections; LED reflects true backend state | Nominal `r = 0.036` colored by live health | Standard `GlassInspector` summary |
| **Hover (Pointer / Focus)** | Subtle `1.02x` micro-elevation + cool blue floor selection ring (`#60A5FA`) | Link thickens to `r = 0.056` | Lightweight **Contextual Tooltip** near cursor/node (`name`, `IP`, `latency`, `packet loss`, `open anomalies`) |
| **Selected (Click / Enter)** | Crisp `#3B82F6` base ring; camera smoothly frames device; non-adjacent nodes dim softly (`opacity 0.55`) | Adjacent links highlight (`r = 0.056`) | Docked `GlassInspector` opens device telemetry, hardware specs, and linked incidents/anomalies |
| **Blast-Radius Active (PhantomAI / Incident Selected)** | `suspected_root_entity` receives Crimson/Amber beacon + hairline `ROOT` pin; `affected_node_keys` get floor impact halos; unaffected nodes dim (`opacity 0.40`) | `affected_link_ids` elevate (`r = 0.068`, high-contrast amber/crimson) | Inspector locks onto Layer 3 Verdict, cited Tier 1 evidence rows, and 1-click `[EV-ID]` jump |

---

## 3. Cross-Panel Evidence Citation Linking (`PhantomAI`)

One of NetPhantom's signature interactions bridges **Tier 4 Explanations**, **Tier 1 Observed Evidence**, and **3D Spatial Topology**:
1. Clicking any `[EV-xxxxxxxx]` citation badge in the Tier 4 Explanation or Scoped Incident Q&A:
   - Smoothly scrolls to and highlights the exact row in the **Tier 1 Observed Facts** solid table (`2px` `#60A5FA` left border flash for `1.2s`).
   - If the evidence references a device/node in the active **Spatial Blast-Radius Stage**, focuses the 3D camera onto that device!
2. Clicking any node in the **Spatial Blast-Radius Stage**:
   - Filters/highlights the Tier 1 Evidence rows and Tier 2 Linked Anomalies associated with that node.

---

## 4. Expandable Spatial Panels & Safe Operational Controls

- **Collapsible Inspector & Stage:** On desktop (`>=1280px`), users can collapse the right-hand `GlassInspector` (`I` shortcut) to inspect large 50-node topologies full-width, or collapse the 3D Blast-Radius Stage on `PhantomAIPage` when focusing exclusively on evidence tables and Q&A.
- **Destructive / State-Changing Action Guards:**
  - Fault Injection in `PhantomSim` preserves its mandatory confirmation dialog (`FaultInjectionModal`) and opaque handle display (`ADR-012`).
  - Incident status transitions (`Investigate`, `Mark Resolved`, `Dismiss`) display explicit state-machine feedback (`M63-F07`: terminal `RESOLVED`/`DISMISSED` incidents disable transition buttons cleanly and never falsely offer reopening).
  - Read-Only Policy Reminder: Every Tier 5 recommendation list retains the visible non-remediation disclaimer (*"Verify manually before acting. NetPhantom is read-only and never modifies network settings."*).

---

## 5. Keyboard Shortcuts (Non-Conflicting, Disabled in Text Inputs)

| Key | Action | Scope |
| :--- | :--- | :--- |
| `R` | Reset 3D camera to Overview preset | Active 3D stage |
| `1`–`4` | Jump to `CAM-01`..`CAM-04` (or topology presets) | Active 3D stage |
| `Tab` / `Arrow` | Cycle focus across accessible device list overlay | All spatial views |
| `Enter` | Inspect focused device in `GlassInspector` | All spatial views |
| `Esc` | Clear selection / close drawer / exit Edit Mode | Global |
| `I` | Toggle `GlassInspector` panel | PhantomSim / PhantomAI |
