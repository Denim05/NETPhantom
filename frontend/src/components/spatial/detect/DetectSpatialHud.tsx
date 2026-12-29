import * as React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  FlaskConical,
  Info,
  Lock,
  MinusCircle,
  OctagonAlert,
  PanelRight,
  Radar,
  Radio,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import {
  formatConfidencePct,
  formatLatencyMs,
  formatPacketLossPct,
  formatShortId,
  formatTimestamp,
} from "@/lib/format";
import type {
  DataSourceType,
  DetectRunResponse,
  DetectorMethod,
  IncidentDetailResponse,
  SeverityLevel,
  TimeWindow,
  WorkflowStatus,
} from "@/lib/types";
import {
  IconAnomalySigma,
  IconBlastRadius,
  IconDeterministicRule,
  IconEnterpriseGateway,
  IconProvenanceReal,
  IconProvenanceSim,
  IconReadOnlyShield,
  IconSpectralNode,
} from "@/components/icons/netphantom-icons";
import { Badge, EpistemicTierBadge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassSurface } from "@/components/ui/glass-surface";
import { SearchInput } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, ErrorPanel, Skeleton } from "@/components/ui/state-panels";
import { TimeRangeControl } from "@/components/ui/time-range-control";
import {
  ConnectionStatusLight,
  DeviceIdentityPlate,
  GlassInspector,
  HardwareCameraControls,
} from "@/components/spatial/primitives";
import {
  DETECT_METHOD_VISUALS,
  DETECT_SELECTABLE_PRESETS,
  getDetectSelectionEntityKey,
  type DetectCameraPresetId,
  type DetectDockState,
  type DetectDockTab,
  type DetectPageSortKey,
  type DetectSelection,
  type DetectSourceFilter,
  type NormalizedSeverity,
} from "./detect-presets";
import {
  filterAndSortDetectPageAnomalies,
  type ClassifiedDetectError,
  type DetectChamberViewModel,
  type DetectDeviceVM,
  type NormalizedDetectAnomaly,
  type ResolvedDetectSession,
  type SessionValidationResult,
} from "./detect-view-model";

/**
 * Milestone 6.4.3 — Stage C: Accessible Spatial HUD, Forensic Inspector, Analytical Dock,
 * Mobile Sheet Content, and Light-Mode Print Summary for PhantomDetect.
 *
 * STRICT ARCHITECTURAL INVARIANTS:
 *  - ZERO Three.js, React Three Fiber, Drei, or WebGL imports.
 *  - ZERO API calls (`api.*`, `fetch`) and ZERO competing Zustand stores — strictly
 *    prop/callback driven with unambiguous parent state ownership.
 *  - Reuses committed Phantom Glass & UI primitives without nested GlassSurface layers (PG-AC-002).
 *  - Dense tables & Tier 1 numeric forensic wells render on opaque `#0E1525` surfaces (WCAG AAA text).
 *  - Non-color-only severity, provenance, and detector-tier indicators (WCAG 2.2 SC 1.4.1).
 *  - Epistemic honesty: permanent ADR-045 ("Layer 1 Detector Score — Not Calibrated Probability")
 *    and ADR-031 ("Evidence-Strength Composite Score — Not a Calibrated Probability") disclosures.
 */

export const ADR_045_SCORE_DISCLOSURE =
  "Layer 1 Detector Score (0.00–1.00) — Not a Calibrated Probability";
export const ADR_031_INCIDENT_DISCLOSURE =
  "Evidence-Strength Composite Score — Not a Calibrated Probability (ADR-031)";

export type DetectScanStatus =
  | { readonly state: "idle" }
  | { readonly state: "running"; readonly sessionId: string }
  | { readonly state: "succeeded"; readonly receipt: DetectRunResponse }
  | { readonly state: "error"; readonly error: ClassifiedDetectError };

export interface DetectFilterControlsState {
  readonly search: string;
  readonly severity: "ALL" | SeverityLevel;
  readonly status: "ALL" | WorkflowStatus;
  readonly detectorMethod: "ALL" | DetectorMethod;
  readonly sourceFilter: DetectSourceFilter;
  readonly deviceIdFilter: string | null;
  readonly pageSort: DetectPageSortKey;
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
}

export interface DetectSpatialHudProps {
  viewModel: DetectChamberViewModel;
  isLoading: boolean;
  isFetching?: boolean;
  listError: ClassifiedDetectError | null;
  onRetryList: () => void;
  onRefresh: () => void;

  // Camera & Spatial Focus Coordination
  cameraPreset: DetectCameraPresetId;
  onSelectCameraPreset: (preset: DetectCameraPresetId) => void;
  onResetCameraView: () => void;

  // Selection & Inspector Coordination
  selection: DetectSelection;
  onSelect: (selection: DetectSelection) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onFocusEntityIn3D: (selection: DetectSelection) => void;

  // On-Demand Anomaly Detail & Optional Incident Preview
  selectedDetailLoading: boolean;
  selectedDetailError: ClassifiedDetectError | null;
  onRetrySelectedDetail?: () => void;
  selectedIncidentDetail?: IncidentDetailResponse | null;
  selectedIncidentLoading?: boolean;
  onLoadCorrelatedIncident?: (incidentId: string) => void;
  onInvestigateAnomaly: (anomaly: NormalizedDetectAnomaly) => void;
  investigatePendingId?: string | null;
  investigateError?: ClassifiedDetectError | null;
  onDismissInvestigateError?: () => void;

  // Filters, Pagination & Time Range
  filters: DetectFilterControlsState;
  onSearchChange: (q: string) => void;
  onSeverityChange: (severity: "ALL" | SeverityLevel) => void;
  onStatusChange: (status: "ALL" | WorkflowStatus) => void;
  onDetectorMethodChange: (method: "ALL" | DetectorMethod) => void;
  onSourceFilterChange: (source: DetectSourceFilter) => void;
  onDeviceFilterChange: (deviceId: string | null) => void;
  onPageSortChange: (sort: DetectPageSortKey) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  timeWindow: TimeWindow;
  onTimeWindowChange: (window: TimeWindow) => void;
  timezone?: string;

  // Dock Coordination (Desktop / Tablet)
  dockState: DetectDockState;
  onDockStateChange: (next: DetectDockState) => void;
  activeDockTab: DetectDockTab;
  onDockTabChange: (tab: DetectDockTab) => void;

  // Manual Detection Scan Presentation (Zero API Dispatch Inside HUD)
  activeScanSession: ResolvedDetectSession | null;
  sessionValidation: SessionValidationResult;
  scanStatus: DetectScanStatus;
  onTriggerDetectionScan: () => void;
  onDismissScanStatus?: () => void;

  // Mobile Viewport & Accessibility Announcements
  isMobileViewport: boolean;
  activeMobileSource: DataSourceType;
  onMobileSourceChange: (source: DataSourceType) => void;
  liveAnnouncement: string;
}

// ============================================================================
// 1. Non-Color-Only Severity & Status Badges
// ============================================================================

function DetectSeverityBadge({
  severity,
  size = "xs",
}: {
  severity: NormalizedSeverity | "HEALTHY";
  size?: "xs" | "sm";
}) {
  switch (severity) {
    case "CRITICAL":
      return (
        <Badge variant="critical" size={size}>
          <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
          CRITICAL
        </Badge>
      );
    case "HIGH":
      return (
        <Badge variant="high" size={size}>
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          HIGH
        </Badge>
      );
    case "MEDIUM":
      return (
        <Badge variant="medium" size={size}>
          <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
          MEDIUM
        </Badge>
      );
    case "LOW":
      return (
        <Badge variant="low" size={size}>
          <MinusCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          LOW
        </Badge>
      );
    case "HEALTHY":
      return (
        <Badge variant="success" size={size}>
          HEALTHY
        </Badge>
      );
    default:
      return (
        <Badge variant="warning" size={size}>
          <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
          UNKNOWN
        </Badge>
      );
  }
}

function summarizeSeverityCounts(anomalies: readonly NormalizedDetectAnomaly[]) {
  const counts = {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    UNKNOWN: 0,
  };
  for (const a of anomalies) {
    if (!a.isResolved) {
      counts[a.severity] += 1;
    }
  }
  return counts;
}

function formatObservedValue(val: number | string | null): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "number") return Number.isFinite(val) ? val.toFixed(2) : "—";
  return val;
}

// ============================================================================
// 2. Scan Status Banner & Trigger Control
// ============================================================================

function DetectScanStatusNotice({
  scanStatus,
  onDismiss,
}: {
  scanStatus: DetectScanStatus;
  onDismiss?: () => void;
}) {
  if (scanStatus.state === "idle") return null;

  if (scanStatus.state === "running") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="detect-scan-status"
        className="flex items-center gap-2 rounded-lg border border-[#38bdf8]/40 bg-[#0e1525] px-3 py-2 font-mono-tech text-[11.5px] text-[#93c5fd]"
      >
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>Running multi-tier detection scan on session {formatShortId(scanStatus.sessionId)}…</span>
      </div>
    );
  }

  if (scanStatus.state === "error") {
    return (
      <div
        role="alert"
        data-testid="detect-scan-error"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#ef4444]/50 bg-[#341319]/85 px-3 py-2 text-[12px] text-[#fecaca]"
      >
        <span className="inline-flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" aria-hidden="true" />
          <span>{scanStatus.error.message}</span>
          {scanStatus.error.requestId && (
            <span className="font-mono-tech text-[10.5px] text-[#fca5a5]">
              (Req: {scanStatus.error.requestId})
            </span>
          )}
        </span>
        {onDismiss && (
          <Button variant="ghost" size="sm" onClick={onDismiss} className="h-7 px-2 text-[#fecaca]">
            Dismiss
          </Button>
        )}
      </div>
    );
  }

  const r = scanStatus.receipt;
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="detect-scan-receipt"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#10b981]/45 bg-[#0b2922]/85 px-3 py-2 font-mono-tech text-[11px] text-[#a7f3d0]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[#6ee7b7]">Scan Complete</span>
        <span>· Samples: {r.samples_evaluated}</span>
        <span>· Created: {r.anomalies_created}</span>
        <span>· Updated: {r.anomalies_updated}</span>
        <span>· Resolved: {r.anomalies_resolved}</span>
        <span>· Tiers: {r.detector_methods_used.join(", ") || "None"}</span>
        <span>· ML: {r.sklearn_available ? "Available" : "Deterministic Fallback"}</span>
        <span>· {r.elapsed_ms.toFixed(0)} ms</span>
      </div>
      {onDismiss && (
        <Button variant="ghost" size="icon-sm" onClick={onDismiss} aria-label="Dismiss scan receipt">
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

// ============================================================================
// 3. Contextual Forensic GlassInspector (Anomaly / Device / Detector Tier)
// ============================================================================

export function DetectForensicInspector({
  viewModel,
  selection,
  selectedDetailLoading,
  selectedDetailError,
  onRetrySelectedDetail,
  selectedIncidentDetail,
  selectedIncidentLoading,
  onLoadCorrelatedIncident,
  onInvestigateAnomaly,
  investigatePendingId,
  onSelect,
  onFocusEntityIn3D,
  onFilterByDevice,
  onFilterByMethod,
  onClose,
}: {
  viewModel: DetectChamberViewModel;
  selection: DetectSelection;
  selectedDetailLoading: boolean;
  selectedDetailError: ClassifiedDetectError | null;
  onRetrySelectedDetail?: () => void;
  selectedIncidentDetail?: IncidentDetailResponse | null;
  selectedIncidentLoading?: boolean;
  onLoadCorrelatedIncident?: (incidentId: string) => void;
  onInvestigateAnomaly: (anomaly: NormalizedDetectAnomaly) => void;
  investigatePendingId?: string | null;
  onSelect: (next: DetectSelection) => void;
  onFocusEntityIn3D: (selection: DetectSelection) => void;
  onFilterByDevice: (deviceId: string) => void;
  onFilterByMethod: (method: DetectorMethod) => void;
  onClose: () => void;
}) {
  const focusContainerRef = React.useRef<HTMLDivElement>(null);
  const selectionKey = getDetectSelectionEntityKey(selection);

  React.useEffect(() => {
    if (selection.kind !== "none") {
      focusContainerRef.current?.focus();
    }
  }, [selectionKey, selection.kind]);

  if (selection.kind === "none") return null;

  let title = "Signal Forensics";
  let subtitle = "Observable Layer 1 evidence";
  let badge: React.ReactNode = null;
  let body: React.ReactNode = null;

  if (selection.kind === "anomaly") {
    const anomaly = viewModel.allNormalizedAnomalies.find((a) => a.id === selection.anomalyId) ?? null;
    title = anomaly?.anomalyTypeLabel ?? "Anomaly Record";
    subtitle = anomaly
      ? `${anomaly.anomalyType} · ${anomaly.deviceLabel}`
      : `ID: ${selection.anomalyId}`;
    badge = anomaly ? (
      <div className="flex flex-wrap items-center gap-1.5">
        <ProvenanceBadge source={anomaly.sourceType} size="xs" />
        <DetectSeverityBadge severity={anomaly.severity} size="xs" />
      </div>
    ) : null;

    const matchingIncident =
      anomaly?.incidentId && selectedIncidentDetail?.id === anomaly.incidentId
        ? selectedIncidentDetail
        : null;

    body = anomaly ? (
      <div className="space-y-3">
        {/* Tier 1 Summary Well (Opaque #0E1525 for WCAG AAA contrast) */}
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.08em] text-[#93c5fd]">
                {ADR_045_SCORE_DISCLOSURE}
              </div>
              <div className="mt-0.5 font-mono-tech text-[11px] text-[#94a3b8]">
                Tier: {DETECT_METHOD_VISUALS[anomaly.detectorMethod].label}
                {anomaly.isUnsupportedDetectorMethod ? ` (${anomaly.rawDetectorMethod})` : ""}
              </div>
            </div>
            <div className="text-right font-mono-tech text-[18px] font-semibold tabular-nums text-white">
              {anomaly.anomalyScore.toFixed(2)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-2 font-mono-tech text-[11px]">
            <div>
              <span className="text-[#7c8fa9]">Status: </span>
              <span className="text-[#f1f5f9]">
                {anomaly.status}
                {anomaly.isUnknownStatus ? ` (${anomaly.rawStatus || "missing"})` : ""}
              </span>
            </div>
            <div>
              <span className="text-[#7c8fa9]">Ring: </span>
              <span className="text-[#f1f5f9]">R = {anomaly.ringRadius.toFixed(2)}u</span>
            </div>
            <div className="col-span-2">
              <span className="text-[#7c8fa9]">Detected: </span>
              <span className="text-[#f1f5f9]">{formatTimestamp(anomaly.detectedAt)}</span>
            </div>
          </div>
        </div>

        {/* On-Demand Statistical Evidence & Rolling MAD Baseline (Zero Fabrication) */}
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] text-[#93c5fd]">
              <IconAnomalySigma size={14} />
              Observed vs. Rolling MAD Baseline
            </span>
            {anomaly.detailEvidence && (
              <Badge
                variant={anomaly.detailEvidence.coldStartActive ? "warning" : "info"}
                size="xs"
              >
                {anomaly.detailEvidence.baselineSampleCount !== null
                  ? `N = ${anomaly.detailEvidence.baselineSampleCount}`
                  : "N = Unavailable"}
                {anomaly.detailEvidence.coldStartActive === true
                  ? " · Warm-Up"
                  : anomaly.detailEvidence.coldStartActive === false
                    ? " · Established"
                    : ""}
              </Badge>
            )}
          </div>

          {selectedDetailLoading ? (
            <div className="space-y-1.5" aria-busy="true" aria-label="Loading anomaly snapshot detail">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : selectedDetailError ? (
            <ErrorPanel
              title="Unable to load anomaly detail"
              message={selectedDetailError.message}
              requestId={selectedDetailError.requestId ?? undefined}
              onRetry={onRetrySelectedDetail}
            />
          ) : anomaly.detailState === "not_loaded" || !anomaly.detailEvidence ? (
            <p className="font-mono-tech text-[11px] leading-relaxed text-[#94a3b8]">
              On-demand MAD baseline and feature contributions not yet loaded. Statistical values are
              never fabricated from summary rows.
            </p>
          ) : (
            <div className="space-y-2.5">
              {/* Feature Contributions (Signed MAD Z-Scores) */}
              {anomaly.detailEvidence.featureContributions.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="font-mono-tech text-[10px] uppercase tracking-[0.08em] text-[#7c8fa9]">
                    Feature Contributions (MAD σ)
                  </div>
                  {anomaly.detailEvidence.featureContributions.map((fc) => {
                    const widthPct = Math.min(100, Math.max(8, Math.round((Math.abs(fc.zScore) / 8) * 100)));
                    return (
                      <div key={fc.feature} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 font-mono-tech text-[11px]">
                          <span className="truncate text-[#cbd5e1]">{fc.feature}</span>
                          <span className="shrink-0 tabular-nums text-[#f1f5f9]">
                            {fc.zScore >= 0 ? "+" : ""}
                            {fc.zScore.toFixed(2)}σ
                            {fc.exceedsBalancedThreshold && (
                              <span className="ml-1.5 text-[9.5px] text-[#fcd34d]">(&gt;=2.8σ)</span>
                            )}
                          </span>
                        </div>
                        <div
                          aria-hidden="true"
                          className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
                        >
                          <div
                            className={cn(
                              "h-full rounded-full",
                              fc.exceedsBalancedThreshold ? "bg-[#f97316]" : "bg-[#60a5fa]",
                            )}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="font-mono-tech text-[11px] text-[#94a3b8]">
                  No per-feature MAD σ contributions persisted for this detection tier.
                </p>
              )}

              {/* Observed vs Baseline Comparison Table */}
              {anomaly.detailEvidence.comparisonRows.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#090e1a]">
                  <table className="w-full border-collapse text-left font-mono-tech text-[10.5px]">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[#7c8fa9]">
                        <th className="px-2 py-1.5 font-medium">Metric</th>
                        <th className="px-2 py-1.5 font-medium">Observed</th>
                        <th className="px-2 py-1.5 font-medium">Median ± MAD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-[#e2e8f0]">
                      {anomaly.detailEvidence.comparisonRows.map((row) => (
                        <tr key={row.feature}>
                          <td className="px-2 py-1 text-[#cbd5e1]">{row.feature}</td>
                          <td className="px-2 py-1 tabular-nums">
                            {formatObservedValue(row.observedValue)}
                          </td>
                          <td className="px-2 py-1 tabular-nums text-[#94a3b8]">
                            {row.baselineMedian !== null ? row.baselineMedian.toFixed(2) : "—"}
                            {row.baselineMad !== null ? ` ± ${row.baselineMad.toFixed(2)}` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(anomaly.detailEvidence.observedDnsRcode ||
                anomaly.detailEvidence.observedOperationalState) && (
                <div className="flex flex-wrap gap-1.5">
                  {anomaly.detailEvidence.observedDnsRcode && (
                    <Badge variant="rcode" size="xs">
                      DNS: {anomaly.detailEvidence.observedDnsRcode}
                    </Badge>
                  )}
                  {anomaly.detailEvidence.observedOperationalState && (
                    <Badge variant="neutral" size="xs">
                      State: {anomaly.detailEvidence.observedOperationalState}
                    </Badge>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Linked Correlated Incident & Co-Incident Peers */}
        {anomaly.incidentId && (
          <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] text-[#c4b5fd]">
                <IconBlastRadius size={14} />
                Linked Incident · {formatShortId(anomaly.incidentId)}
              </span>
              {!matchingIncident && onLoadCorrelatedIncident && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={selectedIncidentLoading}
                  onClick={() => onLoadCorrelatedIncident(anomaly.incidentId!)}
                  className="h-7 px-2 font-mono-tech text-[10.5px]"
                >
                  {selectedIncidentLoading ? "Loading…" : "Load Correlated Evidence"}
                </Button>
              )}
            </div>

            {matchingIncident && (
              <div className="space-y-1.5 border-t border-white/[0.08] pt-2 text-[11.5px]">
                <div className="font-medium text-[#f1f5f9]">{matchingIncident.title}</div>
                <div className="flex items-center justify-between gap-2 font-mono-tech text-[10.5px] text-[#94a3b8]">
                  <span>{ADR_031_INCIDENT_DISCLOSURE}</span>
                  <span className="shrink-0 font-semibold text-white">
                    {formatConfidencePct(matchingIncident.confidence_score)}
                  </span>
                </div>
              </div>
            )}

            {viewModel.correlatedPeerAnomalyIds.length > 0 && (
              <div className="space-y-1 pt-1">
                <div className="font-mono-tech text-[10px] text-[#7c8fa9]">
                  Co-Incident Peers ({viewModel.correlatedPeerAnomalyIds.length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {viewModel.correlatedPeerAnomalyIds.map((peerId) => {
                    const peer = viewModel.allNormalizedAnomalies.find((a) => a.id === peerId);
                    if (!peer) return null;
                    return (
                      <button
                        key={peerId}
                        type="button"
                        onClick={() =>
                          onSelect({
                            kind: "anomaly",
                            anomalyId: peer.id,
                            deviceId: peer.deviceId,
                            source: peer.sourceType,
                          })
                        }
                        className="rounded-md border border-white/15 bg-[#090e1a] px-2 py-0.5 font-mono-tech text-[10px] text-[#cbd5e1] hover:border-[#38bdf8] hover:text-white cursor-pointer"
                      >
                        {peer.deviceLabel} · {peer.severity}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Forensic Action Bar */}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={investigatePendingId === anomaly.id}
            onClick={() => onInvestigateAnomaly(anomaly)}
            className="flex-1"
          >
            {anomaly.incidentId ? "Investigate in PhantomAI" : "Correlate & Investigate"}
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onFocusEntityIn3D({
                kind: "device",
                deviceId: anomaly.deviceId,
                source: anomaly.sourceType,
              })
            }
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            Focus Device
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onFilterByDevice(anomaly.deviceId)}
            className="w-full"
          >
            Filter Ledger by {anomaly.deviceLabel}
          </Button>
        </div>
      </div>
    ) : (
      <p className="text-[12px] text-[#94a3b8]">
        Selected anomaly is no longer present on the current page.
      </p>
    );
  } else if (selection.kind === "device") {
    const deviceList =
      selection.source === "REAL_AGENT"
        ? viewModel.realHemisphere.devices
        : viewModel.simulatedHemisphere.devices;
    const device: DetectDeviceVM | undefined = deviceList.find(
      (d) => d.deviceId === selection.deviceId,
    );
    const deviceAnomalies = viewModel.allNormalizedAnomalies.filter(
      (a) => a.sourceType === selection.source && a.deviceId === selection.deviceId,
    );

    title = device?.label ?? "Monitored Device";
    subtitle = device?.primaryIp ?? "IP unavailable";
    badge = (
      <div className="flex flex-wrap items-center gap-1.5">
        <ProvenanceBadge source={selection.source} size="xs" />
        {device && <DetectSeverityBadge severity={device.highestSeverity} size="xs" />}
      </div>
    );

    body = device ? (
      <div className="space-y-3">
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3">
          <DeviceIdentityPlate
            modelCode={device.hardwareAssetId}
            name={device.label}
            osLabel={device.sourceType === "REAL_AGENT" ? "Observed Local Host" : "Simulated Node"}
            runtimeVersion={device.primaryIp ?? "No IP reported"}
            status={device.deviceStatus}
            provenanceLabel={device.sourceType}
            readOnly
          />
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11.5px]">
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[10px] text-[#7c8fa9]">Open Anomalies</div>
            <div className="mt-0.5 text-[14px] font-semibold text-[#f1f5f9]">
              {device.openAnomalyCount}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[10px] text-[#7c8fa9]">Peak Score</div>
            <div className="mt-0.5 text-[14px] font-semibold text-[#f1f5f9]">
              {device.peakAnomalyScore !== null ? device.peakAnomalyScore.toFixed(2) : "Unmeasured"}
            </div>
          </div>
        </div>

        {deviceAnomalies.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#0e1525] p-3">
            <div className="font-mono-tech text-[10px] uppercase tracking-[0.08em] text-[#7c8fa9]">
              Anomalies on Device ({deviceAnomalies.length})
            </div>
            {deviceAnomalies.slice(0, 5).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() =>
                  onSelect({
                    kind: "anomaly",
                    anomalyId: a.id,
                    deviceId: a.deviceId,
                    source: a.sourceType,
                  })
                }
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090e1a] px-2.5 py-1.5 text-left text-[11.5px] hover:border-[#38bdf8] cursor-pointer"
              >
                <span className="truncate text-[#f1f5f9]">{a.anomalyTypeLabel}</span>
                <DetectSeverityBadge severity={a.severity} size="xs" />
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onFocusEntityIn3D(selection)}
            className="flex-1"
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            Focus in 3D
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onFilterByDevice(device.deviceId)}
            className="flex-1"
          >
            Filter Ledger
          </Button>
        </div>
      </div>
    ) : (
      <p className="text-[12px] text-[#94a3b8]">Device is not present in the active hemisphere.</p>
    );
  } else if (selection.kind === "detector_tier") {
    const tier = viewModel.detectorTierSummaries.find((t) => t.method === selection.method);
    const meta = DETECT_METHOD_VISUALS[selection.method];
    title = meta.label;
    subtitle = `${meta.tierCode} · ${meta.minSamplesLabel}`;
    badge = (
      <Badge variant={tier?.isObservedActive ? "success" : "neutral"} size="xs">
        {tier?.isObservedActive ? "OBSERVED ACTIVE" : "STANDBY"}
      </Badge>
    );

    body = (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 font-mono-tech text-[11.5px]">
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[10px] text-[#7c8fa9]">Loaded Detections</div>
            <div className="mt-0.5 text-[15px] font-semibold text-[#f1f5f9]">
              {tier?.anomalyCount ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0e1525] p-2.5">
            <div className="text-[10px] text-[#7c8fa9]">Active Open</div>
            <div className="mt-0.5 text-[15px] font-semibold text-[#f1f5f9]">
              {tier?.openCount ?? 0}
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0e1525] p-3 font-mono-tech text-[11px] leading-relaxed text-[#cbd5e1]">
          Activation Policy: {meta.minSamplesLabel}. Cold-start guard retains{" "}
          N &gt;= {viewModel.coldStartGuardSamples} healthy samples before ML baseline scoring.
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onFilterByMethod(selection.method)}
          className="w-full"
        >
          Filter Ledger by {meta.shortLabel}
        </Button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Forensic anomaly and entity inspector"
      data-testid="detect-forensic-inspector"
      className="w-full max-w-[388px]"
    >
      <div ref={focusContainerRef} tabIndex={-1} className="outline-none">
        <GlassInspector
          title={title}
          subtitle={subtitle}
          badge={
            <div className="flex items-center gap-1.5">
              {badge}
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onClose}
                aria-label="Close forensic inspector"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          }
        >
          {body}
        </GlassInspector>
      </div>
    </aside>
  );
}

// ============================================================================
// 4. Plane 3 Opaque Analytical Well (Ledger / Signal History / Devices)
// ============================================================================

function DetectAnalyticalWell({
  viewModel,
  isLoading,
  listError,
  onRetryList,
  filters,
  onPageSortChange,
  onPageChange,
  onPageSizeChange,
  activeTab,
  onTabChange,
  selection,
  onSelect,
  onFocusEntityIn3D,
  onInvestigateAnomaly,
  investigatePendingId,
  isMobileSheet = false,
  activeMobileSource,
}: {
  viewModel: DetectChamberViewModel;
  isLoading: boolean;
  listError: ClassifiedDetectError | null;
  onRetryList: () => void;
  filters: DetectFilterControlsState;
  onPageSortChange: (sort: DetectPageSortKey) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  activeTab: DetectDockTab;
  onTabChange: (tab: DetectDockTab) => void;
  selection: DetectSelection;
  onSelect: (next: DetectSelection) => void;
  onFocusEntityIn3D: (selection: DetectSelection) => void;
  onInvestigateAnomaly: (anomaly: NormalizedDetectAnomaly) => void;
  investigatePendingId?: string | null;
  isMobileSheet?: boolean;
  activeMobileSource?: DataSourceType;
}) {
  const selectedAnomalyId = selection.kind === "anomaly" ? selection.anomalyId : null;

  const scopedAnomalies = React.useMemo(() => {
    const base =
      isMobileSheet && activeMobileSource
        ? viewModel.allNormalizedAnomalies.filter((a) => a.sourceType === activeMobileSource)
        : viewModel.allNormalizedAnomalies;
    return filterAndSortDetectPageAnomalies(base, filters.search, filters.pageSort);
  }, [viewModel.allNormalizedAnomalies, isMobileSheet, activeMobileSource, filters.search, filters.pageSort]);

  const tabs: ReadonlyArray<{ readonly id: DetectDockTab; readonly label: string }> = [
    { id: "ledger", label: `Anomaly Ledger (${scopedAnomalies.length})` },
    { id: "history", label: "Signal History" },
    {
      id: "devices",
      label: `Devices (${
        viewModel.realHemisphere.devices.length + viewModel.simulatedHemisphere.devices.length
      })`,
    },
  ];

  return (
    <div className="space-y-3">
      {/* Tab Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="PhantomDetect analytical views"
          className={cn("flex gap-1", isMobileSheet ? "w-full flex-nowrap" : "flex-wrap")}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(tab.id)}
                className={cn(
                  "rounded-lg border font-mono-tech font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
                  isMobileSheet
                    ? "min-h-[44px] flex-1 px-2 py-2 text-[11px] leading-tight"
                    : "min-h-[34px] px-3 py-1 text-[11.5px]",
                  active
                    ? "border-[#38bdf8]/60 bg-[#112240] text-white"
                    : "border-white/10 bg-[#090e1a] text-[#94a3b8] hover:text-white",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab === "ledger" && !isMobileSheet && (
          <div className="flex items-center gap-2">
            {filters.pageSort !== "detected_desc" && (
              <Badge variant="info" size="xs">
                Page Scope
              </Badge>
            )}
            <div className="w-[190px]">
              <Select
                value={filters.pageSort}
                onValueChange={(v) => onPageSortChange(v as DetectPageSortKey)}
              >
                <SelectTrigger aria-label="Sort loaded anomaly page" className="h-8 text-[11.5px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="detected_desc">Newest First (Default)</SelectItem>
                  <SelectItem value="score_desc">Highest Score (Page)</SelectItem>
                  <SelectItem value="severity_desc">Highest Severity (Page)</SelectItem>
                  <SelectItem value="device_asc">Device A–Z (Page)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </div>

      {/* Tab 1: Anomaly Ledger */}
      {activeTab === "ledger" && (
        <div role="tabpanel" aria-label="Anomaly Ledger" className="space-y-3">
          {isLoading ? (
            <div role="status" aria-busy="true" aria-label="Loading anomalies" className="space-y-2 py-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : listError ? (
            <ErrorPanel
              title="Unable to load anomaly telemetry"
              message={listError.message}
              requestId={listError.requestId ?? undefined}
              onRetry={onRetryList}
            />
          ) : scopedAnomalies.length === 0 ? (
            <EmptyState
              icon={Radar}
              title="No anomalies detected"
              description="No persisted anomalies match the active filters and provenance scope. Telemetry baselines require N >= 20 healthy cycles before statistical ML activation."
            />
          ) : isMobileSheet ? (
            <div className="space-y-2">
              {scopedAnomalies.map((row) => {
                const selected = selectedAnomalyId === row.id;
                return (
                  <div
                    key={row.id}
                    className={cn(
                      "rounded-xl border p-3 space-y-2",
                      selected
                        ? "border-[#38bdf8] bg-[#112240]/85"
                        : "border-white/10 bg-[#090e1a]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onSelect({
                            kind: "anomaly",
                            anomalyId: row.id,
                            deviceId: row.deviceId,
                            source: row.sourceType,
                          })
                        }
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <DetectSeverityBadge severity={row.severity} size="xs" />
                          <ProvenanceBadge source={row.sourceType} size="xs" />
                          <Badge variant="neutral" size="xs">
                            {row.status}
                          </Badge>
                        </div>
                        <div className="mt-1.5 text-[13px] font-semibold text-[#f1f5f9]">
                          {row.anomalyTypeLabel}
                        </div>
                        <div className="mt-0.5 font-mono-tech text-[11px] text-[#94a3b8]">
                          {row.deviceLabel} · Score {row.anomalyScore.toFixed(2)} ·{" "}
                          {DETECT_METHOD_VISUALS[row.detectorMethod].shortLabel}
                        </div>
                      </button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={investigatePendingId === row.id}
                        onClick={() => onInvestigateAnomaly(row)}
                        className="min-h-[44px] shrink-0"
                      >
                        Investigate
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#1e2a42] bg-[#090e1a]">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#1e2a42] bg-[#070b14] font-mono-tech text-[10.5px] uppercase tracking-wider text-[#7c8fa9]">
                    <th className="px-2 py-2 font-medium xl:px-3">Severity</th>
                    <th className="px-2 py-2 font-medium xl:px-3">Source</th>
                    <th className="px-2 py-2 font-medium xl:px-3">Device</th>
                    <th className="px-2 py-2 font-medium xl:px-3">Anomaly</th>
                    <th className="hidden px-2 py-2 font-medium lg:table-cell xl:px-3">Tier</th>
                    <th className="px-2 py-2 font-medium xl:px-3">Score</th>
                    <th className="hidden px-2 py-2 font-medium lg:table-cell xl:px-3">Status</th>
                    <th className="hidden px-2 py-2 font-medium lg:table-cell xl:px-3">
                      Detected (UTC)
                    </th>
                    <th className="px-2 py-2 text-right font-medium xl:px-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e2a42]/80">
                  {scopedAnomalies.map((row) => {
                    const selected = selectedAnomalyId === row.id;
                    return (
                      <tr
                        key={row.id}
                        data-selected={selected ? "true" : "false"}
                        className={cn(
                          "transition-colors hover:bg-[#112240]/55",
                          selected && "bg-[#112240]/80",
                        )}
                      >
                        <td className="px-2 py-2 xl:px-3">
                          <DetectSeverityBadge severity={row.severity} size="xs" />
                        </td>
                        <td className="px-2 py-2 xl:px-3">
                          <ProvenanceBadge source={row.sourceType} size="xs" />
                        </td>
                        <td className="max-w-[140px] truncate px-2 py-2 font-mono-tech text-[11.5px] text-[#f1f5f9] xl:max-w-none xl:px-3">
                          {row.deviceLabel}
                        </td>
                        <td className="px-2 py-2 xl:px-3">
                          <button
                            type="button"
                            onClick={() =>
                              onSelect({
                                kind: "anomaly",
                                anomalyId: row.id,
                                deviceId: row.deviceId,
                                source: row.sourceType,
                              })
                            }
                            className="text-left font-medium text-[#f1f5f9] hover:text-[#93c5fd] hover:underline cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]"
                          >
                            {row.anomalyTypeLabel}
                          </button>
                        </td>
                        <td className="hidden px-2 py-2 font-mono-tech text-[11px] text-[#cbd5e1] lg:table-cell xl:px-3">
                          {DETECT_METHOD_VISUALS[row.detectorMethod].shortLabel}
                        </td>
                        <td className="px-2 py-2 font-mono-tech text-[11.5px] tabular-nums text-[#f1f5f9] xl:px-3">
                          {row.anomalyScore.toFixed(2)}
                        </td>
                        <td className="hidden px-2 py-2 lg:table-cell xl:px-3">
                          <Badge variant={row.isUnknownStatus ? "warning" : "neutral"} size="xs">
                            {row.status}
                          </Badge>
                        </td>
                        <td className="hidden px-2 py-2 font-mono-tech text-[11px] text-[#94a3b8] lg:table-cell xl:px-3">
                          {formatTimestamp(row.detectedAt)}
                        </td>
                        <td className="px-2 py-2 text-right xl:px-3">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                onFocusEntityIn3D({
                                  kind: "anomaly",
                                  anomalyId: row.id,
                                  deviceId: row.deviceId,
                                  source: row.sourceType,
                                })
                              }
                              aria-label={`Focus ${row.anomalyTypeLabel} in 3D`}
                              className="h-7 px-2 font-mono-tech text-[11px]"
                            >
                              <Crosshair className="h-3 w-3" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={investigatePendingId === row.id}
                              onClick={() => onInvestigateAnomaly(row)}
                              className="h-7 px-2 text-[11px] xl:px-2.5"
                            >
                              Investigate
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {filters.totalItems > 0 && (
            <Pagination
              page={filters.page}
              pageSize={filters.pageSize}
              totalItems={filters.totalItems}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
            />
          )}
        </div>
      )}

      {/* Tab 2: Provenance-Disjoint Signal History & Baseline Summary */}
      {activeTab === "history" && (
        <div
          role="tabpanel"
          aria-label="Signal History"
          className="grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          {/* Real Local Telemetry Well */}
          <div className="rounded-xl border border-[#10b981]/30 bg-[#090e1a] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6ee7b7]">
                <IconProvenanceReal size={14} />
                Real Local Signal Stream
              </span>
              <ProvenanceBadge
                source={viewModel.isDemoSandbox ? "DEMO_SANDBOX" : "REAL_AGENT"}
                size="xs"
              />
            </div>

            {viewModel.isDemoSandbox ? (
              <p className="font-mono-tech text-[11.5px] text-[#fcd34d]">
                Locked in Demo Sandbox · Zero REAL_AGENT telemetry requests permitted.
              </p>
            ) : !viewModel.realHemisphere.hasTelemetrySeries ? (
              <p className="font-mono-tech text-[11.5px] text-[#94a3b8]">
                Unmeasured — No REAL_AGENT telemetry samples in the selected time window.
              </p>
            ) : (
              (() => {
                const pts = viewModel.realHemisphere.signalRibbonPoints;
                const latest = pts[pts.length - 1];
                return (
                  <div className="grid grid-cols-3 gap-2 font-mono-tech text-[11.5px]">
                    <div className="rounded-lg border border-white/[0.08] bg-[#0e1525] p-2">
                      <div className="text-[10px] text-[#7c8fa9]">Latency</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {formatLatencyMs(latest.latencyMs)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-[#0e1525] p-2">
                      <div className="text-[10px] text-[#7c8fa9]">Packet Loss</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {formatPacketLossPct(latest.packetLossPct)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-[#0e1525] p-2">
                      <div className="text-[10px] text-[#7c8fa9]">Window Samples</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {viewModel.realHemisphere.windowTelemetrySampleCount}
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>

          {/* Simulated Lab Telemetry Well */}
          <div className="rounded-xl border border-[#8b5cf6]/30 bg-[#090e1a] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-semibold uppercase tracking-[0.08em] text-[#c4b5fd]">
                <IconProvenanceSim size={14} />
                Simulated Lab Signal Stream
              </span>
              <ProvenanceBadge source="SIMULATED_ENGINE" size="xs" />
            </div>

            {!viewModel.simulatedHemisphere.hasTelemetrySeries ? (
              <p className="font-mono-tech text-[11.5px] text-[#94a3b8]">
                Unmeasured — No SIMULATED_ENGINE telemetry samples in the selected time window.
              </p>
            ) : (
              (() => {
                const pts = viewModel.simulatedHemisphere.signalRibbonPoints;
                const latest = pts[pts.length - 1];
                return (
                  <div className="grid grid-cols-3 gap-2 font-mono-tech text-[11.5px]">
                    <div className="rounded-lg border border-white/[0.08] bg-[#0e1525] p-2">
                      <div className="text-[10px] text-[#7c8fa9]">Latency</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {formatLatencyMs(latest.latencyMs)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-[#0e1525] p-2">
                      <div className="text-[10px] text-[#7c8fa9]">Packet Loss</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {formatPacketLossPct(latest.packetLossPct)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/[0.08] bg-[#0e1525] p-2">
                      <div className="text-[10px] text-[#7c8fa9]">Window Samples</div>
                      <div className="mt-0.5 font-semibold text-white">
                        {viewModel.simulatedHemisphere.windowTelemetrySampleCount}
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Affected Devices & Clusters */}
      {activeTab === "devices" && (
        <div role="tabpanel" aria-label="Affected Devices" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {[...viewModel.realHemisphere.devices, ...viewModel.simulatedHemisphere.devices].length ===
          0 ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <EmptyState
                icon={Radar}
                title="No monitored devices in view"
                description="No devices are currently mapped inside the active PhantomDetect scope."
              />
            </div>
          ) : (
            [...viewModel.realHemisphere.devices, ...viewModel.simulatedHemisphere.devices].map(
              (dev) => (
                <div
                  key={dev.entityKey}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-white/10 bg-[#090e1a] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <IconEnterpriseGateway
                          size={14}
                          className={
                            dev.sourceType === "REAL_AGENT"
                              ? "shrink-0 text-[#34d399]"
                              : "shrink-0 text-[#a78bfa]"
                          }
                        />
                        <span className="truncate font-mono-tech text-[12px] font-semibold text-[#f1f5f9]">
                          {dev.label}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <ProvenanceBadge source={dev.sourceType} size="xs" />
                        <DetectSeverityBadge severity={dev.highestSeverity} size="xs" />
                      </div>
                    </div>
                    <ConnectionStatusLight status={dev.deviceStatus} size="sm" />
                  </div>
                  <div className="flex items-center justify-between font-mono-tech text-[10.5px] text-[#94a3b8]">
                    <span>Open: {dev.openAnomalyCount}</span>
                    <span>
                      Peak: {dev.peakAnomalyScore !== null ? dev.peakAnomalyScore.toFixed(2) : "—"}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        onSelect({
                          kind: "device",
                          deviceId: dev.deviceId,
                          source: dev.sourceType,
                        })
                      }
                      className="h-7 flex-1 text-[11px]"
                    >
                      Inspect
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        onFocusEntityIn3D({
                          kind: "device",
                          deviceId: dev.deviceId,
                          source: dev.sourceType,
                        })
                      }
                      className="h-7 px-2 text-[11px]"
                    >
                      <Crosshair className="h-3 w-3" aria-hidden="true" />
                      3D
                    </Button>
                  </div>
                </div>
              ),
            )
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. Primary Export: DetectSpatialHud
// ============================================================================

export function DetectSpatialHud({
  viewModel,
  isLoading,
  isFetching = false,
  listError,
  onRetryList,
  onRefresh,
  cameraPreset,
  onSelectCameraPreset,
  onResetCameraView,
  selection,
  onSelect,
  inspectorOpen,
  onToggleInspector,
  onFocusEntityIn3D,
  selectedDetailLoading,
  selectedDetailError,
  onRetrySelectedDetail,
  selectedIncidentDetail,
  selectedIncidentLoading,
  onLoadCorrelatedIncident,
  onInvestigateAnomaly,
  investigatePendingId,
  investigateError,
  onDismissInvestigateError,
  filters,
  onSearchChange,
  onSeverityChange,
  onStatusChange,
  onDetectorMethodChange,
  onSourceFilterChange,
  onDeviceFilterChange,
  onPageSortChange,
  onPageChange,
  onPageSizeChange,
  timeWindow,
  onTimeWindowChange,
  timezone = "UTC",
  dockState,
  onDockStateChange,
  activeDockTab,
  onDockTabChange,
  activeScanSession,
  sessionValidation,
  scanStatus,
  onTriggerDetectionScan,
  onDismissScanStatus,
  isMobileViewport,
  activeMobileSource,
  onMobileSourceChange,
  liveAnnouncement,
}: DetectSpatialHudProps) {
  const cameraControlsOptions = React.useMemo(() => {
    const compactLabels: Record<string, string> = {
      chamber: "Chamber",
      critical_core: "Critical",
      signal_ribbon: "Ribbon",
      tier_core: "Tiers",
    };
    return DETECT_SELECTABLE_PRESETS.map((p) => ({
      id: p.id,
      code: p.code,
      label: isMobileViewport ? p.shortLabel : (compactLabels[p.id] ?? p.shortLabel),
    }));
  }, [isMobileViewport]);

  const severityCounts = React.useMemo(
    () => summarizeSeverityCounts(viewModel.allNormalizedAnomalies),
    [viewModel.allNormalizedAnomalies],
  );

  const scanDisabled = !sessionValidation.valid || scanStatus.state === "running";
  const scanTooltip = sessionValidation.valid
    ? `Run detection scan on ${activeScanSession?.sourceType ?? "verified"} session`
    : sessionValidation.message;

  // E643-F01: Ensure accessible name always contains visible button label (WCAG 2.1 SC 2.5.3)
  const dockToggleLabel =
    dockState === "collapsed"
      ? "Expand"
      : dockState === "compact"
        ? "Full"
        : "Minimize";

  return (
    <div
      data-testid="detect-spatial-hud"
      className="pointer-events-none flex h-full w-full flex-col justify-between p-2 sm:p-2.5 2xl:p-3.5"
    >
      {/* Screen-reader live announcement region (WCAG 2.2 SC 4.1.3) */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* TOP REGION: Plane 2 Floating Spatial Instrument Bar */}
      <div className="pointer-events-none flex flex-col gap-1.5">
        {isMobileViewport ? (
          /* Mobile Compact Single-Hemisphere & Camera Controls (Unobstructed 3D Center) */
          <div className="pointer-events-auto flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              {viewModel.isDemoSandbox ? (
                <div className="inline-flex min-h-[44px] flex-1 items-center justify-between rounded-xl border border-[#d97706]/45 bg-[#070b14]/90 px-3 backdrop-blur-xl">
                  <ProvenanceBadge source="DEMO_SANDBOX" size="xs" />
                  <span className="font-mono-tech text-[11px] text-[#c4b5fd]">
                    Simulated Lab Only
                  </span>
                </div>
              ) : (
                <div
                  role="group"
                  aria-label="Mobile provenance hemisphere"
                  className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-white/[0.14] bg-[#070b14]/90 p-1 backdrop-blur-xl"
                >
                  <button
                    type="button"
                    onClick={() => onMobileSourceChange("REAL_AGENT")}
                    aria-pressed={activeMobileSource === "REAL_AGENT"}
                    className={cn(
                      "flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
                      activeMobileSource === "REAL_AGENT"
                        ? "bg-[#0b2922] text-[#6ee7b7]"
                        : "text-[#a3b3c9]",
                    )}
                  >
                    <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                    Real Local
                  </button>
                  <button
                    type="button"
                    onClick={() => onMobileSourceChange("SIMULATED_ENGINE")}
                    aria-pressed={activeMobileSource === "SIMULATED_ENGINE"}
                    className={cn(
                      "flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
                      activeMobileSource === "SIMULATED_ENGINE"
                        ? "bg-[#22173d] text-[#c4b5fd]"
                        : "text-[#a3b3c9]",
                    )}
                  >
                    <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                    Simulated Lab
                  </button>
                </div>
              )}

              <Button
                variant="secondary"
                size="icon"
                onClick={onRefresh}
                disabled={isFetching}
                aria-label="Refresh anomalies"
                className="min-h-[44px] min-w-[44px] shrink-0"
              >
                <RefreshCw
                  className={cn("h-4 w-4", isFetching && "animate-spin")}
                  aria-hidden="true"
                />
              </Button>
            </div>

            <div className="no-print flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <HardwareCameraControls
                presets={cameraControlsOptions}
                value={cameraPreset === "entity_focus" ? "chamber" : cameraPreset}
                onChange={(id) => onSelectCameraPreset(id as DetectCameraPresetId)}
                className="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_button]:min-h-[44px]"
              />
              <button
                type="button"
                onClick={onResetCameraView}
                aria-label="Reset current camera view (R)"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-white/[0.14] bg-[#070b14]/90 text-[#cbd5e1] backdrop-blur-xl hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Compact Non-Obstructive Severity Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-white/10 bg-[#070b14]/88 px-3 py-1.5 font-mono-tech text-[10.5px] text-[#cbd5e1] backdrop-blur-xl">
              <span>
                Open: <strong className="text-white">{viewModel.totalOpenAnomalies}</strong> ·
                Crit/High:{" "}
                <strong className="text-[#fca5a5]">{viewModel.totalCriticalHighOpen}</strong>
              </span>
              <span className="uppercase text-[#93c5fd]">{viewModel.freshnessState}</span>
            </div>
          </div>
        ) : (
          /* Desktop & Tablet Plane 2 Instrument Header (compact two-row layout for >=1280px) */
          <>
            <GlassSurface
              level={2}
              provenanceSheen={
                viewModel.isDemoSandbox
                  ? "demo"
                  : filters.sourceFilter === "REAL_AGENT"
                    ? "real"
                    : filters.sourceFilter === "SIMULATED_ENGINE"
                      ? "simulated"
                      : "none"
              }
              className="pointer-events-auto flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1.5 px-2 py-1.5 xl:flex-nowrap 2xl:gap-x-2 2xl:px-3.5 2xl:py-2"
            >
              <div className="flex min-w-0 shrink-0 items-center gap-1.5 2xl:gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#38bdf8]/35 bg-[#112240]/85 text-[#38bdf8] 2xl:h-7 2xl:w-7">
                  <IconSpectralNode size={15} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h1 className="font-display text-[13.5px] font-semibold tracking-tight text-[#f1f5f9] 2xl:text-[15px]">
                      PhantomDetect
                    </h1>
                    <span className="hidden 2xl:inline-flex">
                      <EpistemicTierBadge
                        tier={2}
                        label="LAYER 1 · MULTI-TIER DETECTION"
                      />
                    </span>
                    {viewModel.isDemoSandbox ? (
                      <ProvenanceBadge source="DEMO_SANDBOX" size="xs" />
                    ) : (
                      <Badge variant="neutral" size="xs">
                        OPERATOR
                      </Badge>
                    )}
                  </div>
                  <p className="hidden font-mono-tech text-[10.5px] text-[#94a3b8] 2xl:block">
                    Signal Telemetry Chamber ·{" "}
                    {viewModel.isDemoSandbox
                      ? "Demo Sandbox (Simulated Lab Only)"
                      : "Operator Mode (Real Local & Simulated Disjoint)"}{" "}
                    · Cold-Start Guard N &gt;= {viewModel.coldStartGuardSamples}
                  </p>
                </div>

                {/* Freshness / Operating Mode Indicator */}
                <Badge
                  variant={
                    viewModel.freshnessState === "stale"
                      ? "warning"
                      : viewModel.freshnessState === "live"
                        ? "success"
                        : "neutral"
                  }
                  size="xs"
                  data-testid="detect-freshness-badge"
                  className="shrink-0"
                >
                  {viewModel.freshnessState === "stale"
                    ? "STALE DATA"
                    : viewModel.freshnessState === "live"
                      ? "LIVE TELEMETRY"
                      : "EMPTY WINDOW"}
                </Badge>
              </div>

              {/* Camera Controls, Time Range, Refresh, Scan & Inspector Toggle */}
              <div className="no-print flex flex-wrap items-center gap-1 xl:flex-nowrap 2xl:gap-1.5">
                <HardwareCameraControls
                  presets={cameraControlsOptions}
                  value={cameraPreset === "entity_focus" ? "chamber" : cameraPreset}
                  onChange={(id) => onSelectCameraPreset(id as DetectCameraPresetId)}
                  className="gap-0.5 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_button]:min-h-[28px] [&_button]:gap-1 [&_button]:px-1.5 [&_button]:text-[10px] 2xl:gap-1 2xl:p-1 2xl:[&_button]:min-h-[30px] 2xl:[&_button]:px-3 2xl:[&_button]:text-[11px]"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onResetCameraView}
                  aria-label="Reset current camera view (R)"
                  title="Reset current camera view (R)"
                  className="h-7 gap-1 px-1.5 font-mono-tech text-[11px] 2xl:h-8 2xl:px-2.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden 2xl:inline">Reset</span>
                </Button>

                <TimeRangeControl
                  value={timeWindow}
                  onChange={onTimeWindowChange}
                  timezone={timezone}
                  className="shrink-0 gap-1 [&>span]:hidden 2xl:[&>span]:inline [&_button]:px-1.5 [&_button]:text-[10px] 2xl:[&_button]:px-2.5 2xl:[&_button]:text-[12px]"
                />

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onRefresh}
                  disabled={isFetching}
                  aria-label="Refresh anomalies"
                  className="h-7 px-1.5 2xl:h-8 2xl:px-2.5"
                >
                  <RefreshCw
                    className={cn("h-3.5 w-3.5", isFetching && "animate-spin")}
                    aria-hidden="true"
                  />
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  disabled={scanDisabled}
                  title={scanTooltip}
                  aria-label={scanStatus.state === "running" ? "Scanning…" : "Run Detection Scan"}
                  onClick={onTriggerDetectionScan}
                  className="h-7 shrink-0 gap-1 whitespace-nowrap px-2 text-[10.5px] 2xl:h-8 2xl:gap-1.5 2xl:px-2.5 2xl:text-[11.5px]"
                >
                  <ScanSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{scanStatus.state === "running" ? "Scanning…" : "Run Detection Scan"}</span>
                </Button>

                <Button
                  variant={inspectorOpen ? "primary" : "secondary"}
                  size="sm"
                  onClick={onToggleInspector}
                  aria-pressed={inspectorOpen}
                  aria-label="Toggle forensic inspector (I)"
                  className="h-7 px-1.5 2xl:h-8 2xl:px-2.5"
                >
                  <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </GlassSurface>

            {/* Plane 2 Compact Filter, Severity Breakdown & Detector Tier Strip */}
            <GlassSurface
              level={1}
              className="pointer-events-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-2.5 py-1.5 xl:flex-nowrap 2xl:px-3 2xl:py-2"
            >
              <div className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap 2xl:gap-2">
                <SearchInput
                  value={filters.search}
                  onChange={onSearchChange}
                  placeholder="Search..."
                  aria-label="Search anomalies on loaded page"
                  className="w-[152px] xl:w-[162px] 2xl:w-[195px]"
                />
                <div className="w-[118px] 2xl:w-[136px]">
                  <Select
                    value={filters.severity}
                    onValueChange={(v) => onSeverityChange(v as "ALL" | SeverityLevel)}
                  >
                    <SelectTrigger aria-label="Filter by severity" className="h-8 text-[11px] 2xl:text-[11.5px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Severities</SelectItem>
                      <SelectItem value="CRITICAL">Critical</SelectItem>
                      <SelectItem value="HIGH">High</SelectItem>
                      <SelectItem value="MEDIUM">Medium</SelectItem>
                      <SelectItem value="LOW">Low</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-[116px] 2xl:w-[136px]">
                  <Select
                    value={filters.status}
                    onValueChange={(v) => onStatusChange(v as "ALL" | WorkflowStatus)}
                  >
                    <SelectTrigger aria-label="Filter by status" className="h-8 text-[11px] 2xl:text-[11.5px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Statuses</SelectItem>
                      <SelectItem value="OPEN">Open</SelectItem>
                      <SelectItem value="INVESTIGATING">Investigating</SelectItem>
                      <SelectItem value="RESOLVED">Resolved</SelectItem>
                      <SelectItem value="DISMISSED">Dismissed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-[140px] 2xl:w-[155px]">
                  <Select
                    value={filters.detectorMethod}
                    onValueChange={(v) => onDetectorMethodChange(v as "ALL" | DetectorMethod)}
                  >
                    <SelectTrigger aria-label="Filter by detector tier" className="h-8 text-[11px] 2xl:text-[11.5px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Detector Tiers</SelectItem>
                      <SelectItem value="RULE_THRESHOLD">Rule Threshold (A)</SelectItem>
                      <SelectItem value="ZSCORE_FALLBACK">MAD Z-Score (B)</SelectItem>
                      <SelectItem value="ISOLATION_FOREST">Isolation Forest (C)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {viewModel.isDemoSandbox ? (
                  <Badge variant="demo-sandbox" size="sm" className="shrink-0">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Simulated Only
                  </Badge>
                ) : (
                  <div className="w-[128px] 2xl:w-[150px]">
                    <Select
                      value={filters.sourceFilter}
                      onValueChange={(v) => onSourceFilterChange(v as DetectSourceFilter)}
                    >
                      <SelectTrigger aria-label="Filter by provenance" className="h-8 text-[11px] 2xl:text-[11.5px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Sources</SelectItem>
                        <SelectItem value="REAL_AGENT">Real Agent Only</SelectItem>
                        <SelectItem value="SIMULATED_ENGINE">Simulated Only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {filters.deviceIdFilter && (
                  <button
                    type="button"
                    onClick={() => onDeviceFilterChange(null)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[#38bdf8]/40 bg-[#112240] px-2 font-mono-tech text-[11px] text-[#93c5fd] hover:text-white cursor-pointer"
                  >
                    Device: {formatShortId(filters.deviceIdFilter)}
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Non-Color-Only Severity & Provenance Summary Counters */}
              <div
                aria-label="Severity and provenance summary"
                className="flex shrink-0 flex-wrap items-center gap-1 font-mono-tech text-[10px] 2xl:gap-1.5 2xl:text-[10.5px]"
              >
                <Badge variant={severityCounts.CRITICAL > 0 ? "critical" : "neutral"} size="xs">
                  CRIT {severityCounts.CRITICAL}
                </Badge>
                <Badge variant={severityCounts.HIGH > 0 ? "high" : "neutral"} size="xs">
                  HIGH {severityCounts.HIGH}
                </Badge>
                <Badge variant={severityCounts.MEDIUM > 0 ? "medium" : "neutral"} size="xs">
                  MED {severityCounts.MEDIUM}
                </Badge>
                <Badge variant="low" size="xs">
                  LOW {severityCounts.LOW}
                </Badge>
                {severityCounts.UNKNOWN > 0 && (
                  <Badge variant="warning" size="xs">
                    UNKNOWN {severityCounts.UNKNOWN}
                  </Badge>
                )}
                {!viewModel.isDemoSandbox && (
                  <Badge variant="real-agent" size="xs">
                    REAL {viewModel.realHemisphere.openAnomalyCount}
                  </Badge>
                )}
                <Badge variant="simulated" size="xs">
                  SIM {viewModel.simulatedHemisphere.openAnomalyCount}
                </Badge>
                {viewModel.overflowAnomalyCount > 0 && (
                  <Badge variant="info" size="xs">
                    +{viewModel.overflowAnomalyCount} more on page
                  </Badge>
                )}
              </div>
            </GlassSurface>
          </>
        )}

        {/* Scan Status, Investigate Error, and Data Integrity Banners */}
        <div className="pointer-events-auto space-y-1.5">
          <DetectScanStatusNotice scanStatus={scanStatus} onDismiss={onDismissScanStatus} />

          {investigateError && (
            <ErrorPanel
              title="Unable to correlate incident"
              message={investigateError.message}
              requestId={investigateError.requestId ?? undefined}
              onRetry={onDismissInvestigateError}
            />
          )}

          {viewModel.integrityIssues.length > 0 && (
            <div
              role="status"
              data-testid="detect-integrity-notice"
              className="flex items-center gap-2 rounded-lg border border-[#f59e0b]/45 bg-[#2d210b]/85 px-3 py-1.5 font-mono-tech text-[11px] text-[#fcd34d]"
            >
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Data-integrity guard flagged {viewModel.integrityIssues.length} non-standard or
                incomplete record(s); unverified items are never marked healthy.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* MIDDLE REGION (Desktop / Tablet): Unobstructed 3D Center + Right Contextual Inspector */}
      {!isMobileViewport && (
        <div className="pointer-events-none my-1.5 flex min-h-0 flex-1 items-start justify-end overflow-hidden">
          {inspectorOpen && selection.kind !== "none" && (
            <div className="pointer-events-auto max-h-full overflow-y-auto pr-0.5">
              <DetectForensicInspector
                viewModel={viewModel}
                selection={selection}
                selectedDetailLoading={selectedDetailLoading}
                selectedDetailError={selectedDetailError}
                onRetrySelectedDetail={onRetrySelectedDetail}
                selectedIncidentDetail={selectedIncidentDetail}
                selectedIncidentLoading={selectedIncidentLoading}
                onLoadCorrelatedIncident={onLoadCorrelatedIncident}
                onInvestigateAnomaly={onInvestigateAnomaly}
                investigatePendingId={investigatePendingId}
                onSelect={onSelect}
                onFocusEntityIn3D={onFocusEntityIn3D}
                onFilterByDevice={(id) => onDeviceFilterChange(id)}
                onFilterByMethod={(m) => onDetectorMethodChange(m)}
                onClose={() => onSelect({ kind: "none" })}
              />
            </div>
          )}
        </div>
      )}

      {/* LOWER REGION (Desktop / Tablet): Plane 3 Opaque #0E1525 Analytical Command Dock */}
      {!isMobileViewport && (
        <section
          aria-label="PhantomDetect analytical command dock"
          data-testid="detect-analytical-dock"
          data-dock-state={dockState}
          className="pointer-events-auto rounded-2xl border border-white/[0.14] bg-[#0e1525] shadow-[0_-14px_40px_rgba(0,0,0,0.58)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e2a42] px-3 py-1.5 2xl:px-3.5 2xl:py-2">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-display font-semibold text-[#f1f5f9]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#38bdf8]" aria-hidden="true" />
                Signal Forensics Dock
              </span>
              <span className="hidden items-center gap-1 font-mono-tech text-[10.5px] text-[#94a3b8] sm:inline-flex">
                <IconReadOnlyShield size={13} className="text-[#34d399]" />
                Read-Only Diagnostics · Active Tiers: {viewModel.activeDetectorTierCount}/3
              </span>

              {/* Clickable Detector Tier Mini-Indicators */}
              <div className="hidden items-center gap-1 lg:inline-flex" role="group" aria-label="Detector tier status">
                {viewModel.detectorTierSummaries.map((t) => (
                  <button
                    key={t.method}
                    type="button"
                    onClick={() => onSelect({ kind: "detector_tier", method: t.method })}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#090e1a] px-2 py-0.5 font-mono-tech text-[10px] text-[#cbd5e1] hover:border-[#38bdf8] hover:text-white cursor-pointer"
                  >
                    <ConnectionStatusLight
                      status={t.isObservedActive ? "ONLINE" : "OFFLINE"}
                      size="sm"
                    />
                    <span>{DETECT_METHOD_VISUALS[t.method].tierCode}</span>
                    <span className="text-[#94a3b8]">({t.anomalyCount})</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="hidden font-mono-tech text-[10px] text-[#7c8fa9] 2xl:inline">
                1–4 Presets · R Reset · [ ] Cycle · I Inspector · D Dock · Esc Dismiss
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
                aria-label={`${dockToggleLabel} analytical dock (D)`}
                className="h-7 px-2 font-mono-tech text-[11px]"
              >
                {dockToggleLabel}
                {dockState === "expanded" ? (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>

          {dockState !== "collapsed" && (
            <div
              className={cn(
                "overflow-y-auto px-3 py-2.5 2xl:px-3.5 2xl:py-3",
                dockState === "compact"
                  ? "max-h-[168px] xl:max-h-[184px] 2xl:max-h-[240px]"
                  : "max-h-[340px] 2xl:max-h-[420px]",
              )}
            >
              <DetectAnalyticalWell
                viewModel={viewModel}
                isLoading={isLoading}
                listError={listError}
                onRetryList={onRetryList}
                filters={filters}
                onPageSortChange={onPageSortChange}
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
                activeTab={activeDockTab}
                onTabChange={onDockTabChange}
                selection={selection}
                onSelect={onSelect}
                onFocusEntityIn3D={onFocusEntityIn3D}
                onInvestigateAnomaly={onInvestigateAnomaly}
                investigatePendingId={investigatePendingId}
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// ============================================================================
// 6. Mobile SpatialBottomSheet Content (< 768px)
// ============================================================================

export function DetectMobileSheetContent({
  viewModel,
  isLoading,
  listError,
  onRetryList,
  activeMobileSource,
  filters,
  onSearchChange,
  onSeverityChange,
  onStatusChange,
  onDetectorMethodChange,
  onDeviceFilterChange,
  onPageSortChange,
  onPageChange,
  onPageSizeChange,
  activeTab,
  onTabChange,
  selection,
  onSelect,
  onFocusEntityIn3D,
  selectedDetailLoading,
  selectedDetailError,
  onRetrySelectedDetail,
  selectedIncidentDetail,
  selectedIncidentLoading,
  onLoadCorrelatedIncident,
  onInvestigateAnomaly,
  investigatePendingId,
  sessionValidation,
  scanStatus,
  onTriggerDetectionScan,
  onDismissScanStatus,
}: {
  viewModel: DetectChamberViewModel;
  isLoading: boolean;
  listError: ClassifiedDetectError | null;
  onRetryList: () => void;
  activeMobileSource: DataSourceType;
  filters: DetectFilterControlsState;
  onSearchChange: (q: string) => void;
  onSeverityChange: (severity: "ALL" | SeverityLevel) => void;
  onStatusChange: (status: "ALL" | WorkflowStatus) => void;
  onDetectorMethodChange: (method: "ALL" | DetectorMethod) => void;
  onDeviceFilterChange: (deviceId: string | null) => void;
  onPageSortChange: (sort: DetectPageSortKey) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  activeTab: DetectDockTab;
  onTabChange: (tab: DetectDockTab) => void;
  selection: DetectSelection;
  onSelect: (next: DetectSelection) => void;
  onFocusEntityIn3D: (selection: DetectSelection) => void;
  selectedDetailLoading: boolean;
  selectedDetailError: ClassifiedDetectError | null;
  onRetrySelectedDetail?: () => void;
  selectedIncidentDetail?: IncidentDetailResponse | null;
  selectedIncidentLoading?: boolean;
  onLoadCorrelatedIncident?: (incidentId: string) => void;
  onInvestigateAnomaly: (anomaly: NormalizedDetectAnomaly) => void;
  investigatePendingId?: string | null;
  sessionValidation: SessionValidationResult;
  scanStatus: DetectScanStatus;
  onTriggerDetectionScan: () => void;
  onDismissScanStatus?: () => void;
}) {
  const effectiveMobileSource: DataSourceType = viewModel.isDemoSandbox
    ? "SIMULATED_ENGINE"
    : activeMobileSource;

  // E643-F06: Collapsible filter drawer keeps first anomaly card immediately above the fold in half snap
  const [filtersOpen, setFiltersOpen] = React.useState(false);

  const activeFilterCount =
    (filters.search.trim() ? 1 : 0) +
    (filters.severity !== "ALL" ? 1 : 0) +
    (filters.status !== "ALL" ? 1 : 0) +
    (filters.detectorMethod !== "ALL" ? 1 : 0) +
    (filters.deviceIdFilter ? 1 : 0) +
    (filters.pageSort !== "detected_desc" ? 1 : 0);

  return (
    <div data-testid="detect-mobile-sheet-content" className="space-y-2.5">
      {/* Compact Hemisphere, Filter Toggle & Scan Action Row (keeps first anomaly card above the fold) */}
      <div className="flex items-center justify-between gap-1.5 rounded-xl border border-[#1e2a42] bg-[#090e1a] p-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <ProvenanceBadge
            source={viewModel.isDemoSandbox ? "DEMO_SANDBOX" : effectiveMobileSource}
            size="xs"
          />
          <span className="shrink-0 whitespace-nowrap font-mono-tech text-[10px] text-[#cbd5e1]">
            Tiers {viewModel.activeDetectorTierCount}/3
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant={filtersOpen || activeFilterCount > 0 ? "primary" : "secondary"}
            size="sm"
            aria-expanded={filtersOpen}
            aria-controls="detect-mobile-filters-drawer"
            onClick={() => setFiltersOpen((prev) => !prev)}
            className="min-h-[44px] gap-1 px-2 text-[11px]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{activeFilterCount > 0 ? `Filters (${activeFilterCount})` : "Filters"}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!sessionValidation.valid || scanStatus.state === "running"}
            title={sessionValidation.valid ? "Run Detection Scan" : sessionValidation.message}
            onClick={onTriggerDetectionScan}
            className="min-h-[44px] gap-1 px-2 text-[11px]"
          >
            <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{scanStatus.state === "running" ? "Scanning…" : "Run Scan"}</span>
          </Button>
        </div>
      </div>

      <DetectScanStatusNotice scanStatus={scanStatus} onDismiss={onDismissScanStatus} />

      {/* Collapsible Compact Filter Drawer (Preserves Full Search, Severity, Status, Tier & Sort Controls) */}
      {filtersOpen && (
        <div
          id="detect-mobile-filters-drawer"
          data-testid="detect-mobile-filters-drawer"
          className="space-y-2 rounded-xl border border-[#1e2a42] bg-[#090e1a] p-2.5"
        >
          <SearchInput
            value={filters.search}
            onChange={onSearchChange}
            placeholder="Search..."
            aria-label="Search anomalies on mobile"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <Select
              value={filters.severity}
              onValueChange={(v) => onSeverityChange(v as "ALL" | SeverityLevel)}
            >
              <SelectTrigger aria-label="Mobile severity filter" className="min-h-[44px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Sev</SelectItem>
                <SelectItem value="CRITICAL">Critical</SelectItem>
                <SelectItem value="HIGH">High</SelectItem>
                <SelectItem value="MEDIUM">Medium</SelectItem>
                <SelectItem value="LOW">Low</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.status}
              onValueChange={(v) => onStatusChange(v as "ALL" | WorkflowStatus)}
            >
              <SelectTrigger aria-label="Mobile status filter" className="min-h-[44px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Status</SelectItem>
                <SelectItem value="OPEN">Open</SelectItem>
                <SelectItem value="INVESTIGATING">Investigating</SelectItem>
                <SelectItem value="RESOLVED">Resolved</SelectItem>
                <SelectItem value="DISMISSED">Dismissed</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.detectorMethod}
              onValueChange={(v) => onDetectorMethodChange(v as "ALL" | DetectorMethod)}
            >
              <SelectTrigger aria-label="Mobile detector tier filter" className="min-h-[44px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Tiers</SelectItem>
                <SelectItem value="RULE_THRESHOLD">Rule (A)</SelectItem>
                <SelectItem value="ZSCORE_FALLBACK">MAD Z (B)</SelectItem>
                <SelectItem value="ISOLATION_FOREST">IsoForest (C)</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.pageSort}
              onValueChange={(v) => onPageSortChange(v as DetectPageSortKey)}
            >
              <SelectTrigger aria-label="Sort loaded anomaly page" className="min-h-[44px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="detected_desc">Newest First</SelectItem>
                <SelectItem value="score_desc">Highest Score</SelectItem>
                <SelectItem value="severity_desc">Highest Severity</SelectItem>
                <SelectItem value="device_asc">Device A–Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {filters.deviceIdFilter && (
            <button
              type="button"
              onClick={() => onDeviceFilterChange(null)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#38bdf8]/40 bg-[#112240] px-3 font-mono-tech text-[11px] text-[#93c5fd] cursor-pointer"
            >
              Clear Device Filter ({formatShortId(filters.deviceIdFilter)})
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Inline Selected Anomaly / Device / Tier Forensic Inspector */}
      {selection.kind !== "none" && (
        <DetectForensicInspector
          viewModel={viewModel}
          selection={selection}
          selectedDetailLoading={selectedDetailLoading}
          selectedDetailError={selectedDetailError}
          onRetrySelectedDetail={onRetrySelectedDetail}
          selectedIncidentDetail={selectedIncidentDetail}
          selectedIncidentLoading={selectedIncidentLoading}
          onLoadCorrelatedIncident={onLoadCorrelatedIncident}
          onInvestigateAnomaly={onInvestigateAnomaly}
          investigatePendingId={investigatePendingId}
          onSelect={onSelect}
          onFocusEntityIn3D={onFocusEntityIn3D}
          onFilterByDevice={(id) => onDeviceFilterChange(id)}
          onFilterByMethod={(m) => onDetectorMethodChange(m)}
          onClose={() => onSelect({ kind: "none" })}
        />
      )}

      {/* Single-Hemisphere Scoped Analytical Well */}
      <DetectAnalyticalWell
        viewModel={viewModel}
        isLoading={isLoading}
        listError={listError}
        onRetryList={onRetryList}
        filters={filters}
        onPageSortChange={onPageSortChange}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        activeTab={activeTab}
        onTabChange={onTabChange}
        selection={selection}
        onSelect={onSelect}
        onFocusEntityIn3D={onFocusEntityIn3D}
        onInvestigateAnomaly={onInvestigateAnomaly}
        investigatePendingId={investigatePendingId}
        isMobileSheet
        activeMobileSource={effectiveMobileSource}
      />
    </div>
  );
}

// ============================================================================
// 7. Light-Mode Print Summary (UX-DEC-03 — @media print ONLY)
// ============================================================================

export function DetectPrintSummary({
  viewModel,
}: {
  viewModel: DetectChamberViewModel;
}) {
  return (
    <section data-testid="detect-print-summary" className="hidden print:block space-y-4 p-4">
      <div className="flex items-center gap-2 border-b pb-2">
        <IconDeterministicRule size={18} />
        <h1 className="text-lg font-bold">NetPhantom — PhantomDetect Signal Forensics Report</h1>
      </div>
      <p className="text-xs">
        {ADR_045_SCORE_DISCLOSURE}. {ADR_031_INCIDENT_DISCLOSURE}.
      </p>
      <div className="grid grid-cols-3 gap-3 text-sm">
        <div className="border p-2">
          <div className="font-semibold">Open Anomalies</div>
          <div>{viewModel.totalOpenAnomalies}</div>
        </div>
        <div className="border p-2">
          <div className="font-semibold">Critical / High Open</div>
          <div>{viewModel.totalCriticalHighOpen}</div>
        </div>
        <div className="border p-2">
          <div className="font-semibold">Operating Scope</div>
          <div>{viewModel.isDemoSandbox ? "DEMO SANDBOX (SIMULATED)" : viewModel.sourceFilter}</div>
        </div>
      </div>

      {viewModel.allNormalizedAnomalies.length > 0 && (
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b">
              <th className="py-1">Severity</th>
              <th className="py-1">Source</th>
              <th className="py-1">Device</th>
              <th className="py-1">Type</th>
              <th className="py-1">Score</th>
              <th className="py-1">Status</th>
            </tr>
          </thead>
          <tbody>
            {viewModel.allNormalizedAnomalies.map((a) => (
              <tr key={a.id} className="border-b">
                <td className="py-1">{a.severity}</td>
                <td className="py-1">{a.sourceType}</td>
                <td className="py-1">{a.deviceLabel}</td>
                <td className="py-1">{a.anomalyTypeLabel}</td>
                <td className="py-1">{a.anomalyScore.toFixed(2)}</td>
                <td className="py-1">{a.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
