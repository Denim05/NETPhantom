import * as React from "react";
import { Check, Copy, Network, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { NetworkCreateRequest, NetworkSummaryResponse } from "@/lib/types";

export interface NetworkScenarioGalleryProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  networks: NetworkSummaryResponse[];
  selectedNetworkId: string | null;
  isBusy: boolean;
  onSelectNetwork: (networkId: string) => void;
  onCloneNetwork: (networkId: string, name?: string) => void;
  onDeleteNetwork: (networkId: string) => void;
  onCreateCustomNetwork: (payload: NetworkCreateRequest) => Promise<void>;
}

/**
 * Curated Benchmark Scenario Gallery + Custom Topology Creator dialog.
 * Presets are strictly read-only (clone to customize); custom topologies can be created & deleted.
 */
export function NetworkScenarioGallery({
  open,
  onOpenChange,
  networks,
  selectedNetworkId,
  isBusy,
  onSelectNetwork,
  onCloneNetwork,
  onDeleteNetwork,
  onCreateCustomNetwork,
}: NetworkScenarioGalleryProps) {
  const [creating, setCreating] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newSeed, setNewSeed] = React.useState("42");
  const [createError, setCreateError] = React.useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setCreateError("Topology name is required.");
      return;
    }
    setCreateError(null);
    const seedInt = Math.max(0, Number.parseInt(newSeed, 10) || 42);
    try {
      await onCreateCustomNetwork({
        name: newName.trim(),
        description: newDesc.trim() || "Custom 4-node PhantomSim lab topology.",
        default_seed: seedInt,
        nodes: [
          {
            node_key: "gw-edge-1",
            label: "Edge Gateway",
            node_type: "router",
            ip_label: "10.50.0.1",
            pos_x: 0,
            pos_y: -140,
            is_gateway: true,
            config: { hardware_profile: "NP-3D-GW-01" },
          },
          {
            node_key: "dns-core-1",
            label: "DNS Resolver",
            node_type: "dns_service",
            ip_label: "10.50.0.53",
            pos_x: 200,
            pos_y: 0,
            config: { hardware_profile: "NP-3D-FW-01" },
          },
          {
            node_key: "srv-app-1",
            label: "Core Server",
            node_type: "server",
            ip_label: "10.50.0.100",
            pos_x: 0,
            pos_y: 160,
            config: { hardware_profile: "NP-3D-SRV-01" },
          },
          {
            node_key: "ws-op-1",
            label: "Workstation 01",
            node_type: "endpoint",
            ip_label: "10.50.1.10",
            pos_x: -200,
            pos_y: 40,
            dns_node_key: "dns-core-1",
            target_server_keys: ["srv-app-1"],
            traffic_demand_mbps: 25,
            config: { hardware_profile: "NP-3D-WS-01" },
          },
        ],
        links: [
          {
            link_key: "lk-ws-gw",
            source_node_key: "ws-op-1",
            target_node_key: "gw-edge-1",
            bandwidth_mbps: 1000,
            base_latency_ms: 2.5,
          },
          {
            link_key: "lk-gw-dns",
            source_node_key: "gw-edge-1",
            target_node_key: "dns-core-1",
            bandwidth_mbps: 1000,
            base_latency_ms: 3.0,
          },
          {
            link_key: "lk-gw-srv",
            source_node_key: "gw-edge-1",
            target_node_key: "srv-app-1",
            bandwidth_mbps: 1000,
            base_latency_ms: 4.0,
          },
        ],
      });
      setNewName("");
      setNewDesc("");
      setCreating(false);
      onOpenChange(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create topology.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Network Scenario Gallery</DialogTitle>
          <DialogDescription>
            Load one of the 5 curated benchmark presets (read-only; clone to edit) or create a custom
            simulated topology persisted in PostgreSQL.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 flex items-center justify-between">
          <span className="font-mono-tech text-[11px] uppercase tracking-wider text-[#94a3b8]">
            {networks.length} Available Topologies
          </span>
          <Button
            variant="violet-action"
            size="sm"
            onClick={() => setCreating((v) => !v)}
            disabled={isBusy}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {creating ? "Cancel" : "Create Custom Topology"}
          </Button>
        </div>

        {creating && (
          <form
            onSubmit={handleCreate}
            className="mt-3 space-y-3 rounded-xl border border-white/[0.12] bg-[#080d18] p-3.5"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="sim-new-name">
                  Topology Name
                </label>
                <Input
                  id="sim-new-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Branch Office Zero-Trust Lab"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="sim-new-seed">
                  PRNG Seed
                </label>
                <Input
                  id="sim-new-seed"
                  type="number"
                  min={0}
                  value={newSeed}
                  onChange={(e) => setNewSeed(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="sim-new-desc">
                Description
              </label>
              <Input
                id="sim-new-desc"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional scenario objective"
              />
            </div>
            {createError && <p className="text-[12px] text-[#f87171]">{createError}</p>}
            <div className="flex justify-end">
              <Button type="submit" variant="violet-action" size="sm" disabled={isBusy}>
                Create 4-Node Lab
              </Button>
            </div>
          </form>
        )}

        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {networks.map((net) => {
            const isSelected = net.id === selectedNetworkId;
            return (
              <div
                key={net.id}
                className={cn(
                  "flex flex-col justify-between rounded-xl border p-3.5 transition-colors",
                  isSelected
                    ? "border-[#a78bfa]/70 bg-[#1a1230]/85"
                    : "border-white/[0.1] bg-[#080d18]/90 hover:border-white/20",
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Network className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" aria-hidden="true" />
                      <span className="font-display text-[13.5px] font-semibold text-white">
                        {net.name}
                      </span>
                    </div>
                    <Badge variant={net.is_preset ? "simulated" : "neutral"} size="sm">
                      {net.is_preset ? "Preset" : "Custom"}
                    </Badge>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-[#94a3b8]">
                    {net.description || "Deterministic simulated network scenario."}
                  </p>
                  <div className="mt-2 font-mono-tech text-[10.5px] text-[#64748b]">
                    {net.node_count} nodes · {net.link_count} links · seed {net.default_seed}
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5">
                  <Button
                    variant={isSelected ? "violet-action" : "secondary"}
                    size="sm"
                    onClick={() => {
                      onSelectNetwork(net.id);
                      onOpenChange(false);
                    }}
                    className="h-7 px-2.5 text-[11px]"
                  >
                    {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                    {isSelected ? "Loaded" : "Load"}
                  </Button>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => onCloneNetwork(net.id, `${net.name} (Copy)`)}
                      title="Clone topology"
                      className="h-7 px-2 text-[11px]"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                    {!net.is_preset && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => onDeleteNetwork(net.id)}
                        title="Delete custom topology"
                        className="h-7 px-2 text-[11px] text-[#f87171] hover:text-[#fca5a5]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
