import * as React from "react";
import { AlertTriangle, ShieldAlert, Trash2, Zap } from "lucide-react";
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
import type {
  FaultInjectRequest,
  SessionStateResponse,
  SimFaultType,
  SimulationLinkResponse,
  SimulationNodeResponse,
} from "@/lib/types";
import type { OpaqueFaultHandle } from "@/stores/phantomsim-store";

interface FaultModeMeta {
  type: SimFaultType;
  label: string;
  targetKind: "node" | "link" | "either";
  summary: string;
}

const FAULT_MODES: FaultModeMeta[] = [
  {
    type: "DNS_FAILURE",
    label: "DNS Failure",
    targetKind: "node",
    summary: "Inject TIMEOUT, SERVFAIL, NXDOMAIN, or SLOW delay on a DNS service node.",
  },
  {
    type: "PACKET_LOSS",
    label: "Packet Loss",
    targetKind: "either",
    summary: "Deterministic packet drop percentage (1–100%) with optional burstiness.",
  },
  {
    type: "LATENCY_SPIKE",
    label: "Latency Spike",
    targetKind: "either",
    summary: "Additive propagation latency (10–2000 ms) and jitter burst (0–500 ms).",
  },
  {
    type: "LINK_CONGESTION",
    label: "Link Congestion",
    targetKind: "link",
    summary: "Saturate link bandwidth (1.1x–3.0x load) with queueing buffer delay.",
  },
  {
    type: "CONNECTION_FAILURE",
    label: "Connection Failure",
    targetKind: "either",
    summary: "Complete hard-down isolation of the selected link or hardware node.",
  },
];

export interface FaultInjectionPanelProps {
  sessionState: SessionStateResponse | null;
  selectedNode: SimulationNodeResponse | null;
  selectedLink: SimulationLinkResponse | null;
  opaqueHandles: OpaqueFaultHandle[];
  isBusy: boolean;
  onInjectFault: (payload: FaultInjectRequest, targetLabel: string) => Promise<void>;
  onClearFault: (faultHandleId: string) => Promise<void>;
}

/**
 * Spatial Fault Injection Workbench with mandatory explicit operator confirmation.
 * Preserves ADR-012: displays only opaque fault_handle_id receipts from this operator's
 * own injection calls and never reads or exposes hidden ground truth from telemetry.
 */
export function FaultInjectionPanel({
  sessionState,
  selectedNode,
  selectedLink,
  opaqueHandles,
  isBusy,
  onInjectFault,
  onClearFault,
}: FaultInjectionPanelProps) {
  const compatibleModes = React.useMemo(() => {
    if (selectedNode) {
      return FAULT_MODES.filter((m) => {
        if (m.type === "DNS_FAILURE") return selectedNode.node_type === "dns_service";
        return m.targetKind === "node" || m.targetKind === "either";
      });
    }
    if (selectedLink) {
      return FAULT_MODES.filter((m) => m.targetKind === "link" || m.targetKind === "either");
    }
    return [];
  }, [selectedNode, selectedLink]);

  const [faultType, setFaultType] = React.useState<SimFaultType>("LATENCY_SPIKE");
  const [dnsMode, setDnsMode] = React.useState<"TIMEOUT" | "SERVFAIL" | "NXDOMAIN" | "SLOW">(
    "TIMEOUT",
  );
  const [dnsDelayMs, setDnsDelayMs] = React.useState("350");
  const [dnsRatePct, setDnsRatePct] = React.useState("100");
  const [lossPct, setLossPct] = React.useState("30");
  const [addedMs, setAddedMs] = React.useState("180");
  const [addedJitterMs, setAddedJitterMs] = React.useState("25");
  const [loadMult, setLoadMult] = React.useState("1.5");
  const [queueBufMs, setQueueBufMs] = React.useState("240");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (compatibleModes.length > 0 && !compatibleModes.some((m) => m.type === faultType)) {
      setFaultType(compatibleModes[0].type);
    }
  }, [compatibleModes, faultType]);

  const canInject =
    sessionState !== null &&
    sessionState.status !== "STOPPED" &&
    (selectedNode !== null || selectedLink !== null) &&
    compatibleModes.length > 0;

  const targetLabel = selectedNode
    ? `${selectedNode.label} (${selectedNode.node_key})`
    : selectedLink
      ? `${selectedLink.source_node_key} ↔ ${selectedLink.target_node_key}`
      : "No target selected";

  const buildRequest = (): FaultInjectRequest => {
    let parameters: Record<string, unknown> = {};
    if (faultType === "DNS_FAILURE") {
      parameters = {
        mode: dnsMode,
        added_delay_ms: Number(dnsDelayMs) || 0,
        failure_rate_pct: Number(dnsRatePct) || 100,
      };
    } else if (faultType === "PACKET_LOSS") {
      parameters = {
        loss_pct: Number(lossPct) || 25,
        bursty: false,
      };
    } else if (faultType === "LATENCY_SPIKE") {
      parameters = {
        added_ms: Number(addedMs) || 120,
        added_jitter_ms: Number(addedJitterMs) || 20,
      };
    } else if (faultType === "LINK_CONGESTION") {
      parameters = {
        traffic_load_multiplier: Number(loadMult) || 1.45,
        queue_buffer_ms: Number(queueBufMs) || 250,
      };
    } else {
      parameters = { hard_down: true };
    }

    return {
      target_node_id: selectedNode?.id ?? null,
      target_link_id: selectedLink?.id ?? null,
      fault_type: faultType,
      parameters,
    };
  };

  const handleConfirmedInject = async () => {
    setErrorMsg(null);
    try {
      await onInjectFault(buildRequest(), targetLabel);
      setConfirmOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Fault injection rejected by backend.");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-[#a78bfa]" aria-hidden="true" />
          <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.1em] text-[#cbd5e1]">
            Fault Injection
          </span>
        </div>
        <Badge variant="simulated" size="sm">
          {sessionState?.active_fault_count ?? 0} Active
        </Badge>
      </div>

      {!sessionState || sessionState.status === "STOPPED" ? (
        <p className="rounded-lg border border-white/[0.08] bg-[#070b14] p-2.5 text-[11.5px] text-[#94a3b8]">
          Start an active simulation session to inject or clear faults.
        </p>
      ) : !selectedNode && !selectedLink ? (
        <p className="rounded-lg border border-white/[0.08] bg-[#070b14] p-2.5 text-[11.5px] text-[#94a3b8]">
          Click any 3D hardware device or connection conduit to select a fault target.
        </p>
      ) : (
        <div className="space-y-2.5 rounded-xl border border-white/[0.1] bg-[#070b14]/95 p-3">
          <div className="text-[11px] text-[#94a3b8]">
            Target: <strong className="font-mono-tech text-white">{targetLabel}</strong>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#cbd5e1]" htmlFor="sim-fault-mode">
              Fault Mode
            </label>
            <select
              id="sim-fault-mode"
              value={faultType}
              onChange={(e) => setFaultType(e.target.value as SimFaultType)}
              className="h-8 w-full rounded-lg border border-white/[0.14] bg-[#0b111e] px-2 text-[12px] text-white focus:border-[#a78bfa] focus:outline-none"
            >
              {compatibleModes.map((m) => (
                <option key={m.type} value={m.type}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Mode-specific validated parameters */}
          {faultType === "DNS_FAILURE" && (
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="dns-mode">
                  Resolver Mode
                </label>
                <select
                  id="dns-mode"
                  value={dnsMode}
                  onChange={(e) =>
                    setDnsMode(e.target.value as "TIMEOUT" | "SERVFAIL" | "NXDOMAIN" | "SLOW")
                  }
                  className="h-8 w-full rounded-lg border border-white/[0.14] bg-[#0b111e] px-2 text-[12px] text-white"
                >
                  <option value="TIMEOUT">TIMEOUT</option>
                  <option value="SERVFAIL">SERVFAIL</option>
                  <option value="NXDOMAIN">NXDOMAIN</option>
                  <option value="SLOW">SLOW</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="dns-delay">
                  Delay (ms)
                </label>
                <Input
                  id="dns-delay"
                  type="number"
                  min={0}
                  max={5000}
                  value={dnsDelayMs}
                  onChange={(e) => setDnsDelayMs(e.target.value)}
                  className="h-8 text-[12px]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="dns-rate">
                  Failure %
                </label>
                <Input
                  id="dns-rate"
                  type="number"
                  min={0}
                  max={100}
                  value={dnsRatePct}
                  onChange={(e) => setDnsRatePct(e.target.value)}
                  className="h-8 text-[12px]"
                />
              </div>
            </div>
          )}

          {faultType === "PACKET_LOSS" && (
            <div>
              <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="loss-pct">
                Drop Probability (1–100%)
              </label>
              <Input
                id="loss-pct"
                type="number"
                min={1}
                max={100}
                value={lossPct}
                onChange={(e) => setLossPct(e.target.value)}
                className="h-8 text-[12px]"
              />
            </div>
          )}

          {faultType === "LATENCY_SPIKE" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="lat-add">
                  Added RTT (ms)
                </label>
                <Input
                  id="lat-add"
                  type="number"
                  min={10}
                  max={2000}
                  value={addedMs}
                  onChange={(e) => setAddedMs(e.target.value)}
                  className="h-8 text-[12px]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="lat-jit">
                  Jitter (ms)
                </label>
                <Input
                  id="lat-jit"
                  type="number"
                  min={0}
                  max={500}
                  value={addedJitterMs}
                  onChange={(e) => setAddedJitterMs(e.target.value)}
                  className="h-8 text-[12px]"
                />
              </div>
            </div>
          )}

          {faultType === "LINK_CONGESTION" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="cong-mult">
                  Load Mult (1.1–3.0)
                </label>
                <Input
                  id="cong-mult"
                  type="number"
                  step="0.1"
                  min={1.1}
                  max={3.0}
                  value={loadMult}
                  onChange={(e) => setLoadMult(e.target.value)}
                  className="h-8 text-[12px]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] text-[#94a3b8]" htmlFor="cong-buf">
                  Queue Buffer (ms)
                </label>
                <Input
                  id="cong-buf"
                  type="number"
                  min={50}
                  max={500}
                  value={queueBufMs}
                  onChange={(e) => setQueueBufMs(e.target.value)}
                  className="h-8 text-[12px]"
                />
              </div>
            </div>
          )}

          {faultType === "CONNECTION_FAILURE" && (
            <p className="text-[11px] text-[#94a3b8]">
              Isolates the selected target with <code className="text-[#fca5a5]">hard_down=true</code>.
            </p>
          )}

          {errorMsg && <p className="text-[11.5px] text-[#f87171]">{errorMsg}</p>}

          <Button
            variant="violet-action"
            size="sm"
            className="w-full"
            disabled={!canInject || isBusy}
            onClick={() => setConfirmOpen(true)}
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            Review &amp; Inject Fault
          </Button>
        </div>
      )}

      {/* Opaque Handles Issued to This Operator (ADR-012: zero fault_type stored/shown) */}
      {opaqueHandles.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[#94a3b8]">
            Injected Handles (Opaque Receipts)
          </div>
          {opaqueHandles.map((h) => (
            <div
              key={h.faultHandleId}
              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-2"
            >
              <div className="min-w-0">
                <div className="truncate font-mono-tech text-[11px] text-white">
                  {h.targetLabel}
                </div>
                <div className="font-mono-tech text-[10px] text-[#64748b]">
                  Handle {h.faultHandleId.slice(0, 8)} · Tick {h.injectedAtTick}
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={isBusy}
                onClick={() => void onClearFault(h.faultHandleId)}
                className="h-7 px-2 text-[11px]"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                Clear
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Explicit Operator Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#f59e0b]" aria-hidden="true" />
              Confirm Simulated Fault Injection
            </DialogTitle>
            <DialogDescription>
              This action injects a deterministic simulated fault into{" "}
              <strong className="text-white">SIMULATED_ENGINE</strong> session{" "}
              <code className="text-[#c4b5fd]">{sessionState?.session_id.slice(0, 8)}</code>. Real
              local devices are never affected.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 rounded-xl border border-white/[0.1] bg-[#070b14] p-3 font-mono-tech text-[11.5px]">
            <div>
              <span className="text-[#94a3b8]">Target:</span>{" "}
              <span className="text-white">{targetLabel}</span>
            </div>
            <div>
              <span className="text-[#94a3b8]">Mode:</span>{" "}
              <span className="text-[#fcd34d]">{faultType}</span>
            </div>
            <div className="text-[10.5px] text-[#64748b]">
              Per ADR-012, the backend returns only an opaque handle receipt; downstream telemetry
              remains strictly blind to the injected fault type.
            </div>
          </div>

          <div className="mt-2 flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="violet-action"
              size="sm"
              disabled={isBusy}
              onClick={() => void handleConfirmedInject()}
            >
              Confirm Injection
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
