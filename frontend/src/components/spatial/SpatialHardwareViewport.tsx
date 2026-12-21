import * as React from "react";
import { cn } from "@/lib/cn";
import { HARDWARE_ASSET_REGISTRY, type HardwareAssetId } from "./hardware-registry";
import type { SpatialCameraPreset } from "./hardware-library";
import type { HardwareVisualState, LightingPresetId } from "./materials";
import { HardwareSchematicFallback } from "./HardwareSchematicFallback";

const LazySpatialHardwareScene = React.lazy(() => import("./hardware-library"));

function detectWebGlSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

class ViewportErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export interface SpatialHardwareViewportProps {
  assetId: HardwareAssetId;
  status: HardwareVisualState;
  label?: string | null;
  cameraPreset?: SpatialCameraPreset;
  lightingPreset?: LightingPresetId;
  className?: string;
  onRenderModeChange?: (mode: "3d" | "static") => void;
}

export function SpatialHardwareViewport({
  assetId,
  status,
  label,
  cameraPreset = "overview",
  lightingPreset,
  className,
  onRenderModeChange,
}: SpatialHardwareViewportProps) {
  const meta = HARDWARE_ASSET_REGISTRY[assetId];
  const resolvedLighting = lightingPreset ?? meta.defaultLighting;

  const [isDesktop, setIsDesktop] = React.useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : false,
  );
  const [reducedMotion, setReducedMotion] = React.useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const [webglOk, setWebglOk] = React.useState<boolean>(() => detectWebGlSupport());
  const [contextLost, setContextLost] = React.useState<boolean>(false);

  React.useEffect(() => {
    setContextLost(false);
  }, [assetId, resolvedLighting]);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mqD = window.matchMedia("(min-width: 768px)");
    const mqM = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onD = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    const onM = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    setIsDesktop(mqD.matches);
    setReducedMotion(mqM.matches);
    setWebglOk(detectWebGlSupport());
    mqD.addEventListener("change", onD);
    mqM.addEventListener("change", onM);
    return () => {
      mqD.removeEventListener("change", onD);
      mqM.removeEventListener("change", onM);
    };
  }, []);

  const canRender3D = isDesktop && webglOk && !contextLost;

  React.useEffect(() => {
    onRenderModeChange?.(canRender3D ? "3d" : "static");
  }, [canRender3D, onRenderModeChange]);

  const fallbackReason = !isDesktop
    ? `${meta.fallbackLabel} · Mobile static mode (<768px)`
    : contextLost
      ? "WebGL context lost — static schematic active"
      : !webglOk
        ? `${meta.fallbackLabel} · Accessible static mode`
        : undefined;

  const fallback = (
    <HardwareSchematicFallback
      assetId={assetId}
      status={status}
      label={label}
      reason={fallbackReason}
    />
  );

  return (
    <div className={cn("relative w-full overflow-hidden", className)}>
      {canRender3D ? (
        <ViewportErrorBoundary fallback={fallback}>
          <React.Suspense fallback={fallback}>
            <div
              role="img"
              aria-label={`Interactive 3D ${meta.name} (${meta.modelCode}) for ${label ?? "host"}, status ${status}`}
              className="h-full w-full cursor-grab active:cursor-grabbing"
            >
              <LazySpatialHardwareScene
                assetId={assetId}
                status={status}
                cameraPreset={cameraPreset}
                lightingPreset={resolvedLighting}
                reducedMotion={reducedMotion}
                onContextLost={() => setContextLost(true)}
              />
            </div>
          </React.Suspense>
        </ViewportErrorBoundary>
      ) : (
        fallback
      )}
    </div>
  );
}
