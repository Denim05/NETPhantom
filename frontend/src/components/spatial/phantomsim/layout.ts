import type { HardwareAssetId } from "@/components/spatial/hardware-registry";
import type { HardwareVisualState } from "@/components/spatial/materials";
import type {
  SimLinkState,
  SimulationLinkResponse,
  SimulationNodeResponse,
  TickLinkStatus,
  TickNodeMetric,
} from "@/lib/types";
import type { SpatialCameraPresetId } from "@/stores/phantomsim-store";

export type Vec3 = [number, number, number];

export type ResolvedDeviceVisual =
  | { kind: "hardware"; assetId: HardwareAssetId; scale: number; yOffset: number }
  | { kind: "schematic_fallback"; reason: string; scale: number; yOffset: number };

export type ConnectionHealthState = "NORMAL" | "DEGRADED" | "DISCONNECTED" | "UNKNOWN";

export interface SpatialCameraPose {
  position: Vec3;
  target: Vec3;
}

const VALID_HARDWARE_IDS = new Set<HardwareAssetId>([
  "NP-3D-GW-01",
  "NP-3D-RTR-01",
  "NP-3D-SW-01",
  "NP-3D-FW-01",
  "NP-3D-RACK-01",
  "NP-3D-SRV-01",
  "NP-3D-AP-01",
  "NP-3D-WS-01",
  "NP-3D-LAP-01",
  "NP-3D-IOT-01",
]);

/**
 * Resolve a SimulationNodeResponse to an approved NetPhantom 3D hardware model
 * or an explicit schematic fallback for unsupported/external destination nodes.
 */
export function resolveHardwareModelForNode(node: SimulationNodeResponse): ResolvedDeviceVisual {
  const roleHint = String(node.config?.role ?? node.config?.device_kind ?? "").toLowerCase();
  const labelLower = node.label.toLowerCase();
  if (
    roleHint === "internet" ||
    roleHint === "external" ||
    labelLower.includes("internet") ||
    labelLower.includes("external wan")
  ) {
    return {
      kind: "schematic_fallback",
      reason: "External destination schematic beacon",
      scale: 0.72,
      yOffset: 0.48,
    };
  }

  let assetId: HardwareAssetId | null = null;
  if (node.hardware_profile && VALID_HARDWARE_IDS.has(node.hardware_profile)) {
    assetId = node.hardware_profile;
  } else if (node.is_gateway) {
    assetId = "NP-3D-GW-01";
  } else if (node.node_type === "router") {
    assetId = "NP-3D-RTR-01";
  } else if (node.node_type === "server") {
    assetId = "NP-3D-SRV-01";
  } else if (node.node_type === "dns_service") {
    assetId = "NP-3D-FW-01";
  } else if (node.node_type === "endpoint") {
    assetId = "NP-3D-WS-01";
  }

  if (!assetId) {
    return {
      kind: "schematic_fallback",
      reason: "Unsupported device type schematic fallback",
      scale: 0.68,
      yOffset: 0.42,
    };
  }

  // Harmonize physical scale across the 10-model NetPhantom hardware family so
  // 1U rack appliances, 42U racks, towers, laptops, APs, and IoT units sit proportionally.
  switch (assetId) {
    case "NP-3D-RACK-01":
      return { kind: "hardware", assetId, scale: 0.42, yOffset: 0.72 };
    case "NP-3D-WS-01":
      return { kind: "hardware", assetId, scale: 0.48, yOffset: 0.46 };
    case "NP-3D-LAP-01":
      return { kind: "hardware", assetId, scale: 0.56, yOffset: 0.22 };
    case "NP-3D-AP-01":
      return { kind: "hardware", assetId, scale: 0.62, yOffset: 0.2 };
    case "NP-3D-IOT-01":
      return { kind: "hardware", assetId, scale: 0.64, yOffset: 0.26 };
    default:
      // 1U Rack Appliances: GW, RTR, SW, FW, SRV
      return { kind: "hardware", assetId, scale: 0.5, yOffset: 0.22 };
  }
}

/**
 * Map authentic observable node telemetry state to hardware LED state.
 * Never fabricates ONLINE when no session telemetry exists.
 */
export function resolveNodeVisualState(
  metric: TickNodeMetric | undefined,
  sessionRunningOrPaused: boolean,
): HardwareVisualState {
  if (!metric || !sessionRunningOrPaused) {
    return "OFFLINE";
  }
  if (metric.operational_state === "DOWN") return "REVOKED";
  if (
    metric.operational_state === "DEGRADED" ||
    (metric.dns_rcode !== null && metric.dns_rcode !== "NOERROR") ||
    (metric.packet_loss_pct !== null && metric.packet_loss_pct >= 5) ||
    metric.connection_failures > 0
  ) {
    return "DEGRADED";
  }
  return "ONLINE";
}

/**
 * Derive link health state strictly from persisted/observable TickLinkStatus.
 * Never invents health from visual effects.
 */
export function resolveConnectionHealthState(
  linkStatus: TickLinkStatus | undefined,
  hasActiveSession: boolean,
): ConnectionHealthState {
  if (!hasActiveSession || !linkStatus) {
    return "UNKNOWN";
  }
  const st: SimLinkState = linkStatus.effective_state;
  if (st === "DOWN") return "DISCONNECTED";
  if (st === "DEGRADED" || linkStatus.effective_loss_pct >= 5 || linkStatus.utilization_pct >= 85) {
    return "DEGRADED";
  }
  return "NORMAL";
}

/**
 * Deterministically map backend topology (pos_x, pos_y) into centered 3D studio coordinates.
 * Handles topologies from 1 up to 50 nodes with clean spacing and zero overlapping hardware.
 */
export function computeSpatialNodePositions(
  nodes: SimulationNodeResponse[],
): Record<string, Vec3> {
  const result: Record<string, Vec3> = {};
  if (nodes.length === 0) return result;

  const xs = nodes.map((n) => n.pos_x);
  const ys = nodes.map((n) => n.pos_y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX;
  const spanY = maxY - minY;

  // If all nodes share identical coordinates (e.g. brand new unpositioned custom topology),
  // arrange them deterministically on a clean studio grid.
  if (spanX < 1e-3 && spanY < 1e-3) {
    const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
    const spacing = 3.8;
    nodes.forEach((node, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const cx = (col - (cols - 1) / 2) * spacing;
      const cz = (row - (Math.ceil(nodes.length / cols) - 1) / 2) * spacing;
      result[node.node_key] = [Number(cx.toFixed(3)), 0, Number(cz.toFixed(3))];
    });
    return result;
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  // Scale studio footprint proportionally to node count while keeping generous clearance.
  const targetWidth = Math.min(24, Math.max(10, Math.sqrt(nodes.length) * 4.4));
  const targetDepth = Math.min(18, Math.max(7.5, Math.sqrt(nodes.length) * 3.4));
  const scaleX = spanX > 1e-3 ? targetWidth / spanX : 1;
  const scaleZ = spanY > 1e-3 ? targetDepth / spanY : 1;
  const uniformScale = Math.min(scaleX, scaleZ);

  for (const node of nodes) {
    const x = (node.pos_x - centerX) * uniformScale;
    const z = (node.pos_y - centerY) * uniformScale;
    result[node.node_key] = [Number(x.toFixed(3)), 0, Number(z.toFixed(3))];
  }

  return result;
}

/**
 * Compute deterministic 3D camera poses for all 6 required presets:
 * OVERVIEW, NETWORK_CENTER, GATEWAY, SECURITY, SERVER_RACK, SELECTED_DEVICE.
 */
export function computeCameraPresetPose(params: {
  preset: SpatialCameraPresetId;
  nodes: SimulationNodeResponse[];
  positions: Record<string, Vec3>;
  selectedNodeKey: string | null;
}): SpatialCameraPose {
  const { preset, nodes, positions, selectedNodeKey } = params;
  const coords = Object.values(positions);

  let maxRadius = 6;
  if (coords.length > 0) {
    maxRadius = Math.max(
      5.5,
      ...coords.map(([x, , z]) => Math.hypot(x, z)),
    );
  }

  const findAnchor = (predicate: (n: SimulationNodeResponse) => boolean): Vec3 | null => {
    const match = nodes.find(predicate);
    return match ? (positions[match.node_key] ?? null) : null;
  };

  if (preset === "SELECTED_DEVICE" && selectedNodeKey && positions[selectedNodeKey]) {
    const [x, , z] = positions[selectedNodeKey];
    return {
      position: [x + 3.1, 2.35, z + 3.6],
      target: [x, 0.35, z],
    };
  }

  if (preset === "GATEWAY") {
    const anchor =
      findAnchor((n) => n.is_gateway || n.hardware_profile === "NP-3D-GW-01") ??
      findAnchor((n) => n.node_type === "router");
    if (anchor) {
      return {
        position: [anchor[0] + 3.6, 2.6, anchor[2] + 4.1],
        target: [anchor[0], 0.35, anchor[2]],
      };
    }
  }

  if (preset === "SECURITY") {
    const anchor =
      findAnchor(
        (n) => n.hardware_profile === "NP-3D-FW-01" || n.node_type === "dns_service",
      ) ?? findAnchor((n) => n.is_gateway);
    if (anchor) {
      return {
        position: [anchor[0] - 3.4, 2.55, anchor[2] + 3.9],
        target: [anchor[0], 0.35, anchor[2]],
      };
    }
  }

  if (preset === "SERVER_RACK") {
    const anchor =
      findAnchor(
        (n) =>
          n.hardware_profile === "NP-3D-RACK-01" ||
          n.hardware_profile === "NP-3D-SRV-01" ||
          n.node_type === "server",
      ) ?? null;
    if (anchor) {
      return {
        position: [anchor[0] + 3.8, 2.8, anchor[2] + 4.2],
        target: [anchor[0], 0.45, anchor[2]],
      };
    }
  }

  if (preset === "NETWORK_CENTER") {
    const dist = Math.max(9.5, maxRadius * 1.45);
    return {
      position: [0, dist * 0.78, dist * 0.92],
      target: [0, 0.15, 0],
    };
  }

  // OVERVIEW — Balanced cinematic 3/4 establishing view
  const dist = Math.max(10.5, maxRadius * 1.55);
  return {
    position: [dist * 0.72, dist * 0.56, dist * 0.92],
    target: [0, 0.15, 0],
  };
}

/**
 * Helper to look up link telemetry by link_key or endpoint pair.
 */
export function findLinkStatus(
  link: SimulationLinkResponse,
  statuses: TickLinkStatus[],
): TickLinkStatus | undefined {
  return statuses.find(
    (s) =>
      s.link_key === link.link_key ||
      (s.source_node_key === link.source_node_key && s.target_node_key === link.target_node_key) ||
      (s.source_node_key === link.target_node_key && s.target_node_key === link.source_node_key),
  );
}
