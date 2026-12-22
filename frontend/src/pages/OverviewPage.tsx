import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  FlaskConical,
  KeyRound,
  Network,
  Radio,
  ShieldCheck,
  X,
} from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatLatencyMs, formatPacketLossPct, formatRelativeTime } from "@/lib/format";
import { useAuthSession, useLogoutMutation } from "@/hooks/use-auth";
import { useUiStore } from "@/stores/ui-store";
import { PageHeader } from "@/components/layout/PageHeader";
import { ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { GlassSurface } from "@/components/ui/glass-surface";
import { MetricStrip } from "@/components/ui/metric-strip";
import { ErrorPanel, Skeleton } from "@/components/ui/state-panels";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { TelemetryChartFrame } from "@/components/ui/telemetry-chart-frame";
import { TimeRangeControl } from "@/components/ui/time-range-control";
import { EnrollAgentDialog } from "@/components/agents/AgentDialogs";

export function OverviewPage() {
  const navigate = useNavigate();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();

  const environmentScope = useUiStore((s) => s.environmentScope);
  const setEnvironmentScope = useUiStore((s) => s.setEnvironmentScope);
  const timeWindow = useUiStore((s) => s.timeWindow);
  const setTimeWindow = useUiStore((s) => s.setTimeWindow);
  const timezone = useUiStore((s) => s.timezone);
  const demoBannerDismissed = useUiStore((s) => s.demoBannerDismissed);
  const dismissDemoQuickStrip = useUiStore((s) => s.dismissDemoQuickStrip);
  const notifications = useUiStore((s) => s.notifications);

  const [enrollOpen, setEnrollOpen] = React.useState(false);

  const overviewQuery = useQuery({
    queryKey: ["telemetry", "overview"],
    queryFn: api.getOverview,
    staleTime: 10_000,
  });

  const simNetworksQuery = useQuery({
    queryKey: ["sim", "networks", "overview"],
    queryFn: () => api.listSimNetworks({ limit: 50, offset: 0 }),
    staleTime: 15_000,
  });

  const simSessionsQuery = useQuery({
    queryKey: ["sim", "sessions", "overview"],
    queryFn: () => api.listSimSessions({ limit: 20, offset: 0 }),
    staleTime: 10_000,
  });

  const simSeriesQuery = useQuery({
    queryKey: ["telemetry", "series", "SIMULATED_ENGINE", timeWindow],
    queryFn: ({ signal }) =>
      api.getTelemetrySeries(
        { source_type: "SIMULATED_ENGINE", window: timeWindow, limit: 60 },
        signal,
      ),
    staleTime: 10_000,
  });

  const simChartData = React.useMemo(() => {
    const items = simSeriesQuery.data?.items ?? [];
    return items.map((pt) => ({
      timestamp: new Date(pt.recorded_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      primary: pt.latency_avg_ms,
      secondary: pt.jitter_ms,
    }));
  }, [simSeriesQuery.data]);

  const latestSimSession = simSessionsQuery.data?.items?.[0] ?? null;
  const availableSimNetworksCount = simNetworksQuery.data?.total ?? 0;

  const isDemo = session?.session_mode === "DEMO_SANDBOX";
  const showReal = environmentScope === "split" || environmentScope === "real";
  const showSimulated = environmentScope === "split" || environmentScope === "simulated";
  const isSplit = environmentScope === "split";

  const handleSwitchOperator = async () => {
    await logoutMutation.mutateAsync();
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Overview"
        subtitle="Separated real local telemetry and virtual network simulation health — never blended into a single metric."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TimeRangeControl
              value={timeWindow}
              onChange={setTimeWindow}
              timezone={timezone}
            />

            {session?.permissions.can_enroll_agents && (
              <Button size="sm" onClick={() => setEnrollOpen(true)}>
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Enroll Agent
              </Button>
            )}
          </div>
        }
      />

      {/* Mobile Compact Real | Simulated Switcher (< 768px per 07_DASHBOARD_DESIGN.md Section 8) */}
      <div
        role="group"
        aria-label="Mobile environment scope"
        className="grid grid-cols-2 gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5 md:hidden"
      >
        <button
          type="button"
          onClick={() => setEnvironmentScope("real", true)}
          aria-pressed={environmentScope === "real"}
          className={cn(
            "flex min-h-[40px] items-center justify-center gap-1.5 rounded-[4px] text-[12.5px] font-medium cursor-pointer",
            environmentScope === "real"
              ? "bg-[var(--bg-elevated)] text-[#6ee7b7]"
              : "text-[var(--text-secondary)]",
          )}
        >
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          Real Local
        </button>
        <button
          type="button"
          onClick={() => setEnvironmentScope("simulated", true)}
          aria-pressed={environmentScope === "simulated" || environmentScope === "split"}
          className={cn(
            "flex min-h-[40px] items-center justify-center gap-1.5 rounded-[4px] text-[12.5px] font-medium cursor-pointer",
            environmentScope === "simulated" || environmentScope === "split"
              ? "bg-[var(--bg-elevated)] text-[#c4b5fd]"
              : "text-[var(--text-secondary)]",
          )}
        >
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          Simulated Lab
        </button>
      </div>

      {/* Dismissible Demo Sandbox Quick Launch Strip (Glass Level 1) */}
      {isDemo && !demoBannerDismissed && (
        <GlassSurface
          level={1}
          provenanceSheen="simulated"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#fcd34d]" aria-hidden="true" />
            <span className="font-medium text-[var(--text-primary)]">Demo Sandbox Quick Tour:</span>
            <span className="text-[var(--text-secondary)]">
              Inspect NetPhantom&apos;s isolated simulated inventory, workbench layout, and 5-tier AI evidence architecture.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="violet-action" size="sm" asChild>
              <Link to="/sim">
                <Network className="h-3.5 w-3.5" aria-hidden="true" />
                PhantomSim
              </Link>
            </Button>
            <Button variant="secondary" size="sm" asChild>
              <Link to="/ai">
                <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
                PhantomAI
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={dismissDemoQuickStrip}
              aria-label="Dismiss quick tour banner"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </GlassSurface>
      )}

      {/* Error State */}
      {overviewQuery.isError && (
        <ErrorPanel
          title="Unable to load overview telemetry"
          message={
            overviewQuery.error instanceof ApiError
              ? overviewQuery.error.message
              : "Unexpected API error while loading overview metrics."
          }
          requestId={
            overviewQuery.error instanceof ApiError ? overviewQuery.error.requestId : undefined
          }
          onRetry={() => void overviewQuery.refetch()}
        />
      )}

      {/* Loading Skeleton */}
      {overviewQuery.isLoading && (
        <div
          aria-busy="true"
          aria-label="Loading overview telemetry"
          className={cn("grid gap-4", isSplit ? "xl:grid-cols-2" : "grid-cols-1")}
        >
          {[0, 1].map((idx) => (
            <Panel key={idx}>
              <PanelHeader>
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-5 w-24" />
              </PanelHeader>
              <div className="grid grid-cols-2 gap-3 border-b border-[var(--border-subtle)] p-4 sm:grid-cols-4">
                {[0, 1, 2, 3].map((k) => (
                  <Skeleton key={k} className="h-12 w-full" />
                ))}
              </div>
              <PanelBody>
                <Skeleton className="h-[220px] w-full" />
              </PanelBody>
            </Panel>
          ))}
        </div>
      )}

      {/* Dual Strictly Separated Operational Zones (FR-001, DEC-006) */}
      {overviewQuery.data && (
        <div className={cn("grid gap-4", isSplit ? "xl:grid-cols-2" : "grid-cols-1")}>
          {/* ZONE A — REAL LOCAL ENVIRONMENT */}
          {showReal && (
            <Panel provenanceRail="real">
              <PanelHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <PanelTitle>Real Local Environment</PanelTitle>
                  <ProvenanceBadge source="REAL_AGENT" />
                </div>
                <div className="flex items-center gap-3">
                  <StatusIndicator status={overviewQuery.data.real.status} />
                  <Link
                    to="/local-monitor"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#60a5fa] hover:underline"
                  >
                    Open Console
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </PanelHeader>

              <MetricStrip
                ariaLabel="Real local environment metrics"
                items={[
                  {
                    id: "real-latency",
                    label: "Avg Latency",
                    value: formatLatencyMs(overviewQuery.data.real.avg_latency_ms),
                    sublabel: overviewQuery.data.real.last_updated_at
                      ? `Updated ${formatRelativeTime(overviewQuery.data.real.last_updated_at)}`
                      : "No heartbeat",
                    tone: overviewQuery.data.real.avg_latency_ms === null ? "muted" : "default",
                  },
                  {
                    id: "real-loss",
                    label: "Packet Loss",
                    value: formatPacketLossPct(overviewQuery.data.real.packet_loss_pct),
                    sublabel: `Window: ${timeWindow}`,
                    tone: overviewQuery.data.real.packet_loss_pct === null ? "muted" : "default",
                  },
                  {
                    id: "real-jitter",
                    label: "Jitter",
                    value: formatLatencyMs(overviewQuery.data.real.jitter_ms),
                    sublabel: "RFC 3550 variance",
                    tone: overviewQuery.data.real.jitter_ms === null ? "muted" : "default",
                  },
                  {
                    id: "real-agents",
                    label: "Active Agents",
                    value:
                      overviewQuery.data.real.online_agents === null
                        ? "Locked"
                        : `${overviewQuery.data.real.online_agents} / ${overviewQuery.data.real.total_agents ?? 0}`,
                    sublabel:
                      overviewQuery.data.real.active_incidents === null
                        ? "Demo isolation active"
                        : `${overviewQuery.data.real.active_incidents} active incidents`,
                    tone: overviewQuery.data.real.online_agents === null ? "degraded" : "default",
                  },
                ]}
              />

              <PanelBody>
                <TelemetryChartFrame
                  title="Real Network Latency & Loss Trend"
                  subtitle={`Last ${timeWindow} · 5s probe interval · Real OS Measurements`}
                  unit="ms"
                  source="REAL_AGENT"
                  primaryLabel="Avg Latency"
                  secondaryLabel="Jitter"
                  data={[]}
                  height={isSplit ? 210 : 260}
                  emptyTitle={
                    overviewQuery.data.real.status === "LOCKED_IN_DEMO_SANDBOX"
                      ? "Real Agent Controls Locked in Demo Sandbox"
                      : "No Active Local Agent Connected"
                  }
                  emptyDescription={overviewQuery.data.real.notice}
                  emptyAction={
                    isDemo ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleSwitchOperator()}
                      >
                        Switch to Operator Login
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => setEnrollOpen(true)}>
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Enroll Windows Agent
                      </Button>
                    )
                  }
                />
              </PanelBody>
            </Panel>
          )}

          {/* ZONE B — VIRTUAL LAB ENVIRONMENT */}
          {showSimulated && (
            <Panel provenanceRail="simulated">
              <PanelHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <PanelTitle>Virtual Lab Environment</PanelTitle>
                  <ProvenanceBadge source="SIMULATED_ENGINE" />
                </div>
                <div className="flex items-center gap-3">
                  <StatusIndicator status={overviewQuery.data.simulated.status} />
                  <Link
                    to="/sim"
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#a78bfa] hover:underline"
                  >
                    Open PhantomSim
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </PanelHeader>

              <MetricStrip
                ariaLabel="Simulated virtual lab metrics"
                items={[
                  {
                    id: "sim-latency",
                    label: "Avg Latency",
                    value: formatLatencyMs(overviewQuery.data.simulated.avg_latency_ms),
                    sublabel: overviewQuery.data.simulated.last_updated_at
                      ? `Updated ${formatRelativeTime(overviewQuery.data.simulated.last_updated_at)}`
                      : "No active ticks",
                    tone:
                      overviewQuery.data.simulated.avg_latency_ms === null ? "muted" : "default",
                  },
                  {
                    id: "sim-loss",
                    label: "Packet Loss",
                    value: formatPacketLossPct(overviewQuery.data.simulated.packet_loss_pct),
                    sublabel: `Window: ${timeWindow}`,
                    tone:
                      overviewQuery.data.simulated.packet_loss_pct === null ? "muted" : "default",
                  },
                  {
                    id: "sim-nodes",
                    label: "Virtual Nodes",
                    value: String(overviewQuery.data.simulated.virtual_nodes),
                    sublabel: `${availableSimNetworksCount} networks · ${overviewQuery.data.simulated.active_sessions} active sessions`,
                    tone: "default",
                  },
                  {
                    id: "sim-incidents",
                    label: "Latest Session",
                    value: latestSimSession ? latestSimSession.status : "IDLE",
                    sublabel: latestSimSession
                      ? `Tick ${latestSimSession.current_tick} · ${formatRelativeTime(latestSimSession.last_activity_at)}`
                      : `${overviewQuery.data.simulated.active_incidents} active incidents`,
                    tone:
                      latestSimSession?.status === "RUNNING"
                        ? "default"
                        : overviewQuery.data.simulated.active_incidents > 0
                          ? "degraded"
                          : "muted",
                  },
                ]}
              />

              <PanelBody>
                <TelemetryChartFrame
                  title="Simulated Network Performance Trend"
                  subtitle={`Last ${timeWindow} · 1s deterministic tick · Virtual Lab (${simChartData.length} samples)`}
                  unit="ms"
                  source="SIMULATED_ENGINE"
                  primaryLabel="Simulated RTT"
                  secondaryLabel="Jitter"
                  data={simChartData}
                  height={isSplit ? 210 : 260}
                  emptyTitle="No Persisted Simulation Telemetry in Window"
                  emptyDescription={`${overviewQuery.data.simulated.notice} Start a session in PhantomSim to stream deterministic SIMULATED_ENGINE telemetry.`}
                  emptyAction={
                    <Button variant="violet-action" size="sm" asChild>
                      <Link to="/sim">
                        <Network className="h-3.5 w-3.5" aria-hidden="true" />
                        Open PhantomSim Workbench
                      </Link>
                    </Button>
                  }
                />
              </PanelBody>
            </Panel>
          )}
        </div>
      )}

      {/* Lower 12-Col Operational Row (8 + 4 Desktop) */}
      <div className="grid gap-4 xl:grid-cols-12">
        <Panel className="xl:col-span-8">
          <PanelHeader>
            <PanelTitle>Active Anomalies &amp; Incidents</PanelTitle>
            <Link
              to="/detect"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#60a5fa] hover:underline"
            >
              Open PhantomDetect
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </PanelHeader>
          <PanelBody>
            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-inset)]/50 px-4 py-8 text-center">
              <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                No active anomalies or open incidents
              </p>
              <p className="mx-auto mt-1 max-w-[460px] text-[12.5px] text-[var(--text-secondary)]">
                Every incident row will display explicit <span className="text-[#6ee7b7]">REAL AGENT</span>{" "}
                or <span className="text-[#c4b5fd]">SIMULATED</span> provenance, Isolation Forest
                deviation scores, and deterministic confidence once telemetry and ML pipelines connect
                in Phases 4–6.
              </p>
            </div>
          </PanelBody>
        </Panel>

        <Panel className="xl:col-span-4 flex flex-col justify-between">
          <div>
            <PanelHeader>
              <PanelTitle>Recent Activity &amp; Quick Actions</PanelTitle>
            </PanelHeader>
            <PanelBody className="space-y-3">
              {notifications.length === 0 ? (
                <p className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-3 text-[12px] text-[var(--text-secondary)]">
                  No operational events recorded in this session yet. Real-time events stream via
                  cursor-based HTTP polling.
                </p>
              ) : (
                <ul className="space-y-2">
                  {notifications.slice(0, 4).map((ev) => (
                    <li
                      key={ev.id}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <ProvenanceBadge source={ev.source} size="xs" />
                        <span className="font-mono-tech text-[10.5px] text-[var(--text-muted)]">
                          {formatRelativeTime(ev.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 text-[12px] font-medium text-[var(--text-primary)]">
                        {ev.title}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <Button variant="secondary" size="md" asChild className="w-full justify-between">
                  <Link to="/local-monitor">
                    <span className="inline-flex items-center gap-2">
                      <Activity className="h-4 w-4 text-[#34d399]" aria-hidden="true" />
                      Open Local Monitor
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="secondary" size="md" asChild className="w-full justify-between">
                  <Link to="/sim">
                    <span className="inline-flex items-center gap-2">
                      <Network className="h-4 w-4 text-[#a78bfa]" aria-hidden="true" />
                      Inspect PhantomSim
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="secondary" size="md" asChild className="w-full justify-between">
                  <Link to="/ai">
                    <span className="inline-flex items-center gap-2">
                      <BrainCircuit className="h-4 w-4 text-[#60a5fa]" aria-hidden="true" />
                      Open PhantomAI Workbench
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </PanelBody>
          </div>
        </Panel>
      </div>

      <EnrollAgentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
    </div>
  );
}
