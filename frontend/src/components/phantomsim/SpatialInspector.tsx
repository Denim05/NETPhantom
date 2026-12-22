import * as React from "react";
import { Link2, Save, Sliders, X } from "lucide-react";
import { GlassInspector, SpatialDivider } from "@/components/spatial/primitives";
import {
  findLinkStatus,
  resolveConnectionHealthState,
} from "@/components/spatial/phantomsim/layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  FaultInjectRequest,
  NetworkDetailResponse,
  SessionStateResponse,
  SimulationLinkResponse,
  SimulationNodeResponse,
} from "@/lib/types";
import type { OpaqueFaultHandle, SelectedEntity } from "@/stores/phantomsim-store";
import { DeviceIdentityPlate } from "./DeviceIdentityPlate";
import { FaultInjectionPanel } from "./FaultInjectionPanel";

export interface SpatialInspectorProps {
  network: NetworkDetailResponse;
  sessionState: SessionStateResponse | null;
  selectedEntity: SelectedEntity;
  opaqueHandles: OpaqueFaultHandle[];
  isBusy: boolean;
  onSelectLink: (linkId: string, linkKey: string) => void;
  onSelectNode: (nodeId: string, nodeKey: string) => void;
  onClearSelection: () => void;
  onInjectFault: (payload: FaultInjectRequest, targetLabel: string) => Promise<void>;
  onClearFault: (faultHandleId: string) => Promise<void>;
  onUpdateNodeConfig?: (nodeKey: string, patch: { label: string; ip_label: string; base_latency_ms: number }) => Promise<void>;
  className?: string;
}

/**
 * Spatial Inspector for selected 3D hardware devices and network connections.
 * Displays identity plate, connected links, genuine observable telemetry, custom-network
 * node config editing, and the ADR-012 fault injection workflow.
 */
export function SpatialInspector({
  network,
  sessionState,
  selectedEntity,
  opaqueHandles,
  isBusy,
  onSelectLink,
  onSelectNode,
  onClearSelection,
  onInjectFault,
  onClearFault,
  onUpdateNodeConfig,
  className,
}: SpatialInspectorProps) {
  const selectedNode: SimulationNodeResponse | null =
    selectedEntity?.kind === "node"
      ? (network.nodes.find((n) => n.node_key === selectedEntity.nodeKey) ?? null)
      : null;

  const selectedLink: SimulationLinkResponse | null =
    selectedEntity?.kind === "link"
      ? (network.links.find((l) => l.link_key === selectedEntity.linkKey) ?? null)
      : null;

  const nodeMetric = selectedNode
    ? sessionState?.node_metrics.find((m) => m.node_key === selectedNode.node_key)
    : undefined;

  const linkStatus = selectedLink && sessionState
    ? findLinkStatus(selectedLink, sessionState.link_statuses)
    : undefined;

  const sessionActive =
    sessionState !== null &&
    (sessionState.status === "RUNNING" || sessionState.status === "PAUSED");

  const connectedLinks = React.useMemo(() => {
    if (!selectedNode) return [];
    return network.links.filter(
      (l) =>
        l.source_node_key === selectedNode.node_key ||
        l.target_node_key === selectedNode.node_key,
    );
  }, [network.links, selectedNode]);

  // Editable custom node config state (only enabled on non-preset topologies)
  const [editLabel, setEditLabel] = React.useState("");
  const [editIp, setEditIp] = React.useState("");
  const [editBaseLat, setEditBaseLat] = React.useState("1");
  const [savingCfg, setSavingCfg] = React.useState(false);

  React.useEffect(() => {
    if (selectedNode) {
      setEditLabel(selectedNode.label);
      setEditIp(selectedNode.ip_label);
      setEditBaseLat(String(selectedNode.base_latency_ms));
    }
  }, [selectedNode]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNode || !onUpdateNodeConfig) return;
    setSavingCfg(true);
    try {
      await onUpdateNodeConfig(selectedNode.node_key, {
        label: editLabel.trim() || selectedNode.label,
        ip_label: editIp.trim() || selectedNode.ip_label,
        base_latency_ms: Math.max(0, Number(editBaseLat) || 0),
      });
    } finally {
      setSavingCfg(false);
    }
  };

  return (
    <GlassInspector
      title={
        selectedNode
          ? "Device Inspector"
          : selectedLink
            ? "Connection Inspector"
            : "Spatial Inspector"
      }
      subtitle={
        selectedNode
          ? selectedNode.node_key
          : selectedLink
            ? selectedLink.link_key
            : "Select a 3D hardware device or link"
      }
      badge={
        selectedEntity && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearSelection}
            aria-label="Close selection"
            className="h-7 w-7 p-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        )
      }
      className={className}
    >
      <div className="space-y-4">
        {selectedNode && (
          <>
            <DeviceIdentityPlate
              node={selectedNode}
              metric={nodeMetric}
              sessionActive={sessionActive}
            />

            {/* Observable Node Telemetry */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-[#070b14] p-3 font-mono-tech text-[11px] tabular-nums">
              <div>
                <div className="text-[10px] text-[#64748b]">AVG RTT</div>
                <div className="text-white">
                  {nodeMetric?.latency_avg_ms != null
                    ? `${nodeMetric.latency_avg_ms.toFixed(1)} ms`
                    : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748b]">PACKET LOSS</div>
                <div className="text-white">
                  {nodeMetric?.packet_loss_pct != null
                    ? `${nodeMetric.packet_loss_pct.toFixed(1)}%`
                    : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748b]">JITTER</div>
                <div className="text-white">
                  {nodeMetric?.jitter_ms != null ? `${nodeMetric.jitter_ms.toFixed(2)} ms` : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748b]">DNS RCODE</div>
                <div className="text-white">{nodeMetric?.dns_rcode ?? "—"}</div>
              </div>
            </div>

            {/* Connected Links */}
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                <Link2 className="h-3 w-3 text-[#a78bfa]" aria-hidden="true" />
                Connected Links ({connectedLinks.length})
              </div>
              <div className="space-y-1.5">
                {connectedLinks.map((lk) => {
                  const st = sessionState
                    ? findLinkStatus(lk, sessionState.link_statuses)
                    : undefined;
                  const health = resolveConnectionHealthState(st, sessionState !== null);
                  const peer =
                    lk.source_node_key === selectedNode.node_key
                      ? lk.target_node_key
                      : lk.source_node_key;
                  return (
                    <button
                      key={lk.id}
                      type="button"
                      onClick={() => onSelectLink(lk.id, lk.link_key)}
                      className="flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#080d18] px-2.5 py-1.5 text-left font-mono-tech text-[11px] hover:border-white/20"
                    >
                      <span className="truncate text-[#e2e8f0]">→ {peer}</span>
                      <span className="shrink-0 text-[10px] text-[#94a3b8]">
                        {st ? `${st.utilization_pct.toFixed(0)}% · ${health}` : `${lk.bandwidth_mbps}M`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Topology Node Config Editor */}
            {!network.is_preset && onUpdateNodeConfig && (
              <form
                onSubmit={handleSaveConfig}
                className="space-y-2 rounded-xl border border-white/[0.08] bg-[#070b14] p-3"
              >
                <div className="flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                  <Sliders className="h-3 w-3 text-[#a78bfa]" aria-hidden="true" />
                  Edit Custom Device Config
                </div>
                <Input
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  aria-label="Device label"
                  className="h-8 text-[12px]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={editIp}
                    onChange={(e) => setEditIp(e.target.value)}
                    aria-label="Device IP address"
                    className="h-8 font-mono-tech text-[11.5px]"
                  />
                  <Input
                    type="number"
                    min={0}
                    step="0.5"
                    value={editBaseLat}
                    onChange={(e) => setEditBaseLat(e.target.value)}
                    aria-label="Base latency milliseconds"
                    className="h-8 font-mono-tech text-[11.5px]"
                  />
                </div>
                <Button type="submit" variant="secondary" size="sm" disabled={savingCfg} className="w-full">
                  <Save className="h-3 w-3" aria-hidden="true" />
                  {savingCfg ? "Saving…" : "Save Device Config"}
                </Button>
              </form>
            )}
          </>
        )}

        {selectedLink && (
          <div className="space-y-3 rounded-xl border border-white/[0.1] bg-[#070b14]/95 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono-tech text-[12px] font-semibold text-white">
                {selectedLink.source_node_key} ↔ {selectedLink.target_node_key}
              </div>
              <Badge variant="simulated" size="sm">
                {resolveConnectionHealthState(linkStatus, sessionState !== null)}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11px] tabular-nums">
              <div>
                <div className="text-[10px] text-[#64748b]">BANDWIDTH</div>
                <div className="text-white">{selectedLink.bandwidth_mbps} Mbps</div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748b]">UTILIZATION</div>
                <div className="text-white">
                  {linkStatus ? `${linkStatus.utilization_pct.toFixed(1)}%` : "—"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748b]">LATENCY (EFF / BASE)</div>
                <div className="text-white">
                  {linkStatus?.effective_latency_ms != null
                    ? `${linkStatus.effective_latency_ms.toFixed(1)} ms`
                    : "—"}{" "}
                  / {selectedLink.base_latency_ms} ms
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#64748b]">LOSS / JITTER</div>
                <div className="text-white">
                  {linkStatus ? `${linkStatus.effective_loss_pct.toFixed(1)}%` : `${selectedLink.base_packet_loss_pct}%`}{" "}
                  ·{" "}
                  {linkStatus?.effective_jitter_ms != null
                    ? `${linkStatus.effective_jitter_ms.toFixed(1)}ms`
                    : `${selectedLink.base_jitter_ms}ms`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {[selectedLink.source_node_key, selectedLink.target_node_key].map((key) => {
                const targetNode = network.nodes.find((n) => n.node_key === key);
                if (!targetNode) return null;
                return (
                  <Button
                    key={key}
                    variant="secondary"
                    size="sm"
                    onClick={() => onSelectNode(targetNode.id, targetNode.node_key)}
                    className="h-7 px-2 text-[11px]"
                  >
                    Inspect {targetNode.label}
                  </Button>
                );
              })}
            </div>
          </div>
        )}

        <SpatialDivider />

        <FaultInjectionPanel
          sessionState={sessionState}
          selectedNode={selectedNode}
          selectedLink={selectedLink}
          opaqueHandles={opaqueHandles}
          isBusy={isBusy}
          onInjectFault={onInjectFault}
          onClearFault={onClearFault}
        />
      </div>
    </GlassInspector>
  );
}
