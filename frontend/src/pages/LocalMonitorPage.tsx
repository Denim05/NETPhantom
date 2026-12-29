import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Ban,
  Info,
  KeyRound,
  PauseCircle,
  Settings2,
  ShieldOff,
  Terminal,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  EmptyState,
  ErrorPanel,
  PermissionGate,
  Skeleton,
} from "@/components/ui/state-panels";
import { TelemetryChartFrame } from "@/components/ui/telemetry-chart-frame";
import { TimeRangeControl } from "@/components/ui/time-range-control";
import { EnrollAgentDialog, RevokeAgentDialog } from "@/components/agents/AgentDialogs";
import { SpatialHardwareViewport } from "@/components/spatial/SpatialHardwareViewport";
import type { SpatialCameraPreset } from "@/components/spatial/hardware-library";
import type { HardwareVisualState } from "@/components/spatial/materials";
import {
  DeviceIdentityPlate,
  DiagnosticRail,
  FloatingDataPanel,
  GlassInspector,
  HardwareCameraControls,
  HardwareStage,
  SpatialDivider,
  SpatialPanel,
  SpatialToolbar,
  TechnicalAnnotation,
  TelemetryOverlay,
} from "@/components/spatial/primitives";
import {
  RadialHealthGauge,
  computeDeterministicReadiness,
} from "@/components/spatial/orbit-telemetry";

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

const CAMERA_PRESETS = [
  { id: "overview", code: "CAM-01", label: "Overview" },
  { id: "wan", code: "CAM-02", label: "WAN / Gateway" },
  { id: "lan", code: "CAM-03", label: "LAN Interfaces" },
  { id: "security", code: "CAM-04", label: "Security Module" },
];

/**
 * Flagship Spatial Local Monitor Experience — PHANTOM GLASS SPATIAL INTELLIGENCE
 * Fuses Concept B liquid-glass interface foundation, Concept A cinematic NP-1U hardware stage,
 * and Concept C precision diagnostic rail. 100% genuine backend/PostgreSQL telemetry only.
 */
export function LocalMonitorPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();
  const pushToast = useUiStore((s) => s.pushToast);

  const [selectedAgentId, setSelectedAgentId] = React.useState<string>("");
  const [timeWindow, setTimeWindow] = React.useState<TimeWindow>("1h");
  const [cameraPreset, setCameraPreset] = React.useState<SpatialCameraPreset>("overview");
  const [renderMode, setRenderMode] = React.useState<"3d" | "static">(() =>
    typeof window !== "undefined" && window.innerWidth >= 768 ? "3d" : "static",
  );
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
  const activeAgent = agents.find((a) => a.agent_id === selectedAgentId) ?? agents[0] ?? null;

  React.useEffect(() => {
    if (activeAgent && !selectedAgentId) {
      setSelectedAgentId(activeAgent.agent_id);
    }
  }, [activeAgent, selectedAgentId]);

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
  const diskCount = readNum(latestSystemPoint?.probe_details, "disk_count");
  const nicName = readStr(latestSystemPoint?.probe_details, "active_interface");
  const connectivityState = readStr(latestProbePoint?.probe_details, "connectivity_state");
  const classificationSummary = readStr(latestProbePoint?.probe_details, "classification_summary");

  const hwStatus: HardwareVisualState = activeAgent ? activeAgent.status : "NO_ACTIVE_AGENT";

  const readiness = React.useMemo(
    () =>
      computeDeterministicReadiness({
        agentOnline: activeAgent?.status === "ONLINE",
        gatewayRttMs: latestProbePoint?.gateway_rtt_ms ?? null,
        dnsRcode: latestProbePoint?.dns_rcode ?? null,
        dnsRttMs: latestProbePoint?.dns_rtt_ms ?? null,
        latencyAvgMs: latestProbePoint?.latency_avg_ms ?? null,
        packetLossPct: latestProbePoint?.packet_loss_pct ?? null,
      }),
    [activeAgent?.status, latestProbePoint],
  );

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
        ping_targets: cfgTargets
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        dns_domains: cfgDnsDomains
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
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
        subtitle="Real local Windows host telemetry & read-only network diagnostics — strictly isolated from simulations."
        actions={
          canAccessReal ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeAgent && activeAgent.status !== "REVOKED" && (
                <Button variant="secondary" size="sm" onClick={() => openConfigDrawer(activeAgent)}>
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

      {/* Flagship Concept A Cinematic Obsidian Hardware Stage + Concept B Floating Spatial Blades */}
      <HardwareStage
        header={
          <DeviceIdentityPlate
            modelCode="NP-1U-GW"
            name={activeAgent?.agent_name ?? "No Local Agent Enrolled"}
            osLabel={activeAgent?.os_name ?? "Windows host pending"}
            runtimeVersion={
              activeAgent?.agent_version ? `Agent v${activeAgent.agent_version}` : "Runtime offline"
            }
            status={hwStatus}
            provenanceLabel="REAL_AGENT"
            readOnly
          />
        }
        overlayLeft={
          <FloatingDataPanel title="Host Telemetry State" className="md:w-[218px]">
            <dl className="space-y-1.5 font-mono-tech text-[11.5px] text-[#cbd5e1]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#64748b]">Heartbeat</dt>
                <dd className="text-white">
                  {activeAgent?.last_heartbeat_at
                    ? formatRelativeTime(activeAgent.last_heartbeat_at)
                    : "Never"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#64748b]">Interface</dt>
                <dd className="truncate">{nicName ?? "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#64748b]">Packet Meta</dt>
                <dd className="text-[#94a3b8]">
                  {activeAgent?.packet_inspection_opted_in ? "Opted In" : "Disabled"}
                </dd>
              </div>
            </dl>
          </FloatingDataPanel>
        }
        overlayRight={
          <div className="flex flex-wrap items-center gap-1.5 md:flex-col md:items-end">
            <TechnicalAnnotation
              tag="RENDER"
              value={renderMode === "3d" ? "3D PBR STUDIO" : "STATIC SCHEMATIC"}
            />
            <TechnicalAnnotation
              tag="CLASS"
              value={connectivityState ?? (hwStatus === "ONLINE" ? "AWAITING_PROBE" : hwStatus)}
            />
          </div>
        }
        footer={
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-center font-mono-tech text-[11px] text-[#94a3b8] sm:text-left">
              {renderMode === "3d"
                ? "Drag to orbit · LEDs reflect authentic backend state only"
                : "Mobile & accessible static hardware schematic · LEDs reflect real state only"}
            </p>
            {renderMode === "3d" && (
              <HardwareCameraControls
                presets={CAMERA_PRESETS}
                value={cameraPreset}
                onChange={(id) => setCameraPreset(id as SpatialCameraPreset)}
              />
            )}
          </div>
        }
      >
        <SpatialHardwareViewport
          assetId="NP-3D-GW-01"
          status={hwStatus}
          label={activeAgent?.agent_name ?? null}
          cameraPreset={cameraPreset}
          lightingPreset="hardware_studio"
          onRenderModeChange={setRenderMode}
          className="h-[225px] sm:h-[285px] lg:h-[330px]"
        />
      </HardwareStage>

      {/* Read-Only Host Posture Advisory */}
      <div className="flex items-start gap-2.5 rounded-[14px] border border-white/[0.09] bg-[#0a101d]/75 px-4 py-3 text-[12.5px] text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60a5fa]" aria-hidden="true" />
        <p>
          <strong className="text-[var(--text-primary)]">Read-Only Host Posture:</strong>{" "}
          NetPhantom never modifies OS network settings. Optional packet metadata inspection (
          <span className="font-mono-tech">Scapy/tshark</span>) stays disabled by default and
          requires explicit local host opt-in.
        </p>
      </div>

      {/* Demo Sandbox Isolation Gate (DEC-003) */}
      {!canAccessReal ? (
        <SpatialPanel provenance="real" className="space-y-5 p-5">
          <PermissionGate
            title="No Local Agent Connected — Demo Sandbox Isolation"
            description="Real local agent enrollment, heartbeat controls, and live host metrics are strictly restricted to authenticated Operators (HTTP 403 enforced server-side). Simulated data is never displayed inside Local Monitor."
            onSwitchToOperator={() => void handleSwitchOperator()}
          />
          <SpatialDivider />
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            <div className="rounded-xl border border-white/[0.09] bg-[#080d18]/92 p-4">
              <div className="flex items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                <Ban className="h-3.5 w-3.5 text-[#f59e0b]" aria-hidden="true" />
                Unavailable Telemetry
              </div>
              <ul className="mt-2.5 space-y-1.5 text-[12px] text-[#cbd5e1]">
                <li>• Host CPU, memory & fixed-disk counters</li>
                <li>• NIC RX/TX rates & interface errors</li>
                <li>• Real Gateway RTT, DNS & ICMP probes</li>
              </ul>
            </div>
            <div className="rounded-xl border border-white/[0.09] bg-[#080d18]/92 p-4">
              <div className="flex items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                <PauseCircle className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
                Held Diagnostics
              </div>
              <ul className="mt-2.5 space-y-1.5 text-[12px] text-[#cbd5e1]">
                <li>• Readiness score remains UNMEASURED</li>
                <li>• 3-hop path classification paused</li>
                <li>• Real latency series displays 0 samples</li>
              </ul>
            </div>
            <div className="rounded-xl border border-white/[0.09] bg-[#080d18]/92 p-4">
              <div className="flex items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#34d399]">
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                Operator Access Required
              </div>
              <p className="mt-2.5 text-[12px] leading-relaxed text-[#cbd5e1]">
                Sign in with an Operator account to enroll a Windows monitoring agent, configure
                validated probe targets, and stream genuine host telemetry.
              </p>
            </div>
          </div>
        </SpatialPanel>
      ) : agentsQuery.isLoading ? (
        <div aria-busy="true" className="space-y-4">
          <Skeleton className="h-20 w-full" />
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
          requestId={
            agentsQuery.error instanceof ApiError ? agentsQuery.error.requestId : undefined
          }
          onRetry={() => void agentsQuery.refetch()}
        />
      ) : agents.length === 0 ? (
        <SpatialPanel provenance="real" className="space-y-5 p-5">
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
          <SpatialDivider />
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
            <div className="rounded-xl border border-white/[0.09] bg-[#080d18]/92 p-4">
              <div className="flex items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                <Ban className="h-3.5 w-3.5 text-[#f59e0b]" aria-hidden="true" />
                Telemetry Unavailable
              </div>
              <ul className="mt-2.5 space-y-1.5 text-[12px] text-[#cbd5e1]">
                <li>• psutil CPU, physical RAM & fixed-disk stats</li>
                <li>• Monotonic NIC RX/TX throughput & errors</li>
                <li>• Gateway RTT, dnspython RCODE & ICMP loss</li>
              </ul>
            </div>

            <div className="rounded-xl border border-white/[0.09] bg-[#080d18]/92 p-4">
              <div className="flex items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#94a3b8]">
                <PauseCircle className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
                Diagnostics Held Until Online
              </div>
              <ul className="mt-2.5 space-y-1.5 text-[12px] text-[#cbd5e1]">
                <li>• Network Readiness stays UNMEASURED (null)</li>
                <li>• HOP-01 → HOP-03 deterministic path triage</li>
                <li>• PostgreSQL telemetry chart shows 0 samples</li>
              </ul>
            </div>

            <div className="rounded-xl border border-white/[0.09] bg-[#080d18]/92 p-4">
              <div className="flex items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#34d399]">
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                3-Step Windows Agent Enrollment
              </div>
              <ol className="mt-2.5 space-y-1.5 text-[12px] text-[#cbd5e1]">
                <li>1. Click Enroll Windows Agent for a one-time Bearer token.</li>
                <li>2. Set backend HTTPS URL & token on your Windows host.</li>
                <li>3. Run the read-only Python agent to verify heartbeat.</li>
              </ol>
            </div>
          </div>
        </SpatialPanel>
      ) : (
        <div className="space-y-5">
          {/* Concept B Liquid-Glass Agent Control Toolbar */}
          <SpatialToolbar
            left={
              <>
                <div className="w-full sm:w-[250px]">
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
                {activeAgent && (
                  <Badge variant="rcode" size="sm">
                    {activeAgent.token_prefix}…
                  </Badge>
                )}
              </>
            }
            right={
              <>
                <TimeRangeControl value={timeWindow} onChange={setTimeWindow} />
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
              </>
            }
          />

          {/* Concept C Precision 3-Hop Diagnostic Rail */}
          <DiagnosticRail
            stages={[
              {
                code: "HOP-01",
                title: "Local Gateway",
                status:
                  latestProbePoint?.gateway_rtt_ms !== null &&
                  latestProbePoint?.gateway_rtt_ms !== undefined
                    ? "ONLINE"
                    : "OFFLINE",
                statusLabel:
                  latestProbePoint?.gateway_rtt_ms !== null &&
                  latestProbePoint?.gateway_rtt_ms !== undefined
                    ? "Reachable"
                    : "Awaiting Probe",
                primaryMetric: formatMetric(latestProbePoint?.gateway_rtt_ms, " ms"),
                secondaryMetric: `Loss ${formatMetric(latestProbePoint?.gateway_loss_pct, "%")}`,
              },
              {
                code: "HOP-02",
                title: "DNS Resolver",
                status:
                  latestProbePoint?.dns_rcode === "NOERROR"
                    ? "ONLINE"
                    : latestProbePoint?.dns_rcode
                      ? "DEGRADED"
                      : "OFFLINE",
                statusLabel: latestProbePoint?.dns_rcode ?? "Awaiting Probe",
                primaryMetric: formatMetric(latestProbePoint?.dns_rtt_ms, " ms"),
                secondaryMetric: `Ref ${latestProbePoint?.dns_resolver ?? activeAgent?.probe_config.reference_dns ?? "—"}`,
              },
              {
                code: "HOP-03",
                title: "Edge ICMP & Classification",
                status:
                  latestProbePoint?.internet_reachable === true
                    ? "ONLINE"
                    : latestProbePoint?.internet_reachable === false
                      ? "DEGRADED"
                      : "OFFLINE",
                statusLabel: connectivityState ?? "Awaiting Probe",
                primaryMetric: formatMetric(latestProbePoint?.latency_avg_ms, " ms"),
                secondaryMetric: `Loss ${formatMetric(latestProbePoint?.packet_loss_pct, "%")} · Jit ${formatMetric(latestProbePoint?.jitter_ms, " ms")}`,
                note: classificationSummary,
              },
            ]}
          />

          {/* Asymmetric Concept B Liquid-Glass Telemetry + Host Inspector Composition */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Primary Time-Series Surface */}
            <SpatialPanel provenance="real" className="p-4 sm:p-5 xl:col-span-8">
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
                <Skeleton className="h-64 w-full" />
              ) : (
                <TelemetryChartFrame
                  title="Host Latency, Gateway RTT & Jitter"
                  subtitle={`PostgreSQL network_metrics (${timeWindow}) · ${seriesItems.length} sample(s) · connectNulls=false`}
                  unit="ms"
                  source="REAL_AGENT"
                  primaryLabel="Avg Latency"
                  secondaryLabel="Gateway RTT"
                  data={chartData}
                  emptyTitle="Waiting for Verified Agent Telemetry"
                  emptyDescription="Agent credential is active on the backend. Live psutil interface counters, Windows ICMP latency/loss, gateway reachability, and dnspython telemetry populate automatically once the local agent streams its first batch."
                />
              )}
            </SpatialPanel>

            {/* Right Glass Inspector: Honest Orbit Readiness + Dedicated Host Resources */}
            <GlassInspector
              title="Host Readiness & Resources"
              subtitle="Genuine psutil & probe counters · null preserved"
              badge={<ProvenanceBadge source="REAL_AGENT" size="sm" />}
              className="xl:col-span-4"
            >
              <div className="mb-4 flex flex-col items-center rounded-xl border border-white/[0.08] bg-[#080d18]/85 px-3 py-3.5">
                <RadialHealthGauge
                  score={readiness.score}
                  band={readiness.band}
                  label="Readiness"
                  sublabel={readiness.summary}
                  size={140}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <TelemetryOverlay
                  label="Host CPU"
                  value={formatMetric(cpuPct, "%")}
                  sublabel={activeAgent?.os_name ?? "OS pending"}
                  tone={cpuPct !== null ? "default" : "muted"}
                />
                <TelemetryOverlay
                  label="Host Memory"
                  value={formatMetric(memPct, "%")}
                  sublabel={diskCount !== null ? `${diskCount} fixed disk(s)` : "Disk pending"}
                  tone={memPct !== null ? "default" : "muted"}
                />
                <TelemetryOverlay
                  label="NIC RX Rate"
                  value={formatMetric(latestSystemPoint?.throughput_rx_kbps, " kbps")}
                  sublabel={nicName ?? "Interface pending"}
                  tone={latestSystemPoint?.throughput_rx_kbps != null ? "good" : "muted"}
                />
                <TelemetryOverlay
                  label="NIC TX Rate"
                  value={formatMetric(latestSystemPoint?.throughput_tx_kbps, " kbps")}
                  sublabel={
                    latestSystemPoint?.interface_errors != null
                      ? `Errors/drops: ${latestSystemPoint.interface_errors}`
                      : `Interval ${activeAgent?.probe_config.interval_seconds ?? 5}s`
                  }
                  tone={latestSystemPoint?.throughput_tx_kbps != null ? "default" : "muted"}
                />
              </div>

              {activeAgent?.status === "REVOKED" && (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#ef4444]/50 bg-[#341319]/75 px-3.5 py-2.5 text-[12px] text-[#fca5a5]">
                  <ShieldOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    This agent token was permanently revoked. Enroll a new credential to resume
                    local monitoring.
                  </span>
                </div>
              )}
            </GlassInspector>
          </div>
        </div>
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
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-[#ef4444]/60 bg-[#341319] px-3 py-2 text-[12.5px] text-[#fca5a5]"
              >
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
              onClick={() =>
                activeAgent && updateConfigMutation.mutate({ agentId: activeAgent.agent_id })
              }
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
