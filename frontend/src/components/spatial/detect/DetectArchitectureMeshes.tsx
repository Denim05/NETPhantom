import * as React from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { DataSourceType, DetectorMethod } from "@/lib/types";
import {
  DETECT_HEMISPHERES,
  DETECT_SEVERITY_RADII,
  DETECT_SEVERITY_VISUALS,
  DETECT_SIGNAL_RIBBON_RADIUS,
  DETECT_TIER_MONUMENT_POSITION,
  type NormalizedDetectorMethod,
} from "./detect-presets";
import type {
  DetectorTierSummaryVM,
  NormalizedDetectAnomaly,
} from "./detect-view-model";
import type {
  PositionedAnomalyNeedle,
  PositionedAnomalyPillar,
  PositionedConduit,
  PositionedDeviceNode,
  PositionedProbeBoundary,
  PositionedSignalRibbonVertex,
  Vec3,
} from "./detect-layout";
import type { DetectDisposableResource } from "./detect-resource-lifecycle";

/**
 * Milestone 6.4.3 — Stage B: Procedural PBR Architectural Meshes for the
 * PhantomDetect Signal Telemetry Chamber (`NP-M643-02`, `NP-M643-03`, `ADR-044`..`046`).
 *
 * STRICT ARCHITECTURAL & PERFORMANCE INVARIANTS:
 *  - Imported EXCLUSIVELY inside the lazy `AnomalySignalScene` chunk (zero eager imports).
 *  - Canonical ADR-044 radii ONLY (`1.25u`, `2.50u`, `3.85u`, `5.25u`, ribbon `6.20u`).
 *  - Single mount-scoped material pool (`createDetectChamberMaterials`) owned by
 *    `DetectSceneResourceOwner.persistent.chamberMaterials` — child meshes NEVER dispose shared materials.
 *  - Responsive horizon rings & pre-allocated waveform ribbon geometries live inside
 *    `DetectSceneResourceOwner.responsive` and update in-place (`0` per-poll geometry churn).
 *  - Instanced batching for calibration ticks (`1` draw), device pedestals (`1` draw),
 *    mobile contact discs (`1` draw), anomaly pillars & tier collars (`<= 5` draws for 24 anomalies),
 *    and temporal waveform needles (`1` draw).
 */

const DEG_TO_RAD = Math.PI / 180;

// ============================================================================
// 1. Mount-Scoped PBR Chamber Material Pool (Exception-Safe & Idempotent)
// ============================================================================

export interface DetectChamberMaterials extends DetectDisposableResource {
  readonly floorDeck: THREE.MeshStandardMaterial;
  readonly meridianMetal: THREE.MeshStandardMaterial;
  readonly meridianTrimReal: THREE.MeshStandardMaterial;
  readonly meridianTrimSim: THREE.MeshStandardMaterial;
  readonly meridianTrimDemo: THREE.MeshStandardMaterial;
  readonly horizonCritical: THREE.MeshStandardMaterial;
  readonly horizonHigh: THREE.MeshStandardMaterial;
  readonly horizonMedium: THREE.MeshStandardMaterial;
  readonly horizonLow: THREE.MeshStandardMaterial;
  readonly tickMetal: THREE.MeshStandardMaterial;
  readonly pedestalBase: THREE.MeshStandardMaterial;
  readonly pedestalRimDefault: THREE.MeshStandardMaterial;
  readonly pedestalRimSelected: THREE.MeshStandardMaterial;
  readonly pedestalRimHover: THREE.MeshStandardMaterial;
  readonly pillarActive: THREE.MeshStandardMaterial;
  readonly pillarResolved: THREE.MeshStandardMaterial;
  readonly collarRule: THREE.MeshStandardMaterial;
  readonly collarZscore: THREE.MeshStandardMaterial;
  readonly collarIsolationForest: THREE.MeshStandardMaterial;
  readonly collarUnsupported: THREE.MeshStandardMaterial;
  readonly monumentGlassActive: THREE.MeshPhysicalMaterial;
  readonly monumentGlassStandby: THREE.MeshPhysicalMaterial;
  readonly monumentBarRule: THREE.MeshStandardMaterial;
  readonly monumentBarZscore: THREE.MeshStandardMaterial;
  readonly monumentBarIf: THREE.MeshStandardMaterial;
  readonly monumentBarStandby: THREE.MeshStandardMaterial;
  readonly ribbonSurface: THREE.MeshStandardMaterial;
  readonly ribbonFlatIdle: THREE.MeshStandardMaterial;
  readonly needleInstanced: THREE.MeshStandardMaterial;
  readonly conduitReal: THREE.MeshStandardMaterial;
  readonly conduitSim: THREE.MeshStandardMaterial;
  readonly conduitDown: THREE.MeshStandardMaterial;
  readonly correlationArc: THREE.MeshStandardMaterial;
  readonly probeGlass: THREE.MeshPhysicalMaterial;
  readonly probeApex: THREE.MeshStandardMaterial;
  readonly demoBarrierGlass: THREE.MeshPhysicalMaterial;
  readonly demoBarrierFrame: THREE.MeshStandardMaterial;
  readonly contactShadowDisc: THREE.MeshBasicMaterial;
}

export function createDetectChamberMaterials(): DetectChamberMaterials {
  const floorDeck = new THREE.MeshStandardMaterial({
    color: "#090e1a",
    metalness: 0.28,
    roughness: 0.78,
  });
  const meridianMetal = new THREE.MeshStandardMaterial({
    color: "#111827",
    metalness: 0.86,
    roughness: 0.26,
  });
  const meridianTrimReal = new THREE.MeshStandardMaterial({
    color: "#10b981",
    emissive: "#059669",
    emissiveIntensity: 0.34,
    metalness: 0.65,
    roughness: 0.3,
  });
  const meridianTrimSim = new THREE.MeshStandardMaterial({
    color: "#8b5cf6",
    emissive: "#6d28d9",
    emissiveIntensity: 0.34,
    metalness: 0.65,
    roughness: 0.3,
  });
  const meridianTrimDemo = new THREE.MeshStandardMaterial({
    color: "#f59e0b",
    emissive: "#b45309",
    emissiveIntensity: 0.26,
    metalness: 0.65,
    roughness: 0.34,
  });
  const horizonCritical = new THREE.MeshStandardMaterial({
    color: "#ef4444",
    emissive: "#991b1b",
    emissiveIntensity: 0.38,
    metalness: 0.65,
    roughness: 0.28,
    side: THREE.DoubleSide,
  });
  const horizonHigh = new THREE.MeshStandardMaterial({
    color: "#f97316",
    emissive: "#9a3412",
    emissiveIntensity: 0.26,
    metalness: 0.68,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const horizonMedium = new THREE.MeshStandardMaterial({
    color: "#f59e0b",
    emissive: "#92400e",
    emissiveIntensity: 0.18,
    metalness: 0.72,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  const horizonLow = new THREE.MeshStandardMaterial({
    color: "#3d5378",
    emissive: "#172554",
    emissiveIntensity: 0.18,
    metalness: 0.78,
    roughness: 0.3,
    side: THREE.DoubleSide,
  });
  const tickMetal = new THREE.MeshStandardMaterial({
    color: "#33486b",
    emissive: "#0f172a",
    emissiveIntensity: 0.14,
    metalness: 0.8,
    roughness: 0.32,
  });
  const pedestalBase = new THREE.MeshStandardMaterial({
    color: "#1c2940",
    emissive: "#0c1526",
    emissiveIntensity: 0.22,
    metalness: 0.84,
    roughness: 0.26,
  });
  const pedestalRimDefault = new THREE.MeshStandardMaterial({
    color: "#475d82",
    emissive: "#1e3a5f",
    emissiveIntensity: 0.26,
    metalness: 0.88,
    roughness: 0.2,
  });
  const pedestalRimSelected = new THREE.MeshStandardMaterial({
    color: "#3b82f6",
    emissive: "#2563eb",
    emissiveIntensity: 0.85,
    metalness: 0.65,
    roughness: 0.2,
  });
  const pedestalRimHover = new THREE.MeshStandardMaterial({
    color: "#60a5fa",
    emissive: "#3b82f6",
    emissiveIntensity: 0.45,
    metalness: 0.72,
    roughness: 0.24,
  });
  const pillarActive = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    emissive: "#162033",
    emissiveIntensity: 0.18,
    metalness: 0.56,
    roughness: 0.22,
  });
  const pillarResolved = new THREE.MeshStandardMaterial({
    color: "#64748b",
    emissive: "#0f172a",
    emissiveIntensity: 0.1,
    metalness: 0.52,
    roughness: 0.44,
    transparent: true,
    opacity: 0.44,
  });
  // E643-F07: Restrained machined metallic crown collars (replacing flat bright cyan caps)
  const collarRule = new THREE.MeshStandardMaterial({
    color: "#228be6",
    emissive: "#0c4a6e",
    emissiveIntensity: 0.34,
    metalness: 0.84,
    roughness: 0.22,
  });
  const collarZscore = new THREE.MeshStandardMaterial({
    color: "#8b5cf6",
    emissive: "#4c1d95",
    emissiveIntensity: 0.34,
    metalness: 0.84,
    roughness: 0.22,
  });
  const collarIsolationForest = new THREE.MeshStandardMaterial({
    color: "#10b981",
    emissive: "#064e3b",
    emissiveIntensity: 0.34,
    metalness: 0.84,
    roughness: 0.22,
  });
  const collarUnsupported = new THREE.MeshStandardMaterial({
    color: "#94a3b8",
    emissive: "#475569",
    emissiveIntensity: 0.3,
    metalness: 0.55,
    roughness: 0.34,
  });
  const monumentGlassActive = new THREE.MeshPhysicalMaterial({
    color: "#162542",
    metalness: 0.12,
    roughness: 0.12,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.72,
  });
  const monumentGlassStandby = new THREE.MeshPhysicalMaterial({
    color: "#0d1526",
    metalness: 0.15,
    roughness: 0.22,
    clearcoat: 0.5,
    transparent: true,
    opacity: 0.44,
  });
  const monumentBarRule = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0284c7",
    emissiveIntensity: 1.1,
    metalness: 0.4,
    roughness: 0.22,
  });
  const monumentBarZscore = new THREE.MeshStandardMaterial({
    color: "#a78bfa",
    emissive: "#7c3aed",
    emissiveIntensity: 1.1,
    metalness: 0.4,
    roughness: 0.22,
  });
  const monumentBarIf = new THREE.MeshStandardMaterial({
    color: "#34d399",
    emissive: "#059669",
    emissiveIntensity: 1.1,
    metalness: 0.4,
    roughness: 0.22,
  });
  const monumentBarStandby = new THREE.MeshStandardMaterial({
    color: "#334155",
    emissive: "#0f172a",
    emissiveIntensity: 0.12,
    metalness: 0.65,
    roughness: 0.42,
  });
  const ribbonSurface = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    vertexColors: true,
    emissive: "#0f172a",
    emissiveIntensity: 0.24,
    metalness: 0.32,
    roughness: 0.34,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  const ribbonFlatIdle = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    emissive: "#0f172a",
    emissiveIntensity: 0.06,
    metalness: 0.56,
    roughness: 0.52,
    side: THREE.DoubleSide,
  });
  const needleInstanced = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    emissive: "#1e293b",
    emissiveIntensity: 0.38,
    metalness: 0.35,
    roughness: 0.24,
  });
  const conduitReal = new THREE.MeshStandardMaterial({
    color: "#10b981",
    emissive: "#059669",
    emissiveIntensity: 0.3,
    metalness: 0.5,
    roughness: 0.38,
  });
  const conduitSim = new THREE.MeshStandardMaterial({
    color: "#8b5cf6",
    emissive: "#6d28d9",
    emissiveIntensity: 0.32,
    metalness: 0.5,
    roughness: 0.38,
  });
  const conduitDown = new THREE.MeshStandardMaterial({
    color: "#334155",
    emissive: "#0f172a",
    emissiveIntensity: 0.05,
    metalness: 0.45,
    roughness: 0.55,
  });
  const correlationArc = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0284c7",
    emissiveIntensity: 0.78,
    metalness: 0.4,
    roughness: 0.22,
    transparent: true,
    opacity: 0.88,
  });
  const probeGlass = new THREE.MeshPhysicalMaterial({
    color: "#1e3a5f",
    metalness: 0.1,
    roughness: 0.14,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const probeApex = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0284c7",
    emissiveIntensity: 0.9,
    metalness: 0.35,
    roughness: 0.22,
  });
  const demoBarrierGlass = new THREE.MeshPhysicalMaterial({
    color: "#d97706",
    metalness: 0.05,
    roughness: 0.28,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.11,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const demoBarrierFrame = new THREE.MeshStandardMaterial({
    color: "#b45309",
    emissive: "#d97706",
    emissiveIntensity: 0.28,
    metalness: 0.72,
    roughness: 0.32,
  });
  const contactShadowDisc = new THREE.MeshBasicMaterial({
    color: "#020617",
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  const all: readonly THREE.Material[] = [
    floorDeck,
    meridianMetal,
    meridianTrimReal,
    meridianTrimSim,
    meridianTrimDemo,
    horizonCritical,
    horizonHigh,
    horizonMedium,
    horizonLow,
    tickMetal,
    pedestalBase,
    pedestalRimDefault,
    pedestalRimSelected,
    pedestalRimHover,
    pillarActive,
    pillarResolved,
    collarRule,
    collarZscore,
    collarIsolationForest,
    collarUnsupported,
    monumentGlassActive,
    monumentGlassStandby,
    monumentBarRule,
    monumentBarZscore,
    monumentBarIf,
    monumentBarStandby,
    ribbonSurface,
    ribbonFlatIdle,
    needleInstanced,
    conduitReal,
    conduitSim,
    conduitDown,
    correlationArc,
    probeGlass,
    probeApex,
    demoBarrierGlass,
    demoBarrierFrame,
    contactShadowDisc,
  ];
  const disposedSet = new WeakSet<THREE.Material>();

  return {
    floorDeck,
    meridianMetal,
    meridianTrimReal,
    meridianTrimSim,
    meridianTrimDemo,
    horizonCritical,
    horizonHigh,
    horizonMedium,
    horizonLow,
    tickMetal,
    pedestalBase,
    pedestalRimDefault,
    pedestalRimSelected,
    pedestalRimHover,
    pillarActive,
    pillarResolved,
    collarRule,
    collarZscore,
    collarIsolationForest,
    collarUnsupported,
    monumentGlassActive,
    monumentGlassStandby,
    monumentBarRule,
    monumentBarZscore,
    monumentBarIf,
    monumentBarStandby,
    ribbonSurface,
    ribbonFlatIdle,
    needleInstanced,
    conduitReal,
    conduitSim,
    conduitDown,
    correlationArc,
    probeGlass,
    probeApex,
    demoBarrierGlass,
    demoBarrierFrame,
    contactShadowDisc,
    dispose: () => {
      const failures: string[] = [];
      for (const mat of all) {
        if (disposedSet.has(mat)) continue;
        try {
          mat.dispose();
          disposedSet.add(mat);
        } catch (err) {
          failures.push(err instanceof Error ? err.message : String(err));
        }
      }
      if (failures.length > 0) {
        throw new Error(
          `DetectChamberMaterials partial disposal failure (${failures.length}): ${failures.join("; ")}`,
        );
      }
    },
  };
}

// ============================================================================
// 2. Responsive Geometry Bundles (Owned by DetectSceneResourceOwner)
// ============================================================================

export interface DetectHorizonRingsBundle extends DetectDisposableResource {
  readonly critical: THREE.RingGeometry;
  readonly high: THREE.RingGeometry;
  readonly medium: THREE.RingGeometry;
  readonly low: THREE.RingGeometry;
}

/**
 * Allocates the four canonical ADR-044 concentric severity rings:
 *  CRITICAL = 1.25u, HIGH = 2.50u, MEDIUM = 3.85u, LOW/Healthy = 5.25u.
 */
export function createDetectHorizonRingsBundle(
  lodKey: "desktop" | "mobile",
): DetectHorizonRingsBundle {
  const segs = lodKey === "mobile" ? 40 : 80;
  const critical = new THREE.RingGeometry(
    DETECT_SEVERITY_RADII.CRITICAL - 0.03,
    DETECT_SEVERITY_RADII.CRITICAL + 0.03,
    segs,
  );
  const high = new THREE.RingGeometry(
    DETECT_SEVERITY_RADII.HIGH - 0.03,
    DETECT_SEVERITY_RADII.HIGH + 0.03,
    segs,
  );
  const medium = new THREE.RingGeometry(
    DETECT_SEVERITY_RADII.MEDIUM - 0.03,
    DETECT_SEVERITY_RADII.MEDIUM + 0.03,
    segs,
  );
  const low = new THREE.RingGeometry(
    DETECT_SEVERITY_RADII.LOW - 0.04,
    DETECT_SEVERITY_RADII.LOW + 0.04,
    segs,
  );

  const rings: readonly THREE.RingGeometry[] = [critical, high, medium, low];
  const disposed = new WeakSet<THREE.RingGeometry>();

  return {
    critical,
    high,
    medium,
    low,
    dispose: () => {
      const failures: string[] = [];
      for (const r of rings) {
        if (disposed.has(r)) continue;
        try {
          r.dispose();
          disposed.add(r);
        } catch (err) {
          failures.push(err instanceof Error ? err.message : String(err));
        }
      }
      if (failures.length > 0) {
        throw new Error(
          `DetectHorizonRingsBundle partial disposal failure (${failures.length}): ${failures.join("; ")}`,
        );
      }
    },
  };
}

export interface DetectRibbonGeometryBundle extends DetectDisposableResource {
  readonly maxSegments: number;
  readonly realRibbon: THREE.BufferGeometry;
  readonly simRibbon: THREE.BufferGeometry;
}

function allocateRibbonBufferGeometry(maxSegments: number): THREE.BufferGeometry {
  const maxCols = Math.max(2, maxSegments + 1);
  const vertCount = maxCols * 2;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indexCount = (maxCols - 1) * 6;
  const indices = new Uint16Array(indexCount);

  let ptr = 0;
  for (let i = 0; i < maxCols - 1; i++) {
    const b0 = i * 2;
    const t0 = b0 + 1;
    const b1 = (i + 1) * 2;
    const t1 = b1 + 1;
    indices[ptr++] = b0;
    indices[ptr++] = b1;
    indices[ptr++] = t0;
    indices[ptr++] = t0;
    indices[ptr++] = b1;
    indices[ptr++] = t1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.setDrawRange(0, 0);
  return geo;
}

export function createDetectRibbonGeometryBundle(
  lodKey: "desktop" | "mobile",
): DetectRibbonGeometryBundle {
  const maxSegments = lodKey === "mobile" ? 32 : 60;
  const realRibbon = allocateRibbonBufferGeometry(maxSegments);
  const simRibbon = allocateRibbonBufferGeometry(maxSegments);
  const geos: readonly THREE.BufferGeometry[] = [realRibbon, simRibbon];
  const disposed = new WeakSet<THREE.BufferGeometry>();

  return {
    maxSegments,
    realRibbon,
    simRibbon,
    dispose: () => {
      const failures: string[] = [];
      for (const g of geos) {
        if (disposed.has(g)) continue;
        try {
          g.dispose();
          disposed.add(g);
        } catch (err) {
          failures.push(err instanceof Error ? err.message : String(err));
        }
      }
      if (failures.length > 0) {
        throw new Error(
          `DetectRibbonGeometryBundle partial disposal failure (${failures.length}): ${failures.join("; ")}`,
        );
      }
    },
  };
}

const COLOR_REAL_CALM = new THREE.Color("#10b981");
const COLOR_SIM_CALM = new THREE.Color("#8b5cf6");
const COLOR_WARN_AMBER = new THREE.Color("#f59e0b");
const COLOR_CRIT_RED = new THREE.Color("#ef4444");
const COLOR_BASE_DARK = new THREE.Color("#0f172a");
const SCRATCH_COLOR = new THREE.Color();

/**
 * Updates a pre-allocated Signal-Field Waveform Ribbon `BufferGeometry` strictly in-place
 * (`0` geometry allocations per poll). Sets `drawRange(0, 0)` when fewer than 2 measured
 * points exist so no wave geometry is ever fabricated.
 */
export function updateRibbonBufferInPlace(
  geometry: THREE.BufferGeometry,
  vertices: readonly PositionedSignalRibbonVertex[],
  sourceType: DataSourceType,
  maxSegments: number,
): number {
  const posAttr = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  const colAttr = geometry.getAttribute("color") as THREE.BufferAttribute | undefined;
  if (!posAttr || !colAttr) return 0;

  const usableCount = Math.min(vertices.length, maxSegments + 1);
  if (usableCount < 2) {
    geometry.setDrawRange(0, 0);
    return 0;
  }

  const baseColor = sourceType === "REAL_AGENT" ? COLOR_REAL_CALM : COLOR_SIM_CALM;
  const posArray = posAttr.array as Float32Array;
  const colArray = colAttr.array as Float32Array;

  for (let i = 0; i < usableCount; i++) {
    const v = vertices[i];
    const [x, y, z] = v.position;
    const safeY = Number.isFinite(y) ? Math.max(0.04, y) : 0.04;
    const baseIdx = i * 2 * 3;
    const topIdx = (i * 2 + 1) * 3;

    // Bottom edge sits cleanly at floor anchor (y = 0.02u)
    posArray[baseIdx] = x;
    posArray[baseIdx + 1] = 0.02;
    posArray[baseIdx + 2] = z;

    // Top ridge reflects genuine normalized telemetry elevation
    posArray[topIdx] = x;
    posArray[topIdx + 1] = safeY;
    posArray[topIdx + 2] = z;

    // Bottom edge subtle obsidian tint; top ridge shifts honestly on measured packet loss / elevation
    colArray[baseIdx] = COLOR_BASE_DARK.r;
    colArray[baseIdx + 1] = COLOR_BASE_DARK.g;
    colArray[baseIdx + 2] = COLOR_BASE_DARK.b;

    const loss = v.packetLossPct ?? 0;
    if (loss >= 5) {
      SCRATCH_COLOR.copy(COLOR_CRIT_RED);
    } else if (loss > 0 || v.normalizedElevation >= 0.72) {
      SCRATCH_COLOR.copy(baseColor).lerp(COLOR_WARN_AMBER, 0.75);
    } else {
      SCRATCH_COLOR.copy(baseColor);
    }

    colArray[topIdx] = SCRATCH_COLOR.r;
    colArray[topIdx + 1] = SCRATCH_COLOR.g;
    colArray[topIdx + 2] = SCRATCH_COLOR.b;
  }

  posAttr.needsUpdate = true;
  colAttr.needsUpdate = true;
  geometry.setDrawRange(0, (usableCount - 1) * 6);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return usableCount;
}

// ============================================================================
// 3. Polar Telemetry Well Floor, Meridian, Horizon Rings & Instanced Pedestals
// ============================================================================

const MAX_PILLAR_INSTANCES = 24;
const MAX_DEVICE_PEDESTAL_INSTANCES = 32;
const MAX_NEEDLE_INSTANCES = 24;

export const PolarTelemetryWellFloor = React.memo(function PolarTelemetryWellFloor({
  showRealHemisphere,
  showSimHemisphere,
  isDemoSandbox,
  devices,
  horizonRings,
  isMobileLod,
  materials,
}: {
  showRealHemisphere: boolean;
  showSimHemisphere: boolean;
  isDemoSandbox: boolean;
  devices: readonly PositionedDeviceNode[];
  horizonRings: DetectHorizonRingsBundle;
  isMobileLod: boolean;
  materials: DetectChamberMaterials;
}) {
  const ticksRef = React.useRef<THREE.InstancedMesh>(null);
  const pedestalsRef = React.useRef<THREE.InstancedMesh>(null);
  const pedestalRimsRef = React.useRef<THREE.InstancedMesh>(null);
  const contactDiscsRef = React.useRef<THREE.InstancedMesh>(null);

  const ticksPerHemi = isMobileLod ? 18 : 36;
  const totalTicks = (showRealHemisphere ? ticksPerHemi : 0) + (showSimHemisphere ? ticksPerHemi : 0);
  const visibleDeviceCount = Math.min(devices.length, MAX_DEVICE_PEDESTAL_INSTANCES);

  React.useLayoutEffect(() => {
    const mesh = ticksRef.current;
    if (!mesh || typeof mesh.setMatrixAt !== "function") return;
    mesh.count = totalTicks;
    if (totalTicks === 0) return;
    const dummy = new THREE.Object3D();
    let idx = 0;

    const fillArcTicks = (source: DataSourceType) => {
      const hemi = DETECT_HEMISPHERES[source];
      const startDeg = hemi.minAngleDeg;
      const endDeg = hemi.maxAngleDeg;
      for (let i = 0; i < ticksPerHemi; i++) {
        const t = i / (ticksPerHemi - 1);
        const rad = (startDeg + (endDeg - startDeg) * t) * DEG_TO_RAD;
        const r = DETECT_SEVERITY_RADII.LOW + 0.14;
        dummy.position.set(Math.cos(rad) * r, 0.012, Math.sin(rad) * r);
        dummy.rotation.set(0, -rad, 0);
        const major = i % 6 === 0;
        dummy.scale.set(major ? 1.55 : 0.85, 1, major ? 1.3 : 0.9);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    };

    if (showRealHemisphere) fillArcTicks("REAL_AGENT");
    if (showSimHemisphere) fillArcTicks("SIMULATED_ENGINE");
    mesh.instanceMatrix.needsUpdate = true;
  }, [showRealHemisphere, showSimHemisphere, ticksPerHemi, totalTicks]);

  React.useLayoutEffect(() => {
    const mesh = pedestalsRef.current;
    const rimMesh = pedestalRimsRef.current;
    const dummy = new THREE.Object3D();

    if (mesh && typeof mesh.setMatrixAt === "function") {
      mesh.count = visibleDeviceCount;
      for (let i = 0; i < visibleDeviceCount; i++) {
        const [x, y, z] = devices[i].position;
        dummy.position.set(x, y + 0.055, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      if (visibleDeviceCount > 0) {
        mesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (rimMesh && typeof rimMesh.setMatrixAt === "function") {
      rimMesh.count = visibleDeviceCount;
      for (let i = 0; i < visibleDeviceCount; i++) {
        const [x, y, z] = devices[i].position;
        dummy.position.set(x, y + 0.11, z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rimMesh.setMatrixAt(i, dummy.matrix);
      }
      if (visibleDeviceCount > 0) {
        rimMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }, [devices, visibleDeviceCount]);

  React.useLayoutEffect(() => {
    const mesh = contactDiscsRef.current;
    if (!mesh || typeof mesh.setMatrixAt !== "function") return;
    const count = isMobileLod ? visibleDeviceCount : 0;
    mesh.count = count;
    if (count === 0) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const [x, , z] = devices[i].position;
      dummy.position.set(x, 0.006, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [devices, visibleDeviceCount, isMobileLod]);

  return (
    <group name="np-detect-polar-floor">
      {/* Matte Obsidian Chamber Deck */}
      <mesh
        position={[0, -0.02, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.floorDeck}
        receiveShadow={!isMobileLod}
      >
        <planeGeometry args={[28, 22]} />
      </mesh>

      {/* North-South Obsidian Provenance Meridian (X = 0, Z in [-5.8, +5.8]) */}
      <mesh name="np-detect-meridian" position={[0, 0.016, 0]} material={materials.meridianMetal}>
        <boxGeometry args={[0.18, 0.036, 11.6]} />
      </mesh>

      {/* Restrained West (Emerald / Demo Amber) and East (Violet) Hairline Provenance Trims */}
      {showRealHemisphere && (
        <mesh
          position={[-0.105, 0.036, 0]}
          material={isDemoSandbox ? materials.meridianTrimDemo : materials.meridianTrimReal}
        >
          <boxGeometry args={[0.022, 0.008, 11.4]} />
        </mesh>
      )}
      {showSimHemisphere && (
        <mesh position={[0.105, 0.036, 0]} material={materials.meridianTrimSim}>
          <boxGeometry args={[0.022, 0.008, 11.4]} />
        </mesh>
      )}

      {/* Four Canonical ADR-044 Concentric Severity Horizon Rings (1.25u / 2.50u / 3.85u / 5.25u) */}
      <mesh
        name="np-detect-ring-critical"
        geometry={horizonRings.critical}
        position={[0, 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.horizonCritical}
      />
      <mesh
        name="np-detect-ring-high"
        geometry={horizonRings.high}
        position={[0, 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.horizonHigh}
      />
      <mesh
        name="np-detect-ring-medium"
        geometry={horizonRings.medium}
        position={[0, 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.horizonMedium}
      />
      <mesh
        name="np-detect-ring-low"
        geometry={horizonRings.low}
        position={[0, 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.horizonLow}
      />

      {/* Single InstancedMesh for Polar Outer Horizon Calibration Ticks (fixed capacity = 72) */}
      <instancedMesh
        ref={ticksRef}
        visible={totalTicks > 0}
        frustumCulled={false}
        args={[undefined, undefined, 72]}
        material={materials.tickMetal}
      >
        <boxGeometry args={[0.14, 0.008, 0.026]} />
      </instancedMesh>

      {/* Single InstancedMesh for All Visible Hardware Device Pedestals (fixed capacity = 32) */}
      <instancedMesh
        ref={pedestalsRef}
        visible={visibleDeviceCount > 0}
        frustumCulled={false}
        args={[undefined, undefined, MAX_DEVICE_PEDESTAL_INSTANCES]}
        material={materials.pedestalBase}
        receiveShadow={!isMobileLod}
      >
        <cylinderGeometry args={[0.58, 0.66, 0.11, isMobileLod ? 14 : 24]} />
      </instancedMesh>

      {/* Single InstancedMesh Machined Metallic Top Bevel Rims for Pedestal-to-Deck Definition (E643-F07) */}
      <instancedMesh
        ref={pedestalRimsRef}
        visible={visibleDeviceCount > 0}
        frustumCulled={false}
        args={[undefined, undefined, MAX_DEVICE_PEDESTAL_INSTANCES]}
        material={materials.pedestalRimDefault}
      >
        <torusGeometry args={[0.585, 0.018, 6, isMobileLod ? 14 : 24]} />
      </instancedMesh>

      {/* Single InstancedMesh Baked Floor Contact Discs on Mobile LOD (Zero Shadow Pass) */}
      {isMobileLod && (
        <instancedMesh
          ref={contactDiscsRef}
          visible={visibleDeviceCount > 0}
          frustumCulled={false}
          args={[undefined, undefined, MAX_DEVICE_PEDESTAL_INSTANCES]}
          material={materials.contactShadowDisc}
        >
          <circleGeometry args={[0.84, 16]} />
        </instancedMesh>
      )}
    </group>
  );
});

// ============================================================================
// 4. North 3-Tier Detection Monument (Rule / MAD Z-Score / Isolation Forest)
// ============================================================================

const MONUMENT_BLADE_X: Readonly<Record<DetectorMethod, number>> = {
  RULE_THRESHOLD: -1.15,
  ZSCORE_FALLBACK: 0,
  ISOLATION_FOREST: 1.15,
};

export const DetectionTierMonument = React.memo(function DetectionTierMonument({
  tierSummaries,
  selectedEntityKey,
  hoveredEntityKey,
  materials,
  onSelectTier,
  onHoverChange,
}: {
  tierSummaries: readonly DetectorTierSummaryVM[];
  selectedEntityKey: string | null;
  hoveredEntityKey: string | null;
  materials: DetectChamberMaterials;
  onSelectTier: (method: DetectorMethod) => void;
  onHoverChange: (entityKey: string | null) => void;
}) {
  const [mx, my, mz] = DETECT_TIER_MONUMENT_POSITION;
  const unitBoxGeo = React.useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  React.useEffect(() => {
    return () => {
      unitBoxGeo.dispose();
    };
  }, [unitBoxGeo]);

  const resolveBarMaterial = (tier: DetectorTierSummaryVM): THREE.Material => {
    if (!tier.isObservedActive) return materials.monumentBarStandby;
    switch (tier.method) {
      case "RULE_THRESHOLD":
        return materials.monumentBarRule;
      case "ZSCORE_FALLBACK":
        return materials.monumentBarZscore;
      case "ISOLATION_FOREST":
        return materials.monumentBarIf;
    }
  };

  return (
    <group name="np-detect-tier-monument" position={[mx, my, mz]}>
      {/* Machined Titanium Plinth Base (reuses shared unitBoxGeo -> 1 geometry for entire monument) */}
      <mesh
        position={[0, 0.08, 0]}
        scale={[3.5, 0.16, 0.68]}
        geometry={unitBoxGeo}
        material={materials.meridianMetal}
      />

      {tierSummaries.map((tier) => {
        const entityKey = `tier:${tier.method}`;
        const xOffset = MONUMENT_BLADE_X[tier.method];
        const isSelected = selectedEntityKey === entityKey;
        const isHovered = hoveredEntityKey === entityKey;
        const bladeHeight = tier.isObservedActive ? 1.52 : 1.18;

        return (
          <group
            key={tier.method}
            name={`np-detect-tier-blade-${tier.method.toLowerCase()}`}
            position={[xOffset, 0.16, 0]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectTier(tier.method);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              onHoverChange(entityKey);
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              onHoverChange(null);
            }}
          >
            {/* Translucent Smoked-Glass Architectural Blade */}
            <mesh
              position={[0, bladeHeight / 2, 0]}
              scale={[0.82, bladeHeight, 0.14]}
              geometry={unitBoxGeo}
              material={
                tier.isObservedActive
                  ? materials.monumentGlassActive
                  : materials.monumentGlassStandby
              }
            />

            {/* Crown Status Bar (Active Tier Hue vs. Muted Standby Slate) */}
            <mesh
              position={[0, bladeHeight + 0.035, 0]}
              scale={[0.84, 0.055, 0.16]}
              geometry={unitBoxGeo}
              material={
                isSelected
                  ? materials.pedestalRimSelected
                  : isHovered
                    ? materials.pedestalRimHover
                    : resolveBarMaterial(tier)
              }
            />
          </group>
        );
      })}
    </group>
  );
});

// ============================================================================
// 5. Instanced Anomaly Severity Pillars & Detector-Tier Collars (<= 5 Draws)
// ============================================================================

export interface EnrichedPillarEntry {
  readonly pillar: PositionedAnomalyPillar;
  readonly anomaly: NormalizedDetectAnomaly;
}

export const InstancedAnomalyPillars = React.memo(function InstancedAnomalyPillars({
  entries,
  selectedAnomalyId,
  pillarGeometry,
  selectionRimGeometry,
  materials,
  onSelectAnomaly,
  onHoverChange,
}: {
  entries: readonly EnrichedPillarEntry[];
  selectedAnomalyId: string | null;
  pillarGeometry: THREE.BufferGeometry;
  selectionRimGeometry: THREE.RingGeometry;
  materials: DetectChamberMaterials;
  onSelectAnomaly: (anomaly: NormalizedDetectAnomaly) => void;
  onHoverChange: (entityKey: string | null) => void;
}) {
  const activeRef = React.useRef<THREE.InstancedMesh>(null);
  const resolvedRef = React.useRef<THREE.InstancedMesh>(null);
  const ruleCollarRef = React.useRef<THREE.InstancedMesh>(null);
  const zscoreCollarRef = React.useRef<THREE.InstancedMesh>(null);
  const ifCollarRef = React.useRef<THREE.InstancedMesh>(null);
  const unsupportedCollarRef = React.useRef<THREE.InstancedMesh>(null);

  const activeEntries = React.useMemo(
    () => entries.filter((e) => !e.anomaly.isResolved),
    [entries],
  );
  const resolvedEntries = React.useMemo(
    () => entries.filter((e) => e.anomaly.isResolved),
    [entries],
  );

  const collarsByMethod = React.useMemo(() => {
    const groups: Record<NormalizedDetectorMethod, EnrichedPillarEntry[]> = {
      RULE_THRESHOLD: [],
      ZSCORE_FALLBACK: [],
      ISOLATION_FOREST: [],
      UNSUPPORTED: [],
    };
    for (const entry of activeEntries) {
      groups[entry.anomaly.detectorMethod].push(entry);
    }
    return groups;
  }, [activeEntries]);

  React.useLayoutEffect(() => {
    const mesh = activeRef.current;
    if (!mesh || typeof mesh.setMatrixAt !== "function") return;
    const count = Math.min(activeEntries.length, MAX_PILLAR_INSTANCES);
    mesh.count = count;
    if (count === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const { pillar, anomaly } = activeEntries[i];
      const h = Math.max(0.25, pillar.height);
      const isSelected = anomaly.id === selectedAnomalyId;
      const radialScale = isSelected ? 1.24 : 1.0;

      dummy.position.set(pillar.position[0], pillar.position[1] + h / 2, pillar.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(radialScale, h, radialScale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.set(DETECT_SEVERITY_VISUALS[anomaly.severity].colorHex);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [activeEntries, selectedAnomalyId]);

  React.useLayoutEffect(() => {
    const mesh = resolvedRef.current;
    if (!mesh || typeof mesh.setMatrixAt !== "function") return;
    const count = Math.min(resolvedEntries.length, MAX_PILLAR_INSTANCES);
    mesh.count = count;
    if (count === 0) return;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const { pillar } = resolvedEntries[i];
      const h = 0.18;
      dummy.position.set(pillar.position[0], pillar.position[1] + h / 2, pillar.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.55, h, 1.55);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [resolvedEntries]);

  React.useLayoutEffect(() => {
    const populateCollars = (
      mesh: THREE.InstancedMesh | null,
      list: readonly EnrichedPillarEntry[],
      rotateFlat: boolean,
    ) => {
      if (!mesh || typeof mesh.setMatrixAt !== "function") return;
      const count = Math.min(list.length, MAX_PILLAR_INSTANCES);
      mesh.count = count;
      if (count === 0) return;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        const { pillar } = list[i];
        const topY = pillar.position[1] + Math.max(0.25, pillar.height) + (rotateFlat ? 0.012 : 0.055);
        dummy.position.set(pillar.position[0], topY, pillar.position[2]);
        dummy.rotation.set(rotateFlat ? Math.PI / 2 : 0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    populateCollars(ruleCollarRef.current, collarsByMethod.RULE_THRESHOLD, true);
    populateCollars(zscoreCollarRef.current, collarsByMethod.ZSCORE_FALLBACK, true);
    populateCollars(ifCollarRef.current, collarsByMethod.ISOLATION_FOREST, false);
    populateCollars(unsupportedCollarRef.current, collarsByMethod.UNSUPPORTED, false);
  }, [collarsByMethod]);

  const selectedEntry = React.useMemo(
    () => (selectedAnomalyId ? entries.find((e) => e.anomaly.id === selectedAnomalyId) ?? null : null),
    [entries, selectedAnomalyId],
  );

  const handleActiveClick = React.useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (e.instanceId === undefined) return;
      const hit = activeEntries[e.instanceId];
      if (hit) onSelectAnomaly(hit.anomaly);
    },
    [activeEntries, onSelectAnomaly],
  );

  const handleResolvedClick = React.useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (e.instanceId === undefined) return;
      const hit = resolvedEntries[e.instanceId];
      if (hit) onSelectAnomaly(hit.anomaly);
    },
    [resolvedEntries, onSelectAnomaly],
  );

  return (
    <group name="np-detect-anomaly-pillars">
      {/* Batch 1: Active Severity Pillars (fixed max capacity 24 -> 0 InstancedMesh churn across polls) */}
      <instancedMesh
        ref={activeRef}
        visible={activeEntries.length > 0}
        frustumCulled={false}
        name="np-detect-active-pillars-instanced"
        args={[pillarGeometry, materials.pillarActive, MAX_PILLAR_INSTANCES]}
        onClick={handleActiveClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          const hit = e.instanceId !== undefined ? activeEntries[e.instanceId] : undefined;
          if (hit) onHoverChange(hit.pillar.entityKey);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHoverChange(null);
        }}
      />

      {/* Batch 2: Resolved / Dismissed Recessed Translucent Floor Discs (1 draw call) */}
      <instancedMesh
        ref={resolvedRef}
        visible={resolvedEntries.length > 0}
        frustumCulled={false}
        name="np-detect-resolved-pillars-instanced"
        args={[pillarGeometry, materials.pillarResolved, MAX_PILLAR_INSTANCES]}
        onClick={handleResolvedClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          const hit = e.instanceId !== undefined ? resolvedEntries[e.instanceId] : undefined;
          if (hit) onHoverChange(hit.pillar.entityKey);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHoverChange(null);
        }}
      />

      {/* Detector-Tier Geometric Crown Collars (1 draw call per active tier, zero remount churn) */}
      {collarsByMethod.RULE_THRESHOLD.length > 0 && (
        <instancedMesh
          ref={ruleCollarRef}
          frustumCulled={false}
          args={[undefined, undefined, MAX_PILLAR_INSTANCES]}
          material={materials.collarRule}
        >
          <torusGeometry args={[0.15, 0.022, 8, 18]} />
        </instancedMesh>
      )}
      {collarsByMethod.ZSCORE_FALLBACK.length > 0 && (
        <instancedMesh
          ref={zscoreCollarRef}
          frustumCulled={false}
          args={[undefined, undefined, MAX_PILLAR_INSTANCES]}
          material={materials.collarZscore}
        >
          <torusGeometry args={[0.16, 0.022, 6, 16]} />
        </instancedMesh>
      )}
      {collarsByMethod.ISOLATION_FOREST.length > 0 && (
        <instancedMesh
          ref={ifCollarRef}
          frustumCulled={false}
          args={[undefined, undefined, MAX_PILLAR_INSTANCES]}
          material={materials.collarIsolationForest}
        >
          <octahedronGeometry args={[0.11, 0]} />
        </instancedMesh>
      )}
      {collarsByMethod.UNSUPPORTED.length > 0 && (
        <instancedMesh
          ref={unsupportedCollarRef}
          frustumCulled={false}
          args={[undefined, undefined, MAX_PILLAR_INSTANCES]}
          material={materials.collarUnsupported}
        >
          <cylinderGeometry args={[0.14, 0.14, 0.03, 10]} />
        </instancedMesh>
      )}

      {/* Explicit Ground Selection Focus Ring on Selected Anomaly */}
      {selectedEntry && (
        <mesh
          name="np-detect-selected-anomaly-ring"
          geometry={selectionRimGeometry}
          position={[
            selectedEntry.pillar.position[0],
            0.032,
            selectedEntry.pillar.position[2],
          ]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[0.48, 0.48, 1]}
          material={materials.pedestalRimSelected}
        />
      )}
    </group>
  );
});

// ============================================================================
// 6. Rear 3D Signal-Field Waveform Ribbon (R = 6.2u) & Temporal Needles
// ============================================================================

export const SignalFieldWaveformRibbon = React.memo(function SignalFieldWaveformRibbon({
  showRealHemisphere,
  showSimHemisphere,
  realVertices,
  simVertices,
  anomalyNeedles,
  ribbonBundle,
  needleGeometry,
  isMobileLod,
  materials,
}: {
  showRealHemisphere: boolean;
  showSimHemisphere: boolean;
  realVertices: readonly PositionedSignalRibbonVertex[];
  simVertices: readonly PositionedSignalRibbonVertex[];
  anomalyNeedles: readonly PositionedAnomalyNeedle[];
  ribbonBundle: DetectRibbonGeometryBundle;
  needleGeometry: THREE.BufferGeometry;
  isMobileLod: boolean;
  materials: DetectChamberMaterials;
}) {
  const needlesRef = React.useRef<THREE.InstancedMesh>(null);

  React.useLayoutEffect(() => {
    updateRibbonBufferInPlace(
      ribbonBundle.realRibbon,
      showRealHemisphere ? realVertices : [],
      "REAL_AGENT",
      ribbonBundle.maxSegments,
    );
  }, [ribbonBundle, showRealHemisphere, realVertices]);

  React.useLayoutEffect(() => {
    updateRibbonBufferInPlace(
      ribbonBundle.simRibbon,
      showSimHemisphere ? simVertices : [],
      "SIMULATED_ENGINE",
      ribbonBundle.maxSegments,
    );
  }, [ribbonBundle, showSimHemisphere, simVertices]);

  React.useLayoutEffect(() => {
    const mesh = needlesRef.current;
    if (!mesh || typeof mesh.setMatrixAt !== "function") return;
    const count = Math.min(anomalyNeedles.length, MAX_NEEDLE_INSTANCES);
    mesh.count = count;
    if (count === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const n = anomalyNeedles[i];
      const h = n.severity === "CRITICAL" ? 1.55 : n.severity === "HIGH" ? 1.25 : 0.95;
      dummy.position.set(n.position[0], n.position[1] + h / 2, n.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.set(DETECT_SEVERITY_VISUALS[n.severity].colorHex);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [anomalyNeedles]);

  const segs = isMobileLod ? 28 : 56;
  const hasRealWave = showRealHemisphere && realVertices.length >= 2;
  const hasSimWave = showSimHemisphere && simVertices.length >= 2;

  return (
    <group name="np-detect-signal-ribbon">
      {/* Matte Obsidian Perimeter Arc Track at R = 6.2u (Grounds unmeasured & active states honestly) */}
      {showRealHemisphere && (
        <mesh
          name="np-detect-ribbon-track-real"
          position={[0, 0.012, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={materials.ribbonFlatIdle}
        >
          <ringGeometry
            args={[
              DETECT_SIGNAL_RIBBON_RADIUS - 0.04,
              DETECT_SIGNAL_RIBBON_RADIUS + 0.04,
              segs,
              1,
              118 * DEG_TO_RAD,
              124 * DEG_TO_RAD,
            ]}
          />
        </mesh>
      )}
      {showSimHemisphere && (
        <mesh
          name="np-detect-ribbon-track-sim"
          position={[0, 0.012, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={materials.ribbonFlatIdle}
        >
          <ringGeometry
            args={[
              DETECT_SIGNAL_RIBBON_RADIUS - 0.04,
              DETECT_SIGNAL_RIBBON_RADIUS + 0.04,
              segs,
              1,
              -62 * DEG_TO_RAD,
              124 * DEG_TO_RAD,
            ]}
          />
        </mesh>
      )}

      {/* Pre-Allocated In-Place Updated Real Hemisphere Waveform Ribbon (0 geometry churn) */}
      {hasRealWave && (
        <mesh
          name="np-detect-ribbon-wave-real"
          geometry={ribbonBundle.realRibbon}
          material={materials.ribbonSurface}
        />
      )}

      {/* Pre-Allocated In-Place Updated Simulated Hemisphere Waveform Ribbon (0 geometry churn) */}
      {hasSimWave && (
        <mesh
          name="np-detect-ribbon-wave-sim"
          geometry={ribbonBundle.simRibbon}
          material={materials.ribbonSurface}
        />
      )}

      {/* Single InstancedMesh Temporal Anomaly Timestamp Needles along R = 6.2u */}
      <instancedMesh
        ref={needlesRef}
        visible={anomalyNeedles.length > 0}
        frustumCulled={false}
        name="np-detect-ribbon-needles"
        args={[needleGeometry, materials.needleInstanced, MAX_NEEDLE_INSTANCES]}
      />
    </group>
  );
});

// ============================================================================
// 7. Relationship Conduits, Real Probe Boundaries & Elevated Correlation Arcs
// ============================================================================

const DetectArchedTube = React.memo(function DetectArchedTube({
  from,
  to,
  archHeight,
  radius,
  material,
  isMobileLod,
}: {
  from: Vec3;
  to: Vec3;
  archHeight: number;
  radius: number;
  material: THREE.Material;
  isMobileLod: boolean;
}) {
  const geometry = React.useMemo(() => {
    const start = new THREE.Vector3(from[0], from[1] + 0.06, from[2]);
    const end = new THREE.Vector3(to[0], to[1] + 0.06, to[2]);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    mid.y += archHeight;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    return new THREE.TubeGeometry(curve, isMobileLod ? 10 : 18, radius, 6, false);
  }, [from, to, archHeight, radius, isMobileLod]);

  React.useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return <mesh geometry={geometry} material={material} />;
});

export const RelationshipConduits = React.memo(function RelationshipConduits({
  conduits,
  realProbeBoundaries,
  realAnchorPosition,
  correlationArcs,
  isMobileLod,
  materials,
}: {
  conduits: readonly PositionedConduit[];
  realProbeBoundaries: readonly PositionedProbeBoundary[];
  realAnchorPosition: Vec3 | null;
  correlationArcs: readonly { readonly key: string; readonly from: Vec3; readonly to: Vec3 }[];
  isMobileLod: boolean;
  materials: DetectChamberMaterials;
}) {
  // Share one prism + one apex sphere geometry across all 3 translucent probe-boundary markers
  const probeGeos = React.useMemo(
    () => ({
      prism: new THREE.CylinderGeometry(0.2, 0.28, 0.56, 6),
      apex: new THREE.SphereGeometry(0.045, 8, 8),
    }),
    [],
  );

  React.useEffect(() => {
    return () => {
      probeGeos.prism.dispose();
      probeGeos.apex.dispose();
    };
  }, [probeGeos]);

  return (
    <group name="np-detect-relationship-conduits">
      {/* Read-Only Static SIMULATED_ENGINE Topology Conduits */}
      {conduits.map((c) => (
        <DetectArchedTube
          key={c.linkKey}
          from={c.from}
          to={c.to}
          archHeight={0.14}
          radius={0.02}
          material={materials.conduitSim}
          isMobileLod={isMobileLod}
        />
      ))}

      {/* Canonical P64-CRIT-01 Real-Host Inferred Probe-Boundary Markers (NEVER NP-3D-CGW-01) */}
      {realProbeBoundaries.map((pb) => (
        <group key={pb.entityKey} name={`np-detect-probe-${pb.hopKey}`} position={pb.position}>
          <mesh position={[0, 0.36, 0]} geometry={probeGeos.prism} material={materials.probeGlass} />
          <mesh position={[0, 0.7, 0]} geometry={probeGeos.apex} material={materials.probeApex} />
        </group>
      ))}

      {/* Canonical Real-Host Floor Conduits to Translucent Probe Boundaries */}
      {realAnchorPosition &&
        realProbeBoundaries.map((pb) => (
          <DetectArchedTube
            key={`real-hop-${pb.hopKey}`}
            from={realAnchorPosition}
            to={pb.position}
            archHeight={0.12}
            radius={0.018}
            material={materials.conduitReal}
            isMobileLod={isMobileLod}
          />
        ))}

      {/* Elevated Arched Co-Incident Correlation Arcs (Mounted ONLY when selected anomaly shares incident_id) */}
      {correlationArcs.map((arc) => (
        <DetectArchedTube
          key={arc.key}
          from={arc.from}
          to={arc.to}
          archHeight={1.55}
          radius={0.024}
          material={materials.correlationArc}
          isMobileLod={isMobileLod}
        />
      ))}
    </group>
  );
});

// ============================================================================
// 8. Low-Profile Frosted Amber Demo Sandbox Sector Barrier (West Hemisphere)
// ============================================================================

export const DemoSandboxSectorBarrier = React.memo(function DemoSandboxSectorBarrier({
  materials,
  isMobileLod,
}: {
  materials: DetectChamberMaterials;
  isMobileLod: boolean;
}) {
  const segs = isMobileLod ? 20 : 40;
  return (
    <group name="np-detect-demo-sandbox-barrier">
      {/* Low-profile 0.46u frosted amber perimeter curb sealing West REAL_AGENT Hemisphere */}
      <mesh position={[0, 0.24, 0]} material={materials.demoBarrierGlass}>
        <cylinderGeometry
          args={[
            DETECT_SEVERITY_RADII.LOW + 0.3,
            DETECT_SEVERITY_RADII.LOW + 0.3,
            0.46,
            segs,
            1,
            true,
            Math.PI * 1.04,
            Math.PI * 0.92,
          ]}
        />
      </mesh>
      {/* Subtle amber rail along X = -0.22 meridian edge */}
      <mesh position={[-0.22, 0.47, 0]} material={materials.demoBarrierFrame}>
        <boxGeometry args={[0.024, 0.024, 10.6]} />
      </mesh>
    </group>
  );
});
