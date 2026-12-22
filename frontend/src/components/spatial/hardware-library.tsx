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

export type SpatialCameraPreset = "overview" | "wan" | "lan" | "security";

interface SpatialHardwareSceneProps {
  assetId: HardwareAssetId;
  status: HardwareVisualState;
  cameraPreset?: SpatialCameraPreset;
  lightingPreset?: LightingPresetId;
  reducedMotion: boolean;
  onContextLost?: () => void;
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
}: {
  position: [number, number, number];
  status: HardwareVisualState;
  reducedMotion: boolean;
  radius?: number;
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
    <mesh position={position}>
      <sphereGeometry args={[radius, 14, 14]} />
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
  accentViolet = false,
}: {
  m: NetPhantomPbrMaterials;
  accentViolet?: boolean;
}) {
  const louverXs = Array.from({ length: 14 }, (_, i) => -1.55 + i * 0.24);
  return (
    <>
      <mesh material={m.obsidianMetal} castShadow receiveShadow>
        <boxGeometry args={[3.8, 0.56, 1.56]} />
      </mesh>
      <mesh position={[0, 0.295, -0.02]} material={m.graphiteMetal} castShadow>
        <boxGeometry args={[3.68, 0.04, 1.44]} />
      </mesh>
      {louverXs.map((lx) => (
        <mesh key={lx} position={[lx, 0.318, -0.24]} material={m.louverSlot}>
          <boxGeometry args={[0.09, 0.008, 0.72]} />
        </mesh>
      ))}
      <mesh position={[0, 0, 0.79]} material={m.brushedTitanium} castShadow>
        <boxGeometry args={[3.82, 0.54, 0.05]} />
      </mesh>
      <mesh position={[0, 0.255, 0.818]} material={accentViolet ? m.accentViolet : m.accentBlue}>
        <boxGeometry args={[3.62, 0.016, 0.012]} />
      </mesh>
      {([-1.98, 1.98] as const).map((earX) => (
        <group key={earX} position={[earX, 0, 0.74]}>
          <mesh material={m.anodizedAluminium} castShadow>
            <boxGeometry args={[0.16, 0.54, 0.1]} />
          </mesh>
          {([-0.16, 0.16] as const).map((by) => (
            <mesh
              key={by}
              position={[0, by, 0.056]}
              rotation={[Math.PI / 2, 0, 0]}
              material={m.portShield}
            >
              <cylinderGeometry args={[0.026, 0.026, 0.018, 6]} />
            </mesh>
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
}: {
  assetId: HardwareAssetId;
  status: HardwareVisualState;
  m: NetPhantomPbrMaterials;
  reducedMotion: boolean;
  disableFloat?: boolean;
}) {
  const rootRef = React.useRef<THREE.Group>(null);
  const isOnline = status === "ONLINE";

  useFrame((state) => {
    if (!rootRef.current || reducedMotion || disableFloat) return;
    const t = state.clock.getElapsedTime();
    rootRef.current.position.y = Math.sin(t * 0.85) * 0.02;
    rootRef.current.rotation.y = Math.sin(t * 0.32) * 0.045;
  });

  if (assetId === "NP-3D-GW-01") {
    const rj45 = [-1.22, -0.92, -0.44, -0.18, 0.08, 0.34, 0.6, 0.86];
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} />
        <group position={[-1.62, 0, 0.816]}>
          <mesh material={m.smokedGlass}>
            <boxGeometry args={[0.38, 0.34, 0.018]} />
          </mesh>
          <StatusLed position={[-0.08, 0.06, 0.014]} status={status} reducedMotion={reducedMotion} />
          <mesh position={[0.04, -0.06, 0.011]} material={m.accentBlue}>
            <boxGeometry args={[0.2, 0.024, 0.008]} />
          </mesh>
        </group>
        {rj45.map((px, idx) => {
          const active = isOnline && idx < 5;
          const isWan = idx < 2;
          return (
            <group key={px} position={[px, -0.02, 0.816]}>
              <mesh material={m.portShield}>
                <boxGeometry args={[0.21, 0.21, 0.016]} />
              </mesh>
              <mesh position={[0, -0.01, 0.006]} material={m.portCavity}>
                <boxGeometry args={[0.165, 0.145, 0.014]} />
              </mesh>
              <mesh position={[0.062, 0.072, 0.012]}>
                <boxGeometry args={[0.032, 0.02, 0.008]} />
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
          <mesh material={m.smokedGlass}>
            <boxGeometry args={[0.62, 0.34, 0.016]} />
          </mesh>
          {([-0.14, 0.14] as const).map((sx) => (
            <group key={sx} position={[sx, 0, 0.01]}>
              <mesh material={m.sfpCage}>
                <boxGeometry args={[0.22, 0.18, 0.018]} />
              </mesh>
              <mesh position={[0, 0, 0.006]} material={m.portCavity}>
                <boxGeometry args={[0.17, 0.12, 0.014]} />
              </mesh>
            </group>
          ))}
        </group>
      </group>
    );
  }

  if (assetId === "NP-3D-RTR-01") {
    const sfpXs = [-1.15, -0.78, -0.41, -0.04];
    const intakeXs = [0.55, 0.78, 1.01, 1.24, 1.47];
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} />
        <StatusLed position={[-1.68, 0.08, 0.822]} status={status} reducedMotion={reducedMotion} />
        <StatusLed position={[-1.56, 0.08, 0.822]} status={status} reducedMotion={reducedMotion} />
        {sfpXs.map((sx) => (
          <group key={sx} position={[sx, -0.01, 0.818]}>
            <mesh material={m.sfpCage}>
              <boxGeometry args={[0.28, 0.22, 0.02]} />
            </mesh>
            <mesh position={[0, 0, 0.007]} material={m.portCavity}>
              <boxGeometry args={[0.22, 0.15, 0.016]} />
            </mesh>
          </group>
        ))}
        {intakeXs.map((ix) => (
          <mesh key={ix} position={[ix, 0, 0.818]} rotation={[0, 0, 0.25]} material={m.louverSlot}>
            <boxGeometry args={[0.1, 0.34, 0.015]} />
          </mesh>
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-SW-01") {
    const cols = Array.from({ length: 12 }, (_, i) => -1.35 + i * 0.2);
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} />
        <StatusLed position={[-1.7, 0.1, 0.822]} status={status} reducedMotion={reducedMotion} />
        {cols.map((cx, ci) =>
          ([-0.09, 0.09] as const).map((cy) => (
            <group key={`${cx}-${cy}`} position={[cx, cy, 0.818]}>
              <mesh material={m.portShield}>
                <boxGeometry args={[0.16, 0.13, 0.014]} />
              </mesh>
              <mesh position={[0, 0, 0.005]} material={m.portCavity}>
                <boxGeometry args={[0.12, 0.09, 0.012]} />
              </mesh>
              {isOnline && ci % 2 === 0 && (
                <mesh position={[0.045, 0.045, 0.01]}>
                  <boxGeometry args={[0.025, 0.015, 0.006]} />
                  <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1.6} />
                </mesh>
              )}
            </group>
          )),
        )}
        {([1.15, 1.4, 1.65] as const).map((sx) => (
          <group key={sx} position={[sx, 0, 0.818]}>
            <mesh material={m.sfpCage}>
              <boxGeometry args={[0.2, 0.22, 0.018]} />
            </mesh>
            <mesh position={[0, 0, 0.006]} material={m.portCavity}>
              <boxGeometry args={[0.15, 0.16, 0.014]} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-FW-01") {
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} accentViolet />
        {/* Sculpted Security Shield Bezel */}
        <mesh position={[-1.05, 0, 0.822]} material={m.smokedGlass}>
          <boxGeometry args={[1.35, 0.36, 0.024]} />
        </mesh>
        <mesh position={[-1.05, 0, 0.838]} material={m.accentBlue}>
          <boxGeometry args={[0.92, 0.032, 0.01]} />
        </mesh>
        <StatusLed position={[-1.58, 0.08, 0.84]} status={status} reducedMotion={reducedMotion} />
        {/* HA Sync + Dedicated Inspection Ports */}
        {([0.1, 0.42, 0.74, 1.06, 1.38] as const).map((px) => (
          <group key={px} position={[px, -0.01, 0.818]}>
            <mesh material={m.portShield}>
              <boxGeometry args={[0.22, 0.22, 0.018]} />
            </mesh>
            <mesh position={[0, 0, 0.007]} material={m.portCavity}>
              <boxGeometry args={[0.17, 0.15, 0.014]} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-RACK-01") {
    const blades = [-0.72, -0.44, -0.16, 0.12, 0.4, 0.68];
    return (
      <group ref={rootRef} position={[0, 0.1, 0]}>
        <mesh material={m.obsidianMetal} castShadow receiveShadow>
          <boxGeometry args={[1.38, 2.05, 1.24]} />
        </mesh>
        <mesh position={[0, 0, 0.625]} material={m.smokedGlass}>
          <boxGeometry args={[1.22, 1.92, 0.02]} />
        </mesh>
        {blades.map((by, bi) => (
          <group key={by} position={[0, by, 0.56]}>
            <mesh material={m.brushedTitanium}>
              <boxGeometry args={[1.14, 0.2, 0.1]} />
            </mesh>
            <StatusLed
              position={[-0.46, 0, 0.06]}
              status={bi === 0 || isOnline ? status : "OFFLINE"}
              reducedMotion={reducedMotion}
              radius={0.02}
            />
            <mesh position={[0.15, 0, 0.056]} material={m.louverSlot}>
              <boxGeometry args={[0.68, 0.06, 0.01]} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (assetId === "NP-3D-SRV-01") {
    const bays = Array.from({ length: 8 }, (_, i) => -1.4 + i * 0.36);
    return (
      <group ref={rootRef} position={[0, 0.04, 0]}>
        <RackChassisBase m={m} />
        {bays.map((bx) => (
          <group key={bx} position={[bx, -0.01, 0.818]}>
            <mesh material={m.graphiteMetal}>
              <boxGeometry args={[0.31, 0.34, 0.024]} />
            </mesh>
            <mesh position={[0, 0, 0.014]} material={m.louverSlot}>
              <boxGeometry args={[0.24, 0.18, 0.008]} />
            </mesh>
            <mesh position={[0.11, -0.1, 0.016]} material={m.portShield}>
              <boxGeometry args={[0.045, 0.09, 0.012]} />
            </mesh>
          </group>
        ))}
        <StatusLed position={[1.64, 0.08, 0.824]} status={status} reducedMotion={reducedMotion} />
      </group>
    );
  }

  if (assetId === "NP-3D-AP-01") {
    return (
      <group ref={rootRef} position={[0, 0.05, 0]}>
        <mesh material={m.anodizedAluminium} castShadow receiveShadow>
          <cylinderGeometry args={[1.25, 1.32, 0.24, 48]} />
        </mesh>
        <mesh position={[0, 0.125, 0]} material={m.brushedTitanium}>
          <cylinderGeometry args={[1.05, 1.15, 0.04, 48]} />
        </mesh>
        <mesh position={[0, 0.15, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.smokedGlass}>
          <torusGeometry args={[0.52, 0.035, 16, 48]} />
        </mesh>
        <StatusLed position={[0, 0.16, 0]} status={status} reducedMotion={reducedMotion} radius={0.08} />
      </group>
    );
  }

  if (assetId === "NP-3D-WS-01") {
    const fins = Array.from({ length: 7 }, (_, i) => -0.36 + i * 0.12);
    return (
      <group ref={rootRef} position={[0, 0.1, 0]}>
        <mesh material={m.obsidianMetal} castShadow receiveShadow>
          <boxGeometry args={[1.05, 1.95, 1.75]} />
        </mesh>
        <mesh position={[0, 0, 0.885]} material={m.brushedTitanium}>
          <boxGeometry args={[0.98, 1.88, 0.04]} />
        </mesh>
        {fins.map((fx) => (
          <mesh key={fx} position={[fx, -0.1, 0.91]} material={m.louverSlot}>
            <boxGeometry args={[0.045, 1.45, 0.018]} />
          </mesh>
        ))}
        <mesh position={[0.535, 0, 0]} material={m.smokedGlass}>
          <boxGeometry args={[0.02, 1.55, 1.35]} />
        </mesh>
        <StatusLed position={[0, 0.78, 0.915]} status={status} reducedMotion={reducedMotion} radius={0.035} />
      </group>
    );
  }

  if (assetId === "NP-3D-LAP-01") {
    return (
      <group ref={rootRef} position={[0, -0.12, 0.15]}>
        {/* CNC Unibody Base */}
        <mesh material={m.anodizedAluminium} castShadow receiveShadow>
          <boxGeometry args={[2.35, 0.08, 1.6]} />
        </mesh>
        <mesh position={[0, 0.045, -0.08]} material={m.mattePolymer}>
          <boxGeometry args={[1.95, 0.015, 0.82]} />
        </mesh>
        {/* Display Lid */}
        <group position={[0, 0.76, -0.84]} rotation={[-0.22, 0, 0]}>
          <mesh material={m.brushedTitanium} castShadow>
            <boxGeometry args={[2.34, 1.52, 0.05]} />
          </mesh>
          <mesh position={[0, 0, 0.028]} material={m.smokedGlass}>
            <boxGeometry args={[2.22, 1.4, 0.012]} />
          </mesh>
          <mesh position={[0, -0.58, 0.036]} material={m.accentBlue}>
            <boxGeometry args={[0.6, 0.02, 0.008]} />
          </mesh>
        </group>
        <StatusLed position={[0.98, 0.05, 0.65]} status={status} reducedMotion={reducedMotion} radius={0.022} />
      </group>
    );
  }

  // NP-3D-IOT-01 — Industrial IoT Edge Endpoint
  const fins = Array.from({ length: 8 }, (_, i) => -0.68 + i * 0.195);
  return (
    <group ref={rootRef} position={[0, 0.02, 0]}>
      <mesh material={m.graphiteMetal} castShadow receiveShadow>
        <boxGeometry args={[1.75, 0.65, 1.15]} />
      </mesh>
      {fins.map((fx) => (
        <mesh key={fx} position={[fx, 0.34, 0]} material={m.anodizedAluminium}>
          <boxGeometry args={[0.06, 0.08, 1.12]} />
        </mesh>
      ))}
      {/* Dual Articulated SMA Antennas */}
      {([-0.55, 0.55] as const).map((ax) => (
        <group key={ax} position={[ax, 0.75, -0.35]}>
          <mesh material={m.mattePolymer}>
            <cylinderGeometry args={[0.04, 0.055, 1.05, 16]} />
          </mesh>
          <mesh position={[0, -0.52, 0]} material={m.sfpCage}>
            <cylinderGeometry args={[0.065, 0.065, 0.1, 12]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0, 0.585]} material={m.brushedTitanium}>
        <boxGeometry args={[1.64, 0.54, 0.03]} />
      </mesh>
      <mesh position={[-0.35, -0.02, 0.605]} material={m.portShield}>
        <boxGeometry args={[0.24, 0.22, 0.02]} />
      </mesh>
      <mesh position={[-0.35, -0.02, 0.614]} material={m.portCavity}>
        <boxGeometry args={[0.18, 0.15, 0.014]} />
      </mesh>
      <StatusLed position={[0.45, 0.05, 0.608]} status={status} reducedMotion={reducedMotion} radius={0.038} />
    </group>
  );
}

export default function SpatialHardwareScene({
  assetId,
  status,
  cameraPreset = "overview",
  lightingPreset = "hardware_studio",
  reducedMotion,
  onContextLost,
}: SpatialHardwareSceneProps) {
  const mountedRef = React.useRef(true);
  const rig = LIGHTING_PRESETS[lightingPreset];
  const materials = React.useMemo(() => createNetPhantomMaterials(lightingPreset), [lightingPreset]);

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

  return (
    <Canvas
      dpr={[1, 2]}
      shadows
      camera={{ position: [3.25, 1.5, 3.65], fov: 32, near: 0.1, far: 50 }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: rig.exposure,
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
      <ambientLight intensity={rig.ambientIntensity} />
      <directionalLight
        position={rig.keyPos}
        intensity={rig.keyIntensity}
        color={rig.keyColor}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight position={rig.rimPos} intensity={rig.rimIntensity} color={rig.rimColor} />
      <pointLight position={rig.accentPos} intensity={rig.accentIntensity} color={rig.accentColor} />

      <Environment resolution={256}>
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

      <HardwareModelMesh
        assetId={assetId}
        status={status}
        m={materials}
        reducedMotion={reducedMotion}
      />

      <ContactShadows
        position={[0, -0.36, 0]}
        opacity={rig.shadowOpacity}
        scale={7.8}
        blur={rig.shadowBlur}
        far={2.5}
        color="#020617"
      />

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
