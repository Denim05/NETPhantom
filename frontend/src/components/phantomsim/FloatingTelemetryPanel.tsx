import * as React from "react";
import {
  computeDeterministicReadiness,
  EditorialStatTile,
  RadialHealthGauge,
} from "@/components/spatial/orbit-telemetry";
import { SpatialPanel } from "@/components/spatial/primitives";
import type { SessionStateResponse } from "@/lib/types";

export interface FloatingTelemetryPanelProps {
  sessionState: SessionStateResponse | null;
  isLoading: boolean;
}

/**
 * Orbit-inspired product-led telemetry summary panel for PhantomSim.
 * Computes readiness, average latency, packet loss, and peak link utilization strictly
 * from actual backend SessionStateResponse data (never fabricates metrics).
 */
export function FloatingTelemetryPanel({
  sessionState,
  isLoading,
}: FloatingTelemetryPanelProps) {
  const summary = React.useMemo(() => {
    if (!sessionState || sessionState.node_metrics.length === 0) {
      return {
        avgRtt: null as number | null,
        avgLoss: null as number | null,
        peakUtil: null as number | null,
        dnsFailures: 0,
        readiness: computeDeterministicReadiness({
          agentOnline: false,
          gatewayRttMs: null,
          dnsRcode: null,
          dnsRttMs: null,
          latencyAvgMs: null,
          packetLossPct: null,
        }),
      };
    }

    const rtts = sessionState.node_metrics
      .map((m) => m.latency_avg_ms)
      .filter((v): v is number => v !== null);
    const losses = sessionState.node_metrics
      .map((m) => m.packet_loss_pct)
      .filter((v): v is number => v !== null);
    const utils = sessionState.link_statuses.map((l) => l.utilization_pct);
    const dnsRcodes = sessionState.node_metrics
      .map((m) => m.dns_rcode)
      .filter((v): v is string => v !== null);

    const avgRtt = rtts.length > 0 ? rtts.reduce((a, b) => a + b, 0) / rtts.length : null;
    const avgLoss = losses.length > 0 ? losses.reduce((a, b) => a + b, 0) / losses.length : null;
    const peakUtil = utils.length > 0 ? Math.max(...utils) : null;
    const dnsFailures = dnsRcodes.filter((rc) => rc !== "NOERROR").length;
    const worstDns = dnsFailures > 0 ? (dnsRcodes.find((rc) => rc !== "NOERROR") ?? "SERVFAIL") : (dnsRcodes[0] ?? null);

    const readiness = computeDeterministicReadiness({
      agentOnline: sessionState.status !== "STOPPED",
      gatewayRttMs: avgRtt,
      dnsRcode: worstDns,
      dnsRttMs: avgRtt,
      latencyAvgMs: avgRtt,
      packetLossPct: avgLoss,
    });

    return { avgRtt, avgLoss, peakUtil, dnsFailures, readiness };
  }, [sessionState]);

  return (
    <SpatialPanel provenance="simulated" className="p-4 sm:p-5">
      <div className="grid items-center gap-4 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center lg:col-span-3">
          <RadialHealthGauge
            score={summary.readiness.score}
            band={summary.readiness.band}
            label="Topology Health"
            sublabel={
              isLoading
                ? "Fetching simulation telemetry…"
                : sessionState
                  ? summary.readiness.summary
                  : "Create a session to measure topology health."
            }
            size={154}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-9 xl:grid-cols-4">
          <EditorialStatTile
            label="Mean Path Latency"
            value={summary.avgRtt !== null ? summary.avgRtt.toFixed(1) : "—"}
            unit="ms"
            sublabel={sessionState ? `Tick ${sessionState.current_tick}` : "No active session"}
            accent="violet"
          />
          <EditorialStatTile
            label="Mean Packet Loss"
            value={summary.avgLoss !== null ? summary.avgLoss.toFixed(1) : "—"}
            unit="%"
            sublabel={summary.avgLoss !== null && summary.avgLoss > 0 ? "Loss detected" : "Nominal"}
            accent={summary.avgLoss !== null && summary.avgLoss >= 5 ? "amber" : "emerald"}
          />
          <EditorialStatTile
            label="Peak Link Utilization"
            value={summary.peakUtil !== null ? summary.peakUtil.toFixed(1) : "—"}
            unit="%"
            sublabel={`${sessionState?.link_statuses.length ?? 0} links observed`}
            accent={summary.peakUtil !== null && summary.peakUtil >= 85 ? "amber" : "blue"}
          />
          <EditorialStatTile
            label="DNS Resolver Alerts"
            value={sessionState ? String(summary.dnsFailures) : "—"}
            unit={summary.dnsFailures === 1 ? "node" : "nodes"}
            sublabel={
              sessionState
                ? summary.dnsFailures > 0
                  ? "Non-NOERROR responses"
                  : "All resolvers NOERROR"
                : "Awaiting telemetry"
            }
            accent={summary.dnsFailures > 0 ? "amber" : "emerald"}
          />
        </div>
      </div>
    </SpatialPanel>
  );
}
