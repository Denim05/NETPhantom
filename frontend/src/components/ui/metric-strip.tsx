import { cn } from "@/lib/cn";

export interface MetricItem {
  id: string;
  label: string;
  value: string;
  sublabel?: string;
  tone?: "default" | "healthy" | "degraded" | "critical" | "muted";
}

interface MetricStripProps {
  items: MetricItem[];
  columns?: 2 | 3 | 4;
  size?: "sm" | "md";
  className?: string;
  ariaLabel?: string;
}

/**
 * Unified horizontal operational metric strip separated by crisp 1px hairlines
 * per docs/design/06_COMPONENT_SPECIFICATION.md 2.16 & 07_DASHBOARD_DESIGN.md.
 * Avoids redundant nested floating KPI cards.
 */
export function MetricStrip({
  items,
  columns = 4,
  size = "md",
  className,
  ariaLabel = "Telemetry metrics",
}: MetricStripProps) {
  return (
    <dl
      aria-label={ariaLabel}
      className={cn(
        "grid divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] bg-[var(--bg-inset)]/50",
        columns === 4 && "grid-cols-2 sm:grid-cols-4 sm:divide-x",
        columns === 3 && "grid-cols-1 sm:grid-cols-3 sm:divide-x",
        columns === 2 && "grid-cols-2 divide-x",
        className,
      )}
    >
      {items.map((item, idx) => (
        <div
          key={item.id}
          className={cn(
            "px-3.5 py-3",
            columns === 4 && idx >= 2 && "border-t border-[var(--border-subtle)] sm:border-t-0",
            columns === 4 && idx % 2 === 1 && "border-l border-[var(--border-subtle)] sm:border-l-0",
            columns === 3 && idx >= 1 && "border-t border-[var(--border-subtle)] sm:border-t-0",
          )}
        >
          <dt className="truncate text-[11.5px] font-medium text-[var(--text-muted)]">
            {item.label}
          </dt>
          <dd
            className={cn(
              "mt-1 truncate",
              size === "md" ? "type-kpi-md" : "font-mono-tech text-[15px] font-semibold",
              item.tone === "healthy" && "text-[#34d399]",
              item.tone === "degraded" && "text-[#fbbf24]",
              item.tone === "critical" && "text-[#f87171]",
              item.tone === "muted" && "text-[var(--text-muted)]",
              (!item.tone || item.tone === "default") && "text-[var(--text-primary)]",
            )}
          >
            {item.value}
          </dd>
          {item.sublabel && (
            <p className="mt-0.5 truncate font-mono-tech text-[11px] text-[var(--text-muted)]">
              {item.sublabel}
            </p>
          )}
        </div>
      ))}
    </dl>
  );
}
