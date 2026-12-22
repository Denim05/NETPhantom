import * as React from "react";
import { cn } from "@/lib/cn";
import type { NetworkDetailResponse, SessionStateResponse } from "@/lib/types";
import type {
  PhantomSimViewMode,
  SelectedEntity,
  SpatialCameraPresetId,
} from "@/stores/phantomsim-store";
import {
  computeEditableSpatialPositions,
  findLinkStatus,
  resolveConnectionHealthState,
  resolveNodeVisualState,
  type Vec3,
} from "./layout";

const LazyPhantomSimScene = React.lazy(() => import("./PhantomSimScene"));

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

class SpatialSceneErrorBoundary extends React.Component<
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

export interface SpatialNetworkCanvasProps {
  network: NetworkDetailResponse;
  sessionState: SessionStateResponse | null;
  selectedEntity: SelectedEntity;
  hoveredEntityKey: string | null;
  cameraPreset: SpatialCameraPresetId;
  cameraResetNonce: number;
  cameraFitNonce: number;
  viewMode: PhantomSimViewMode;
  editMode?: boolean;
  draggingNodeKey?: string | null;
  showCoreLabelsOnly?: boolean;
  onSelectNode: (nodeId: string, nodeKey: string) => void;
  onSelectLink: (linkId: string, linkKey: string) => void;
  onClearSelection: () => void;
  onHoverChange: (key: string | null) => void;
  onDragStartNode?: (nodeId: string, nodeKey: string) => void;
  onDragMoveNode?: (nodeKey: string, worldPos: Vec3) => void;
  onDragEndNode?: () => void;
  onRenderEngineChange?: (engine: "3d" | "2d" | "static") => void;
  className?: string;
}

/**
 * Accessible 2D interactive topology SVG fallback sharing the exact same
 * NetworkDetailResponse & SessionStateResponse data. Also serves as WebGL-failure fallback.
 */
function AccessibleTopology2DFallback({
  network,
  sessionState,
  selectedEntity,
  reason,
  onSelectNode,
  onSelectLink,
}: {
  network: NetworkDetailResponse;
  sessionState: SessionStateResponse | null;
  selectedEntity: SelectedEntity;
  reason?: string;
  onSelectNode: (nodeId: string, nodeKey: string) => void;
  onSelectLink: (linkId: string, linkKey: string) => void;
}) {
  const positions = React.useMemo(
    () =>
      computeEditableSpatialPositions(
        network.nodes,
        Boolean(network.canvas_viewport?.spatial_layout_v1),
      ),
    [network.nodes, network.canvas_viewport],
  );

  // Project 3D studio (x, z) cleanly into an SVG 800x460 viewport
  const projected = React.useMemo(() => {
    const entries = Object.entries(positions);
    if (entries.length === 0) return {} as Record<string, { x: number; y: number }>;
    const xs = entries.map(([, p]) => p[0]);
    const zs = entries.map(([, p]) => p[2]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const out: Record<string, { x: number; y: number }> = {};
    for (const [key, p] of entries) {
      out[key] = {
        x: 90 + ((p[0] - minX) / spanX) * 620,
        y: 75 + ((p[2] - minZ) / spanZ) * 310,
      };
    }
    return out;
  }, [positions]);

  const metricsMap = React.useMemo(() => {
    const m = new Map<string, SessionStateResponse["node_metrics"][number]>();
    for (const item of sessionState?.node_metrics ?? []) {
      m.set(item.node_key, item);
    }
    return m;
  }, [sessionState]);

  const hasSession = sessionState !== null;
  const sessionActive =
    sessionState !== null &&
    (sessionState.status === "RUNNING" || sessionState.status === "PAUSED");

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center bg-[#050810] p-3"
      data-testid="phantomsim-2d-fallback"
    >
      {reason && (
        <div className="mb-2 rounded-full border border-white/10 bg-[#0b111e] px-3 py-1 font-mono-tech text-[10.5px] text-[#94a3b8]">
          {reason}
        </div>
      )}
      <svg
        viewBox="0 0 800 460"
        className="h-full max-h-[430px] w-full"
        role="img"
        aria-label={`Accessible 2D topology map for ${network.name} with ${network.nodes.length} nodes and ${network.links.length} links`}
      >
        {network.links.map((link) => {
          const a = projected[link.source_node_key];
          const b = projected[link.target_node_key];
          if (!a || !b) return null;
          const status = sessionState
            ? findLinkStatus(link, sessionState.link_statuses)
            : undefined;
          const health = resolveConnectionHealthState(status, hasSession);
          const isSelected =
            selectedEntity?.kind === "link" && selectedEntity.linkKey === link.link_key;
          const stroke = isSelected
            ? "#c4b5fd"
            : health === "NORMAL"
              ? "#10b981"
              : health === "DEGRADED"
                ? "#f59e0b"
                : health === "DISCONNECTED"
                  ? "#ef4444"
                  : "#475569";

          return (
            <g
              key={link.id}
              className="cursor-pointer"
              onClick={() => onSelectLink(link.id, link.link_key)}
            >
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={stroke}
                strokeWidth={isSelected ? 4 : 2.2}
                strokeDasharray={health === "DISCONNECTED" ? "6 4" : undefined}
                opacity={0.88}
              />
            </g>
          );
        })}

        {network.nodes.map((node) => {
          const pt = projected[node.node_key];
          if (!pt) return null;
          const metric = metricsMap.get(node.node_key);
          const visual = resolveNodeVisualState(metric, sessionActive);
          const isSelected =
            selectedEntity?.kind === "node" && selectedEntity.nodeKey === node.node_key;
          const dotColor =
            visual === "ONLINE"
              ? "#10b981"
              : visual === "DEGRADED"
                ? "#f59e0b"
                : visual === "REVOKED"
                  ? "#ef4444"
                  : "#64748b";

          return (
            <g
              key={node.id}
              transform={`translate(${pt.x}, ${pt.y})`}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Select device ${node.label} (${node.ip_label})`}
              onClick={() => onSelectNode(node.id, node.node_key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectNode(node.id, node.node_key);
                }
              }}
            >
              <rect
                x={-54}
                y={-20}
                width={108}
                height={40}
                rx={10}
                fill={isSelected ? "#1d1536" : "#0b111e"}
                stroke={isSelected ? "#a78bfa" : "rgba(255,255,255,0.16)"}
                strokeWidth={isSelected ? 2 : 1}
              />
              <circle cx={-38} cy={0} r={4.5} fill={dotColor} />
              <text
                x={-26}
                y={-2}
                fill="#f8fafc"
                fontSize={10.5}
                fontWeight={600}
                fontFamily="Space Grotesk, sans-serif"
              >
                {node.label.slice(0, 14)}
              </text>
              <text
                x={-26}
                y={11}
                fill="#94a3b8"
                fontSize={9}
                fontFamily="JetBrains Mono, monospace"
              >
                {node.ip_label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Lazy-loaded spatial network viewport.
 * - Strictly refuses to load Three.js / WebGL below 768px (mobile static mode).
 * - Recovers gracefully from WebGL context loss or unsupported browsers using the
 *   accessible 2D topology view.
 */
export function SpatialNetworkCanvas({
  network,
  sessionState,
  selectedEntity,
  hoveredEntityKey,
  cameraPreset,
  cameraResetNonce,
  cameraFitNonce,
  viewMode,
  editMode = false,
  draggingNodeKey = null,
  showCoreLabelsOnly = false,
  onSelectNode,
  onSelectLink,
  onClearSelection,
  onHoverChange,
  onDragStartNode,
  onDragMoveNode,
  onDragEndNode,
  onRenderEngineChange,
  className,
}: SpatialNetworkCanvasProps) {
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
  }, [network.id, viewMode]);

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

  const canRender3D = viewMode === "spatial_3d" && isDesktop && webglOk && !contextLost;

  React.useEffect(() => {
    const engine = canRender3D ? "3d" : viewMode === "accessible_2d" ? "2d" : "static";
    onRenderEngineChange?.(engine);
  }, [canRender3D, viewMode, onRenderEngineChange]);

  const fallbackReason =
    viewMode === "accessible_2d"
      ? "Accessible 2D Topology View (shared simulation data)"
      : !isDesktop
        ? "Mobile static mode (<768px — WebGL disabled)"
        : contextLost
          ? "WebGL context lost — accessible 2D topology active"
          : !webglOk
            ? "WebGL unavailable — accessible 2D topology active"
            : undefined;

  const fallbackElement = (
    <AccessibleTopology2DFallback
      network={network}
      sessionState={sessionState}
      selectedEntity={selectedEntity}
      reason={fallbackReason}
      onSelectNode={onSelectNode}
      onSelectLink={onSelectLink}
    />
  );

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-[#050810]", className)}>
      {canRender3D ? (
        <SpatialSceneErrorBoundary fallback={fallbackElement}>
          <React.Suspense
            fallback={
              <div className="flex h-full w-full items-center justify-center bg-[#050810] font-mono-tech text-[12px] text-[#94a3b8]">
                Initializing 3D Spatial Network Workbench…
              </div>
            }
          >
            <div
              role="img"
              aria-label={`Interactive 3D spatial network workbench for ${network.name} with ${network.nodes.length} hardware devices and ${network.links.length} links`}
              className="h-full w-full cursor-grab active:cursor-grabbing"
              data-testid="phantomsim-3d-canvas"
            >
              <LazyPhantomSimScene
                network={network}
                sessionState={sessionState}
                selectedEntity={selectedEntity}
                hoveredEntityKey={hoveredEntityKey}
                cameraPreset={cameraPreset}
                cameraResetNonce={cameraResetNonce}
                cameraFitNonce={cameraFitNonce}
                reducedMotion={reducedMotion}
                editMode={editMode}
                draggingNodeKey={draggingNodeKey}
                showCoreLabelsOnly={showCoreLabelsOnly}
                onSelectNode={onSelectNode}
                onSelectLink={onSelectLink}
                onClearSelection={onClearSelection}
                onHoverChange={onHoverChange}
                onDragStartNode={onDragStartNode}
                onDragMoveNode={onDragMoveNode}
                onDragEndNode={onDragEndNode}
                onContextLost={() => setContextLost(true)}
              />
            </div>
          </React.Suspense>
        </SpatialSceneErrorBoundary>
      ) : (
        fallbackElement
      )}
    </div>
  );
}
