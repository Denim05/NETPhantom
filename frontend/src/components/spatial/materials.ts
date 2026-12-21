import * as THREE from "three";

export type LightingPresetId =
  | "hardware_studio"
  | "spatial_ambient"
  | "diagnostic_focus"
  | "technical_rim"
  | "neutral_inspection";

export type HardwareVisualState =
  | "ONLINE"
  | "DEGRADED"
  | "PENDING"
  | "OFFLINE"
  | "REVOKED"
  | "NO_ACTIVE_AGENT";

export interface NetPhantomPbrMaterials {
  obsidianMetal: THREE.MeshStandardMaterial;
  graphiteMetal: THREE.MeshStandardMaterial;
  brushedTitanium: THREE.MeshStandardMaterial;
  anodizedAluminium: THREE.MeshStandardMaterial;
  smokedGlass: THREE.MeshPhysicalMaterial;
  mattePolymer: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  portCavity: THREE.MeshStandardMaterial;
  portShield: THREE.MeshStandardMaterial;
  sfpCage: THREE.MeshStandardMaterial;
  accentBlue: THREE.MeshStandardMaterial;
  accentViolet: THREE.MeshStandardMaterial;
  louverSlot: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/**
 * Shared NetPhantom PBR material factory ensuring every 3D hardware asset belongs
 * to one cohesive industrial design language with controlled specular reflections.
 */
export function createNetPhantomMaterials(
  lightingPreset: LightingPresetId = "hardware_studio",
): NetPhantomPbrMaterials {
  const brightRig = lightingPreset === "spatial_ambient" || lightingPreset === "neutral_inspection";

  const obsidianMetal = new THREE.MeshStandardMaterial({
    color: brightRig ? "#151c29" : "#0e131e",
    metalness: 0.76,
    roughness: 0.32,
  });
  const graphiteMetal = new THREE.MeshStandardMaterial({
    color: brightRig ? "#222c3f" : "#171e2d",
    metalness: 0.82,
    roughness: 0.28,
  });
  const brushedTitanium = new THREE.MeshStandardMaterial({
    color: brightRig ? "#35445c" : "#222c3f",
    metalness: 0.9,
    roughness: 0.21,
  });
  const anodizedAluminium = new THREE.MeshStandardMaterial({
    color: brightRig ? "#475569" : "#2e3a4f",
    metalness: 0.88,
    roughness: 0.24,
  });
  const smokedGlass = new THREE.MeshPhysicalMaterial({
    color: "#0b1220",
    metalness: 0.08,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.76,
  });
  const mattePolymer = new THREE.MeshStandardMaterial({
    color: "#111622",
    metalness: 0.14,
    roughness: 0.74,
  });
  const rubber = new THREE.MeshStandardMaterial({
    color: "#080a0f",
    metalness: 0.04,
    roughness: 0.94,
  });
  const portCavity = new THREE.MeshStandardMaterial({
    color: "#05070c",
    metalness: 0.18,
    roughness: 0.88,
  });
  const portShield = new THREE.MeshStandardMaterial({
    color: "#7c8da6",
    metalness: 0.94,
    roughness: 0.2,
  });
  const sfpCage = new THREE.MeshStandardMaterial({
    color: "#9fb0c7",
    metalness: 0.95,
    roughness: 0.17,
  });
  const accentBlue = new THREE.MeshStandardMaterial({
    color: "#3b82f6",
    emissive: "#2563eb",
    emissiveIntensity: 0.65,
    metalness: 0.55,
    roughness: 0.24,
  });
  const accentViolet = new THREE.MeshStandardMaterial({
    color: "#8b5cf6",
    emissive: "#7c3aed",
    emissiveIntensity: 0.6,
    metalness: 0.55,
    roughness: 0.24,
  });
  const louverSlot = new THREE.MeshStandardMaterial({
    color: "#05070c",
    metalness: 0.1,
    roughness: 0.92,
  });

  const all: THREE.Material[] = [
    obsidianMetal,
    graphiteMetal,
    brushedTitanium,
    anodizedAluminium,
    smokedGlass,
    mattePolymer,
    rubber,
    portCavity,
    portShield,
    sfpCage,
    accentBlue,
    accentViolet,
    louverSlot,
  ];

  return {
    obsidianMetal,
    graphiteMetal,
    brushedTitanium,
    anodizedAluminium,
    smokedGlass,
    mattePolymer,
    rubber,
    portCavity,
    portShield,
    sfpCage,
    accentBlue,
    accentViolet,
    louverSlot,
    dispose: () => {
      for (const mat of all) {
        mat.dispose();
      }
    },
  };
}

export interface LedSignalStyle {
  color: string;
  emissive: string;
  intensity: number;
  pulse: boolean;
}

/**
 * Hardware LED indicator calibration strictly bound to authentic backend state.
 * Never pulses or mimics live traffic when disconnected, offline, pending, or revoked.
 */
export function resolveLedSignal(status: HardwareVisualState): LedSignalStyle {
  switch (status) {
    case "ONLINE":
      return { color: "#10b981", emissive: "#10b981", intensity: 2.0, pulse: true };
    case "DEGRADED":
    case "PENDING":
      return { color: "#f59e0b", emissive: "#f59e0b", intensity: 1.45, pulse: false };
    case "REVOKED":
      return { color: "#ef4444", emissive: "#ef4444", intensity: 1.55, pulse: false };
    default:
      return { color: "#334155", emissive: "#0f172a", intensity: 0.12, pulse: false };
  }
}

export interface StudioLightRigConfig {
  ambientIntensity: number;
  keyPos: [number, number, number];
  keyIntensity: number;
  keyColor: string;
  rimPos: [number, number, number];
  rimIntensity: number;
  rimColor: string;
  accentPos: [number, number, number];
  accentIntensity: number;
  accentColor: string;
  shadowOpacity: number;
  shadowBlur: number;
  exposure: number;
}

export const LIGHTING_PRESETS: Record<LightingPresetId, StudioLightRigConfig> = {
  hardware_studio: {
    ambientIntensity: 0.32,
    keyPos: [3.2, 6.8, 4.6],
    keyIntensity: 2.0,
    keyColor: "#f8fafc",
    rimPos: [-4.8, 2.4, -2.2],
    rimIntensity: 1.05,
    rimColor: "#60a5fa",
    accentPos: [2.6, 1.0, 2.4],
    accentIntensity: 0.55,
    accentColor: "#8b5cf6",
    shadowOpacity: 0.68,
    shadowBlur: 2.1,
    exposure: 1.12,
  },
  spatial_ambient: {
    ambientIntensity: 0.6,
    keyPos: [4.2, 6.2, 5.2],
    keyIntensity: 1.75,
    keyColor: "#ffffff",
    rimPos: [-4.2, 2.8, -1.8],
    rimIntensity: 0.85,
    rimColor: "#cbd5e1",
    accentPos: [2.4, 1.2, 2.6],
    accentIntensity: 0.4,
    accentColor: "#93c5fd",
    shadowOpacity: 0.4,
    shadowBlur: 2.7,
    exposure: 1.16,
  },
  diagnostic_focus: {
    ambientIntensity: 0.36,
    keyPos: [2.0, 5.8, 5.5],
    keyIntensity: 1.85,
    keyColor: "#f1f5f9",
    rimPos: [-4.5, 2.0, -2.5],
    rimIntensity: 1.25,
    rimColor: "#3b82f6",
    accentPos: [2.8, 0.9, 2.0],
    accentIntensity: 0.7,
    accentColor: "#10b981",
    shadowOpacity: 0.58,
    shadowBlur: 2.0,
    exposure: 1.08,
  },
  technical_rim: {
    ambientIntensity: 0.28,
    keyPos: [4.4, 5.6, 4.4],
    keyIntensity: 1.55,
    keyColor: "#e2e8f0",
    rimPos: [-5.0, 2.2, -2.6],
    rimIntensity: 1.45,
    rimColor: "#3b82f6",
    accentPos: [3.0, 1.1, 1.8],
    accentIntensity: 1.1,
    accentColor: "#8b5cf6",
    shadowOpacity: 0.64,
    shadowBlur: 1.9,
    exposure: 1.06,
  },
  neutral_inspection: {
    ambientIntensity: 0.65,
    keyPos: [3.8, 6.4, 4.8],
    keyIntensity: 1.7,
    keyColor: "#ffffff",
    rimPos: [-3.8, 3.0, -2.4],
    rimIntensity: 0.75,
    rimColor: "#e2e8f0",
    accentPos: [2.4, 1.5, 2.4],
    accentIntensity: 0.3,
    accentColor: "#cbd5e1",
    shadowOpacity: 0.42,
    shadowBlur: 2.5,
    exposure: 1.12,
  },
};
