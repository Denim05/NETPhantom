import type {
  OverviewCameraPresetId,
  OverviewSelection,
  OverviewSubsystemKey,
  ProbeBoundaryHopKey,
} from "./overview-presets";
import type { OverviewChamberViewModel, SpatialHardwareNodeVM } from "./overview-view-model";

/**
 * Stage B — Pure 3D Coordinate & Camera Pose Generator (Lazy Overview Chunk ONLY).
 *
 * Imported EXCLUSIVELY by OverviewCommandScene.tsx & OverviewArchitectureMeshes.tsx
 * so Rollup keeps all 3D spatial layout logic inside the lazy OverviewCommandScene chunk.
 */

export type Vec3 = [number, number, number];

export interface CameraPose {
  position: Vec3;
  target: Vec3;
}

export const REAL_WING_CENTER: Vec3 = [-4.4, 0, 0.2];
export const SIM_WING_CENTER: Vec3 = [4.4, 0, 0.2];
export const SYSTEM_BRIDGE_POS: Vec3 = [0, 0.22, -4.8];

export const REAL_ENTITY_POSITIONS: Record<string, Vec3> = {
  "real:local_nic": [-5.8, 0, 1.4],
  "real:default_gateway": [-3.8, 0, 0.2],
  "real:probe:dns_resolver": [-4.8, 0, -2.0],
  "real:probe:upstream_wan": [-2.8, 0, -2.0],
  "real:probe:external_target": [-3.8, 0, -3.4],
};

export const PROBE_BOUNDARY_POSITIONS: Record<ProbeBoundaryHopKey, Vec3> = {
  dns_resolver: REAL_ENTITY_POSITIONS["real:probe:dns_resolver"],
  upstream_wan: REAL_ENTITY_POSITIONS["real:probe:upstream_wan"],
  external_target: REAL_ENTITY_POSITIONS["real:probe:external_target"],
};

export const SYSTEM_SUBSYSTEM_POSITIONS: Record<OverviewSubsystemKey, Vec3> = {
  postgres: [-0.95, 0.34, -4.8],
  polling: [0, 0.34, -4.8],
  intelligence: [0.95, 0.34, -4.8],
};

export const SIM_STANDBY_SILHOUETTE_POSITIONS: Vec3[] = [
  [3.4, 0, 0.9],
  [5.3, 0, 0.5],
  [4.5, 0, -1.5],
  [6.2, 0, -1.2],
];

export const FIXED_CAMERA_POSES: Record<Exclude<OverviewCameraPresetId, "entity_focus">, CameraPose> = {
  chamber: {
    position: [0, 6.8, 12.2],
    target: [0, 0.2, -0.4],
  },
  real_wing: {
    position: [-4.8, 3.6, 5.8],
    target: [-4.4, 0.25, -0.6],
  },
  sim_wing: {
    position: [4.8, 3.8, 6.2],
    target: [4.4, 0.25, -0.2],
  },
  system_core: {
    position: [0, 2.8, -0.2],
    target: [0, 0.22, -4.4],
  },
};

/**
 * Computes deterministic orbital positions for up to 12 Desktop / 6 Mobile simulated
 * cluster devices in the Right Wing (`x >= 1.8`, never crossing the Provenance Meridian).
 */
export function computeSimulatedClusterPositions(
  nodes: SpatialHardwareNodeVM[],
): Map<string, Vec3> {
  const map = new Map<string, Vec3>();
  if (nodes.length === 0) return map;

  const coreNodes = nodes.filter((n) => n.roleTier === "core");
  const outerNodes = nodes.filter((n) => n.roleTier !== "core");

  const placeRing = (
    list: SpatialHardwareNodeVM[],
    radius: number,
    startAngle: number,
    endAngle: number,
  ) => {
    const count = list.length;
    if (count === 0) return;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const angle = startAngle + (endAngle - startAngle) * t;
      const x = Math.max(1.85, SIM_WING_CENTER[0] + Math.cos(angle) * radius);
      const z = SIM_WING_CENTER[2] + Math.sin(angle) * radius;
      map.set(list[i].entityKey, [Number(x.toFixed(3)), 0, Number(z.toFixed(3))]);
    }
  };

  // Core infrastructure on inner orbit (r = 1.9u), compute/endpoints on outer arc (r = 3.45u)
  placeRing(coreNodes, 1.9, -Math.PI * 0.65, Math.PI * 0.55);
  placeRing(outerNodes, 3.45, -Math.PI * 0.62, Math.PI * 0.58);

  return map;
}

export function buildEntityPositionIndex(
  viewModel: OverviewChamberViewModel,
): Map<string, Vec3> {
  const index = new Map<string, Vec3>();

  for (const [k, pos] of Object.entries(REAL_ENTITY_POSITIONS)) {
    index.set(k, pos);
  }

  for (const [sub, pos] of Object.entries(SYSTEM_SUBSYSTEM_POSITIONS)) {
    index.set(`system:${sub}`, pos);
  }

  const simPositions = computeSimulatedClusterPositions(viewModel.simulated.visibleClusterNodes);
  for (const [k, pos] of simPositions.entries()) {
    index.set(k, pos);
  }

  return index;
}

export function resolveOverviewCameraPose(params: {
  preset: OverviewCameraPresetId;
  selection: OverviewSelection;
  positions: Map<string, Vec3>;
  isMobileLod: boolean;
}): CameraPose {
  const { preset, selection, positions, isMobileLod } = params;

  if (preset === "entity_focus" && selection.kind !== "none") {
    let targetPos: Vec3 | undefined;
    if (selection.kind === "device") {
      targetPos = positions.get(selection.entityKey);
    } else if (selection.kind === "probe-boundary") {
      targetPos = PROBE_BOUNDARY_POSITIONS[selection.hopKey];
    } else if (selection.kind === "incident") {
      targetPos =
        (selection.targetEntityKey ? positions.get(selection.targetEntityKey) : undefined) ??
        (selection.source === "REAL_AGENT" ? REAL_WING_CENTER : SIM_WING_CENTER);
    } else if (selection.kind === "subsystem") {
      return FIXED_CAMERA_POSES.system_core;
    }

    if (targetPos) {
      const sideOffset = targetPos[0] < 0 ? -1.4 : 1.4;
      const zOffset = isMobileLod ? 4.2 : 3.4;
      return {
        position: [targetPos[0] + sideOffset, targetPos[1] + 2.3, targetPos[2] + zOffset],
        target: [targetPos[0], targetPos[1] + 0.28, targetPos[2]],
      };
    }
  }

  const base = FIXED_CAMERA_POSES[preset === "entity_focus" ? "chamber" : preset];
  if (isMobileLod && (preset === "real_wing" || preset === "sim_wing")) {
    return {
      position: [base.position[0], base.position[1] + 1.0, base.position[2] + 1.8],
      target: base.target,
    };
  }
  return base;
}

export function resolveHardwareModelScale(assetId: string): number {
  switch (assetId) {
    case "NP-3D-RACK-01":
      return 0.34;
    case "NP-3D-WS-01":
    case "NP-3D-LAP-01":
    case "NP-3D-IOT-01":
      return 0.42;
    case "NP-3D-AP-01":
      return 0.46;
    default:
      return 0.28;
  }
}
