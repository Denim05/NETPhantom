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
import { createNetPhantomMaterials } from "@/components/spatial/materials";
import {
  DiagnosticSignalOverlay,
  type ObservableDiagnosticSignal,
} from "@/components/spatial/DiagnosticSignalOverlay";
import {
  collectRendererResourceCounts,
  estimateGeometryBufferBytes,
  estimateTextureAndTargetBytes,
  type SpatialRuntimeStats,
} from "@/components/spatial/gpu-metrics";
import type { SpatialSceneRenderProps } from "@/components/spatial/SpatialEnvironmentShell";
import type { EnvironmentScope } from "@/lib/types";
import {
  getSelectionEntityKey,
  type OverviewCameraPresetId,
  type OverviewSelection,
} from "./overview-presets";
import type {
  OverviewChamberViewModel,
  SpatialHardwareNodeVM,
} from "./overview-view-model";
import {
  buildEntityPositionIndex,
  PROBE_BOUNDARY_POSITIONS,
  REAL_ENTITY_POSITIONS,
  resolveHardwareModelScale,
  resolveOverviewCameraPose,
  SIM_STANDBY_SILHOUETTE_POSITIONS,
  type CameraPose,
  type Vec3,
} from "./overview-layout";
import {
  CentralNetworkCore,
  createOverviewChamberMaterials,
  DemoSandboxLockBarrier,
  InfrastructureOrbitFloor,
  ProbeBoundaryMarker,
  SpatialConduitTube,
  SystemStatusBridge,
  type OverviewChamberMaterials,
} from "./OverviewArchitectureMeshes";
import {
  OverviewSceneResourceOwner,
  releaseDirectionalLightShadowTargets,
  type ResponsiveGeometrySet,
} from "./overview-resource-lifecycle";

/**
 * Stage B — Lazy-Loaded Orbital Command Chamber 3D Scene (`OverviewCommandScene`).
 *
 * STRICT LIFECYCLE & PERFORMANCE INVARIANTS:
 *  - Mounts EXCLUSIVELY inside SpatialEnvironmentShell (never owns unmanaged WebGL contexts).
 *  - Registers `{ gl, scene, stopRendering, disposeResources }` synchronously in `onCreated`.
 *  - True `frameloop="demand"` (`0` frames/sec undisturbed, hidden, or mobile expanded sheet):
 *    `<Environment frames={1}>` memoized so PMREM cubemap renders once on mount;
 *    camera transitions trigger strictly on `transitionKey` changes (never on polling ticks).
 *  - Zero default post-processing passes (ADR-036).
 */

declare global {
  interface Window {
    __NP_OVERVIEW_STATS__?: () => SpatialRuntimeStats;
  }
}

export interface OverviewCommandSceneProps {
  shell: SpatialSceneRenderProps;
  viewModel: OverviewChamberViewModel;
  environmentScope: EnvironmentScope;
  cameraPreset: OverviewCameraPresetId;
  cameraResetNonce: number;
  selection: OverviewSelection;
  hoveredEntityKey: string | null;
  onSelect: (selection: OverviewSelection) => void;
  onHoverChange: (entityKey: string | null) => void;
}

const OverviewEnvironmentRig = React.memo(function OverviewEnvironmentRig({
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
        intensity={3.0}
        color="#f1f5f9"
        scale={[11, 3.2, 1]}
        position={[0, 6.5, 2]}
        rotation={[Math.PI / 2.2, 0, 0]}
      />
      <Lightformer
        form="rect"
        intensity={1.6}
        color={realRimColor}
        scale={[6.5, 1.8, 1]}
        position={[-7.5, 2.4, 0.5]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <Lightformer
        form="rect"
        intensity={1.6}
        color="#8b5cf6"
        scale={[6.5, 1.8, 1]}
        position={[7.5, 2.4, 0.5]}
        rotation={[0, -Math.PI / 2, 0]}
      />
    </Environment>
  );
});

function OverviewLifecycleBridge({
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
    window.__NP_OVERVIEW_STATS__ = () => ({
      resourceCounts: collectRendererResourceCounts(gl),
      geometryEstimate: estimateGeometryBufferBytes(scene),
      textureEstimate: estimateTextureAndTargetBytes(scene),
      capturedAtIso: new Date().toISOString(),
    });

    return () => {
      if (window.__NP_OVERVIEW_STATS__) {
        delete window.__NP_OVERVIEW_STATS__;
      }
    };
  }, [gl, scene]);

  // Safely release obsolete directional-light shadow render targets on mobile LOD
  // transition or shadow-size change (Three.js retains `light.shadow.map` when
  // `castShadow` toggles from true -> false unless explicitly disposed & nulled).
  React.useEffect(() => {
    const light = keyLightRef.current;
    if (!light) return;

    if (isMobileLod) {
      gl.shadowMap.enabled = false;
      releaseDirectionalLightShadowTargets(light, { enableShadows: false });
    } else {
      gl.shadowMap.enabled = true;
      const currentWidth = light.shadow.map?.width ?? 0;
      if (currentWidth !== 0 && currentWidth !== shadowSize) {
        releaseDirectionalLightShadowTargets(light, {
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

  // Trigger a single demand frame ONLY when visual scene state or canvas dimensions change
  // and the scene is NOT paused (`frameloop !== "never"`).
  React.useEffect(() => {
    if (!stoppedRef.current && frameloop !== "never") {
      invalidate();
    }
  }, [invalidate, invalidateKey, size.width, size.height, frameloop, stoppedRef]);

  return null;
}

function OverviewCameraController({
  desiredPose,
  transitionKey,
  reducedMotion,
  isMobileLod,
  frameloop,
  stoppedRef,
  controlsRef,
}: {
  desiredPose: CameraPose;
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

  // Trigger transition ONLY when `transitionKey` or `reducedMotion` actually changes —
  // never on background TanStack Query polling re-renders!
  React.useEffect(() => {
    const pose = desiredPoseRef.current;
    goalPos.set(...pose.position);
    goalTgt.set(...pose.target);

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
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -8, 8);
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, -0.2, 2.2);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -6, 6);
    }
  }, [controlsRef, frameloop, stoppedRef]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!reducedMotion}
      dampingFactor={0.07}
      enablePan={!isMobileLod}
      minPolarAngle={Math.PI / 8}
      maxPolarAngle={Math.PI / 2.22}
      minDistance={3.2}
      maxDistance={20.0}
      onStart={() => {
        transitioningRef.current = false;
      }}
      onChange={handleControlChange}
    />
  );
}

const ChamberDeviceNode = React.memo(function ChamberDeviceNode({
  node,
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
  node: SpatialHardwareNodeVM;
  position: Vec3;
  isSelected: boolean;
  isHovered: boolean;
  detailLevel: SpatialSceneRenderProps["detailLevel"];
  reducedMotion: boolean;
  sharedRimGeometry: THREE.RingGeometry;
  pbrMaterials: ReturnType<typeof createNetPhantomMaterials>;
  chamberMaterials: OverviewChamberMaterials;
  geometryPool: HardwareGeometryPool;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
}) {
  const scale = resolveHardwareModelScale(node.assetId);
  const yOffset = node.assetId === "NP-3D-RACK-01" ? 0.56 : 0.34;

  const handleClick = React.useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect();
    },
    [onSelect],
  );

  return (
    <group
      position={position}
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
      {/* Shared RingGeometry for crisp selection / hover pedestal rim (omitted when unselected on mobile LOD where instanced pedestals already frame each node) */}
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

      {/* Reused approved dual-LOD PBR hardware model */}
      <group position={[0, yOffset, 0]} scale={[scale, scale, scale]}>
        <HardwareModelMesh
          assetId={node.assetId}
          status={node.status}
          m={pbrMaterials}
          reducedMotion={reducedMotion}
          detailLevel={detailLevel}
          geometryPool={geometryPool}
        />
      </group>
    </group>
  );
});

export default function OverviewCommandScene({
  shell,
  viewModel,
  environmentScope,
  cameraPreset,
  cameraResetNonce,
  selection,
  hoveredEntityKey,
  onSelect,
  onHoverChange,
}: OverviewCommandSceneProps) {
  const stoppedRef = React.useRef(false);
  const controlsRef = React.useRef<OrbitControlsImpl | null>(null);
  const keyLightRef = React.useRef<THREE.DirectionalLight | null>(null);

  const isMobileLod = shell.detailLevel === "mobile-lod" || shell.lodTier === "mobile";
  const isTablet = shell.lodTier === "tablet";
  const shadowSize = isTablet ? 512 : 1024;
  const lodKey: "desktop" | "mobile" = isMobileLod ? "mobile" : "desktop";

  // Scene-scoped deterministic resource owner:
  //  - Persistent materials, static geometries & bounded HardwareGeometryPool survive
  //    ALL responsive LOD transitions and are disposed idempotently ONLY at final teardown.
  //  - Responsive rim geometries swap cleanly per LOD tier; replaced geometries are disposed
  //    strictly once AFTER React commits the new set.
  //  - `resourceOwner.disposeAll` is stable across renders and always accesses the latest
  //    owned resources for SpatialContextManager teardown (zero stale closures).
  const resourceOwnerRef = React.useRef<OverviewSceneResourceOwner<
    ReturnType<typeof createNetPhantomMaterials>,
    OverviewChamberMaterials,
    THREE.CylinderGeometry,
    THREE.SphereGeometry,
    HardwareGeometryPool,
    THREE.RingGeometry,
    THREE.RingGeometry
  > | null>(null);

  if (!resourceOwnerRef.current) {
    resourceOwnerRef.current = new OverviewSceneResourceOwner(
      {
        pbrMaterials: createNetPhantomMaterials("hardware_studio"),
        chamberMaterials: createOverviewChamberMaterials(),
        probePrismGeo: new THREE.CylinderGeometry(0.24, 0.34, 0.62, 6),
        ledSphereGeo: new THREE.SphereGeometry(0.05, 8, 8),
        hardwareGeometryPool: createHardwareGeometryPool(),
      },
      {
        lodKey,
        deviceRim: new THREE.RingGeometry(0.56, 0.66, isMobileLod ? 16 : 28),
        probeRim: new THREE.RingGeometry(0.42, 0.5, isMobileLod ? 14 : 24),
      },
    );
  }
  const resourceOwner = resourceOwnerRef.current;

  // Allocate new responsive rim geometries ONLY when `lodKey` actually changes
  const activeResponsiveGeos = React.useMemo<
    ResponsiveGeometrySet<THREE.RingGeometry, THREE.RingGeometry>
  >(() => {
    if (resourceOwner.responsive.lodKey === lodKey) {
      return resourceOwner.responsive;
    }
    return {
      lodKey,
      deviceRim: new THREE.RingGeometry(0.56, 0.66, lodKey === "mobile" ? 16 : 28),
      probeRim: new THREE.RingGeometry(0.42, 0.5, lodKey === "mobile" ? 14 : 24),
    };
  }, [resourceOwner, lodKey]);

  // Post-commit responsive swap: bind latest geometries in the owner, then dispose
  // ONLY the replaced geometries strictly once (never touches persistent material pools).
  // Any failed replaced geometry is retained in the owner and retried on subsequent
  // transitions or final teardown.
  React.useEffect(() => {
    const replaced = resourceOwner.stageResponsiveGeometries(activeResponsiveGeos);
    if (replaced) {
      resourceOwner.disposeReplacedResponsiveSet(replaced);
    } else if (resourceOwner.pendingReplacedCount > 0) {
      resourceOwner.retryPendingReplacedDisposals();
    }
  }, [resourceOwner, activeResponsiveGeos]);

  // Final React unmount guard: if SpatialContextManager never took ownership (e.g. renderer
  // init threw before `onCreated`), dispose all resources idempotently; otherwise defer to
  // SpatialContextManager's `stopRendering -> disposeResources -> forceContextLoss` sequence.
  React.useEffect(() => {
    return () => {
      resourceOwner.onReactUnmount();
    };
  }, [resourceOwner]);

  const {
    pbrMaterials,
    chamberMaterials,
    probePrismGeo: sharedProbePrismGeo,
    ledSphereGeo: sharedLedSphereGeo,
    hardwareGeometryPool,
  } = resourceOwner.persistent;
  const sharedDeviceRimGeo = activeResponsiveGeos.deviceRim;
  const sharedProbeRimGeo = activeResponsiveGeos.probeRim;

  // On Mobile LOD (<768px), render ONLY the active single wing to protect <=50 draw-call budget
  const showRealWing = isMobileLod ? environmentScope === "real" : true;
  const showSimWing = isMobileLod ? environmentScope !== "real" : true;

  const entityPositions = React.useMemo(
    () => buildEntityPositionIndex(viewModel),
    [viewModel],
  );

  const selectedEntityKey = getSelectionEntityKey(selection);

  const desiredPose = React.useMemo(
    () =>
      resolveOverviewCameraPose({
        preset: cameraPreset,
        selection,
        positions: entityPositions,
        isMobileLod,
      }),
    [cameraPreset, selection, entityPositions, isMobileLod],
  );

  const transitionKey = `${cameraPreset}:${selectedEntityKey ?? ""}:${cameraResetNonce}:${isMobileLod ? "m" : "d"}`;

  // Collect all pedestal coordinates for single-draw-call InstancedMesh
  const pedestalPositions = React.useMemo<Vec3[]>(() => {
    const coords: Vec3[] = [];
    if (showRealWing) {
      for (const node of viewModel.real.hardwareNodes) {
        const pos = entityPositions.get(node.entityKey);
        if (pos) coords.push(pos);
      }
    }
    if (showSimWing) {
      if (viewModel.simulated.visibleClusterNodes.length > 0) {
        for (const node of viewModel.simulated.visibleClusterNodes) {
          const pos = entityPositions.get(node.entityKey);
          if (pos) coords.push(pos);
        }
      } else {
        coords.push(...SIM_STANDBY_SILHOUETTE_POSITIONS);
      }
    }
    return coords;
  }, [
    showRealWing,
    showSimWing,
    viewModel.real.hardwareNodes,
    viewModel.simulated.visibleClusterNodes,
    entityPositions,
  ]);

  // Assemble blind ObservableDiagnosticSignal[] for Milestone 6.4.1 DiagnosticSignalOverlay (ADR-012)
  const observableSignals = React.useMemo<ObservableDiagnosticSignal[]>(() => {
    const out: ObservableDiagnosticSignal[] = [];
    const appendDrafts = (drafts: typeof viewModel.real.diagnosticSignals) => {
      for (const draft of drafts) {
        const pos = entityPositions.get(draft.entityKey);
        if (!pos) continue;
        out.push({
          entityKey: draft.entityKey,
          position: pos,
          severity: draft.severity,
          isSuspectedRoot: draft.isSuspectedRoot,
          evidenceTag: draft.evidenceTag,
        });
      }
    };
    if (showRealWing && !viewModel.isDemo) {
      appendDrafts(viewModel.real.diagnosticSignals);
    }
    if (showSimWing) {
      appendDrafts(viewModel.simulated.diagnosticSignals);
    }
    return out;
  }, [
    showRealWing,
    showSimWing,
    viewModel.isDemo,
    viewModel.real.diagnosticSignals,
    viewModel.simulated.diagnosticSignals,
    entityPositions,
  ]);

  const handleSelectSignalEntity = React.useCallback(
    (entityKey: string) => {
      const realInc = viewModel.real.diagnosticSignals.find((s) => s.entityKey === entityKey);
      if (realInc?.incidentId) {
        onSelect({
          kind: "incident",
          incidentId: realInc.incidentId,
          source: "REAL_AGENT",
          targetEntityKey: entityKey,
        });
        return;
      }
      const simInc = viewModel.simulated.diagnosticSignals.find((s) => s.entityKey === entityKey);
      if (simInc?.incidentId) {
        onSelect({
          kind: "incident",
          incidentId: simInc.incidentId,
          source: "SIMULATED_ENGINE",
          targetEntityKey: entityKey,
        });
        return;
      }
      const rosterMatch = viewModel.rosterEntities.find((r) => r.entityKey === entityKey);
      if (rosterMatch) {
        onSelect(rosterMatch.selection);
      }
    },
    [
      viewModel.real.diagnosticSignals,
      viewModel.simulated.diagnosticSignals,
      viewModel.rosterEntities,
      onSelect,
    ],
  );

  const realRimColor = viewModel.isDemo ? "#f59e0b" : "#10b981";
  const realRimIntensity = viewModel.isDemo
    ? 0.45
    : viewModel.real.status === "ONLINE" || viewModel.real.status === "DEGRADED"
      ? 0.85
      : 0.25;
  const simRimIntensity =
    viewModel.simulated.status === "RUNNING" || viewModel.simulated.status === "PAUSED"
      ? 0.85
      : 0.35;

  // Strictly visual scene state key (excludes volatile polling.lastSyncAt so idle remains 0 FPS)
  const invalidateKey = [
    viewModel.real.status,
    viewModel.real.readiness.score ?? "u",
    viewModel.simulated.status,
    viewModel.simulated.readiness.score ?? "u",
    viewModel.simulated.visibleClusterNodes.length,
    viewModel.system.databaseStatus,
    viewModel.system.pollingStatus,
    viewModel.system.aiMode,
    selectedEntityKey ?? "",
    hoveredEntityKey ?? "",
    environmentScope,
    cameraPreset,
    cameraResetNonce,
    observableSignals.length,
  ].join("|");

  // On desktop, use high-detail PBR on observed Real hero appliances, core Sim gateways,
  // and the currently selected node, while outer orbital cluster endpoints use compact LOD
  // to stay strictly within gl.info.memory.geometries <= 160 & drawCalls <= 140.
  const resolveNodeLod = (node: SpatialHardwareNodeVM): SpatialSceneRenderProps["detailLevel"] => {
    if (isMobileLod) return "mobile-lod";
    if (selectedEntityKey === node.entityKey) return "high";
    if (node.source === "REAL_AGENT" && node.nodeKey === "default_gateway") return "high";
    if (node.source === "SIMULATED_ENGINE" && node.isGateway) return "high";
    return "mobile-lod";
  };

  return (
    <Canvas
      dpr={shell.dpr}
      shadows={!isMobileLod}
      frameloop={shell.frameloop}
      camera={{ position: desiredPose.position, fov: 38, near: 0.1, far: 65 }}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.18,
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
      <fog attach="fog" args={["#060911", 18, 40]} />

      <OverviewLifecycleBridge
        stoppedRef={stoppedRef}
        frameloop={shell.frameloop}
        invalidateKey={invalidateKey}
        keyLightRef={keyLightRef}
        isMobileLod={isMobileLod}
        shadowSize={shadowSize}
      />

      {/* Calibrated hardware_studio PBR Lighting Rig (zero default UnrealBloomPass per ADR-036) */}
      <ambientLight color="#cbd5e1" intensity={0.58} />
      <directionalLight
        ref={(light) => {
          keyLightRef.current = light;
          resourceOwner.attachKeyDirectionalLight(light);
        }}
        position={[2, 10, 6]}
        color="#f1f5f9"
        intensity={2.35}
        castShadow={!isMobileLod}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-near={1}
        shadow-camera-far={24}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      {showRealWing && (
        <directionalLight position={[-9, 3.8, -1.5]} color={realRimColor} intensity={realRimIntensity} />
      )}
      {showSimWing && (
        <directionalLight position={[9, 3.8, -1.5]} color="#8b5cf6" intensity={simRimIntensity} />
      )}

      {/* Memoized single-frame PMREM Environment (frames={1} -> zero idle cubemap renders!) */}
      <OverviewEnvironmentRig
        resolution={isMobileLod ? 128 : 256}
        realRimColor={realRimColor}
      />

      {/* Architectural Command Floor + Provenance Meridian + Instanced Pedestals */}
      <InfrastructureOrbitFloor
        showRealWing={showRealWing}
        showSimWing={showSimWing}
        pedestalPositions={pedestalPositions}
        isMobileLod={isMobileLod}
        materials={chamberMaterials}
      />

      {/* Central Network Core + Independent Twin Deterministic Readiness Rings (ADR-041) */}
      <CentralNetworkCore
        realReadiness={viewModel.real.readiness}
        simReadiness={viewModel.simulated.readiness}
        isDemo={viewModel.isDemo}
        isMobileLod={isMobileLod}
        materials={chamberMaterials}
      />

      {/* North Platform Runtime System Status Bridge (always mounted on desktop/tablet; on mobile mounted when inspecting CAM-04 System Core to stay strictly <=50 draw calls) */}
      {(!isMobileLod || cameraPreset === "system_core") && (
        <SystemStatusBridge
          subsystems={viewModel.system.subsystems}
          selectedEntityKey={selectedEntityKey}
          hoveredEntityKey={hoveredEntityKey}
          materials={chamberMaterials}
          sharedLedGeometry={sharedLedSphereGeo}
          onSelectSubsystem={(subsystem) => onSelect({ kind: "subsystem", subsystem })}
          onHoverChange={onHoverChange}
        />
      )}

      {/* LEFT WING: REAL_AGENT Local Bay (Observed Host + Gateway + Translucent Probe Boundaries) */}
      <HardwareGeometryPoolContext.Provider value={hardwareGeometryPool}>
      {showRealWing && (
        <group name="np-real-local-wing">
          {viewModel.real.hardwareNodes.map((node) => {
            const pos = entityPositions.get(node.entityKey);
            if (!pos) return null;
            return (
              <ChamberDeviceNode
                key={node.entityKey}
                node={node}
                position={pos}
                isSelected={selectedEntityKey === node.entityKey}
                isHovered={hoveredEntityKey === node.entityKey}
                detailLevel={resolveNodeLod(node)}
                reducedMotion={shell.reducedMotion}
                sharedRimGeometry={sharedDeviceRimGeo}
                pbrMaterials={pbrMaterials}
                chamberMaterials={chamberMaterials}
                geometryPool={hardwareGeometryPool}
                onSelect={() => {
                  if (viewModel.isDemo) return;
                  onSelect({
                    kind: "device",
                    source: "REAL_AGENT",
                    entityKey: node.entityKey,
                    deviceId: node.deviceId ?? undefined,
                  });
                }}
                onHover={(h) => onHoverChange(h ? node.entityKey : null)}
              />
            );
          })}

          {/* Canonical 4-Hop Real Conduits */}
          <SpatialConduitTube
            from={REAL_ENTITY_POSITIONS["real:local_nic"]}
            to={REAL_ENTITY_POSITIONS["real:default_gateway"]}
            material={
              viewModel.isDemo ||
              viewModel.real.status === "NO_ACTIVE_AGENT" ||
              viewModel.real.status === "OFFLINE"
                ? chamberMaterials.conduitDown
                : viewModel.real.status === "DEGRADED"
                  ? chamberMaterials.conduitDegraded
                  : chamberMaterials.conduitReal
            }
            isMobileLod={isMobileLod}
          />
          <SpatialConduitTube
            from={REAL_ENTITY_POSITIONS["real:default_gateway"]}
            to={PROBE_BOUNDARY_POSITIONS.dns_resolver}
            material={viewModel.isDemo ? chamberMaterials.conduitDown : chamberMaterials.conduitReal}
            isMobileLod={isMobileLod}
          />
          <SpatialConduitTube
            from={REAL_ENTITY_POSITIONS["real:default_gateway"]}
            to={PROBE_BOUNDARY_POSITIONS.upstream_wan}
            material={viewModel.isDemo ? chamberMaterials.conduitDown : chamberMaterials.conduitReal}
            isMobileLod={isMobileLod}
          />
          <SpatialConduitTube
            from={PROBE_BOUNDARY_POSITIONS.upstream_wan}
            to={PROBE_BOUNDARY_POSITIONS.external_target}
            material={viewModel.isDemo ? chamberMaterials.conduitDown : chamberMaterials.conduitReal}
            isMobileLod={isMobileLod}
          />

          {/* Explicit Translucent Probe-Boundary Markers (P64-CRIT-01) */}
          {viewModel.real.probeBoundaries.map((pb) => (
            <ProbeBoundaryMarker
              key={pb.entityKey}
              boundary={pb}
              position={PROBE_BOUNDARY_POSITIONS[pb.hopKey]}
              isSelected={selectedEntityKey === pb.entityKey}
              isHovered={hoveredEntityKey === pb.entityKey}
              materials={chamberMaterials}
              sharedRimGeometry={sharedProbeRimGeo}
              sharedPrismGeometry={sharedProbePrismGeo}
              sharedLedGeometry={sharedLedSphereGeo}
              onSelect={() => {
                if (viewModel.isDemo) return;
                onSelect({ kind: "probe-boundary", hopKey: pb.hopKey });
              }}
              onHover={(h) => onHoverChange(h ? pb.entityKey : null)}
            />
          ))}

          {/* Sleek Low-Profile Frosted Amber Demo Sandbox Isolation Perimeter */}
          {viewModel.isDemo && <DemoSandboxLockBarrier materials={chamberMaterials} />}
        </group>
      )}

      {/* RIGHT WING: SIMULATED_ENGINE Fleet Bay (ADR-042 <=12 Desktop / <=6 Mobile Cap) */}
      {showSimWing && (
        <group name="np-simulated-fleet-wing">
          {viewModel.simulated.visibleClusterNodes.map((node) => {
            const pos = entityPositions.get(node.entityKey);
            if (!pos) return null;
            return (
              <ChamberDeviceNode
                key={node.entityKey}
                node={node}
                position={pos}
                isSelected={selectedEntityKey === node.entityKey}
                isHovered={hoveredEntityKey === node.entityKey}
                detailLevel={resolveNodeLod(node)}
                reducedMotion={shell.reducedMotion}
                sharedRimGeometry={sharedDeviceRimGeo}
                pbrMaterials={pbrMaterials}
                chamberMaterials={chamberMaterials}
                geometryPool={hardwareGeometryPool}
                onSelect={() =>
                  onSelect({
                    kind: "device",
                    source: "SIMULATED_ENGINE",
                    entityKey: node.entityKey,
                    deviceId: node.deviceId ?? undefined,
                  })
                }
                onHover={(h) => onHoverChange(h ? node.entityKey : null)}
              />
            );
          })}

          {/* Simulated Topology Conduits between visible cluster nodes */}
          {viewModel.simulated.visibleLinks.map((link) => {
            const from = entityPositions.get(link.sourceEntityKey);
            const to = entityPositions.get(link.targetEntityKey);
            if (!from || !to) return null;
            const mat =
              link.state === "DOWN"
                ? chamberMaterials.conduitDown
                : link.state === "DEGRADED"
                  ? chamberMaterials.conduitDegraded
                  : chamberMaterials.conduitSim;
            return (
              <SpatialConduitTube
                key={link.linkKey}
                from={from}
                to={to}
                material={mat}
                isMobileLod={isMobileLod}
              />
            );
          })}
        </group>
      )}
      </HardwareGeometryPoolContext.Provider>

      {/* Blind Observable Diagnostic Signal Overlay (Reused verbatim from Milestone 6.4.1 — ADR-012) */}
      <DiagnosticSignalOverlay
        signals={observableSignals}
        reducedMotion={shell.reducedMotion}
        detailLevel={shell.detailLevel}
        onSelectEntity={handleSelectSignalEntity}
      />

      {/* Demand-Driven Bounded Camera Controller (CAM-01..05 + R Reset) */}
      <OverviewCameraController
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
