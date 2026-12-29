import * as React from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { HardwareModelMesh } from "@/components/spatial/hardware-library";
import {
  createHardwareGeometryPool,
  HardwareGeometryPool,
  HardwareGeometryPoolContext,
} from "@/components/spatial/hardware-geometry-pool";
import {
  createNetPhantomMaterials,
  type HardwareVisualState,
} from "@/components/spatial/materials";
import {
  DiagnosticSignalOverlay,
  type DiagnosticSignalSeverity,
  type ObservableDiagnosticSignal,
} from "@/components/spatial/DiagnosticSignalOverlay";
import {
  collectRendererResourceCounts,
  estimateGeometryBufferBytes,
  estimateTextureAndTargetBytes,
  type SpatialRuntimeStats,
} from "@/components/spatial/gpu-metrics";
import type { SpatialSceneRenderProps } from "@/components/spatial/SpatialEnvironmentShell";
import type { DataSourceType } from "@/lib/types";
import {
  getDetectResponsiveLimits,
  getDetectSelectionEntityKey,
  resolveDetectKeyboardAction,
  type DetectCameraPresetId,
  type DetectKeyboardAction,
  type DetectResponsiveLimits,
  type DetectSelection,
  type KeyboardTargetSnapshot,
} from "./detect-presets";
import type {
  DetectChamberViewModel,
  DetectDeviceVM,
  NormalizedDetectAnomaly,
} from "./detect-view-model";
import {
  computeDetectChamberLayout,
  resolveDetectCameraPose,
  type DetectCameraPose,
  type DetectChamberLayout,
  type Vec3,
} from "./detect-layout";
import {
  createDetectChamberMaterials,
  createDetectHorizonRingsBundle,
  createDetectRibbonGeometryBundle,
  DemoSandboxSectorBarrier,
  DetectionTierMonument,
  InstancedAnomalyPillars,
  PolarTelemetryWellFloor,
  RelationshipConduits,
  SignalFieldWaveformRibbon,
  type DetectChamberMaterials,
  type DetectHorizonRingsBundle,
  type DetectRibbonGeometryBundle,
  type EnrichedPillarEntry,
} from "./DetectArchitectureMeshes";
import {
  DetectSceneResourceOwner,
  releaseDetectDirectionalLightShadows,
  type DetectResponsiveGeometrySet,
} from "./detect-resource-lifecycle";

/**
 * Milestone 6.4.3 — Stage B: Lazy-Loaded Signal Telemetry Chamber 3D Scene (`AnomalySignalScene`).
 *
 * STRICT LIFECYCLE, PROVENANCE & PERFORMANCE INVARIANTS:
 *  - Mounts EXCLUSIVELY inside `SpatialEnvironmentShell` (never creates an unmanaged WebGL context).
 *  - Registers `{ gl, scene, stopRendering, disposeResources: resourceOwner.disposeAll }`
 *    synchronously inside `Canvas.onCreated` with `resourceOwner.markManagerRegistered()`.
 *  - True `frameloop="demand"` (`0` frames/sec undisturbed, hidden, or mobile expanded sheet):
 *    `<DetectEnvironmentRig>` memoized with `<Environment frames={1}>` so PMREM cubemap renders once;
 *    camera transitions trigger strictly on `transitionKey` changes (zero polling camera hijack).
 *  - Reuses accepted Stage A `detect-presets`, `detect-view-model`, `detect-layout`, and
 *    `detect-resource-lifecycle` verbatim without duplicating logic or modifying Stage A contracts.
 *  - Zero default post-processing passes (`ADR-036`); zero fabricated telemetry or ground truth (`ADR-012`).
 */

declare global {
  interface Window {
    __NP_DETECT_STATS__?: () => SpatialRuntimeStats;
  }
}

export interface AnomalySignalSceneProps {
  shell: SpatialSceneRenderProps;
  viewModel: DetectChamberViewModel;
  cameraPreset: DetectCameraPresetId;
  cameraResetNonce: number;
  selection: DetectSelection;
  hoveredEntityKey: string | null;
  activeMobileSource?: DataSourceType;
  onSelect: (selection: DetectSelection) => void;
  onHoverChange: (entityKey: string | null) => void;
  /** Optional chamber keyboard wiring using accepted Stage A keyboard guards (default false). */
  enableKeyboardShortcuts?: boolean;
  onCameraPresetChange?: (preset: DetectCameraPresetId) => void;
  onCameraReset?: () => void;
  onToggleInspector?: () => void;
  onCycleDock?: () => void;
}

// ============================================================================
// 1. Exported Pure Scene Helpers & DOM Keyboard Guard Bridge
// ============================================================================

const MODAL_DIALOG_SELECTOR =
  '[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"]';
const EDITABLE_ANCESTOR_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]';

export function hasOpenModalDialogInDocument(): boolean {
  if (typeof document === "undefined") return false;
  return document.querySelector(MODAL_DIALOG_SELECTOR) !== null;
}

export function extractKeyboardTargetSnapshot(
  target: EventTarget | null,
): KeyboardTargetSnapshot | null {
  if (!target || typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return null;
  }
  return {
    tagName: target.tagName,
    isContentEditable: target.isContentEditable,
    contentEditableAttr: target.getAttribute("contenteditable"),
    role: target.getAttribute("role"),
    insideEditable: target.closest(EDITABLE_ANCESTOR_SELECTOR) !== null,
    insideModalDialog: target.closest(MODAL_DIALOG_SELECTOR) !== null,
  };
}

/**
 * Bridges a browser `KeyboardEvent` to Stage A's pure `resolveDetectKeyboardAction()`
 * with modal/editable focus suppression and monotonic duplicate-event protection.
 */
export function dispatchDetectKeyboardEvent(
  event: KeyboardEvent,
  params: {
    readonly activePreset: DetectCameraPresetId;
    readonly selectedAnomalyId: string | null;
    readonly anomalyIdsInOrder: readonly string[];
    readonly isMobileViewport: boolean;
    readonly lastHandledEventId: string | null;
  },
): { readonly action: DetectKeyboardAction; readonly eventId: string } {
  const eventId = `${event.type}:${event.key}:${event.timeStamp}`;
  const action = resolveDetectKeyboardAction({
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    altKey: event.altKey,
    repeat: event.repeat,
    isComposing: event.isComposing,
    defaultPrevented: event.defaultPrevented,
    eventId,
    lastHandledEventId: params.lastHandledEventId,
    target: extractKeyboardTargetSnapshot(event.target),
    hasOpenModalDialog: hasOpenModalDialogInDocument(),
    isMobileViewport: params.isMobileViewport,
    activePreset: params.activePreset,
    selectedAnomalyId: params.selectedAnomalyId,
    anomalyIdsInOrder: params.anomalyIdsInOrder,
  });
  return { action, eventId };
}

/**
 * Maps `DetectDeviceVM` honestly to `HardwareModelMesh`'s visual diode state without
 * ever fabricating ONLINE on unknown devices or mislabeling anomalies as REVOKED.
 */
export function resolveDetectDeviceVisualState(device: DetectDeviceVM): HardwareVisualState {
  const raw = device.deviceStatus.toUpperCase();
  if (raw === "OFFLINE") return "OFFLINE";
  if (raw === "REVOKED") return "REVOKED";
  if (raw === "PENDING") return "PENDING";
  if (raw === "DEGRADED" || device.openAnomalyCount > 0 || device.highestSeverity !== "HEALTHY") {
    return "DEGRADED";
  }
  if (raw === "ONLINE") return "ONLINE";
  return "NO_ACTIVE_AGENT";
}

export function resolveDetectHardwareScale(assetId: string): number {
  switch (assetId) {
    case "NP-3D-RACK-01":
      return 0.32;
    case "NP-3D-WS-01":
    case "NP-3D-LAP-01":
    case "NP-3D-IOT-01":
      return 0.38;
    case "NP-3D-AP-01":
      return 0.42;
    default:
      return 0.26;
  }
}

function toOverlaySeverity(
  sev: NormalizedDetectAnomaly["severity"],
): DiagnosticSignalSeverity {
  if (sev === "CRITICAL" || sev === "HIGH" || sev === "MEDIUM" || sev === "LOW") {
    return sev;
  }
  return "MEDIUM";
}

/**
 * Assembles blind `ObservableDiagnosticSignal[]` strictly bounded to `limits.maxOverlaySignals`
 * (`<= 6` desktop/tablet, `<= 3` mobile) for Milestone 6.4.1 `DiagnosticSignalOverlay`.
 */
export function buildDetectObservableSignals(
  viewModel: DetectChamberViewModel,
  layout: DetectChamberLayout,
  limits: DetectResponsiveLimits,
  selectedAnomalyId: string | null,
): ObservableDiagnosticSignal[] {
  const pillarById = new Map(layout.anomalyPillars.map((p) => [p.anomalyId, p]));
  const anomalyById = new Map(viewModel.allNormalizedAnomalies.map((a) => [a.id, a]));

  const candidates = layout.anomalyPillars
    .map((pillar) => ({ pillar, anomaly: anomalyById.get(pillar.anomalyId) }))
    .filter(
      (
        entry,
      ): entry is {
        pillar: (typeof layout.anomalyPillars)[number];
        anomaly: NormalizedDetectAnomaly;
      } => {
        if (!entry.anomaly || entry.anomaly.isResolved) return false;
        if (entry.anomaly.id === selectedAnomalyId) return true;
        return entry.anomaly.severity === "CRITICAL" || entry.anomaly.severity === "HIGH";
      },
    );

  // Selected anomaly first, then CRITICAL before HIGH, then highest anomaly_score
  candidates.sort((a, b) => {
    if (selectedAnomalyId) {
      const aSel = a.anomaly.id === selectedAnomalyId;
      const bSel = b.anomaly.id === selectedAnomalyId;
      if (aSel !== bSel) return aSel ? -1 : 1;
    }
    if (a.anomaly.severityRank !== b.anomaly.severityRank) {
      return b.anomaly.severityRank - a.anomaly.severityRank;
    }
    if (a.anomaly.anomalyScore !== b.anomaly.anomalyScore) {
      return b.anomaly.anomalyScore - a.anomaly.anomalyScore;
    }
    return a.anomaly.id.localeCompare(b.anomaly.id);
  });

  const out: ObservableDiagnosticSignal[] = [];
  for (const { anomaly } of candidates) {
    if (out.length >= limits.maxOverlaySignals) break;
    const pillar = pillarById.get(anomaly.id);
    if (!pillar) continue;
    out.push({
      entityKey: pillar.entityKey,
      position: [pillar.position[0], 0, pillar.position[2]],
      severity: toOverlaySeverity(anomaly.severity),
      isSuspectedRoot: anomaly.severity === "CRITICAL",
      evidenceTag: anomaly.anomalyType,
    });
  }
  return out;
}

/**
 * Deterministically selects up to `limits.maxHighDetailHeroes` (`<= 2` desktop/tablet, `0` mobile)
 * device entity keys to receive high-detail PBR meshes; all remaining devices use `mobile-lod`.
 */
export function selectHighDetailHeroDeviceKeys(
  devices: readonly DetectDeviceVM[],
  selectedDeviceId: string | null,
  maxHeroes: number,
): ReadonlySet<string> {
  if (maxHeroes <= 0 || devices.length === 0) {
    return new Set();
  }
  const ranked = [...devices].sort((a, b) => {
    const aSel = selectedDeviceId !== null && a.deviceId === selectedDeviceId;
    const bSel = selectedDeviceId !== null && b.deviceId === selectedDeviceId;
    if (aSel !== bSel) return aSel ? -1 : 1;
    if (a.openAnomalyCount !== b.openAnomalyCount) return b.openAnomalyCount - a.openAnomalyCount;
    if (a.isGateway !== b.isGateway) return a.isGateway ? -1 : 1;
    return a.entityKey.localeCompare(b.entityKey);
  });
  return new Set(ranked.slice(0, maxHeroes).map((d) => d.entityKey));
}

// ============================================================================
// 2. Memoized Studio Environment Rig, Demand Bridge & Camera Controller
// ============================================================================

const DetectEnvironmentRig = React.memo(function DetectEnvironmentRig({
  resolution,
  realRimColor,
}: {
  resolution: number;
  realRimColor: string;
}) {
  return (
    <Environment frames={1} resolution={resolution}>
      <Lightformer
        form="rect"
        intensity={2.9}
        color="#f1f5f9"
        scale={[11, 3.2, 1]}
        position={[0, 7.0, 1.5]}
        rotation={[Math.PI / 2.2, 0, 0]}
      />
      <Lightformer
        form="rect"
        intensity={1.55}
        color={realRimColor}
        scale={[6.5, 1.8, 1]}
        position={[-8.0, 2.5, 0.2]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <Lightformer
        form="rect"
        intensity={1.55}
        color="#8b5cf6"
        scale={[6.5, 1.8, 1]}
        position={[8.0, 2.5, 0.2]}
        rotation={[0, -Math.PI / 2, 0]}
      />
    </Environment>
  );
});

function DetectLifecycleBridge({
  stoppedRef,
  frameloop,
  invalidateKey,
  keyLightRef,
  isMobileLod,
  shadowSize,
}: {
  stoppedRef: React.MutableRefObject<boolean>;
  frameloop: SpatialSceneRenderProps["frameloop"];
  invalidateKey: string;
  keyLightRef: React.RefObject<THREE.DirectionalLight | null>;
  isMobileLod: boolean;
  shadowSize: number;
}) {
  const { gl, scene, invalidate, size } = useThree();

  React.useEffect(() => {
    window.__NP_DETECT_STATS__ = () => ({
      resourceCounts: collectRendererResourceCounts(gl),
      geometryEstimate: estimateGeometryBufferBytes(scene),
      textureEstimate: estimateTextureAndTargetBytes(scene),
      capturedAtIso: new Date().toISOString(),
    });

    return () => {
      if (window.__NP_DETECT_STATS__) {
        delete window.__NP_DETECT_STATS__;
      }
    };
  }, [gl, scene]);

  // Explicitly release obsolete directional-light shadow render targets on Mobile LOD
  // transition or shadow-map resolution change (uses Stage A helper verbatim).
  React.useEffect(() => {
    const light = keyLightRef.current;
    if (!light || !light.shadow) return;

    if (isMobileLod) {
      gl.shadowMap.enabled = false;
      releaseDetectDirectionalLightShadows(light, { enableShadows: false });
    } else {
      gl.shadowMap.enabled = true;
      const currentWidth = light.shadow.map?.width ?? 0;
      if (currentWidth !== 0 && currentWidth !== shadowSize) {
        releaseDetectDirectionalLightShadows(light, {
          nextShadowSize: shadowSize,
          enableShadows: true,
        });
      } else {
        light.shadow.mapSize.set(shadowSize, shadowSize);
        light.castShadow = true;
        light.shadow.needsUpdate = true;
      }
    }

    if (!stoppedRef.current && frameloop !== "never") {
      invalidate();
    }
  }, [gl, keyLightRef, isMobileLod, shadowSize, invalidate, frameloop, stoppedRef]);

  // Trigger a single demand render ONLY when visual state or canvas dimensions change.
  React.useEffect(() => {
    if (!stoppedRef.current && frameloop !== "never") {
      invalidate();
    }
  }, [invalidate, invalidateKey, size.width, size.height, frameloop, stoppedRef]);

  return null;
}

function DetectCameraController({
  desiredPose,
  transitionKey,
  reducedMotion,
  isMobileLod,
  frameloop,
  stoppedRef,
  controlsRef,
}: {
  desiredPose: DetectCameraPose;
  transitionKey: string;
  reducedMotion: boolean;
  isMobileLod: boolean;
  frameloop: SpatialSceneRenderProps["frameloop"];
  stoppedRef: React.MutableRefObject<boolean>;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}) {
  const { camera, invalidate } = useThree();
  const transitioningRef = React.useRef(false);
  const desiredPoseRef = React.useRef(desiredPose);
  desiredPoseRef.current = desiredPose;

  const goalPos = React.useMemo(() => new THREE.Vector3(), []);
  const goalTgt = React.useMemo(() => new THREE.Vector3(), []);

  // Trigger transition strictly on `transitionKey` or `reducedMotion` change — never on polling ticks!
  React.useEffect(() => {
    const pose = desiredPoseRef.current;
    goalPos.set(pose.position[0], pose.position[1], pose.position[2]);
    goalTgt.set(pose.target[0], pose.target[1], pose.target[2]);

    if (stoppedRef.current || frameloop === "never") return;

    if (reducedMotion) {
      camera.position.copy(goalPos);
      if (controlsRef.current) {
        controlsRef.current.target.copy(goalTgt);
        controlsRef.current.update();
      } else {
        camera.lookAt(goalTgt);
      }
      transitioningRef.current = false;
      invalidate();
      return;
    }

    transitioningRef.current = true;
    invalidate();
  }, [transitionKey, reducedMotion, frameloop, camera, controlsRef, goalPos, goalTgt, invalidate, stoppedRef]);

  useFrame((_state, delta) => {
    if (stoppedRef.current || frameloop === "never" || !transitioningRef.current) return;

    const controls = controlsRef.current;
    const dampLambda = 9.0; // ~340 ms settle
    camera.position.x = THREE.MathUtils.damp(camera.position.x, goalPos.x, dampLambda, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, goalPos.y, dampLambda, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, goalPos.z, dampLambda, delta);

    if (controls) {
      controls.target.x = THREE.MathUtils.damp(controls.target.x, goalTgt.x, dampLambda, delta);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, goalTgt.y, dampLambda, delta);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, goalTgt.z, dampLambda, delta);
      controls.update();
    } else {
      camera.lookAt(goalTgt);
    }

    const posDist = camera.position.distanceTo(goalPos);
    const tgtDist = controls ? controls.target.distanceTo(goalTgt) : 0;

    if (posDist <= 0.015 && tgtDist <= 0.015) {
      camera.position.copy(goalPos);
      if (controls) {
        controls.target.copy(goalTgt);
        controls.update();
      }
      transitioningRef.current = false;
    } else {
      invalidate();
    }
  });

  const handleControlChange = React.useCallback(() => {
    if (stoppedRef.current || frameloop === "never") return;
    const controls = controlsRef.current;
    if (controls) {
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -7.5, 7.5);
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, -0.2, 2.4);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -7.5, 7.5);
    }
  }, [controlsRef, frameloop, stoppedRef]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!reducedMotion}
      dampingFactor={0.07}
      enablePan={!isMobileLod}
      minPolarAngle={Math.PI / 9}
      maxPolarAngle={Math.PI / 2.18}
      minDistance={isMobileLod ? 3.2 : 2.8}
      maxDistance={isMobileLod ? 16.0 : 22.0}
      onStart={() => {
        transitioningRef.current = false;
      }}
      onChange={handleControlChange}
    />
  );
}

// ============================================================================
// 3. Reused Dual-LOD PBR Hardware Device Node
// ============================================================================

const ChamberDetectDeviceNode = React.memo(function ChamberDetectDeviceNode({
  device,
  position,
  isSelected,
  isHovered,
  detailLevel,
  reducedMotion,
  sharedRimGeometry,
  pbrMaterials,
  chamberMaterials,
  geometryPool,
  onSelect,
  onHover,
}: {
  device: DetectDeviceVM;
  position: Vec3;
  isSelected: boolean;
  isHovered: boolean;
  detailLevel: SpatialSceneRenderProps["detailLevel"];
  reducedMotion: boolean;
  sharedRimGeometry: THREE.RingGeometry;
  pbrMaterials: ReturnType<typeof createNetPhantomMaterials>;
  chamberMaterials: DetectChamberMaterials;
  geometryPool: HardwareGeometryPool;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
}) {
  const scale = resolveDetectHardwareScale(device.hardwareAssetId);
  const yOffset = device.hardwareAssetId === "NP-3D-RACK-01" ? 0.52 : 0.32;
  const visualState = resolveDetectDeviceVisualState(device);

  const handleClick = React.useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect();
    },
    [onSelect],
  );

  return (
    <group
      name={`np-detect-device-${device.deviceId}`}
      position={[position[0], position[1], position[2]]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(true);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        onHover(false);
      }}
    >
      {/* Crisp selection/hover rim (omitted on unselected mobile-lod devices to save draw calls) */}
      {(detailLevel !== "mobile-lod" || isSelected || isHovered) && (
        <mesh
          geometry={sharedRimGeometry}
          position={[0, 0.115, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={
            isSelected
              ? chamberMaterials.pedestalRimSelected
              : isHovered
                ? chamberMaterials.pedestalRimHover
                : chamberMaterials.pedestalRimDefault
          }
        />
      )}

      {/* Reused approved dual-LOD NetPhantom PBR hardware appliance */}
      <group position={[0, yOffset, 0]} scale={[scale, scale, scale]}>
        <HardwareModelMesh
          assetId={device.hardwareAssetId}
          status={visualState}
          m={pbrMaterials}
          reducedMotion={reducedMotion}
          detailLevel={detailLevel}
          geometryPool={geometryPool}
        />
      </group>
    </group>
  );
});

// ============================================================================
// 4. Primary Stage B Export: AnomalySignalScene
// ============================================================================

export default function AnomalySignalScene({
  shell,
  viewModel,
  cameraPreset,
  cameraResetNonce,
  selection,
  hoveredEntityKey,
  activeMobileSource,
  onSelect,
  onHoverChange,
  enableKeyboardShortcuts = false,
  onCameraPresetChange,
  onCameraReset,
  onToggleInspector,
  onCycleDock,
}: AnomalySignalSceneProps) {
  const stoppedRef = React.useRef(false);
  const controlsRef = React.useRef<OrbitControlsImpl | null>(null);
  const keyLightRef = React.useRef<THREE.DirectionalLight | null>(null);
  const lastKeyboardEventIdRef = React.useRef<string | null>(null);

  const isMobileLod = shell.detailLevel === "mobile-lod" || shell.lodTier === "mobile";
  const isTablet = shell.lodTier === "tablet";
  const limits = getDetectResponsiveLimits(shell.lodTier);
  const shadowSize = isTablet ? 512 : 1024;
  const lodKey: "desktop" | "mobile" = isMobileLod ? "mobile" : "desktop";

  // Resolve mobile single-hemisphere source honestly (Demo Sandbox is strictly locked to SIMULATED_ENGINE)
  const resolvedMobileSource: DataSourceType = viewModel.isDemoSandbox
    ? "SIMULATED_ENGINE"
    : activeMobileSource ??
      (viewModel.sourceFilter === "REAL_AGENT"
        ? "REAL_AGENT"
        : viewModel.sourceFilter === "SIMULATED_ENGINE"
          ? "SIMULATED_ENGINE"
          : viewModel.simulatedHemisphere.allAnomalies.length === 0 &&
              viewModel.realHemisphere.allAnomalies.length > 0
            ? "REAL_AGENT"
            : "SIMULATED_ENGINE");

  // Self-contained scene-scoped resource owner from accepted Stage A `detect-resource-lifecycle.ts`.
  const resourceOwnerRef = React.useRef<DetectSceneResourceOwner<
    ReturnType<typeof createNetPhantomMaterials>,
    DetectChamberMaterials,
    THREE.CylinderGeometry,
    THREE.CylinderGeometry,
    HardwareGeometryPool,
    DetectHorizonRingsBundle,
    THREE.RingGeometry,
    DetectRibbonGeometryBundle
  > | null>(null);

  if (!resourceOwnerRef.current) {
    resourceOwnerRef.current = new DetectSceneResourceOwner(
      {
        pbrMaterials: createNetPhantomMaterials("hardware_studio"),
        chamberMaterials: createDetectChamberMaterials(),
        pillarGeometry: new THREE.CylinderGeometry(0.11, 0.13, 1.0, 12),
        needleGeometry: new THREE.CylinderGeometry(0.016, 0.022, 1.0, 6),
        hardwareGeometryPool: createHardwareGeometryPool(),
      },
      {
        lodKey,
        horizonRings: createDetectHorizonRingsBundle(lodKey),
        deviceRim: new THREE.RingGeometry(0.54, 0.64, isMobileLod ? 16 : 28),
        ribbonGeometry: createDetectRibbonGeometryBundle(lodKey),
      },
    );
  }
  const resourceOwner = resourceOwnerRef.current;

  // Allocate new responsive geometry bundle ONLY when `lodKey` changes
  const activeResponsiveGeos = React.useMemo<
    DetectResponsiveGeometrySet<
      DetectHorizonRingsBundle,
      THREE.RingGeometry,
      DetectRibbonGeometryBundle
    >
  >(() => {
    if (resourceOwner.responsive.lodKey === lodKey) {
      return resourceOwner.responsive;
    }
    return {
      lodKey,
      horizonRings: createDetectHorizonRingsBundle(lodKey),
      deviceRim: new THREE.RingGeometry(0.54, 0.64, lodKey === "mobile" ? 16 : 28),
      ribbonGeometry: createDetectRibbonGeometryBundle(lodKey),
    };
  }, [resourceOwner, lodKey]);

  // Post-commit swap: bind latest responsive geometries and dispose ONLY the replaced set.
  // Persistent pools (materials + hardwareGeometryPool) are NEVER touched on LOD transitions.
  React.useEffect(() => {
    const replaced = resourceOwner.stageResponsiveGeometries(activeResponsiveGeos);
    if (replaced) {
      resourceOwner.disposeReplacedResponsiveSet(replaced);
    } else if (resourceOwner.pendingReplacedCount > 0) {
      resourceOwner.retryPendingReplacedDisposals();
    }
  }, [resourceOwner, activeResponsiveGeos]);

  // React unmount safety net: disposes idempotently ONLY if SpatialContextManager never took ownership.
  React.useEffect(() => {
    return () => {
      resourceOwner.onReactUnmount();
    };
  }, [resourceOwner]);

  const {
    pbrMaterials,
    chamberMaterials,
    pillarGeometry,
    needleGeometry,
    hardwareGeometryPool,
  } = resourceOwner.persistent;
  const { horizonRings, deviceRim, ribbonGeometry } = activeResponsiveGeos;

  // Synchronize live shell viewport LOD tier onto viewModel so Desktop -> Mobile resizes
  // immediately enforce mobile single-hemisphere & <=12 spatial cap even before parent refetch.
  const effectiveViewModel = React.useMemo<DetectChamberViewModel>(() => {
    if (
      viewModel.viewportTier === shell.lodTier &&
      viewModel.spatialAnomalies.length <= limits.maxSpatialAnomalies
    ) {
      return viewModel;
    }
    const capped = viewModel.spatialAnomalies.slice(0, limits.maxSpatialAnomalies);
    return {
      ...viewModel,
      viewportTier: shell.lodTier,
      maxSpatialAnomalies: limits.maxSpatialAnomalies,
      spatialAnomalies: capped,
      overflowAnomalyCount: Math.max(0, viewModel.allNormalizedAnomalies.length - capped.length),
    };
  }, [viewModel, shell.lodTier, limits.maxSpatialAnomalies]);

  // Compute deterministic polar spatial layout verbatim via accepted Stage A `detect-layout.ts`
  const layout = React.useMemo(
    () => computeDetectChamberLayout(effectiveViewModel, resolvedMobileSource),
    [effectiveViewModel, resolvedMobileSource],
  );

  const selectedEntityKey = getDetectSelectionEntityKey(selection);
  const selectedAnomalyId = selection.kind === "anomaly" ? selection.anomalyId : null;
  const selectedDeviceId =
    selection.kind === "device" || selection.kind === "anomaly" ? selection.deviceId : null;

  const desiredPose = React.useMemo(
    () =>
      resolveDetectCameraPose({
        preset: cameraPreset,
        selection,
        positionIndex: layout.positionIndex,
        viewportTier: layout.viewportTier,
        activeMobileSource: resolvedMobileSource,
      }),
    [cameraPreset, selection, layout.positionIndex, layout.viewportTier, resolvedMobileSource],
  );

  const transitionKey = `${cameraPreset}:${selectedEntityKey ?? ""}:${cameraResetNonce}:${
    isMobileLod ? `m:${resolvedMobileSource}` : "d"
  }`;

  // Optional chamber keyboard listener delegating 100% to accepted Stage A `resolveDetectKeyboardAction`
  React.useEffect(() => {
    if (!enableKeyboardShortcuts || typeof window === "undefined") return;

    const anomalyIdsInOrder = viewModel.allNormalizedAnomalies.map((a) => a.id);
    const anomalyLookup = new Map(viewModel.allNormalizedAnomalies.map((a) => [a.id, a]));

    const onKeyDown = (event: KeyboardEvent) => {
      const { action, eventId } = dispatchDetectKeyboardEvent(event, {
        activePreset: cameraPreset,
        selectedAnomalyId,
        anomalyIdsInOrder,
        isMobileViewport: isMobileLod,
        lastHandledEventId: lastKeyboardEventIdRef.current,
      });

      if (action.kind === "suppressed" || action.kind === "ignored") {
        return;
      }

      lastKeyboardEventIdRef.current = eventId;

      switch (action.kind) {
        case "select_preset":
          onCameraPresetChange?.(action.preset);
          break;
        case "reset_active_preset":
          onCameraReset?.();
          break;
        case "cycle_anomaly": {
          if (!action.targetAnomalyId) break;
          const next = anomalyLookup.get(action.targetAnomalyId);
          if (next) {
            onSelect({
              kind: "anomaly",
              anomalyId: next.id,
              deviceId: next.deviceId,
              source: next.sourceType,
            });
          }
          break;
        }
        case "toggle_inspector":
          onToggleInspector?.();
          break;
        case "cycle_dock":
          onCycleDock?.();
          break;
        case "dismiss":
          onSelect({ kind: "none" });
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    enableKeyboardShortcuts,
    cameraPreset,
    selectedAnomalyId,
    isMobileLod,
    viewModel.allNormalizedAnomalies,
    onCameraPresetChange,
    onCameraReset,
    onSelect,
    onToggleInspector,
    onCycleDock,
  ]);

  // Pair layout pillars with their exact Stage A normalized anomaly models (zero fabricated records)
  const anomalyLookup = React.useMemo(
    () => new Map(viewModel.allNormalizedAnomalies.map((a) => [a.id, a])),
    [viewModel.allNormalizedAnomalies],
  );

  const enrichedPillars = React.useMemo<EnrichedPillarEntry[]>(() => {
    const list: EnrichedPillarEntry[] = [];
    for (const pillar of layout.anomalyPillars) {
      const anomaly = anomalyLookup.get(pillar.anomalyId);
      if (anomaly) list.push({ pillar, anomaly });
    }
    return list;
  }, [layout.anomalyPillars, anomalyLookup]);

  const deviceLookup = React.useMemo(() => {
    const map = new Map<string, DetectDeviceVM>();
    for (const d of viewModel.realHemisphere.devices) map.set(d.entityKey, d);
    for (const d of viewModel.simulatedHemisphere.devices) map.set(d.entityKey, d);
    return map;
  }, [viewModel.realHemisphere.devices, viewModel.simulatedHemisphere.devices]);

  const visibleDeviceVms = React.useMemo(
    () =>
      layout.devices
        .map((d) => deviceLookup.get(d.entityKey))
        .filter((d): d is DetectDeviceVM => Boolean(d)),
    [layout.devices, deviceLookup],
  );

  const heroDeviceKeys = React.useMemo(
    () => selectHighDetailHeroDeviceKeys(visibleDeviceVms, selectedDeviceId, limits.maxHighDetailHeroes),
    [visibleDeviceVms, selectedDeviceId, limits.maxHighDetailHeroes],
  );

  // Bounded blind ObservableDiagnosticSignal[] for Milestone 6.4.1 DiagnosticSignalOverlay (ADR-012)
  const observableSignals = React.useMemo(
    () => buildDetectObservableSignals(effectiveViewModel, layout, limits, selectedAnomalyId),
    [effectiveViewModel, layout, limits, selectedAnomalyId],
  );

  // Elevated arched correlation arcs ONLY when selected anomaly shares persisted `incident_id`
  const correlationArcs = React.useMemo(() => {
    if (!selectedAnomalyId || viewModel.correlatedPeerAnomalyIds.length === 0) return [];
    const origin = layout.positionIndex.get(`anomaly:${selectedAnomalyId}`);
    if (!origin) return [];
    const arcs: Array<{ readonly key: string; readonly from: Vec3; readonly to: Vec3 }> = [];
    for (const peerId of viewModel.correlatedPeerAnomalyIds) {
      const target = layout.positionIndex.get(`anomaly:${peerId}`);
      if (target) {
        arcs.push({ key: `corr:${selectedAnomalyId}:${peerId}`, from: origin, to: target });
      }
    }
    return arcs;
  }, [selectedAnomalyId, viewModel.correlatedPeerAnomalyIds, layout.positionIndex]);

  const realAnchorPosition = React.useMemo<Vec3 | null>(() => {
    const firstReal = layout.devices.find((d) => d.sourceType === "REAL_AGENT");
    return firstReal ? firstReal.position : null;
  }, [layout.devices]);

  const handleSelectAnomaly = React.useCallback(
    (anomaly: NormalizedDetectAnomaly) => {
      if (viewModel.isDemoSandbox && anomaly.sourceType === "REAL_AGENT") return;
      onSelect({
        kind: "anomaly",
        anomalyId: anomaly.id,
        deviceId: anomaly.deviceId,
        source: anomaly.sourceType,
      });
    },
    [viewModel.isDemoSandbox, onSelect],
  );

  const handleSelectSignalEntity = React.useCallback(
    (entityKey: string) => {
      if (entityKey.startsWith("anomaly:")) {
        const id = entityKey.slice("anomaly:".length);
        const match = anomalyLookup.get(id);
        if (match) handleSelectAnomaly(match);
      }
    },
    [anomalyLookup, handleSelectAnomaly],
  );

  const showRealHemisphere = !isMobileLod || resolvedMobileSource === "REAL_AGENT";
  const showSimHemisphere = !isMobileLod || resolvedMobileSource === "SIMULATED_ENGINE";

  const realRimColor = viewModel.isDemoSandbox ? "#f59e0b" : "#10b981";
  const realRimIntensity = viewModel.isDemoSandbox
    ? 0.42
    : viewModel.realHemisphere.devices.length > 0 || viewModel.realHemisphere.allAnomalies.length > 0
      ? 0.85
      : 0.25;
  const simRimIntensity =
    viewModel.simulatedHemisphere.devices.length > 0 ||
    viewModel.simulatedHemisphere.allAnomalies.length > 0
      ? 0.85
      : 0.3;

  // Strictly visual invalidation signature (excludes volatile polling timestamps so idle remains 0 FPS)
  const invalidateKey = [
    viewModel.viewportTier,
    viewModel.isDemoSandbox ? "demo" : "op",
    viewModel.sourceFilter,
    resolvedMobileSource,
    viewModel.spatialAnomalies.map((s) => `${s.anomaly.id}:${s.anomaly.severity}:${s.anomaly.status}`).join(","),
    layout.devices.length,
    layout.realRibbonVertices.length,
    layout.simulatedRibbonVertices.length,
    layout.conduits.length,
    correlationArcs.length,
    observableSignals.length,
    selectedEntityKey ?? "",
    hoveredEntityKey ?? "",
    cameraPreset,
    cameraResetNonce,
  ].join("|");

  return (
    <Canvas
      dpr={shell.dpr}
      shadows={!isMobileLod}
      frameloop={shell.frameloop}
      camera={{
        position: [desiredPose.position[0], desiredPose.position[1], desiredPose.position[2]],
        fov: 38,
        near: 0.1,
        far: 70,
      }}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.16,
      }}
      onCreated={({ gl, scene }) => {
        stoppedRef.current = false;
        resourceOwner.markManagerRegistered();
        shell.registerRenderer({
          gl,
          scene,
          stopRendering: () => {
            stoppedRef.current = true;
            if (controlsRef.current) {
              controlsRef.current.enabled = false;
            }
            gl.setAnimationLoop(null);
          },
          disposeResources: resourceOwner.disposeAll,
        });
      }}
      onPointerMissed={() => onSelect({ kind: "none" })}
      aria-hidden="true"
    >
      <color attach="background" args={["#060911"]} />
      <fog attach="fog" args={["#060911", 16, 42]} />

      <DetectLifecycleBridge
        stoppedRef={stoppedRef}
        frameloop={shell.frameloop}
        invalidateKey={invalidateKey}
        keyLightRef={keyLightRef}
        isMobileLod={isMobileLod}
        shadowSize={shadowSize}
      />

      {/* Calibrated Studio PBR Lighting Rig (Zero default UnrealBloomPass per ADR-036) */}
      <ambientLight color="#cbd5e1" intensity={0.56} />
      <directionalLight
        ref={(light) => {
          keyLightRef.current = light;
          resourceOwner.attachKeyDirectionalLight(light);
        }}
        position={[2, 11, 6]}
        color="#f1f5f9"
        intensity={2.25}
        castShadow={!isMobileLod}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
      />
      {showRealHemisphere && (
        <directionalLight
          position={[-9, 3.6, -1.5]}
          color={realRimColor}
          intensity={realRimIntensity}
        />
      )}
      {showSimHemisphere && (
        <directionalLight position={[9, 3.6, -1.5]} color="#8b5cf6" intensity={simRimIntensity} />
      )}

      {/* Memoized Single-Frame PMREM Studio Environment (0 idle cubemap renders) */}
      <DetectEnvironmentRig
        resolution={isMobileLod ? 128 : 256}
        realRimColor={realRimColor}
      />

      {/* Concentric Polar Telemetry Well Floor, Obsidian Meridian, 4 Severity Rings & Pedestals */}
      <PolarTelemetryWellFloor
        showRealHemisphere={showRealHemisphere}
        showSimHemisphere={showSimHemisphere}
        isDemoSandbox={viewModel.isDemoSandbox}
        devices={layout.devices}
        horizonRings={horizonRings}
        isMobileLod={isMobileLod}
        materials={chamberMaterials}
      />

      {/* North 3-Tier Detection Monument (Desktop/Tablet always; Mobile gated to CAM-04 Tier Core) */}
      {(!isMobileLod || cameraPreset === "tier_core") && (
        <DetectionTierMonument
          tierSummaries={viewModel.detectorTierSummaries}
          selectedEntityKey={selectedEntityKey}
          hoveredEntityKey={hoveredEntityKey}
          materials={chamberMaterials}
          onSelectTier={(method) => onSelect({ kind: "detector_tier", method })}
          onHoverChange={onHoverChange}
        />
      )}

      {/* Hardware Appliances anchored inside Scene-Scoped Bounded HardwareGeometryPool */}
      <HardwareGeometryPoolContext.Provider value={hardwareGeometryPool}>
        <group name="np-detect-hardware-appliances">
          {layout.devices.map((positioned) => {
            const device = deviceLookup.get(positioned.entityKey);
            if (!device) return null;
            const detailLevel: SpatialSceneRenderProps["detailLevel"] =
              !isMobileLod && heroDeviceKeys.has(device.entityKey) ? "high" : "mobile-lod";
            return (
              <ChamberDetectDeviceNode
                key={device.entityKey}
                device={device}
                position={positioned.position}
                isSelected={selectedEntityKey === device.entityKey}
                isHovered={hoveredEntityKey === device.entityKey}
                detailLevel={detailLevel}
                reducedMotion={shell.reducedMotion}
                sharedRimGeometry={deviceRim}
                pbrMaterials={pbrMaterials}
                chamberMaterials={chamberMaterials}
                geometryPool={hardwareGeometryPool}
                onSelect={() => {
                  if (viewModel.isDemoSandbox && device.sourceType === "REAL_AGENT") return;
                  onSelect({
                    kind: "device",
                    deviceId: device.deviceId,
                    source: device.sourceType,
                  });
                }}
                onHover={(h) => onHoverChange(h ? device.entityKey : null)}
              />
            );
          })}
        </group>
      </HardwareGeometryPoolContext.Provider>

      {/* Instanced Anomaly Severity Pillars & Detector-Tier Collars (<= 5 draw calls for 24 anomalies) */}
      <InstancedAnomalyPillars
        entries={enrichedPillars}
        selectedAnomalyId={selectedAnomalyId}
        pillarGeometry={pillarGeometry}
        selectionRimGeometry={deviceRim}
        materials={chamberMaterials}
        onSelectAnomaly={handleSelectAnomaly}
        onHoverChange={onHoverChange}
      />

      {/* Rear 3D Signal-Field Waveform Ribbon (R = 6.2u, In-Place Updated) & Temporal Needles */}
      <SignalFieldWaveformRibbon
        showRealHemisphere={showRealHemisphere && !viewModel.isDemoSandbox}
        showSimHemisphere={showSimHemisphere}
        realVertices={layout.realRibbonVertices}
        simVertices={layout.simulatedRibbonVertices}
        anomalyNeedles={layout.anomalyNeedles}
        ribbonBundle={ribbonGeometry}
        needleGeometry={needleGeometry}
        isMobileLod={isMobileLod}
        materials={chamberMaterials}
      />

      {/* Static SIMULATED_ENGINE Conduits, Real Probe Boundaries (P64-CRIT-01) & Co-Incident Correlation Arcs */}
      <RelationshipConduits
        conduits={layout.conduits}
        realProbeBoundaries={layout.realProbeBoundaries}
        realAnchorPosition={realAnchorPosition}
        correlationArcs={correlationArcs}
        isMobileLod={isMobileLod}
        materials={chamberMaterials}
      />

      {/* Low-Profile Frosted Amber Demo Sandbox Barrier sealing West REAL_AGENT Hemisphere */}
      {viewModel.isDemoSandbox && showRealHemisphere && (
        <DemoSandboxSectorBarrier materials={chamberMaterials} isMobileLod={isMobileLod} />
      )}

      {/* Blind Observable Diagnostic Signal Overlay (Reused verbatim from Milestone 6.4.1 — ADR-012) */}
      <DiagnosticSignalOverlay
        signals={observableSignals}
        reducedMotion={shell.reducedMotion}
        detailLevel={shell.detailLevel}
        onSelectEntity={handleSelectSignalEntity}
      />

      {/* Demand-Driven Bounded Camera Controller (CAM-01..05 + R Reset + Reduced Motion 1-Frame Snap) */}
      <DetectCameraController
        desiredPose={desiredPose}
        transitionKey={transitionKey}
        reducedMotion={shell.reducedMotion}
        isMobileLod={isMobileLod}
        frameloop={shell.frameloop}
        stoppedRef={stoppedRef}
        controlsRef={controlsRef}
      />
    </Canvas>
  );
}
