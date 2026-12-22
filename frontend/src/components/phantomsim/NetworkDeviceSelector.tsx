import * as React from "react";
import { Link2, Search } from "lucide-react";
import { HardwareSchematicFallback } from "@/components/spatial/HardwareSchematicFallback";
import { ConnectionStatusLight } from "@/components/spatial/primitives";
import {
  findLinkStatus,
  resolveConnectionHealthState,
  resolveHardwareModelForNode,
  resolveNodeVisualState,
} from "@/components/spatial/phantomsim/layout";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { NetworkDetailResponse, SessionStateResponse } from "@/lib/types";
import type { SelectedEntity } from "@/stores/phantomsim-store";

export interface NetworkDeviceSelectorProps {
  network: NetworkDetailResponse;
  sessionState: SessionStateResponse | null;
  selectedEntity: SelectedEntity;
  showSchematics?: boolean;
  onSelectNode: (nodeId: string, nodeKey: string) => void;
  onSelectLink: (linkId: string, linkKey: string) => void;
}

/**
 * Interactive device & link directory.
 * - On mobile (<768px), renders with device-specific static HardwareSchematicFallback thumbnails
 *   so Three.js / WebGL is never loaded.
 * - On desktop/tablet, provides fast search & keyboard selection synced with the 3D scene.
 */
export function NetworkDeviceSelector({
  network,
  sessionState,
  selectedEntity,
  showSchematics = false,
  onSelectNode,
  onSelectLink,
}: NetworkDeviceSelectorProps) {
  const [query, setQuery] = React.useState("");
  const [tab, setTab] = React.useState<"devices" | "links">("devices");

  const metricsMap = React.useMemo(() => {
    const m = new Map<string, SessionStateResponse["node_metrics"][number]>();
    for (const item of sessionState?.node_metrics ?? []) {
      m.set(item.node_key, item);
    }
    return m;
  }, [sessionState]);

  const sessionActive =
    sessionState !== null &&
    (sessionState.status === "RUNNING" || sessionState.status === "PAUSED");

  const q = query.trim().toLowerCase();
  const filteredNodes = network.nodes.filter(
    (n) =>
      !q ||
      n.label.toLowerCase().includes(q) ||
      n.node_key.toLowerCase().includes(q) ||
      n.ip_label.toLowerCase().includes(q) ||
      n.node_type.toLowerCase().includes(q),
  );
  const filteredLinks = network.links.filter(
    (l) =>
      !q ||
      l.link_key.toLowerCase().includes(q) ||
      l.source_node_key.toLowerCase().includes(q) ||
      l.target_node_key.toLowerCase().includes(q),
  );

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748b]"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter devices or links…"
            aria-label="Filter topology devices or links"
            className="h-8 pl-8 text-[12px]"
          />
        </div>
        <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#070b14] p-0.5">
          <button
            type="button"
            onClick={() => setTab("devices")}
            className={cn(
              "rounded-md px-2 py-1 font-mono-tech text-[10.5px] transition-colors",
              tab === "devices" ? "bg-[#22173d] text-white" : "text-[#94a3b8] hover:text-white",
            )}
          >
            Devices ({network.nodes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("links")}
            className={cn(
              "rounded-md px-2 py-1 font-mono-tech text-[10.5px] transition-colors",
              tab === "links" ? "bg-[#22173d] text-white" : "text-[#94a3b8] hover:text-white",
            )}
          >
            Links ({network.links.length})
          </button>
        </div>
      </div>

      {tab === "devices" ? (
        <ul className="max-h-[360px] space-y-2 overflow-y-auto pr-0.5">
          {filteredNodes.map((node) => {
            const metric = metricsMap.get(node.node_key);
            const visual = resolveNodeVisualState(metric, sessionActive);
            const hw = resolveHardwareModelForNode(node);
            const isSelected =
              selectedEntity?.kind === "node" && selectedEntity.nodeKey === node.node_key;

            return (
              <li key={node.id}>
                <button
                  type="button"
                  onClick={() => onSelectNode(node.id, node.node_key)}
                  className={cn(
                    "w-full rounded-xl border p-2.5 text-left transition-colors",
                    isSelected
                      ? "border-[#a78bfa]/75 bg-[#1b1332]/90"
                      : "border-white/[0.09] bg-[#080d18]/90 hover:border-white/20",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <ConnectionStatusLight status={visual} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate font-display text-[13px] font-semibold text-white">
                          {node.label}
                        </div>
                        <div className="truncate font-mono-tech text-[10.5px] text-[#94a3b8]">
                          {node.ip_label} · {node.node_type.replace("_", " ")}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono-tech text-[10.5px] tabular-nums">
                      <div className="text-white">
                        {metric?.latency_avg_ms != null
                          ? `${metric.latency_avg_ms.toFixed(1)} ms`
                          : "—"}
                      </div>
                      <div className="text-[#94a3b8]">
                        {metric?.packet_loss_pct != null
                          ? `${metric.packet_loss_pct.toFixed(1)}% loss`
                          : visual}
                      </div>
                    </div>
                  </div>

                  {showSchematics && hw.kind === "hardware" && (
                    <div className="mt-2 rounded-lg border border-white/[0.07] bg-[#050810] py-1">
                      <HardwareSchematicFallback
                        assetId={hw.assetId}
                        status={visual}
                        label={node.label}
                        className="py-2"
                      />
                    </div>
                  )}
                </button>
              </li>
            );
          })}
          {filteredNodes.length === 0 && (
            <li className="rounded-lg border border-white/[0.08] bg-[#080d18] p-3 text-center text-[12px] text-[#94a3b8]">
              No matching devices.
            </li>
          )}
        </ul>
      ) : (
        <ul className="max-h-[360px] space-y-2 overflow-y-auto pr-0.5">
          {filteredLinks.map((link) => {
            const st = sessionState
              ? findLinkStatus(link, sessionState.link_statuses)
              : undefined;
            const health = resolveConnectionHealthState(st, sessionState !== null);
            const isSelected =
              selectedEntity?.kind === "link" && selectedEntity.linkKey === link.link_key;

            return (
              <li key={link.id}>
                <button
                  type="button"
                  onClick={() => onSelectLink(link.id, link.link_key)}
                  className={cn(
                    "w-full rounded-xl border p-2.5 text-left transition-colors",
                    isSelected
                      ? "border-[#a78bfa]/75 bg-[#1b1332]/90"
                      : "border-white/[0.09] bg-[#080d18]/90 hover:border-white/20",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Link2 className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="truncate font-mono-tech text-[11.5px] font-medium text-white">
                          {link.source_node_key} ↔ {link.target_node_key}
                        </div>
                        <div className="font-mono-tech text-[10px] text-[#94a3b8]">
                          {link.bandwidth_mbps} Mbps · {link.base_latency_ms}ms base
                        </div>
                      </div>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 font-mono-tech text-[10px]",
                        health === "NORMAL"
                          ? "bg-[#10b981]/15 text-[#6ee7b7]"
                          : health === "DEGRADED"
                            ? "bg-[#f59e0b]/15 text-[#fcd34d]"
                            : health === "DISCONNECTED"
                              ? "bg-[#ef4444]/15 text-[#fca5a5]"
                              : "bg-white/5 text-[#94a3b8]",
                      )}
                    >
                      {health}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
          {filteredLinks.length === 0 && (
            <li className="rounded-lg border border-white/[0.08] bg-[#080d18] p-3 text-center text-[12px] text-[#94a3b8]">
              No matching links.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
