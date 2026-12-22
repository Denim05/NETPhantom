import * as React from "react";
import { Billboard, Text } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { HardwareModelMesh } from "@/components/spatial/hardware-library";
import type { HardwareVisualState, NetPhantomPbrMaterials } from "@/components/spatial/materials";
import type { SimulationNodeResponse, TickNodeMetric } from "@/lib/types";
import { resolveHardwareModelForNode, resolveNodeVisualState, type Vec3 } from "./layout";

export interface NetworkDeviceModelProps {
  node: SimulationNodeResponse;
  position: Vec3;
  metric: TickNodeMetric | undefined;
  sessionActive: boolean;
  isSelected: boolean;
  isHovered: boolean;
  isDragging?: boolean;
  editMode?: boolean;
  showLabel: boolean;
  materials: NetPhantomPbrMaterials;
  reducedMotion: boolean;
  onSelect: (nodeId: string, nodeKey: string) => void;
  onHoverChange: (nodeKey: string | null) => void;
  onDragStart?: (nodeId: string, nodeKey: string) => void;
}

function SchematicExternalBeacon({
  materials,
  status,
}: {
  materials: NetPhantomPbrMaterials;
  status: HardwareVisualState;
}) {
  const ringColor =
    status === "ONLINE"
      ? "#10b981"
      : status === "DEGRADED"
        ? "#f59e0b"
        : status === "REVOKED"
          ? "#ef4444"
          : "#475569";

  return (
    <group>
      <mesh material={materials.obsidianMetal} castShadow receiveShadow>
        <octahedronGeometry args={[0.52, 1]} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.76, 0.032, 12, 36]} />
        <meshStandardMaterial
          color={ringColor}
          emissive={ringColor}
          emissiveIntensity={status === "OFFLINE" ? 0.15 : 1.1}
          metalness={0.5}
          roughness={0.25}
        />
      </mesh>
    </group>
  );
}

/**
 * Renders a persisted SimulationNodeResponse in 3D space using NetPhantom's approved
 * 10-model procedural PBR hardware library (or explicit schematic fallback).
 * Strictly derives status visuals from authentic observable TickNodeMetric data.
 */
export const NetworkDeviceModel = React.memo(function NetworkDeviceModel({
  node,
  position,
  metric,
  sessionActive,
  isSelected,
  isHovered,
  isDragging = false,
  editMode = false,
  showLabel,
  materials,
  reducedMotion,
  onSelect,
  onHoverChange,
  onDragStart,
}: NetworkDeviceModelProps) {
  const resolved = React.useMemo(() => resolveHardwareModelForNode(node), [node]);
  const visualState = resolveNodeVisualState(metric, sessionActive);

  const handleClick = React.useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect(node.id, node.node_key);
    },
    [node.id, node.node_key, onSelect],
  );

  const handlePointerDown = React.useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!editMode || !onDragStart) return;
      e.stopPropagation();
      onDragStart(node.id, node.node_key);
    },
    [editMode, node.id, node.node_key, onDragStart],
  );

  const handlePointerOver = React.useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = editMode ? "grab" : "pointer";
      onHoverChange(node.node_key);
    },
    [editMode, node.node_key, onHoverChange],
  );

  const handlePointerOut = React.useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = "auto";
      onHoverChange(null);
    },
    [onHoverChange],
  );

  const ringColor = isDragging
    ? "#38bdf8"
    : isSelected
      ? "#a78bfa"
      : isHovered
        ? "#60a5fa"
        : visualState === "REVOKED"
          ? "#ef4444"
          : visualState === "DEGRADED"
            ? "#f59e0b"
            : visualState === "ONLINE"
              ? "#10b981"
              : "#334155";

  const ringOpacity = isDragging ? 0.98 : isSelected ? 0.92 : isHovered ? 0.72 : 0.36;

  return (
    <group
      position={position}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      {/* Grounded hardware plinth / focus ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <ringGeometry args={[1.05, isDragging ? 1.32 : isSelected ? 1.24 : 1.16, 40]} />
        <meshBasicMaterial color={ringColor} transparent opacity={ringOpacity} />
      </mesh>

      {/* Hardware PBR chassis or purposeful schematic fallback */}
      <group position={[0, resolved.yOffset, 0]} scale={resolved.scale}>
        {resolved.kind === "hardware" ? (
          <HardwareModelMesh
            assetId={resolved.assetId}
            status={visualState}
            m={materials}
            reducedMotion={reducedMotion}
            disableFloat
          />
        ) : (
          <SchematicExternalBeacon materials={materials} status={visualState} />
        )}
      </group>

      {/* Pure WebGL crisp spatial nameplate (zero DOM portals — React 19 unmount-safe) */}
      {(showLabel || isSelected || isHovered) && (
        <Billboard position={[0, resolved.yOffset + 0.92, 0]} follow lockX={false} lockY={false} lockZ={false}>
          <mesh position={[0, 0, -0.02]}>
            <planeGeometry args={[2.15, 0.56]} />
            <meshBasicMaterial
              color={isSelected ? "#17112b" : "#090e1a"}
              transparent
              opacity={0.9}
            />
          </mesh>
          <Text
            position={[0, 0.1, 0]}
            fontSize={0.18}
            color={isSelected ? "#ffffff" : "#e2e8f0"}
            anchorX="center"
            anchorY="middle"
            maxWidth={2.0}
          >
            {node.label}
          </Text>
          <Text
            position={[0, -0.12, 0]}
            fontSize={0.13}
            color="#94a3b8"
            anchorX="center"
            anchorY="middle"
            maxWidth={2.0}
          >
            {`${node.ip_label}${metric?.latency_avg_ms != null ? ` · ${metric.latency_avg_ms.toFixed(1)}ms` : ""}`}
          </Text>
        </Billboard>
      )}
    </group>
  );
});
