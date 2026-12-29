import * as React from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import {
  createNetPhantomMaterials,
  LIGHTING_PRESETS,
  resolveLedSignal,
  type HardwareVisualState,
  type LightingPresetId,
  type NetPhantomPbrMaterials,
} from "./materials";
import type { HardwareAssetId } from "./hardware-registry";
import {
  createHardwareGeometryPool,
  HardwareGeometryPool,
  HardwareGeometryPoolContext,
  useHardwareGeometryPool,
} from "./hardware-geometry-pool";

export type SpatialCameraPreset = "overview" | "wan" | "lan" | "security";
export type HardwareDetailLevel = "high" | "mobile-lod";

interface SpatialHardwareSceneProps {
  assetId: HardwareAssetId;
  status: HardwareVisualState;
  cameraPreset?: SpatialCameraPreset;
  lightingPreset?: LightingPresetId;
  detailLevel?: HardwareDetailLevel;
  dpr?: [number, number];
  frameloop?: "always" | "demand" | "never";
  reducedMotion: boolean;
  onContextLost?: () => void;
  onRendererCreated?: (gl: THREE.WebGLRenderer, scene: THREE.Scene) => void;
}

const CAMERA_VIEWS: Record<
  SpatialCameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [3.25, 1.5, 3.65], target: [0, 0.04, 0] },
  wan: { pos: [-1.75, 0.42, 2.35], target: [-1.1, 0.02, 0.72] },
  lan: { pos: [0.45, 0.36, 2.32], target: [0.3, 0.02, 0.72] },
  security: { pos: [2.2, 0.44, 2.28], target: [1.3, 0.02, 0.72] },
};

function CameraController({
  preset,
  reducedMotion,
}: {
  preset: SpatialCameraPreset;
  reducedMotion: boolean;
}) {
  const { camera } = useThree();
  const posVec = React.useMemo(() => new THREE.Vector3(), []);
  const tgtVec = React.useMemo(() => new THREE.Vector3(), []);

  useFrame((_s, delta) => {
    const cfg = CAMERA_VIEWS[preset];
    posVec.set(...cfg.pos);
    tgtVec.set(...cfg.target);
    if (reducedMotion) {
      camera.position.copy(posVec);
      camera.lookAt(tgtVec);
      return;
    }
    camera.position.x = THREE.MathUtils.damp(camera.position.x, posVec.x, 4.5, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, posVec.y, 4.5, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, posVec.z, 4.5, delta);
    camera.lookAt(tgtVec);
  });

  return null;
}

function StatusLed({
  position,
  status,
  reducedMotion,
  radius = 0.026,
  pool,
}: {
  position: [number, number, number];
  status: HardwareVisualState;
  reducedMotion: boolean;
  radius?: number;
  pool: HardwareGeometryPool;
}) {
  const matRef = React.useRef<THREE.MeshStandardMaterial>(null);
  const sig = resolveLedSignal(status);

  useFrame((state) => {
    if (!matRef.current) return;
    if (sig.pulse && !reducedMotion) {
      matRef.current.emissiveIntensity =
        sig.intensity * (0.76 + 0.24 * Math.sin(state.clock.getElapsedTime() * 2.5));
    } else {
      matRef.current.emissiveIntensity = sig.intensity;
    }
  });

  return (
    <mesh
      position={position}
      scale={[radius, radius, radius]}
      geometry={pool.unitSphere(12, 12)}
    >
      <meshStandardMaterial
        ref={matRef}
        color={sig.color}
        emissive={sig.emissive}
        emissiveIntensity={sig.intensity}
        roughness={0.2}
      />
    </mesh>
  );
}

function RackChassisBase({
  m,
  pool,
  accentViolet = false,
}: {
  m: NetPhantomPbrMaterials;
  pool: HardwareGeometryPool;
  accentViolet?: boolean;
}) {
  const louverXs = Array.from({ length: 14 }, (_, i) => -1.55 + i * 0.24);
  const bodyGeo = pool.box(3.8, 0.56, 1.56);
  const topGeo = pool.box(3.68, 0.04, 1.44);
  const louverGeo = pool.box(0.09, 0.008, 0.72);
  const bezelGeo = pool.box(3.82, 0.54, 0.05);
  const accentGeo = pool.box(3.62, 0.016, 0.012);
  const earGeo = pool.box(0.16, 0.54, 0.1);
  const boltGeo = pool.cylinder(0.026, 0.026, 0.018, 6);

  return (
    <>
      <mesh geometry={bodyGeo} material={m.obsidianMetal} castShadow receiveShadow />
      <mesh position={[0, 0.295, -0.02]} geometry={topGeo} material={m.graphiteMetal} castShadow />
      {louverXs.map((lx) => (
        <mesh key={lx} position={[lx, 0.318, -0.24]} geometry={louverGeo} material={m.louverSlot} />
      ))}
      <mesh position={[0, 0, 0.79]} geometry={bezelGeo} material={m.brushedTitanium} castShadow />
      <mesh
        position={[0, 0.255, 0.818]}
        geometry={accentGeo}
        material={accentViolet ? m.accentViolet : m.accentBlue}
      />
      {([-1.98, 1.98] as const).map((earX) => (
        <group key={earX} position={[earX, 0, 0.74]}>
          <mesh geometry={earGeo} material={m.anodizedAluminium} castShadow />
          {([-0.16, 0.16] as const).map((by) => (
            <mesh
              key={by}
              position={[0, by, 0.056]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={boltGeo}
              material={m.portShield}
            />
          ))}
        </group>
      ))}
    </>
  );
}

export function HardwareModelMesh({
  assetId,
  status,
  m,
  reducedMotion,
  disableFloat = false,
  detailLevel = "high",
  geometryPool,
}: {
  assetId: HardwareAssetId;
  status: HardwareVisualState;
  m: NetPhantomPbrMaterials;
  reducedMotion: boolean;
  disableFloat?: boolean;
  detailLevel?: HardwareDetailLevel;
  geometryPool?: HardwareGeometryPool | null;
}) {
  const rootRef = React.useRef<THREE.Group>(null);
  const pool = useHardwareGeometryPool(geometryPool);
  const isOnline = status === "ONLINE";

  useFrame((state) => {
    if (!rootRef.current || reducedMotion || disableFloat) return;
    const t = state.clock.getElapsedTime();
    rootRef.current.position.y = Math.sin(t * 0.85) * 0.02;
    rootRef.current.rotation.y = Math.sin(t * 0.32) * 0.045;
  });

  // Mobile Simplified 3D LOD (ADR-034 / NP-P64-05 §3):
  // Clean chamfered silhouette, metallic faceplate contrast, smoked-glass strip,
  // and authentic state LED (<= 650 triangles per model, zero sub-port/louver draw-call explosion).
  if (detailLevel === "mobile-lod") {
    return (
      <MobileLodHardwareMesh
        ref={rootRef}
        assetId={assetId}
        status={status}
        m={m}
        pool={pool}
        reducedMotion={reducedMotion}
      />
    );
  }

  if (assetId === "NP-3D-CGW-01") {
    // 11th Procedural PBR Asset: 2U Dual-Blade Cloud Gateway / Upstream Edge (Simulated/Virtual Edge Only)
    const qsfpXs = [-0.72, -0.24, 0.24, 0.72];
    const bladeGeo = pool.box(2.9, 0.34, 1.85);
    const faceplateGeo = pool.box(2.76, 0.28, 0.03);
    const earGeo = pool.box(0.14, 0.82, 0.06);
    const qsfpCageGeo = pool.box(0.34, 0.16, 0.03);
    const qsfpCavGeo = pool.box(0.26, 0.1, 0.015);
    return (
      <group ref={rootRef} position={[0, 0.06, 0]}>
        {/* Lower transit blade */}
        <mesh position={[0, -0.22, 0]} geometry={bladeGeo} material={m.obsidianMetal} castShadow receiveShadow />
        {/* Upper transit blade */}
        <mesh position={[0, 0.26, 0]} geometry={bladeGeo} material={m.obsidianMetal} castShadow receiveShadow />
        {/* Recessed vertical air plenum & smoked-glass optical bridge */}
        <mesh position={[0, 0.02, 0.02]} geometry={pool.box(2.68, 0.16, 1.66)} material={m.graphiteMetal} />
        <mesh position={[0, 0.02, 0.90]} geometry={pool.box(2.62, 0.14, 0.06)} material={m.smokedGlass} />
        {/* Electric-blue optical bridge waveguide strip */}
        <mesh position={[0, 0.02, 0.935]} geometry={pool.box(2.2, 0.022, 0.012)} material={m.accentBlue} />
        {/* Brushed titanium front faceplates on both blades */}
        <mesh position={[0, 0.26, 0.935]} geometry={faceplateGeo} material={m.brushedTitanium} />
        <mesh position={[0, -0.22, 0.935]} geometry={faceplateGeo} material={m.brushedTitanium} />
        {/* Dual rack ears */}
        {([-1.52, 1.52] as const).map((ex) => (
          <mesh key={ex} position={[ex, 0.02, 0.88]} geometry={earGeo} material={m.graphiteMetal} />
        ))}
        {/* 4x QSFP28 high-density fiber cages on upper blade */}
        {qsfpXs.map((qx, idx) => (
          <group key={qx} position={[qx, 0.26, 0.96]}>
            <mesh geometry={qsfpCageGeo} material={m.sfpCage} />
            <mesh position={[0, 0, 0.014]} geometry={qsfpCavGeo} material={m.portCavity} />
            <StatusLed
              position={[0.12, 0.1, 0.016]}
              status={isOnline && idx < 3 ? "ONLINE" : status}
              reducedMotion={reducedMotion}
              radius={0.018}
              pool={pool}
            />
          </group>
        ))}
        {/* Lower blade optical telemetry bay + primary status diode */}
        <mesh position={[-0.92, -0.22, 0.955]} geometry={pool.box(0.68, 0.18, 0.02)} material={m.smokedGlass} />
        <StatusLed
          position={[-1.12, -0.22, 0.972]}
          status={status}
          reducedMotion={reducedMotion}
          radius={0.028}
          pool={pool}
        />
        <mesh position={[0.42, -0.22, 0.955]} geometry={pool.box(1.6, 0.14, 0.02)} material={m.louverSlot} />
      </group>
    );
  }

  if (assetId === "NP-3D-GW-01") {
    const rj45 = [-1.22, -0.92, -0.44, -0.18, 0.08, 0.34, 0.6, 0.86];
    const shieldGeo = pool.box(0.21, 0.21, 0.016);
    const cavityGeo = pool.box(0.165, 0.145, 0.014);
    const portLedGeo = pool.box(0.032, 0.02, 0.008);
    const sfpCageGeo = pool.box(0.22, 0.18, 0.018);
    const sfpCavGeo = pool.box(0.17, 0.12, 0.014);
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} pool={pool} />
        <group position={[-1.62, 0, 0.816]}>
          <mesh geometry={pool.box(0.38, 0.34, 0.018)} material={m.smokedGlass} />
          <StatusLed position={[-0.08, 0.06, 0.014]} status={status} reducedMotion={reducedMotion} pool={pool} />
          <mesh position={[0.04, -0.06, 0.011]} geometry={pool.box(0.2, 0.024, 0.008)} material={m.accentBlue} />
        </group>
        {rj45.map((px, idx) => {
          const active = isOnline && idx < 5;
          const isWan = idx < 2;
          return (
            <group key={px} position={[px, -0.02, 0.816]}>
              <mesh geometry={shieldGeo} material={m.portShield} />
              <mesh position={[0, -0.01, 0.006]} geometry={cavityGeo} material={m.portCavity} />
              <mesh position={[0.062, 0.072, 0.012]} geometry={portLedGeo}>
                <meshStandardMaterial
                  color={active ? (isWan ? "#3b82f6" : "#10b981") : "#1e293b"}
                  emissive={active ? (isWan ? "#3b82f6" : "#10b981") : "#0f172a"}
                  emissiveIntensity={active ? 1.8 : 0.1}
                />
              </mesh>
            </group>
          );
        })}
        <group position={[1.44, -0.01, 0.816]}>
          <mesh geometry={pool.box(0.62, 0.34, 0.016)} material={m.smokedGlass} />
          {([-0.14, 0.14] as const).map((sx) => (
            <group key={sx} position={[sx, 0, 0.01]}>
              <mesh geometry={sfpCageGeo} material={m.sfpCage} />
              <mesh position={[0, 0, 0.006]} geometry={sfpCavGeo} material={m.portCavity} />
            </group>
          ))}
        </group>
      </group>
    );
  }

  if (assetId === "NP-3D-RTR-01") {
    const sfpXs = [-1.15, -0.78, -0.41, -0.04];
    const intakeXs = [0.55, 0.78, 1.01, 1.24, 1.47];
    const sfpCageGeo = pool.box(0.28, 0.22, 0.02);
    const sfpCavGeo = pool.box(0.22, 0.15, 0.016);
    const intakeGeo = pool.box(0.1, 0.34, 0.015);
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} pool={pool} />
        <StatusLed position={[-1.68, 0.08, 0.822]} status={status} reducedMotion={reducedMotion} pool={pool} />
        <StatusLed position={[-1.56, 0.08, 0.822]} status={status} reducedMotion={reducedMotion} pool={pool} />
        {sfpXs.map((sx) => (
          <group key={sx} position={[sx, -0.01, 0.818]}>
            <mesh geometry={sfpCageGeo} material={m.sfpCage} />
            <mesh position={[0, 0, 0.007]} geometry={sfpCavGeo} material={m.portCavity} />
          </group>
        ))}
        {intakeXs.map((ix) => (
          <mesh key={ix} position={[ix, 0, 0.818]} rotation={[0, 0, 0.25]} geometry={intakeGeo} material={m.louverSlot} />
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-SW-01") {
    const cols = Array.from({ length: 12 }, (_, i) => -1.35 + i * 0.2);
    const swShieldGeo = pool.box(0.16, 0.13, 0.014);
    const swCavGeo = pool.box(0.12, 0.09, 0.012);
    const swLedGeo = pool.box(0.025, 0.015, 0.006);
    const swSfpCageGeo = pool.box(0.2, 0.22, 0.018);
    const swSfpCavGeo = pool.box(0.15, 0.16, 0.014);
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} pool={pool} />
        <StatusLed position={[-1.7, 0.1, 0.822]} status={status} reducedMotion={reducedMotion} pool={pool} />
        {cols.map((cx, ci) =>
          ([-0.09, 0.09] as const).map((cy) => (
            <group key={`${cx}-${cy}`} position={[cx, cy, 0.818]}>
              <mesh geometry={swShieldGeo} material={m.portShield} />
              <mesh position={[0, 0, 0.005]} geometry={swCavGeo} material={m.portCavity} />
              {isOnline && ci % 2 === 0 && (
                <mesh position={[0.045, 0.045, 0.01]} geometry={swLedGeo}>
                  <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1.6} />
                </mesh>
              )}
            </group>
          )),
        )}
        {([1.15, 1.4, 1.65] as const).map((sx) => (
          <group key={sx} position={[sx, 0, 0.818]}>
            <mesh geometry={swSfpCageGeo} material={m.sfpCage} />
            <mesh position={[0, 0, 0.006]} geometry={swSfpCavGeo} material={m.portCavity} />
          </group>
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-FW-01") {
    const fwShieldGeo = pool.box(0.22, 0.22, 0.018);
    const fwCavGeo = pool.box(0.17, 0.15, 0.014);
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} pool={pool} accentViolet />
        {/* Sculpted Security Shield Bezel */}
        <mesh position={[-1.05, 0, 0.822]} geometry={pool.box(1.35, 0.36, 0.024)} material={m.smokedGlass} />
        <mesh position={[-1.05, 0, 0.838]} geometry={pool.box(0.92, 0.032, 0.01)} material={m.accentBlue} />
        <StatusLed position={[-1.58, 0.08, 0.84]} status={status} reducedMotion={reducedMotion} pool={pool} />
        {/* HA Sync + Dedicated Inspection Ports */}
        {([0.1, 0.42, 0.74, 1.06, 1.38] as const).map((px) => (
          <group key={px} position={[px, -0.01, 0.818]}>
            <mesh geometry={fwShieldGeo} material={m.portShield} />
            <mesh position={[0, 0, 0.007]} geometry={fwCavGeo} material={m.portCavity} />
          </group>
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-RACK-01") {
    const blades = [-0.72, -0.44, -0.16, 0.12, 0.4, 0.68];
    const bladeFaceGeo = pool.box(1.14, 0.2, 0.1);
    const bladeLouverGeo = pool.box(0.68, 0.06, 0.01);
    return (
      <group ref={rootRef} position={[0, 0.1, 0]}>
        <mesh geometry={pool.box(1.38, 2.05, 1.24)} material={m.obsidianMetal} castShadow receiveShadow />
        <mesh position={[0, 0, 0.625]} geometry={pool.box(1.22, 1.92, 0.02)} material={m.smokedGlass} />
        {blades.map((by, bi) => (
          <group key={by} position={[0, by, 0.56]}>
            <mesh geometry={bladeFaceGeo} material={m.brushedTitanium} />
            <StatusLed
              position={[-0.46, 0, 0.06]}
              status={bi === 0 || isOnline ? status : "OFFLINE"}
              reducedMotion={reducedMotion}
              radius={0.02}
              pool={pool}
            />
            <mesh position={[0.15, 0, 0.056]} geometry={bladeLouverGeo} material={m.louverSlot} />
          </group>
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-SRV-01") {
    const bays = Array.from({ length: 8 }, (_, i) => -1.4 + i * 0.36);
    const bayGeo = pool.box(0.31, 0.34, 0.024);
    const bayLouverGeo = pool.box(0.24, 0.18, 0.008);
    const bayLatchGeo = pool.box(0.045, 0.09, 0.012);
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} pool={pool} />
        {bays.map((bx) => (
          <group key={bx} position={[bx, -0.01, 0.818]}>
            <mesh geometry={bayGeo} material={m.graphiteMetal} />
            <mesh position={[0, 0, 0.014]} geometry={bayLouverGeo} material={m.louverSlot} />
            <mesh position={[0.11, -0.1, 0.016]} geometry={bayLatchGeo} material={m.portShield} />
          </group>
        ))}
        <StatusLed position={[1.64, 0.08, 0.824]} status={status} reducedMotion={reducedMotion} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-AP-01") {
    return (
      <group ref={rootRef} position={[0, 0.05, 0]}>
        <mesh geometry={pool.cylinder(1.25, 1.32, 0.24, 48)} material={m.anodizedAluminium} castShadow receiveShadow />
        <mesh position={[0, 0.125, 0]} geometry={pool.cylinder(1.05, 1.15, 0.04, 48)} material={m.brushedTitanium} />
        <mesh position={[0, 0.15, 0]} rotation={[Math.PI / 2, 0, 0]} geometry={pool.torus(0.52, 0.035, 16, 48)} material={m.smokedGlass} />
        <StatusLed position={[0, 0.16, 0]} status={status} reducedMotion={reducedMotion} radius={0.08} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-WS-01") {
    const fins = Array.from({ length: 7 }, (_, i) => -0.36 + i * 0.12);
    const finGeo = pool.box(0.045, 1.45, 0.018);
    return (
      <group ref={rootRef} position={[0, 0.1, 0]}>
        <mesh geometry={pool.box(1.05, 1.95, 1.75)} material={m.obsidianMetal} castShadow receiveShadow />
        <mesh position={[0, 0, 0.885]} geometry={pool.box(0.98, 1.88, 0.04)} material={m.brushedTitanium} />
        {fins.map((fx) => (
          <mesh key={fx} position={[fx, -0.1, 0.91]} geometry={finGeo} material={m.louverSlot} />
        ))}
        <mesh position={[0.535, 0, 0]} geometry={pool.box(0.02, 1.55, 1.35)} material={m.smokedGlass} />
        <StatusLed position={[0, 0.78, 0.915]} status={status} reducedMotion={reducedMotion} radius={0.035} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-LAP-01") {
    return (
      <group ref={rootRef} position={[0, -0.12, 0.15]}>
        {/* CNC Unibody Base */}
        <mesh geometry={pool.box(2.35, 0.08, 1.6)} material={m.anodizedAluminium} castShadow receiveShadow />
        <mesh position={[0, 0.045, -0.08]} geometry={pool.box(1.95, 0.015, 0.82)} material={m.mattePolymer} />
        {/* Display Lid */}
        <group position={[0, 0.76, -0.84]} rotation={[-0.22, 0, 0]}>
          <mesh geometry={pool.box(2.34, 1.52, 0.05)} material={m.brushedTitanium} castShadow />
          <mesh position={[0, 0, 0.028]} geometry={pool.box(2.22, 1.4, 0.012)} material={m.smokedGlass} />
          <mesh position={[0, -0.58, 0.036]} geometry={pool.box(0.6, 0.02, 0.008)} material={m.accentBlue} />
        </group>
        <StatusLed position={[0.98, 0.05, 0.65]} status={status} reducedMotion={reducedMotion} radius={0.022} pool={pool} />
      </group>
    );
  }

  // NP-3D-IOT-01 — Industrial IoT Edge Endpoint
  const fins = Array.from({ length: 8 }, (_, i) => -0.68 + i * 0.195);
  const iotFinGeo = pool.box(0.06, 0.08, 1.12);
  const antennaShaftGeo = pool.cylinder(0.04, 0.055, 1.05, 16);
  const antennaCollarGeo = pool.cylinder(0.065, 0.065, 0.1, 12);
  return (
    <group ref={rootRef} position={[0, 0.02, 0]}>
      <mesh geometry={pool.box(1.75, 0.65, 1.15)} material={m.graphiteMetal} castShadow receiveShadow />
      {fins.map((fx) => (
        <mesh key={fx} position={[fx, 0.34, 0]} geometry={iotFinGeo} material={m.anodizedAluminium} />
      ))}
      {/* Dual Articulated SMA Antennas */}
      {([-0.55, 0.55] as const).map((ax) => (
        <group key={ax} position={[ax, 0.75, -0.35]}>
          <mesh geometry={antennaShaftGeo} material={m.mattePolymer} />
          <mesh position={[0, -0.52, 0]} geometry={antennaCollarGeo} material={m.sfpCage} />
        </group>
      ))}
      <mesh position={[0, 0, 0.585]} geometry={pool.box(1.64, 0.54, 0.03)} material={m.brushedTitanium} />
      <mesh position={[-0.35, -0.02, 0.605]} geometry={pool.box(0.24, 0.22, 0.02)} material={m.portShield} />
      <mesh position={[-0.35, -0.02, 0.614]} geometry={pool.box(0.18, 0.15, 0.014)} material={m.portCavity} />
      <StatusLed position={[0.45, 0.05, 0.608]} status={status} reducedMotion={reducedMotion} radius={0.038} pool={pool} />
    </group>
  );
}

/**
 * Lightweight Mobile-LOD Procedural Hardware Tier (ADR-034 / NP-P64-05 §3).
 * Preserves unmistakable manufactured silhouette across all 11 models using
 * 4-6 shared-pool primitives + 1 shared unit-sphere status diode (<= 220 triangles per model).
 */
const MobileLodHardwareMesh = React.forwardRef<
  THREE.Group,
  {
    assetId: HardwareAssetId;
    status: HardwareVisualState;
    m: NetPhantomPbrMaterials;
    pool: HardwareGeometryPool;
    reducedMotion: boolean;
  }
>(function MobileLodHardwareMesh({ assetId, status, m, pool, reducedMotion }, ref) {
  if (assetId === "NP-3D-AP-01") {
    return (
      <group ref={ref} position={[0, 0.04, 0]}>
        <mesh geometry={pool.cylinder(0.82, 0.86, 0.18, 16)} material={m.anodizedAluminium} />
        <mesh position={[0, 0.095, 0]} geometry={pool.cylinder(0.48, 0.52, 0.02, 16)} material={m.smokedGlass} />
        <StatusLed position={[0, 0.115, 0]} status={status} reducedMotion={reducedMotion} radius={0.04} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-RACK-01") {
    return (
      <group ref={ref} position={[0, 0.12, 0]}>
        <mesh geometry={pool.box(1.4, 2.35, 1.3)} material={m.obsidianMetal} />
        <mesh position={[0, 0, 0.66]} geometry={pool.box(1.22, 2.15, 0.03)} material={m.smokedGlass} />
        <StatusLed position={[-0.42, 0.82, 0.69]} status={status} reducedMotion={reducedMotion} radius={0.032} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-WS-01") {
    return (
      <group ref={ref} position={[0, 0.08, 0]}>
        <mesh geometry={pool.box(0.92, 1.75, 1.55)} material={m.anodizedAluminium} />
        <mesh position={[0, 0, 0.79]} geometry={pool.box(0.16, 1.48, 0.03)} material={m.smokedGlass} />
        <StatusLed position={[0, 0.58, 0.82]} status={status} reducedMotion={reducedMotion} radius={0.03} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-LAP-01") {
    return (
      <group ref={ref} position={[0, -0.1, 0]}>
        <mesh geometry={pool.box(2.25, 0.07, 1.55)} material={m.anodizedAluminium} />
        <group position={[0, 0.72, -0.78]} rotation={[-0.22, 0, 0]}>
          <mesh geometry={pool.box(2.22, 1.42, 0.05)} material={m.brushedTitanium} />
          <mesh position={[0, 0, 0.03]} geometry={pool.box(2.1, 1.3, 0.01)} material={m.smokedGlass} />
        </group>
        <StatusLed position={[0.9, 0.05, 0.6]} status={status} reducedMotion={reducedMotion} radius={0.025} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-IOT-01") {
    const antennaGeo = pool.cylinder(0.04, 0.05, 0.95, 8);
    return (
      <group ref={ref} position={[0, 0.02, 0]}>
        <mesh geometry={pool.box(1.65, 0.62, 1.1)} material={m.graphiteMetal} />
        <mesh position={[-0.5, 0.72, -0.3]} geometry={antennaGeo} material={m.mattePolymer} />
        <mesh position={[0.5, 0.72, -0.3]} geometry={antennaGeo} material={m.mattePolymer} />
        <mesh position={[0, 0, 0.56]} geometry={pool.box(1.54, 0.5, 0.03)} material={m.brushedTitanium} />
        <StatusLed position={[0.42, 0.05, 0.59]} status={status} reducedMotion={reducedMotion} radius={0.035} pool={pool} />
      </group>
    );
  }

  if (assetId === "NP-3D-CGW-01") {
    const bladeGeo = pool.box(2.85, 0.32, 1.8);
    return (
      <group ref={ref} position={[0, 0.06, 0]}>
        <mesh position={[0, -0.22, 0]} geometry={bladeGeo} material={m.obsidianMetal} />
        <mesh position={[0, 0.24, 0]} geometry={bladeGeo} material={m.obsidianMetal} />
        <mesh position={[0, 0.01, 0.91]} geometry={pool.box(2.6, 0.14, 0.04)} material={m.smokedGlass} />
        <mesh position={[0, 0.01, 0.94]} geometry={pool.box(2.1, 0.022, 0.012)} material={m.accentBlue} />
        <StatusLed position={[-1.08, -0.22, 0.92]} status={status} reducedMotion={reducedMotion} radius={0.03} pool={pool} />
      </group>
    );
  }

  // 1U Rack Appliances (NP-3D-GW-01, NP-3D-RTR-01, NP-3D-SW-01, NP-3D-FW-01, NP-3D-SRV-01)
  // Compact 4-draw-call silhouette (chassis + brushed titanium faceplate + full-width smoked-glass bezel + StatusLed)
  return (
    <group ref={ref} position={[0, 0.04, 0]}>
      <mesh geometry={pool.box(3.72, 0.54, 1.52)} material={m.obsidianMetal} />
      <mesh position={[0, 0, 0.77]} geometry={pool.box(3.56, 0.44, 0.03)} material={m.brushedTitanium} />
      <mesh position={[0.12, 0, 0.79]} geometry={pool.box(3.16, 0.24, 0.02)} material={m.smokedGlass} />
      <StatusLed position={[-1.44, 0.04, 0.81]} status={status} reducedMotion={reducedMotion} radius={0.028} pool={pool} />
    </group>
  );
});

export default function SpatialHardwareScene({
  assetId,
  status,
  cameraPreset = "overview",
  lightingPreset = "hardware_studio",
  detailLevel = "high",
  dpr,
  frameloop = "always",
  reducedMotion,
  onContextLost,
  onRendererCreated,
}: SpatialHardwareSceneProps) {
  const mountedRef = React.useRef(true);
  const rig = LIGHTING_PRESETS[lightingPreset];
  const materials = React.useMemo(() => createNetPhantomMaterials(lightingPreset), [lightingPreset]);
  const geometryPool = React.useMemo(() => createHardwareGeometryPool(), []);
  const isMobileLod = detailLevel === "mobile-lod";
  const resolvedDpr: [number, number] = dpr ?? (isMobileLod ? [1, 1.25] : [1, 2]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    return () => {
      materials.dispose();
    };
  }, [materials]);

  React.useEffect(() => {
    return () => {
      geometryPool.dispose();
    };
  }, [geometryPool]);

  return (
    <Canvas
      dpr={resolvedDpr}
      shadows={!isMobileLod}
      frameloop={frameloop}
      camera={{ position: [3.25, 1.5, 3.65], fov: 32, near: 0.1, far: 50 }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: rig.exposure,
      }}
      onCreated={({ gl, scene }) => {
        onRendererCreated?.(gl, scene);
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          if (!mountedRef.current) return;
          e.preventDefault();
          onContextLost?.();
        });
      }}
      aria-hidden="true"
    >
      <ambientLight intensity={rig.ambientIntensity} />
      <directionalLight
        position={rig.keyPos}
        intensity={rig.keyIntensity}
        color={rig.keyColor}
        castShadow={!isMobileLod}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={rig.rimPos} intensity={rig.rimIntensity} color={rig.rimColor} />
      <pointLight position={rig.accentPos} intensity={rig.accentIntensity} color={rig.accentColor} />

      <Environment resolution={isMobileLod ? 128 : 256}>
        <Lightformer
          form="rect"
          intensity={2.6}
          color={rig.keyColor}
          scale={[8, 2.4, 1]}
          position={[0, 5, 2]}
          rotation={[Math.PI / 2.2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.7}
          color={rig.rimColor}
          scale={[6, 1.5, 1]}
          position={[-5, 1.5, 1]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.3}
          color={rig.accentColor}
          scale={[5, 1.5, 1]}
          position={[5, 1.2, -1]}
          rotation={[0, -Math.PI / 2, 0]}
        />
      </Environment>

      <HardwareGeometryPoolContext.Provider value={geometryPool}>
        <HardwareModelMesh
          assetId={assetId}
          status={status}
          m={materials}
          reducedMotion={reducedMotion}
          detailLevel={detailLevel}
          geometryPool={geometryPool}
        />
      </HardwareGeometryPoolContext.Provider>

      {isMobileLod ? (
        /* Baked radial floor contact disc (zero realtime shadow-map pass on mobile) */
        <mesh position={[0, -0.36, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[2.4, 24]} />
          <meshBasicMaterial color="#020617" transparent opacity={0.42} depthWrite={false} />
        </mesh>
      ) : (
        <ContactShadows
          position={[0, -0.36, 0]}
          opacity={rig.shadowOpacity}
          scale={7.8}
          blur={rig.shadowBlur}
          far={2.5}
          color="#020617"
        />
      )}

      <CameraController preset={cameraPreset} reducedMotion={reducedMotion} />

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        enableDamping={!reducedMotion}
        dampingFactor={0.07}
        minPolarAngle={Math.PI / 3.4}
        maxPolarAngle={Math.PI / 2.02}
        minAzimuthAngle={-Math.PI / 2.6}
        maxAzimuthAngle={Math.PI / 2.6}
      />
    </Canvas>
  );
}
