import { Environment, Lightformer } from "@react-three/drei";
import { LIGHTING_PRESETS, type LightingPresetId } from "@/components/spatial/materials";

export interface NetworkLightingRigProps {
  preset?: LightingPresetId;
}

/**
 * Restrained cinematic studio lighting rig for PhantomSim 3D hardware environments.
 * Produces clean specular edge definition on dark obsidian/titanium hardware without
 * neon bloom or cyberpunk glare.
 */
export function NetworkLightingRig({ preset = "hardware_studio" }: NetworkLightingRigProps) {
  const rig = LIGHTING_PRESETS[preset];

  return (
    <>
      <ambientLight intensity={rig.ambientIntensity * 0.92} />
      <directionalLight
        position={[rig.keyPos[0] * 1.8, rig.keyPos[1] * 2.1, rig.keyPos[2] * 1.8]}
        intensity={rig.keyIntensity * 1.05}
        color={rig.keyColor}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={48}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-bias={-0.0005}
      />
      <directionalLight
        position={[rig.rimPos[0] * 2, rig.rimPos[1] * 1.8, rig.rimPos[2] * 2]}
        intensity={rig.rimIntensity * 0.9}
        color={rig.rimColor}
      />
      <pointLight
        position={[0, 6.5, 4.5]}
        intensity={rig.accentIntensity * 0.65}
        color="#8b5cf6"
        distance={28}
        decay={2}
      />

      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={2.4}
          color={rig.keyColor}
          scale={[14, 4, 1]}
          position={[0, 9, 4]}
          rotation={[Math.PI / 2.2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.5}
          color={rig.rimColor}
          scale={[10, 2.2, 1]}
          position={[-9, 3, 2]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.15}
          color="#a78bfa"
          scale={[8, 2.2, 1]}
          position={[9, 2.8, -3]}
          rotation={[0, -Math.PI / 2, 0]}
        />
      </Environment>
    </>
  );
}
