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
import type { AgentSummaryResponse } from "@/lib/types";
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
import { EnrollAgentDialog, RevokeAgentDialog } from "@/components/agents/AgentDialogs";
import { GatewayApplianceHero } from "@/components/spatial/GatewayApplianceHero";

export function LocalMonitorPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();
  const pushToast = useUiStore((s) => s.pushToast);

  const [selectedAgentId, setSelectedAgentId] = React.useState<string>("");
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
              phaseLabel="Phase 4 Roadmap"
              title="Enrollment & Token Lifecycle Ready Today — Host Probe Runtime Ships in Phase 4"
              description="You can enroll agents, issue one-time Bearer tokens, configure SSRF-validated probe targets, and revoke credentials right now. Live psutil/ICMP/TCP/dnspython telemetry streaming from Windows hosts activates in Phase 4."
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

            {/* Stage-by-Stage 3-Segment Connectivity Health Bar (08_LOCAL_MONITOR_DESIGN.md) */}
            <div className="grid divide-y divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="p-4">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Router className="h-3.5 w-3.5" aria-hidden="true" />
                    1. Local Gateway
                  </span>
                  <StatusIndicator status="OFFLINE" label="Awaiting Agent" />
                </div>
                <p className="mt-1.5 font-mono-tech text-[13px] text-[var(--text-muted)]">
                  RTT: — · Loss: —
                </p>
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    2. DNS Resolver
                  </span>
                  <StatusIndicator status="OFFLINE" label="Awaiting Agent" />
                </div>
                <p className="mt-1.5 font-mono-tech text-[13px] text-[var(--text-muted)]">
                  Ref: {activeAgent?.probe_config.reference_dns ?? "1.1.1.1"} · RCODE: —
                </p>
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Network className="h-3.5 w-3.5" aria-hidden="true" />
                    3. Internet Reachability
                  </span>
                  <StatusIndicator status="OFFLINE" label="Awaiting Agent" />
                </div>
                <p className="mt-1.5 font-mono-tech text-[13px] text-[var(--text-muted)]">
                  Targets: {(activeAgent?.probe_config.ping_targets ?? []).join(", ") || "—"}
                </p>
              </div>
            </div>

            <MetricStrip
              ariaLabel="Selected local agent metadata"
              items={[
                {
                  id: "lm-hb",
                  label: "Last Heartbeat",
                  value: activeAgent?.last_heartbeat_at
                    ? formatRelativeTime(activeAgent.last_heartbeat_at)
                    : "Never",
                  sublabel: activeAgent?.os_name ?? "Host OS pending",
                  tone: "muted",
                },
                {
                  id: "lm-interval",
                  label: "Probe Interval",
                  value: `${activeAgent?.probe_config.interval_seconds ?? 5}s`,
                  sublabel: `${activeAgent?.probe_config.probes_per_cycle ?? 5} probes / cycle`,
                },
                {
                  id: "lm-dns",
                  label: "DNS Targets",
                  value: String(activeAgent?.probe_config.dns_domains?.length ?? 0),
                  sublabel: (activeAgent?.probe_config.dns_domains ?? []).join(", "),
                },
                {
                  id: "lm-pkt",
                  label: "Packet Metadata",
                  value: activeAgent?.packet_inspection_opted_in ? "Opted In" : "Disabled",
                  sublabel: "Local host opt-in only",
                  tone: "muted",
                },
              ]}
            />

            <PanelBody className="space-y-4">
              <TelemetryChartFrame
                title="Host Latency, Gateway RTT & Jitter"
                subtitle="Real local OS measurements · connectNulls=false"
                unit="ms"
                source="REAL_AGENT"
                primaryLabel="Avg Latency"
                secondaryLabel="Gateway RTT"
                data={[]}
                emptyTitle="Waiting for First Verified Agent Heartbeat"
                emptyDescription="Agent credential is active on the backend. Live psutil interface counters, unprivileged Windows ping/TCP RTT, and dnspython telemetry will populate once the Phase 4 local agent connects."
              />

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
