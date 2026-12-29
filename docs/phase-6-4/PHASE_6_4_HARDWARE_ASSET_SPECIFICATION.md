# NetPhantom — Phase 6.4 3D Hardware Asset Specification
## Industrial PBR Hardware Library & Signal Primitives

- **Document ID:** `NP-P64-05`
- **Registry Source:** `frontend/src/components/spatial/hardware-registry.ts` & `hardware-library.tsx`
- **Format & Licensing:** 100% original NetPhantom Three.js Procedural PBR assets (zero external `.glb` download stalls, zero third-party license ambiguity, lazy-loaded inside `hardware-library` Vite chunk).

---

## 1. Material Calibration Matrix (Physical Believability)

Every appliance adheres to strict physically based material contrast so metal, polymer, glass, rubber, and recessed diodes read unmistakably as manufactured network equipment:

| Material Slot | Base Hex | Metalness | Roughness | Extra PBR Properties | Visual Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `obsidianMetal` | `#0E131E` | `0.76` | `0.32` | — | Primary powder-coated steel chassis |
| `graphiteMetal` | `#171E2D` | `0.82` | `0.28` | — | Structural rack ears, rear casing, frame |
| `brushedTitanium` | `#222C3F` | `0.90` | `0.21` | — | Front machined faceplates, drive latches |
| `anodizedAluminium` | `#2E3A4F` | `0.88` | `0.24` | — | Heatsink fins, workstation/laptop unibody |
| `smokedGlass` | `#0B1220` | `0.08` | `0.07` | `clearcoat: 1.0`, `opacity: 0.76` | Status bezel lenses, inspection slits |
| `mattePolymer` | `#111622` | `0.14` | `0.74` | — | Cable boots, AP base diffuser, internal shrouds |
| `rubber` | `#080A0F` | `0.04` | `0.94` | — | Chassis feet, strain-relief grommets |
| `portShield` / `sfpCage` | `#7C8DA6` / `#9FB0C7` | `0.94–0.95` | `0.17–0.20` | — | Reflective stainless RJ45 shields & SFP+ cages |
| `portCavity` / `louverSlot` | `#05070C` | `0.10–0.18` | `0.88–0.92` | — | Deep recessed dark port interiors & air vents |
| `ledIndicator` | State-bound | `0.10` | `0.15` | `emissiveIntensity: 0.12–2.0` | **Tiny 2–4mm diodes ONLY** (never whole panels) |

### Strict LED & Emissive Rule
- `ONLINE`: Emerald `#10B981`, intensity `2.0`, subtle 0.8 Hz heartbeat pulse ONLY when real agent heartbeat is fresh or simulation is `RUNNING`.
- `DEGRADED` / `PENDING`: Amber `#F59E0B`, intensity `1.45`, steady (no frantic blinking).
- `REVOKED` / `CRITICAL`: Crimson `#EF4444`, intensity `1.55`, steady or slow warning cadence.
- `OFFLINE` / `NO_ACTIVE_AGENT`: Unlit slate `#334155`, intensity `0.12`, **strictly zero pulse**.

---

## 2. Complete 11-Model Hardware Catalog + Connections & Signals

| # | Asset ID | Hardware Type | Real-World Proportions (Three.js units, 1u ≈ 0.5m) | Distinguishing Manufactured Details | Triangle Budget |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `NP-3D-GW-01` | **Enterprise Gateway** *(Committed)* | `1.92 × 0.24 × 1.08` (1U rack) | Rack ears with mounting slots, 8× RJ45 (2 WAN + 6 LAN) with metallic shields, 2× SFP+ cages, smoked-glass status bezel, 14 intake louvers. | `<= 2,200` |
| 2 | `NP-3D-RTR-01` | **Network Router** *(Committed)* | `1.88 × 0.24 × 1.12` (1U) | 4× 10G SFP+ WAN optical cages, RJ45 console port, angled side intake vents, dual-PSU status LEDs, brushed titanium top chamfer. | `<= 1,900` |
| 3 | `NP-3D-SW-01` | **Network Switch** *(Committed)* | `1.94 × 0.24 × 1.02` (1U) | Instanced dual-row 24-port RJ45 matrix, 4× SFP+ 10G uplinks, micro port-activity LED row, titanium bezel. | `<= 2,600` (instanced) |
| 4 | `NP-3D-FW-01` | **Firewall Appliance** *(Committed)* | `1.86 × 0.26 × 1.04` (1U) | Sculpted chamfered obsidian security faceplate, HA sync pair ports, tamper-evident lock recess, recessed diagnostic LED bar. | `<= 1,800` |
| 5 | `NP-3D-RACK-01` | **Server Rack** *(Committed)* | `1.20 × 2.20 × 1.15` (42U scaled) | Anodized steel frame, perforated front glass-framed door, vertical U-rails, 6 populated 1U/2U blades with aligned micro LEDs. | `<= 3,200` (instanced) |
| 6 | `NP-3D-SRV-01` | **1U Compute Server** *(Committed)* | `1.88 × 0.25 × 1.32` (1U) | 8 hot-swap NVMe drive trays with brushed aluminum release latches, perforated front intake, recessed UID/health LEDs. | `<= 2,100` |
| 7 | `NP-3D-CGW-01` | **Cloud Gateway / Upstream Edge** *(NEW in 6.4)* | `1.45 × 0.42 × 1.05` (2U Edge) | Stacked dual-blade edge transit chassis with recessed smoked-glass optical bridge, 4× QSFP28 fiber cages, subtle vertical air plenum, electric-blue fiber link-up micro-diodes. Represents simulated or explicitly documented virtual upstream-edge nodes (`SIMULATED_ENGINE` / `PhantomSim` WAN presets). Never fabricated as an observed `REAL_AGENT` device. | `<= 2,000` |
| 8 | `NP-3D-AP-01` | **Wireless Access Point** *(Committed)* | `0.86 × 0.14 × 0.86` (Disc) | Low-profile chamfered anodized disc, recessed concentric status diffuser ring, subtle top-center beacon. | `<= 1,200` |
| 9 | `NP-3D-WS-01` | **Engineering Workstation** *(Committed)* | `0.52 × 1.02 × 0.96` (Tower) | Vertical dark aluminum intake fins, recessed smoked-glass vertical slit, chamfered top I/O bay. | `<= 1,500` |
| 10 | `NP-3D-LAP-01` / `NP-3D-IOT-01` | **Endpoints (Laptop & IoT Edge)** *(Committed)* | Laptop `0.78×0.48×0.56`; IoT `0.48×0.24×0.36` | CNC unibody aluminum laptop with slim obsidian lid; DIN-rail finned heatsink IoT unit with dual articulated SMA antennas & Ethernet port. | `<= 1,400` each |
| 11 | **Network Connections** | **Curved Spatial Conduits** *(Committed & Extended)* | Quadratic Bezier `TubeGeometry` (`r = 0.036–0.068`) | Matte rubber/polymer jacket tinting cleanly by link state (`NORMAL` emerald, `DEGRADED` amber, `DISCONNECTED` crimson, `UNKNOWN` slate); optional directional packet bead ONLY when `RUNNING`; elevated `r = 0.068` highlight on `blast_radius.affected_link_ids`. | `<= 450` per link |
| 12 | **Diagnostic Signal Visualization** | **Blind Diagnostic Overlay** *(NEW in 6.4)* | Floor ring (`r = 0.85–1.25`) + hairline telemetry stem | Floor-level soft propagation halo around `affected_node_keys`; crisp crimson/amber focus ring around `suspected_root_entity`; vertical hairline pin linking hardware to floating `EV` metric pill. **Zero `FaultScenario` inputs (`ADR-012`).** | `<= 300` per highlighted node |

---

## 3. Dual-LOD Mobile Geometry & CSS 3D Non-WebGL Schematic Parity

1. **Mobile Simplified 3D LOD (`detailLevel="mobile-lod"`):** All 11 hardware models (including `NP-3D-CGW-01`) implement a lightweight `mobile-lod` geometry tier (`250–650` triangles, baked floor contact disc, `<= 60` total scene draw calls) used by default on WebGL-capable mobile viewports (`<768px`) per `ADR-034` and `ADR-038`.
2. **Non-WebGL Spatial Fallback (`HardwareSchematicFallback.tsx`):** Every 3D model (including `NP-3D-CGW-01`) also ships with a matching precision vector blueprint schematic rendered inside the **CSS 3D Perspective Spatial Fallback**. This fallback is triggered **exclusively** by:
   - Unsupported WebGL in the browser,
   - Failed bounded WebGL context restoration (after the 7-step recovery policy), or
   - An explicitly user-selected separate *"Static 2D/CSS Schematic Mode"* toggle.
   `prefers-reduced-motion: reduce` keeps the WebGL 3D scene mounted and static (disabling continuous animation and camera interpolation) rather than switching WebGL-capable users to CSS fallback.
