import * as React from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { createNetPhantomMaterials } from "@/components/spatial/materials";
import type {
  NetworkDetailResponse,
  SessionStateResponse,
} from "@/lib/types";
import type { SelectedEntity, SpatialCameraPresetId } from "@/stores/phantomsim-store";
import { DeviceSelectionController } from "./DeviceSelectionController";
import {
  computeCameraPresetPose,
  computeEditableSpatialPositions,
  findLinkStatus,
  type Vec3,
} from "./layout";
import { NetworkConnection } from "./NetworkConnection";
import { NetworkDeviceModel } from "./NetworkDeviceModel";
import { NetworkEnvironment } from "./NetworkEnvironment";
import { NetworkLightingRig } from "./NetworkLightingRig";
import { SpatialCameraController } from "./SpatialCameraController";

export interface PhantomSimSceneProps {
  network: NetworkDetailResponse;
  sessionState: SessionStateResponse | null;
  selectedEntity: SelectedEntity;
  hoveredEntityKey: string | null;
  cameraPreset: SpatialCameraPresetId;
  cameraResetNonce: number;
  cameraFitNonce: number;
  reducedMotion: boolean;
  editMode?: boolean;
  draggingNodeKey?: string | null;
  showCoreLabelsOnly?: boolean;
  onSelectNode: (nodeId: string, nodeKey: string) => void;
  onSelectLink: (linkId: string, linkKey: string) => void;
  onClearSelection: () => void;
  onHoverChange: (key: string | null) => void;
  onDragStartNode?: (nodeId: string, nodeKey: string) => void;
  onDragMoveNode?: (nodeKey: string, worldPos: Vec3) => void;
  onDragEndNode?: () => void;
  onContextLost?: () => void;
}

/**
 * Lazy-loaded Three.js / React Three Fiber v9 3D spatial network environment.
 * Shares one NetPhantomPbrMaterials instance across all hardware models and disposes
 * GPU resources cleanly on unmount.
 */
export default function PhantomSimScene({
  network,
  sessionState,
  selectedEntity,
  hoveredEntityKey,
  cameraPreset,
  cameraResetNonce,
  cameraFitNonce,
  reducedMotion,
  editMode = false,
  draggingNodeKey = null,
  showCoreLabelsOnly = false,
  onSelectNode,
  onSelectLink,
  onClearSelection,
  onHoverChange,
  onDragStartNode,
  onDragMoveNode,
  onDragEndNode,
  onContextLost,
}: PhantomSimSceneProps) {
  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Single shared PBR material library across all 3D devices (disposed cleanly on unmount)
  const materials = React.useMemo(() => createNetPhantomMaterials("hardware_studio"), []);
  React.useEffect(() => {
    return () => {
      materials.dispose();
    };
  }, [materials]);

  const hasCustomLayout = Boolean(network.canvas_viewport?.spatial_layout_v1) || editMode;
  const positions = React.useMemo(
    () => computeEditableSpatialPositions(network.nodes, hasCustomLayout),
    [network.nodes, hasCustomLayout],
  );

  const selectedNodeKey = selectedEntity?.kind === "node" ? selectedEntity.nodeKey : null;
  const selectedLinkKey = selectedEntity?.kind === "link" ? selectedEntity.linkKey : null;

  const desiredPose = React.useMemo(
    () =>
      computeCameraPresetPose({
        preset: cameraPreset,
        nodes: network.nodes,
        positions,
        selectedNodeKey,
      }),
    [cameraPreset, network.nodes, positions, selectedNodeKey],
  );

  const transitionTrigger = `${network.id}:${cameraPreset}:${selectedNodeKey ?? ""}:${cameraResetNonce}:${cameraFitNonce}`;

  const metricsByNodeKey = React.useMemo(() => {
    const map = new Map<string, SessionStateResponse["node_metrics"][number]>();
    if (sessionState) {
      for (const m of sessionState.node_metrics) {
        map.set(m.node_key, m);
      }
    }
    return map;
  }, [sessionState]);

  const sessionActive =
    sessionState !== null &&
    (sessionState.status === "RUNNING" || sessionState.status === "PAUSED");

  const showAllLabels = !showCoreLabelsOnly && network.nodes.length <= 16;
  const focusNodeKey = selectedNodeKey ?? (hoveredEntityKey && positions[hoveredEntityKey] ? hoveredEntityKey : null);
  const hasFocusDimming = focusNodeKey !== null || selectedLinkKey !== null;

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: desiredPose.position, fov: 38, near: 0.1, far: 120 }}
      gl={{
        antialias: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      onPointerMissed={() => {
        if (draggingNodeKey) {
          onDragEndNode?.();
        } else {
          onClearSelection();
        }
      }}
      onPointerUp={() => {
        if (draggingNodeKey) {
          document.body.style.cursor = "auto";
          onDragEndNode?.();
        }
      }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          if (!mountedRef.current) return;
          e.preventDefault();
          onContextLost?.();
        });
      }}
      aria-hidden="true"
    >
      <NetworkLightingRig preset="hardware_studio" />
      <NetworkEnvironment radius={Math.max(22, Math.sqrt(network.nodes.length) * 6)} />

      {/* Invisible studio floor raycast plane mounted ONLY while actively dragging a custom node */}
      {editMode && draggingNodeKey && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0, 0]}
          onPointerMove={(e) => {
            e.stopPropagation();
            onDragMoveNode?.(draggingNodeKey, [e.point.x, 0, e.point.z]);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            document.body.style.cursor = "auto";
            onDragEndNode?.();
          }}
        >
          <planeGeometry args={[120, 120]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      )}

      {/* Persisted Simulation Links */}
      {network.links.map((link) => {
        const src = positions[link.source_node_key];
        const dst = positions[link.target_node_key];
        if (!src || !dst) return null;
        const linkStatus = sessionState
          ? findLinkStatus(link, sessionState.link_statuses)
          : undefined;
        const isConnectedToFocus =
          focusNodeKey !== null &&
          (link.source_node_key === focusNodeKey || link.target_node_key === focusNodeKey);
        const isSel = selectedLinkKey === link.link_key;
        const isHov = hoveredEntityKey === link.link_key;
        return (
          <NetworkConnection
            key={link.id}
            link={link}
            sourcePos={src}
            targetPos={dst}
            linkStatus={linkStatus}
            sessionStatus={sessionState?.status ?? null}
            isSelected={isSel}
            isHovered={isHov}
            isHighlighted={isConnectedToFocus}
            dimmed={hasFocusDimming && !isSel && !isHov && !isConnectedToFocus}
            reducedMotion={reducedMotion}
            onSelect={onSelectLink}
            onHoverChange={onHoverChange}
          />
        );
      })}

      {/* Persisted Simulation Nodes */}
      {network.nodes.map((node) => {
        const pos = positions[node.node_key];
        if (!pos) return null;
        const isCore = node.is_gateway || node.node_type === "router";
        return (
          <NetworkDeviceModel
            key={node.id}
            node={node}
            position={pos}
            metric={metricsByNodeKey.get(node.node_key)}
            sessionActive={sessionActive}
            isSelected={selectedNodeKey === node.node_key}
            isHovered={hoveredEntityKey === node.node_key}
            isDragging={draggingNodeKey === node.node_key}
            editMode={editMode}
            showLabel={showAllLabels || (showCoreLabelsOnly && isCore)}
            materials={materials}
            reducedMotion={reducedMotion}
            onSelect={onSelectNode}
            onHoverChange={onHoverChange}
            onDragStart={onDragStartNode}
          />
        );
      })}

      <SpatialCameraController
        desiredPose={desiredPose}
        transitionTrigger={transitionTrigger}
        reducedMotion={reducedMotion}
        orbitEnabled={!draggingNodeKey}
      />
      <DeviceSelectionController onClearSelection={onClearSelection} />
    </Canvas>
  );
}
