import { cn } from "@/lib/cn";

const LEGEND_ITEMS = [
  { label: "Normal", dotClass: "bg-[#10b981]", desc: "UP · Nominal" },
  { label: "Degraded", dotClass: "bg-[#f59e0b]", desc: "High loss / congestion" },
  { label: "Disconnected", dotClass: "bg-[#ef4444]", desc: "DOWN · Link outage" },
  { label: "Unknown", dotClass: "bg-[#475569]", desc: "Idle / unmeasured" },
] as const;

export interface SpatialConnectionLegendProps {
  className?: string;
}

/**
 * Compact, accessible connection-state legend explaining spatial link visuals.
 */
export function SpatialConnectionLegend({ className }: SpatialConnectionLegendProps) {
  return (
    <div
      role="group"
      aria-label="Spatial connection health legend"
      className={cn(
        "flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-xl border border-white/[0.1] bg-[#090e1a]/88 px-3 py-1.5 backdrop-blur-md",
        className,
      )}
    >
      {LEGEND_ITEMS.map((item) => (
        <div key={item.label} className="inline-flex items-center gap-1.5" title={item.desc}>
          <span className={cn("h-2 w-2 rounded-full", item.dotClass)} aria-hidden="true" />
          <span className="font-mono-tech text-[10.5px] text-[#cbd5e1]">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
