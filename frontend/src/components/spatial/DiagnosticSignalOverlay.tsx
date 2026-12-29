import * as React from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import type { HardwareDetailLevel } from "./hardware-library";

/**
 * Reusable Blind 3D Diagnostic Signal Overlay Primitive (ADR-012 / ADR-035 / NP-P64-05).
 *
 * STRICT BLINDNESS INVARIANT:
 * This component accepts ONLY observable anomaly/incident signals (severity, affected entity key,
 * suspected root flag, observed evidence tag). It NEVER accepts or renders FaultScenario,
 * fault_handle_id, fault_id, fault_type, or hidden ground-truth labels.
 */

export type DiagnosticSignalSeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface ObservableDiagnosticSignal {
  entityKey: string;
  position: [number, number, number];
  severity: DiagnosticSignalSeverity;
  isSuspectedRoot?: boolean;
  /** Optional observed metric or evidence chip identifier (e.g. "EV-1042") */
  evidenceTag?: string | null;
  /** Explicitly forbidden ground-truth fields (compile-time ADR-012 guard) */
  fault_handle_id?: never;
  fault_id?: never;
  fault_type?: never;
  faultScenario?: never;
  groundTruth?: never;
}

export interface DiagnosticSignalOverlayProps {
  signals: ObservableDiagnosticSignal[];
  reducedMotion: boolean;
  detailLevel?: HardwareDetailLevel;
  onSelectEntity?: (entityKey: string) => void;
}

const FORBIDDEN_TRUTH_KEYS = [
  "fault_handle_id",
  "fault_id",
  "fault_type",
  "faultScenario",
  "groundTruth",
] as const;

/**
 * Runtime ADR-012 blindness guard — throws if any hidden ground-truth field is
 * accidentally passed into the 3D diagnostic overlay layer.
 */
export function assertBlindDiagnosticSignal(signal: Record<string, unknown>): void {
  for (const key of FORBIDDEN_TRUTH_KEYS) {
    if (key in signal && signal[key] !== undefined) {
      throw new Error(
        `ADR-012 Violation: DiagnosticSignalOverlay received forbidden ground-truth field "${key}".`,
      );
    }
  }
}

const SEVERITY_COLORS: Record<DiagnosticSignalSeverity, string> = {
  INFO: "#38bdf8",
  LOW: "#60a5fa",
  MEDIUM: "#f59e0b",
  HIGH: "#f97316",
  CRITICAL: "#ef4444",
};

interface SharedOverlayResources {
  haloGeometry: THREE.RingGeometry;
  rootRingGeometry: THREE.RingGeometry;
  stemGeometry: THREE.CylinderGeometry;
  beaconGeometry: THREE.OctahedronGeometry;
}

function createSharedOverlayGeometries(isMobileLod: boolean): SharedOverlayResources {
  const segs = isMobileLod ? 20 : 36;
  return {
    haloGeometry: new THREE.RingGeometry(0.85, 1.18, segs),
    rootRingGeometry: new THREE.RingGeometry(1.02, 1.25, segs),
    stemGeometry: new THREE.CylinderGeometry(0.014, 0.014, 1.35, 8),
    beaconGeometry: new THREE.OctahedronGeometry(0.14, 0),
  };
}

function SignalNodeMarker({
  signal,
  resources,
  reducedMotion,
  onSelectEntity,
}: {
  signal: ObservableDiagnosticSignal;
  resources: SharedOverlayResources;
  reducedMotion: boolean;
  onSelectEntity?: (entityKey: string) => void;
}) {
  const color = SEVERITY_COLORS[signal.severity];
  const haloMatRef = React.useRef<THREE.MeshBasicMaterial>(null);
  const beaconRef = React.useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (reducedMotion) return;
    const t = state.clock.getElapsedTime();
    if (haloMatRef.current) {
      const baseOpacity = signal.isSuspectedRoot ? 0.56 : 0.34;
      haloMatRef.current.opacity = baseOpacity + 0.14 * Math.sin(t * 2.2);
    }
    if (beaconRef.current && signal.isSuspectedRoot) {
      beaconRef.current.rotation.y = t * 1.1;
      beaconRef.current.position.y = 1.62 + Math.sin(t * 2.0) * 0.05;
    }
  });

  const handleClick = React.useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelectEntity?.(signal.entityKey);
    },
    [signal.entityKey, onSelectEntity],
  );

  const [x, y, z] = signal.position;

  return (
    <group position={[x, y, z]} onClick={handleClick}>
      {/* Floor-level propagation halo */}
      <mesh
        geometry={signal.isSuspectedRoot ? resources.rootRingGeometry : resources.haloGeometry}
        position={[0, 0.025, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <meshBasicMaterial
          ref={haloMatRef}
          color={color}
          transparent
          opacity={signal.isSuspectedRoot ? 0.62 : 0.38}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Vertical hairline telemetry stem & suspected-root beacon */}
      {signal.isSuspectedRoot && (
        <>
          <mesh geometry={resources.stemGeometry} position={[0, 0.78, 0]}>
            <meshBasicMaterial color={color} transparent opacity={0.72} depthWrite={false} />
          </mesh>
          <mesh ref={beaconRef} geometry={resources.beaconGeometry} position={[0, 1.62, 0]}>
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={1.65}
              roughness={0.22}
              metalness={0.3}
            />
          </mesh>
        </>
      )}
    </group>
  );
}

export const DiagnosticSignalOverlay = React.memo(function DiagnosticSignalOverlay({
  signals,
  reducedMotion,
  detailLevel = "high",
  onSelectEntity,
}: DiagnosticSignalOverlayProps) {
  const isMobileLod = detailLevel === "mobile-lod";

  // Enforce ADR-012 blindness at runtime
  for (const sig of signals) {
    assertBlindDiagnosticSignal(sig as unknown as Record<string, unknown>);
  }

  const resources = React.useMemo(
    () => createSharedOverlayGeometries(isMobileLod),
    [isMobileLod],
  );

  React.useEffect(() => {
    return () => {
      resources.haloGeometry.dispose();
      resources.rootRingGeometry.dispose();
      resources.stemGeometry.dispose();
      resources.beaconGeometry.dispose();
    };
  }, [resources]);

  if (signals.length === 0) return null;

  return (
    <group name="np-diagnostic-signal-overlay">
      {signals.map((signal) => (
        <SignalNodeMarker
          key={signal.entityKey}
          signal={signal}
          resources={resources}
          reducedMotion={reducedMotion}
          onSelectEntity={onSelectEntity}
        />
      ))}
    </group>
  );
});
