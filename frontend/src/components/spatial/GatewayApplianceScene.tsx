import * as React from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";

export type HardwareViewPreset = "overview" | "wan" | "lan" | "security";
export type HardwareVisualTheme = "default" | "cinematic" | "liquid_glass" | "cyber_infra";
export type HardwareVisualState =
  | "ONLINE"
  | "DEGRADED"
  | "PENDING"
  | "OFFLINE"
  | "REVOKED"
  | "NO_ACTIVE_AGENT";

interface GatewayApplianceSceneProps {
  status: HardwareVisualState;
  viewPreset: HardwareViewPreset;
  visualTheme?: HardwareVisualTheme;
  reducedMotion: boolean;
  onContextLost?: () => void;
}

const CAMERA_PRESETS: Record<
  HardwareViewPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [3.2, 1.55, 3.65], target: [0, 0.02, 0] },
  wan: { pos: [-1.75, 0.42, 2.35], target: [-1.15, 0.02, 0.72] },
  lan: { pos: [0.55, 0.36, 2.3], target: [0.35, 0.02, 0.72] },
  security: { pos: [2.25, 0.45, 2.25], target: [1.35, 0.02, 0.72] },
};

function ledColorForStatus(status: HardwareVisualState): {
  color: string;
  emissive: string;
  intensity: number;
  pulse: boolean;
} {
  switch (status) {
    case "ONLINE":
      return { color: "#10b981", emissive: "#10b981", intensity: 2.1, pulse: true };
    case "DEGRADED":
    case "PENDING":
      return { color: "#f59e0b", emissive: "#f59e0b", intensity: 1.5, pulse: false };
    case "REVOKED":
      return { color: "#ef4444", emissive: "#ef4444", intensity: 1.6, pulse: false };
    default:
      return { color: "#334155", emissive: "#0f172a", intensity: 0.15, pulse: false };
  }
}

function CameraRig({
  viewPreset,
  reducedMotion,
}: {
  viewPreset: HardwareViewPreset;
  reducedMotion: boolean;
}) {
  const { camera } = useThree();
  const targetVec = React.useMemo(() => new THREE.Vector3(), []);
  const posVec = React.useMemo(() => new THREE.Vector3(), []);

  useFrame((_state, delta) => {
    const preset = CAMERA_PRESETS[viewPreset];
    posVec.set(...preset.pos);
    targetVec.set(...preset.target);
    if (reducedMotion) {
      camera.position.copy(posVec);
      camera.lookAt(targetVec);
      return;
    }
    const lambda = 4.5;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, posVec.x, lambda, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, posVec.y, lambda, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, posVec.z, lambda, delta);
    camera.lookAt(targetVec);
  });

  return null;
}

function EnterpriseGatewayMesh({
  status,
  visualTheme,
  reducedMotion,
}: {
  status: HardwareVisualState;
  visualTheme: HardwareVisualTheme;
  reducedMotion: boolean;
}) {
  const rootRef = React.useRef<THREE.Group>(null);
  const ledMatRef = React.useRef<THREE.MeshStandardMaterial>(null);
  const ledCfg = ledColorForStatus(status);

  // Reusable shared PBR materials calibrated per visual concept
  const materials = React.useMemo(() => {
    const isLiquid = visualTheme === "liquid_glass";
    const isCinematic = visualTheme === "cinematic";
    const isCyber = visualTheme === "cyber_infra";
    return {
      chassis: new THREE.MeshStandardMaterial({
        color: isLiquid ? "#1e2636" : isCinematic ? "#0c1018" : "#111622",
        metalness: isLiquid ? 0.84 : 0.74,
        roughness: isLiquid ? 0.24 : isCinematic ? 0.3 : 0.34,
      }),
      topPlate: new THREE.MeshStandardMaterial({
        color: isLiquid ? "#273247" : isCinematic ? "#121824" : "#151b29",
        metalness: isLiquid ? 0.88 : 0.78,
        roughness: isLiquid ? 0.2 : 0.28,
      }),
      faceplate: new THREE.MeshStandardMaterial({
        color: isLiquid ? "#334155" : isCinematic ? "#171e2d" : "#1c2333",
        metalness: isLiquid ? 0.92 : 0.86,
        roughness: isLiquid ? 0.18 : 0.24,
      }),
      rackEar: new THREE.MeshStandardMaterial({
        color: isLiquid ? "#3f4f66" : "#222b3e",
        metalness: 0.88,
        roughness: 0.22,
      }),
      portCavity: new THREE.MeshStandardMaterial({
        color: "#07090e",
        metalness: 0.2,
        roughness: 0.85,
      }),
      portShield: new THREE.MeshStandardMaterial({
        color: isLiquid ? "#94a3b8" : "#64748b",
        metalness: 0.94,
        roughness: 0.2,
      }),
      sfpCage: new THREE.MeshStandardMaterial({
        color: isLiquid ? "#cbd5e1" : "#94a3b8",
        metalness: 0.94,
        roughness: 0.18,
      }),
      accentBlue: new THREE.MeshStandardMaterial({
        color: isCyber ? "#8b5cf6" : "#3b82f6",
        emissive: isCyber ? "#7c3aed" : "#2563eb",
        emissiveIntensity: isLiquid ? 0.45 : isCyber ? 0.95 : 0.65,
        metalness: 0.5,
        roughness: 0.25,
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: "#090b10",
        metalness: 0.05,
        roughness: 0.92,
      }),
      glassBezel: new THREE.MeshPhysicalMaterial({
        color: isLiquid ? "#1e293b" : "#0b1120",
        metalness: 0.1,
        roughness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: isLiquid ? 0.68 : 0.78,
      }),
      louverSlot: new THREE.MeshStandardMaterial({
        color: "#06080d",
        metalness: 0.1,
        roughness: 0.9,
      }),
    };
  }, [visualTheme]);

  // Dispose GPU materials cleanly on unmount
  React.useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (rootRef.current && !reducedMotion) {
      rootRef.current.position.y = Math.sin(t * 0.9) * 0.022;
      rootRef.current.rotation.y = Math.sin(t * 0.35) * 0.045;
    }
    if (ledMatRef.current) {
      if (ledCfg.pulse && !reducedMotion) {
        ledMatRef.current.emissiveIntensity =
          ledCfg.intensity * (0.78 + 0.22 * Math.sin(t * 2.6));
      } else {
        ledMatRef.current.emissiveIntensity = ledCfg.intensity;
      }
    }
  });

  // 8 RJ45 ports: 2 WAN (left) + 6 LAN (center)
  const rj45Positions = [-1.22, -0.92, -0.44, -0.18, 0.08, 0.34, 0.6, 0.86];
  // 14 machined top heatsink louvers
  const louverXs = Array.from({ length: 14 }, (_, i) => -1.55 + i * 0.24);

  return (
    <group ref={rootRef} position={[0, 0.04, 0]}>
      {/* Main 1U Matte Obsidian Chassis */}
      <mesh material={materials.chassis} castShadow receiveShadow>
        <boxGeometry args={[3.8, 0.56, 1.56]} />
      </mesh>

      {/* Recessed Chamfered Top Cover Plate */}
      <mesh position={[0, 0.295, -0.02]} material={materials.topPlate} castShadow>
        <boxGeometry args={[3.68, 0.04, 1.44]} />
      </mesh>

      {/* Machined Heatsink Ventilation Louvers */}
      {louverXs.map((lx) => (
        <mesh key={lx} position={[lx, 0.318, -0.25]} material={materials.louverSlot}>
          <boxGeometry args={[0.09, 0.008, 0.72]} />
        </mesh>
      ))}

      {/* Brushed Titanium Front Faceplate */}
      <mesh position={[0, 0, 0.79]} material={materials.faceplate} castShadow>
        <boxGeometry args={[3.82, 0.54, 0.05]} />
      </mesh>

      {/* Subtle Precision Electric-Blue Top Bezel Accent Strip */}
      <mesh position={[0, 0.255, 0.818]} material={materials.accentBlue}>
        <boxGeometry args={[3.62, 0.016, 0.012]} />
      </mesh>

      {/* Left & Right 1U Rack-Mount Ears + Machined Bolts */}
      {([-1.98, 1.98] as const).map((earX) => (
        <group key={earX} position={[earX, 0, 0.74]}>
          <mesh material={materials.rackEar} castShadow>
            <boxGeometry args={[0.16, 0.54, 0.1]} />
          </mesh>
          {([-0.16, 0.16] as const).map((boltY) => (
            <mesh
              key={boltY}
              position={[0, boltY, 0.056]}
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.portShield}
            >
              <cylinderGeometry args={[0.026, 0.026, 0.018, 6]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Left Brand / Status Telemetry Glass Bezel */}
      <group position={[-1.62, 0, 0.816]}>
        <mesh material={materials.glassBezel}>
          <boxGeometry args={[0.38, 0.34, 0.018]} />
        </mesh>
        {/* Primary System Health LED */}
        <mesh position={[-0.08, 0.06, 0.012]}>
          <sphereGeometry args={[0.024, 16, 16]} />
          <meshStandardMaterial
            ref={ledMatRef}
            color={ledCfg.color}
            emissive={ledCfg.emissive}
            emissiveIntensity={ledCfg.intensity}
            roughness={0.2}
          />
        </mesh>
        {/* Secondary Static Power / Encryption Bar */}
        <mesh position={[0.04, -0.06, 0.011]} material={materials.accentBlue}>
          <boxGeometry args={[0.2, 0.024, 0.008]} />
        </mesh>
      </group>

      {/* 8 Recessed RJ45 Ethernet Ports (2 WAN + 6 LAN) */}
      {rj45Positions.map((px, idx) => {
        const isWan = idx < 2;
        const portActive = status === "ONLINE" && (isWan || idx < 5);
        return (
          <group key={px} position={[px, -0.02, 0.816]}>
            {/* Brushed Metal Shield Frame */}
            <mesh material={materials.portShield}>
              <boxGeometry args={[0.21, 0.21, 0.016]} />
            </mesh>
            {/* Recessed Dark Port Cavity */}
            <mesh position={[0, -0.01, 0.006]} material={materials.portCavity}>
              <boxGeometry args={[0.165, 0.145, 0.014]} />
            </mesh>
            {/* Restrained Port Link LED */}
            <mesh position={[0.062, 0.072, 0.012]}>
              <boxGeometry args={[0.032, 0.02, 0.008]} />
              <meshStandardMaterial
                color={portActive ? (isWan ? "#3b82f6" : "#10b981") : "#1e293b"}
                emissive={portActive ? (isWan ? "#3b82f6" : "#10b981") : "#0f172a"}
                emissiveIntensity={portActive ? 1.8 : 0.1}
              />
            </mesh>
          </group>
        );
      })}

      {/* Right Security / SFP+ Fiber Uplink Module */}
      <group position={[1.44, -0.01, 0.816]}>
        <mesh material={materials.glassBezel}>
          <boxGeometry args={[0.62, 0.34, 0.016]} />
        </mesh>
        {([-0.14, 0.14] as const).map((sx) => (
          <group key={sx} position={[sx, 0, 0.01]}>
            <mesh material={materials.sfpCage}>
              <boxGeometry args={[0.22, 0.18, 0.018]} />
            </mesh>
            <mesh position={[0, 0, 0.006]} material={materials.portCavity}>
              <boxGeometry args={[0.17, 0.12, 0.014]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Four Matte Rubber Isolation Feet */}
      {(
        [
          [-1.55, -0.3, 0.52],
          [1.55, -0.3, 0.52],
          [-1.55, -0.3, -0.52],
          [1.55, -0.3, -0.52],
        ] as const
      ).map(([fx, fy, fz]) => (
        <mesh key={`${fx}-${fz}`} position={[fx, fy, fz]} material={materials.rubber}>
          <cylinderGeometry args={[0.13, 0.14, 0.05, 18]} />
        </mesh>
      ))}
    </group>
  );
}

export default function GatewayApplianceScene({
  status,
  viewPreset,
  visualTheme = "default",
  reducedMotion,
  onContextLost,
}: GatewayApplianceSceneProps) {
  const isLiquid = visualTheme === "liquid_glass";
  const isCinematic = visualTheme === "cinematic";
  const isCyber = visualTheme === "cyber_infra";
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  return (
    <Canvas
      dpr={[1, 2]}
      shadows
      camera={{ position: [3.2, 1.55, 3.65], fov: 32, near: 0.1, far: 50 }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: isLiquid ? 1.18 : isCinematic ? 1.12 : 1.05,
      }}
      onCreated={({ gl }) => {
        const canvas = gl.domElement;
        canvas.addEventListener("webglcontextlost", (e) => {
          if (!mountedRef.current) return;
          e.preventDefault();
          onContextLost?.();
        });
      }}
      aria-hidden="true"
    >
      {/* Controlled Concept-Calibrated Studio Lighting — Zero External HDRI CDN */}
      <ambientLight intensity={isLiquid ? 0.62 : isCinematic ? 0.24 : 0.34} />
      <directionalLight
        position={isCinematic ? [2.5, 7.0, 4.2] : [4.5, 6.0, 5.0]}
        intensity={isCinematic ? 2.1 : isLiquid ? 1.8 : 1.5}
        color={isLiquid ? "#ffffff" : "#f8fafc"}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <directionalLight
        position={[-4.5, 2.5, -2.5]}
        intensity={isCyber ? 1.35 : isCinematic ? 1.05 : 0.8}
        color={isCyber ? "#3b82f6" : isLiquid ? "#cbd5e1" : "#60a5fa"}
      />
      <pointLight
        position={[2.4, 0.9, 2.2]}
        intensity={isCyber ? 1.15 : isCinematic ? 0.55 : 0.4}
        color={isCyber ? "#8b5cf6" : isLiquid ? "#93c5fd" : "#8b5cf6"}
      />

      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={isLiquid ? 3.0 : isCinematic ? 2.6 : 2.2}
          color={isLiquid ? "#f8fafc" : "#e2e8f0"}
          scale={[8, 2.4, 1]}
          position={[0, 5, 2]}
          rotation={[Math.PI / 2.2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={isCyber ? 2.1 : 1.4}
          color={isLiquid ? "#e0f2fe" : "#3b82f6"}
          scale={[6, 1.5, 1]}
          position={[-5, 1.5, 1]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={isCyber ? 1.8 : 0.9}
          color={isCyber ? "#a855f7" : isLiquid ? "#e2e8f0" : "#8b5cf6"}
          scale={[5, 1.5, 1]}
          position={[5, 1.2, -1]}
          rotation={[0, -Math.PI / 2, 0]}
        />
      </Environment>

      <EnterpriseGatewayMesh
        status={status}
        visualTheme={visualTheme}
        reducedMotion={reducedMotion}
      />

      <ContactShadows
        position={[0, -0.34, 0]}
        opacity={isCinematic ? 0.72 : isLiquid ? 0.36 : 0.58}
        scale={7.5}
        blur={isLiquid ? 2.8 : 2.0}
        far={2.2}
        color="#020617"
      />

      <CameraRig viewPreset={viewPreset} reducedMotion={reducedMotion} />

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        enableDamping={!reducedMotion}
        dampingFactor={0.07}
        minPolarAngle={Math.PI / 3.4}
        maxPolarAngle={Math.PI / 2.05}
        minAzimuthAngle={-Math.PI / 3}
        maxAzimuthAngle={Math.PI / 3}
      />
    </Canvas>
  );
}
