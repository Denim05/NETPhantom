# NetPhantom — 3D Visual Asset Manifest & Licensing Governance

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DESIGN-ASSET-MANIFEST` |
| **Phase / Milestone** | Phase 4 — Milestone 4.5 (Visual Prototype Gate & Asset Governance) |
| **Design System** | Phantom Glass + Spectral Node |
| **External Runtime CDN Policy** | **ZERO third-party runtime CDNs** (all geometries, materials, and lighting environments generated or stored locally) |

---

## 1. Asset Governance Principles

1. Every 3D asset used in NetPhantom is either **100% original procedural PBR geometry** authored in-repo (Three.js + React Three Fiber v9) or an explicitly audited, commercially licensed local GLB/WebP asset.
2. Zero external HDRI or model CDN URLs are permitted at runtime (`<Environment>` uses local `<Lightformer>` studio rigs).
3. Every asset has an accessible text alternative, `prefers-reduced-motion` behavior, WebGL context-loss fallback, and mobile (`< 768px`) static fallback.
4. Hardware LEDs and signal animations are strictly bound to genuine backend/agent state (`ONLINE`, `PENDING`, `OFFLINE`, `REVOKED`, `NO_ACTIVE_AGENT`) — never fabricated telemetry.

---

## 2. Verified Asset Registry

| Asset ID | Name | Category | Source | License | Attribution | Format | Size | Assigned Screen / Component | Optimization & Fallback | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `NP-3D-GW-01` | **NP-1U Enterprise Network Gateway Appliance** | Infrastructure Hardware | Original NetPhantom Procedural PBR Model (`GatewayApplianceScene.tsx`) | Project Original (MIT / Full Commercial Rights) | NetPhantom Engineering | Three.js PBR Procedural (Lazy Chunk) | ~11 KB source (0 KB external GLB) | Local Monitor Hero (`GatewayApplianceHero`) | Lazy-loaded `three-vendor` chunk; instanced/reused geometries; local `<Lightformer>` rig; static SVG/CSS schematic fallback on `<768px` & non-WebGL | **Implemented (Prototype Gate)** |
| `NP-3D-SHIELD-01` | Security Shield Emblem | Cybersecurity | Planned (Post-Prototype Approval) | Project Original / Audited | NetPhantom Engineering | Procedural PBR / WebP | TBD | PhantomDetect / Settings Security Posture | Static WebP / lazy chunk | Planned (4.5.5) |
| `NP-3D-NODE-01` | Workstation / Host Endpoint | Infrastructure Hardware | Planned (Post-Prototype Approval) | Project Original / Audited | NetPhantom Engineering | Procedural PBR / GLB | TBD | Device Center Inspector | Static fallback on mobile | Planned (4.5.5) |
| `NP-3D-SW-01` | Managed Network Switch | Infrastructure Hardware | Planned (Phase 5 Spatial Mode) | Project Original / Audited | NetPhantom Engineering | GLB / Procedural PBR | TBD | PhantomSim 3D Spatial Mode | Shared topology data model (`ADR-021`) | Deferred (Phase 5) |
| `NP-3D-RACK-01` | Enterprise Server Rack | Infrastructure Hardware | Planned (Phase 5 Spatial Mode) | Project Original / Audited | NetPhantom Engineering | GLB / Procedural PBR | TBD | PhantomSim 3D Spatial Mode | Instanced blades (`ADR-022`) | Deferred (Phase 5) |
