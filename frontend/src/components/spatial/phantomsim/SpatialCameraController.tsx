import * as React from "react";
import * as THREE from "three";
import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import type { ComponentRef } from "react";
import type { SpatialCameraPose } from "./layout";

export interface SpatialCameraControllerProps {
  desiredPose: SpatialCameraPose;
  transitionTrigger: string;
  reducedMotion: boolean;
  orbitEnabled?: boolean;
}

/**
 * Smooth, interruptible camera controller for the 3D PhantomSim workbench.
 * - Transitions smoothly toward the active camera preset when preset/reset/fit changes.
 * - Immediately yields to manual user orbit/pan/zoom interaction so the camera never fights the operator.
 * - Snaps immediately without motion when prefers-reduced-motion is enabled.
 */
export function SpatialCameraController({
  desiredPose,
  transitionTrigger,
  reducedMotion,
  orbitEnabled = true,
}: SpatialCameraControllerProps) {
  const { camera } = useThree();
  const controlsRef = React.useRef<ComponentRef<typeof OrbitControls>>(null);
  const animatingRef = React.useRef<boolean>(true);
  const posGoal = React.useMemo(() => new THREE.Vector3(), []);
  const tgtGoal = React.useMemo(() => new THREE.Vector3(), []);

  React.useEffect(() => {
    posGoal.set(...desiredPose.position);
    tgtGoal.set(...desiredPose.target);
    if (reducedMotion) {
      camera.position.copy(posGoal);
      if (controlsRef.current) {
        controlsRef.current.target.copy(tgtGoal);
        controlsRef.current.update();
      } else {
        camera.lookAt(tgtGoal);
      }
      animatingRef.current = false;
    } else {
      animatingRef.current = true;
    }
  }, [camera, desiredPose, transitionTrigger, reducedMotion, posGoal, tgtGoal]);

  useFrame((_state, delta) => {
    if (!animatingRef.current) return;
    const step = Math.min(1, delta * 5.2);
    camera.position.lerp(posGoal, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(tgtGoal, step);
      controlsRef.current.update();
    } else {
      camera.lookAt(tgtGoal);
    }

    const posDone = camera.position.distanceTo(posGoal) < 0.04;
    const tgtDone = controlsRef.current
      ? controlsRef.current.target.distanceTo(tgtGoal) < 0.04
      : true;
    if (posDone && tgtDone) {
      camera.position.copy(posGoal);
      if (controlsRef.current) {
        controlsRef.current.target.copy(tgtGoal);
        controlsRef.current.update();
      }
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={orbitEnabled}
      enableDamping={!reducedMotion}
      dampingFactor={0.08}
      minDistance={3.2}
      maxDistance={46}
      minPolarAngle={Math.PI / 10}
      maxPolarAngle={Math.PI / 2.08}
      onStart={() => {
        // User grabbed the camera — interrupt preset animation immediately
        animatingRef.current = false;
      }}
    />
  );
}
