# NetPhantom — Spatial Visualization Architecture (2D React Flow + Optional 3D React Three Fiber)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-PG-04` |
| **Status** | Architecture Approved for Phase 5 (`2026-12-22`, `ADR-021`/`ADR-022` — **NO 3D / REACT FLOW PACKAGES INSTALLED IN PHASE 4**) |
| **Target Modules (Phase 5+)** | 1. **PhantomSim (`/sim`)** — Main interactive 3D topology experience; 2. **Device Center (`/devices`)** — Optional spatial device inspection; 3. **Overview (`/`)** — Small, restrained network visualization when actual topology data is available |
| **Date** | `2026-12-22` |
| **Traceability** | `SIM-001`–`SIM-012`, `ADR-011`, `ADR-012`, `10_PHANTOMSIM_DESIGN.md`, `15_RESPONSIVE_DESIGN.md`, `16_ACCESSIBILITY_GUIDELINES.md` |

---

## 1. Core Architectural Principle: One Canonical Topology Graph, Multiple Viewports

Every node, link, health state, fault indicator, and directional packet pulse rendered in 2D or 3D MUST originate exclusively from **real PostgreSQL / FastAPI application state** (`simulated_networks`, `simulation_nodes`, `simulation_links`, `devices`, and live `TickTelemetryFrame` / `NetworkX` correlation outputs).

> [!CAUTION]
> **Zero Decorative 3D Rule**: NetPhantom will NEVER render disconnected spinning globes, abstract cyber-meshes, or hardcoded demo nodes detached from application data. If no topology or enrolled device exists, the spatial viewport displays an honest empty state.

```mermaid
flowchart LR
    DB["PostgreSQL 16 + FastAPI\nsimulated_networks / simulation_nodes /\nsimulation_links / devices / live ticks"] --> DTO["Canonical TopologyGraphDTO\n(Single Frontend Source of Truth)"]
    DTO --> Store["Zustand Topology Selection\n& Live Telemetry Overlay Store"]
    Store --> V2D["2D Accessible Editor\n@xyflow/react v12\n(Default Desktop >= 768px)"]
    Store --> V3D["3D Spatial Viewport (Opt-In)\nReact Three Fiber v9 + Three.js\n(Lazy Chunk, WebGL2)"]
    Store --> VMob["Mobile Topology List\n+ 80vh Bottom Sheet\n(Default Mobile < 768px)"]
    Store --> A11y["Accessible Node & Link\nKeyboard Directory\n(WCAG 2.2 SC 2.5.7)"]
```

---

## 2. Library Evaluation & React 19 Compatibility Audit

| Library | Proposed Role | React 19 Compatibility | Est. Bundle Size (Gzip) | Chunk Strategy | Verdict |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **`@xyflow/react` (v12.x)** | Primary 2D interactive topology editor & PhantomAI blast-radius subgraph | **Verified React 19 compatible** (recent 12.x releases fix external-store peer warnings; Tailwind v4 compatible via global CSS layer import) | `~55–65 kB` | Route-lazy chunk (`topology-2d-vendor`) — **0 kB on `/login` & `/`** | **APPROVED BASELINE (Phase 5)** — Already in approved Phase 0 tech stack |
| **`three` (`^0.172+`)** | Core WebGL2 scene graph, procedural geometries, instanced traffic particles, raycasting | Framework-agnostic | `~115–155 kB` | Strictly opt-in lazy chunk (`spatial-3d-vendor`) loaded ONLY when user clicks `3D Spatial` | **PROPOSED (`ADR-021`)** — Zero initial bundle penalty |
| **`@react-three/fiber` (`^9.x`)** | Declarative React 19 reconciler binding `TopologyGraphDTO` directly to Three.js scene objects | **R3F v9 is explicitly built for React 19** (`v8` is React 18 only and MUST NOT be installed!) | `~40–55 kB` | Same lazy `spatial-3d-vendor` chunk | **PROPOSED (`ADR-021`)** — Pin strictly to `^9.x` |
| **`@react-three/drei` (`^10.x` R3F v9-compatible)** | Granular helpers ONLY: `OrbitControls`, `Line`, `Html` (restrained HUD labels), `Grid`, `ContactShadows` (or lightweight plane grid) | Must match R3F v9 major release; **import granularly** to preserve tree-shaking | `~18–35 kB` (tree-shaken subset; >100 kB if wildcard imported!) | Same lazy `spatial-3d-vendor` chunk | **PROPOSED (Strict granular imports only)** |

### 2.1 Explicit Non-Goals (Avoided Bloat)
- **NO** `@react-three/postprocessing` / heavy full-screen UnrealBloom passes in v1 (adds GPU bandwidth, shader compilation stalls, and low-end laptop lag; crisp emissive material accents + selective specular edge shading look cleaner and run at steady 60 FPS).
- **NO** external multi-megabyte `.glb` / `.gltf` 3D CAD assets downloaded from third-party CDNs (breaks offline/Embarko CSP reliability and balloons bundle weight). All 6 hardware models are constructed as **clean, low-poly procedural/instanced Three.js geometries (`< 120` triangles per device, `~4 kB` TypeScript total!)**.

---

## 3. Shared Canonical Topology Data Model (`TopologyGraphDTO`)

Designed for **100% alignment** with the already-migrated PostgreSQL tables (`backend/app/models/simulation.py` and `backend/app/models/device.py`) so **zero breaking schema changes** are required:

```ts
export type TopologyProvenance = "REAL_AGENT" | "SIMULATED_ENGINE";

export type CanonicalDeviceRole =
  | "endpoint"
  | "router"
  | "server"
  | "dns_service";

// Visual hardware silhouette rendered in 3D & 2D icons (stored in SimulationNode.config.hardware_profile)
export type HardwareVisualModel =
  | "router"
  | "switch"
  | "server"
  | "wireless_ap"
  | "workstation"
  | "iot_endpoint";

export type OperationalHealthState =
  | "HEALTHY"
  | "DEGRADED"
  | "CRITICAL"
  | "DOWN"
  | "OFFLINE"
  | "UNAVAILABLE";

export interface TopologyNodeDTO {
  id: string;                        // UUID (simulation_nodes.id or devices.id)
  nodeKey: string;                   // e.g. "rtr-core-1"
  label: string;                     // Human-readable name
  provenance: TopologyProvenance;    // Strictly REAL_AGENT or SIMULATED_ENGINE
  role: CanonicalDeviceRole;         // Exact backend DB DeviceType enum
  hardwareModel: HardwareVisualModel;// Resolved from config.hardware_profile or role fallback
  ipLabel: string | null;            // Monospace IPv4/IPv6
  position2D: { x: number; y: number }; // Persisted pos_x / pos_y in PostgreSQL
  elevationTier: 0 | 1 | 2;          // Derived deterministic 3D Y-layer (0=Access/Endpoints, 1=Routing/Switch, 2=Core/Services)
  health: OperationalHealthState;
  hasActiveFault?: boolean;          // Shown ONLY in PhantomSim editor, NEVER leaked into PhantomAI blind eval (ADR-012)
  metrics: {
    latencyMs: number | null;
    packetLossPct: number | null;
    jitterMs: number | null;
    utilizationPct: number | null;
    dnsRcode?: string | null;
    lastUpdatedAt: string | null;
  };
}

export interface TopologyLinkDTO {
  id: string;                        // UUID (simulation_links.id or derived real hop link)
  sourceNodeId: string;
  targetNodeId: string;
  bandwidthMbps: number | null;
  activeLoadMbps: number | null;
  utilizationPct: number | null;
  effectiveLatencyMs: number | null;
  effectiveLossPct: number | null;
  state: "UP" | "DEGRADED" | "DOWN" | "UNAVAILABLE";
  flowDirection: "source_to_target" | "target_to_source" | "bidirectional" | "none";
  isChokePoint?: boolean;            // Highlighted from NetworkX correlation blast radius
}

export interface TopologyGraphDTO {
  schemaVersion: "netphantom.topology.v1";
  provenance: TopologyProvenance;
  networkId: string;
  networkName: string;
  tickNumber: number | null;
  nodes: TopologyNodeDTO[];          // Capped <= 50 per SIM-010
  links: TopologyLinkDTO[];          // Capped <= 100 per SIM-010
}
```

### 3.1 Deterministic 2D → 3D Coordinate Projection
React Flow stores persisted `(pos_x, pos_y)` coordinates in PostgreSQL `simulation_nodes`. The 3D Spatial Viewport projects the **exact same coordinates** deterministically onto an architectural 3-tier plane:
- `X_3d = (pos_x - centerX) * 0.015`
- `Z_3d = (pos_y - centerY) * 0.015`
- `Y_3d`: Subtle architectural elevation encoding network hierarchy (`0.0` for Endpoints/Workstations/IoT, `0.65` for Switches/Wireless APs/Access Routers, `1.30` for Core Routers/Servers/DNS Services) with crisp vertical drop-guide lines to a faint dark reference floor plane (`y = -0.35`).
- Editing a node's position in 2D React Flow updates `pos_x`/`pos_y` and immediately reflects in 3D Spatial Mode without maintaining two divergent layout systems!

---

## 4. Realistic 3D Network Infrastructure Hardware Models (Phase 5+ Requirement)

Per stakeholder approval (`2026-12-22`, Relay-inspired visual direction), all 6 hardware models MUST look like **recognizable, physically credible network infrastructure** — **not** abstract decorative geometric cubes or spheres — while remaining performance-budgeted via instanced meshes (`<= 25` total draw calls at 50 nodes / 100 links):

### 4.1 Approved Spatial Surfaces (Phase 5+ Only — Strictly Data-Bound)
1. **PhantomSim (`/sim`)**: Main interactive 3D network topology workspace (paired with accessible 2D React Flow editor via one shared `TopologyGraphDTO`).
2. **Device Center (`/devices`)**: Optional spatial hardware inspection inside the Device Detail view for recognizable device-class visualization.
3. **Overview (`/`)**: Small, restrained network visualization shown **only** when actual real or simulated topology data is available (honest empty state otherwise — zero decorative filler).

### 4.2 Six Recognizable Hardware Models & Realistic Cabling
All 6 models share a unified **Matte Dark Anodized Chassis + Precision Emissive Status LED Bar + Realistic Curved Network Cables/Connections** aesthetic and fit within a `~1.0 × 1.0 × 1.0` normalized bounding box for consistent raycast hitboxes:

| Hardware Model | `config.hardware_profile` | Fallback DB `DeviceType` | Procedural Silhouette Geometry | Triangle Budget | Live Telemetry Visual Binding |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **1. Router** | `"router"` | `router` | Low-profile chamfered enterprise chassis + dual angled antenna stubs or dual WAN/LAN optical ports + front status LED strip | ~84 tris | Front LED bar color/pattern = health; top utilization ring arc fills `0–100%` |
| **2. Switch** | `"switch"` | `router` *(opt. `ADR-022`)* | Wide 1U rackmount slab with 8 recessed port indicators across front bevel + rack-ear flanges | ~96 tris | Individual front port LEDs map to connected link states (`UP`/`DEGRADED`/`DOWN`) |
| **3. Server** | `"server"` | `server` / `dns_service` | Vertical stacked 2U/4U blade tower with subtle vent slats + glowing top service crest (`Globe` ring badge when `role === "dns_service"`) | ~108 tris | Chassis side telemetry strip pulses proportionally to load; DNS failure turns service crest red + warning triangle billboard |
| **4. Wireless AP** | `"wireless_ap"` | `router` *(opt. `ADR-022`)* | Sleek circular ceiling-mount saucer disc with recessed concentric signal ring | ~76 tris | Subtle concentric floor projection ring expands/dims by signal health (`DEGRADED` turns amber dashed) |
| **5. Workstation** | `"workstation"` | `endpoint` | Angled minimalist desktop monitor + slim base pedestal | ~68 tris | Display panel tint reflects endpoint reachability (`#10B981` nominal, `#F59E0B` high RTT/loss, `#EF4444` partitioned) |
| **6. IoT Endpoint** | `"iot_endpoint"` | `endpoint` *(opt. `ADR-022`)* | Compact hexagonal sensor puck with top status beacon lens | ~56 tris | Top beacon state + compact metric pill (`RTT / Loss`) |

**Total Scene Geometry Budget at Max Scale (`50` nodes + `100` links)**:
- Nodes: `<= 50 × 100 = 5,000` triangles total (`InstancedMesh` per hardware class = **6 draw calls**!).
- Links: `<= 100` smooth quadratic Bézier tubes/lines (`~2,400` triangles, **1–3 draw calls**).
- Directional Traffic Packets: Single `InstancedMesh` of subtle luminous light-beads (`<= 300` instances, **1 draw call**), moving along link curves at speed/density driven strictly by `activeLoadMbps` and `flowDirection` (stalled/amber on congestion, dropped mid-arc on `PACKET_LOSS`, completely halted with `X` marker on `DOWN`!).
- **Grand Total Draw Calls**: **`~12–18` draw calls** — effortlessly sustains **60 FPS** on integrated Intel/AMD laptop GPUs!

---

## 5. Interactive Capabilities Required in 3D Spatial Mode

1. **Device & Link Selection**: Raycasting (`onClick` / `onPointerOver`) sets `selectedTopologyElement` in Zustand, projecting a crisp `#60A5FA` ground selection halo around the node/link and opening the **exact same Right Inspector Drawer** (`Config` | `Faults` | `Live Metrics`) used by 2D React Flow!
2. **Inspection Overlays**: Clicking or focusing a node reveals a restrained `glass-l2` floating callout (or docks telemetry in the Inspector HUD — never covering the entire scene with 50 overlapping HTML labels!). Only the hovered/selected node and critical-fault nodes display floating `<Html>` callout chips.
3. **Health States (Non-Color Encoded)**:
   - `HEALTHY`: Emerald LED (`#10B981`) + solid cyan-blue link flow (`#38BDF8`).
   - `DEGRADED`: Amber LED (`#F59E0B`) + dashed/slowed amber link + `AlertTriangle` billboard icon.
   - `CRITICAL / DOWN`: Red LED (`#EF4444`) + broken gap link + `X` outage marker billboard.
   - `UNAVAILABLE`: Dim dashed slate link (`#566E96`) + `HelpCircle` marker.
4. **Camera Controls & Keyboard Accessibility**:
   - Mouse/trackpad: Damped `OrbitControls` (orbit, pan, zoom clamped within safe bounds `minDistance=4`, `maxDistance=28`, `maxPolarAngle=Math.PI/2.1` so user can never clip under the floor!).
   - One-click `glass-l1` Camera Presets HUD: `Isometric`, `Top-Down`, `Focus Selected`, `Reset View`.
   - Full Keyboard Controls: `Tab` navigates the synced **Accessible Node & Link Directory**, `Enter` selects & smoothly flies camera to node, `+/-` zooms, `R` resets camera, `2` switches instantly back to 2D React Flow Editor!
5. **Real-Time Traffic Direction**: Packets travel along `source → target` or bidirectionally along link curves; under `prefers-reduced-motion`, animated pulses pause and switch to static directional chevron cones along each active link.

---

## 6. WebGL Fallback & Mobile Performance Strategy

| Runtime Condition | Detection Method | Automatic Behavior |
| :--- | :--- | :--- |
| **Desktop / Laptop with Hardware WebGL2 (`>= 1024px`)** | `canvas.getContext('webgl2')` + renderer string check (non-SwiftShader) | 2D React Flow remains default; `3D Spatial` toggle enabled in top toolbar (lazy-loads chunk on first click; `dpr={[1, 2]}`; `frameloop="demand"` when simulation is `PAUSED` -> **0% idle GPU!**) |
| **Tablet (`768px–1023px`)** | Breakpoint + WebGL2 check | 2D React Flow default; `3D Spatial` opt-in with capped `dpr={[1, 1.5]}` and simplified shadows |
| **Mobile (`360px–767px`)** | Viewport `< 768px` (`15_RESPONSIVE_DESIGN.md`) | **Defaults to Mobile Node/Link List + `80vh` Bottom Sheet** (with optional 2D `Preview Map` tab). **3D Spatial Mode is NOT auto-mounted on mobile** — preventing GPU thermal throttling, battery drain, and 180 kB unnecessary bundle download over cellular networks! |
| **WebGL Unavailable / Context Lost / Software Renderer** | `webglcontextlost` listener + try/catch ErrorBoundary | Automatically falls back seamlessly to **2D React Flow** with a calm `info` notice: *"3D Spatial view unavailable on this browser/GPU — using 2D Topology View."* Zero crash! |
| **Hidden Browser Tab (`document.hidden`)** | Page Visibility API | Pauses `requestAnimationFrame` loop and HTTP polling (`ADR-019`) simultaneously. |
| **Reduced Motion (`prefers-reduced-motion`)** | CSS media query + Settings toggle | Freezes packet pulse animation, shows static directional arrows, disables camera inertia glides. |
