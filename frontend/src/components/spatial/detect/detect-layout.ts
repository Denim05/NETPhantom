import type { DataSourceType } from "@/lib/types";
import {
  DETECT_HEMISPHERES,
  DETECT_MERIDIAN_MIN_CLEARANCE,
  DETECT_SEVERITY_RADII,
  DETECT_SIGNAL_RIBBON_RADIUS,
  DETECT_TIER_MONUMENT_POSITION,
  type DetectCameraPresetId,
  type DetectSelection,
  type DetectViewportTier,
} from "./detect-presets";
import type {
  DetectChamberViewModel,
  DetectDeviceVM,
  DetectSignalRibbonPointVM,
  NormalizedDetectAnomaly,
  SpatialAnomalyClusterItem,
} from "./detect-view-model";

/**
 * Milestone 6.4.3 — Stage A: Pure TypeScript Deterministic Polar Spatial Layout Engine.
 *
 * STRICT ARCHITECTURAL INVARIANTS:
 *  - ZERO Three.js, React, React Three Fiber, Drei, or browser rendering imports.
 *  - Enforces canonical ADR-044 severity-ring radii ONLY (1.25u / 2.50u / 3.85u / 5.25u).
 *  - Enforces strict physical hemisphere separation across X = 0 Obsidian Meridian:
 *      * REAL_AGENT strictly in West Hemisphere (X <= -0.45u)
 *      * SIMULATED_ENGINE strictly in East Hemisphere (X >= +0.45u)
 *  - Deterministic output for identical inputs; safe against malformed/non-finite inputs.
 */

export type Vec3 = readonly [number, number, number];

export interface DetectCameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
}

export interface PositionedDeviceNode {
  readonly entityKey: string;
  readonly deviceId: string;
  readonly sourceType: DataSourceType;
  readonly position: Vec3;
  readonly radius: number;
  readonly angleDeg: number;
  readonly staggeredBandOffset: number;
}

export interface PositionedAnomalyPillar {
  readonly anomalyId: string;
  readonly entityKey: string;
  readonly deviceId: string;
  readonly sourceType: DataSourceType;
  readonly position: Vec3;
  readonly height: number;
  readonly ringRadius: number;
  readonly angleDeg: number;
}

export interface PositionedProbeBoundary {
  readonly hopKey: "dns_resolver" | "upstream_wan" | "external_target";
  readonly entityKey: string;
  readonly position: Vec3;
}

export interface PositionedSignalRibbonVertex {
  readonly position: Vec3;
  readonly recordedAtMs: number;
  readonly normalizedElevation: number;
  readonly packetLossPct: number | null;
}

export interface PositionedAnomalyNeedle {
  readonly anomalyId: string;
  readonly sourceType: DataSourceType;
  readonly position: Vec3;
  readonly severity: NormalizedDetectAnomaly["severity"];
}

export interface PositionedConduit {
  readonly linkKey: string;
  readonly sourceType: DataSourceType;
  readonly from: Vec3;
  readonly to: Vec3;
}

export interface DetectChamberLayout {
  readonly viewportTier: DetectViewportTier;
  readonly devices: readonly PositionedDeviceNode[];
  readonly anomalyPillars: readonly PositionedAnomalyPillar[];
  readonly realProbeBoundaries: readonly PositionedProbeBoundary[];
  readonly realRibbonVertices: readonly PositionedSignalRibbonVertex[];
  readonly simulatedRibbonVertices: readonly PositionedSignalRibbonVertex[];
  readonly anomalyNeedles: readonly PositionedAnomalyNeedle[];
  readonly conduits: readonly PositionedConduit[];
  readonly positionIndex: ReadonlyMap<string, Vec3>;
}

const DEG_TO_RAD = Math.PI / 180;
const MIN_DEVICE_ARC_SPACING_U = 0.95;
const DEVICE_STAGGER_OFFSET_U = 0.22;
const PILLAR_TANGENTIAL_OFFSET_U = 0.28;
const RIBBON_BASE_Y = 0.04;
const RIBBON_MAX_HEIGHT_U = 1.45;

function sanitizeFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function roundCoord(value: number): number {
  const clean = sanitizeFinite(value, 0);
  const rounded = Math.round(clean * 10000) / 10000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function freezeVec3(x: number, y: number, z: number): Vec3 {
  return Object.freeze([roundCoord(x), roundCoord(y), roundCoord(z)] as const);
}

/**
 * Converts polar `(radius, angleDeg)` in the XZ ground plane to Cartesian `[x, y, z]`.
 * 0 deg = +X (East / Simulated), 180 deg = -X (West / Real), +90 deg = +Z (South / Camera).
 */
export function polarToCartesian(radius: number, angleDeg: number, y: number = 0): Vec3 {
  const safeR = Math.max(0, sanitizeFinite(radius, DETECT_SEVERITY_RADII.LOW));
  const safeAngle = sanitizeFinite(angleDeg, 0);
  const rad = safeAngle * DEG_TO_RAD;
  return freezeVec3(Math.cos(rad) * safeR, sanitizeFinite(y, 0), Math.sin(rad) * safeR);
}

/**
 * Clamps X strictly into the target provenance hemisphere while maintaining minimum
 * clearance `|X| >= DETECT_MERIDIAN_MIN_CLEARANCE` (0.45u) from the X = 0 Obsidian Meridian.
 */
export function enforceHemisphereSeparation(
  pos: Vec3,
  sourceType: DataSourceType,
): Vec3 {
  const hemi = DETECT_HEMISPHERES[sourceType];
  const minAbsX = DETECT_MERIDIAN_MIN_CLEARANCE;
  let x = sanitizeFinite(pos[0], hemi.signX * minAbsX);
  if (hemi.signX < 0 && x > -minAbsX) {
    x = -minAbsX;
  } else if (hemi.signX > 0 && x < minAbsX) {
    x = minAbsX;
  }
  return freezeVec3(x, pos[1], pos[2]);
}

/**
 * Computes evenly spaced deterministic angles inside a hemisphere's padded azimuthal arc.
 */
export function distributeHemisphereAngles(
  sourceType: DataSourceType,
  count: number,
): readonly number[] {
  if (count <= 0) return [];
  const hemi = DETECT_HEMISPHERES[sourceType];
  const start = hemi.minAngleDeg + hemi.meridianPaddingDeg;
  const end = hemi.maxAngleDeg - hemi.meridianPaddingDeg;
  if (count === 1) {
    return [roundCoord((start + end) / 2)];
  }
  const span = end - start;
  return Array.from({ length: count }, (_, idx) =>
    roundCoord(start + (span * idx) / (count - 1)),
  );
}

/**
 * Computes safe radial ring placement for devices within one hemisphere, applying
 * deterministic alternating band staggering when tight arc spacing would risk collision.
 */
function positionHemisphereDevices(
  devices: readonly DetectDeviceVM[],
  sourceType: DataSourceType,
): readonly PositionedDeviceNode[] {
  if (devices.length === 0) return [];

  // Bucket devices by their canonical ADR-044 severity ring radius
  const buckets = new Map<number, DetectDeviceVM[]>();
  for (const dev of devices) {
    const r = sanitizeFinite(dev.highestActiveRingRadius, DETECT_SEVERITY_RADII.HEALTHY);
    const list = buckets.get(r);
    if (list) {
      list.push(dev);
    } else {
      buckets.set(r, [dev]);
    }
  }

  const out: PositionedDeviceNode[] = [];
  const sortedRadii = Array.from(buckets.keys()).sort((a, b) => a - b);

  for (const baseRadius of sortedRadii) {
    const bucket = buckets.get(baseRadius)!;
    // Sort deterministically by deviceId so unchanged inputs produce identical coordinates
    bucket.sort((a, b) => a.deviceId.localeCompare(b.deviceId));
    const angles = distributeHemisphereAngles(sourceType, bucket.length);

    const hemi = DETECT_HEMISPHERES[sourceType];
    const usableArcDeg = hemi.maxAngleDeg - hemi.minAngleDeg - 2 * hemi.meridianPaddingDeg;
    const arcLength = baseRadius * usableArcDeg * DEG_TO_RAD;
    const spacing = bucket.length > 1 ? arcLength / (bucket.length - 1) : arcLength;
    const needsStagger = bucket.length > 1 && spacing < MIN_DEVICE_ARC_SPACING_U;

    for (let i = 0; i < bucket.length; i++) {
      const dev = bucket[i];
      const angleDeg = angles[i];
      // Alternating subtle radial offset stays strictly inside the ring's band
      const stagger = needsStagger ? (i % 2 === 0 ? -DEVICE_STAGGER_OFFSET_U : DEVICE_STAGGER_OFFSET_U) : 0;
      const effectiveRadius = Math.max(0.95, baseRadius + stagger);
      const rawPos = polarToCartesian(effectiveRadius, angleDeg, 0);
      const safePos = enforceHemisphereSeparation(rawPos, sourceType);

      out.push(
        Object.freeze({
          entityKey: dev.entityKey,
          deviceId: dev.deviceId,
          sourceType,
          position: safePos,
          radius: roundCoord(effectiveRadius),
          angleDeg,
          staggeredBandOffset: roundCoord(stagger),
        }),
      );
    }
  }

  return out;
}

/**
 * Places spatial anomaly pillars cleanly around their anchor device pedestal using
 * deterministic tangential micro-offsets (zero pillar overlap, zero meridian crossing).
 */
function positionAnomalyPillars(
  spatialAnomalies: readonly SpatialAnomalyClusterItem[],
  deviceMap: ReadonlyMap<string, PositionedDeviceNode>,
): readonly PositionedAnomalyPillar[] {
  const out: PositionedAnomalyPillar[] = [];

  for (const item of spatialAnomalies) {
    const a = item.anomaly;
    const devKey = `device:${a.sourceType}:${a.deviceId}`;
    const anchor = deviceMap.get(devKey);

    const baseRadius = anchor
      ? anchor.radius
      : sanitizeFinite(a.ringRadius, DETECT_SEVERITY_RADII.LOW);
    const baseAngleDeg =
      anchor?.angleDeg ?? (DETECT_HEMISPHERES[a.sourceType].sourceType === "REAL_AGENT" ? 180 : 0);
    const basePos: Vec3 =
      anchor?.position ??
      enforceHemisphereSeparation(polarToCartesian(baseRadius, baseAngleDeg, 0), a.sourceType);

    // Fan multiple anomalies on the same device along the local tangent vector
    const centeredOffsetIdx = item.slotWithinDevice - (item.deviceAnomalyCount - 1) / 2;
    const tangentDist = centeredOffsetIdx * PILLAR_TANGENTIAL_OFFSET_U;
    const rad = baseAngleDeg * DEG_TO_RAD;
    const tx = -Math.sin(rad);
    const tz = Math.cos(rad);

    // Slight radial nudge outward (0.34u) so pillar stands beside hardware bezel without z-fighting
    const radialNudge = a.isActive ? 0.34 : 0.44;
    const rx = Math.cos(rad);
    const rz = Math.sin(rad);

    const rawPos: Vec3 = [
      basePos[0] + rx * radialNudge + tx * tangentDist,
      0.08,
      basePos[2] + rz * radialNudge + tz * tangentDist,
    ];
    const safePos = enforceHemisphereSeparation(rawPos, a.sourceType);

    out.push(
      Object.freeze({
        anomalyId: a.id,
        entityKey: `anomaly:${a.id}`,
        deviceId: a.deviceId,
        sourceType: a.sourceType,
        position: safePos,
        height: roundCoord(sanitizeFinite(a.pillarHeight, 0.18)),
        ringRadius: roundCoord(sanitizeFinite(a.ringRadius, DETECT_SEVERITY_RADII.LOW)),
        angleDeg: baseAngleDeg,
      }),
    );
  }

  return out;
}

/**
 * Generates rear 3D Signal-Field Waveform Ribbon vertices along `R = 6.2u` for one hemisphere.
 * Strictly driven by genuine `TelemetrySeriesPoint` data (returns empty array when unmeasured).
 */
function buildHemisphereRibbonVertices(
  points: readonly DetectSignalRibbonPointVM[],
  sourceType: DataSourceType,
): readonly PositionedSignalRibbonVertex[] {
  if (points.length === 0) return [];
  // Rear south-flanking arc along R = 6.2u, preserving meridian clearance
  // West (REAL_AGENT): 118 deg -> 242 deg; East (SIMULATED_ENGINE): -62 deg -> +62 deg
  const startDeg = sourceType === "REAL_AGENT" ? 242 : -62;
  const endDeg = sourceType === "REAL_AGENT" ? 118 : 62;

  return points.map((pt, idx) => {
    const t = points.length === 1 ? 0.5 : idx / (points.length - 1);
    const angleDeg = startDeg + (endDeg - startDeg) * t;
    const elevY = RIBBON_BASE_Y + Math.max(0, Math.min(1, pt.normalizedElevation)) * RIBBON_MAX_HEIGHT_U;
    const pos = enforceHemisphereSeparation(
      polarToCartesian(DETECT_SIGNAL_RIBBON_RADIUS, angleDeg, elevY),
      sourceType,
    );
    return Object.freeze({
      position: pos,
      recordedAtMs: pt.recordedAtMs,
      normalizedElevation: pt.normalizedElevation,
      packetLossPct: pt.packetLossPct,
    });
  });
}

function buildAnomalyNeedles(
  anomalies: readonly SpatialAnomalyClusterItem[],
  ribbonVertices: readonly PositionedSignalRibbonVertex[],
  sourceType: DataSourceType,
): readonly PositionedAnomalyNeedle[] {
  if (ribbonVertices.length === 0 || anomalies.length === 0) return [];
  const tMin = ribbonVertices[0].recordedAtMs;
  const tMax = ribbonVertices[ribbonVertices.length - 1].recordedAtMs;
  const tSpan = Math.max(1, tMax - tMin);

  const startDeg = sourceType === "REAL_AGENT" ? 242 : -62;
  const endDeg = sourceType === "REAL_AGENT" ? 118 : 62;

  const out: PositionedAnomalyNeedle[] = [];
  for (const item of anomalies) {
    if (item.anomaly.sourceType !== sourceType) continue;
    const ratio = Math.max(0, Math.min(1, (item.anomaly.detectedAtMs - tMin) / tSpan));
    const angleDeg = startDeg + (endDeg - startDeg) * ratio;
    const pos = enforceHemisphereSeparation(
      polarToCartesian(DETECT_SIGNAL_RIBBON_RADIUS, angleDeg, RIBBON_BASE_Y),
      sourceType,
    );
    out.push(
      Object.freeze({
        anomalyId: item.anomaly.id,
        sourceType,
        position: pos,
        severity: item.anomaly.severity,
      }),
    );
  }
  return out;
}

/**
 * Pure entry point: transforms `DetectChamberViewModel` into a deterministic 3D polar layout.
 * On Mobile LOD, renders strictly the active hemisphere (`activeMobileSource`).
 */
export function computeDetectChamberLayout(
  viewModel: DetectChamberViewModel,
  activeMobileSource: DataSourceType = "SIMULATED_ENGINE",
): DetectChamberLayout {
  const isMobile = viewModel.viewportTier === "mobile";
  const includeReal = !viewModel.isDemoSandbox && (!isMobile || activeMobileSource === "REAL_AGENT");
  const includeSim = !isMobile || activeMobileSource === "SIMULATED_ENGINE";

  const realDevices = includeReal
    ? positionHemisphereDevices(viewModel.realHemisphere.devices, "REAL_AGENT")
    : [];
  const simDevices = includeSim
    ? positionHemisphereDevices(viewModel.simulatedHemisphere.devices, "SIMULATED_ENGINE")
    : [];

  const devices = [...realDevices, ...simDevices];
  const deviceMap = new Map<string, PositionedDeviceNode>();
  for (const d of devices) {
    deviceMap.set(d.entityKey, d);
  }

  const visibleSpatialAnomalies = viewModel.spatialAnomalies.filter(
    (item) =>
      (item.anomaly.sourceType === "REAL_AGENT" && includeReal) ||
      (item.anomaly.sourceType === "SIMULATED_ENGINE" && includeSim),
  );

  const anomalyPillars = positionAnomalyPillars(visibleSpatialAnomalies, deviceMap);

  const realProbeBoundaries: PositionedProbeBoundary[] =
    includeReal && viewModel.realHemisphere.realProbeBoundaries.length > 0
      ? viewModel.realHemisphere.realProbeBoundaries.map((pb, idx) => {
          const angles = [140, 180, 220] as const;
          const pos = enforceHemisphereSeparation(
            polarToCartesian(DETECT_SEVERITY_RADII.LOW, angles[idx] ?? 180, 0),
            "REAL_AGENT",
          );
          return Object.freeze({
            hopKey: pb.hopKey,
            entityKey: pb.entityKey,
            position: pos,
          });
        })
      : [];

  const realRibbonVertices = includeReal
    ? buildHemisphereRibbonVertices(viewModel.realHemisphere.signalRibbonPoints, "REAL_AGENT")
    : [];
  const simulatedRibbonVertices = includeSim
    ? buildHemisphereRibbonVertices(
        viewModel.simulatedHemisphere.signalRibbonPoints,
        "SIMULATED_ENGINE",
      )
    : [];

  const anomalyNeedles = [
    ...buildAnomalyNeedles(visibleSpatialAnomalies, realRibbonVertices, "REAL_AGENT"),
    ...buildAnomalyNeedles(visibleSpatialAnomalies, simulatedRibbonVertices, "SIMULATED_ENGINE"),
  ];

  const conduits: PositionedConduit[] = [];
  if (includeSim) {
    for (const c of viewModel.simulatedHemisphere.conduits) {
      const from = deviceMap.get(`device:SIMULATED_ENGINE:${c.sourceDeviceId}`)?.position;
      const to = deviceMap.get(`device:SIMULATED_ENGINE:${c.targetDeviceId}`)?.position;
      if (from && to) {
        conduits.push(
          Object.freeze({
            linkKey: c.linkKey,
            sourceType: "SIMULATED_ENGINE",
            from,
            to,
          }),
        );
      }
    }
  }

  const positionIndex = new Map<string, Vec3>();
  for (const d of devices) {
    positionIndex.set(d.entityKey, d.position);
  }
  for (const p of anomalyPillars) {
    positionIndex.set(p.entityKey, p.position);
  }
  for (const pb of realProbeBoundaries) {
    positionIndex.set(pb.entityKey, pb.position);
  }
  positionIndex.set("tier:RULE_THRESHOLD", freezeVec3(-1.15, 0.85, -5.6));
  positionIndex.set("tier:ZSCORE_FALLBACK", freezeVec3(0, 0.85, -5.6));
  positionIndex.set("tier:ISOLATION_FOREST", freezeVec3(1.15, 0.85, -5.6));

  return Object.freeze({
    viewportTier: viewModel.viewportTier,
    devices,
    anomalyPillars,
    realProbeBoundaries,
    realRibbonVertices,
    simulatedRibbonVertices,
    anomalyNeedles,
    conduits,
    positionIndex,
  });
}

// ============================================================================
// Camera Pose Resolver (CAM-01 through CAM-05 — NP-M643-04 §1)
// ============================================================================

export function resolveDetectCameraPose(params: {
  readonly preset: DetectCameraPresetId;
  readonly selection: DetectSelection;
  readonly positionIndex: ReadonlyMap<string, Vec3>;
  readonly viewportTier: DetectViewportTier;
  readonly activeMobileSource?: DataSourceType;
}): DetectCameraPose {
  const isMobile = params.viewportTier === "mobile";
  const sign = (params.activeMobileSource ?? "SIMULATED_ENGINE") === "REAL_AGENT" ? -1 : 1;

  if (params.preset === "entity_focus") {
    let focusKey: string | null = null;
    if (params.selection.kind === "anomaly") {
      focusKey = `anomaly:${params.selection.anomalyId}`;
    } else if (params.selection.kind === "device") {
      focusKey = `device:${params.selection.source}:${params.selection.deviceId}`;
    } else if (params.selection.kind === "detector_tier") {
      focusKey = `tier:${params.selection.method}`;
    }
    const anchor = focusKey ? params.positionIndex.get(focusKey) : undefined;
    if (anchor) {
      const dx = anchor[0] < 0 ? -1.4 : 1.4;
      return Object.freeze({
        position: freezeVec3(
          anchor[0] + dx * (isMobile ? 0.8 : 1.0),
          anchor[1] + (isMobile ? 2.4 : 2.6),
          anchor[2] + (isMobile ? 3.4 : 3.8),
        ),
        target: freezeVec3(anchor[0], anchor[1] + 0.6, anchor[2]),
      });
    }
  }

  switch (params.preset) {
    case "critical_core":
      return isMobile
        ? Object.freeze({
            position: freezeVec3(sign * 1.6, 4.2, 5.0),
            target: freezeVec3(sign * 1.1, 0.5, 0),
          })
        : Object.freeze({
            position: freezeVec3(0, 4.6, 5.4),
            target: freezeVec3(0, 0.55, 0),
          });

    case "signal_ribbon":
      return isMobile
        ? Object.freeze({
            position: freezeVec3(sign * 2.6, 5.2, -0.6),
            target: freezeVec3(sign * 2.4, 0.6, 5.6),
          })
        : Object.freeze({
            position: freezeVec3(0, 5.8, -1.6),
            target: freezeVec3(0, 0.7, 5.8),
          });

    case "tier_core":
      return Object.freeze({
        position: freezeVec3(0, isMobile ? 3.0 : 3.2, isMobile ? -1.4 : -1.2),
        target: freezeVec3(
          DETECT_TIER_MONUMENT_POSITION[0],
          1.0,
          DETECT_TIER_MONUMENT_POSITION[2] + 0.2,
        ),
      });

    case "chamber":
    default:
      return isMobile
        ? Object.freeze({
            position: freezeVec3(sign * 2.4, 7.6, 9.4),
            target: freezeVec3(sign * 2.1, 0.2, 0),
          })
        : Object.freeze({
            position: freezeVec3(0, 8.8, 12.2),
            target: freezeVec3(0, 0.2, -0.4),
          });
  }
}
