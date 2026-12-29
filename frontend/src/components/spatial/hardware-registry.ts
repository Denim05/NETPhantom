import type { DeviceType } from "@/lib/types";
import type { LightingPresetId } from "./materials";

export type HardwareAssetId =
  | "NP-3D-GW-01"
  | "NP-3D-RTR-01"
  | "NP-3D-SW-01"
  | "NP-3D-FW-01"
  | "NP-3D-RACK-01"
  | "NP-3D-SRV-01"
  | "NP-3D-CGW-01"
  | "NP-3D-AP-01"
  | "NP-3D-WS-01"
  | "NP-3D-LAP-01"
  | "NP-3D-IOT-01";

export type HardwareCategory = "infrastructure" | "security" | "endpoint";

export interface HardwareAssetMetadata {
  id: HardwareAssetId;
  modelCode: string;
  name: string;
  category: HardwareCategory;
  formFactor: string;
  summary: string;
  defaultLighting: LightingPresetId;
  assignedScreen: string;
  source: string;
  license: string;
  format: string;
  fallbackLabel: string;
  /** True when asset represents virtual/simulated upstream edge only (never fabricated for REAL_AGENT) */
  simulatedOrVirtualOnly?: boolean;
  /** Documented triangle budget ceilings per NP-P64-05 & ADR-034 */
  triangleBudget: {
    high: number;
    mobileLod: number;
  };
}

/**
 * Cohesive 11-asset NetPhantom 3D hardware catalog (ADR-034 / NP-P64-05).
 * Every asset shares the NetPhantom PBR industrial material & lighting system
 * (obsidian metal, brushed titanium, smoked glass, restrained state-bound LEDs)
 * and supports both "high" and "mobile-lod" procedural geometry tiers.
 */
export const HARDWARE_ASSET_REGISTRY: Record<HardwareAssetId, HardwareAssetMetadata> = {
  "NP-3D-GW-01": {
    id: "NP-3D-GW-01",
    modelCode: "NP-1U-GW",
    name: "Enterprise Network Gateway",
    category: "infrastructure",
    formFactor: "1U Rack Appliance",
    summary: "8x RJ45 (2 WAN + 6 LAN), 2x SFP+ uplinks, smoked-glass status bezel, 14 heatsink louvers.",
    defaultLighting: "hardware_studio",
    assignedScreen: "Local Monitor (Flagship)",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "1U Gateway Faceplate Schematic",
    triangleBudget: { high: 2200, mobileLod: 520 },
  },
  "NP-3D-RTR-01": {
    id: "NP-3D-RTR-01",
    modelCode: "NP-1U-RTR",
    name: "Enterprise Edge Router",
    category: "infrastructure",
    formFactor: "1U Dual-Uplink Router",
    summary: "4x 10G SFP+ WAN cages, console port, angled intake louvers, dual-PSU status beacons.",
    defaultLighting: "technical_rim",
    assignedScreen: "Device Center / PhantomTrace / PhantomSim",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "1U Edge Router Schematic",
    triangleBudget: { high: 1900, mobileLod: 480 },
  },
  "NP-3D-SW-01": {
    id: "NP-3D-SW-01",
    modelCode: "NP-1U-SW24",
    name: "Managed 24-Port Network Switch",
    category: "infrastructure",
    formFactor: "1U Access/Distribution Switch",
    summary: "Dual-row 24-port RJ45 matrix, 4x SFP+ uplink cages, brushed titanium faceplate.",
    defaultLighting: "neutral_inspection",
    assignedScreen: "Device Center / PhantomSim",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "24-Port Switch Schematic",
    triangleBudget: { high: 2600, mobileLod: 540 },
  },
  "NP-3D-FW-01": {
    id: "NP-3D-FW-01",
    modelCode: "NP-1U-FW",
    name: "Hardware Firewall Appliance",
    category: "security",
    formFactor: "1U Security Appliance",
    summary: "Sculpted obsidian security bezel, HA sync ports, tamper-evident faceplate, inspection LED bar.",
    defaultLighting: "diagnostic_focus",
    assignedScreen: "PhantomDetect / Device Center",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "Firewall Appliance Schematic",
    triangleBudget: { high: 1800, mobileLod: 480 },
  },
  "NP-3D-RACK-01": {
    id: "NP-3D-RACK-01",
    modelCode: "NP-42U-RACK",
    name: "Enterprise Server Rack",
    category: "infrastructure",
    formFactor: "42U Perforated Enclosure",
    summary: "Anodized steel enclosure, vertical rails, 6 populated 1U/2U blades with aligned status LEDs.",
    defaultLighting: "hardware_studio",
    assignedScreen: "Overview / PhantomSim",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "42U Server Rack Schematic",
    triangleBudget: { high: 3200, mobileLod: 620 },
  },
  "NP-3D-SRV-01": {
    id: "NP-3D-SRV-01",
    modelCode: "NP-1U-SRV",
    name: "1U Rack Server",
    category: "infrastructure",
    formFactor: "1U Compute Node",
    summary: "8 hot-swap NVMe drive trays with brushed metallic latches and recessed front diagnostics.",
    defaultLighting: "technical_rim",
    assignedScreen: "Device Center / PhantomSim",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "1U Compute Server Schematic",
    triangleBudget: { high: 2100, mobileLod: 520 },
  },
  "NP-3D-CGW-01": {
    id: "NP-3D-CGW-01",
    modelCode: "NP-2U-CGW",
    name: "Cloud Gateway / Upstream Edge",
    category: "infrastructure",
    formFactor: "2U Dual-Blade Edge Transit",
    summary:
      "Stacked dual-blade edge transit chassis, smoked-glass optical bridge, 4x QSFP28 fiber cages, electric-blue fiber micro-diodes. Simulated/virtual edge topologies only.",
    defaultLighting: "technical_rim",
    assignedScreen: "PhantomSim / PhantomAI (Simulated Edge)",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "2U Cloud Gateway Optical Edge Schematic",
    simulatedOrVirtualOnly: true,
    triangleBudget: { high: 2000, mobileLod: 560 },
  },
  "NP-3D-AP-01": {
    id: "NP-3D-AP-01",
    modelCode: "NP-AP-6E",
    name: "Wireless Access Point",
    category: "infrastructure",
    formFactor: "Low-Profile Ceiling Disc",
    summary: "Chamfered anodized disc housing, recessed concentric diffuser ring, restrained center beacon.",
    defaultLighting: "spatial_ambient",
    assignedScreen: "Device Center / PhantomSim",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "Wireless AP Ceiling Schematic",
    triangleBudget: { high: 1200, mobileLod: 420 },
  },
  "NP-3D-WS-01": {
    id: "NP-3D-WS-01",
    modelCode: "NP-WS-PRO",
    name: "Engineering Workstation",
    category: "endpoint",
    formFactor: "Machined Aluminum Tower",
    summary: "Vertical dark aluminum intake fins, smoked-glass inspection slit, precision top I/O bevel.",
    defaultLighting: "hardware_studio",
    assignedScreen: "Local Monitor / Device Center",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "Workstation Tower Schematic",
    triangleBudget: { high: 1500, mobileLod: 460 },
  },
  "NP-3D-LAP-01": {
    id: "NP-3D-LAP-01",
    modelCode: "NP-LAP-14",
    name: "Operator Laptop",
    category: "endpoint",
    formFactor: "Unibody Portable Endpoint",
    summary: "CNC dark anodized aluminum unibody base, precision hinge, slim obsidian display lid.",
    defaultLighting: "spatial_ambient",
    assignedScreen: "Local Monitor / Device Center",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "Operator Laptop Schematic",
    triangleBudget: { high: 1400, mobileLod: 440 },
  },
  "NP-3D-IOT-01": {
    id: "NP-3D-IOT-01",
    modelCode: "NP-IOT-EDGE",
    name: "Industrial IoT Endpoint",
    category: "endpoint",
    formFactor: "DIN-Rail Edge Telemetry Unit",
    summary: "Finned heatsink aluminum enclosure, dual articulated SMA antennas, Ethernet uplink & status LED.",
    defaultLighting: "neutral_inspection",
    assignedScreen: "Device Center / PhantomSim",
    source: "Original NetPhantom Procedural PBR (hardware-library.tsx)",
    license: "Project Original (MIT / Full Commercial Rights)",
    format: "Three.js Procedural PBR (Lazy Chunk)",
    fallbackLabel: "IoT Edge Node Schematic",
    triangleBudget: { high: 1400, mobileLod: 460 },
  },
};

export const HARDWARE_ASSET_LIST: HardwareAssetMetadata[] = Object.values(HARDWARE_ASSET_REGISTRY);

export function resolveAssetForDeviceType(deviceType: DeviceType): HardwareAssetId {
  switch (deviceType) {
    case "ROUTER":
      return "NP-3D-RTR-01";
    case "SERVER":
      return "NP-3D-SRV-01";
    case "DNS_SERVICE":
      return "NP-3D-FW-01";
    case "HOST":
      return "NP-3D-WS-01";
    default:
      return "NP-3D-LAP-01";
  }
}
