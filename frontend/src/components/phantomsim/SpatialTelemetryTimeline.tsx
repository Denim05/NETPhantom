import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity } from "lucide-react";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/state-panels";
import type { ObservableTelemetryItem, SessionStateResponse } from "@/lib/types";

export interface SpatialTelemetryTimelineProps {
  sessionState: SessionStateResponse | null;
  telemetryItems: ObservableTelemetryItem[];
  selectedNodeKey: string | null;
  isLoading: boolean;
  errorMessage: string | null;
}

/**
 * Opaque-surface Orbit-inspired Recharts telemetry timeline & per-device comparison.
 * Renders strictly genuine PostgreSQL-persisted ObservableTelemetryItem records.
 * Never fabricates chart data when empty, loading, or errored.
 */
export function SpatialTelemetryTimeline({
  sessionState,
  telemetryItems,
  selectedNodeKey,
  isLoading,
  errorMessage,
}: SpatialTelemetryTimelineProps) {
  const chartData = React.useMemo(() => {
    const filtered = selectedNodeKey
      ? telemetryItems.filter((item) => item.node_key === selectedNodeKey)
      : telemetryItems;

    // Group by tick ascending for clean deterministic timeline
    const byTick = new Map<
      number,
      { tick: number; rtts: number[]; losses: number[]; rxKbps: number[] }
    >();
    for (const item of filtered) {
      const t = item.tick ?? 0;
      const bucket = byTick.get(t) ?? { tick: t, rtts: [], losses: [], rxKbps: [] };
      if (item.latency_avg_ms !== null) bucket.rtts.push(item.latency_avg_ms);
      if (item.packet_loss_pct !== null) bucket.losses.push(item.packet_loss_pct);
      if (item.throughput_rx_kbps !== null) bucket.rxKbps.push(item.throughput_rx_kbps);
      byTick.set(t, bucket);
    }

    return Array.from(byTick.values())
      .sort((a, b) => a.tick - b.tick)
      .map((b) => ({
        tick: `T${b.tick}`,
        latencyMs:
          b.rtts.length > 0
            ? Number((b.rtts.reduce((x, y) => x + y, 0) / b.rtts.length).toFixed(2))
            : null,
        lossPct:
          b.losses.length > 0
            ? Number((b.losses.reduce((x, y) => x + y, 0) / b.losses.length).toFixed(2))
            : null,
        throughputMbps:
          b.rxKbps.length > 0
            ? Number((b.rxKbps.reduce((x, y) => x + y, 0) / 1000).toFixed(2))
            : null,
      }));
  }, [telemetryItems, selectedNodeKey]);

  return (
    <Panel provenanceRail="simulated" className="bg-[#080d18]">
      <PanelHeader>
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#a78bfa]" aria-hidden="true" />
          <PanelTitle>
            Session Telemetry Timeline{" "}
            {selectedNodeKey ? `· ${selectedNodeKey}` : "· All Virtual Devices"}
          </PanelTitle>
        </div>
        <span className="font-mono-tech text-[11px] text-[#94a3b8]">
          {chartData.length} ticks persisted
        </span>
      </PanelHeader>
      <PanelBody>
        {errorMessage ? (
          <div role="alert" className="rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 p-3 text-[12px] text-[#fecaca]">
            {errorMessage}
          </div>
        ) : isLoading && chartData.length === 0 ? (
          <div className="flex h-[220px] items-center justify-center font-mono-tech text-[12px] text-[#94a3b8]">
            Loading persisted simulation telemetry…
          </div>
        ) : !sessionState || chartData.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No simulation telemetry recorded yet"
            description="Create a simulation session and advance ticks to observe real PostgreSQL-persisted latency, packet loss, and throughput timelines."
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Latency & Packet Loss Chart (Opaque Surface) */}
            <div className="rounded-xl border border-white/[0.08] bg-[#050810] p-3">
              <div className="mb-2 flex items-center justify-between font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                <span>Latency (ms) &amp; Packet Loss (%)</span>
                <span className="text-[#c4b5fd]">SIMULATED_ENGINE</span>
              </div>
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                    <XAxis dataKey="tick" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={10} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b111e",
                        border: "1px solid rgba(255,255,255,0.14)",
                        borderRadius: "8px",
                        fontSize: "11px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="latencyMs"
                      name="Latency (ms)"
                      stroke="#8b5cf6"
                      fill="#8b5cf6"
                      fillOpacity={0.22}
                      strokeWidth={2}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="lossPct"
                      name="Packet Loss (%)"
                      stroke="#f59e0b"
                      fill="#f59e0b"
                      fillOpacity={0.14}
                      strokeWidth={1.75}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Throughput Timeline (Opaque Surface) */}
            <div className="rounded-xl border border-white/[0.08] bg-[#050810] p-3">
              <div className="mb-2 flex items-center justify-between font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                <span>Aggregate Throughput (Mbps)</span>
                <span className="text-[#6ee7b7]">Observed Load</span>
              </div>
              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" />
                    <XAxis dataKey="tick" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={10} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b111e",
                        border: "1px solid rgba(255,255,255,0.14)",
                        borderRadius: "8px",
                        fontSize: "11px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="throughputMbps"
                      name="Throughput (Mbps)"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.2}
                      strokeWidth={2}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </PanelBody>
    </Panel>
  );
}
