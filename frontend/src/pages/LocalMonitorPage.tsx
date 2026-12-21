import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Globe,
  Info,
  KeyRound,
  Network,
  Router,
  Settings2,
  ShieldOff,
  Trash2,
} from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { formatRelativeTime } from "@/lib/format";
import type { AgentSummaryResponse, TelemetrySeriesPoint, TimeWindow } from "@/lib/types";
import { useAuthSession, useLogoutMutation } from "@/hooks/use-auth";
import { useUiStore } from "@/stores/ui-store";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DrawerContent,
} from "@/components/ui/dialog";
import { FormField, Input } from "@/components/ui/input";
import { MetricStrip } from "@/components/ui/metric-strip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  EmptyState,
  ErrorPanel,
  MilestoneReadinessBanner,
  PermissionGate,
  Skeleton,
} from "@/components/ui/state-panels";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { TelemetryChartFrame } from "@/components/ui/telemetry-chart-frame";
import { TimeRangeControl } from "@/components/ui/time-range-control";
import { EnrollAgentDialog, RevokeAgentDialog } from "@/components/agents/AgentDialogs";
import { GatewayApplianceHero } from "@/components/spatial/GatewayApplianceHero";

function readNum(obj: Record<string, unknown> | undefined, key: string): number | null {
  const val = obj?.[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function readStr(obj: Record<string, unknown> | undefined, key: string): string | null {
  const val = obj?.[key];
  return typeof val === "string" && val.trim().length > 0 ? val : null;
}

function formatMetric(value: number | null | undefined, unit: string, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(decimals)}${unit}`;
}

export function LocalMonitorPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();
  const pushToast = useUiStore((s) => s.pushToast);

  const [selectedAgentId, setSelectedAgentId] = React.useState<string>("");
  const [timeWindow, setTimeWindow] = React.useState<TimeWindow>("1h");
  const [enrollOpen, setEnrollOpen] = React.useState(false);
  const [revokeTarget, setRevokeTarget] = React.useState<AgentSummaryResponse | null>(null);
  const [configOpen, setConfigOpen] = React.useState(false);

  const [cfgInterval, setCfgInterval] = React.useState("5");
  const [cfgTargets, setCfgTargets] = React.useState("1.1.1.1, 8.8.8.8");
  const [cfgDnsDomains, setCfgDnsDomains] = React.useState("example.com");
  const [cfgRefDns, setCfgRefDns] = React.useState("1.1.1.1");
  const [cfgError, setCfgError] = React.useState<string | null>(null);

  const canAccessReal = Boolean(session?.permissions.can_access_real_agents);

  const agentsQuery = useQuery({
    queryKey: ["agents"],
    queryFn: api.listAgents,
    enabled: canAccessReal,
    staleTime: 15_000,
  });

  const agents = agentsQuery.data?.items ?? [];
  const activeAgent =
    agents.find((a) => a.agent_id === selectedAgentId) ?? agents[0] ?? null;

  const seriesQuery = useQuery({
    queryKey: ["telemetry", "series", "REAL_AGENT", activeAgent?.agent_id ?? "", timeWindow],
    queryFn: ({ signal }) =>
      api.getTelemetrySeries(
        {
          source_type: "REAL_AGENT",
          agent_id: activeAgent!.agent_id,
          window: timeWindow,
          limit: 120,
        },
        signal,
      ),
    enabled: canAccessReal && Boolean(activeAgent?.agent_id),
    staleTime: 10_000,
    refetchInterval: 15_000,
  });

  const seriesItems: TelemetrySeriesPoint[] = seriesQuery.data?.items ?? [];
  const latestProbePoint = React.useMemo(
    () =>
      [...seriesItems]
        .reverse()
        .find(
          (p) =>
            p.gateway_rtt_ms !== null ||
            p.dns_rtt_ms !== null ||
            p.latency_avg_ms !== null ||
            p.internet_reachable !== null,
        ) ?? null,
    [seriesItems],
  );
  const latestSystemPoint = React.useMemo(
    () =>
      [...seriesItems]
        .reverse()
        .find(
          (p) =>
            p.probe_details?.collector === "system_metrics" ||
            p.throughput_rx_kbps !== null ||
            p.throughput_tx_kbps !== null,
        ) ?? null,
    [seriesItems],
  );
  const chartData = React.useMemo(
    () =>
      seriesItems
        .filter((p) => p.latency_avg_ms !== null || p.gateway_rtt_ms !== null)
        .map((p) => ({
          timestamp: new Date(p.recorded_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          primary: p.latency_avg_ms,
          secondary: p.gateway_rtt_ms,
        })),
    [seriesItems],
  );

  const cpuPct = readNum(latestSystemPoint?.probe_details, "cpu_overall_percent");
  const memPct = readNum(latestSystemPoint?.probe_details, "memory_utilization_pct");
  const connectivityState = readStr(latestProbePoint?.probe_details, "connectivity_state");
  const classificationSummary = readStr(latestProbePoint?.probe_details, "classification_summary");

  React.useEffect(() => {
    if (activeAgent && !selectedAgentId) {
      setSelectedAgentId(activeAgent.agent_id);
    }
  }, [activeAgent, selectedAgentId]);

  const openConfigDrawer = (agent: AgentSummaryResponse) => {
    setCfgInterval(String(agent.probe_config.interval_seconds ?? 5));
    setCfgTargets((agent.probe_config.ping_targets ?? ["1.1.1.1"]).join(", "));
    setCfgDnsDomains((agent.probe_config.dns_domains ?? ["example.com"]).join(", "));
    setCfgRefDns(agent.probe_config.reference_dns ?? "1.1.1.1");
    setCfgError(null);
    setConfigOpen(true);
  };

  const updateConfigMutation = useMutation({
    mutationFn: (payload: { agentId: string }) =>
      api.updateAgentConfig(payload.agentId, {
        interval_seconds: Number.parseInt(cfgInterval, 10),
        ping_targets: cfgTargets.split(",").map((s) => s.trim()).filter(Boolean),
        dns_domains: cfgDnsDomains.split(",").map((s) => s.trim()).filter(Boolean),
        reference_dns: cfgRefDns.trim(),
        probes_per_cycle: activeAgent?.probe_config.probes_per_cycle ?? 5,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["agents"] });
      setConfigOpen(false);
      pushToast({
        variant: "success",
        title: "Probe configuration updated",
        description: "Validated targets saved and queued for next agent heartbeat.",
      });
    },
    onError: (err) => {
      setCfgError(err instanceof ApiError ? err.message : "Could not save probe config.");
    },
  });

  const handleSwitchOperator = async () => {
    await logoutMutation.mutateAsync();
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Local Monitor"
        badge={<ProvenanceBadge source="REAL_AGENT" size="sm" />}
        subtitle="Real local Windows host diagnostics — strictly isolated from virtual simulations (DEC-006)."
        actions={
          canAccessReal ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeAgent && activeAgent.status !== "REVOKED" && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openConfigDrawer(activeAgent)}
                >
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Probe Config
                </Button>
              )}
              <Button size="sm" onClick={() => setEnrollOpen(true)}>
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Enroll Windows Agent
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Realistic 3D Local Hardware Visual Identity Prototype (NP-3D-GW-01, Lazy R3F v9) */}
      <GatewayApplianceHero
        status={activeAgent ? activeAgent.status : "NO_ACTIVE_AGENT"}
        agentName={activeAgent?.agent_name ?? null}
        osName={activeAgent?.os_name ?? null}
        agentVersion={activeAgent?.agent_version ?? null}
        lastHeartbeatLabel={
          activeAgent?.last_heartbeat_at
            ? formatRelativeTime(activeAgent.last_heartbeat_at)
            : "Never"
        }
      />

      {/* Read-Only & Non-Admin Capability Transparency Banner (SEC-004, SEC-005, LM-014) */}
      <div className="flex flex-wrap items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-[12.5px] text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" aria-hidden="true" />
        <p>
          <strong className="text-[var(--text-primary)]">Read-Only Host Posture:</strong>{" "}
          NetPhantom never modifies OS network configurations. Optional packet header metadata
          inspection (<span className="font-mono-tech">Scapy/tshark</span>) is disabled by default
          and requires explicit local host opt-in (cannot be triggered remotely).
        </p>
      </div>

      {/* Demo Sandbox Isolation Gate (DEC-003) */}
      {!canAccessReal ? (
        <Panel provenanceRail="real">
          <PanelBody>
            <PermissionGate
              title="No Local Agent Connected — Demo Sandbox Isolation"
              description="Real local agent enrollment, heartbeat controls, and live host metrics are strictly restricted to authenticated Operators (HTTP 403 enforced server-side). Simulated data is never displayed inside Local Monitor."
              onSwitchToOperator={() => void handleSwitchOperator()}
            />
          </PanelBody>
        </Panel>
      ) : agentsQuery.isLoading ? (
        <div aria-busy="true" className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : agentsQuery.isError ? (
        <ErrorPanel
          title="Unable to load enrolled local agents"
          message={
            agentsQuery.error instanceof ApiError
              ? agentsQuery.error.message
              : "Unexpected API error."
          }
          requestId={agentsQuery.error instanceof ApiError ? agentsQuery.error.requestId : undefined}
          onRetry={() => void agentsQuery.refetch()}
        />
      ) : agents.length === 0 ? (
        <Panel provenanceRail="real">
          <PanelHeader>
            <PanelTitle>Windows Local Agent Setup</PanelTitle>
            <StatusIndicator status="NO_ACTIVE_AGENT" />
          </PanelHeader>
          <PanelBody className="space-y-4">
            <EmptyState
              icon={Activity}
              title="No active local agent connected"
              description="Last heartbeat: never. Enroll a local Windows monitoring agent to generate a one-time SHA-256 hashed Bearer credential. No invented measurements are ever displayed while disconnected."
              action={
                <Button onClick={() => setEnrollOpen(true)}>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  Enroll Windows Agent
                </Button>
              }
            />
            <MilestoneReadinessBanner
              phaseLabel="Windows Agent Ready"
              title="Enroll & Connect Your Local Windows Monitoring Agent"
              description="Generate a one-time SHA-256 hashed Bearer credential, launch the standalone Python agent on your Windows host, and stream genuine psutil system metrics and read-only DNS/gateway/ICMP probes over HTTPS."
            />
          </PanelBody>
        </Panel>
      ) : (
        <>
          {/* Agent Selector & Metadata Bar */}
          <Panel provenanceRail="real">
            <PanelHeader>
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-[240px]">
                  <Select value={activeAgent?.agent_id ?? ""} onValueChange={setSelectedAgentId}>
                    <SelectTrigger aria-label="Select enrolled local agent">
                      <SelectValue placeholder="Select local agent" />
                    </SelectTrigger>
                    <SelectContent>
                      {agents.map((a) => (
                        <SelectItem key={a.agent_id} value={a.agent_id}>
                          {a.agent_name} ({a.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {activeAgent && <StatusIndicator status={activeAgent.status} />}
                {activeAgent && (
                  <Badge variant="rcode" size="sm">
                    {activeAgent.token_prefix}…
                  </Badge>
                )}
              </div>

              {activeAgent && activeAgent.status !== "REVOKED" && (
                <Button
                  variant="destructive-ghost"
                  size="sm"
                  onClick={() => setRevokeTarget(activeAgent)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Revoke Token
                </Button>
              )}
            </PanelHeader>

            {/* Stage-by-Stage 3-Segment Connectivity Health Bar (Genuine PostgreSQL Diagnostics) */}
            <div className="grid divide-y divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="p-4">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Router className="h-3.5 w-3.5" aria-hidden="true" />
                    1. Local Gateway
                  </span>
                  <StatusIndicator
                    status={
                      latestProbePoint?.gateway_rtt_ms !== null &&
                      latestProbePoint?.gateway_rtt_ms !== undefined
                        ? "ONLINE"
                        : "OFFLINE"
                    }
                    label={
                      latestProbePoint?.gateway_rtt_ms !== null &&
                      latestProbePoint?.gateway_rtt_ms !== undefined
                        ? "Reachable"
                        : "Awaiting Probe"
                    }
                  />
                </div>
                <p className="mt-1.5 font-mono-tech text-[13px] text-[var(--text-secondary)]">
                  RTT: {formatMetric(latestProbePoint?.gateway_rtt_ms, " ms")} · Loss:{" "}
                  {formatMetric(latestProbePoint?.gateway_loss_pct, "%")}
                </p>
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    2. DNS Resolver
                  </span>
                  <StatusIndicator
                    status={
                      latestProbePoint?.dns_rcode === "NOERROR"
                        ? "ONLINE"
                        : latestProbePoint?.dns_rcode
                          ? "DEGRADED"
                          : "OFFLINE"
                    }
                    label={latestProbePoint?.dns_rcode ?? "Awaiting Probe"}
                  />
                </div>
                <p className="mt-1.5 font-mono-tech text-[13px] text-[var(--text-secondary)]">
                  RTT: {formatMetric(latestProbePoint?.dns_rtt_ms, " ms")} · Resolver:{" "}
                  {latestProbePoint?.dns_resolver ?? activeAgent?.probe_config.reference_dns ?? "—"}
                </p>
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Network className="h-3.5 w-3.5" aria-hidden="true" />
                    3. Internet &amp; Classification
                  </span>
                  <StatusIndicator
                    status={
                      latestProbePoint?.internet_reachable === true
                        ? "ONLINE"
                        : latestProbePoint?.internet_reachable === false
                          ? "DEGRADED"
                          : "OFFLINE"
                    }
                    label={connectivityState ?? "Awaiting Probe"}
                  />
                </div>
                <p className="mt-1.5 font-mono-tech text-[13px] text-[var(--text-secondary)]">
                  Loss: {formatMetric(latestProbePoint?.packet_loss_pct, "%")} · Jitter:{" "}
                  {formatMetric(latestProbePoint?.jitter_ms, " ms")}
                </p>
                {classificationSummary && (
                  <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">
                    {classificationSummary}
                  </p>
                )}
              </div>
            </div>

            <MetricStrip
              ariaLabel="Selected local agent host metrics"
              items={[
                {
                  id: "lm-cpu-mem",
                  label: "Host CPU / Memory",
                  value:
                    cpuPct !== null || memPct !== null
                      ? `${formatMetric(cpuPct, "%")} / ${formatMetric(memPct, "%")}`
                      : "—",
                  sublabel: activeAgent?.os_name ?? "Host OS pending",
                  tone: cpuPct !== null ? "default" : "muted",
                },
                {
                  id: "lm-throughput",
                  label: "NIC Throughput (RX / TX)",
                  value:
                    latestSystemPoint?.throughput_rx_kbps !== null &&
                    latestSystemPoint?.throughput_rx_kbps !== undefined
                      ? `${formatMetric(latestSystemPoint.throughput_rx_kbps, " kbps")} / ${formatMetric(latestSystemPoint.throughput_tx_kbps, " kbps")}`
                      : "—",
                  sublabel:
                    latestSystemPoint?.interface_errors !== null &&
                    latestSystemPoint?.interface_errors !== undefined
                      ? `Errors/drops: ${latestSystemPoint.interface_errors}`
                      : `Interval ${activeAgent?.probe_config.interval_seconds ?? 5}s`,
                  tone: latestSystemPoint ? "default" : "muted",
                },
                {
                  id: "lm-hb",
                  label: "Last Heartbeat",
                  value: activeAgent?.last_heartbeat_at
                    ? formatRelativeTime(activeAgent.last_heartbeat_at)
                    : "Never",
                  sublabel: activeAgent?.agent_version
                    ? `Agent v${activeAgent.agent_version}`
                    : "Awaiting connection",
                  tone: activeAgent?.status === "ONLINE" ? "default" : "muted",
                },
                {
                  id: "lm-pkt",
                  label: "Packet Metadata",
                  value: activeAgent?.packet_inspection_opted_in ? "Opted In" : "Disabled",
                  sublabel: `${seriesItems.length} sample(s) in ${timeWindow}`,
                  tone: "muted",
                },
              ]}
            />

            <PanelBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tech text-[11.5px] text-[var(--text-muted)]">
                  PostgreSQL `network_metrics` · Source: REAL_AGENT
                </span>
                <TimeRangeControl value={timeWindow} onChange={setTimeWindow} />
              </div>

              {seriesQuery.isError ? (
                <ErrorPanel
                  title="Unable to load telemetry series"
                  message={
                    seriesQuery.error instanceof ApiError
                      ? seriesQuery.error.message
                      : "Unexpected error querying telemetry series."
                  }
                  requestId={
                    seriesQuery.error instanceof ApiError ? seriesQuery.error.requestId : undefined
                  }
                  onRetry={() => void seriesQuery.refetch()}
                />
              ) : seriesQuery.isLoading ? (
                <Skeleton className="h-56 w-full" />
              ) : (
                <TelemetryChartFrame
                  title="Host Latency, Gateway RTT & Jitter"
                  subtitle={`Real local OS measurements (${timeWindow}) · connectNulls=false`}
                  unit="ms"
                  source="REAL_AGENT"
                  primaryLabel="Avg Latency"
                  secondaryLabel="Gateway RTT"
                  data={chartData}
                  emptyTitle="Waiting for Verified Agent Telemetry"
                  emptyDescription="Agent credential is active on the backend. Live psutil interface counters, Windows ICMP latency/loss, gateway reachability, and dnspython telemetry populate automatically once the local agent streams its first batch."
                />
              )}

              {activeAgent?.status === "REVOKED" && (
                <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[#ef4444]/50 bg-[#341319]/60 px-3.5 py-2.5 text-[12.5px] text-[#fca5a5]">
                  <ShieldOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    This agent token was permanently revoked. Enroll a new agent credential to
                    resume local monitoring.
                  </span>
                </div>
              )}
            </PanelBody>
          </Panel>
        </>
      )}

      {/* Probe Config Slide-Over Drawer (FR-008, SEC-008) */}
      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DrawerContent side="right">
          <DialogHeader>
            <DialogTitle>Edit Probe Configuration</DialogTitle>
            <DialogDescription>
              Targets are validated server-side against SSRF and private-IP rules (SEC-008).
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {cfgError && (
              <div role="alert" className="rounded-[var(--radius-md)] border border-[#ef4444]/60 bg-[#341319] px-3 py-2 text-[12.5px] text-[#fca5a5]">
                {cfgError}
              </div>
            )}
            <FormField id="cfg-interval" label="Probe Interval (2–60s)">
              <Input
                id="cfg-interval"
                mono
                unit="sec"
                type="number"
                min={2}
                max={60}
                value={cfgInterval}
                onChange={(e) => setCfgInterval(e.target.value)}
              />
            </FormField>
            <FormField id="cfg-targets" label="Public Ping Targets (comma-separated)">
              <Input
                id="cfg-targets"
                mono
                value={cfgTargets}
                onChange={(e) => setCfgTargets(e.target.value)}
              />
            </FormField>
            <FormField id="cfg-domains" label="DNS Domains (comma-separated)">
              <Input
                id="cfg-domains"
                mono
                value={cfgDnsDomains}
                onChange={(e) => setCfgDnsDomains(e.target.value)}
              />
            </FormField>
            <FormField id="cfg-ref-dns" label="Reference DNS Resolver">
              <Input
                id="cfg-ref-dns"
                mono
                value={cfgRefDns}
                onChange={(e) => setCfgRefDns(e.target.value)}
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfigOpen(false)}>
              Cancel
            </Button>
            <Button
              loading={updateConfigMutation.isPending}
              onClick={() => activeAgent && updateConfigMutation.mutate({ agentId: activeAgent.agent_id })}
            >
              Save Probe Config
            </Button>
          </DialogFooter>
        </DrawerContent>
      </Dialog>

      <EnrollAgentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
      <RevokeAgentDialog agent={revokeTarget} onOpenChange={(o) => !o && setRevokeTarget(null)} />
    </div>
  );
}
