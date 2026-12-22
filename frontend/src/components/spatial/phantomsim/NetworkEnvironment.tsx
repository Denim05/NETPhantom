import { ContactShadows, Grid } from "@react-three/drei";

export interface NetworkEnvironmentProps {
  radius?: number;
}

/**
 * Dark studio floor, subtle technical grid, soft contact shadows, and distant fog
 * providing spatial depth separation for the 3D hardware workbench.
 */
export function NetworkEnvironment({ radius = 26 }: NetworkEnvironmentProps) {
  return (
    <group>
      <color attach="background" args={["#050810"]} />
      <fog attach="fog" args={["#050810", 24, 58]} />

      {/* Studio floor plane with subtle low-roughness reflection */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[radius * 4, radius * 4]} />
        <meshStandardMaterial color="#070b15" metalness={0.35} roughness={0.78} />
      </mesh>

      {/* Restrained technical architectural grid */}
      <Grid
        position={[0, -0.008, 0]}
        args={[radius * 2.4, radius * 2.4]}
        cellSize={1.5}
        cellThickness={0.5}
        cellColor="#131c2e"
        sectionSize={6}
        sectionThickness={0.9}
        sectionColor="#1f2d47"
        fadeDistance={34}
        fadeStrength={1.6}
        infiniteGrid={false}
      />

      {/* Soft grounded studio shadows */}
      <ContactShadows
        position={[0, -0.004, 0]}
        opacity={0.55}
        scale={radius * 1.4}
        blur={2.2}
        far={4.5}
        resolution={512}
        color="#020617"
      />
    </group>
  );
}
