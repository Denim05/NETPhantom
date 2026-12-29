import * as React from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import type { SimulationLinkResponse, SimSessionStatus, TickLinkStatus } from "@/lib/types";
import {
  resolveConnectionHealthState,
  type ConnectionHealthState,
  type Vec3,
} from "./layout";

export interface NetworkConnectionProps {
  link: SimulationLinkResponse;
  sourcePos: Vec3;
  targetPos: Vec3;
  linkStatus: TickLinkStatus | undefined;
  sessionStatus: SimSessionStatus | null;
  isSelected: boolean;
  isHovered: boolean;
  isHighlighted?: boolean;
  /** Highlights conduit when part of an observable incident blast_radius.affected_link_ids (ADR-035) */
  isBlastPath?: boolean;
  dimmed?: boolean;
  reducedMotion: boolean;
  onSelect: (linkId: string, linkKey: string) => void;
  onHoverChange: (linkKey: string | null) => void;
}

const HEALTH_COLORS: Record<ConnectionHealthState, { color: string; emissive: string }> = {
  NORMAL: { color: "#10b981", emissive: "#059669" },
  DEGRADED: { color: "#f59e0b", emissive: "#d97706" },
  DISCONNECTED: { color: "#ef4444", emissive: "#b91c1c" },
  UNKNOWN: { color: "#475569", emissive: "#1e293b" },
};

/**
 * Renders a persisted SimulationLinkResponse as a curved 3D spatial conduit.
 * - Distinct visual states for NORMAL, DEGRADED, DISCONNECTED, and UNKNOWN.
 * - Directional pulse animation runs ONLY when sessionStatus === "RUNNING" and link is not DOWN.
 * - Properly disposes TubeGeometry on unmount or position change.
 */
export const NetworkConnection = React.memo(function NetworkConnection({
  link,
  sourcePos,
  targetPos,
  linkStatus,
  sessionStatus,
  isSelected,
  isHovered,
  isHighlighted = false,
  isBlastPath = false,
  dimmed = false,
  reducedMotion,
  onSelect,
  onHoverChange,
}: NetworkConnectionProps) {
  const hasSession = sessionStatus !== null;
  const health = resolveConnectionHealthState(linkStatus, hasSession);
  const palette = HEALTH_COLORS[health];

  const curve = React.useMemo(() => {
    const start = new THREE.Vector3(sourcePos[0], 0.24, sourcePos[2]);
    const end = new THREE.Vector3(targetPos[0], 0.24, targetPos[2]);
    const mid = start.clone().lerp(end, 0.5);
    const dist = start.distanceTo(end);
    mid.y = Math.min(1.6, Math.max(0.32, dist * 0.12));
    return new THREE.QuadraticBezierCurve3(start, mid, end);
  }, [sourcePos, targetPos]);

  const tubeRadius =
    isSelected || isBlastPath ? 0.068 : isHighlighted || isHovered ? 0.056 : 0.036;

  const geometry = React.useMemo(
    () => new THREE.TubeGeometry(curve, 28, tubeRadius, 8, false),
    [curve, tubeRadius],
  );

  React.useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  const pulseRef = React.useRef<THREE.Mesh>(null);
  const pulsePhaseRef = React.useRef<number>(0);

  // Strictly animate ONLY when backend session is RUNNING, link is not DOWN, and motion is allowed.
  const canAnimateSignal =
    sessionStatus === "RUNNING" &&
    health !== "DISCONNECTED" &&
    health !== "UNKNOWN" &&
    !reducedMotion;

  useFrame((_state, delta) => {
    if (!pulseRef.current || !canAnimateSignal) return;
    // Speed reflects real utilization gently without fabricating traffic
    const utilFactor = linkStatus ? 0.35 + (linkStatus.utilization_pct / 100) * 0.65 : 0.45;
    pulsePhaseRef.current = (pulsePhaseRef.current + delta * utilFactor * 0.55) % 1;
    const pt = curve.getPoint(pulsePhaseRef.current);
    pulseRef.current.position.copy(pt);
  });

  const handleClick = React.useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect(link.id, link.link_key);
    },
    [link.id, link.link_key, onSelect],
  );

  const handlePointerOver = React.useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = "pointer";
      onHoverChange(link.link_key);
    },
    [link.link_key, onHoverChange],
  );

  const handlePointerOut = React.useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = "auto";
      onHoverChange(null);
    },
    [onHoverChange],
  );

  return (
    <group>
      <mesh
        geometry={geometry}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <meshStandardMaterial
          color={isSelected ? "#c4b5fd" : isBlastPath ? "#ef4444" : palette.color}
          emissive={isSelected ? "#8b5cf6" : isBlastPath ? "#dc2626" : palette.emissive}
          emissiveIntensity={
            isSelected
              ? 1.15
              : isBlastPath
                ? 1.1
                : health === "UNKNOWN"
                  ? 0.15
                  : health === "DISCONNECTED"
                    ? 0.45
                    : 0.65
          }
          roughness={0.32}
          metalness={0.4}
          transparent
          opacity={
            dimmed
              ? 0.16
              : health === "DISCONNECTED"
                ? 0.48
                : health === "UNKNOWN"
                  ? 0.55
                  : isHighlighted
                    ? 0.98
                    : 0.9
          }
        />
      </mesh>

      {/* Directional telemetry pulse bead — visible ONLY while RUNNING on active links */}
      {canAnimateSignal && (
        <mesh ref={pulseRef} position={curve.getPoint(0)}>
          <sphereGeometry args={[0.095, 12, 12]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive={palette.color}
            emissiveIntensity={2.1}
            roughness={0.15}
          />
        </mesh>
      )}
    </group>
  );
});
