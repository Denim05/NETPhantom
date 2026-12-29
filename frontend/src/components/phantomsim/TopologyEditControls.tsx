import * as React from "react";
import {
  AlertCircle,
  Copy,
  Link2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { HARDWARE_ASSET_LIST } from "@/components/spatial/hardware-registry";
import { validateDraftTopology } from "@/components/spatial/phantomsim/layout";
import { SpatialPanel } from "@/components/spatial/primitives";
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
import type { NetworkDetailResponse, SimHardwareProfileId, SimNodeType } from "@/lib/types";

export interface TopologyEditControlsProps {
  network: NetworkDetailResponse;
  editMode: boolean;
  draftDirty: boolean;
  sessionRunning: boolean;
  isSaving: boolean;
  saveError: string | null;
  onEnterEditMode: () => void;
  onCancelEditMode: () => void;
  onResetLayout: () => void;
  onSaveDraft: () => void;
  onClonePreset: () => void;
  onAddNode: (input: {
    label: string;
    node_type: SimNodeType;
    hardware_profile: SimHardwareProfileId;
    ip_label: string;
    base_latency_ms: number;
    is_gateway: boolean;
  }) => void;
  onAddLink: (input: {
    source_node_key: string;
    target_node_key: string;
    bandwidth_mbps: number;
    base_latency_ms: number;
    base_jitter_ms: number;
    base_packet_loss_pct: number;
  }) => void;
}

/**
 * Custom-only Spatial Topology Editing Command Strip.
 * - Strictly read-only on curated presets (offers 1-click Clone to Edit; backend also enforces 403).
 * - Provides Add Device, Add Connection, Reset Layout, Save Changes, Cancel, and visible
 *   keyboard repositioning instructions.
 */
export function TopologyEditControls({
  network,
  editMode,
  draftDirty,
  sessionRunning,
  isSaving,
  saveError,
  onEnterEditMode,
  onCancelEditMode,
  onResetLayout,
  onSaveDraft,
  onClonePreset,
  onAddNode,
  onAddLink,
}: TopologyEditControlsProps) {
  const [addNodeOpen, setAddNodeOpen] = React.useState(false);
  const [addLinkOpen, setAddLinkOpen] = React.useState(false);

  // Add Device form state
  const [nodeLabel, setNodeLabel] = React.useState("");
  const [nodeType, setNodeType] = React.useState<SimNodeType>("endpoint");
  const [hwProfile, setHwProfile] = React.useState<SimHardwareProfileId>("NP-3D-WS-01");
  const [nodeIp, setNodeIp] = React.useState("10.60.1.25");
  const [nodeLat, setNodeLat] = React.useState("2.0");
  const [nodeGateway, setNodeGateway] = React.useState(false);

  // Add Link form state
  const [srcKey, setSrcKey] = React.useState(network.nodes[0]?.node_key ?? "");
  const [dstKey, setDstKey] = React.useState(network.nodes[1]?.node_key ?? "");
  const [linkBw, setLinkBw] = React.useState("1000");
  const [linkLat, setLinkLat] = React.useState("3.0");
  const [linkJit, setLinkJit] = React.useState("0.5");
  const [linkLoss, setLinkLoss] = React.useState("0");

  React.useEffect(() => {
    if (network.nodes.length >= 2) {
      if (!network.nodes.some((n) => n.node_key === srcKey)) {
        setSrcKey(network.nodes[0].node_key);
      }
      if (!network.nodes.some((n) => n.node_key === dstKey) || dstKey === srcKey) {
        const other = network.nodes.find((n) => n.node_key !== srcKey) ?? network.nodes[1];
        setDstKey(other.node_key);
      }
    }
  }, [network.nodes, srcKey, dstKey]);

  const validation = React.useMemo(
    () => validateDraftTopology(network.nodes, network.links),
    [network.nodes, network.links],
  );

  const handleSubmitNode = (e: React.FormEvent) => {
    e.preventDefault();
    onAddNode({
      label: nodeLabel.trim() || "New Device",
      node_type: nodeType,
      hardware_profile: hwProfile,
      ip_label: nodeIp.trim() || "10.60.1.25",
      base_latency_ms: Math.max(0, Number(nodeLat) || 0),
      is_gateway: nodeGateway,
    });
    setNodeLabel("");
    setAddNodeOpen(false);
  };

  const handleSubmitLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srcKey || !dstKey || srcKey === dstKey) return;
    onAddLink({
      source_node_key: srcKey,
      target_node_key: dstKey,
      bandwidth_mbps: Math.max(1, Number(linkBw) || 100),
      base_latency_ms: Math.max(0, Number(linkLat) || 1),
      base_jitter_ms: Math.max(0, Number(linkJit) || 0),
      base_packet_loss_pct: Math.max(0, Math.min(100, Number(linkLoss) || 0)),
    });
    setAddLinkOpen(false);
  };

  return (
    <SpatialPanel provenance="simulated" className="px-3.5 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {network.is_preset ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#94a3b8]">
              <Lock className="h-3.5 w-3.5 text-[#a78bfa]" aria-hidden="true" />
              <span>
                <strong className="text-white">Curated Preset (Read-Only)</strong> — Clone this
                topology to edit devices, links, or 3D floor positions.
              </span>
            </div>
            <Button variant="secondary" size="sm" onClick={onClonePreset} disabled={isSaving}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Clone to Edit
            </Button>
          </>
        ) : !editMode ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#94a3b8]">
              <Badge variant="neutral" size="sm">
                Custom Topology
              </Badge>
              <span>
                {network.nodes.length}/50 devices · {network.links.length}/100 links
              </span>
              {sessionRunning && (
                <span className="text-[#fcd34d]">
                  (Pause or stop active session before editing topology)
                </span>
              )}
            </div>
            <Button
              variant="violet-action"
              size="sm"
              disabled={sessionRunning}
              onClick={onEnterEditMode}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Spatial Topology
            </Button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="simulated" size="sm">
                Spatial Edit Mode
              </Badge>
              <Button
                variant="secondary"
                size="sm"
                disabled={network.nodes.length >= 50 || isSaving}
                onClick={() => setAddNodeOpen(true)}
                className="h-7 px-2.5 text-[11px]"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                Add Device ({network.nodes.length}/50)
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={network.nodes.length < 2 || network.links.length >= 100 || isSaving}
                onClick={() => setAddLinkOpen(true)}
                className="h-7 px-2.5 text-[11px]"
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                Add Connection ({network.links.length}/100)
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                disabled={!draftDirty || isSaving}
                onClick={onResetLayout}
                className="h-7 px-2 text-[11px]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={isSaving}
                onClick={onCancelEditMode}
                className="h-7 px-2 text-[11px]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                Cancel
              </Button>
              <Button
                variant="violet-action"
                size="sm"
                disabled={!draftDirty || !validation.valid || isSaving}
                onClick={onSaveDraft}
                className="h-7 px-2.5 text-[11px]"
              >
                <Save className="h-3 w-3" aria-hidden="true" />
                {isSaving ? "Saving…" : "Save Topology"}
              </Button>
            </div>
          </>
        )}
      </div>

      {editMode && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2 text-[11px] text-[#94a3b8]">
          <span>
            Drag any 3D device on the studio floor to reposition (camera pauses during drag), or
            select a device and use <kbd className="rounded bg-white/10 px-1 text-white">Arrow</kbd>{" "}
            keys / inspector nudge controls.
          </span>
          {draftDirty && (
            <span className="font-mono-tech text-[#fcd34d]">Unsaved draft changes</span>
          )}
        </div>
      )}

      {editMode && !validation.valid && (
        <div
          role="alert"
          className="mt-2 flex items-start gap-2 rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-1.5 text-[11.5px] text-[#fecaca]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f87171]" aria-hidden="true" />
          <span>{validation.errors[0]}</span>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="mt-2 flex items-start gap-2 rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-1.5 text-[11.5px] text-[#fecaca]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f87171]" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Add Device Modal */}
      <Dialog open={addNodeOpen} onOpenChange={setAddNodeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Network Device</DialogTitle>
            <DialogDescription>
              Places a new hardware device on the studio floor using deterministic collision-free
              spacing. Save Topology to persist in PostgreSQL.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitNode} className="space-y-3">
            <div>
              <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-node-label">
                Device Label
              </label>
              <Input
                id="add-node-label"
                value={nodeLabel}
                onChange={(e) => setNodeLabel(e.target.value)}
                placeholder="e.g. Branch Switch 02"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-node-type">
                  Device Role
                </label>
                <select
                  id="add-node-type"
                  value={nodeType}
                  onChange={(e) => setNodeType(e.target.value as SimNodeType)}
                  className="h-9 w-full rounded-lg border border-white/[0.14] bg-[#080d18] px-2 text-[12px] text-white"
                >
                  <option value="endpoint">Endpoint</option>
                  <option value="router">Router / Switch</option>
                  <option value="server">Server</option>
                  <option value="dns_service">DNS Service</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-node-hw">
                  3D Hardware Profile
                </label>
                <select
                  id="add-node-hw"
                  value={hwProfile}
                  onChange={(e) => setHwProfile(e.target.value as SimHardwareProfileId)}
                  className="h-9 w-full rounded-lg border border-white/[0.14] bg-[#080d18] px-2 text-[12px] text-white"
                >
                  {HARDWARE_ASSET_LIST.filter((a) => !a.simulatedOrVirtualOnly).map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.modelCode} — {asset.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-node-ip">
                  IP Label
                </label>
                <Input
                  id="add-node-ip"
                  value={nodeIp}
                  onChange={(e) => setNodeIp(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-node-lat">
                  Base Latency (ms)
                </label>
                <Input
                  id="add-node-lat"
                  type="number"
                  step="0.5"
                  min={0}
                  max={5000}
                  value={nodeLat}
                  onChange={(e) => setNodeLat(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[12px] text-[#cbd5e1]">
              <input
                type="checkbox"
                checked={nodeGateway}
                onChange={(e) => setNodeGateway(e.target.checked)}
              />
              Mark as Gateway node
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" size="sm" onClick={() => setAddNodeOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="violet-action" size="sm">
                Add to Draft
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Connection Modal */}
      <Dialog open={addLinkOpen} onOpenChange={setAddLinkOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Network Connection</DialogTitle>
            <DialogDescription>
              Connect two distinct devices in this custom topology (self-loops rejected).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitLink} className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-link-src">
                  Source Device
                </label>
                <select
                  id="add-link-src"
                  value={srcKey}
                  onChange={(e) => setSrcKey(e.target.value)}
                  className="h-9 w-full rounded-lg border border-white/[0.14] bg-[#080d18] px-2 text-[12px] text-white"
                >
                  {network.nodes.map((n) => (
                    <option key={n.node_key} value={n.node_key}>
                      {n.label} ({n.node_key})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-link-dst">
                  Target Device
                </label>
                <select
                  id="add-link-dst"
                  value={dstKey}
                  onChange={(e) => setDstKey(e.target.value)}
                  className="h-9 w-full rounded-lg border border-white/[0.14] bg-[#080d18] px-2 text-[12px] text-white"
                >
                  {network.nodes.map((n) => (
                    <option key={n.node_key} value={n.node_key}>
                      {n.label} ({n.node_key})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {srcKey === dstKey && (
              <p className="text-[11.5px] text-[#f87171]">Source and target must be different devices.</p>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-link-bw">
                  Bandwidth (Mbps)
                </label>
                <Input
                  id="add-link-bw"
                  type="number"
                  min={1}
                  value={linkBw}
                  onChange={(e) => setLinkBw(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-link-lat">
                  Base Latency (ms)
                </label>
                <Input
                  id="add-link-lat"
                  type="number"
                  step="0.5"
                  min={0}
                  value={linkLat}
                  onChange={(e) => setLinkLat(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-link-jit">
                  Base Jitter (ms)
                </label>
                <Input
                  id="add-link-jit"
                  type="number"
                  step="0.1"
                  min={0}
                  value={linkJit}
                  onChange={(e) => setLinkJit(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11.5px] text-[#cbd5e1]" htmlFor="add-link-loss">
                  Base Loss (%)
                </label>
                <Input
                  id="add-link-loss"
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  value={linkLoss}
                  onChange={(e) => setLinkLoss(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" size="sm" onClick={() => setAddLinkOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="violet-action" size="sm" disabled={srcKey === dstKey}>
                Add Connection
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </SpatialPanel>
  );
}
