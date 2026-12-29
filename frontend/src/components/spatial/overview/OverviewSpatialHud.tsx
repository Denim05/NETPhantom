import * as React from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Info,
  KeyRound,
  Network,
  PanelRight,
  Radio,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  formatConfidencePct,
  formatLatencyMs,
  formatPacketLossPct,
  formatRelativeTime,
} from "@/lib/format";
import type {
  EnvironmentScope,
  IncidentDetailResponse,
  IncidentSummaryResponse,
  SeverityLevel,
  TimeWindow,
} from "@/lib/types";
import {
  IconAnomalySigma,
  IconBlastRadius,
  IconDeterministicRule,
  IconDnsResolver,
  IconGroundedAi,
  IconProvenanceReal,
  IconProvenanceSim,
  IconReadOnlyShield,
  IconSpectralNode,
} from "@/components/icons/netphantom-icons";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassSurface } from "@/components/ui/glass-surface";
import { ErrorPanel, Skeleton } from "@/components/ui/state-panels";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { TelemetryChartFrame } from "@/components/ui/telemetry-chart-frame";
import { TimeRangeControl } from "@/components/ui/time-range-control";
import {
  ConnectionStatusLight,
  DeviceIdentityPlate,
  GlassInspector,
  HardwareCameraControls,
} from "@/components/spatial/primitives";
import { RadialHealthGauge } from "@/components/spatial/orbit-telemetry";
import {
  getSelectionEntityKey,
  OVERVIEW_SELECTABLE_PRESETS,
  type OverviewCameraPresetId,
  type OverviewDockState,
  type OverviewDockTab,
  type OverviewProvenanceFilter,
  type OverviewSelection,
} from "./overview-presets";
import {
  ADR_031_CONFIDENCE_DISCLOSURE,
  DETERMINISTIC_READINESS_DISCLAIMER,
  DETERMINISTIC_READINESS_LABEL,
  REAL_PROBE_BOUNDARY_DISCLAIMER,
  type OverviewChamberViewModel,
} from "./overview-view-model";

/**
 * Stage C — Accessible Plane 2 / Plane 3 Spatial HUD for the Orbital Command Chamber.
 *
 * STRICT INVARIANTS:
 *  - ZERO Three.js / R3F / Drei imports.
 *  - Dense data (charts, incidents, activity, entity roster) sit inside opaque #0E1525 Plane 3 wells.
 *  - Real and Simulated health/telemetry capsules remain strictly separated (ADR-041).
 *  - Readiness scores are explicitly labeled "Deterministic Readiness (0–100)" — never SLA uptime
 *    or calibrated probability (ADR-043 / ADR-031).
 */

function formatThroughputKbps(
  rx: number | null,
  tx: number | null,
): string {
  if (rx === null && tx === null) return "Unmeasured";
  const fmt = (v: number | null) =>
    v === null
      ? "—"
      : v >= 1000
        ? `${(v / 1000).toFixed(1)} Mbps`
        : `${v.toFixed(0)} kbps`;
  return `↓ ${fmt(rx)} · ↑ ${fmt(tx)}`;
}

function severityBadgeVariant(
  severity: SeverityLevel,
): "critical" | "warning" | "info" | "neutral" {
  switch (severity) {
    case "CRITICAL":
      return "critical";
    case "HIGH":
      return "warning";
    case "MEDIUM":
      return "info";
    default:
      return "neutral";
  }
}

export interface OverviewSpatialHudProps {
  viewModel: OverviewChamberViewModel;
  isLoading: boolean;
  overviewError: { message: string; requestId?: string } | null;
  diagnosticsError: { message: string; requestId?: string } | null;
  onRetryOverview: () => void;
  onRetryDiagnostics: () => void;
  environmentScope: EnvironmentScope;
  onScopeChange: (scope: EnvironmentScope) => void;
  timeWindow: TimeWindow;
  onTimeWindowChange: (w: TimeWindow) => void;
  timezone: string;
  cameraPreset: OverviewCameraPresetId;
  onSelectCameraPreset: (preset: OverviewCameraPresetId) => void;
  onResetCameraView: () => void;
  selection: OverviewSelection;
  onSelect: (selection: OverviewSelection) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  dockState: OverviewDockState;
  onDockStateChange: (next: OverviewDockState) => void;
  activeDockTab: OverviewDockTab;
  onDockTabChange: (tab: OverviewDockTab) => void;
  provenanceFilter: OverviewProvenanceFilter;
  onProvenanceFilterChange: (f: OverviewProvenanceFilter) => void;
  selectedIncidentDetailLoading: boolean;
  selectedIncidentDetail: IncidentDetailResponse | null;
  canEnrollAgents: boolean;
  onOpenEnrollAgent: () => void;
  onSwitchToOperator: () => void;
  demoBannerDismissed: boolean;
  onDismissDemoBanner: () => void;
  liveAnnouncement: string;
  isMobileViewport: boolean;
}

function WingReadinessCapsule({
  side,
  title,
  provenance,
  status,
  score,
  band,
  summary,
  metrics,
  actionLinkTo,
  actionLinkLabel,
  lockedNotice,
  emptyNotice,
  emptyCta,
  overflowBadge,
}: {
  side: "real" | "simulated";
  title: string;
  provenance: "REAL_AGENT" | "SIMULATED_ENGINE";
  status: string;
  score: number | null;
  band: "OPTIMAL" | "DEGRADED" | "CRITICAL" | "UNMEASURED";
  summary: string;
  metrics: Array<{ id: string; label: string; value: string; sublabel?: string; muted?: boolean }>;
  actionLinkTo: string;
  actionLinkLabel: string;
  lockedNotice?: { heading: string; detail: string; onSwitchOperator: () => void };
  emptyNotice?: { heading: string; detail: string };
  emptyCta?: React.ReactNode;
  overflowBadge?: string | null;
}) {
  const isReal = side === "real";
  return (
    <GlassSurface
      level={2}
      provenanceSheen={isReal ? "real" : "simulated"}
      className={cn(
        "w-full max-w-[324px] p-3 shadow-[0_18px_42px_rgba(0,0,0,0.52)]",
        lockedNotice && "border-[#d97706]/50",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {isReal ? (
              <IconProvenanceReal size={14} className="shrink-0 text-[#34d399]" />
            ) : (
              <IconProvenanceSim size={14} className="shrink-0 text-[#a78bfa]" />
            )}
            <h2 className="truncate font-display text-[13.5px] font-semibold tracking-tight text-[#f1f5f9]">
              {title}
            </h2>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <ProvenanceBadge source={provenance} size="xs" />
            <StatusIndicator status={status} />
          </div>
        </div>
        <Link
          to={actionLinkTo}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium hover:underline",
            isReal ? "text-[#60a5fa]" : "text-[#a78bfa]",
          )}
        >
          {actionLinkLabel}
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>

      {lockedNotice ? (
        <div className="mt-3 rounded-lg border border-[#d97706]/45 bg-[#0e1525] p-3">
          <p className="text-[12.5px] font-semibold text-[#fcd34d]">{lockedNotice.heading}</p>
          <p className="mt-1 text-[11.5px] leading-snug text-[#a3b3c9]">{lockedNotice.detail}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={lockedNotice.onSwitchOperator}
            className="mt-2.5 w-full"
          >
            Switch to Operator Login
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0e1525] p-2">
            <RadialHealthGauge
              score={score}
              band={band}
              label="Readiness"
              size={82}
              className="shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.08em] text-[#cbd5e1]">
                {DETERMINISTIC_READINESS_LABEL}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[#94a3b8]">{summary}</p>
              <p
                className="mt-1 text-[9.5px] leading-tight text-[#7c8fa9]"
                title={DETERMINISTIC_READINESS_DISCLAIMER}
              >
                Heuristic from observed telemetry · Not SLA uptime or calibrated probability.
              </p>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {metrics.map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-white/[0.08] bg-[#0e1525] px-2.5 py-2"
              >
                <div className="text-[10px] font-medium text-[#7c8fa9]">{m.label}</div>
                <div
                  className={cn(
                    "mt-0.5 truncate font-mono-tech text-[12.5px] font-semibold tabular-nums",
                    m.muted ? "text-[#64748b]" : "text-[#f1f5f9]",
                  )}
                >
                  {m.value}
                </div>
                {m.sublabel && (
                  <div className="mt-0.5 truncate font-mono-tech text-[9.5px] text-[#7c8fa9]">
                    {m.sublabel}
                  </div>
                )}
              </div>
            ))}
          </div>

          {overflowBadge && (
            <div className="mt-2 flex items-center justify-between rounded-md border border-[#8b5cf6]/35 bg-[#22173d]/55 px-2.5 py-1 font-mono-tech text-[10.5px] text-[#c4b5fd]">
              <span>{overflowBadge}</span>
              <Link to="/sim" className="underline hover:text-white">
                View all
              </Link>
            </div>
          )}

          {emptyNotice && (
            <div className="mt-2.5 rounded-lg border border-dashed border-[#2a3a57] bg-[#0e1525] p-2.5">
              <p className="text-[11.5px] font-medium text-[#f1f5f9]">{emptyNotice.heading}</p>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">{emptyNotice.detail}</p>
              {emptyCta && <div className="mt-2">{emptyCta}</div>}
            </div>
          )}
        </>
      )}
    </GlassSurface>
  );
}

function ContextualInspectorDrawer({
  viewModel,
  selection,
  selectedIncidentDetailLoading,
  selectedIncidentDetail,
  onClose,
}: {
  viewModel: OverviewChamberViewModel;
  selection: OverviewSelection;
  selectedIncidentDetailLoading: boolean;
  selectedIncidentDetail: IncidentDetailResponse | null;
  onClose: () => void;
}) {
  const headingRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (selection.kind !== "none") {
      headingRef.current?.focus();
    }
  }, [selection]);

  if (selection.kind === "none") return null;

  let content: React.ReactNode = null;
  let title = "Spatial Inspector";
  let subtitle = "Contextual telemetry & provenance";
  let badge: React.ReactNode = null;

  if (selection.kind === "device") {
    const node =
      selection.source === "REAL_AGENT"
        ? viewModel.real.hardwareNodes.find((n) => n.entityKey === selection.entityKey)
        : viewModel.simulated.visibleClusterNodes.find((n) => n.entityKey === selection.entityKey);

    title = node?.label ?? "Hardware Node";
    subtitle = node?.subtitle ?? selection.entityKey;
    badge = <ProvenanceBadge source={selection.source} size="xs" />;

    content = node ? (
      <div className="space-y-3">
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3">
          <DeviceIdentityPlate
            modelCode={node.modelCode}
            name={node.label}
            osLabel={node.osPlatform ?? (node.source === "REAL_AGENT" ? "Local OS" : "Virtual Node")}
            runtimeVersion={node.ipAddress ?? "No IP reported"}
            status={node.status}
            provenanceLabel={node.source}
            readOnly
          />
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11.5px]">
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[#7c8fa9]">Hardware Asset</div>
            <div className="mt-0.5 font-mono-tech text-[#f1f5f9]">{node.assetId}</div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[#7c8fa9]">Active Anomalies</div>
            <div className="mt-0.5 font-mono-tech text-[#f1f5f9]">{node.anomalyCount}</div>
          </div>
          <div className="col-span-2 rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[#7c8fa9]">Last Observed Activity</div>
            <div className="mt-0.5 font-mono-tech text-[#f1f5f9]">
              {node.lastSeenAt ? formatRelativeTime(node.lastSeenAt) : "Unmeasured"}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" asChild className="flex-1">
            <Link to={node.source === "REAL_AGENT" ? "/local-monitor" : "/sim"}>
              {node.source === "REAL_AGENT" ? "Open Local Monitor" : "Open PhantomSim"}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/devices">Device Center</Link>
          </Button>
        </div>
      </div>
    ) : (
      <p className="text-[12px] text-[#94a3b8]">Device is no longer present in the current window.</p>
    );
  } else if (selection.kind === "probe-boundary") {
    const pb = viewModel.real.probeBoundaries.find((b) => b.hopKey === selection.hopKey);
    title = pb?.label ?? "Probe Boundary";
    subtitle = "Observed Response Boundary · REAL_AGENT";
    badge = <Badge variant="info" size="xs">INFERRED HOP</Badge>;

    content = pb && (
      <div className="space-y-3">
        <div className="rounded-xl border border-[#38bdf8]/35 bg-[#0e1525] p-3">
          <div className="flex items-start gap-2 text-[11.5px] leading-relaxed text-[#cbd5e1]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
            <span>{REAL_PROBE_BOUNDARY_DISCLAIMER}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[10.5px] text-[#7c8fa9]">Observed Probe</div>
            <div className="mt-0.5 font-mono-tech text-[13px] font-semibold text-[#f1f5f9]">
              {pb.primaryMetric}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[10.5px] text-[#7c8fa9]">Detail / Code</div>
            <div className="mt-0.5 truncate font-mono-tech text-[12px] text-[#cbd5e1]">
              {pb.secondaryMetric}
            </div>
          </div>
        </div>
        <Button variant="secondary" size="sm" asChild className="w-full">
          <Link to="/local-monitor">
            Inspect Full Probe Chain
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    );
  } else if (selection.kind === "incident") {
    const incList =
      selection.source === "REAL_AGENT"
        ? viewModel.real.incidents
        : viewModel.simulated.incidents;
    const summary: IncidentSummaryResponse | undefined = incList.find(
      (i) => i.id === selection.incidentId,
    );
    title = summary?.title ?? "Diagnostic Incident";
    subtitle = summary
      ? `${summary.root_cause_category.replace(/_/g, " ")} · ${summary.status}`
      : selection.incidentId;
    badge = summary ? (
      <div className="flex items-center gap-1.5">
        <ProvenanceBadge source={summary.source_type} size="xs" />
        <Badge variant={severityBadgeVariant(summary.severity)} size="xs">
          {summary.severity}
        </Badge>
      </div>
    ) : null;

    const detailMatches =
      selectedIncidentDetail && selectedIncidentDetail.id === selection.incidentId
        ? selectedIncidentDetail
        : null;

    content = summary ? (
      <div className="space-y-3">
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#94a3b8]">
              {ADR_031_CONFIDENCE_DISCLOSURE}
            </span>
            <span className="font-mono-tech text-[15px] font-semibold text-[#f1f5f9] tabular-nums">
              {formatConfidencePct(summary.confidence_score)}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-2 text-[11px]">
            <div>
              <span className="text-[#7c8fa9]">Evidence Items:</span>{" "}
              <span className="font-mono-tech text-[#f1f5f9]">{summary.evidence_count}</span>
            </div>
            <div>
              <span className="text-[#7c8fa9]">Opened:</span>{" "}
              <span className="font-mono-tech text-[#f1f5f9]">
                {formatRelativeTime(summary.opened_at)}
              </span>
            </div>
          </div>
        </div>

        {/* On-demand IncidentDetailResponse enrichment (blast_radius) */}
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3">
          <div className="flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] text-[#93c5fd]">
            <IconBlastRadius size={14} />
            Topology Blast Radius
          </div>
          {selectedIncidentDetailLoading ? (
            <div className="mt-2 space-y-1.5" aria-busy="true">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : detailMatches ? (
            <div className="mt-2 space-y-1 text-[11.5px] text-[#cbd5e1]">
              <div>
                <span className="text-[#7c8fa9]">Suspected Root:</span>{" "}
                <span className="font-mono-tech text-[#f1f5f9]">
                  {detailMatches.blast_radius?.suspected_root_entity ??
                    summary.primary_device_id ??
                    "Unmapped"}
                </span>
              </div>
              <div>
                <span className="text-[#7c8fa9]">Affected Entities:</span>{" "}
                <span className="font-mono-tech text-[#f1f5f9]">
                  {detailMatches.blast_radius?.affected_node_keys?.length ?? 0}
                </span>
              </div>
            </div>
          ) : (
            <p className="mt-1.5 text-[11.5px] text-[#94a3b8]">
              Primary device: <span className="font-mono-tech">{summary.primary_device_id ?? "Session-wide"}</span>
            </p>
          )}
        </div>

        <Button size="sm" asChild className="w-full">
          <Link to={`/ai?incident=${encodeURIComponent(summary.id)}`}>
            <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
            Investigate in PhantomAI
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    ) : (
      <p className="text-[12px] text-[#94a3b8]">Incident details unavailable.</p>
    );
  } else if (selection.kind === "subsystem") {
    const sub = viewModel.system.subsystems.find((s) => s.key === selection.subsystem);
    title = sub?.label ?? "Platform Subsystem";
    subtitle = "System Status Bridge (Read-Only)";
    badge = sub ? <ConnectionStatusLight status={sub.status} /> : null;
    content = sub && (
      <div className="space-y-3">
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3">
          <div className="font-mono-tech text-[13px] font-semibold text-[#f1f5f9]">
            {sub.valueLabel}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-[#a3b3c9]">{sub.detail}</p>
        </div>
        <Button variant="secondary" size="sm" asChild className="w-full">
          <Link to="/settings">
            Open Settings &amp; System Health
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Spatial entity inspector"
      data-testid="overview-glass-inspector"
      className="w-full max-w-[348px] max-h-[calc(100%-16px)] overflow-y-auto"
      style={{ scrollPaddingTop: "72px", scrollPaddingBottom: "72px" }}
    >
      <GlassInspector
        title={title}
        subtitle={subtitle}
        badge={
          <div className="flex items-center gap-2">
            {badge}
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="Close spatial inspector"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        }
      >
        <div ref={headingRef} tabIndex={-1} className="outline-none">
          {content}
        </div>
      </GlassInspector>
    </aside>
  );
}

/**
 * Shared Plane 3 Solid Analytical Content (reused cleanly inside both Desktop Lower Dock
 * and Mobile SpatialBottomSheet so zero analytical parity is lost across breakpoints).
 */
export function OverviewAnalyticalWell({
  viewModel,
  activeTab,
  onTabChange,
  provenanceFilter,
  onProvenanceFilterChange,
  environmentScope,
  timeWindow,
  selection,
  onSelect,
  diagnosticsError,
  onRetryDiagnostics,
  canEnrollAgents,
  onOpenEnrollAgent,
  onSwitchToOperator,
  compactCharts = false,
  isMobileSheet = false,
}: {
  viewModel: OverviewChamberViewModel;
  activeTab: OverviewDockTab;
  onTabChange: (tab: OverviewDockTab) => void;
  provenanceFilter: OverviewProvenanceFilter;
  onProvenanceFilterChange: (f: OverviewProvenanceFilter) => void;
  environmentScope: EnvironmentScope;
  timeWindow: TimeWindow;
  selection: OverviewSelection;
  onSelect: (selection: OverviewSelection) => void;
  diagnosticsError: { message: string; requestId?: string } | null;
  onRetryDiagnostics: () => void;
  canEnrollAgents: boolean;
  onOpenEnrollAgent: () => void;
  onSwitchToOperator: () => void;
  compactCharts?: boolean;
  isMobileSheet?: boolean;
}) {
  const [rosterSearch, setRosterSearch] = React.useState("");
  const selectedKey = getSelectionEntityKey(selection);

  const showRealChart = isMobileSheet
    ? environmentScope === "real"
    : environmentScope === "split" || environmentScope === "real";
  const showSimChart = isMobileSheet
    ? environmentScope !== "real"
    : environmentScope === "split" || environmentScope === "simulated";

  const combinedIncidents = React.useMemo(() => {
    const items = [
      ...(provenanceFilter === "SIMULATED_ENGINE" || viewModel.isDemo
        ? []
        : viewModel.real.incidents),
      ...(provenanceFilter === "REAL_AGENT" ? [] : viewModel.simulated.incidents),
    ];
    return items.sort(
      (a, b) => new Date(b.updated_at || b.opened_at).getTime() - new Date(a.updated_at || a.opened_at).getTime(),
    );
  }, [provenanceFilter, viewModel.isDemo, viewModel.real.incidents, viewModel.simulated.incidents]);

  const combinedAnomalies = React.useMemo(() => {
    const items = [
      ...(provenanceFilter === "SIMULATED_ENGINE" || viewModel.isDemo
        ? []
        : viewModel.real.activeAnomalies),
      ...(provenanceFilter === "REAL_AGENT" ? [] : viewModel.simulated.activeAnomalies),
    ];
    return items.sort(
      (a, b) => new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime(),
    );
  }, [provenanceFilter, viewModel.isDemo, viewModel.real.activeAnomalies, viewModel.simulated.activeAnomalies]);

  const filteredTimeline = React.useMemo(() => {
    if (provenanceFilter === "all") return viewModel.activityTimeline;
    return viewModel.activityTimeline.filter((item) => item.source === provenanceFilter);
  }, [provenanceFilter, viewModel.activityTimeline]);

  const filteredRoster = React.useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return viewModel.rosterEntities;
    return viewModel.rosterEntities.filter(
      (r) => r.label.toLowerCase().includes(q) || r.subtitle.toLowerCase().includes(q),
    );
  }, [rosterSearch, viewModel.rosterEntities]);

  const totalActiveIssues = combinedIncidents.length + combinedAnomalies.length;

  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        isMobileSheet && "pb-[calc(16px+env(safe-area-inset-bottom,0px))]",
      )}
    >
      {/* Analytical Tablist + Provenance Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e2a42] pb-2">
        <div role="tablist" aria-label="Overview analytical views" className="inline-flex flex-wrap gap-1">
          {(
            [
              { id: "telemetry", label: "Live Telemetry", count: null },
              { id: "incidents", label: "Incidents & Threats", count: totalActiveIssues },
              { id: "activity", label: "Activity & Roster", count: viewModel.rosterEntities.length },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  "inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa]",
                  active
                    ? "bg-[#1b2740] text-[#f1f5f9] shadow-[inset_0_0_0_1px_#2a3a57]"
                    : "text-[#a3b3c9] hover:bg-[#141d31] hover:text-[#f1f5f9]",
                )}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className="rounded bg-[#090e1a] px-1.5 py-0.5 font-mono-tech text-[10px] text-[#93c5fd]">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {(activeTab === "incidents" || activeTab === "activity") && (
          <div
            role="group"
            aria-label="Provenance filter"
            className="inline-flex items-center gap-1 rounded-lg border border-[#1e2a42] bg-[#090e1a] p-0.5"
          >
            {(
              [
                { id: "all", label: "All Separated" },
                ...(!viewModel.isDemo ? [{ id: "REAL_AGENT" as const, label: "Real Only" }] : []),
                { id: "SIMULATED_ENGINE", label: "Simulated Only" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={provenanceFilter === f.id}
                onClick={() => onProvenanceFilterChange(f.id)}
                className={cn(
                  "rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                  provenanceFilter === f.id
                    ? "bg-[#1b2740] text-[#f1f5f9]"
                    : "text-[#7c8fa9] hover:text-[#cbd5e1]",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: LIVE TELEMETRY TRENDS (STRICTLY SEPARATED REAL & SIMULATED) */}
      {activeTab === "telemetry" && (
        <div
          role="tabpanel"
          aria-label="Live Telemetry"
          className={cn(
            "grid gap-3",
            showRealChart && showSimChart && !isMobileSheet ? "lg:grid-cols-2" : "grid-cols-1",
          )}
        >
          {showRealChart && (
            <TelemetryChartFrame
              title="Real Network Latency & Jitter Trend"
              subtitle={`Last ${timeWindow} · Real OS Measurements (${viewModel.real.chartData.length} samples)`}
              unit="ms"
              source="REAL_AGENT"
              primaryLabel="Avg Latency"
              secondaryLabel="Jitter"
              data={viewModel.real.chartData}
              height={compactCharts ? 165 : 210}
              emptyTitle={
                viewModel.isDemo
                  ? "Real Telemetry Series Locked in Demo Sandbox"
                  : "No Active Local Agent Telemetry in Window"
              }
              emptyDescription={viewModel.real.notice}
              emptyAction={
                viewModel.isDemo ? (
                  <Button variant="secondary" size="sm" onClick={onSwitchToOperator}>
                    Switch to Operator Login
                  </Button>
                ) : canEnrollAgents ? (
                  <Button size="sm" onClick={onOpenEnrollAgent}>
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Enroll Windows Agent
                  </Button>
                ) : undefined
              }
            />
          )}

          {showSimChart && (
            <TelemetryChartFrame
              title="Simulated Network Performance Trend"
              subtitle={`Last ${timeWindow} · Deterministic Virtual Lab (${viewModel.simulated.chartData.length} samples)`}
              unit="ms"
              source="SIMULATED_ENGINE"
              primaryLabel="Simulated RTT"
              secondaryLabel="Jitter"
              data={viewModel.simulated.chartData}
              height={compactCharts ? 165 : 210}
              emptyTitle="No Persisted Simulation Telemetry in Window"
              emptyDescription={`${viewModel.simulated.notice} Start a session in PhantomSim to stream deterministic SIMULATED_ENGINE telemetry.`}
              emptyAction={
                <Button variant="violet-action" size="sm" asChild>
                  <Link to="/sim">
                    <Network className="h-3.5 w-3.5" aria-hidden="true" />
                    Open PhantomSim Workbench
                  </Link>
                </Button>
              }
            />
          )}
        </div>
      )}

      {/* TAB 2: ACTIVE INCIDENTS & ANOMALIES (LIVE PHASE 6.3.1 DIAGNOSTICS) */}
      {activeTab === "incidents" && (
        <div role="tabpanel" aria-label="Incidents and Threats" className="space-y-3">
          {diagnosticsError && (
            <ErrorPanel
              title="Diagnostics query temporarily unavailable"
              message={diagnosticsError.message}
              requestId={diagnosticsError.requestId}
              onRetry={onRetryDiagnostics}
            />
          )}

          <div className="grid gap-3 lg:grid-cols-2">
            {/* Incidents Column */}
            <div className="rounded-xl border border-[#1e2a42] bg-[#090e1a] p-3">
              <div className="flex items-center justify-between gap-2 pb-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#f1f5f9]">
                  <IconBlastRadius size={14} className="text-[#f87171]" />
                  Diagnostic Incidents ({combinedIncidents.length})
                </span>
                <Link to="/ai" className="text-[11.5px] font-medium text-[#60a5fa] hover:underline">
                  Open PhantomAI
                </Link>
              </div>

              {combinedIncidents.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#1e2a42] px-3 py-4 text-center text-[12px] text-[#7c8fa9]">
                  No diagnostic incidents in the current filter.
                </p>
              ) : (
                <ul className="space-y-2">
                  {combinedIncidents.map((inc) => {
                    const matchedSim =
                      inc.source_type === "SIMULATED_ENGINE" && inc.primary_device_id
                        ? viewModel.simulated.visibleClusterNodes.find(
                            (n) => n.deviceId === inc.primary_device_id,
                          )
                        : undefined;
                    const targetEntityKey =
                      inc.source_type === "REAL_AGENT"
                        ? "real:local_nic"
                        : (matchedSim?.entityKey ?? null);
                    const isSelected =
                      selection.kind === "incident" && selection.incidentId === inc.id;

                    return (
                      <li key={inc.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelect({
                              kind: "incident",
                              incidentId: inc.id,
                              source: inc.source_type,
                              targetEntityKey,
                            })
                          }
                          aria-pressed={isSelected}
                          className={cn(
                            "w-full rounded-lg border p-2.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa]",
                            isSelected
                              ? "border-[#60a5fa] bg-[#112240]/75"
                              : "border-[#1e2a42] bg-[#0e1525] hover:border-[#2a3a57]",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <ProvenanceBadge source={inc.source_type} size="xs" />
                              <Badge variant={severityBadgeVariant(inc.severity)} size="xs">
                                {inc.severity}
                              </Badge>
                              <Badge variant="neutral" size="xs">
                                {inc.status}
                              </Badge>
                            </div>
                            <span className="font-mono-tech text-[10.5px] text-[#7c8fa9]">
                              {formatRelativeTime(inc.opened_at)}
                            </span>
                          </div>
                          <div className="mt-1.5 text-[12.5px] font-medium text-[#f1f5f9]">
                            {inc.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10.5px] text-[#94a3b8]">
                            <span>{inc.root_cause_category.replace(/_/g, " ")}</span>
                            <span>
                              Evidence-Strength (Uncalibrated):{" "}
                              {formatConfidencePct(inc.confidence_score)} · {inc.evidence_count} ev
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Active Anomalies Column */}
            <div className="rounded-xl border border-[#1e2a42] bg-[#090e1a] p-3">
              <div className="flex items-center justify-between gap-2 pb-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#f1f5f9]">
                  <IconAnomalySigma size={14} className="text-[#fbbf24]" />
                  Active Anomalies ({combinedAnomalies.length})
                </span>
                <Link
                  to="/detect"
                  className="text-[11.5px] font-medium text-[#60a5fa] hover:underline"
                >
                  Open PhantomDetect
                </Link>
              </div>

              {combinedAnomalies.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#1e2a42] px-3 py-4 text-center text-[12px] text-[#7c8fa9]">
                  No active anomalies detected in this scope.
                </p>
              ) : (
                <ul className="space-y-2">
                  {combinedAnomalies.slice(0, 8).map((anom) => (
                    <li
                      key={anom.id}
                      className="rounded-lg border border-[#1e2a42] bg-[#0e1525] p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ProvenanceBadge source={anom.source_type} size="xs" />
                          <Badge variant={severityBadgeVariant(anom.severity)} size="xs">
                            {anom.severity}
                          </Badge>
                        </div>
                        <span className="font-mono-tech text-[10.5px] text-[#7c8fa9]">
                          {anom.detector_method} · {anom.anomaly_score.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-medium text-[#f1f5f9]">
                          {anom.anomaly_type.replace(/_/g, " ")}
                        </span>
                        <span className="truncate font-mono-tech text-[11px] text-[#94a3b8]">
                          {anom.device_label ?? anom.device_id}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ACTIVITY TIMELINE & ACCESSIBLE 3D ENTITY ROSTER (WCAG 2.2 DOM PARITY) */}
      {activeTab === "activity" && (
        <div role="tabpanel" aria-label="Activity and Spatial Entity Roster" className="grid gap-3 lg:grid-cols-2">
          {/* Accessible Spatial Entity Roster (keyboard & screen-reader parity for 3D Canvas) */}
          <div
            role="region"
            aria-label="Spatial entity roster"
            className="rounded-xl border border-[#1e2a42] bg-[#090e1a] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
              <span className="text-[12px] font-semibold text-[#f1f5f9]">
                Spatial Entity Roster ({filteredRoster.length})
              </span>
              <input
                type="search"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Filter entities..."
                aria-label="Filter spatial entities"
                className="h-7 w-[170px] rounded-md border border-[#2a3a57] bg-[#0e1525] px-2 text-[11.5px] text-[#f1f5f9] placeholder:text-[#7c8fa9] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#60a5fa]"
              />
            </div>

            <div className="grid max-h-[210px] grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {filteredRoster.map((item) => {
                const active = selectedKey === item.entityKey;
                return (
                  <button
                    key={item.entityKey}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${item.label}, ${item.source}, status ${item.status}${item.anomalyCount > 0 ? `, ${item.anomalyCount} anomalies` : ""}`}
                    onClick={() => onSelect(item.selection)}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#60a5fa]",
                      active
                        ? "border-[#60a5fa] bg-[#112240] text-white"
                        : "border-[#1e2a42] bg-[#0e1525] text-[#cbd5e1] hover:border-[#2a3a57]",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-medium text-[#f1f5f9]">
                        {item.label}
                      </div>
                      <div className="truncate font-mono-tech text-[10px] text-[#7c8fa9]">
                        {item.subtitle}
                      </div>
                    </div>
                    <ConnectionStatusLight status={item.status} size="sm" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Provenance-Tagged Activity Timeline */}
          <div className="rounded-xl border border-[#1e2a42] bg-[#090e1a] p-3">
            <div className="flex items-center justify-between gap-2 pb-2">
              <span className="text-[12px] font-semibold text-[#f1f5f9]">
                Network Activity Timeline ({filteredTimeline.length})
              </span>
              <span className="font-mono-tech text-[10.5px] text-[#7c8fa9]">
                Cursor #{viewModel.system.pollCursor}
              </span>
            </div>

            {filteredTimeline.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#1e2a42] px-3 py-4 text-center text-[12px] text-[#7c8fa9]">
                No operational events recorded yet. Live events stream via Embarko HTTP polling.
              </p>
            ) : (
              <ul className="max-h-[210px] space-y-1.5 overflow-y-auto">
                {filteredTimeline.slice(0, 10).map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-lg border border-[#1e2a42] bg-[#0e1525] px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <ProvenanceBadge source={ev.source} size="xs" />
                      <span className="font-mono-tech text-[10px] text-[#7c8fa9]">
                        {formatRelativeTime(ev.timestamp)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-medium text-[#f1f5f9]">
                        {ev.title}
                      </span>
                      {ev.selectionTarget && (
                        <button
                          type="button"
                          onClick={() => onSelect(ev.selectionTarget!)}
                          className="shrink-0 font-mono-tech text-[10.5px] text-[#60a5fa] hover:underline cursor-pointer"
                        >
                          Focus
                        </button>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-[#94a3b8]">{ev.detail}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function OverviewSpatialHud({
  viewModel,
  isLoading,
  overviewError,
  diagnosticsError,
  onRetryOverview,
  onRetryDiagnostics,
  environmentScope,
  onScopeChange,
  timeWindow,
  onTimeWindowChange,
  timezone,
  cameraPreset,
  onSelectCameraPreset,
  onResetCameraView,
  selection,
  onSelect,
  inspectorOpen,
  onToggleInspector,
  dockState,
  onDockStateChange,
  activeDockTab,
  onDockTabChange,
  provenanceFilter,
  onProvenanceFilterChange,
  selectedIncidentDetailLoading,
  selectedIncidentDetail,
  canEnrollAgents,
  onOpenEnrollAgent,
  onSwitchToOperator,
  demoBannerDismissed,
  onDismissDemoBanner,
  liveAnnouncement,
  isMobileViewport,
}: OverviewSpatialHudProps) {
  const showReal = environmentScope === "split" || environmentScope === "real";
  const showSimulated = environmentScope === "split" || environmentScope === "simulated";

  const cameraControlsOptions = OVERVIEW_SELECTABLE_PRESETS.map((p) => ({
    id: p.id,
    code: p.code,
    label: isMobileViewport ? p.shortLabel : p.label,
  }));

  const realMetrics = [
    {
      id: "real-latency",
      label: "Avg Latency",
      value: formatLatencyMs(viewModel.real.avgLatencyMs),
      sublabel: viewModel.real.lastUpdatedAt
        ? `Updated ${formatRelativeTime(viewModel.real.lastUpdatedAt)}`
        : "No telemetry",
      muted: viewModel.real.avgLatencyMs === null,
    },
    {
      id: "real-loss",
      label: "Packet Loss",
      value: formatPacketLossPct(viewModel.real.packetLossPct),
      sublabel: `Jitter ${formatLatencyMs(viewModel.real.jitterMs)}`,
      muted: viewModel.real.packetLossPct === null,
    },
    {
      id: "real-throughput",
      label: "Throughput",
      value: formatThroughputKbps(
        viewModel.real.throughputRxKbps,
        viewModel.real.throughputTxKbps,
      ),
      sublabel: `Window ${timeWindow}`,
      muted:
        viewModel.real.throughputRxKbps === null &&
        viewModel.real.throughputTxKbps === null,
    },
    {
      id: "real-availability",
      label: "Active Agents",
      value:
        viewModel.real.onlineAgents === null
          ? "Locked"
          : `${viewModel.real.onlineAgents} / ${viewModel.real.totalAgents ?? 0}`,
      sublabel: viewModel.real.lastHeartbeatAt
        ? `HB ${formatRelativeTime(viewModel.real.lastHeartbeatAt)}`
        : "No heartbeat",
      muted: viewModel.real.onlineAgents === null || viewModel.real.onlineAgents === 0,
    },
  ];

  const simMetrics = [
    {
      id: "sim-latency",
      label: "Avg Latency",
      value: formatLatencyMs(viewModel.simulated.avgLatencyMs),
      sublabel: viewModel.simulated.lastUpdatedAt
        ? `Updated ${formatRelativeTime(viewModel.simulated.lastUpdatedAt)}`
        : "No ticks",
      muted: viewModel.simulated.avgLatencyMs === null,
    },
    {
      id: "sim-loss",
      label: "Packet Loss",
      value: formatPacketLossPct(viewModel.simulated.packetLossPct),
      sublabel: `Jitter ${formatLatencyMs(viewModel.simulated.jitterMs)}`,
      muted: viewModel.simulated.packetLossPct === null,
    },
    {
      id: "sim-nodes",
      label: "Virtual Nodes",
      value: String(viewModel.simulated.virtualNodes),
      sublabel: `${viewModel.simulated.availableNetworksCount} networks · ${viewModel.simulated.activeSessions} active`,
      muted: viewModel.simulated.virtualNodes === 0,
    },
    {
      id: "sim-session",
      label: "Latest Session",
      value: viewModel.simulated.latestSession
        ? viewModel.simulated.latestSession.status
        : "IDLE",
      sublabel: viewModel.simulated.latestSession
        ? `Tick ${viewModel.simulated.latestSession.current_tick} · ${formatRelativeTime(viewModel.simulated.latestSession.last_activity_at)}`
        : `${viewModel.simulated.activeIncidentsCount} active incidents`,
      muted: !viewModel.simulated.latestSession,
    },
  ];

  return (
    <div className="pointer-events-none flex h-full w-full flex-col justify-between p-2.5 sm:p-3.5">
      {/* Polite ARIA live announcements for scope, camera & selection */}
      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* TOP REGION: Command Strip + Optional Demo Strip + Errors */}
      <div className="pointer-events-none flex flex-col gap-2">
        {/* Mobile Compact Floating Controls (< 768px) with safe-area horizontal clearance */}
        {isMobileViewport ? (
          <div
            className="pointer-events-auto flex flex-col gap-2"
            style={{
              paddingLeft: "max(0px, env(safe-area-inset-left, 0px))",
              paddingRight: "max(0px, env(safe-area-inset-right, 0px))",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Mobile environment scope"
                className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-white/[0.14] bg-[#070b14]/88 p-1 backdrop-blur-xl"
              >
                <button
                  type="button"
                  onClick={() => onScopeChange("real")}
                  aria-pressed={environmentScope === "real"}
                  className={cn(
                    "flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium cursor-pointer",
                    environmentScope === "real"
                      ? "bg-[#1b2740] text-[#6ee7b7]"
                      : "text-[#a3b3c9]",
                  )}
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  Real Local
                </button>
                <button
                  type="button"
                  onClick={() => onScopeChange("simulated")}
                  aria-pressed={environmentScope === "simulated" || environmentScope === "split"}
                  className={cn(
                    "flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium cursor-pointer",
                    environmentScope === "simulated" || environmentScope === "split"
                      ? "bg-[#1b2740] text-[#c4b5fd]"
                      : "text-[#a3b3c9]",
                  )}
                >
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                  Simulated Lab
                </button>
              </div>
              {canEnrollAgents && (
                <Button
                  size="icon"
                  onClick={onOpenEnrollAgent}
                  aria-label="Enroll Agent"
                  className="min-h-[44px] min-w-[44px] shrink-0"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>

            <div className="no-print flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <HardwareCameraControls
                presets={cameraControlsOptions}
                value={cameraPreset === "entity_focus" ? "chamber" : cameraPreset}
                onChange={(id) => onSelectCameraPreset(id as OverviewCameraPresetId)}
                className="[&_button]:min-h-[44px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              />
              <button
                type="button"
                onClick={onResetCameraView}
                aria-label="Reset current camera view"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-white/[0.14] bg-[#070b14]/88 text-[#cbd5e1] backdrop-blur-xl hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          /* Desktop & Tablet Floating Spatial Command Strip (Plane 2 Glass L2) */
          <GlassSurface
            level={2}
            className="pointer-events-auto flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#60a5fa]/35 bg-[#112240]/80 text-[#60a5fa]">
                <IconSpectralNode size={16} />
              </span>
              <div className="min-w-0">
                <h1 className="truncate font-display text-[15px] font-semibold tracking-tight text-[#f1f5f9]">
                  Overview
                </h1>
                <p className="hidden truncate font-mono-tech text-[10.5px] text-[#7c8fa9] xl:block">
                  Orbital Command Chamber · Separated Real &amp; Simulated Telemetry
                </p>
              </div>

              {/* Runtime System Status Bridge Micro-Strip */}
              <div
                aria-label="Platform runtime subsystems"
                className="hidden items-center gap-1.5 border-l border-white/10 pl-2.5 2xl:flex"
              >
                {viewModel.system.subsystems.map((sub) => (
                  <button
                    key={sub.key}
                    type="button"
                    onClick={() => onSelect({ kind: "subsystem", subsystem: sub.key })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#090e1a]/80 px-2.5 py-1 font-mono-tech text-[10.5px] text-[#cbd5e1] hover:border-white/25 hover:text-white cursor-pointer"
                  >
                    <ConnectionStatusLight status={sub.status} size="sm" />
                    <span>{sub.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              <HardwareCameraControls
                presets={cameraControlsOptions}
                value={cameraPreset === "entity_focus" ? "chamber" : cameraPreset}
                onChange={(id) => onSelectCameraPreset(id as OverviewCameraPresetId)}
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={onResetCameraView}
                aria-label="Reset current camera view (R)"
                title="Reset current camera view (R)"
                className="h-8 gap-1 px-2.5 font-mono-tech text-[11px]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Reset</span>
              </Button>

              <TimeRangeControl
                value={timeWindow}
                onChange={onTimeWindowChange}
                timezone={timezone}
              />

              <Button
                variant={inspectorOpen ? "primary" : "secondary"}
                size="sm"
                onClick={onToggleInspector}
                aria-pressed={inspectorOpen}
                aria-label="Toggle spatial inspector (I)"
                className="h-8 px-2.5"
              >
                <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>

              {canEnrollAgents && (
                <Button size="sm" onClick={onOpenEnrollAgent} className="h-8">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  Enroll Agent
                </Button>
              )}
            </div>
          </GlassSurface>
        )}

        {/* Dismissible Demo Sandbox Quick Tour Strip */}
        {viewModel.isDemo && !demoBannerDismissed && !isMobileViewport && (
          <GlassSurface
            level={1}
            provenanceSheen="simulated"
            className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5"
          >
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#fcd34d]" aria-hidden="true" />
              <span className="font-medium text-[#f1f5f9]">Demo Sandbox Quick Tour:</span>
              <span className="text-[#a3b3c9]">
                Explore the isolated Virtual Lab Wing, PhantomSim 3D workbench, and 5-tier PhantomAI evidence forensics.
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="violet-action" size="sm" asChild className="h-7">
                <Link to="/sim">
                  <Network className="h-3.5 w-3.5" aria-hidden="true" />
                  PhantomSim
                </Link>
              </Button>
              <Button variant="secondary" size="sm" asChild className="h-7">
                <Link to="/ai">
                  <BrainCircuit className="h-3.5 w-3.5" aria-hidden="true" />
                  PhantomAI
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onDismissDemoBanner}
                aria-label="Dismiss quick tour banner"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </GlassSurface>
        )}

        {overviewError && (
          <div className="pointer-events-auto">
            <ErrorPanel
              title="Unable to load overview telemetry"
              message={overviewError.message}
              requestId={overviewError.requestId}
              onRetry={onRetryOverview}
            />
          </div>
        )}
      </div>

      {/* MIDDLE REGION (Desktop / Tablet): Twin Wing Floating Readiness Capsules & Contextual Inspector */}
      {!isMobileViewport && (
        <div className="pointer-events-none my-2 flex min-h-0 flex-1 items-start justify-between gap-3 overflow-hidden">
          {/* Left Floating Wing Capsule — REAL_AGENT */}
          <div className="pointer-events-auto flex max-h-full min-h-0 flex-col gap-2 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {showReal &&
              (isLoading ? (
                <div
                  aria-busy="true"
                  aria-label="Loading real local telemetry"
                  className="w-[310px] rounded-2xl border border-white/10 bg-[#0e1525]/90 p-4"
                >
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="mt-3 h-24 w-full" />
                  <Skeleton className="mt-2 h-16 w-full" />
                </div>
              ) : (
                <WingReadinessCapsule
                  side="real"
                  title="Real Local Environment"
                  provenance="REAL_AGENT"
                  status={viewModel.real.status}
                  score={viewModel.real.readiness.score}
                  band={viewModel.real.readiness.band}
                  summary={viewModel.real.readiness.summary}
                  metrics={realMetrics}
                  actionLinkTo="/local-monitor"
                  actionLinkLabel="Console"
                  lockedNotice={
                    viewModel.isDemo
                      ? {
                          heading: "Real Agent Controls Locked in Demo Sandbox",
                          detail: viewModel.real.notice,
                          onSwitchOperator: onSwitchToOperator,
                        }
                      : undefined
                  }
                  emptyNotice={
                    !viewModel.isDemo && viewModel.real.status === "NO_ACTIVE_AGENT"
                      ? {
                          heading: "No Active Local Agent Connected",
                          detail: viewModel.real.notice,
                        }
                      : undefined
                  }
                  emptyCta={
                    !viewModel.isDemo &&
                    viewModel.real.status === "NO_ACTIVE_AGENT" &&
                    canEnrollAgents ? (
                      <Button size="sm" onClick={onOpenEnrollAgent} className="w-full">
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Enroll Windows Agent
                      </Button>
                    ) : undefined
                  }
                />
              ))}
          </div>

          {/* Right Floating Column: Contextual Inspector (when open) OR Simulated Wing Capsule */}
          <div className="pointer-events-auto flex max-h-full min-h-0 flex-col items-end gap-2 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {inspectorOpen && selection.kind !== "none" ? (
              <ContextualInspectorDrawer
                viewModel={viewModel}
                selection={selection}
                selectedIncidentDetailLoading={selectedIncidentDetailLoading}
                selectedIncidentDetail={selectedIncidentDetail}
                onClose={() => onSelect({ kind: "none" })}
              />
            ) : (
              showSimulated &&
              (isLoading ? (
                <div
                  aria-busy="true"
                  aria-label="Loading simulated lab telemetry"
                  className="w-[310px] rounded-2xl border border-white/10 bg-[#0e1525]/90 p-4"
                >
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="mt-3 h-24 w-full" />
                  <Skeleton className="mt-2 h-16 w-full" />
                </div>
              ) : (
                <WingReadinessCapsule
                  side="simulated"
                  title="Virtual Lab Environment"
                  provenance="SIMULATED_ENGINE"
                  status={viewModel.simulated.status}
                  score={viewModel.simulated.readiness.score}
                  band={viewModel.simulated.readiness.band}
                  summary={viewModel.simulated.readiness.summary}
                  metrics={simMetrics}
                  actionLinkTo="/sim"
                  actionLinkLabel="PhantomSim"
                  overflowBadge={
                    viewModel.simulated.hiddenOverflowCount > 0
                      ? `+${viewModel.simulated.hiddenOverflowCount} more in PhantomSim`
                      : null
                  }
                  emptyNotice={
                    viewModel.simulated.status === "NO_ACTIVE_SIMULATION"
                      ? {
                          heading: "No Active Virtual Simulation",
                          detail: viewModel.simulated.notice,
                        }
                      : undefined
                  }
                  emptyCta={
                    viewModel.simulated.status === "NO_ACTIVE_SIMULATION" ? (
                      <Button variant="violet-action" size="sm" asChild className="w-full">
                        <Link to="/sim">
                          <Network className="h-3.5 w-3.5" aria-hidden="true" />
                          Open PhantomSim Workbench
                        </Link>
                      </Button>
                    ) : undefined
                  }
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* LOWER REGION (Desktop / Tablet): Plane 3 Opaque Analytical Command Dock */}
      {!isMobileViewport && (
        <section
          aria-label="Overview analytical command dock"
          data-testid="overview-analytical-dock"
          data-dock-state={dockState}
          className="pointer-events-auto rounded-2xl border border-white/[0.14] bg-[#0e1525] shadow-[0_-14px_40px_rgba(0,0,0,0.58)]"
        >
          {/* Compact Always-Reachable Dock Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e2a42] px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-3 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-display font-semibold text-[#f1f5f9]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
                Command Analytics
              </span>
              <span className="hidden items-center gap-1 font-mono-tech text-[10.5px] text-[#94a3b8] sm:inline-flex">
                <IconReadOnlyShield size={13} className="text-[#34d399]" />
                Read-Only Telemetry ·
                {viewModel.system.aiMode === "gemini_configured" ? (
                  <span className="inline-flex items-center gap-1 text-[#c4b5fd]">
                    <IconGroundedAi size={12} /> Gemini Grounded
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#fcd34d]">
                    <IconDeterministicRule size={12} /> Deterministic Fallback
                  </span>
                )}
              </span>
              {(viewModel.real.activeAnomalies.length + viewModel.simulated.activeAnomalies.length > 0 ||
                viewModel.real.incidents.length + viewModel.simulated.incidents.length > 0) && (
                <Badge variant="warning" size="xs">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {viewModel.real.incidents.length + viewModel.simulated.incidents.length} Incidents ·{" "}
                  {viewModel.real.activeAnomalies.length + viewModel.simulated.activeAnomalies.length}{" "}
                  Anomalies
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {dockState === "collapsed" && (
                <div className="hidden items-center gap-1 sm:inline-flex">
                  {(
                    [
                      { id: "telemetry", label: "Telemetry" },
                      { id: "incidents", label: "Incidents" },
                      { id: "activity", label: "Roster" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onDockTabChange(t.id);
                        onDockStateChange("compact");
                      }}
                      className="rounded-md border border-[#1e2a42] bg-[#090e1a] px-2 py-0.5 font-mono-tech text-[10.5px] text-[#cbd5e1] hover:border-[#60a5fa] hover:text-white cursor-pointer"
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}
              <span className="hidden font-mono-tech text-[10px] text-[#7c8fa9] xl:inline">
                Keys: 1–4 Presets · R Reset · I Inspector · D Dock · [ ] Entities
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  onDockStateChange(
                    dockState === "collapsed"
                      ? "compact"
                      : dockState === "compact"
                        ? "expanded"
                        : "collapsed",
                  )
                }
                aria-label="Toggle analytical command dock (D)"
                className="h-7 px-2 font-mono-tech text-[11px]"
              >
                {dockState === "collapsed" ? (
                  <>
                    Expand <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                ) : dockState === "compact" ? (
                  <>
                    Full <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Minimize <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                )}
              </Button>
            </div>
          </div>

          {dockState !== "collapsed" && (
            <div
              className={cn(
                "overflow-y-auto px-3.5 py-3",
                dockState === "compact" ? "max-h-[250px]" : "max-h-[420px]",
              )}
              style={{ scrollPaddingTop: "72px", scrollPaddingBottom: "72px" }}
            >
              <OverviewAnalyticalWell
                viewModel={viewModel}
                activeTab={activeDockTab}
                onTabChange={onDockTabChange}
                provenanceFilter={provenanceFilter}
                onProvenanceFilterChange={onProvenanceFilterChange}
                environmentScope={environmentScope}
                timeWindow={timeWindow}
                selection={selection}
                onSelect={onSelect}
                diagnosticsError={diagnosticsError}
                onRetryDiagnostics={onRetryDiagnostics}
                canEnrollAgents={canEnrollAgents}
                onOpenEnrollAgent={onOpenEnrollAgent}
                onSwitchToOperator={onSwitchToOperator}
                compactCharts={dockState === "compact"}
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Mobile SpatialBottomSheet Content (reuses separated readiness gauges, inspector & Plane 3 well).
 */
export function OverviewMobileSheetContent({
  viewModel,
  environmentScope,
  timeWindow,
  activeTab,
  onTabChange,
  provenanceFilter,
  onProvenanceFilterChange,
  selection,
  onSelect,
  selectedIncidentDetailLoading,
  selectedIncidentDetail,
  diagnosticsError,
  onRetryDiagnostics,
  canEnrollAgents,
  onOpenEnrollAgent,
  onSwitchToOperator,
}: {
  viewModel: OverviewChamberViewModel;
  environmentScope: EnvironmentScope;
  timeWindow: TimeWindow;
  activeTab: OverviewDockTab;
  onTabChange: (tab: OverviewDockTab) => void;
  provenanceFilter: OverviewProvenanceFilter;
  onProvenanceFilterChange: (f: OverviewProvenanceFilter) => void;
  selection: OverviewSelection;
  onSelect: (selection: OverviewSelection) => void;
  selectedIncidentDetailLoading: boolean;
  selectedIncidentDetail: IncidentDetailResponse | null;
  diagnosticsError: { message: string; requestId?: string } | null;
  onRetryDiagnostics: () => void;
  canEnrollAgents: boolean;
  onOpenEnrollAgent: () => void;
  onSwitchToOperator: () => void;
}) {
  const activeIsReal = environmentScope === "real";

  return (
    <div className="space-y-3">
      {/* Keep canonical headings & Demo lock text accessible on mobile too */}
      <div className="rounded-xl border border-[#1e2a42] bg-[#090e1a] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[13.5px] font-semibold text-[#f1f5f9]">
              {activeIsReal ? "Real Local Environment" : "Virtual Lab Environment"}
            </h2>
            <ProvenanceBadge source={activeIsReal ? "REAL_AGENT" : "SIMULATED_ENGINE"} size="xs" />
          </div>
          <StatusIndicator
            status={activeIsReal ? viewModel.real.status : viewModel.simulated.status}
          />
        </div>

        {activeIsReal && viewModel.isDemo ? (
          <div className="mt-2.5 space-y-2">
            <p className="text-[12px] font-semibold text-[#fcd34d]">
              Real Agent Controls Locked in Demo Sandbox
            </p>
            <p className="text-[11.5px] text-[#a3b3c9]">{viewModel.real.notice}</p>
            <Button variant="secondary" size="sm" onClick={onSwitchToOperator} className="w-full">
              Switch to Operator Login
            </Button>
          </div>
        ) : (
          <div className="mt-2.5 flex items-center gap-3">
            <RadialHealthGauge
              score={
                activeIsReal
                  ? viewModel.real.readiness.score
                  : viewModel.simulated.readiness.score
              }
              band={
                activeIsReal
                  ? viewModel.real.readiness.band
                  : viewModel.simulated.readiness.band
              }
              label="Readiness"
              size={88}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="font-mono-tech text-[10px] font-semibold uppercase text-[#cbd5e1]">
                {DETERMINISTIC_READINESS_LABEL}
              </div>
              <div className="font-mono-tech text-[11.5px] text-[#f1f5f9]">
                Latency:{" "}
                {formatLatencyMs(
                  activeIsReal ? viewModel.real.avgLatencyMs : viewModel.simulated.avgLatencyMs,
                )}{" "}
                · Loss:{" "}
                {formatPacketLossPct(
                  activeIsReal ? viewModel.real.packetLossPct : viewModel.simulated.packetLossPct,
                )}
              </div>
              <p className="text-[10px] text-[#7c8fa9]">
                Heuristic from observed telemetry · Not SLA uptime or calibrated probability.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Selected Entity Contextual Inspector inline inside Bottom Sheet on mobile */}
      {selection.kind !== "none" && (
        <ContextualInspectorDrawer
          viewModel={viewModel}
          selection={selection}
          selectedIncidentDetailLoading={selectedIncidentDetailLoading}
          selectedIncidentDetail={selectedIncidentDetail}
          onClose={() => onSelect({ kind: "none" })}
        />
      )}

      {/* Full Plane 3 Analytical Well (Telemetry, Incidents, Roster, Activity) */}
      <OverviewAnalyticalWell
        viewModel={viewModel}
        activeTab={activeTab}
        onTabChange={onTabChange}
        provenanceFilter={provenanceFilter}
        onProvenanceFilterChange={onProvenanceFilterChange}
        environmentScope={environmentScope}
        timeWindow={timeWindow}
        selection={selection}
        onSelect={onSelect}
        diagnosticsError={diagnosticsError}
        onRetryDiagnostics={onRetryDiagnostics}
        canEnrollAgents={canEnrollAgents}
        onOpenEnrollAgent={onOpenEnrollAgent}
        onSwitchToOperator={onSwitchToOperator}
        compactCharts
        isMobileSheet
      />

      {/* Quick Navigation Strip */}
      <div className="grid grid-cols-3 gap-1.5 border-t border-[#1e2a42] pt-2">
        <Button variant="secondary" size="sm" asChild>
          <Link to="/local-monitor">
            <Activity className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
            Monitor
          </Link>
        </Button>
        <Button variant="secondary" size="sm" asChild>
          <Link to="/sim">
            <Network className="h-3.5 w-3.5 text-[#a78bfa]" aria-hidden="true" />
            Sim
          </Link>
        </Button>
        <Button variant="secondary" size="sm" asChild>
          <Link to="/ai">
            <BrainCircuit className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
            AI
          </Link>
        </Button>
      </div>
    </div>
  );
}

/**
 * Clean light-mode Print Summary (UX-DEC-03) — renders strictly on `@media print`.
 */
export function OverviewPrintSummary({
  viewModel,
}: {
  viewModel: OverviewChamberViewModel;
}) {
  return (
    <section className="hidden print:block space-y-4 p-4">
      <div className="flex items-center gap-2 border-b pb-2">
        <IconDnsResolver size={18} />
        <h1 className="text-lg font-bold">NetPhantom — Overview Operational Summary</h1>
      </div>
      <p className="text-xs">
        {DETERMINISTIC_READINESS_DISCLAIMER}
      </p>
      <div className="grid grid-cols-2 gap-4 text-sm">
        <div className="border p-3">
          <h2 className="font-semibold">Real Local Environment (REAL_AGENT)</h2>
          <p>Status: {viewModel.real.status}</p>
          <p>
            Deterministic Readiness:{" "}
            {viewModel.real.readiness.score !== null
              ? `${viewModel.real.readiness.score} (${viewModel.real.readiness.band})`
              : "UNMEASURED"}
          </p>
          <p>Avg Latency: {formatLatencyMs(viewModel.real.avgLatencyMs)}</p>
          <p>Packet Loss: {formatPacketLossPct(viewModel.real.packetLossPct)}</p>
        </div>
        <div className="border p-3">
          <h2 className="font-semibold">Virtual Lab Environment (SIMULATED_ENGINE)</h2>
          <p>Status: {viewModel.simulated.status}</p>
          <p>
            Deterministic Readiness:{" "}
            {viewModel.simulated.readiness.score !== null
              ? `${viewModel.simulated.readiness.score} (${viewModel.simulated.readiness.band})`
              : "UNMEASURED"}
          </p>
          <p>Avg Latency: {formatLatencyMs(viewModel.simulated.avgLatencyMs)}</p>
          <p>Packet Loss: {formatPacketLossPct(viewModel.simulated.packetLossPct)}</p>
        </div>
      </div>
    </section>
  );
}
