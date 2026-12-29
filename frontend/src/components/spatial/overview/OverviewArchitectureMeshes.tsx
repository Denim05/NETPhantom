import * as React from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { ReadinessResult } from "@/components/spatial/orbit-telemetry";
import type { HardwareVisualState } from "@/components/spatial/materials";
import type { OverviewSubsystemKey } from "./overview-presets";
import type {
  RealProbeBoundaryVM,
  SystemSubsystemVM,
} from "./overview-view-model";
import {
  REAL_WING_CENTER,
  SIM_WING_CENTER,
  SYSTEM_BRIDGE_POS,
  SYSTEM_SUBSYSTEM_POSITIONS,
  type Vec3,
} from "./overview-layout";

/**
 * Stage B — Procedural Architectural Meshes for the Orbital Command Chamber.
 *
 * Strictly imported inside the lazy OverviewCommandScene chunk.
 * Uses instanced meshes for calibration ticks, device pedestals, and mobile contact discs
 * to keep draw calls well within <=140 desktop / <=50 mobile budgets, and explicitly
 * disposes every allocated BufferGeometry and Material on unmount/change.
 */

export interface OverviewChamberMaterials {
  floorDeck: THREE.MeshStandardMaterial;
  meridianMetal: THREE.MeshStandardMaterial;
  trackMetal: THREE.MeshStandardMaterial;
  pedestalBase: THREE.MeshStandardMaterial;
  pedestalRimDefault: THREE.MeshStandardMaterial;
  pedestalRimSelected: THREE.MeshStandardMaterial;
  pedestalRimHover: THREE.MeshStandardMaterial;
  ringTrackEmpty: THREE.MeshStandardMaterial;
  probeGlass: THREE.MeshPhysicalMaterial;
  demoBarrierGlass: THREE.MeshPhysicalMaterial;
  demoBarrierFrame: THREE.MeshStandardMaterial;
  conduitReal: THREE.MeshStandardMaterial;
  conduitSim: THREE.MeshStandardMaterial;
  conduitDegraded: THREE.MeshStandardMaterial;
  conduitDown: THREE.MeshStandardMaterial;
  contactShadowDisc: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createOverviewChamberMaterials(): OverviewChamberMaterials {
  const floorDeck = new THREE.MeshStandardMaterial({
    color: "#070b14",
    metalness: 0.24,
    roughness: 0.84,
  });
  const meridianMetal = new THREE.MeshStandardMaterial({
    color: "#111827",
    metalness: 0.86,
    roughness: 0.26,
  });
  const trackMetal = new THREE.MeshStandardMaterial({
    color: "#1e2a42",
    metalness: 0.78,
    roughness: 0.34,
  });
  const pedestalBase = new THREE.MeshStandardMaterial({
    color: "#121a2b",
    metalness: 0.82,
    roughness: 0.28,
  });
  const pedestalRimDefault = new THREE.MeshStandardMaterial({
    color: "#2b3b58",
    metalness: 0.88,
    roughness: 0.22,
  });
  const pedestalRimSelected = new THREE.MeshStandardMaterial({
    color: "#3b82f6",
    emissive: "#2563eb",
    emissiveIntensity: 0.85,
    metalness: 0.65,
    roughness: 0.2,
  });
  const pedestalRimHover = new THREE.MeshStandardMaterial({
    color: "#60a5fa",
    emissive: "#3b82f6",
    emissiveIntensity: 0.45,
    metalness: 0.72,
    roughness: 0.24,
  });
  const ringTrackEmpty = new THREE.MeshStandardMaterial({
    color: "#1e2a42",
    emissive: "#0f172a",
    emissiveIntensity: 0.08,
    metalness: 0.5,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const probeGlass = new THREE.MeshPhysicalMaterial({
    color: "#1e3a5f",
    metalness: 0.1,
    roughness: 0.14,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const demoBarrierGlass = new THREE.MeshPhysicalMaterial({
    color: "#d97706",
    metalness: 0.05,
    roughness: 0.28,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const demoBarrierFrame = new THREE.MeshStandardMaterial({
    color: "#b45309",
    emissive: "#d97706",
    emissiveIntensity: 0.28,
    metalness: 0.72,
    roughness: 0.32,
  });
  const conduitReal = new THREE.MeshStandardMaterial({
    color: "#10b981",
    emissive: "#059669",
    emissiveIntensity: 0.32,
    metalness: 0.5,
    roughness: 0.38,
  });
  const conduitSim = new THREE.MeshStandardMaterial({
    color: "#8b5cf6",
    emissive: "#6d28d9",
    emissiveIntensity: 0.34,
    metalness: 0.5,
    roughness: 0.38,
  });
  const conduitDegraded = new THREE.MeshStandardMaterial({
    color: "#f59e0b",
    emissive: "#d97706",
    emissiveIntensity: 0.45,
    metalness: 0.5,
    roughness: 0.35,
  });
  const conduitDown = new THREE.MeshStandardMaterial({
    color: "#334155",
    emissive: "#0f172a",
    emissiveIntensity: 0.05,
    metalness: 0.45,
    roughness: 0.55,
  });
  const contactShadowDisc = new THREE.MeshBasicMaterial({
    color: "#020617",
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  const all: THREE.Material[] = [
    floorDeck,
    meridianMetal,
    trackMetal,
    pedestalBase,
    pedestalRimDefault,
    pedestalRimSelected,
    pedestalRimHover,
    ringTrackEmpty,
    probeGlass,
    demoBarrierGlass,
    demoBarrierFrame,
    conduitReal,
    conduitSim,
    conduitDegraded,
    conduitDown,
    contactShadowDisc,
  ];

  return {
    floorDeck,
    meridianMetal,
    trackMetal,
    pedestalBase,
    pedestalRimDefault,
    pedestalRimSelected,
    pedestalRimHover,
    ringTrackEmpty,
    probeGlass,
    demoBarrierGlass,
    demoBarrierFrame,
    conduitReal,
    conduitSim,
    conduitDegraded,
    conduitDown,
    contactShadowDisc,
    dispose: () => {
      for (const mat of all) mat.dispose();
    },
  };
}

function readinessRingColor(
  side: "real" | "sim",
  band: ReadinessResult["band"],
  lockedDemo: boolean,
): { color: string; emissive: string; intensity: number; opacity: number } {
  if (lockedDemo) {
    return { color: "#f59e0b", emissive: "#b45309", intensity: 0.25, opacity: 0.32 };
  }
  if (band === "UNMEASURED") {
    return { color: "#334155", emissive: "#0f172a", intensity: 0.05, opacity: 0.55 };
  }
  if (band === "CRITICAL") {
    return { color: "#ef4444", emissive: "#dc2626", intensity: 0.88, opacity: 0.95 };
  }
  if (band === "DEGRADED") {
    return { color: "#f59e0b", emissive: "#d97706", intensity: 0.72, opacity: 0.92 };
  }
  return side === "real"
    ? { color: "#10b981", emissive: "#059669", intensity: 0.65, opacity: 0.94 }
    : { color: "#8b5cf6", emissive: "#6d28d9", intensity: 0.65, opacity: 0.94 };
}

function statusLedHex(status: HardwareVisualState, accent?: "blue" | "violet"): {
  color: string;
  emissive: string;
  intensity: number;
} {
  if (status === "ONLINE") {
    if (accent === "blue") return { color: "#38bdf8", emissive: "#0284c7", intensity: 1.5 };
    if (accent === "violet") return { color: "#a78bfa", emissive: "#7c3aed", intensity: 1.5 };
    return { color: "#10b981", emissive: "#059669", intensity: 1.6 };
  }
  if (status === "DEGRADED" || status === "PENDING") {
    return { color: "#f59e0b", emissive: "#d97706", intensity: 1.25 };
  }
  if (status === "REVOKED") {
    return { color: "#ef4444", emissive: "#dc2626", intensity: 1.45 };
  }
  return { color: "#334155", emissive: "#0f172a", intensity: 0.1 };
}

/**
 * Central Network Core with Twin Independent Deterministic Readiness Semicircles (ADR-041).
 * Physically bisected by a 0.24u recessed obsidian meridian slot.
 */
export const CentralNetworkCore = React.memo(function CentralNetworkCore({
  realReadiness,
  simReadiness,
  isDemo,
  isMobileLod,
  materials,
}: {
  realReadiness: ReadinessResult;
  simReadiness: ReadinessResult;
  isDemo: boolean;
  isMobileLod: boolean;
  materials: OverviewChamberMaterials;
}) {
  const segs = isMobileLod ? 16 : 32;

  const realSweep =
    !isDemo && realReadiness.score !== null
      ? Math.max(0.08, (realReadiness.score / 100) * (Math.PI - 0.18))
      : isDemo
        ? Math.PI - 0.18
        : 0;
  const simSweep =
    simReadiness.score !== null
      ? Math.max(0.08, (simReadiness.score / 100) * (Math.PI - 0.18))
      : 0;

  const realArcGeo = React.useMemo(
    () =>
      realSweep > 0
        ? new THREE.RingGeometry(1.18, 1.38, isMobileLod ? 18 : 28, 1, Math.PI / 2 + 0.09, realSweep)
        : null,
    [realSweep, isMobileLod],
  );
  const simArcGeo = React.useMemo(
    () =>
      simSweep > 0
        ? new THREE.RingGeometry(1.18, 1.38, isMobileLod ? 18 : 28, 1, -Math.PI / 2 + 0.09, simSweep)
        : null,
    [simSweep, isMobileLod],
  );

  React.useEffect(() => {
    return () => {
      realArcGeo?.dispose();
    };
  }, [realArcGeo]);

  React.useEffect(() => {
    return () => {
      simArcGeo?.dispose();
    };
  }, [simArcGeo]);

  const realStyle = readinessRingColor("real", realReadiness.band, isDemo);
  const simStyle = readinessRingColor("sim", simReadiness.band, false);

  return (
    <group name="np-central-network-core" position={[0, 0, 0]}>
      {/* Main chamfered obsidian core pedestal */}
      <mesh
        position={[0, 0.12, 0]}
        material={materials.meridianMetal}
        receiveShadow={!isMobileLod}
      >
        <cylinderGeometry args={[1.55, 1.68, 0.24, segs]} />
      </mesh>

      {/* Recessed top inner titanium cap */}
      <mesh position={[0, 0.245, 0]} material={materials.pedestalBase}>
        <cylinderGeometry args={[1.06, 1.12, 0.03, segs]} />
      </mesh>

      {/* Empty recessed tracks for Left (Real) and Right (Simulated) semicircles */}
      <mesh
        position={[0, 0.246, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.ringTrackEmpty}
      >
        <ringGeometry args={[1.16, 1.4, isMobileLod ? 18 : 28, 1, Math.PI / 2 + 0.08, Math.PI - 0.16]} />
      </mesh>
      <mesh
        position={[0, 0.246, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.ringTrackEmpty}
      >
        <ringGeometry args={[1.16, 1.4, isMobileLod ? 18 : 28, 1, -Math.PI / 2 + 0.08, Math.PI - 0.16]} />
      </mesh>

      {/* Active Left Semicircle — REAL_AGENT Deterministic Readiness */}
      {realArcGeo && (
        <mesh
          geometry={realArcGeo}
          position={[0, 0.254, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <meshStandardMaterial
            color={realStyle.color}
            emissive={realStyle.emissive}
            emissiveIntensity={realStyle.intensity}
            transparent={realStyle.opacity < 1}
            opacity={realStyle.opacity}
            roughness={0.25}
            metalness={0.35}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Active Right Semicircle — SIMULATED_ENGINE Deterministic Readiness */}
      {simArcGeo && (
        <mesh
          geometry={simArcGeo}
          position={[0, 0.254, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <meshStandardMaterial
            color={simStyle.color}
            emissive={simStyle.emissive}
            emissiveIntensity={simStyle.intensity}
            transparent={simStyle.opacity < 1}
            opacity={simStyle.opacity}
            roughness={0.25}
            metalness={0.35}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Central Obsidian Provenance Meridian Divider Slot (0.24u separation) */}
      <mesh position={[0, 0.265, 0]} material={materials.meridianMetal}>
        <boxGeometry args={[0.24, 0.04, 3.1]} />
      </mesh>
    </group>
  );
});

/**
 * Architectural Command Deck, Concentric Orbital Tracks, Provenance Meridian,
 * and Instanced Calibration Ticks + Device Pedestals (1 draw call each).
 */
export const InfrastructureOrbitFloor = React.memo(function InfrastructureOrbitFloor({
  showRealWing,
  showSimWing,
  pedestalPositions,
  isMobileLod,
  materials,
}: {
  showRealWing: boolean;
  showSimWing: boolean;
  pedestalPositions: Vec3[];
  isMobileLod: boolean;
  materials: OverviewChamberMaterials;
}) {
  const ticksRef = React.useRef<THREE.InstancedMesh>(null);
  const pedestalsRef = React.useRef<THREE.InstancedMesh>(null);
  const contactDiscsRef = React.useRef<THREE.InstancedMesh>(null);

  const tickCount = (showRealWing ? 48 : 0) + (showSimWing ? 48 : 0);

  React.useLayoutEffect(() => {
    const mesh = ticksRef.current;
    if (!mesh || tickCount === 0) return;
    const dummy = new THREE.Object3D();
    let idx = 0;

    const fillWingTicks = (center: Vec3, radius: number) => {
      for (let i = 0; i < 48; i++) {
        const angle = (i / 48) * Math.PI * 2;
        const x = center[0] + Math.cos(angle) * radius;
        const z = center[2] + Math.sin(angle) * radius;
        dummy.position.set(x, 0.012, z);
        dummy.rotation.set(0, -angle, 0);
        const major = i % 6 === 0;
        dummy.scale.set(major ? 1.55 : 0.85, 1, major ? 1.35 : 0.9);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    };

    if (showRealWing) fillWingTicks(REAL_WING_CENTER, 3.45);
    if (showSimWing) fillWingTicks(SIM_WING_CENTER, 3.6);
    mesh.instanceMatrix.needsUpdate = true;
  }, [showRealWing, showSimWing, tickCount]);

  React.useLayoutEffect(() => {
    const mesh = pedestalsRef.current;
    if (!mesh || pedestalPositions.length === 0) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pedestalPositions.length; i++) {
      const [x, y, z] = pedestalPositions[i];
      dummy.position.set(x, y + 0.055, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [pedestalPositions]);

  React.useLayoutEffect(() => {
    const mesh = contactDiscsRef.current;
    if (!mesh || !isMobileLod || pedestalPositions.length === 0) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pedestalPositions.length; i++) {
      const [x, , z] = pedestalPositions[i];
      dummy.position.set(x, 0.006, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [pedestalPositions, isMobileLod]);

  return (
    <group name="np-chamber-architecture-floor">
      {/* Matte Obsidian Floor Deck */}
      <mesh
        position={[0, -0.02, -0.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.floorDeck}
        receiveShadow={!isMobileLod}
      >
        <planeGeometry args={[26, 18]} />
      </mesh>

      {/* Flush Obsidian Provenance Meridian Strip (x = 0, z in [-5.4, +4.2]) */}
      <mesh position={[0, 0.015, -0.6]} material={materials.meridianMetal}>
        <boxGeometry args={[0.16, 0.035, 9.6]} />
      </mesh>

      {/* Left Wing Concentric Metallic Orbital Tracks (REAL_AGENT) */}
      {showRealWing && (
        <group position={[REAL_WING_CENTER[0], 0.008, REAL_WING_CENTER[2]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={materials.trackMetal}>
            <ringGeometry args={[1.76, 1.84, isMobileLod ? 32 : 56]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={materials.trackMetal}>
            <ringGeometry args={[3.36, 3.44, isMobileLod ? 32 : 64]} />
          </mesh>
        </group>
      )}

      {/* Right Wing Concentric Metallic Orbital Tracks (SIMULATED_ENGINE) */}
      {showSimWing && (
        <group position={[SIM_WING_CENTER[0], 0.008, SIM_WING_CENTER[2]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={materials.trackMetal}>
            <ringGeometry args={[1.86, 1.94, isMobileLod ? 32 : 56]} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} material={materials.trackMetal}>
            <ringGeometry args={[3.42, 3.5, isMobileLod ? 32 : 64]} />
          </mesh>
        </group>
      )}

      {/* Single InstancedMesh for all radial orbital calibration ticks */}
      {tickCount > 0 && (
        <instancedMesh
          ref={ticksRef}
          args={[undefined, undefined, tickCount]}
          material={materials.trackMetal}
        >
          <boxGeometry args={[0.14, 0.008, 0.028]} />
        </instancedMesh>
      )}

      {/* Single InstancedMesh for all hardware device pedestals */}
      {pedestalPositions.length > 0 && (
        <instancedMesh
          ref={pedestalsRef}
          args={[undefined, undefined, pedestalPositions.length]}
          material={materials.pedestalBase}
          receiveShadow={!isMobileLod}
        >
          <cylinderGeometry args={[0.64, 0.72, 0.11, isMobileLod ? 14 : 24]} />
        </instancedMesh>
      )}

      {/* Single InstancedMesh baked floor contact discs on Mobile LOD (zero shadow pass) */}
      {isMobileLod && pedestalPositions.length > 0 && (
        <instancedMesh
          ref={contactDiscsRef}
          args={[undefined, undefined, pedestalPositions.length]}
          material={materials.contactShadowDisc}
        >
          <circleGeometry args={[0.92, 16]} />
        </instancedMesh>
      )}
    </group>
  );
});

/**
 * Explicit Translucent Probe-Boundary Marker for Real-Host Upstream Inferred Hops (P64-CRIT-01).
 * Visually unmistakable as an inferred probe boundary (smoked glass prism + etched ring),
 * NEVER rendered as a fabricated owned hardware appliance.
 */
export const ProbeBoundaryMarker = React.memo(function ProbeBoundaryMarker({
  boundary,
  position,
  isSelected,
  isHovered,
  materials,
  sharedRimGeometry,
  sharedPrismGeometry,
  sharedLedGeometry,
  onSelect,
  onHover,
}: {
  boundary: RealProbeBoundaryVM;
  position: Vec3;
  isSelected: boolean;
  isHovered: boolean;
  materials: OverviewChamberMaterials;
  sharedRimGeometry: THREE.RingGeometry;
  sharedPrismGeometry: THREE.CylinderGeometry;
  sharedLedGeometry: THREE.SphereGeometry;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
}) {
  const led = statusLedHex(boundary.status, "blue");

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
      {/* Shared etched base ring */}
      <mesh
        geometry={sharedRimGeometry}
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={
          isSelected
            ? materials.pedestalRimSelected
            : isHovered
              ? materials.pedestalRimHover
              : materials.pedestalRimDefault
        }
      />

      {/* Shared translucent smoked-glass boundary prism */}
      <mesh geometry={sharedPrismGeometry} position={[0, 0.42, 0]} material={materials.probeGlass} />

      {/* Shared status diode on top apex */}
      <mesh geometry={sharedLedGeometry} position={[0, 0.78, 0]}>
        <meshStandardMaterial
          color={led.color}
          emissive={led.emissive}
          emissiveIntensity={led.intensity}
          roughness={0.22}
        />
      </mesh>
    </group>
  );
});

/**
 * Sleek Low-Profile Frosted Amber Isolation Perimeter around Left REAL_AGENT Wing in Demo Sandbox (DEC-003).
 */
export const DemoSandboxLockBarrier = React.memo(function DemoSandboxLockBarrier({
  materials,
}: {
  materials: OverviewChamberMaterials;
}) {
  return (
    <group name="np-demo-sandbox-lock-barrier" position={[REAL_WING_CENTER[0], 0, -0.8]}>
      {/* Low-profile architectural frosted amber glass curb */}
      <mesh position={[0, 0.24, 3.05]} material={materials.demoBarrierGlass}>
        <planeGeometry args={[5.8, 0.46]} />
      </mesh>
      <mesh position={[2.9, 0.24, 0]} rotation={[0, Math.PI / 2, 0]} material={materials.demoBarrierGlass}>
        <planeGeometry args={[6.1, 0.46]} />
      </mesh>
      {/* Restrained hairline amber top rail */}
      <mesh position={[0, 0.48, 3.05]} material={materials.demoBarrierFrame}>
        <boxGeometry args={[5.82, 0.024, 0.024]} />
      </mesh>
      <mesh position={[2.9, 0.48, 0]} material={materials.demoBarrierFrame}>
        <boxGeometry args={[0.024, 0.024, 6.12]} />
      </mesh>
    </group>
  );
});

/**
 * Rear Architectural Platform Runtime Status Bridge (PostgreSQL 16, Embarko Polling, Intelligence).
 */
export const SystemStatusBridge = React.memo(function SystemStatusBridge({
  subsystems,
  selectedEntityKey,
  hoveredEntityKey,
  materials,
  sharedLedGeometry,
  onSelectSubsystem,
  onHoverChange,
}: {
  subsystems: SystemSubsystemVM[];
  selectedEntityKey: string | null;
  hoveredEntityKey: string | null;
  materials: OverviewChamberMaterials;
  sharedLedGeometry: THREE.SphereGeometry;
  onSelectSubsystem: (key: OverviewSubsystemKey) => void;
  onHoverChange: (entityKey: string | null) => void;
}) {
  return (
    <group name="np-system-status-bridge">
      {/* Main machined aluminum bridge beam */}
      <mesh position={SYSTEM_BRIDGE_POS} material={materials.meridianMetal}>
        <boxGeometry args={[3.2, 0.14, 0.56]} />
      </mesh>

      {subsystems.map((sub) => {
        const pos = SYSTEM_SUBSYSTEM_POSITIONS[sub.key];
        const accent =
          sub.key === "polling"
            ? "blue"
            : sub.key === "intelligence"
              ? "violet"
              : undefined;
        const led = statusLedHex(sub.status, accent);
        const isSelected = selectedEntityKey === sub.entityKey;
        const isHovered = hoveredEntityKey === sub.entityKey;

        return (
          <group
            key={sub.key}
            position={pos}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSubsystem(sub.key);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              onHoverChange(sub.entityKey);
            }}
            onPointerOut={(e) => {
              e.stopPropagation();
              onHoverChange(null);
            }}
          >
            <mesh
              material={
                isSelected
                  ? materials.pedestalRimSelected
                  : isHovered
                    ? materials.pedestalRimHover
                    : materials.pedestalBase
              }
            >
              <boxGeometry args={[0.82, 0.14, 0.36]} />
            </mesh>
            <mesh geometry={sharedLedGeometry} position={[0, 0.085, 0.12]}>
              <meshStandardMaterial
                color={led.color}
                emissive={led.emissive}
                emissiveIntensity={led.intensity}
                roughness={0.2}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
});

/**
 * Low-profile arched quadratic Bezier floor conduit (disposed cleanly on change/unmount).
 */
export const SpatialConduitTube = React.memo(function SpatialConduitTube({
  from,
  to,
  material,
  isMobileLod,
}: {
  from: Vec3;
  to: Vec3;
  material: THREE.Material;
  isMobileLod: boolean;
}) {
  const geometry = React.useMemo(() => {
    const start = new THREE.Vector3(from[0], from[1] + 0.06, from[2]);
    const end = new THREE.Vector3(to[0], to[1] + 0.06, to[2]);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    mid.y += 0.14;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    return new THREE.TubeGeometry(curve, isMobileLod ? 10 : 18, 0.022, 6, false);
  }, [from, to, isMobileLod]);

  React.useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return <mesh geometry={geometry} material={material} />;
});
