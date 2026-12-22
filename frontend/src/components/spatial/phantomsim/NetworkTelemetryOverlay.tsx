import { Compass, Focus, Layers, RotateCcw, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { PhantomSimViewMode, SpatialCameraPresetId } from "@/stores/phantomsim-store";

const CAMERA_PRESET_ITEMS: { id: SpatialCameraPresetId; label: string }[] = [
  { id: "OVERVIEW", label: "Overview" },
  { id: "NETWORK_CENTER", label: "Center" },
  { id: "GATEWAY", label: "Gateway" },
  { id: "SECURITY", label: "Security" },
  { id: "SERVER_RACK", label: "Server Rack" },
  { id: "SELECTED_DEVICE", label: "Selected" },
];

export interface NetworkTelemetryOverlayProps {
  cameraPreset: SpatialCameraPresetId;
  hasSelectedNode: boolean;
  viewMode: PhantomSimViewMode;
  renderEngine: "3d" | "2d" | "static";
  nodeCount: number;
  linkCount: number;
  showCoreLabelsOnly?: boolean;
  onToggleCoreLabelsOnly?: () => void;
  onSelectPreset: (preset: SpatialCameraPresetId) => void;
  onResetCamera: () => void;
  onFitNetwork: () => void;
  onToggleViewMode: (mode: PhantomSimViewMode) => void;
}

/**
 * Accessible DOM HUD controls positioned outside the WebGL canvas so camera presets,
 * Reset/Fit actions, and 3D/2D fallback toggling remain keyboard- and screen-reader-accessible.
 */
export function NetworkTelemetryOverlay({
  cameraPreset,
  hasSelectedNode,
  viewMode,
  renderEngine,
  nodeCount,
  linkCount,
  showCoreLabelsOnly = false,
  onToggleCoreLabelsOnly,
  onSelectPreset,
  onResetCamera,
  onFitNetwork,
  onToggleViewMode,
}: NetworkTelemetryOverlayProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#070b14]/92 px-3.5 py-2.5 backdrop-blur-md">
      {/* Camera Presets */}
      <div
        role="group"
        aria-label="Spatial camera presets"
        className="flex flex-wrap items-center gap-1"
      >
        <span className="mr-1 inline-flex items-center gap-1 font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[#94a3b8]">
          <Compass className="h-3 w-3 text-[#a78bfa]" aria-hidden="true" />
          Camera
        </span>
        {CAMERA_PRESET_ITEMS.map((item) => {
          const disabled = item.id === "SELECTED_DEVICE" && !hasSelectedNode;
          const active = cameraPreset === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled || viewMode !== "spatial_3d"}
              onClick={() => onSelectPreset(item.id)}
              className={cn(
                "rounded-md border px-2 py-1 font-mono-tech text-[10.5px] transition-colors whitespace-nowrap",
                active && viewMode === "spatial_3d"
                  ? "border-[#a78bfa]/70 bg-[#22173d] text-white"
                  : "border-white/[0.09] bg-[#0b111e] text-[#94a3b8] hover:border-white/20 hover:text-white",
                (disabled || viewMode !== "spatial_3d") && "cursor-not-allowed opacity-40",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Reset / Fit / 3D-2D Toggle */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="hidden font-mono-tech text-[10px] text-[#64748b] xl:inline">
          {nodeCount} nodes · {linkCount} links · {renderEngine.toUpperCase()}
        </span>
        {onToggleCoreLabelsOnly && (
          <Button
            variant={showCoreLabelsOnly ? "violet-action" : "secondary"}
            size="sm"
            onClick={onToggleCoreLabelsOnly}
            disabled={viewMode !== "spatial_3d"}
            title="Show only gateway & core router nameplates for dense topologies"
            className="h-7 px-2 text-[11px]"
          >
            <Tag className="h-3 w-3" aria-hidden="true" />
            Core Labels
          </Button>
        )}
        <Button
          variant="secondary"
          size="sm"
          onClick={onFitNetwork}
          disabled={viewMode !== "spatial_3d"}
          title="Fit entire network into view"
          className="h-7 px-2 text-[11px]"
        >
          <Focus className="h-3 w-3" aria-hidden="true" />
          Fit
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onResetCamera}
          disabled={viewMode !== "spatial_3d"}
          title="Reset spatial camera to Overview"
          className="h-7 px-2 text-[11px]"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            onToggleViewMode(viewMode === "spatial_3d" ? "accessible_2d" : "spatial_3d")
          }
          title="Toggle accessible 2D topology fallback"
          className="h-7 px-2 text-[11px]"
        >
          <Layers className="h-3 w-3" aria-hidden="true" />
          {viewMode === "spatial_3d" ? "2D Fallback" : "3D Spatial"}
        </Button>
      </div>
    </div>
  );
}
