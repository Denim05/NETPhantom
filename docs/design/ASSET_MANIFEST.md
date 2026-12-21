# NetPhantom — 3D Visual Asset Manifest & Licensing Governance

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DESIGN-ASSET-MANIFEST` |
| **Phase / Milestone** | Phase 4 — Milestone 4.5 (Complete 10-Asset Hardware Library & Flagship Local Monitor) |
| **Design System** | **Phantom Glass Spatial Intelligence** (Concept B Foundation + Concept C Technical Language + Concept A Hardware Stage) |
| **External Runtime CDN Policy** | **ZERO third-party runtime CDNs** (all PBR geometries, materials, and `<Lightformer>` studio rigs authored locally) |

---

## 1. Asset Governance & Licensing Policy

1. All 10 NetPhantom hardware models are **100% original procedural PBR geometries** authored in-repo (`frontend/src/components/spatial/hardware-library.tsx`) sharing a unified industrial material system (`materials.ts`).
2. **Commercial Rights & Attribution**: Project Original (MIT / Full Commercial Rights), NetPhantom Engineering. Zero unlicensed third-party models or runtime HDRI CDNs.
3. **Performance & Accessibility**: Lazy-loaded via `React.lazy()` inside the isolated `three-vendor` Vite chunk; GPU materials disposed on unmount; `<768px` mobile viewports and non-WebGL browsers render tailored static schematics (`HardwareSchematicFallback.tsx`); `prefers-reduced-motion` disables idle motion and camera damping.
4. **Data Integrity**: Status LEDs are bound strictly to real backend state (`ONLINE`, `DEGRADED`, `PENDING`, `OFFLINE`, `REVOKED`, `NO_ACTIVE_AGENT`).

---

## 2. Complete 10-Asset NetPhantom Hardware Registry

| Asset ID | Model Code | Name | Category | Source & License | Format & Footprint | Intended Screen(s) | Fallback Asset | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `NP-3D-GW-01` | `NP-1U-GW` | **Enterprise Network Gateway** | Infrastructure | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural (`~14 KB` shared module) | Local Monitor (Flagship) | 1U Gateway Faceplate Schematic | **Implemented & Verified** |
| `NP-3D-RTR-01` | `NP-1U-RTR` | **Enterprise Edge Router** | Infrastructure | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Device Center / PhantomTrace / PhantomSim | 1U Edge Router Schematic | **Implemented & Verified** |
| `NP-3D-SW-01` | `NP-1U-SW24` | **Managed 24-Port Network Switch** | Infrastructure | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Device Center / PhantomSim | 24-Port Switch Schematic | **Implemented & Verified** |
| `NP-3D-FW-01` | `NP-1U-FW` | **Hardware Firewall Appliance** | Security | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | PhantomDetect / Device Center | Firewall Appliance Schematic | **Implemented & Verified** |
| `NP-3D-RACK-01` | `NP-42U-RACK` | **Enterprise Server Rack** | Infrastructure | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Overview / PhantomSim | 42U Server Rack Schematic | **Implemented & Verified** |
| `NP-3D-SRV-01` | `NP-1U-SRV` | **1U Rack Server** | Infrastructure | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Device Center / PhantomSim | 1U Compute Server Schematic | **Implemented & Verified** |
| `NP-3D-AP-01` | `NP-AP-6E` | **Wireless Access Point** | Infrastructure | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Device Center / PhantomSim | Wireless AP Ceiling Schematic | **Implemented & Verified** |
| `NP-3D-WS-01` | `NP-WS-PRO` | **Engineering Workstation** | Endpoint | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Local Monitor / Device Center | Workstation Tower Schematic | **Implemented & Verified** |
| `NP-3D-LAP-01` | `NP-LAP-14` | **Operator Laptop** | Endpoint | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Local Monitor / Device Center | Operator Laptop Schematic | **Implemented & Verified** |
| `NP-3D-IOT-01` | `NP-IOT-EDGE` | **Industrial IoT Endpoint** | Endpoint | Original (`hardware-library.tsx`) · MIT | Lazy PBR Procedural | Device Center / PhantomSim | IoT Edge Node Schematic | **Implemented & Verified** |
