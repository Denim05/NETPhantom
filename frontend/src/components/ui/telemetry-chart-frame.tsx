import * as React from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, Table2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { ProvenanceBadge } from "./badge";
import { Button } from "./button";

export interface TimeSeriesPoint {
  timestamp: string;
  primary: number | null;
  secondary?: number | null;
}

interface TelemetryChartFrameProps {
  title: string;
  subtitle: string;
  unit: string;
  source: "REAL_AGENT" | "SIMULATED_ENGINE";
  primaryLabel: string;
  secondaryLabel?: string;
  data: TimeSeriesPoint[];
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: React.ReactNode;
  height?: number;
  className?: string;
}

/**
 * WCAG 2.2 AA accessible Recharts operational chart container per 06_COMPONENT_SPECIFICATION.md 2.17.
 * Never fabricates placeholder series: renders an honest empty well when `data.length === 0`.
 * Uses `connectNulls={false}` so real outage gaps remain truthfully visible.
 */
export function TelemetryChartFrame({
  title,
  subtitle,
  unit,
  source,
  primaryLabel,
  secondaryLabel,
  data,
  emptyTitle,
  emptyDescription,
  emptyAction,
  height = 220,
  className,
}: TelemetryChartFrameProps) {
  const [tableView, setTableView] = React.useState(false);

  return (
    <figure
      aria-label={`${title} (${subtitle})`}
      className={cn(
        "rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5",
        className,
      )}
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <figcaption className="text-[13px] font-semibold text-[var(--text-primary)]">
              {title}
            </figcaption>
            <ProvenanceBadge source={source} size="xs" />
          </div>
          <p className="mt-0.5 font-mono-tech text-[11.5px] text-[var(--text-muted)]">
            {subtitle} · Unit: {unit}
          </p>
        </div>

        {data.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setTableView((v) => !v)}
            aria-pressed={tableView}
            className="text-[11.5px]"
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            {tableView ? "Chart View" : "Table View"}
          </Button>
        )}
      </div>

      {data.length === 0 ? (
        <div
          style={{ minHeight: `${height}px` }}
          className="flex flex-col items-center justify-center rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 px-4 py-6 text-center"
        >
          <Activity className="h-5 w-5 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="mt-2 text-[13px] font-medium text-[var(--text-primary)]">{emptyTitle}</p>
          <p className="mt-1 max-w-[380px] text-[12px] text-[var(--text-secondary)]">
            {emptyDescription}
          </p>
          {emptyAction && <div className="mt-3">{emptyAction}</div>}
        </div>
      ) : tableView ? (
        <div style={{ maxHeight: `${height}px` }} className="overflow-auto rounded border border-[var(--border-subtle)]">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead className="sticky top-0 bg-[var(--bg-surface)] text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-3 py-1.5 font-medium">Timestamp</th>
                <th scope="col" className="px-3 py-1.5 text-right font-medium">{primaryLabel} ({unit})</th>
                {secondaryLabel && (
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">{secondaryLabel} ({unit})</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] font-mono-tech">
              {data.map((pt) => (
                <tr key={pt.timestamp}>
                  <td className="px-3 py-1.5 text-[var(--text-secondary)]">{pt.timestamp}</td>
                  <td className="px-3 py-1.5 text-right text-[var(--text-primary)]">
                    {pt.primary === null ? "—" : pt.primary.toFixed(1)}
                  </td>
                  {secondaryLabel && (
                    <td className="px-3 py-1.5 text-right text-[var(--text-secondary)]">
                      {pt.secondary === null || pt.secondary === undefined ? "—" : pt.secondary.toFixed(1)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ height: `${height}px` }} className="w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#1e2a42" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timestamp"
                stroke="#7c8fa9"
                tick={{ fill: "#7c8fa9", fontSize: 11, fontFamily: "JetBrains Mono, monospace" }}
                tickLine={false}
                axisLine={{ stroke: "#1e2a42" }}
              />
              <YAxis
                stroke="#7c8fa9"
                tick={{ fill: "#7c8fa9", fontSize: 11, fontFamily: "JetBrains Mono, monospace" }}
                tickLine={false}
                axisLine={false}
              />
              <RechartsTooltip
                contentStyle={{
                  backgroundColor: "#141d31",
                  border: "1px solid #2a3a57",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontFamily: "JetBrains Mono, monospace",
                  color: "#f1f5f9",
                }}
              />
              <Line
                type="monotone"
                dataKey="primary"
                name={primaryLabel}
                stroke={source === "REAL_AGENT" ? "#60a5fa" : "#a78bfa"}
                strokeWidth={2}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
              {secondaryLabel && (
                <Line
                  type="monotone"
                  dataKey="secondary"
                  name={secondaryLabel}
                  stroke="#2dd4bf"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}
