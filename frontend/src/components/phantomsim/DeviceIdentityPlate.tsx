import { HARDWARE_ASSET_REGISTRY } from "@/components/spatial/hardware-registry";
import { HardwareStatusIndicator } from "@/components/spatial/primitives";
import {
  resolveHardwareModelForNode,
  resolveNodeVisualState,
} from "@/components/spatial/phantomsim/layout";
import { Badge } from "@/components/ui/badge";
import type { SimulationNodeResponse, TickNodeMetric } from "@/lib/types";

export interface DeviceIdentityPlateProps {
  node: SimulationNodeResponse;
  metric: TickNodeMetric | undefined;
  sessionActive: boolean;
}

/**
 * Technical hardware identity plate displaying authentic hardware registry metadata,
 * IP identity, node role, and observable operational status.
 */
export function DeviceIdentityPlate({
  node,
  metric,
  sessionActive,
}: DeviceIdentityPlateProps) {
  const visual = resolveHardwareModelForNode(node);
  const status = resolveNodeVisualState(metric, sessionActive);
  const meta = visual.kind === "hardware" ? HARDWARE_ASSET_REGISTRY[visual.assetId] : null;

  return (
    <div className="rounded-xl border border-white/[0.1] bg-[#070b14]/95 p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-display text-[15px] font-semibold leading-tight text-white">
            {node.label}
          </div>
          <div className="mt-0.5 font-mono-tech text-[11px] text-[#94a3b8]">
            {node.ip_label} · {node.node_key}
          </div>
        </div>
        <HardwareStatusIndicator status={status} />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Badge variant="simulated" size="sm">
          {node.node_type.replace("_", " ").toUpperCase()}
        </Badge>
        {node.is_gateway && (
          <Badge variant="info" size="sm">
            GATEWAY
          </Badge>
        )}
        {meta ? (
          <Badge variant="neutral" size="sm">
            {meta.modelCode}
          </Badge>
        ) : (
          <Badge variant="neutral" size="sm">
            SCHEMATIC FALLBACK
          </Badge>
        )}
      </div>

      {meta && (
        <p className="mt-2 text-[11.5px] leading-relaxed text-[#94a3b8]">
          <span className="font-medium text-[#cbd5e1]">{meta.name}</span> — {meta.formFactor}
        </p>
      )}
    </div>
  );
}
