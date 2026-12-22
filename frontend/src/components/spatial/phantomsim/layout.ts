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

// ---------------------------------------------------------------------------
// Milestone 5.4 — Spatial Editing, Collision Guard & Persisted Coordinate Mapping
// ---------------------------------------------------------------------------

export const MIN_NODE_SPACING_WORLD = 2.4;
export const MAX_STUDIO_EXTENT = 18;
export const WORLD_TO_PERSISTED_SCALE = 40;

/**
 * Clamp a dragged or nudged world (x, z) coordinate within studio bounds and enforce
 * a minimum-distance collision guard against all other devices on the floor.
 */
export function enforceMinNodeSpacing(
  candidate: Vec3,
  otherPositions: Vec3[],
  minSpacing: number = MIN_NODE_SPACING_WORLD,
): Vec3 {
  let x = Math.max(-MAX_STUDIO_EXTENT, Math.min(MAX_STUDIO_EXTENT, candidate[0]));
  let z = Math.max(-MAX_STUDIO_EXTENT, Math.min(MAX_STUDIO_EXTENT, candidate[2]));

  // Iterative relaxation (max 6 passes) resolves multi-node cluster overlaps deterministically
  for (let pass = 0; pass < 6; pass++) {
    let pushed = false;
    for (const [ox, , oz] of otherPositions) {
      const dx = x - ox;
      const dz = z - oz;
      const dist = Math.hypot(dx, dz);
      if (dist < minSpacing) {
        const angle = dist > 1e-4 ? Math.atan2(dz, dx) : (pass * Math.PI) / 3;
        const pushDist = minSpacing - dist + 0.05;
        x += Math.cos(angle) * pushDist;
        z += Math.sin(angle) * pushDist;
        x = Math.max(-MAX_STUDIO_EXTENT, Math.min(MAX_STUDIO_EXTENT, x));
        z = Math.max(-MAX_STUDIO_EXTENT, Math.min(MAX_STUDIO_EXTENT, z));
        pushed = true;
      }
    }
    if (!pushed) break;
  }

  return [Number(x.toFixed(3)), 0, Number(z.toFixed(3))];
}

/**
 * Deterministically find a non-overlapping studio floor position for a newly added node.
 */
export function findDeterministicPlacement(existingPositions: Vec3[]): Vec3 {
  if (existingPositions.length === 0) return [0, 0, 0];
  for (let ring = 1; ring <= 8; ring++) {
    const r = ring * 3.0;
    const steps = ring * 6;
    for (let i = 0; i < steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const cand: Vec3 = [Number((Math.cos(theta) * r).toFixed(3)), 0, Number((Math.sin(theta) * r).toFixed(3))];
      const collides = existingPositions.some(
        ([ox, , oz]) => Math.hypot(cand[0] - ox, cand[2] - oz) < MIN_NODE_SPACING_WORLD,
      );
      if (!collides) return cand;
    }
  }
  return enforceMinNodeSpacing([0, 0, 0], existingPositions);
}

/**
 * Convert world studio (x, z) back into persisted PostgreSQL (pos_x, pos_y) coordinates.
 * Inverse of linear studio projection so saved positions restore cleanly across reloads.
 */
export function worldToPersistedCoords(world: Vec3): { pos_x: number; pos_y: number } {
  return {
    pos_x: Number((world[0] * WORLD_TO_PERSISTED_SCALE).toFixed(2)),
    pos_y: Number((world[2] * WORLD_TO_PERSISTED_SCALE).toFixed(2)),
  };
}

/**
 * Direct persisted-to-world projection used when a custom topology has explicit saved coordinates.
 */
export function computeEditableSpatialPositions(
  nodes: SimulationNodeResponse[],
  hasCustomSavedLayout: boolean,
): Record<string, Vec3> {
  if (!hasCustomSavedLayout) {
    return computeSpatialNodePositions(nodes);
  }
  const out: Record<string, Vec3> = {};
  for (const n of nodes) {
    out[n.node_key] = [
      Number((n.pos_x / WORLD_TO_PERSISTED_SCALE).toFixed(3)),
      0,
      Number((n.pos_y / WORLD_TO_PERSISTED_SCALE).toFixed(3)),
    ];
  }
  return out;
}

export interface DraftValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Client-side pre-save validator mirroring backend topology limits (<=50 nodes, <=100 links).
 * Backend validation remains authoritative on PUT /api/v1/simulations/networks/{id}.
 */
export function validateDraftTopology(
  nodes: SimulationNodeResponse[],
  links: SimulationLinkResponse[],
): DraftValidationResult {
  const errors: string[] = [];
  if (nodes.length < 1) errors.push("Topology must contain at least 1 device.");
  if (nodes.length > 50) errors.push(`Maximum 50 devices allowed (currently ${nodes.length}).`);
  if (links.length > 100) errors.push(`Maximum 100 connections allowed (currently ${links.length}).`);

  const keys = new Set<string>();
  for (const n of nodes) {
    if (!n.node_key.trim()) errors.push("Device key cannot be empty.");
    if (keys.has(n.node_key)) errors.push(`Duplicate device key: ${n.node_key}`);
    keys.add(n.node_key);
    if (!n.label.trim()) errors.push(`Device ${n.node_key} requires a label.`);
    if (!n.ip_label.trim()) errors.push(`Device ${n.node_key} requires an IP label.`);
    if (n.base_latency_ms < 0 || n.base_latency_ms > 5000) {
      errors.push(`Device ${n.node_key} base latency must be 0–5000 ms.`);
    }
  }

  for (const l of links) {
    if (!keys.has(l.source_node_key) || !keys.has(l.target_node_key)) {
      errors.push(`Link ${l.link_key} references a missing device.`);
    }
    if (l.source_node_key === l.target_node_key) {
      errors.push(`Link ${l.link_key} cannot connect a device to itself.`);
    }
    if (l.bandwidth_mbps <= 0 || l.bandwidth_mbps > 1_000_000) {
      errors.push(`Link ${l.link_key} bandwidth must be > 0 Mbps.`);
    }
    if (l.base_latency_ms < 0 || l.base_latency_ms > 5000) {
      errors.push(`Link ${l.link_key} latency must be 0–5000 ms.`);
    }
    if (l.base_jitter_ms < 0 || l.base_jitter_ms > 2000) {
      errors.push(`Link ${l.link_key} jitter must be 0–2000 ms.`);
    }
    if (l.base_packet_loss_pct < 0 || l.base_packet_loss_pct > 100) {
      errors.push(`Link ${l.link_key} packet loss must be 0–100%.`);
    }
  }

  return { valid: errors.length === 0, errors };
}
