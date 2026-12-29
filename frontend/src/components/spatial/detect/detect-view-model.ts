import type {
  AnomalyDetailResponse,
  AnomalySummaryResponse,
  AuthSessionResponse,
  DataSourceType,
  DetectorMethod,
  DeviceResponse,
  NetworkDetailResponse,
  SessionSummaryResponse,
  SeverityLevel,
  TelemetrySeriesPoint,
  TelemetrySeriesResponse,
  WorkflowStatus,
} from "@/lib/types";
import {
  HARDWARE_ASSET_REGISTRY,
  resolveAssetForDeviceType,
  type HardwareAssetId,
} from "../hardware-registry";
import {
  compareDetectAnomaliesForSpatialPriority,
  DETECT_ACTIVE_STATUSES,
  DETECT_ENGINE_THRESHOLDS,
  DETECT_METHOD_VISUALS,
  DETECT_PILLAR_HEIGHT,
  DETECT_RESOLVED_STATUSES,
  DETECT_SEVERITY_RADII,
  DETECT_SEVERITY_VISUALS,
  getDetectResponsiveLimits,
  type DetectPageSortKey,
  type DetectSelection,
  type DetectSourceFilter,
  type DetectViewportTier,
  type NormalizedDetectorMethod,
  type NormalizedSeverity,
  type NormalizedWorkflowStatus,
} from "./detect-presets";

/**
 * Milestone 6.4.3 — Stage A: Pure TypeScript PhantomDetect View Models,
 * Data-Integrity Validation & Provenance/Session Selection Contract.
 *
 * STRICT ARCHITECTURAL INVARIANTS:
 *  - ZERO Three.js, React, React Three Fiber, Drei, or browser rendering APIs.
 *  - Reuses committed project interfaces from `@/lib/types` & `hardware-registry.ts`.
 *  - Strict ADR-012 / ADR-035 blindness (runtime + compile-time guards against FaultScenario).
 *  - Strict ADR-045 epistemic honesty:
 *      * `anomaly_score` is ALWAYS an uncalibrated Layer 1 detector score (NOT probability).
 *      * NEVER derives MAD sigma, baseline sample_count, or missing evidence from list items.
 *      * NEVER silently converts malformed/unknown records into healthy status.
 *  - Strict P64-CRIT-01 Real-host accuracy: `NP-3D-CGW-01` strictly disallowed for REAL_AGENT.
 */

// ============================================================================
// 1. ADR-012 Blindness Guard & Format Helpers
// ============================================================================

const FORBIDDEN_GROUND_TRUTH_KEYS: ReadonlySet<string> = new Set([
  "fault_handle_id",
  "fault_id",
  "fault_type",
  "fault_scenario",
  "faultScenario",
  "ground_truth",
  "groundTruth",
]);

function scanBlindnessDeep(value: unknown, seen: WeakSet<object>): void {
  if (typeof value !== "object" || value === null) return;
  if (seen.has(value)) return;
  seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      scanBlindnessDeep(item, seen);
    }
    return;
  }

  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_GROUND_TRUTH_KEYS.has(key) && nested !== undefined) {
      throw new Error(
        `ADR-012 Violation: PhantomDetect view model received forbidden ground-truth field "${key}".`,
      );
    }
    if (typeof nested === "object" && nested !== null) {
      scanBlindnessDeep(nested, seen);
    }
  }
}

export function assertBlindDetectRecord(record: Readonly<Record<string, unknown>>): void {
  scanBlindnessDeep(record, new WeakSet<object>());
}

const VALID_SOURCES: ReadonlySet<string> = new Set<DataSourceType>([
  "REAL_AGENT",
  "SIMULATED_ENGINE",
]);

const VALID_SEVERITIES: ReadonlySet<string> = new Set<SeverityLevel>([
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);

const VALID_METHODS: ReadonlySet<string> = new Set<DetectorMethod>([
  "RULE_THRESHOLD",
  "ZSCORE_FALLBACK",
  "ISOLATION_FOREST",
]);

const VALID_STATUSES: ReadonlySet<string> = new Set<WorkflowStatus>([
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "DISMISSED",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

const ANOMALY_TYPE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  DNS_FAILURE_SIGNAL: "DNS Resolution Failure",
  TOTAL_CONNECTIVITY_LOSS: "Total Connectivity Loss",
  GATEWAY_UNREACHABLE: "Default Gateway Unreachable",
  LINK_SATURATION: "Link Saturation / Congestion",
  PACKET_LOSS_ELEVATED: "Elevated Packet Loss",
  SEVERE_LATENCY_SPIKE: "Severe Latency Spike",
  HOST_RESOURCE_EXHAUSTION: "Host Resource Exhaustion",
  LATENCY_ANOMALY: "Latency Deviation",
  JITTER_ANOMALY: "Jitter Deviation",
  PACKET_LOSS_ANOMALY: "Packet Loss Deviation",
  GATEWAY_LATENCY_ANOMALY: "Gateway RTT Deviation",
  GATEWAY_LOSS_ANOMALY: "Gateway Loss Deviation",
  DNS_LATENCY_ANOMALY: "DNS Latency Deviation",
  THROUGHPUT_UTILIZATION_ANOMALY: "Link Utilization Deviation",
  CPU_ANOMALY: "Host CPU Deviation",
  MEMORY_ANOMALY: "Host Memory Deviation",
  STATISTICAL_ANOMALY: "Statistical Signal Deviation",
  MULTIVARIATE_ANOMALY: "Multivariate Signal Anomaly",
});

export function formatAnomalyTypeLabel(rawType: string): string {
  const trimmed = rawType.trim();
  if (!trimmed) return "Unclassified Signal Anomaly";
  const mapped = ANOMALY_TYPE_LABELS[trimmed];
  if (mapped) return mapped;
  return trimmed
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseTimestampMs(raw: unknown): number | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function isFiniteScore(raw: unknown): raw is number {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ============================================================================
// 2. Data Integrity & Normalized Anomaly / Detail Models
// ============================================================================

export type DetectIntegrityIssueCode =
  | "MISSING_REQUIRED_IDENTIFIER"
  | "INVALID_PROVENANCE"
  | "DEMO_REAL_RECORD_FILTERED"
  | "INVALID_ANOMALY_SCORE"
  | "INVALID_TIMESTAMP"
  | "DUPLICATE_ANOMALY_ID"
  | "UNKNOWN_SEVERITY"
  | "UNSUPPORTED_DETECTOR_METHOD"
  | "UNKNOWN_WORKFLOW_STATUS"
  | "DETAIL_ID_OR_PROVENANCE_MISMATCH"
  | "MALFORMED_DETAIL_METRIC";

export interface DetectIntegrityIssue {
  readonly code: DetectIntegrityIssueCode;
  readonly recordId: string | null;
  readonly message: string;
}

export interface ParsedFeatureContribution {
  readonly feature: string;
  readonly label: string;
  readonly zScore: number;
  readonly exceedsBalancedThreshold: boolean;
}

export interface ParsedBaselineComparisonRow {
  readonly feature: string;
  readonly observedValue: number | string | null;
  readonly baselineMedian: number | null;
  readonly baselineMad: number | null;
  readonly deviationSigma: number | null;
}

export interface ParsedAnomalyDetailEvidence {
  readonly anomalyId: string;
  readonly sourceType: DataSourceType;
  /** Exact persisted baseline_snapshot.sample_count (null when absent — NEVER fabricated). */
  readonly baselineSampleCount: number | null;
  /** Exact persisted baseline_snapshot.cold_start_active (null when absent — NEVER fabricated). */
  readonly coldStartActive: boolean | null;
  readonly featureContributions: readonly ParsedFeatureContribution[];
  readonly comparisonRows: readonly ParsedBaselineComparisonRow[];
  readonly observedDnsRcode: string | null;
  readonly observedOperationalState: string | null;
  readonly hasObservedSnapshot: boolean;
  readonly hasBaselineSnapshot: boolean;
}

export interface NormalizedDetectAnomaly {
  readonly id: string;
  readonly sourceType: DataSourceType;
  readonly sessionId: string;
  readonly deviceId: string;
  readonly deviceLabel: string;
  readonly incidentId: string | null;
  readonly anomalyType: string;
  readonly anomalyTypeLabel: string;
  readonly rawSeverity: string;
  readonly severity: NormalizedSeverity;
  readonly isUnknownSeverity: boolean;
  readonly severityRank: number;
  readonly rawStatus: string;
  readonly status: NormalizedWorkflowStatus;
  readonly isActive: boolean;
  readonly isResolved: boolean;
  readonly isUnknownStatus: boolean;
  readonly rawDetectorMethod: string;
  readonly detectorMethod: NormalizedDetectorMethod;
  readonly isUnsupportedDetectorMethod: boolean;
  /** Preserved verbatim from API (0.0..1.0). Explicitly uncalibrated Layer 1 detector score. */
  readonly anomalyScore: number;
  readonly isScoreUncalibrated: true;
  readonly detectedAt: string;
  readonly detectedAtMs: number;
  /** Spatial presentation metrics derived strictly from verified fields. */
  readonly ringRadius: number;
  readonly pillarHeight: number;
  /** Populated ONLY when matching AnomalyDetailResponse is explicitly loaded on demand. */
  readonly detailState: "not_loaded" | "loaded";
  readonly detailEvidence: ParsedAnomalyDetailEvidence | null;
}

export interface SpatialAnomalyClusterItem {
  readonly anomaly: NormalizedDetectAnomaly;
  readonly clusterKey: string;
  readonly priorityIndex: number;
  readonly slotWithinDevice: number;
  readonly deviceAnomalyCount: number;
  readonly isSelected: boolean;
}

export interface DetectDeviceVM {
  readonly entityKey: string;
  readonly deviceId: string;
  readonly sourceType: DataSourceType;
  readonly label: string;
  readonly primaryIp: string | null;
  readonly deviceStatus: string;
  readonly hardwareAssetId: HardwareAssetId;
  readonly highestSeverity: NormalizedSeverity | "HEALTHY";
  readonly highestActiveRingRadius: number;
  readonly openAnomalyCount: number;
  readonly totalAnomalyCount: number;
  readonly peakAnomalyScore: number | null;
  readonly isGateway: boolean;
  readonly isSelected: boolean;
}

export interface RealProbeBoundaryVM {
  readonly hopKey: "dns_resolver" | "upstream_wan" | "external_target";
  readonly entityKey: string;
  readonly label: string;
  readonly isInferredBoundary: true;
}

export interface StaticTopologyConduitVM {
  readonly linkKey: string;
  readonly sourceDeviceId: string;
  readonly targetDeviceId: string;
  readonly sourceType: DataSourceType;
}

export interface DetectSignalRibbonPointVM {
  readonly recordedAt: string;
  readonly recordedAtMs: number;
  readonly deviceId: string;
  readonly latencyMs: number | null;
  readonly packetLossPct: number | null;
  readonly jitterMs: number | null;
  /** Normalized 0..1 ridge elevation for 3D waveform plotting (0 when unmeasured). */
  readonly normalizedElevation: number;
}

export interface DetectHemisphereVM {
  readonly sourceType: DataSourceType;
  readonly isLockedInDemo: boolean;
  readonly devices: readonly DetectDeviceVM[];
  readonly allAnomalies: readonly NormalizedDetectAnomaly[];
  readonly spatialAnomalies: readonly SpatialAnomalyClusterItem[];
  readonly openAnomalyCount: number;
  readonly criticalHighCount: number;
  readonly signalRibbonPoints: readonly DetectSignalRibbonPointVM[];
  readonly hasTelemetrySeries: boolean;
  readonly windowTelemetrySampleCount: number;
  readonly conduits: readonly StaticTopologyConduitVM[];
  readonly realProbeBoundaries: readonly RealProbeBoundaryVM[];
}

export interface DetectorTierSummaryVM {
  readonly method: DetectorMethod;
  readonly label: string;
  readonly shortLabel: string;
  readonly anomalyCount: number;
  readonly openCount: number;
  readonly isObservedActive: boolean;
  readonly minSamplesLabel: string;
}

export interface DetectChamberViewModel {
  readonly viewportTier: DetectViewportTier;
  readonly maxSpatialAnomalies: number;
  readonly isDemoSandbox: boolean;
  readonly sourceFilter: DetectSourceFilter;
  readonly realHemisphere: DetectHemisphereVM;
  readonly simulatedHemisphere: DetectHemisphereVM;
  /** Complete normalized anomaly collection (un-capped; preserves full page outside 3D limit). */
  readonly allNormalizedAnomalies: readonly NormalizedDetectAnomaly[];
  /** Deterministically prioritized & viewport-capped spatial anomalies (<=24 desktop/tablet, <=12 mobile). */
  readonly spatialAnomalies: readonly SpatialAnomalyClusterItem[];
  readonly overflowAnomalyCount: number;
  readonly totalOpenAnomalies: number;
  readonly totalCriticalHighOpen: number;
  readonly activeDetectorTierCount: number;
  readonly detectorTierSummaries: readonly DetectorTierSummaryVM[];
  readonly coldStartGuardSamples: number;
  readonly selectedAnomaly: NormalizedDetectAnomaly | null;
  readonly correlatedPeerAnomalyIds: readonly string[];
  readonly integrityIssues: readonly DetectIntegrityIssue[];
  readonly freshnessState: "empty" | "stale" | "live";
  readonly isStale: boolean;
  readonly lastSyncAt: string | null;
}

// ============================================================================
// 3. Hardware Asset Resolver (Strict P64-CRIT-01 Real-Host Honesty)
// ============================================================================

export function resolveDetectHardwareAsset(
  sourceType: DataSourceType,
  device: DeviceResponse | undefined,
): HardwareAssetId {
  if (!device) {
    return sourceType === "REAL_AGENT" ? "NP-3D-WS-01" : "NP-3D-SRV-01";
  }

  const rawProfile = isRecord(device.metadata) ? device.metadata.hardware_profile : undefined;
  if (typeof rawProfile === "string" && rawProfile in HARDWARE_ASSET_REGISTRY) {
    const candidate = rawProfile as HardwareAssetId;
    const meta = HARDWARE_ASSET_REGISTRY[candidate];
    // P64-CRIT-01: Never fabricate NP-3D-CGW-01 (simulatedOrVirtualOnly) for REAL_AGENT
    if (sourceType === "REAL_AGENT" && meta.simulatedOrVirtualOnly) {
      return "NP-3D-GW-01";
    }
    return candidate;
  }

  const resolved = resolveAssetForDeviceType(device.device_type);
  if (sourceType === "REAL_AGENT" && HARDWARE_ASSET_REGISTRY[resolved].simulatedOrVirtualOnly) {
    return "NP-3D-GW-01";
  }
  return resolved;
}

// ============================================================================
// 4. On-Demand Anomaly Detail Parser (Zero Fabricated Sigma / Baseline)
// ============================================================================

export function parseAnomalyDetailEvidence(
  detail: AnomalyDetailResponse | null | undefined,
  expectedAnomalyId: string,
  expectedSourceType: DataSourceType,
  issues: DetectIntegrityIssue[],
): ParsedAnomalyDetailEvidence | null {
  if (!detail) return null;

  assertBlindDetectRecord(detail as unknown as Record<string, unknown>);

  if (detail.id !== expectedAnomalyId || detail.source_type !== expectedSourceType) {
    issues.push({
      code: "DETAIL_ID_OR_PROVENANCE_MISMATCH",
      recordId: detail.id ?? null,
      message: `Detail response (${detail.id} / ${detail.source_type}) did not match selected anomaly (${expectedAnomalyId} / ${expectedSourceType}).`,
    });
    return null;
  }

  const obs = isRecord(detail.observed_snapshot) ? detail.observed_snapshot : {};
  const base = isRecord(detail.baseline_snapshot) ? detail.baseline_snapshot : {};
  const fcRaw = isRecord(detail.feature_contributions) ? detail.feature_contributions : {};

  const medians = isRecord(base.medians) ? base.medians : {};
  const mads = isRecord(base.mads) ? base.mads : {};

  const rawSampleCount = base.sample_count;
  const baselineSampleCount =
    typeof rawSampleCount === "number" && Number.isFinite(rawSampleCount) && rawSampleCount >= 0
      ? Math.floor(rawSampleCount)
      : null;

  const coldStartActive =
    typeof base.cold_start_active === "boolean" ? base.cold_start_active : null;

  const featureContributions: ParsedFeatureContribution[] = [];
  const sigmaByFeature = new Map<string, number>();

  for (const [feature, rawVal] of Object.entries(fcRaw)) {
    if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
      sigmaByFeature.set(feature, rawVal);
      featureContributions.push({
        feature,
        label: formatAnomalyTypeLabel(feature),
        zScore: rawVal,
        exceedsBalancedThreshold: Math.abs(rawVal) >= DETECT_ENGINE_THRESHOLDS.balancedZscoreThreshold,
      });
    } else if (rawVal !== null && rawVal !== undefined) {
      issues.push({
        code: "MALFORMED_DETAIL_METRIC",
        recordId: detail.id,
        message: `Ignored non-finite feature_contributions["${feature}"].`,
      });
    }
  }

  featureContributions.sort((a, b) => {
    const absDiff = Math.abs(b.zScore) - Math.abs(a.zScore);
    if (absDiff !== 0) return absDiff;
    return a.feature.localeCompare(b.feature);
  });

  const featureNames = new Set<string>([
    ...Object.keys(obs).filter((k) => k !== "dns_rcode" && k !== "operational_state"),
    ...Object.keys(medians),
    ...Object.keys(mads),
    ...sigmaByFeature.keys(),
  ]);

  const comparisonRows: ParsedBaselineComparisonRow[] = Array.from(featureNames)
    .sort((a, b) => a.localeCompare(b))
    .map((feature) => {
      const rawObs = obs[feature];
      let observedValue: number | string | null = null;
      if (typeof rawObs === "number" && Number.isFinite(rawObs)) {
        observedValue = rawObs;
      } else if (typeof rawObs === "string" && rawObs.trim()) {
        observedValue = rawObs;
      }

      const rawMed = medians[feature];
      const baselineMedian =
        typeof rawMed === "number" && Number.isFinite(rawMed) ? rawMed : null;

      const rawMad = mads[feature];
      const baselineMad = typeof rawMad === "number" && Number.isFinite(rawMad) ? rawMad : null;

      return {
        feature,
        observedValue,
        baselineMedian,
        baselineMad,
        deviationSigma: sigmaByFeature.get(feature) ?? null,
      };
    });

  return {
    anomalyId: detail.id,
    sourceType: detail.source_type,
    baselineSampleCount,
    coldStartActive,
    featureContributions,
    comparisonRows,
    observedDnsRcode: typeof obs.dns_rcode === "string" ? obs.dns_rcode : null,
    observedOperationalState:
      typeof obs.operational_state === "string" ? obs.operational_state : null,
    hasObservedSnapshot: Object.keys(obs).length > 0,
    hasBaselineSnapshot: Object.keys(base).length > 0,
  };
}

// ============================================================================
// 5. Normalization & View-Model Transformation
// ============================================================================

export interface BuildDetectViewModelInput {
  readonly viewportTier: DetectViewportTier;
  readonly isDemoSandbox: boolean;
  readonly sourceFilter: DetectSourceFilter;
  readonly anomalies: readonly AnomalySummaryResponse[];
  readonly selectedAnomalyDetail?: AnomalyDetailResponse | null;
  readonly selection?: DetectSelection;
  readonly realDevices?: readonly DeviceResponse[];
  readonly simulatedDevices?: readonly DeviceResponse[];
  readonly realTelemetrySeries?: TelemetrySeriesResponse | null;
  readonly simulatedTelemetrySeries?: TelemetrySeriesResponse | null;
  readonly simulatedNetwork?: NetworkDetailResponse | null;
  readonly isStale?: boolean;
  readonly lastSyncAt?: string | null;
}

function buildSignalRibbonPoints(
  series: TelemetrySeriesResponse | null | undefined,
  expectedSource: DataSourceType,
  maxPoints: number,
): readonly DetectSignalRibbonPointVM[] {
  if (!series || series.source_type !== expectedSource || !Array.isArray(series.items)) {
    return [];
  }

  const validPoints: Array<{
    recordedAt: string;
    recordedAtMs: number;
    deviceId: string;
    latencyMs: number | null;
    packetLossPct: number | null;
    jitterMs: number | null;
  }> = [];

  for (const pt of series.items) {
    if (pt.source_type !== expectedSource) continue;
    const ms = parseTimestampMs(pt.recorded_at);
    if (ms === null) continue;
    const lat =
      typeof pt.latency_avg_ms === "number" &&
      Number.isFinite(pt.latency_avg_ms) &&
      pt.latency_avg_ms >= 0
        ? pt.latency_avg_ms
        : null;
    const loss =
      typeof pt.packet_loss_pct === "number" &&
      Number.isFinite(pt.packet_loss_pct) &&
      pt.packet_loss_pct >= 0 &&
      pt.packet_loss_pct <= 100
        ? pt.packet_loss_pct
        : null;
    const jit =
      typeof pt.jitter_ms === "number" && Number.isFinite(pt.jitter_ms) && pt.jitter_ms >= 0
        ? pt.jitter_ms
        : null;
    validPoints.push({
      recordedAt: pt.recorded_at,
      recordedAtMs: ms,
      deviceId: pt.device_id,
      latencyMs: lat,
      packetLossPct: loss,
      jitterMs: jit,
    });
  }

  validPoints.sort((a, b) => a.recordedAtMs - b.recordedAtMs);

  // Downsample deterministically if series exceeds ribbon resolution
  const sampled =
    validPoints.length <= maxPoints
      ? validPoints
      : Array.from({ length: maxPoints }, (_, idx) => {
          const srcIdx = Math.min(
            validPoints.length - 1,
            Math.floor((idx / Math.max(1, maxPoints - 1)) * (validPoints.length - 1)),
          );
          return validPoints[srcIdx];
        });

  let maxLat = 0;
  for (const p of sampled) {
    if (p.latencyMs !== null && p.latencyMs > maxLat) {
      maxLat = p.latencyMs;
    }
  }
  const latCeiling = Math.max(maxLat, 100);

  return sampled.map((p) => {
    const latNorm = p.latencyMs !== null ? Math.min(1, p.latencyMs / latCeiling) : 0;
    const lossNorm = p.packetLossPct !== null ? Math.min(1, p.packetLossPct / 50) : 0;
    return {
      recordedAt: p.recordedAt,
      recordedAtMs: p.recordedAtMs,
      deviceId: p.deviceId,
      latencyMs: p.latencyMs,
      packetLossPct: p.packetLossPct,
      jitterMs: p.jitterMs,
      normalizedElevation: Number(Math.max(latNorm, lossNorm).toFixed(4)),
    };
  });
}

function buildRealProbeBoundaries(
  isDemoSandbox: boolean,
  hasRealDevicesOrAnomalies: boolean,
): readonly RealProbeBoundaryVM[] {
  if (isDemoSandbox || !hasRealDevicesOrAnomalies) {
    return [];
  }
  return Object.freeze([
    {
      hopKey: "dns_resolver",
      entityKey: "real:probe:dns_resolver",
      label: "DNS Resolver (Inferred Probe Boundary)",
      isInferredBoundary: true,
    },
    {
      hopKey: "upstream_wan",
      entityKey: "real:probe:upstream_wan",
      label: "Upstream WAN (Inferred Probe Boundary)",
      isInferredBoundary: true,
    },
    {
      hopKey: "external_target",
      entityKey: "real:probe:external_target",
      label: "External ICMP Target (Inferred Probe Boundary)",
      isInferredBoundary: true,
    },
  ]);
}

function buildSimConduits(
  network: NetworkDetailResponse | null | undefined,
  visibleDeviceIds: ReadonlySet<string>,
): readonly StaticTopologyConduitVM[] {
  if (!network || network.source_type !== "SIMULATED_ENGINE") {
    return [];
  }
  const keyToDeviceId = new Map<string, string>();
  for (const node of network.nodes) {
    if (node.device_id) {
      keyToDeviceId.set(node.node_key, node.device_id);
    }
  }
  const conduits: StaticTopologyConduitVM[] = [];
  for (const link of network.links) {
    const srcDev = keyToDeviceId.get(link.source_node_key);
    const tgtDev = keyToDeviceId.get(link.target_node_key);
    if (!srcDev || !tgtDev || srcDev === tgtDev) continue;
    if (!visibleDeviceIds.has(srcDev) || !visibleDeviceIds.has(tgtDev)) continue;
    conduits.push({
      linkKey: link.link_key,
      sourceDeviceId: srcDev,
      targetDeviceId: tgtDev,
      sourceType: "SIMULATED_ENGINE",
    });
  }
  return conduits;
}

export function buildDetectChamberViewModel(
  input: BuildDetectViewModelInput,
): DetectChamberViewModel {
  const limits = getDetectResponsiveLimits(input.viewportTier);
  const issues: DetectIntegrityIssue[] = [];
  const selection: DetectSelection = input.selection ?? { kind: "none" };
  const selectedAnomalyId = selection.kind === "anomaly" ? selection.anomalyId : null;
  const selectedDeviceId =
    selection.kind === "device" || selection.kind === "anomaly" ? selection.deviceId : null;

  // Enforce Demo Sandbox source lock at view-model boundary
  const effectiveSourceFilter: DetectSourceFilter = input.isDemoSandbox
    ? "SIMULATED_ENGINE"
    : input.sourceFilter;

  // Step 1: Validate, normalize & deduplicate incoming anomaly summaries
  const dedupMap = new Map<string, NormalizedDetectAnomaly>();

  for (const raw of input.anomalies) {
    if (!isRecord(raw)) {
      issues.push({
        code: "MISSING_REQUIRED_IDENTIFIER",
        recordId: null,
        message: "Ignored non-object anomaly payload entry.",
      });
      continue;
    }

    assertBlindDetectRecord(raw);

    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const sessionId = typeof raw.session_id === "string" ? raw.session_id.trim() : "";
    const deviceId = typeof raw.device_id === "string" ? raw.device_id.trim() : "";
    if (!id || !sessionId || !deviceId) {
      issues.push({
        code: "MISSING_REQUIRED_IDENTIFIER",
        recordId: id || null,
        message: "Rejected anomaly record missing id, session_id, or device_id.",
      });
      continue;
    }

    const rawSource = typeof raw.source_type === "string" ? raw.source_type : "";
    if (!VALID_SOURCES.has(rawSource)) {
      issues.push({
        code: "INVALID_PROVENANCE",
        recordId: id,
        message: `Rejected anomaly "${id}" with unsupported source_type "${rawSource}".`,
      });
      continue;
    }
    const sourceType = rawSource as DataSourceType;

    // Never leak REAL_AGENT rows into Demo Sandbox view models
    if (input.isDemoSandbox && sourceType === "REAL_AGENT") {
      issues.push({
        code: "DEMO_REAL_RECORD_FILTERED",
        recordId: id,
        message: `Filtered REAL_AGENT anomaly "${id}" out of Demo Sandbox view model.`,
      });
      continue;
    }

    if (!isFiniteScore(raw.anomaly_score)) {
      issues.push({
        code: "INVALID_ANOMALY_SCORE",
        recordId: id,
        message: `Rejected anomaly "${id}" with invalid anomaly_score (${String(raw.anomaly_score)}).`,
      });
      continue;
    }

    const detectedAtMs = parseTimestampMs(raw.detected_at);
    if (detectedAtMs === null) {
      issues.push({
        code: "INVALID_TIMESTAMP",
        recordId: id,
        message: `Rejected anomaly "${id}" with invalid detected_at timestamp.`,
      });
      continue;
    }

    const rawSeverity = typeof raw.severity === "string" ? raw.severity : "";
    const isKnownSeverity = VALID_SEVERITIES.has(rawSeverity);
    const severity: NormalizedSeverity = isKnownSeverity ? (rawSeverity as SeverityLevel) : "UNKNOWN";
    if (!isKnownSeverity) {
      issues.push({
        code: "UNKNOWN_SEVERITY",
        recordId: id,
        message: `Anomaly "${id}" carried unknown severity "${rawSeverity}"; retained as UNKNOWN (never marked healthy).`,
      });
    }

    const rawStatus = typeof raw.status === "string" ? raw.status : "";
    const isKnownStatus = VALID_STATUSES.has(rawStatus);
    const status: NormalizedWorkflowStatus = isKnownStatus
      ? (rawStatus as WorkflowStatus)
      : "UNKNOWN";
    if (!isKnownStatus) {
      issues.push({
        code: "UNKNOWN_WORKFLOW_STATUS",
        recordId: id,
        message: `Anomaly "${id}" carried unknown workflow status "${rawStatus}".`,
      });
    }

    const rawMethod = typeof raw.detector_method === "string" ? raw.detector_method : "";
    const isKnownMethod = VALID_METHODS.has(rawMethod);
    const detectorMethod: NormalizedDetectorMethod = isKnownMethod
      ? (rawMethod as DetectorMethod)
      : "UNSUPPORTED";
    if (!isKnownMethod) {
      issues.push({
        code: "UNSUPPORTED_DETECTOR_METHOD",
        recordId: id,
        message: `Anomaly "${id}" carried unsupported detector_method "${rawMethod}".`,
      });
    }

    const isActive = DETECT_ACTIVE_STATUSES.has(status);
    const isResolved = DETECT_RESOLVED_STATUSES.has(status);
    const isUnknownStatus = status === "UNKNOWN";
    const severityVisual = DETECT_SEVERITY_VISUALS[severity];

    // Active (and unverified unknown-status) anomalies sit on their canonical ADR-044 severity ring;
    // only explicitly resolved/dismissed rows collapse to the Outer Horizon (5.25u) floor disc.
    const ringRadius = !isResolved ? severityVisual.ringRadius : DETECT_SEVERITY_RADII.LOW;
    const pillarHeight = !isResolved
      ? Number(
          Math.min(
            DETECT_PILLAR_HEIGHT.activeMax,
            DETECT_PILLAR_HEIGHT.activeMin + raw.anomaly_score * DETECT_PILLAR_HEIGHT.activeSpan,
          ).toFixed(4),
        )
      : DETECT_PILLAR_HEIGHT.resolvedFloorDisc;

    const matchingDetail =
      input.selectedAnomalyDetail && input.selectedAnomalyDetail.id === id
        ? parseAnomalyDetailEvidence(input.selectedAnomalyDetail, id, sourceType, issues)
        : null;

    const rawAnomalyType =
      typeof raw.anomaly_type === "string" && raw.anomaly_type.trim()
        ? raw.anomaly_type.trim()
        : "UNCLASSIFIED_ANOMALY";

    const normalized: NormalizedDetectAnomaly = Object.freeze({
      id,
      sourceType,
      sessionId,
      deviceId,
      deviceLabel:
        typeof raw.device_label === "string" && raw.device_label.trim()
          ? raw.device_label.trim()
          : deviceId.slice(0, 8),
      incidentId:
        typeof raw.incident_id === "string" && raw.incident_id.trim() ? raw.incident_id.trim() : null,
      anomalyType: rawAnomalyType,
      anomalyTypeLabel: formatAnomalyTypeLabel(rawAnomalyType),
      rawSeverity,
      severity,
      isUnknownSeverity: !isKnownSeverity,
      severityRank: severityVisual.priorityRank,
      rawStatus,
      status,
      isActive,
      isResolved,
      isUnknownStatus,
      rawDetectorMethod: rawMethod,
      detectorMethod,
      isUnsupportedDetectorMethod: !isKnownMethod,
      anomalyScore: raw.anomaly_score,
      isScoreUncalibrated: true,
      detectedAt: raw.detected_at,
      detectedAtMs,
      ringRadius,
      pillarHeight,
      detailState: matchingDetail ? "loaded" : "not_loaded",
      detailEvidence: matchingDetail,
    });

    const existing = dedupMap.get(id);
    if (existing) {
      issues.push({
        code: "DUPLICATE_ANOMALY_ID",
        recordId: id,
        message: `Deduplicated duplicate anomaly id "${id}" deterministically.`,
      });
      const replaceExisting =
        normalized.detectedAtMs > existing.detectedAtMs ||
        (normalized.detectedAtMs === existing.detectedAtMs &&
          (normalized.severityRank > existing.severityRank ||
            (normalized.severityRank === existing.severityRank &&
              normalized.anomalyScore > existing.anomalyScore)));
      if (replaceExisting) {
        dedupMap.set(id, normalized);
      }
    } else {
      dedupMap.set(id, normalized);
    }
  }

  // Also validate selectedAnomalyDetail if it didn't match any row in the list
  if (
    input.selectedAnomalyDetail &&
    selectedAnomalyId &&
    input.selectedAnomalyDetail.id !== selectedAnomalyId
  ) {
    issues.push({
      code: "DETAIL_ID_OR_PROVENANCE_MISMATCH",
      recordId: input.selectedAnomalyDetail.id,
      message: `Loaded detail "${input.selectedAnomalyDetail.id}" did not match selected anomaly "${selectedAnomalyId}".`,
    });
  }

  // Complete preserved collection sorted canonically newest-first (matches backend detected_at DESC)
  const allNormalizedAnomalies = Array.from(dedupMap.values()).sort((a, b) => {
    if (b.detectedAtMs !== a.detectedAtMs) return b.detectedAtMs - a.detectedAtMs;
    return a.id.localeCompare(b.id);
  });

  // Step 2: Deterministic spatial prioritization & viewport cap (24 desktop/tablet, 12 mobile)
  const prioritized = [...allNormalizedAnomalies].sort((a, b) =>
    compareDetectAnomaliesForSpatialPriority(a, b, selectedAnomalyId),
  );
  const capped = prioritized.slice(0, limits.maxSpatialAnomalies);

  // Assign deterministic per-device cluster micro-slots
  const deviceCounts = new Map<string, number>();
  for (const a of capped) {
    const k = `${a.sourceType}:${a.deviceId}`;
    deviceCounts.set(k, (deviceCounts.get(k) ?? 0) + 1);
  }
  const deviceCursors = new Map<string, number>();

  const spatialAnomalies: SpatialAnomalyClusterItem[] = capped.map((anomaly, priorityIndex) => {
    const clusterKey = `${anomaly.sourceType}:${anomaly.deviceId}`;
    const slotWithinDevice = deviceCursors.get(clusterKey) ?? 0;
    deviceCursors.set(clusterKey, slotWithinDevice + 1);
    return Object.freeze({
      anomaly,
      clusterKey,
      priorityIndex,
      slotWithinDevice,
      deviceAnomalyCount: deviceCounts.get(clusterKey) ?? 1,
      isSelected: anomaly.id === selectedAnomalyId,
    });
  });

  // Step 3: Build provenance-disjoint hemispheres
  const buildHemisphere = (
    sourceType: DataSourceType,
    isLockedInDemo: boolean,
    rawDevices: readonly DeviceResponse[],
    series: TelemetrySeriesResponse | null | undefined,
    simNetwork: NetworkDetailResponse | null | undefined,
  ): DetectHemisphereVM => {
    if (isLockedInDemo) {
      return Object.freeze({
        sourceType,
        isLockedInDemo: true,
        devices: [],
        allAnomalies: [],
        spatialAnomalies: [],
        openAnomalyCount: 0,
        criticalHighCount: 0,
        signalRibbonPoints: [],
        hasTelemetrySeries: false,
        windowTelemetrySampleCount: 0,
        conduits: [],
        realProbeBoundaries: [],
      });
    }

    const hemiAll = allNormalizedAnomalies.filter((a) => a.sourceType === sourceType);
    const hemiSpatial = spatialAnomalies.filter((item) => item.anomaly.sourceType === sourceType);

    const deviceLookup = new Map<string, DeviceResponse>();
    for (const d of rawDevices) {
      if (d.source_type !== sourceType) continue;
      deviceLookup.set(d.id, d);
    }

    const gatewayDeviceIds = new Set<string>();
    if (sourceType === "SIMULATED_ENGINE" && simNetwork) {
      for (const n of simNetwork.nodes) {
        if (n.is_gateway && n.device_id) {
          gatewayDeviceIds.add(n.device_id);
        }
      }
    }

    // Collect every device referenced by spatial anomalies + monitored devices (deterministically sorted) up to hemisphere cap
    const deviceIds = new Set<string>();
    for (const item of hemiSpatial) {
      deviceIds.add(item.anomaly.deviceId);
    }
    const sortedRawDevices = [...rawDevices]
      .filter((d) => d.source_type === sourceType)
      .sort((a, b) => a.id.localeCompare(b.id));
    for (const d of sortedRawDevices) {
      if (deviceIds.size >= limits.maxDevicesPerHemisphere) break;
      deviceIds.add(d.id);
    }

    const devices: DetectDeviceVM[] = Array.from(deviceIds)
      .sort((a, b) => a.localeCompare(b))
      .map((deviceId) => {
        const devRecord = deviceLookup.get(deviceId);
        const devAnoms = hemiAll.filter((a) => a.deviceId === deviceId);
        const activeDevAnoms = devAnoms.filter((a) => a.isActive);
        const unresolvedDevAnoms = devAnoms.filter((a) => !a.isResolved);

        let highestSeverity: NormalizedSeverity | "HEALTHY" = "HEALTHY";
        let highestActiveRingRadius = DETECT_SEVERITY_RADII.HEALTHY;
        let peakRank = -1;

        for (const a of unresolvedDevAnoms) {
          if (a.severityRank > peakRank) {
            peakRank = a.severityRank;
            highestSeverity = a.severity;
            highestActiveRingRadius = a.ringRadius;
          }
        }

        let peakScore: number | null = null;
        for (const a of devAnoms) {
          if (peakScore === null || a.anomalyScore > peakScore) {
            peakScore = a.anomalyScore;
          }
        }

        const label =
          devRecord?.name ??
          devAnoms[0]?.deviceLabel ??
          deviceId.slice(0, 8);

        return Object.freeze({
          entityKey: `device:${sourceType}:${deviceId}`,
          deviceId,
          sourceType,
          label,
          primaryIp: devRecord?.primary_ip ?? null,
          deviceStatus: devRecord?.status ?? (activeDevAnoms.length > 0 ? "DEGRADED" : "UNKNOWN"),
          hardwareAssetId: resolveDetectHardwareAsset(sourceType, devRecord),
          highestSeverity,
          highestActiveRingRadius,
          openAnomalyCount: activeDevAnoms.length,
          totalAnomalyCount: devAnoms.length,
          peakAnomalyScore: peakScore,
          isGateway:
            gatewayDeviceIds.has(deviceId) ||
            devRecord?.device_type === "ROUTER" ||
            (sourceType === "REAL_AGENT" && devRecord?.device_type === "HOST"),
          isSelected: selectedDeviceId === deviceId,
        });
      });

    const ribbonPoints = buildSignalRibbonPoints(series, sourceType, limits.ribbonSegments);
    const openAnomalyCount = hemiAll.filter((a) => a.isActive).length;
    const criticalHighCount = hemiAll.filter(
      (a) => a.isActive && (a.severity === "CRITICAL" || a.severity === "HIGH"),
    ).length;

    const visibleDeviceIdSet = new Set(devices.map((d) => d.deviceId));
    const conduits =
      sourceType === "SIMULATED_ENGINE" ? buildSimConduits(simNetwork, visibleDeviceIdSet) : [];
    const realProbeBoundaries =
      sourceType === "REAL_AGENT"
        ? buildRealProbeBoundaries(false, devices.length > 0 || hemiAll.length > 0)
        : [];

    return Object.freeze({
      sourceType,
      isLockedInDemo: false,
      devices,
      allAnomalies: hemiAll,
      spatialAnomalies: hemiSpatial,
      openAnomalyCount,
      criticalHighCount,
      signalRibbonPoints: ribbonPoints,
      hasTelemetrySeries: ribbonPoints.length > 0,
      windowTelemetrySampleCount:
        series && series.source_type === sourceType && Number.isFinite(series.total)
          ? Math.max(0, series.total)
          : 0,
      conduits,
      realProbeBoundaries,
    });
  };

  const realHemisphere = buildHemisphere(
    "REAL_AGENT",
    input.isDemoSandbox,
    input.isDemoSandbox ? [] : (input.realDevices ?? []),
    input.isDemoSandbox ? null : input.realTelemetrySeries,
    null,
  );

  const simulatedHemisphere = buildHemisphere(
    "SIMULATED_ENGINE",
    false,
    input.simulatedDevices ?? [],
    input.simulatedTelemetrySeries,
    input.simulatedNetwork,
  );

  // Step 4: Detector Tier Rollup (Tier A / B / C)
  const tierMethods: readonly DetectorMethod[] = [
    "RULE_THRESHOLD",
    "ZSCORE_FALLBACK",
    "ISOLATION_FOREST",
  ];
  const detectorTierSummaries: DetectorTierSummaryVM[] = tierMethods.map((method) => {
    const meta = DETECT_METHOD_VISUALS[method];
    const matching = allNormalizedAnomalies.filter((a) => a.detectorMethod === method);
    const openCount = matching.filter((a) => a.isActive).length;
    return Object.freeze({
      method,
      label: meta.label,
      shortLabel: meta.shortLabel,
      anomalyCount: matching.length,
      openCount,
      isObservedActive: matching.length > 0,
      minSamplesLabel: meta.minSamplesLabel,
    });
  });

  const selectedAnomaly = selectedAnomalyId
    ? (allNormalizedAnomalies.find((a) => a.id === selectedAnomalyId) ?? null)
    : null;

  const correlatedPeerAnomalyIds =
    selectedAnomaly && selectedAnomaly.incidentId
      ? allNormalizedAnomalies
          .filter(
            (a) =>
              a.id !== selectedAnomaly.id &&
              a.sourceType === selectedAnomaly.sourceType &&
              a.incidentId === selectedAnomaly.incidentId,
          )
          .map((a) => a.id)
      : [];

  const isStale = Boolean(input.isStale);
  const freshnessState: "empty" | "stale" | "live" = isStale
    ? "stale"
    : allNormalizedAnomalies.length === 0
      ? "empty"
      : "live";

  return Object.freeze({
    viewportTier: input.viewportTier,
    maxSpatialAnomalies: limits.maxSpatialAnomalies,
    isDemoSandbox: input.isDemoSandbox,
    sourceFilter: effectiveSourceFilter,
    realHemisphere,
    simulatedHemisphere,
    allNormalizedAnomalies,
    spatialAnomalies,
    overflowAnomalyCount: Math.max(0, allNormalizedAnomalies.length - spatialAnomalies.length),
    totalOpenAnomalies: realHemisphere.openAnomalyCount + simulatedHemisphere.openAnomalyCount,
    totalCriticalHighOpen: realHemisphere.criticalHighCount + simulatedHemisphere.criticalHighCount,
    activeDetectorTierCount: detectorTierSummaries.filter((t) => t.isObservedActive).length,
    detectorTierSummaries,
    coldStartGuardSamples: DETECT_ENGINE_THRESHOLDS.coldStartMinSamples,
    selectedAnomaly,
    correlatedPeerAnomalyIds,
    integrityIssues: Object.freeze(issues),
    freshnessState,
    isStale,
    lastSyncAt: input.lastSyncAt ?? null,
  });
}

/**
 * Pure page-scoped client search & sorting helper (honestly scoped to the loaded server page).
 */
export function filterAndSortDetectPageAnomalies(
  anomalies: readonly NormalizedDetectAnomaly[],
  search: string,
  sortKey: DetectPageSortKey,
): readonly NormalizedDetectAnomaly[] {
  const q = search.trim().toLowerCase();
  const filtered = q
    ? anomalies.filter(
        (a) =>
          a.anomalyType.toLowerCase().includes(q) ||
          a.anomalyTypeLabel.toLowerCase().includes(q) ||
          a.deviceLabel.toLowerCase().includes(q) ||
          a.deviceId.toLowerCase().includes(q) ||
          a.rawDetectorMethod.toLowerCase().includes(q),
      )
    : [...anomalies];

  filtered.sort((a, b) => {
    switch (sortKey) {
      case "score_desc":
        if (b.anomalyScore !== a.anomalyScore) return b.anomalyScore - a.anomalyScore;
        return b.detectedAtMs - a.detectedAtMs || a.id.localeCompare(b.id);
      case "severity_desc":
        if (b.severityRank !== a.severityRank) return b.severityRank - a.severityRank;
        if (b.anomalyScore !== a.anomalyScore) return b.anomalyScore - a.anomalyScore;
        return b.detectedAtMs - a.detectedAtMs || a.id.localeCompare(b.id);
      case "device_asc": {
        const cmp = a.deviceLabel.localeCompare(b.deviceLabel);
        if (cmp !== 0) return cmp;
        return b.detectedAtMs - a.detectedAtMs || a.id.localeCompare(b.id);
      }
      case "detected_desc":
      default:
        if (b.detectedAtMs !== a.detectedAtMs) return b.detectedAtMs - a.detectedAtMs;
        return a.id.localeCompare(b.id);
    }
  });

  return filtered;
}

// ============================================================================
// 6. Explicit Provenance & Session Selection / Validation Contract (Doc 05 §4)
// ============================================================================

export interface ResolvedDetectSession {
  readonly sessionId: string;
  readonly sourceType: DataSourceType;
  readonly isDemoSandbox: boolean;
  readonly status: "RUNNING" | "PAUSED" | "STOPPED" | "OBSERVED";
  readonly lastActivityAt: string | null;
  readonly lastActivityMs: number;
  readonly discoveryOrigin: "sim_sessions_api" | "real_telemetry_series" | "anomalies_list";
}

export interface AccessibleDetectSessions {
  readonly realSessions: readonly ResolvedDetectSession[];
  readonly simulatedSessions: readonly ResolvedDetectSession[];
  readonly defaultRealSession: ResolvedDetectSession | null;
  readonly defaultSimulatedSession: ResolvedDetectSession | null;
}

export interface DiscoverDetectSessionsInput {
  readonly auth: AuthSessionResponse | null | undefined;
  readonly simSessions?: readonly SessionSummaryResponse[];
  readonly realTelemetrySeries?: TelemetrySeriesResponse | null;
  readonly anomalies?: readonly AnomalySummaryResponse[];
  readonly nowMs?: number;
}

const SIM_STATUS_RANK: Readonly<Record<string, number>> = Object.freeze({
  RUNNING: 3,
  PAUSED: 2,
  STOPPED: 1,
  OBSERVED: 0,
});

function sortSessionsDeterministically(a: ResolvedDetectSession, b: ResolvedDetectSession): number {
  const rankDiff = (SIM_STATUS_RANK[b.status] ?? 0) - (SIM_STATUS_RANK[a.status] ?? 0);
  if (rankDiff !== 0) return rankDiff;
  if (b.lastActivityMs !== a.lastActivityMs) return b.lastActivityMs - a.lastActivityMs;
  return a.sessionId.localeCompare(b.sessionId);
}

export function isAuthSessionExpired(
  auth: AuthSessionResponse | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!auth) return true;
  const expMs = parseTimestampMs(auth.expires_at);
  if (expMs === null) return true;
  return expMs <= nowMs;
}

/**
 * Discovers verified, provenance-disjoint session candidates strictly from committed APIs:
 *  - Demo Sandbox: ONLY `SIMULATED_ENGINE` with `is_demo_sandbox === true` (zero REAL_AGENT).
 *  - Operator: `REAL_AGENT` from verified `TelemetrySeriesPoint.session_id` + `item.source_type`
 *    (fallback `REAL_AGENT` anomalies); `SIMULATED_ENGINE` from `listSimSessions` excluding Demo
 *    sessions (fallback actor-scoped `SIMULATED_ENGINE` anomalies — NEVER unscoped telemetry).
 *  - Admin: Verified `REAL_AGENT` and `SIMULATED_ENGINE` sessions separated by provenance.
 */
export function discoverAccessibleDetectSessions(
  input: DiscoverDetectSessionsInput,
): AccessibleDetectSessions {
  const auth = input.auth;
  const nowMs = input.nowMs ?? Date.now();
  if (!auth || isAuthSessionExpired(auth, nowMs)) {
    return Object.freeze({
      realSessions: [],
      simulatedSessions: [],
      defaultRealSession: null,
      defaultSimulatedSession: null,
    });
  }

  const isDemo = auth.session_mode === "DEMO_SANDBOX";
  const isAdmin = auth.role === "admin";
  const canAccessReal = !isDemo && auth.permissions.can_access_real_agents;

  const realMap = new Map<string, ResolvedDetectSession>();
  const simMap = new Map<string, ResolvedDetectSession>();

  // 1. SIMULATED_ENGINE sessions from committed GET /api/v1/simulations/sessions
  for (const s of input.simSessions ?? []) {
    if (s.source_type !== "SIMULATED_ENGINE") continue;
    if (!isValidUuid(s.session_id)) continue;
    if (isDemo && !s.is_demo_sandbox) continue;
    if (!isDemo && !isAdmin && s.is_demo_sandbox) continue;

    const actMs = parseTimestampMs(s.last_activity_at) ?? parseTimestampMs(s.started_at) ?? 0;
    const candidate: ResolvedDetectSession = Object.freeze({
      sessionId: s.session_id,
      sourceType: "SIMULATED_ENGINE",
      isDemoSandbox: Boolean(s.is_demo_sandbox),
      status: s.status,
      lastActivityAt: s.last_activity_at ?? s.started_at ?? null,
      lastActivityMs: actMs,
      discoveryOrigin: "sim_sessions_api",
    });
    const prev = simMap.get(s.session_id);
    if (!prev || candidate.lastActivityMs > prev.lastActivityMs) {
      simMap.set(s.session_id, candidate);
    }
  }

  // 2. REAL_AGENT sessions strictly from verified TelemetrySeriesPoint.session_id + source_type
  if (
    canAccessReal &&
    input.realTelemetrySeries &&
    input.realTelemetrySeries.source_type === "REAL_AGENT"
  ) {
    for (const pt of input.realTelemetrySeries.items as readonly TelemetrySeriesPoint[]) {
      if (pt.source_type !== "REAL_AGENT") continue;
      if (!isValidUuid(pt.session_id)) continue;
      const recMs = parseTimestampMs(pt.recorded_at) ?? 0;
      const prev = realMap.get(pt.session_id);
      if (!prev || recMs > prev.lastActivityMs) {
        realMap.set(
          pt.session_id,
          Object.freeze({
            sessionId: pt.session_id,
            sourceType: "REAL_AGENT",
            isDemoSandbox: false,
            status: "OBSERVED",
            lastActivityAt: pt.recorded_at,
            lastActivityMs: recMs,
            discoveryOrigin: "real_telemetry_series",
          }),
        );
      }
    }
  }

  // 3. Secondary fallback from actor-scoped GET /api/v1/diagnostics/anomalies
  for (const row of input.anomalies ?? []) {
    if (!isValidUuid(row.session_id)) continue;
    const detMs = parseTimestampMs(row.detected_at) ?? 0;

    if (row.source_type === "REAL_AGENT") {
      if (!canAccessReal) continue;
      if (!realMap.has(row.session_id)) {
        realMap.set(
          row.session_id,
          Object.freeze({
            sessionId: row.session_id,
            sourceType: "REAL_AGENT",
            isDemoSandbox: false,
            status: "OBSERVED",
            lastActivityAt: row.detected_at,
            lastActivityMs: detMs,
            discoveryOrigin: "anomalies_list",
          }),
        );
      }
    } else if (row.source_type === "SIMULATED_ENGINE") {
      if (!simMap.has(row.session_id)) {
        simMap.set(
          row.session_id,
          Object.freeze({
            sessionId: row.session_id,
            sourceType: "SIMULATED_ENGINE",
            isDemoSandbox: isDemo,
            status: "OBSERVED",
            lastActivityAt: row.detected_at,
            lastActivityMs: detMs,
            discoveryOrigin: "anomalies_list",
          }),
        );
      }
    }
  }

  const realSessions = Array.from(realMap.values()).sort(sortSessionsDeterministically);
  const simulatedSessions = Array.from(simMap.values()).sort(sortSessionsDeterministically);

  return Object.freeze({
    realSessions,
    simulatedSessions,
    defaultRealSession: realSessions[0] ?? null,
    defaultSimulatedSession: simulatedSessions[0] ?? null,
  });
}

export type SessionValidationErrorCode =
  | "UNAUTHENTICATED"
  | "AUTH_SESSION_EXPIRED"
  | "DEMO_REAL_FORBIDDEN"
  | "MISSING_SESSION_ID"
  | "MALFORMED_SESSION_ID"
  | "SESSION_NOT_ACCESSIBLE"
  | "PROVENANCE_MISMATCH";

export type SessionValidationResult =
  | { readonly valid: true; readonly session: ResolvedDetectSession }
  | {
      readonly valid: false;
      readonly code: SessionValidationErrorCode;
      readonly message: string;
    };

export interface ValidateDetectSessionInput {
  readonly auth: AuthSessionResponse | null | undefined;
  readonly accessible: AccessibleDetectSessions;
  readonly requestedSessionId: string | null | undefined;
  /** Expected provenance from the active filter or triggering row. */
  readonly expectedSource: DetectSourceFilter;
  readonly nowMs?: number;
}

/**
 * Safety & UX validation gate before dispatching `POST /api/v1/diagnostics/detect` or
 * `POST /api/v1/diagnostics/analyze`. Backend authorization remains authoritative.
 * Never assumes a session is accessible merely because an identifier string exists.
 */
export function validateDetectSessionAction(
  input: ValidateDetectSessionInput,
): SessionValidationResult {
  const { auth, accessible, requestedSessionId, expectedSource } = input;
  const nowMs = input.nowMs ?? Date.now();

  if (!auth) {
    return {
      valid: false,
      code: "UNAUTHENTICATED",
      message: "Sign in or start a Demo Sandbox session before running diagnostics.",
    };
  }

  if (isAuthSessionExpired(auth, nowMs)) {
    return {
      valid: false,
      code: "AUTH_SESSION_EXPIRED",
      message: "Your NetPhantom session has expired. Please sign in again.",
    };
  }

  const isDemo = auth.session_mode === "DEMO_SANDBOX";
  const isAdmin = auth.role === "admin";
  if (isDemo && expectedSource === "REAL_AGENT") {
    return {
      valid: false,
      code: "DEMO_REAL_FORBIDDEN",
      message: "Demo Sandbox viewers cannot access or scan REAL_AGENT monitoring sessions.",
    };
  }
  if (!isDemo && expectedSource === "REAL_AGENT" && !auth.permissions.can_access_real_agents) {
    return {
      valid: false,
      code: "SESSION_NOT_ACCESSIBLE",
      message: "Your account does not have permission to access REAL_AGENT monitoring sessions.",
    };
  }

  if (typeof requestedSessionId !== "string" || !requestedSessionId.trim()) {
    return {
      valid: false,
      code: "MISSING_SESSION_ID",
      message: "No monitoring session is currently selected for detection.",
    };
  }

  const normalizedId = requestedSessionId.trim();
  if (!isValidUuid(normalizedId)) {
    return {
      valid: false,
      code: "MALFORMED_SESSION_ID",
      message: `Session identifier "${normalizedId}" is not a valid UUID.`,
    };
  }

  const realMatch = accessible.realSessions.find((s) => s.sessionId === normalizedId);
  const simMatch = accessible.simulatedSessions.find((s) => s.sessionId === normalizedId);
  const matched = realMatch ?? simMatch ?? null;

  if (!matched) {
    return {
      valid: false,
      code: "SESSION_NOT_ACCESSIBLE",
      message:
        "Selected session was not found among your accessible sessions or has expired.",
    };
  }

  if (isDemo && (matched.sourceType !== "SIMULATED_ENGINE" || !matched.isDemoSandbox)) {
    return {
      valid: false,
      code: "DEMO_REAL_FORBIDDEN",
      message: "Demo Sandbox viewers may only scan their own Demo Sandbox simulated session.",
    };
  }

  if (!isDemo && !isAdmin && matched.isDemoSandbox) {
    return {
      valid: false,
      code: "SESSION_NOT_ACCESSIBLE",
      message: "Operators cannot target Demo Sandbox sessions.",
    };
  }

  if (matched.sourceType === "REAL_AGENT" && !auth.permissions.can_access_real_agents) {
    return {
      valid: false,
      code: "SESSION_NOT_ACCESSIBLE",
      message: "Your account does not have permission to scan REAL_AGENT sessions.",
    };
  }

  if (matched.sourceType === "SIMULATED_ENGINE" && !auth.permissions.can_run_simulations) {
    return {
      valid: false,
      code: "SESSION_NOT_ACCESSIBLE",
      message: "Your account does not have permission to scan SIMULATED_ENGINE sessions.",
    };
  }

  if (expectedSource !== "ALL" && matched.sourceType !== expectedSource) {
    return {
      valid: false,
      code: "PROVENANCE_MISMATCH",
      message: `Session provenance (${matched.sourceType}) does not match active source filter (${expectedSource}).`,
    };
  }

  return { valid: true, session: matched };
}

export interface SourceSwitchState {
  readonly sourceFilter: DetectSourceFilter;
  readonly selectedSessionId: string | null;
  readonly selectedSessionSource: DataSourceType | null;
  readonly selectedDeviceId: string | null;
  readonly selectedDeviceSource: DataSourceType | null;
  readonly selection: DetectSelection;
  readonly page: number;
}

export interface SourceSwitchResult {
  readonly sourceFilter: DetectSourceFilter;
  readonly selectedSessionId: string | null;
  readonly selectedDeviceId: string | null;
  readonly selection: DetectSelection;
  readonly page: 1;
  readonly clearedIncompatibleSelection: boolean;
  readonly clearedIncompatibleSession: boolean;
  readonly shouldClearScanFeedback: true;
}

/**
 * Pure state transition when switching provenance filter (ALL / REAL_AGENT / SIMULATED_ENGINE).
 * Enforces Demo Sandbox lock and clears any cross-provenance session, device, or anomaly selection.
 */
export function reconcileDetectSourceSwitch(
  current: SourceSwitchState,
  nextRequestedSource: DetectSourceFilter,
  isDemoSandbox: boolean,
): SourceSwitchResult {
  const nextSource: DetectSourceFilter = isDemoSandbox ? "SIMULATED_ENGINE" : nextRequestedSource;

  const sessionCompatible =
    current.selectedSessionId !== null &&
    (nextSource === "ALL" || current.selectedSessionSource === nextSource);

  const deviceCompatible =
    current.selectedDeviceId !== null &&
    (nextSource === "ALL" || current.selectedDeviceSource === nextSource);

  const selectionCompatible =
    current.selection.kind === "none" ||
    current.selection.kind === "detector_tier" ||
    nextSource === "ALL" ||
    current.selection.source === nextSource;

  return {
    sourceFilter: nextSource,
    selectedSessionId: sessionCompatible ? current.selectedSessionId : null,
    selectedDeviceId: deviceCompatible ? current.selectedDeviceId : null,
    selection: selectionCompatible ? current.selection : { kind: "none" },
    page: 1,
    clearedIncompatibleSelection: current.selection.kind !== "none" && !selectionCompatible,
    clearedIncompatibleSession: current.selectedSessionId !== null && !sessionCompatible,
    shouldClearScanFeedback: true,
  };
}

export interface ClassifiedDetectError {
  readonly kind:
    | "auth_expired"
    | "forbidden"
    | "not_found"
    | "rate_limited"
    | "server_error"
    | "network_error"
    | "client_error";
  readonly status: number;
  readonly message: string;
  readonly requestId: string | null;
  readonly retryable: boolean;
  readonly shouldRedirectToLogin: boolean;
  readonly shouldClearSessionSelection: boolean;
}

export function classifyDetectApiError(params: {
  readonly status: number;
  readonly message?: string | null;
  readonly requestId?: string | null;
}): ClassifiedDetectError {
  const requestId = params.requestId ?? null;
  if (params.status === 401) {
    return {
      kind: "auth_expired",
      status: 401,
      message: "Your session has expired (401). Please sign in again.",
      requestId,
      retryable: false,
      shouldRedirectToLogin: true,
      shouldClearSessionSelection: true,
    };
  }
  if (params.status === 403) {
    return {
      kind: "forbidden",
      status: 403,
      message: "Access denied (403): insufficient permissions for this provenance or session scope.",
      requestId,
      retryable: false,
      shouldRedirectToLogin: false,
      shouldClearSessionSelection: true,
    };
  }
  if (params.status === 404) {
    return {
      kind: "not_found",
      status: 404,
      message: "Requested anomaly or monitoring session is no longer available (404).",
      requestId,
      retryable: false,
      shouldRedirectToLogin: false,
      shouldClearSessionSelection: true,
    };
  }
  if (params.status === 429) {
    return {
      kind: "rate_limited",
      status: 429,
      message: "Rate limit exceeded (429): please wait briefly before running another scan.",
      requestId,
      retryable: true,
      shouldRedirectToLogin: false,
      shouldClearSessionSelection: false,
    };
  }
  if (params.status >= 500) {
    return {
      kind: "server_error",
      status: params.status,
      message: `Server error (${params.status}): diagnostics service temporarily unavailable.`,
      requestId,
      retryable: true,
      shouldRedirectToLogin: false,
      shouldClearSessionSelection: false,
    };
  }
  if (params.status === 0) {
    return {
      kind: "network_error",
      status: 0,
      message: "Unable to reach the diagnostics service. Verify connectivity and retry.",
      requestId,
      retryable: true,
      shouldRedirectToLogin: false,
      shouldClearSessionSelection: false,
    };
  }
  return {
    kind: "client_error",
    status: params.status,
    message: params.message?.trim() || `Diagnostics request failed (${params.status}).`,
    requestId,
    retryable: false,
    shouldRedirectToLogin: false,
    shouldClearSessionSelection: false,
  };
}
