import { Copy, Plus, Sparkles } from "lucide-react";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HardwareStatusIndicator, SpatialPanel } from "@/components/spatial/primitives";
import type { NetworkSummaryResponse, SessionStateResponse } from "@/lib/types";

export interface SpatialCommandBarProps {
  networks: NetworkSummaryResponse[];
  selectedNetworkId: string | null;
  sessionState: SessionStateResponse | null;
  isDemoSandbox: boolean;
  isCloning: boolean;
  onSelectNetwork: (networkId: string) => void;
  onCloneSelected: () => void;
  onOpenScenarioGallery: () => void;
}

/**
 * Top Spatial Command Bar for the 3D PhantomSim Workbench.
 * Keeps provenance, selected topology, live session status, and clone/gallery triggers
 * cleanly outside the WebGL canvas.
 */
export function SpatialCommandBar({
  networks,
  selectedNetworkId,
  sessionState,
  isDemoSandbox,
  isCloning,
  onSelectNetwork,
  onCloneSelected,
  onOpenScenarioGallery,
}: SpatialCommandBarProps) {
  const selectedNet = networks.find((n) => n.id === selectedNetworkId) ?? null;

  return (
    <SpatialPanel
      provenance={isDemoSandbox ? "demo" : "simulated"}
      className="px-4 py-3 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-[20px] font-semibold tracking-tight text-white">
              PhantomSim
            </h1>
            <ProvenanceBadge source="SIMULATED_ENGINE" size="sm" />
            {isDemoSandbox && (
              <Badge variant="demo-sandbox" size="sm">
                Demo Sandbox
              </Badge>
            )}
          </div>
          <HardwareStatusIndicator
            status={sessionState?.status ?? "IDLE"}
            label={
              sessionState
                ? `${sessionState.status} · Tick ${sessionState.current_tick}`
                : "NO ACTIVE SESSION"
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="phantomsim-network-select">
            Select simulated network topology
          </label>
          <select
            id="phantomsim-network-select"
            value={selectedNetworkId ?? ""}
            onChange={(e) => onSelectNetwork(e.target.value)}
            disabled={networks.length === 0}
            className="h-8 max-w-[260px] rounded-lg border border-white/[0.14] bg-[#080d18] px-2.5 font-sans text-[12.5px] text-white focus:border-[#a78bfa] focus:outline-none"
          >
            {networks.length === 0 ? (
              <option value="">Loading scenarios…</option>
            ) : (
              networks.map((net) => (
                <option key={net.id} value={net.id}>
                  {net.is_preset ? `[Preset] ${net.name}` : net.name} ({net.node_count}N/{net.link_count}L)
                </option>
              ))
            )}
          </select>

          <Button
            variant="secondary"
            size="sm"
            onClick={onCloneSelected}
            disabled={!selectedNet || isCloning}
            title="Clone selected topology into an editable custom copy"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {isCloning ? "Cloning…" : "Clone"}
          </Button>

          <Button
            variant="violet-action"
            size="sm"
            onClick={onOpenScenarioGallery}
            title="Browse presets or create a custom topology"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Scenarios</span>
            <Plus className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </SpatialPanel>
  );
}
