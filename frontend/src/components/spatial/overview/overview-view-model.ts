import {
  HARDWARE_ASSET_REGISTRY,
  resolveAssetForDeviceType,
  type HardwareAssetId,
} from "@/components/spatial/hardware-registry";
import type { HardwareVisualState } from "@/components/spatial/materials";
import {
  computeDeterministicReadiness,
  type ReadinessResult,
} from "@/components/spatial/orbit-telemetry";
import type { TimeSeriesPoint } from "@/components/ui/telemetry-chart-frame";
import type {
  AgentSummaryResponse,
  AnomalySummaryResponse,
  DataSourceType,
  DeviceResponse,
  IncidentDetailResponse,
  IncidentSummaryResponse,
  NetworkDetailResponse,
  NetworkSummaryResponse,
  OverviewTelemetryResponse,
  SessionSummaryResponse,
  SeverityLevel,
  SimulationLinkResponse,
  SimulationNodeResponse,
  SystemSettingsResponse,
  TelemetrySeriesPoint,
  WorkflowStatus,
} from "@/lib/types";
import type { AppNotification, PollingStatusState } from "@/stores/ui-store";
import type {
  OverviewSelection,
  OverviewSubsystemKey,
  ProbeBoundaryHopKey,
} from "./overview-presets";

/**
 * Stage A — Pure TypeScript Orbital Command Chamber View-Model & Deterministic Readiness.
 *
 * STRICT INVARIANTS:
 *  - ZERO Three.js / R3F / Drei value imports (type-only import for HardwareVisualState).
 *  - Strict REAL_AGENT vs SIMULATED_ENGINE separation (DEC-006 / ADR-041): never sums,
 *    averages, or merges metrics across provenance boundaries.
 *  - Strict ADR-012 blindness: zero fault_handle_id, fault_id, fault_type, or FaultScenario.
 *  - Strict ADR-043 honesty: zero fabricated uptime percentages or invented upstream hardware.
 */

export const DETERMINISTIC_READINESS_LABEL = "Deterministic Readiness (0–100)";
export const DETERMINISTIC_READINESS_DISCLAIMER =
  "Deterministic readiness heuristic derived from observed telemetry — NOT an SLA uptime percentage and NOT a calibrated probability.";

export const REAL_PROBE_BOUNDARY_DISCLAIMER =
  "Inferred / Probe-Boundary Hop — NetPhantom observes probe responses only and does not claim ownership or direct instrumentation of upstream ISP or cloud infrastructure.";

export const ADR_031_CONFIDENCE_DISCLOSURE =
  "Evidence-Strength Score (Uncalibrated) — Not a Probability";

const FORBIDDEN_GROUND_TRUTH_KEYS = [
  "fault_handle_id",
  "fault_id",
  "fault_type",
  "faultScenario",
  "groundTruth",
] as const;

export interface OverviewDiagnosticSignalDraft {
  entityKey: string;
  source: DataSourceType;
  severity: SeverityLevel;
  isSuspectedRoot: boolean;
  evidenceTag: string | null;
  incidentId?: string | null;
  /** Compile-time ADR-012 ground-truth exclusion guards */
  fault_handle_id?: never;
  fault_id?: never;
  fault_type?: never;
  faultScenario?: never;
  groundTruth?: never;
}

/**
 * Pure-TS runtime ADR-012 blindness guard (zero Three.js dependency).
 */
export function assertBlindOverviewSignal(signal: Record<string, unknown>): void {
  for (const key of FORBIDDEN_GROUND_TRUTH_KEYS) {
    if (key in signal && signal[key] !== undefined) {
      throw new Error(
        `ADR-012 Violation: Overview diagnostic signal received forbidden ground-truth field "${key}".`,
      );
    }
  }
}

export function sanitizeNonNegativeFinite(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

export function sanitizePercentage(value: number | null | undefined): number | null {
  const num = sanitizeNonNegativeFinite(value);
  if (num === null) return null;
  return Math.min(100, num);
}

export function sanitizeDnsRcode(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.toUpperCase() : null;
}

export function isActiveWorkflowStatus(status: WorkflowStatus): boolean {
  return status === "OPEN" || status === "INVESTIGATING";
}

const SEVERITY_RANK: Record<SeverityLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function higherSeverity(a: SeverityLevel, b: SeverityLevel): SeverityLevel {
  return SEVERITY_RANK[b] > SEVERITY_RANK[a] ? b : a;
}

/**
 * Dedicated deterministic readiness calculation for SIMULATED_ENGINE (NP-M642-05 §3.2).
 *
 * Uses strictly observable simulation overview telemetry and blind active diagnostic counts
 * (NEVER FaultScenario or fault truth), avoiding spurious missing-gateway penalties on
 * heterogeneous virtual server/router topologies.
 */
export function computeSimulatedReadiness(input: {
  status: OverviewTelemetryResponse["simulated"]["status"] | null;
  avgLatencyMs: number | null;
  packetLossPct: number | null;
  activeIncidentCount: number;
  activeAnomalyCount: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
}): ReadinessResult {
  const formulaDisclosure =
    "Deterministic readiness (0–100) = 100 - packet loss (1.5x%, max 35) - excess latency ((ms-20)/8, max 20) - active diagnostic severity penalty (max 45); null when idle or unmeasured. NOT SLA uptime or calibrated probability.";

  const latency = sanitizeNonNegativeFinite(input.avgLatencyMs);
  const loss = sanitizePercentage(input.packetLossPct);

  if (
    !input.status ||
    input.status === "NO_ACTIVE_SIMULATION" ||
    (latency === null &&
      loss === null &&
      input.activeIncidentCount === 0 &&
      input.activeAnomalyCount === 0)
  ) {
    return {
      score: null,
      band: "UNMEASURED",
      summary: "No active simulation telemetry available in window.",
      formulaDisclosure,
    };
  }

  let score = 100;
  if (loss !== null) {
    score -= Math.min(35, loss * 1.5);
  }
  if (latency !== null && latency > 20) {
    score -= Math.min(20, (latency - 20) / 8);
  }

  const crit = Math.max(0, Math.floor(input.criticalCount));
  const high = Math.max(0, Math.floor(input.highCount));
  const med = Math.max(0, Math.floor(input.mediumCount));
  const diagPenalty = Math.min(45, crit * 30 + high * 15 + med * 8);
  score -= diagPenalty;

  const rounded = Math.max(0, Math.min(100, Math.round(score)));
  const band: ReadinessResult["band"] =
    rounded >= 80 ? "OPTIMAL" : rounded >= 50 ? "DEGRADED" : "CRITICAL";

  return {
    score: rounded,
    band,
    summary:
      band === "OPTIMAL"
        ? "Simulated topology latency, packet loss, and observable diagnostics within nominal bounds."
        : band === "DEGRADED"
          ? "Simulated topology experiencing elevated latency, packet loss, or active warnings."
          : "Severe simulated degradation or critical observable incident active.",
    formulaDisclosure,
  };
}

export interface SpatialHardwareNodeVM {
  entityKey: string;
  deviceId: string | null;
  nodeKey: string;
  label: string;
  subtitle: string;
  source: DataSourceType;
  assetId: HardwareAssetId;
  modelCode: string;
  status: HardwareVisualState;
  roleTier: "core" | "edge" | "endpoint";
  ipAddress: string | null;
  osPlatform: string | null;
  isGateway: boolean;
  anomalyCount: number;
  maxSeverity: SeverityLevel | null;
  hasOpenIncidentRoot: boolean;
  lastSeenAt: string | null;
}

export interface RealProbeBoundaryVM {
  entityKey: string;
  hopKey: ProbeBoundaryHopKey;
  label: string;
  roleLabel: string;
  inferredBoundary: true;
  status: HardwareVisualState;
  primaryMetric: string;
  secondaryMetric: string;
  epistemicNotice: string;
}

export interface SimulatedLinkVM {
  linkKey: string;
  sourceEntityKey: string;
  targetEntityKey: string;
  state: "UP" | "DEGRADED" | "DOWN";
  bandwidthMbps: number;
}

export interface RealWingViewModel {
  sourceType: "REAL_AGENT";
  isLockedInDemo: boolean;
  status: OverviewTelemetryResponse["real"]["status"];
  notice: string;
  readiness: ReadinessResult;
  epistemicLabel: string;
  epistemicDisclaimer: string;
  onlineAgents: number | null;
  totalAgents: number | null;
  activeIncidentsCount: number | null;
  avgLatencyMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  throughputRxKbps: number | null;
  throughputTxKbps: number | null;
  lastUpdatedAt: string | null;
  activeAgent: AgentSummaryResponse | null;
  lastHeartbeatAt: string | null;
  chartData: TimeSeriesPoint[];
  hardwareNodes: SpatialHardwareNodeVM[];
  probeBoundaries: RealProbeBoundaryVM[];
  devices: DeviceResponse[];
  activeAnomalies: AnomalySummaryResponse[];
  incidents: IncidentSummaryResponse[];
  diagnosticSignals: OverviewDiagnosticSignalDraft[];
}

export interface SimulatedWingViewModel {
  sourceType: "SIMULATED_ENGINE";
  status: OverviewTelemetryResponse["simulated"]["status"];
  notice: string;
  readiness: ReadinessResult;
  epistemicLabel: string;
  epistemicDisclaimer: string;
  activeSessions: number;
  virtualNodes: number;
  availableNetworksCount: number;
  activeIncidentsCount: number;
  avgLatencyMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  throughputRxKbps: number | null;
  throughputTxKbps: number | null;
  lastUpdatedAt: string | null;
  latestSession: SessionSummaryResponse | null;
  activeNetworkId: string | null;
  activeNetworkName: string | null;
  chartData: TimeSeriesPoint[];
  visibleClusterNodes: SpatialHardwareNodeVM[];
  visibleLinks: SimulatedLinkVM[];
  totalClusterNodeCount: number;
  hiddenOverflowCount: number;
  allDevices: DeviceResponse[];
  activeAnomalies: AnomalySummaryResponse[];
  incidents: IncidentSummaryResponse[];
  diagnosticSignals: OverviewDiagnosticSignalDraft[];
}

export interface SystemSubsystemVM {
  key: OverviewSubsystemKey;
  entityKey: string;
  label: string;
  status: HardwareVisualState;
  valueLabel: string;
  detail: string;
}

export interface SystemStatusViewModel {
  databaseStatus: "connected" | "degraded" | "checking";
  databaseEngine: string;
  realtimeTransportMode: "http_polling" | "websocket";
  pollingStatus: PollingStatusState["status"];
  lastPollSyncAt: string | null;
  pollCursor: number;
  aiMode: "gemini_configured" | "deterministic_fallback";
  geminiModel: string | null;
  subsystems: SystemSubsystemVM[];
}

export interface ActivityTimelineItemVM {
  id: string;
  source: DataSourceType;
  category: "realtime" | "anomaly" | "incident";
  title: string;
  detail: string;
  timestamp: string;
  severity?: SeverityLevel;
  selectionTarget?: OverviewSelection;
}

export interface RosterEntityItemVM {
  entityKey: string;
  label: string;
  subtitle: string;
  group: "real" | "simulated" | "system";
  source: DataSourceType | "SYSTEM";
  status: HardwareVisualState;
  anomalyCount: number;
  selection: OverviewSelection;
}

export interface OverviewChamberViewModel {
  generatedAt: string | null;
  isDemo: boolean;
  real: RealWingViewModel;
  simulated: SimulatedWingViewModel;
  system: SystemStatusViewModel;
  activityTimeline: ActivityTimelineItemVM[];
  rosterEntities: RosterEntityItemVM[];
  selectedIncidentDetail: IncidentDetailResponse | null;
}

export interface BuildOverviewViewModelInput {
  isDemo: boolean;
  canAccessReal: boolean;
  isMobileViewport: boolean;
  overview: OverviewTelemetryResponse | null | undefined;
  realSeries: TelemetrySeriesPoint[];
  simSeries: TelemetrySeriesPoint[];
  agents: AgentSummaryResponse[];
  realDevices: DeviceResponse[];
  simDevices: DeviceResponse[];
  simNetworks: NetworkSummaryResponse[];
  simNetworkDetail: NetworkDetailResponse | null | undefined;
  simSessions: SessionSummaryResponse[];
  realAnomalies: AnomalySummaryResponse[];
  simAnomalies: AnomalySummaryResponse[];
  realIncidents: IncidentSummaryResponse[];
  simIncidents: IncidentSummaryResponse[];
  selectedIncidentDetail: IncidentDetailResponse | null | undefined;
  systemSettings: SystemSettingsResponse | null | undefined;
  polling: PollingStatusState;
  notifications: AppNotification[];
}

function mapDeviceStatusToVisual(
  rawStatus: string | null | undefined,
  fallback: HardwareVisualState,
): HardwareVisualState {
  const norm = (rawStatus ?? "").toUpperCase();
  if (norm === "ONLINE" || norm === "RUNNING" || norm === "UP" || norm === "ACTIVE") {
    return "ONLINE";
  }
  if (norm === "DEGRADED" || norm === "PAUSED" || norm === "WARNING") {
    return "DEGRADED";
  }
  if (norm === "PENDING") {
    return "PENDING";
  }
  if (norm === "REVOKED" || norm === "DOWN" || norm === "ERROR" || norm === "FAILED") {
    return "REVOKED";
  }
  if (norm === "OFFLINE" || norm === "STOPPED" || norm === "IDLE") {
    return "OFFLINE";
  }
  return fallback;
}

function buildChartSeries(points: TelemetrySeriesPoint[]): TimeSeriesPoint[] {
  return points.map((pt) => {
    const dt = new Date(pt.recorded_at);
    const label = Number.isNaN(dt.getTime())
      ? pt.recorded_at
      : dt.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
    return {
      timestamp: label,
      primary: sanitizeNonNegativeFinite(pt.latency_avg_ms),
      secondary: sanitizeNonNegativeFinite(pt.jitter_ms),
    };
  });
}

function pickLatestThroughput(points: TelemetrySeriesPoint[]): {
  rxKbps: number | null;
  txKbps: number | null;
} {
  for (let i = points.length - 1; i >= 0; i--) {
    const rx = sanitizeNonNegativeFinite(points[i].throughput_rx_kbps);
    const tx = sanitizeNonNegativeFinite(points[i].throughput_tx_kbps);
    if (rx !== null || tx !== null) {
      return { rxKbps: rx, txKbps: tx };
    }
  }
  return { rxKbps: null, txKbps: null };
}

function detectPortableHostAsset(
  agent: AgentSummaryResponse | null,
  device: DeviceResponse | null,
): HardwareAssetId {
  const hint = [
    agent?.agent_name,
    agent?.os_name,
    device?.name,
    typeof device?.metadata?.form_factor === "string" ? device.metadata.form_factor : "",
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (hint.includes("laptop") || hint.includes("notebook") || hint.includes("macbook")) {
    return "NP-3D-LAP-01";
  }
  return "NP-3D-WS-01";
}

function isRealAssetAllowed(assetId: HardwareAssetId): HardwareAssetId {
  // P64-CRIT-01 / ADR-034: NEVER assign NP-3D-CGW-01 to REAL_AGENT observed nodes
  if (HARDWARE_ASSET_REGISTRY[assetId]?.simulatedOrVirtualOnly) {
    return "NP-3D-GW-01";
  }
  return assetId;
}

function resolveSimulatedNodeTier(node: SimulationNodeResponse): "core" | "edge" | "endpoint" {
  if (node.is_gateway || node.node_type === "router" || node.node_type === "dns_service") {
    return "core";
  }
  if (node.node_type === "server") {
    return "edge";
  }
  return "endpoint";
}

function deduplicatedSeverityCounts(
  incidents: IncidentSummaryResponse[],
  anomalies: AnomalySummaryResponse[],
): { critical: number; high: number; medium: number } {
  const activeIncidents = incidents.filter((inc) => isActiveWorkflowStatus(inc.status));
  const coveredIncidentIds = new Set(activeIncidents.map((inc) => inc.id));
  const standaloneAnomalies = anomalies.filter(
    (a) => isActiveWorkflowStatus(a.status) && (!a.incident_id || !coveredIncidentIds.has(a.incident_id)),
  );

  let critical = 0;
  let high = 0;
  let medium = 0;

  for (const inc of activeIncidents) {
    if (inc.severity === "CRITICAL") critical += 1;
    else if (inc.severity === "HIGH") high += 1;
    else if (inc.severity === "MEDIUM") medium += 1;
  }
  for (const anom of standaloneAnomalies) {
    if (anom.severity === "CRITICAL") critical += 1;
    else if (anom.severity === "HIGH") high += 1;
    else if (anom.severity === "MEDIUM") medium += 1;
  }

  return { critical, high, medium };
}

export function buildOverviewViewModel(
  input: BuildOverviewViewModelInput,
): OverviewChamberViewModel {
  const { isDemo, canAccessReal, isMobileViewport, overview } = input;
  const maxSimClusterNodes = isMobileViewport ? 6 : 12;

  // Enforce strict provenance filtering defensively on all input arrays
  const safeRealSeries = canAccessReal
    ? input.realSeries.filter((p) => p.source_type === "REAL_AGENT")
    : [];
  const safeSimSeries = input.simSeries.filter((p) => p.source_type === "SIMULATED_ENGINE");

  const safeAgents = canAccessReal ? input.agents : [];
  const safeRealDevices = canAccessReal
    ? input.realDevices.filter((d) => d.source_type === "REAL_AGENT")
    : [];
  const safeSimDevices = input.simDevices.filter((d) => d.source_type === "SIMULATED_ENGINE");

  const safeRealAnomalies = canAccessReal
    ? input.realAnomalies.filter(
        (a) => a.source_type === "REAL_AGENT" && isActiveWorkflowStatus(a.status),
      )
    : [];
  const safeSimAnomalies = input.simAnomalies.filter(
    (a) => a.source_type === "SIMULATED_ENGINE" && isActiveWorkflowStatus(a.status),
  );

  const safeRealIncidents = canAccessReal
    ? input.realIncidents.filter((i) => i.source_type === "REAL_AGENT")
    : [];
  const safeSimIncidents = input.simIncidents.filter((i) => i.source_type === "SIMULATED_ENGINE");

  const safeSelectedDetail =
    input.selectedIncidentDetail &&
    (input.selectedIncidentDetail.source_type === "SIMULATED_ENGINE" || canAccessReal)
      ? input.selectedIncidentDetail
      : null;

  // =========================================================================
  // 1. REAL LOCAL WING (`REAL_AGENT` ONLY — NEVER BLENDED WITH SIMULATED)
  // =========================================================================
  const realStatus: OverviewTelemetryResponse["real"]["status"] = isDemo
    ? "LOCKED_IN_DEMO_SANDBOX"
    : (overview?.real.status ?? "NO_ACTIVE_AGENT");

  const activeAgent: AgentSummaryResponse | null =
    safeAgents.find((a) => a.status === "ONLINE") ??
    safeAgents.find((a) => a.status === "DEGRADED") ??
    safeAgents.find((a) => a.status !== "REVOKED") ??
    safeAgents[0] ??
    null;

  const latestRealProbePoint: TelemetrySeriesPoint | null =
    [...safeRealSeries]
      .reverse()
      .find(
        (p) =>
          p.gateway_rtt_ms !== null ||
          p.dns_rtt_ms !== null ||
          p.dns_rcode !== null ||
          p.latency_avg_ms !== null ||
          p.internet_reachable !== null,
      ) ?? null;

  const realAgentOnline =
    !isDemo &&
    canAccessReal &&
    activeAgent !== null &&
    (activeAgent.status === "ONLINE" || activeAgent.status === "DEGRADED");

  const realReadiness: ReadinessResult = isDemo
    ? {
        score: null,
        band: "UNMEASURED",
        summary: "Real local agent telemetry is isolated and locked in Demo Sandbox.",
        formulaDisclosure: DETERMINISTIC_READINESS_DISCLAIMER,
      }
    : computeDeterministicReadiness({
        agentOnline: realAgentOnline,
        gatewayRttMs: sanitizeNonNegativeFinite(latestRealProbePoint?.gateway_rtt_ms),
        dnsRcode: sanitizeDnsRcode(latestRealProbePoint?.dns_rcode),
        dnsRttMs: sanitizeNonNegativeFinite(latestRealProbePoint?.dns_rtt_ms),
        latencyAvgMs: sanitizeNonNegativeFinite(latestRealProbePoint?.latency_avg_ms),
        packetLossPct: sanitizePercentage(latestRealProbePoint?.packet_loss_pct),
      });

  const realThroughput = pickLatestThroughput(safeRealSeries);
  const activeRealIncidents = safeRealIncidents.filter((i) => isActiveWorkflowStatus(i.status));
  const realHostDevice =
    safeRealDevices.find((d) => d.agent_registration_id === activeAgent?.agent_id) ??
    safeRealDevices[0] ??
    null;

  const realHostAsset = isRealAssetAllowed(detectPortableHostAsset(activeAgent, realHostDevice));
  const realHostVisualStatus: HardwareVisualState = isDemo
    ? "NO_ACTIVE_AGENT"
    : activeAgent
      ? activeAgent.status
      : "NO_ACTIVE_AGENT";

  const gwRtt = sanitizeNonNegativeFinite(latestRealProbePoint?.gateway_rtt_ms);
  const gwLoss = sanitizePercentage(latestRealProbePoint?.gateway_loss_pct);
  const realGatewayVisualStatus: HardwareVisualState = isDemo
    ? "NO_ACTIVE_AGENT"
    : !realAgentOnline
      ? "NO_ACTIVE_AGENT"
      : gwRtt === null
        ? "OFFLINE"
        : (gwLoss !== null && gwLoss >= 10) || gwRtt > 50
          ? "DEGRADED"
          : "ONLINE";

  const realMaxAnomalySev = safeRealAnomalies.reduce<SeverityLevel | null>(
    (acc, a) => (acc ? higherSeverity(acc, a.severity) : a.severity),
    null,
  );
  const realHostRootIncident = activeRealIncidents.find(
    (inc) =>
      inc.primary_device_id !== null &&
      (inc.primary_device_id === realHostDevice?.id || inc.primary_device_id === activeAgent?.device_id),
  );
  const realGatewayRootIncident = activeRealIncidents.find(
    (inc) => inc.root_cause_category === "LOCAL_GATEWAY_FAILURE",
  );

  const realHardwareNodes: SpatialHardwareNodeVM[] = [
    {
      entityKey: "real:local_nic",
      deviceId: realHostDevice?.id ?? activeAgent?.device_id ?? null,
      nodeKey: "local_nic",
      label: activeAgent?.agent_name ?? realHostDevice?.name ?? "Local Windows Host",
      subtitle: isDemo
        ? "Locked in Demo Sandbox"
        : activeAgent
          ? `${activeAgent.os_name ?? "Windows"} · Agent ${activeAgent.agent_version ?? "v1"}`
          : "No active local agent enrolled",
      source: "REAL_AGENT",
      assetId: realHostAsset,
      modelCode: HARDWARE_ASSET_REGISTRY[realHostAsset].modelCode,
      status: realHostVisualStatus,
      roleTier: "endpoint",
      ipAddress: realHostDevice?.primary_ip ?? null,
      osPlatform: activeAgent?.os_name ?? realHostDevice?.os_platform ?? null,
      isGateway: false,
      anomalyCount: safeRealAnomalies.length,
      maxSeverity: realMaxAnomalySev,
      hasOpenIncidentRoot: Boolean(realHostRootIncident && !realGatewayRootIncident),
      lastSeenAt: activeAgent?.last_heartbeat_at ?? realHostDevice?.last_seen_at ?? null,
    },
    {
      entityKey: "real:default_gateway",
      deviceId: null,
      nodeKey: "default_gateway",
      label: "Local Default Gateway",
      subtitle: isDemo
        ? "Locked in Demo Sandbox"
        : gwRtt !== null
          ? `Observed ICMP RTT ${gwRtt.toFixed(1)} ms`
          : "Awaiting gateway ICMP probe",
      source: "REAL_AGENT",
      assetId: "NP-3D-GW-01",
      modelCode: HARDWARE_ASSET_REGISTRY["NP-3D-GW-01"].modelCode,
      status: realGatewayVisualStatus,
      roleTier: "core",
      ipAddress:
        typeof latestRealProbePoint?.probe_details?.gateway_ip === "string"
          ? latestRealProbePoint.probe_details.gateway_ip
          : null,
      osPlatform: null,
      isGateway: true,
      anomalyCount: safeRealAnomalies.filter((a) =>
        a.anomaly_type.toUpperCase().includes("GATEWAY"),
      ).length,
      maxSeverity: realGatewayRootIncident?.severity ?? null,
      hasOpenIncidentRoot: Boolean(realGatewayRootIncident),
      lastSeenAt: latestRealProbePoint?.recorded_at ?? null,
    },
  ];

  // Explicit translucent probe-boundary hops (P64-CRIT-01 — never fabricated hardware)
  const dnsRcode = sanitizeDnsRcode(latestRealProbePoint?.dns_rcode);
  const dnsRtt = sanitizeNonNegativeFinite(latestRealProbePoint?.dns_rtt_ms);
  const edgeLat = sanitizeNonNegativeFinite(latestRealProbePoint?.latency_avg_ms);
  const edgeLoss = sanitizePercentage(latestRealProbePoint?.packet_loss_pct);
  const internetReachable = latestRealProbePoint?.internet_reachable ?? null;

  const realProbeBoundaries: RealProbeBoundaryVM[] = [
    {
      entityKey: "real:probe:dns_resolver",
      hopKey: "dns_resolver",
      label: "DNS Resolver Boundary",
      roleLabel: "Inferred Probe Boundary",
      inferredBoundary: true,
      status: isDemo || !realAgentOnline
        ? "NO_ACTIVE_AGENT"
        : dnsRcode === null && dnsRtt === null
          ? "NO_ACTIVE_AGENT"
          : dnsRcode !== null && dnsRcode !== "NOERROR"
            ? "REVOKED"
            : dnsRtt !== null && dnsRtt > 100
              ? "DEGRADED"
              : "ONLINE",
      primaryMetric: dnsRtt !== null ? `${dnsRtt.toFixed(1)} ms` : "—",
      secondaryMetric: dnsRcode ?? (latestRealProbePoint?.dns_resolver ?? "Unmeasured"),
      epistemicNotice: REAL_PROBE_BOUNDARY_DISCLAIMER,
    },
    {
      entityKey: "real:probe:upstream_wan",
      hopKey: "upstream_wan",
      label: "Upstream WAN Transit",
      roleLabel: "Inferred Probe Boundary",
      inferredBoundary: true,
      status: isDemo || !realAgentOnline
        ? "NO_ACTIVE_AGENT"
        : internetReachable === false
          ? "REVOKED"
          : edgeLoss !== null && edgeLoss >= 5
            ? "DEGRADED"
            : edgeLat !== null
              ? "ONLINE"
              : "NO_ACTIVE_AGENT",
      primaryMetric: edgeLat !== null ? `${edgeLat.toFixed(1)} ms` : "—",
      secondaryMetric: edgeLoss !== null ? `${edgeLoss.toFixed(1)}% loss` : "Unmeasured",
      epistemicNotice: REAL_PROBE_BOUNDARY_DISCLAIMER,
    },
    {
      entityKey: "real:probe:external_target",
      hopKey: "external_target",
      label: "External Probe Target",
      roleLabel: "Inferred Probe Boundary",
      inferredBoundary: true,
      status: isDemo || !realAgentOnline
        ? "NO_ACTIVE_AGENT"
        : internetReachable === false
          ? "REVOKED"
          : internetReachable === true
            ? "ONLINE"
            : "NO_ACTIVE_AGENT",
      primaryMetric:
        internetReachable === true
          ? "Reachable"
          : internetReachable === false
            ? "Unreachable"
            : "Unmeasured",
      secondaryMetric: activeAgent?.probe_config.ping_targets?.[0] ?? "Configured ICMP probe",
      epistemicNotice: REAL_PROBE_BOUNDARY_DISCLAIMER,
    },
  ];

  // Blind REAL_AGENT diagnostic signals (ADR-012)
  const realDiagnosticSignals: OverviewDiagnosticSignalDraft[] = [];
  if (!isDemo && canAccessReal) {
    for (const inc of activeRealIncidents) {
      let targetKey = "real:local_nic";
      if (inc.root_cause_category === "LOCAL_GATEWAY_FAILURE") {
        targetKey = "real:default_gateway";
      } else if (inc.root_cause_category === "DNS_RESOLUTION_FAILURE") {
        targetKey = "real:probe:dns_resolver";
      } else if (inc.root_cause_category === "UPSTREAM_WAN_OUTAGE") {
        targetKey = "real:probe:upstream_wan";
      } else if (inc.root_cause_category === "TARGET_SERVICE_FAILURE") {
        targetKey = "real:probe:external_target";
      }
      const sig: OverviewDiagnosticSignalDraft = {
        entityKey: targetKey,
        source: "REAL_AGENT",
        severity: inc.severity,
        isSuspectedRoot: true,
        evidenceTag: `${inc.evidence_count} ev`,
        incidentId: inc.id,
      };
      assertBlindOverviewSignal(sig as unknown as Record<string, unknown>);
      realDiagnosticSignals.push(sig);
    }

    if (realDiagnosticSignals.length === 0 && safeRealAnomalies.length > 0 && realMaxAnomalySev) {
      const sig: OverviewDiagnosticSignalDraft = {
        entityKey: "real:local_nic",
        source: "REAL_AGENT",
        severity: realMaxAnomalySev,
        isSuspectedRoot: false,
        evidenceTag: `${safeRealAnomalies.length} anom`,
      };
      assertBlindOverviewSignal(sig as unknown as Record<string, unknown>);
      realDiagnosticSignals.push(sig);
    }
  }

  const realWing: RealWingViewModel = {
    sourceType: "REAL_AGENT",
    isLockedInDemo: isDemo,
    status: realStatus,
    notice:
      overview?.real.notice ??
      (isDemo
        ? "Real agent controls are locked in Demo Sandbox."
        : "No active local agent connected."),
    readiness: realReadiness,
    epistemicLabel: DETERMINISTIC_READINESS_LABEL,
    epistemicDisclaimer: DETERMINISTIC_READINESS_DISCLAIMER,
    onlineAgents: isDemo ? null : (overview?.real.online_agents ?? 0),
    totalAgents: isDemo ? null : (overview?.real.total_agents ?? 0),
    activeIncidentsCount: isDemo ? null : (overview?.real.active_incidents ?? activeRealIncidents.length),
    avgLatencyMs: isDemo ? null : sanitizeNonNegativeFinite(overview?.real.avg_latency_ms),
    jitterMs: isDemo ? null : sanitizeNonNegativeFinite(overview?.real.jitter_ms),
    packetLossPct: isDemo ? null : sanitizePercentage(overview?.real.packet_loss_pct),
    throughputRxKbps: isDemo ? null : realThroughput.rxKbps,
    throughputTxKbps: isDemo ? null : realThroughput.txKbps,
    lastUpdatedAt: isDemo ? null : (overview?.real.last_updated_at ?? null),
    activeAgent: isDemo ? null : activeAgent,
    lastHeartbeatAt: isDemo ? null : (activeAgent?.last_heartbeat_at ?? null),
    chartData: isDemo ? [] : buildChartSeries(safeRealSeries),
    hardwareNodes: realHardwareNodes,
    probeBoundaries: realProbeBoundaries,
    devices: safeRealDevices,
    activeAnomalies: safeRealAnomalies,
    incidents: safeRealIncidents,
    diagnosticSignals: realDiagnosticSignals,
  };

  // =========================================================================
  // 2. SIMULATED FLEET WING (`SIMULATED_ENGINE` ONLY — ADR-042 CAP <=12 / <=6)
  // =========================================================================
  const simStatus: OverviewTelemetryResponse["simulated"]["status"] =
    overview?.simulated.status ?? "NO_ACTIVE_SIMULATION";

  const latestSimSession: SessionSummaryResponse | null =
    input.simSessions.find((s) => s.status === "RUNNING") ??
    input.simSessions.find((s) => s.status === "PAUSED") ??
    input.simSessions[0] ??
    null;

  const activeNetworkId =
    latestSimSession?.network_id ?? input.simNetworks[0]?.id ?? null;
  const activeNetworkSummary =
    input.simNetworks.find((n) => n.id === activeNetworkId) ?? null;
  const activeNetworkDetail =
    input.simNetworkDetail && input.simNetworkDetail.id === activeNetworkId
      ? input.simNetworkDetail
      : null;

  const activeSimIncidents = safeSimIncidents.filter((i) => isActiveWorkflowStatus(i.status));
  const simSevCounts = deduplicatedSeverityCounts(safeSimIncidents, safeSimAnomalies);

  const simReadiness = computeSimulatedReadiness({
    status: simStatus,
    avgLatencyMs: sanitizeNonNegativeFinite(overview?.simulated.avg_latency_ms),
    packetLossPct: sanitizePercentage(overview?.simulated.packet_loss_pct),
    activeIncidentCount: activeSimIncidents.length,
    activeAnomalyCount: safeSimAnomalies.length,
    criticalCount: simSevCounts.critical,
    highCount: simSevCounts.high,
    mediumCount: simSevCounts.medium,
  });

  const simThroughput = pickLatestThroughput(safeSimSeries);

  // Build anomaly & incident maps keyed by device_id (verified IncidentSummaryResponse + AnomalySummaryResponse)
  const simAnomaliesByDevice = new Map<string, AnomalySummaryResponse[]>();
  for (const anom of safeSimAnomalies) {
    const list = simAnomaliesByDevice.get(anom.device_id) ?? [];
    list.push(anom);
    simAnomaliesByDevice.set(anom.device_id, list);
  }

  const simIncidentRootDeviceIds = new Set<string>();
  const simIncidentByDeviceId = new Map<string, IncidentSummaryResponse>();
  for (const inc of activeSimIncidents) {
    if (inc.primary_device_id) {
      simIncidentRootDeviceIds.add(inc.primary_device_id);
      simIncidentByDeviceId.set(inc.primary_device_id, inc);
    }
  }

  // Enrich suspected root / affected keys ONLY when on-demand IncidentDetailResponse is loaded
  const detailAffectedNodeKeys = new Set<string>(
    safeSelectedDetail?.source_type === "SIMULATED_ENGINE"
      ? (safeSelectedDetail.blast_radius?.affected_node_keys ?? [])
      : [],
  );
  const detailRootEntity =
    safeSelectedDetail?.source_type === "SIMULATED_ENGINE"
      ? (safeSelectedDetail.blast_radius?.suspected_root_entity ?? null)
      : null;

  const baseSimVisualFallback: HardwareVisualState =
    simStatus === "RUNNING"
      ? "ONLINE"
      : simStatus === "PAUSED"
        ? "DEGRADED"
        : "NO_ACTIVE_AGENT";

  // Build candidate cluster nodes from read-only NetworkDetailResponse (or fallback to DeviceResponse[])
  const candidateSimNodes: Array<{
    vm: SpatialHardwareNodeVM;
    priority: number;
  }> = [];

  if (activeNetworkDetail && activeNetworkDetail.nodes.length > 0) {
    const devicesById = new Map(safeSimDevices.map((d) => [d.id, d]));
    for (const node of activeNetworkDetail.nodes) {
      const matchedDevice = node.device_id ? devicesById.get(node.device_id) ?? null : null;
      const nodeAnoms = node.device_id ? (simAnomaliesByDevice.get(node.device_id) ?? []) : [];
      const isRoot =
        (node.device_id !== null && simIncidentRootDeviceIds.has(node.device_id)) ||
        detailRootEntity === node.node_key;
      const isAffected = detailAffectedNodeKeys.has(node.node_key);
      const maxSev = nodeAnoms.reduce<SeverityLevel | null>(
        (acc, a) => (acc ? higherSeverity(acc, a.severity) : a.severity),
        node.device_id ? (simIncidentByDeviceId.get(node.device_id)?.severity ?? null) : null,
      );

      let visualStatus = mapDeviceStatusToVisual(matchedDevice?.status, baseSimVisualFallback);
      if (isRoot && maxSev === "CRITICAL") {
        visualStatus = "REVOKED";
      } else if (nodeAnoms.length > 0 && visualStatus === "ONLINE") {
        visualStatus = "DEGRADED";
      }

      const tier = resolveSimulatedNodeTier(node);
      const assetId: HardwareAssetId = node.hardware_profile;
      const priority = isRoot
        ? 0
        : isAffected || nodeAnoms.length > 0
          ? 1
          : tier === "core"
            ? 2
            : tier === "edge"
              ? 3
              : 4;

      candidateSimNodes.push({
        priority,
        vm: {
          entityKey: `sim:${node.node_key}`,
          deviceId: node.device_id,
          nodeKey: node.node_key,
          label: node.label,
          subtitle: `${node.node_type.replace("_", " ").toUpperCase()} · ${node.ip_label}`,
          source: "SIMULATED_ENGINE",
          assetId,
          modelCode: HARDWARE_ASSET_REGISTRY[assetId].modelCode,
          status: visualStatus,
          roleTier: tier,
          ipAddress: node.ip_label,
          osPlatform: matchedDevice?.os_platform ?? null,
          isGateway: node.is_gateway,
          anomalyCount: nodeAnoms.length,
          maxSeverity: maxSev,
          hasOpenIncidentRoot: isRoot,
          lastSeenAt: matchedDevice?.last_seen_at ?? latestSimSession?.last_activity_at ?? null,
        },
      });
    }
  } else if (safeSimDevices.length > 0) {
    for (const dev of safeSimDevices) {
      const nodeAnoms = simAnomaliesByDevice.get(dev.id) ?? [];
      const isRoot = simIncidentRootDeviceIds.has(dev.id);
      const maxSev = nodeAnoms.reduce<SeverityLevel | null>(
        (acc, a) => (acc ? higherSeverity(acc, a.severity) : a.severity),
        simIncidentByDeviceId.get(dev.id)?.severity ?? null,
      );
      const assetId = resolveAssetForDeviceType(dev.device_type);
      const tier: "core" | "edge" | "endpoint" =
        dev.device_type === "ROUTER" || dev.device_type === "DNS_SERVICE"
          ? "core"
          : dev.device_type === "SERVER"
            ? "edge"
            : "endpoint";

      const priority = isRoot ? 0 : nodeAnoms.length > 0 ? 1 : tier === "core" ? 2 : tier === "edge" ? 3 : 4;
      candidateSimNodes.push({
        priority,
        vm: {
          entityKey: `sim:${dev.simulation_node_id ?? dev.id}`,
          deviceId: dev.id,
          nodeKey: dev.simulation_node_id ?? dev.id,
          label: dev.name,
          subtitle: `${dev.device_type} · ${dev.primary_ip ?? "Virtual IP"}`,
          source: "SIMULATED_ENGINE",
          assetId,
          modelCode: HARDWARE_ASSET_REGISTRY[assetId].modelCode,
          status: mapDeviceStatusToVisual(dev.status, baseSimVisualFallback),
          roleTier: tier,
          ipAddress: dev.primary_ip,
          osPlatform: dev.os_platform,
          isGateway: dev.device_type === "ROUTER",
          anomalyCount: nodeAnoms.length,
          maxSeverity: maxSev,
          hasOpenIncidentRoot: isRoot,
          lastSeenAt: dev.last_seen_at,
        },
      });
    }
  }

  // Deterministic sort: priority ASC -> nodeKey alphabetical ASC (ADR-042)
  candidateSimNodes.sort(
    (a, b) => a.priority - b.priority || a.vm.nodeKey.localeCompare(b.vm.nodeKey),
  );

  const totalClusterNodeCount = Math.max(
    candidateSimNodes.length,
    overview?.simulated.virtual_nodes ?? 0,
  );
  const visibleClusterNodes = candidateSimNodes
    .slice(0, maxSimClusterNodes)
    .map((entry) => entry.vm);
  const hiddenOverflowCount = Math.max(0, totalClusterNodeCount - visibleClusterNodes.length);

  const visibleEntityKeys = new Set(visibleClusterNodes.map((n) => n.entityKey));
  const visibleLinks: SimulatedLinkVM[] = (activeNetworkDetail?.links ?? ([] as SimulationLinkResponse[]))
    .map((lk) => ({
      linkKey: lk.link_key,
      sourceEntityKey: `sim:${lk.source_node_key}`,
      targetEntityKey: `sim:${lk.target_node_key}`,
      state: lk.initial_state,
      bandwidthMbps: lk.bandwidth_mbps,
    }))
    .filter(
      (lk) =>
        visibleEntityKeys.has(lk.sourceEntityKey) && visibleEntityKeys.has(lk.targetEntityKey),
    );

  // Build blind SIMULATED_ENGINE diagnostic signals (ADR-012)
  const simDiagnosticSignals: OverviewDiagnosticSignalDraft[] = [];
  const signalSeenKeys = new Set<string>();
  for (const node of visibleClusterNodes) {
    if (node.hasOpenIncidentRoot || node.anomalyCount > 0) {
      const inc = node.deviceId ? simIncidentByDeviceId.get(node.deviceId) : undefined;
      const sig: OverviewDiagnosticSignalDraft = {
        entityKey: node.entityKey,
        source: "SIMULATED_ENGINE",
        severity: node.maxSeverity ?? "MEDIUM",
        isSuspectedRoot: node.hasOpenIncidentRoot,
        evidenceTag: inc ? `${inc.evidence_count} ev` : `${node.anomalyCount} anom`,
        incidentId: inc?.id ?? null,
      };
      assertBlindOverviewSignal(sig as unknown as Record<string, unknown>);
      simDiagnosticSignals.push(sig);
      signalSeenKeys.add(node.entityKey);
    }
  }
  // If an active simulated incident has no mapped device on the visible cluster, signal first core node cleanly
  if (simDiagnosticSignals.length === 0 && activeSimIncidents.length > 0 && visibleClusterNodes[0]) {
    const topInc = activeSimIncidents[0];
    if (!signalSeenKeys.has(visibleClusterNodes[0].entityKey)) {
      const sig: OverviewDiagnosticSignalDraft = {
        entityKey: visibleClusterNodes[0].entityKey,
        source: "SIMULATED_ENGINE",
        severity: topInc.severity,
        isSuspectedRoot: true,
        evidenceTag: `${topInc.evidence_count} ev`,
        incidentId: topInc.id,
      };
      assertBlindOverviewSignal(sig as unknown as Record<string, unknown>);
      simDiagnosticSignals.push(sig);
    }
  }

  const simulatedWing: SimulatedWingViewModel = {
    sourceType: "SIMULATED_ENGINE",
    status: simStatus,
    notice:
      overview?.simulated.notice ??
      "No active virtual simulation running. Start a session in PhantomSim.",
    readiness: simReadiness,
    epistemicLabel: DETERMINISTIC_READINESS_LABEL,
    epistemicDisclaimer: DETERMINISTIC_READINESS_DISCLAIMER,
    activeSessions: overview?.simulated.active_sessions ?? 0,
    virtualNodes: overview?.simulated.virtual_nodes ?? candidateSimNodes.length,
    availableNetworksCount: input.simNetworks.length,
    activeIncidentsCount: overview?.simulated.active_incidents ?? activeSimIncidents.length,
    avgLatencyMs: sanitizeNonNegativeFinite(overview?.simulated.avg_latency_ms),
    jitterMs: sanitizeNonNegativeFinite(overview?.simulated.jitter_ms),
    packetLossPct: sanitizePercentage(overview?.simulated.packet_loss_pct),
    throughputRxKbps: simThroughput.rxKbps,
    throughputTxKbps: simThroughput.txKbps,
    lastUpdatedAt: overview?.simulated.last_updated_at ?? null,
    latestSession: latestSimSession,
    activeNetworkId,
    activeNetworkName: activeNetworkDetail?.name ?? activeNetworkSummary?.name ?? null,
    chartData: buildChartSeries(safeSimSeries),
    visibleClusterNodes,
    visibleLinks,
    totalClusterNodeCount,
    hiddenOverflowCount,
    allDevices: safeSimDevices,
    activeAnomalies: safeSimAnomalies,
    incidents: safeSimIncidents,
    diagnosticSignals: simDiagnosticSignals,
  };

  // =========================================================================
  // 3. PLATFORM RUNTIME SYSTEM STATUS BRIDGE
  // =========================================================================
  const dbStatus = input.systemSettings?.database_status ?? "checking";
  const aiMode = input.systemSettings?.ai_mode ?? "deterministic_fallback";
  const transportMode = input.systemSettings?.realtime_transport_mode ?? "http_polling";

  const subsystems: SystemSubsystemVM[] = [
    {
      key: "postgres",
      entityKey: "system:postgres",
      label: "PostgreSQL 16",
      status:
        dbStatus === "connected" ? "ONLINE" : dbStatus === "degraded" ? "REVOKED" : "NO_ACTIVE_AGENT",
      valueLabel: dbStatus === "connected" ? "Connected" : dbStatus === "degraded" ? "Degraded" : "Checking",
      detail: `Primary persistent telemetry & diagnostics store (${input.systemSettings?.database_engine ?? "postgresql"}).`,
    },
    {
      key: "polling",
      entityKey: "system:polling",
      label: "Embarko HTTP Polling",
      status:
        input.polling.status === "connected"
          ? "ONLINE"
          : input.polling.status === "degraded"
            ? "DEGRADED"
            : "NO_ACTIVE_AGENT",
      valueLabel:
        input.polling.status === "connected"
          ? `Live · Cursor #${input.polling.cursor}`
          : input.polling.status === "paused"
            ? "Paused (Tab Hidden)"
            : input.polling.status === "degraded"
              ? `Degraded (${input.polling.errorCount} err)`
              : "Idle",
      detail: `Transport mode: ${transportMode}. Poll interval ${Math.round(input.polling.intervalMs / 1000)}s.`,
    },
    {
      key: "intelligence",
      entityKey: "system:intelligence",
      label: "Intelligence Engine",
      status: aiMode === "gemini_configured" ? "ONLINE" : "DEGRADED",
      valueLabel: aiMode === "gemini_configured" ? "Gemini Grounded" : "Deterministic Fallback",
      detail:
        aiMode === "gemini_configured"
          ? `Grounded Gemini (${input.systemSettings?.gemini_model ?? "configured"}) over deterministic RCA.`
          : "Deterministic RCA & rule/fallback explanations active (zero external API required).",
    },
  ];

  const system: SystemStatusViewModel = {
    databaseStatus: dbStatus,
    databaseEngine: input.systemSettings?.database_engine ?? "postgresql",
    realtimeTransportMode: transportMode,
    pollingStatus: input.polling.status,
    lastPollSyncAt: input.polling.lastSyncAt,
    pollCursor: input.polling.cursor,
    aiMode,
    geminiModel: input.systemSettings?.gemini_model ?? null,
    subsystems,
  };

  // =========================================================================
  // 4. PROVENANCE-TAGGED ACTIVITY TIMELINE (NEVER BLENDED WITHOUT SOURCE)
  // =========================================================================
  const timeline: ActivityTimelineItemVM[] = [];

  for (const notif of input.notifications) {
    if (isDemo && notif.source === "REAL_AGENT") continue;
    timeline.push({
      id: `notif:${notif.id}`,
      source: notif.source,
      category: "realtime",
      title: notif.title,
      detail: notif.detail,
      timestamp: notif.timestamp,
    });
  }

  for (const inc of [...safeRealIncidents.slice(0, 6), ...safeSimIncidents.slice(0, 6)]) {
    const matchedSimNode =
      inc.source_type === "SIMULATED_ENGINE" && inc.primary_device_id
        ? visibleClusterNodes.find((n) => n.deviceId === inc.primary_device_id)
        : undefined;
    timeline.push({
      id: `inc:${inc.id}`,
      source: inc.source_type,
      category: "incident",
      title: inc.title,
      detail: `${inc.root_cause_category.replace(/_/g, " ")} · ${inc.evidence_count} evidence items`,
      timestamp: inc.updated_at || inc.opened_at,
      severity: inc.severity,
      selectionTarget: {
        kind: "incident",
        incidentId: inc.id,
        source: inc.source_type,
        targetEntityKey:
          inc.source_type === "REAL_AGENT"
            ? "real:local_nic"
            : (matchedSimNode?.entityKey ?? null),
      },
    });
  }

  for (const anom of [...safeRealAnomalies.slice(0, 6), ...safeSimAnomalies.slice(0, 6)]) {
    timeline.push({
      id: `anom:${anom.id}`,
      source: anom.source_type,
      category: "anomaly",
      title: `${anom.anomaly_type.replace(/_/g, " ")} (${anom.detector_method})`,
      detail: `${anom.device_label ?? anom.device_id} · Score ${anom.anomaly_score.toFixed(2)}`,
      timestamp: anom.detected_at,
      severity: anom.severity,
    });
  }

  timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // =========================================================================
  // 5. ACCESSIBLE DOM SPATIAL ENTITY ROSTER (WCAG 2.2 PARITY + `[` / `]`)
  // =========================================================================
  const rosterEntities: RosterEntityItemVM[] = [];

  if (!isDemo) {
    for (const node of realHardwareNodes) {
      rosterEntities.push({
        entityKey: node.entityKey,
        label: node.label,
        subtitle: node.subtitle,
        group: "real",
        source: "REAL_AGENT",
        status: node.status,
        anomalyCount: node.anomalyCount,
        selection: {
          kind: "device",
          source: "REAL_AGENT",
          entityKey: node.entityKey,
          deviceId: node.deviceId ?? undefined,
        },
      });
    }
    for (const pb of realProbeBoundaries) {
      rosterEntities.push({
        entityKey: pb.entityKey,
        label: pb.label,
        subtitle: `${pb.roleLabel} · ${pb.primaryMetric}`,
        group: "real",
        source: "REAL_AGENT",
        status: pb.status,
        anomalyCount: 0,
        selection: { kind: "probe-boundary", hopKey: pb.hopKey },
      });
    }
  }

  for (const node of visibleClusterNodes) {
    rosterEntities.push({
      entityKey: node.entityKey,
      label: node.label,
      subtitle: node.subtitle,
      group: "simulated",
      source: "SIMULATED_ENGINE",
      status: node.status,
      anomalyCount: node.anomalyCount,
      selection: {
        kind: "device",
        source: "SIMULATED_ENGINE",
        entityKey: node.entityKey,
        deviceId: node.deviceId ?? undefined,
      },
    });
  }

  for (const sub of subsystems) {
    rosterEntities.push({
      entityKey: sub.entityKey,
      label: sub.label,
      subtitle: sub.valueLabel,
      group: "system",
      source: "SYSTEM",
      status: sub.status,
      anomalyCount: 0,
      selection: { kind: "subsystem", subsystem: sub.key },
    });
  }

  return {
    generatedAt: overview?.generated_at ?? null,
    isDemo,
    real: realWing,
    simulated: simulatedWing,
    system,
    activityTimeline: timeline.slice(0, 24),
    rosterEntities,
    selectedIncidentDetail: safeSelectedDetail,
  };
}
