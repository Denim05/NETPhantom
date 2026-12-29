import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { ApiError, api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type {
  DataSourceType,
  DetectorMethod,
  SeverityLevel,
  WorkflowStatus,
} from "@/lib/types";
import { AUTH_QUERY_KEY, useAuthSession } from "@/hooks/use-auth";
import { useUiStore } from "@/stores/ui-store";
import { SpatialEnvironmentShell } from "@/components/spatial/SpatialEnvironmentShell";
import {
  DETECT_CAMERA_PRESETS,
  getDetectSelectionEntityKey,
  resolveDetectKeyboardAction,
  type DetectCameraPresetId,
  type DetectDockState,
  type DetectDockTab,
  type DetectPageSortKey,
  type DetectSelection,
  type DetectSourceFilter,
  type DetectViewportTier,
  type KeyboardTargetSnapshot,
} from "@/components/spatial/detect/detect-presets";
import {
  buildDetectChamberViewModel,
  classifyDetectApiError,
  discoverAccessibleDetectSessions,
  filterAndSortDetectPageAnomalies,
  isValidUuid,
  reconcileDetectSourceSwitch,
  validateDetectSessionAction,
  type ClassifiedDetectError,
  type NormalizedDetectAnomaly,
  type ResolvedDetectSession,
} from "@/components/spatial/detect/detect-view-model";
import { DetectCss3DStage } from "@/components/spatial/detect/DetectCss3DStage";
import {
  DetectMobileSheetContent,
  DetectPrintSummary,
  DetectSpatialHud,
  type DetectFilterControlsState,
  type DetectScanStatus,
} from "@/components/spatial/detect/DetectSpatialHud";

/**
 * Strictly lazy-loaded 3D Signal Telemetry Chamber scene (ADR-036 / Milestone 6.4.3 Stage D).
 * Imported ONLY when SpatialEnvironmentShell grants global WebGL ownership — zero static
 * Three.js, React Three Fiber, or Drei imports in the main application entry bundle.
 */
const LazyAnomalySignalScene = React.lazy(
  () => import("@/components/spatial/detect/AnomalySignalScene"),
);

// ============================================================================
// Pure URL & DOM Keyboard Guard Helpers (Zero Three.js Imports)
// ============================================================================

const VALID_SEVERITY_PARAMS: ReadonlySet<string> = new Set<SeverityLevel>([
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
]);

const VALID_STATUS_PARAMS: ReadonlySet<string> = new Set<WorkflowStatus>([
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "DISMISSED",
]);

const VALID_METHOD_PARAMS: ReadonlySet<string> = new Set<DetectorMethod>([
  "RULE_THRESHOLD",
  "ZSCORE_FALLBACK",
  "ISOLATION_FOREST",
]);

const MODAL_DIALOG_SELECTOR =
  '[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"]';
const EDITABLE_ANCESTOR_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]';

function hasOpenModalDialog(): boolean {
  if (typeof document === "undefined") return false;
  return document.querySelector(MODAL_DIALOG_SELECTOR) !== null;
}

function getKeyboardTargetSnapshot(target: EventTarget | null): KeyboardTargetSnapshot | null {
  if (!target || typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return null;
  }
  return {
    tagName: target.tagName,
    isContentEditable: target.isContentEditable,
    contentEditableAttr: target.getAttribute("contenteditable"),
    role: target.getAttribute("role"),
    insideEditable: target.closest(EDITABLE_ANCESTOR_SELECTOR) !== null,
    insideModalDialog: target.closest(MODAL_DIALOG_SELECTOR) !== null,
  };
}

function classifyUnknownDetectError(err: unknown): ClassifiedDetectError {
  if (err instanceof ApiError) {
    return classifyDetectApiError({
      status: err.status,
      message: err.message,
      requestId: err.requestId ?? null,
    });
  }
  if (err instanceof Error) {
    return classifyDetectApiError({ status: 0, message: err.message, requestId: null });
  }
  return classifyDetectApiError({ status: 0, message: null, requestId: null });
}

function parseSourceParam(raw: string | null, isDemo: boolean): DetectSourceFilter {
  if (isDemo) return "SIMULATED_ENGINE";
  if (raw === "REAL_AGENT" || raw === "SIMULATED_ENGINE" || raw === "ALL") {
    return raw;
  }
  return "ALL";
}

function parseSeverityParam(raw: string | null): "ALL" | SeverityLevel {
  return raw && VALID_SEVERITY_PARAMS.has(raw) ? (raw as SeverityLevel) : "ALL";
}

function parseStatusParam(raw: string | null): "ALL" | WorkflowStatus {
  return raw && VALID_STATUS_PARAMS.has(raw) ? (raw as WorkflowStatus) : "ALL";
}

function parseMethodParam(raw: string | null): "ALL" | DetectorMethod {
  return raw && VALID_METHOD_PARAMS.has(raw) ? (raw as DetectorMethod) : "ALL";
}

function computeViewportTier(width: number): DetectViewportTier {
  if (width < 768) return "mobile";
  if (width < 1280) return "tablet";
  return "desktop";
}

function cycleDetectDockState(current: DetectDockState): DetectDockState {
  if (current === "collapsed") return "compact";
  if (current === "compact") return "expanded";
  return "collapsed";
}

// ============================================================================
// Safe CSS Fallback Error Boundary (Stage D §8 — Failed CSS Fallback Transition)
// ============================================================================

class CssFallbackErrorBoundary extends React.Component<
  { children: React.ReactNode; onFallbackError?: () => void },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; onFallbackError?: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onFallbackError?.();
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-testid="detect-css-fallback-error"
          className="flex h-full w-full items-center justify-center p-4"
        >
          <div className="max-w-md rounded-xl border border-[#f59e0b]/45 bg-[#0e1525] p-4 text-center">
            <AlertTriangle
              className="mx-auto h-5 w-5 text-[#fbbf24]"
              aria-hidden="true"
            />
            <p className="mt-2 font-display text-[13px] font-semibold text-[#f1f5f9]">
              Spatial stage visualization unavailable
            </p>
            <p className="mt-1 font-mono-tech text-[11px] text-[#94a3b8]">
              The CSS 3D stage encountered a rendering error. All forensic tables, filters,
              and diagnostic controls remain fully operational in the command dock below.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// PhantomDetectPage — Signal Telemetry Chamber Route (/detect)
// ============================================================================

export function PhantomDetectChamber() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: auth } = useAuthSession();
  const authLoaded = Boolean(auth);
  const isDemo = auth?.session_mode === "DEMO_SANDBOX";
  const canAccessReal = Boolean(auth && !isDemo && auth.permissions.can_access_real_agents);

  const timeWindow = useUiStore((s) => s.timeWindow);
  const setTimeWindow = useUiStore((s) => s.setTimeWindow);
  const timezone = useUiStore((s) => s.timezone);
  const reducedMotionPref = useUiStore((s) => s.reducedMotion);
  const polling = useUiStore((s) => s.polling);

  // Viewport tracking for responsive tiering & short-mobile sheet snap defaults
  const [viewportDims, setViewportDims] = React.useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  }));

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      setViewportDims({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const viewportTier = computeViewportTier(viewportDims.width);
  const isMobileViewport = viewportTier === "mobile";
  const isShortMobileViewport = isMobileViewport && viewportDims.height < 700;

  // Initial URL deep-link extraction (strictly validated; coerced in Demo Sandbox)
  const initialDeepLink = React.useMemo(() => {
    const rawSession = searchParams.get("session");
    const rawDevice = searchParams.get("device");
    const rawAnomaly = searchParams.get("anomaly");
    return {
      source: parseSourceParam(searchParams.get("source"), false),
      severity: parseSeverityParam(searchParams.get("severity")),
      status: parseStatusParam(searchParams.get("status")),
      method: parseMethodParam(searchParams.get("method")),
      deviceId: isValidUuid(rawDevice) ? rawDevice.trim() : null,
      sessionId: isValidUuid(rawSession) ? rawSession.trim() : null,
      anomalyId: isValidUuid(rawAnomaly) ? rawAnomaly.trim() : null,
      hadMalformedSession: Boolean(rawSession && !isValidUuid(rawSession)),
    };
    // Parse initial route mount parameters once; subsequent edits write back cleanly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filter, pagination & provenance state
  const [search, setSearch] = React.useState("");
  const [severity, setSeverity] = React.useState<"ALL" | SeverityLevel>(initialDeepLink.severity);
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | WorkflowStatus>(
    initialDeepLink.status,
  );
  const [detectorMethod, setDetectorMethod] = React.useState<"ALL" | DetectorMethod>(
    initialDeepLink.method,
  );
  const [sourceFilter, setSourceFilter] = React.useState<DetectSourceFilter>(
    initialDeepLink.source,
  );
  const [deviceIdFilter, setDeviceIdFilter] = React.useState<string | null>(
    initialDeepLink.deviceId,
  );
  const [requestedSessionId, setRequestedSessionId] = React.useState<string | null>(
    initialDeepLink.sessionId,
  );
  const [sessionScopeNotice, setSessionScopeNotice] = React.useState<string | null>(
    initialDeepLink.hadMalformedSession
      ? "Requested URL session parameter is not a valid UUID and was ignored."
      : null,
  );
  const [pageSort, setPageSort] = React.useState<DetectPageSortKey>("detected_desc");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  // Spatial Chamber interaction state (shared across 3D scene, CSS 3D fallback, HUD & mobile sheet)
  const [cameraPreset, setCameraPreset] = React.useState<DetectCameraPresetId>("chamber");
  const [cameraResetNonce, setCameraResetNonce] = React.useState(0);
  const [selection, setSelection] = React.useState<DetectSelection>({ kind: "none" });
  const [hoveredEntityKey, setHoveredEntityKey] = React.useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = React.useState(false);
  const [dockState, setDockState] = React.useState<DetectDockState>("compact");
  const [activeDockTab, setActiveDockTab] = React.useState<DetectDockTab>("ledger");
  const [activeMobileSource, setActiveMobileSource] = React.useState<DataSourceType>(
    isDemo ? "SIMULATED_ENGINE" : "REAL_AGENT",
  );
  const [liveAnnouncement, setLiveAnnouncement] = React.useState("");

  // On-demand correlated incident preview & scan/investigate feedback state
  const [requestedIncidentId, setRequestedIncidentId] = React.useState<string | null>(null);
  const [scanStatus, setScanStatus] = React.useState<DetectScanStatus>({ state: "idle" });
  const [investigateError, setInvestigateError] = React.useState<ClassifiedDetectError | null>(
    null,
  );
  const [investigatePendingId, setInvestigatePendingId] = React.useState<string | null>(null);
  const [deepLinkAnomalyId, setDeepLinkAnomalyId] = React.useState<string | null>(
    initialDeepLink.anomalyId,
  );

  // Monotonic epoch & concurrency guards (prevents stale async responses & duplicate scans)
  const sourceEpochRef = React.useRef(0);
  const scanInFlightRef = React.useRef(false);
  const analyzeInFlightRef = React.useRef(false);
  const authExpiredHandledRef = React.useRef(false);
  const lastHandledKeyEventIdRef = React.useRef<string | null>(null);
  // E643-F02: Remember dock state before auto-collapsing when Forensic Inspector opens on desktop/tablet
  const dockBeforeInspectorRef = React.useRef<DetectDockState | null>(null);
  const dockStateRef = React.useRef<DetectDockState>(dockState);
  dockStateRef.current = dockState;

  // Enforce Demo Sandbox provenance lock synchronously and coerce URL ?source=REAL_AGENT
  const effectiveSourceFilter: DetectSourceFilter = isDemo ? "SIMULATED_ENGINE" : sourceFilter;
  const effectiveSourceParam: DataSourceType | undefined = isDemo
    ? "SIMULATED_ENGINE"
    : effectiveSourceFilter === "ALL"
      ? undefined
      : effectiveSourceFilter;
  const effectiveMobileSource: DataSourceType = isDemo ? "SIMULATED_ENGINE" : activeMobileSource;

  React.useEffect(() => {
    if (!isDemo) return;
    if (sourceFilter !== "SIMULATED_ENGINE") {
      setSourceFilter("SIMULATED_ENGINE");
    }
    if (activeMobileSource !== "SIMULATED_ENGINE") {
      setActiveMobileSource("SIMULATED_ENGINE");
    }
    if (searchParams.get("source") === "REAL_AGENT") {
      const next = new URLSearchParams(searchParams);
      next.set("source", "SIMULATED_ENGINE");
      setSearchParams(next, { replace: true });
      setLiveAnnouncement(
        "Demo Sandbox restricts telemetry to Simulated Lab. Switched scope to SIMULATED_ENGINE.",
      );
    }
  }, [isDemo, sourceFilter, activeMobileSource, searchParams, setSearchParams]);

  // =========================================================================
  // VERIFIED COMMITTED API QUERIES (ADR-039 / ADR-047 — ZERO DIRECT fetch())
  // Demo Sandbox issues ZERO REAL_AGENT queries and ZERO getSimSessionState() calls.
  // =========================================================================

  // 1. Read-only SIMULATED_ENGINE sessions (committed GET /api/v1/simulations/sessions)
  const simSessionsQuery = useQuery({
    queryKey: ["sim", "sessions", "detect"],
    queryFn: () => api.listSimSessions({ limit: 20, offset: 0 }),
    enabled: authLoaded && (isDemo || effectiveSourceFilter !== "REAL_AGENT"),
    staleTime: 15_000,
    retry: false,
  });

  // 2. Read-only REAL_AGENT telemetry series (STRICTLY disabled in Demo Sandbox)
  const realSeriesQuery = useQuery({
    queryKey: [
      "telemetry",
      "series",
      "REAL_AGENT",
      "detect",
      timeWindow,
      effectiveSourceFilter === "REAL_AGENT" ? (deviceIdFilter ?? "") : "",
    ],
    queryFn: ({ signal }) =>
      api.getTelemetrySeries(
        {
          source_type: "REAL_AGENT",
          window: timeWindow,
          device_id:
            effectiveSourceFilter === "REAL_AGENT" && deviceIdFilter
              ? deviceIdFilter
              : undefined,
          limit: 120,
        },
        signal,
      ),
    enabled: canAccessReal && effectiveSourceFilter !== "SIMULATED_ENGINE",
    staleTime: 10_000,
    retry: false,
  });

  // 3. Read-only SIMULATED_ENGINE telemetry series
  const simSeriesQuery = useQuery({
    queryKey: [
      "telemetry",
      "series",
      "SIMULATED_ENGINE",
      "detect",
      timeWindow,
      effectiveSourceFilter === "SIMULATED_ENGINE" ? (deviceIdFilter ?? "") : "",
    ],
    queryFn: ({ signal }) =>
      api.getTelemetrySeries(
        {
          source_type: "SIMULATED_ENGINE",
          window: timeWindow,
          device_id:
            effectiveSourceFilter === "SIMULATED_ENGINE" && deviceIdFilter
              ? deviceIdFilter
              : undefined,
          limit: 120,
        },
        signal,
      ),
    enabled: authLoaded && (isDemo || effectiveSourceFilter !== "REAL_AGENT"),
    staleTime: 10_000,
    retry: false,
  });

  // 4. Read-only device rosters (strictly separated by provenance)
  const realDevicesQuery = useQuery({
    queryKey: ["devices", "REAL_AGENT", "detect"],
    queryFn: () => api.listDevices({ source_type: "REAL_AGENT" }),
    enabled: canAccessReal && effectiveSourceFilter !== "SIMULATED_ENGINE",
    staleTime: 30_000,
    retry: false,
  });

  const simDevicesQuery = useQuery({
    queryKey: ["devices", "SIMULATED_ENGINE", "detect"],
    queryFn: () => api.listDevices({ source_type: "SIMULATED_ENGINE" }),
    enabled: authLoaded && (isDemo || effectiveSourceFilter !== "REAL_AGENT"),
    staleTime: 30_000,
    retry: false,
  });

  // 5. Read-only simulated static network topology for 3D neighbor conduits
  const simNetworksQuery = useQuery({
    queryKey: ["sim", "networks", "detect"],
    queryFn: () => api.listSimNetworks({ limit: 50, offset: 0 }),
    enabled: authLoaded && (isDemo || effectiveSourceFilter !== "REAL_AGENT"),
    staleTime: 60_000,
    retry: false,
  });

  const activeSimNetworkId = React.useMemo(() => {
    const sessions = simSessionsQuery.data?.items ?? [];
    const scopedSessions = isDemo
      ? sessions.filter((s) => s.is_demo_sandbox)
      : auth?.role === "admin"
        ? sessions
        : sessions.filter((s) => !s.is_demo_sandbox);
    const activeSession =
      scopedSessions.find((s) => s.status === "RUNNING") ??
      scopedSessions.find((s) => s.status === "PAUSED") ??
      scopedSessions[0];
    return activeSession?.network_id ?? simNetworksQuery.data?.items?.[0]?.id ?? null;
  }, [simSessionsQuery.data, simNetworksQuery.data, isDemo, auth?.role]);

  const simNetworkDetailQuery = useQuery({
    queryKey: ["sim", "network", activeSimNetworkId, "detect"],
    queryFn: () => api.getSimNetwork(activeSimNetworkId!),
    enabled:
      authLoaded &&
      Boolean(activeSimNetworkId) &&
      (isDemo || effectiveSourceFilter !== "REAL_AGENT"),
    staleTime: 60_000,
    retry: false,
  });

  // Session discovery (pass 1 before anomaly list, plus refined pass 2 with anomaly list below)
  const preliminarySessions = React.useMemo(
    () =>
      discoverAccessibleDetectSessions({
        auth,
        simSessions: simSessionsQuery.data?.items,
        realTelemetrySeries: canAccessReal ? realSeriesQuery.data : null,
      }),
    [auth, simSessionsQuery.data, canAccessReal, realSeriesQuery.data],
  );

  const discoveryPending =
    !authLoaded ||
    (simSessionsQuery.isLoading && (isDemo || effectiveSourceFilter !== "REAL_AGENT")) ||
    (canAccessReal && effectiveSourceFilter !== "SIMULATED_ENGINE" && realSeriesQuery.isLoading);

  // Only forward ?session=<uuid> to listAnomalies when verified accessible (Doc 05 §4.2)
  const verifiedListSessionId = React.useMemo(() => {
    if (!requestedSessionId) return undefined;
    const realMatch = preliminarySessions.realSessions.find(
      (s) => s.sessionId === requestedSessionId,
    );
    const simMatch = preliminarySessions.simulatedSessions.find(
      (s) => s.sessionId === requestedSessionId,
    );
    const matched = realMatch ?? simMatch ?? null;
    if (!matched) return undefined;
    if (effectiveSourceParam && matched.sourceType !== effectiveSourceParam) {
      return undefined;
    }
    if (isDemo && (!matched.isDemoSandbox || matched.sourceType !== "SIMULATED_ENGINE")) {
      return undefined;
    }
    return matched.sessionId;
  }, [requestedSessionId, preliminarySessions, effectiveSourceParam, isDemo]);

  // 6. Primary paginated, server-filtered Anomaly Ledger query (ADR-047: 15s active refetch)
  const anomaliesQuery = useQuery({
    queryKey: [
      "diagnostics",
      "anomalies",
      effectiveSourceParam ?? "ALL",
      verifiedListSessionId ?? "",
      deviceIdFilter ?? "",
      severity,
      statusFilter,
      detectorMethod,
      page,
      pageSize,
    ],
    queryFn: () =>
      api.listAnomalies({
        source_type: effectiveSourceParam,
        session_id: verifiedListSessionId,
        device_id: deviceIdFilter ?? undefined,
        severity: severity === "ALL" ? undefined : severity,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        detector_method: detectorMethod === "ALL" ? undefined : detectorMethod,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
    enabled: authLoaded,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  // Strict provenance guard on loaded anomaly rows (defends against stale cache or malformed scope)
  const scopedRawAnomalies = React.useMemo(() => {
    const raw = anomaliesQuery.data?.items ?? [];
    if (isDemo) {
      return raw.filter((row) => row.source_type === "SIMULATED_ENGINE");
    }
    if (effectiveSourceParam) {
      return raw.filter((row) => row.source_type === effectiveSourceParam);
    }
    return raw;
  }, [anomaliesQuery.data, isDemo, effectiveSourceParam]);

  // Complete accessible session discovery (includes actor-scoped anomaly fallback per Doc 05 §4.1)
  const accessibleSessions = React.useMemo(
    () =>
      discoverAccessibleDetectSessions({
        auth,
        simSessions: simSessionsQuery.data?.items,
        realTelemetrySeries: canAccessReal ? realSeriesQuery.data : null,
        anomalies: scopedRawAnomalies,
      }),
    [auth, simSessionsQuery.data, canAccessReal, realSeriesQuery.data, scopedRawAnomalies],
  );

  // Clear unverified URL ?session= after discovery completes with calm honest notice (Doc 05 §4.2)
  React.useEffect(() => {
    if (!requestedSessionId || discoveryPending || anomaliesQuery.isLoading) return;
    const allKnown = [
      ...accessibleSessions.realSessions,
      ...accessibleSessions.simulatedSessions,
    ];
    const match = allKnown.find((s) => s.sessionId === requestedSessionId);
    const provenanceCompatible =
      match &&
      (!effectiveSourceParam || match.sourceType === effectiveSourceParam) &&
      (!isDemo || (match.isDemoSandbox && match.sourceType === "SIMULATED_ENGINE"));

    if (!provenanceCompatible) {
      setRequestedSessionId(null);
      setSessionScopeNotice(
        "Requested session is unavailable or outside your authorized provenance scope.",
      );
      setLiveAnnouncement(
        "Requested monitoring session is unavailable or outside your authorized scope.",
      );
      if (searchParams.has("session")) {
        const next = new URLSearchParams(searchParams);
        next.delete("session");
        setSearchParams(next, { replace: true });
      }
    }
  }, [
    requestedSessionId,
    discoveryPending,
    anomaliesQuery.isLoading,
    accessibleSessions,
    effectiveSourceParam,
    isDemo,
    searchParams,
    setSearchParams,
  ]);

  // Resolve active session candidate for explicit Run Detection Scan
  const activeScanSession: ResolvedDetectSession | null = React.useMemo(() => {
    const allAllowed: ResolvedDetectSession[] =
      effectiveSourceFilter === "REAL_AGENT"
        ? [...accessibleSessions.realSessions]
        : effectiveSourceFilter === "SIMULATED_ENGINE"
          ? [...accessibleSessions.simulatedSessions]
          : [...accessibleSessions.realSessions, ...accessibleSessions.simulatedSessions];

    if (requestedSessionId) {
      const explicit = allAllowed.find((s) => s.sessionId === requestedSessionId);
      if (explicit) return explicit;
    }

    if (selection.kind === "anomaly") {
      const selectedRow = scopedRawAnomalies.find((r) => r.id === selection.anomalyId);
      if (selectedRow) {
        const matching = allAllowed.find(
          (s) =>
            s.sessionId === selectedRow.session_id && s.sourceType === selectedRow.source_type,
        );
        if (matching) return matching;
      }
    }

    if (effectiveSourceFilter === "REAL_AGENT") {
      return accessibleSessions.defaultRealSession;
    }
    if (effectiveSourceFilter === "SIMULATED_ENGINE") {
      return accessibleSessions.defaultSimulatedSession;
    }
    // Operator ALL mode: pick deterministic active session matching active mobile hemisphere or most recent
    const real = accessibleSessions.defaultRealSession;
    const sim = accessibleSessions.defaultSimulatedSession;
    if (isMobileViewport) {
      return effectiveMobileSource === "REAL_AGENT" ? (real ?? sim) : (sim ?? real);
    }
    if (real && sim) {
      return sim.status === "RUNNING" && real.lastActivityMs < sim.lastActivityMs ? sim : real;
    }
    return real ?? sim ?? null;
  }, [
    accessibleSessions,
    effectiveSourceFilter,
    requestedSessionId,
    selection,
    scopedRawAnomalies,
    isMobileViewport,
    effectiveMobileSource,
  ]);

  const sessionValidation = React.useMemo(
    () =>
      validateDetectSessionAction({
        auth,
        accessible: accessibleSessions,
        requestedSessionId: activeScanSession?.sessionId ?? null,
        expectedSource: effectiveSourceFilter,
      }),
    [auth, accessibleSessions, activeScanSession, effectiveSourceFilter],
  );

  // Resolve deep-linked ?anomaly=<uuid> once page anomalies load
  React.useEffect(() => {
    if (!deepLinkAnomalyId || scopedRawAnomalies.length === 0) return;
    const found = scopedRawAnomalies.find((row) => row.id === deepLinkAnomalyId);
    if (found) {
      setSelection({
        kind: "anomaly",
        anomalyId: found.id,
        deviceId: found.device_id,
        source: found.source_type,
      });
      setInspectorOpen(true);
      setCameraPreset("entity_focus");
      setCameraResetNonce((n) => n + 1);
      setDeepLinkAnomalyId(null);
    }
  }, [deepLinkAnomalyId, scopedRawAnomalies]);

  // 7. STRICTLY ON-DEMAND Anomaly Detail Query (fires ONLY when an anomaly is selected)
  const selectedAnomalyId = selection.kind === "anomaly" ? selection.anomalyId : null;
  const selectedAnomalyAllowed =
    selection.kind === "anomaly" &&
    (!isDemo || selection.source === "SIMULATED_ENGINE") &&
    (effectiveSourceParam === undefined || selection.source === effectiveSourceParam);

  const detailQuery = useQuery({
    queryKey: ["diagnostics", "anomaly-detail", selectedAnomalyId, effectiveSourceParam ?? "ALL"],
    queryFn: () => api.getAnomalyDetail(selectedAnomalyId!),
    enabled: authLoaded && Boolean(selectedAnomalyId) && selectedAnomalyAllowed,
    staleTime: 10_000,
    retry: false,
  });

  // Strict match guard preventing stale/cross-provenance detail response from bleeding in
  const safeSelectedAnomalyDetail = React.useMemo(() => {
    const data = detailQuery.data;
    if (!data || !selectedAnomalyId) return null;
    if (data.id !== selectedAnomalyId) return null;
    if (isDemo && data.source_type !== "SIMULATED_ENGINE") return null;
    if (effectiveSourceParam && data.source_type !== effectiveSourceParam) return null;
    return data;
  }, [detailQuery.data, selectedAnomalyId, isDemo, effectiveSourceParam]);

  // 8. STRICTLY ON-DEMAND Correlated Incident Detail Query (fires ONLY on explicit button click)
  const incidentDetailQuery = useQuery({
    queryKey: [
      "diagnostics",
      "incident-detail",
      requestedIncidentId,
      effectiveSourceParam ?? "ALL",
    ],
    queryFn: () => api.getIncidentDetail(requestedIncidentId!),
    enabled: authLoaded && Boolean(requestedIncidentId),
    staleTime: 15_000,
    retry: false,
  });

  const safeSelectedIncidentDetail = React.useMemo(() => {
    const data = incidentDetailQuery.data;
    if (!data || !requestedIncidentId) return null;
    if (data.id !== requestedIncidentId) return null;
    if (isDemo && data.source_type !== "SIMULATED_ENGINE") return null;
    if (effectiveSourceParam && data.source_type !== effectiveSourceParam) return null;
    return data;
  }, [incidentDetailQuery.data, requestedIncidentId, isDemo, effectiveSourceParam]);

  // =========================================================================
  // AUTH EXPIRY (401) & STALE / ERROR CLASSIFICATION (Stage D §8)
  // =========================================================================

  const handleAuthExpired = React.useCallback(() => {
    if (authExpiredHandledRef.current) return;
    authExpiredHandledRef.current = true;
    void queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
    void queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY, refetchType: "none" });
    navigate("/login", { replace: true });
  }, [queryClient, navigate]);

  const listError: ClassifiedDetectError | null = React.useMemo(
    () => (anomaliesQuery.isError ? classifyUnknownDetectError(anomaliesQuery.error) : null),
    [anomaliesQuery.isError, anomaliesQuery.error],
  );

  const detailError: ClassifiedDetectError | null = React.useMemo(
    () => (detailQuery.isError ? classifyUnknownDetectError(detailQuery.error) : null),
    [detailQuery.isError, detailQuery.error],
  );

  const incidentLookupError: ClassifiedDetectError | null = React.useMemo(
    () =>
      incidentDetailQuery.isError ? classifyUnknownDetectError(incidentDetailQuery.error) : null,
    [incidentDetailQuery.isError, incidentDetailQuery.error],
  );

  // Detect HTTP 401 across every active query and redirect cleanly to /login once
  React.useEffect(() => {
    const errors: unknown[] = [
      anomaliesQuery.isError ? anomaliesQuery.error : null,
      detailQuery.isError ? detailQuery.error : null,
      incidentDetailQuery.isError ? incidentDetailQuery.error : null,
      simSessionsQuery.isError ? simSessionsQuery.error : null,
      realSeriesQuery.isError ? realSeriesQuery.error : null,
      simSeriesQuery.isError ? simSeriesQuery.error : null,
      realDevicesQuery.isError ? realDevicesQuery.error : null,
      simDevicesQuery.isError ? simDevicesQuery.error : null,
      simNetworksQuery.isError ? simNetworksQuery.error : null,
      simNetworkDetailQuery.isError ? simNetworkDetailQuery.error : null,
    ];
    for (const err of errors) {
      if (err instanceof ApiError && err.status === 401) {
        handleAuthExpired();
        return;
      }
    }
  }, [
    anomaliesQuery.isError,
    anomaliesQuery.error,
    detailQuery.isError,
    detailQuery.error,
    incidentDetailQuery.isError,
    incidentDetailQuery.error,
    simSessionsQuery.isError,
    simSessionsQuery.error,
    realSeriesQuery.isError,
    realSeriesQuery.error,
    simSeriesQuery.isError,
    simSeriesQuery.error,
    realDevicesQuery.isError,
    realDevicesQuery.error,
    simDevicesQuery.isError,
    simDevicesQuery.error,
    simNetworksQuery.isError,
    simNetworksQuery.error,
    simNetworkDetailQuery.isError,
    simNetworkDetailQuery.error,
    handleAuthExpired,
  ]);

  // Clear stale session filter if listAnomalies reports 403/404 for a revoked/deleted session
  React.useEffect(() => {
    if (listError?.shouldClearSessionSelection && requestedSessionId) {
      setRequestedSessionId(null);
      setSessionScopeNotice(listError.message);
      void queryClient.invalidateQueries({ queryKey: ["sim", "sessions"] });
    }
  }, [listError, requestedSessionId, queryClient]);

  // Surface on-demand incident lookup failures cleanly via investigateError
  React.useEffect(() => {
    if (!incidentLookupError) return;
    if (incidentLookupError.shouldRedirectToLogin) {
      handleAuthExpired();
      return;
    }
    setInvestigateError(incidentLookupError);
    setLiveAnnouncement(`Incident lookup failed: ${incidentLookupError.message}`);
    if (incidentLookupError.shouldClearSessionSelection) {
      setRequestedIncidentId(null);
    }
  }, [incidentLookupError, handleAuthExpired]);

  // =========================================================================
  // EXPLICIT MUTATIONS: Run Detection Scan & Correlate/Investigate (Stage D §5)
  // =========================================================================

  const scanMutation = useMutation({
    mutationFn: (vars: { sessionId: string; epoch: number }) =>
      api.runDetection({ session_id: vars.sessionId }),
    onSuccess: (receipt, vars) => {
      scanInFlightRef.current = false;
      void queryClient.invalidateQueries({ queryKey: ["diagnostics"] });
      if (vars.epoch !== sourceEpochRef.current) {
        return;
      }
      setScanStatus({ state: "succeeded", receipt });
      setLiveAnnouncement(
        `Detection scan complete: ${receipt.samples_evaluated} samples evaluated, ${receipt.anomalies_created} created, ${receipt.anomalies_updated} updated, ${receipt.anomalies_resolved} resolved.`,
      );
    },
    onError: (err, vars) => {
      scanInFlightRef.current = false;
      const classified = classifyUnknownDetectError(err);
      if (classified.shouldRedirectToLogin) {
        handleAuthExpired();
        return;
      }
      if (classified.shouldClearSessionSelection) {
        setRequestedSessionId(null);
        void queryClient.invalidateQueries({ queryKey: ["sim", "sessions"] });
        void queryClient.invalidateQueries({ queryKey: ["diagnostics"] });
      }
      if (vars.epoch !== sourceEpochRef.current) {
        return;
      }
      setScanStatus({ state: "error", error: classified });
      setLiveAnnouncement(`Detection scan error: ${classified.message}`);
    },
  });

  const analyzeMutation = useMutation({
    mutationFn: (vars: { sessionId: string; anomalyId: string; epoch: number }) =>
      api.runAnalysis({ session_id: vars.sessionId, run_detection_first: false }),
    onSuccess: (res, vars) => {
      analyzeInFlightRef.current = false;
      setInvestigatePendingId(null);
      void queryClient.invalidateQueries({ queryKey: ["diagnostics"] });
      if (vars.epoch !== sourceEpochRef.current) {
        return;
      }
      if (res.incident) {
        navigate(`/ai?incident=${encodeURIComponent(res.incident.id)}`);
      } else {
        setInvestigateError(
          classifyDetectApiError({
            status: 404,
            message:
              "Correlation completed with no active incident generated for this session.",
          }),
        );
      }
    },
    onError: (err, vars) => {
      analyzeInFlightRef.current = false;
      setInvestigatePendingId(null);
      const classified = classifyUnknownDetectError(err);
      if (classified.shouldRedirectToLogin) {
        handleAuthExpired();
        return;
      }
      if (classified.shouldClearSessionSelection) {
        void queryClient.invalidateQueries({ queryKey: ["sim", "sessions"] });
        void queryClient.invalidateQueries({ queryKey: ["diagnostics"] });
      }
      if (vars.epoch !== sourceEpochRef.current) {
        return;
      }
      setInvestigateError(classified);
      setLiveAnnouncement(`Incident correlation failed: ${classified.message}`);
    },
  });

  const handleTriggerDetectionScan = React.useCallback(() => {
    if (scanInFlightRef.current || scanMutation.isPending) {
      return;
    }
    const check = validateDetectSessionAction({
      auth,
      accessible: accessibleSessions,
      requestedSessionId: activeScanSession?.sessionId ?? null,
      expectedSource: effectiveSourceFilter,
    });
    if (!check.valid) {
      setScanStatus({
        state: "error",
        error: classifyDetectApiError({
          status:
            check.code === "AUTH_SESSION_EXPIRED" || check.code === "UNAUTHENTICATED"
              ? 401
              : check.code === "DEMO_REAL_FORBIDDEN" || check.code === "PROVENANCE_MISMATCH"
                ? 403
                : 400,
          message: check.message,
        }),
      });
      if (check.code === "AUTH_SESSION_EXPIRED" || check.code === "UNAUTHENTICATED") {
        handleAuthExpired();
      }
      return;
    }
    scanInFlightRef.current = true;
    const epoch = sourceEpochRef.current;
    setScanStatus({ state: "running", sessionId: check.session.sessionId });
    setLiveAnnouncement(`Running Layer 1 detection scan on ${check.session.sourceType} session.`);
    scanMutation.mutate({ sessionId: check.session.sessionId, epoch });
  }, [
    auth,
    accessibleSessions,
    activeScanSession,
    effectiveSourceFilter,
    scanMutation,
    handleAuthExpired,
  ]);

  const handleInvestigateAnomaly = React.useCallback(
    (anomaly: NormalizedDetectAnomaly) => {
      setInvestigateError(null);
      if (isDemo && anomaly.sourceType !== "SIMULATED_ENGINE") {
        setInvestigateError(
          classifyDetectApiError({
            status: 403,
            message: "Demo Sandbox viewers cannot investigate REAL_AGENT anomalies.",
          }),
        );
        return;
      }
      if (anomaly.incidentId) {
        navigate(`/ai?incident=${encodeURIComponent(anomaly.incidentId)}`);
        return;
      }
      if (analyzeInFlightRef.current || analyzeMutation.isPending) {
        return;
      }
      const check = validateDetectSessionAction({
        auth,
        accessible: accessibleSessions,
        requestedSessionId: anomaly.sessionId,
        expectedSource: anomaly.sourceType,
      });
      if (!check.valid) {
        setInvestigateError(
          classifyDetectApiError({
            status:
              check.code === "AUTH_SESSION_EXPIRED" || check.code === "UNAUTHENTICATED"
                ? 401
                : 403,
            message: check.message,
          }),
        );
        if (check.code === "AUTH_SESSION_EXPIRED" || check.code === "UNAUTHENTICATED") {
          handleAuthExpired();
        }
        return;
      }
      analyzeInFlightRef.current = true;
      setInvestigatePendingId(anomaly.id);
      analyzeMutation.mutate({
        sessionId: check.session.sessionId,
        anomalyId: anomaly.id,
        epoch: sourceEpochRef.current,
      });
    },
    [auth, accessibleSessions, isDemo, navigate, analyzeMutation, handleAuthExpired],
  );

  // =========================================================================
  // PURE VIEW MODEL CONSTRUCTION (Stage A — Zero Three.js / ADR-012 Blind)
  // =========================================================================

  const isStale = Boolean(
    polling.status === "degraded" ||
      (anomaliesQuery.isError && anomaliesQuery.data !== undefined),
  );
  const lastSyncAt =
    anomaliesQuery.dataUpdatedAt > 0
      ? new Date(anomaliesQuery.dataUpdatedAt).toISOString()
      : polling.lastSyncAt;

  const viewModel = React.useMemo(
    () =>
      buildDetectChamberViewModel({
        viewportTier,
        isDemoSandbox: isDemo,
        sourceFilter: effectiveSourceFilter,
        anomalies: scopedRawAnomalies,
        selectedAnomalyDetail: safeSelectedAnomalyDetail,
        selection,
        realDevices: canAccessReal ? (realDevicesQuery.data?.items ?? []) : [],
        simulatedDevices: simDevicesQuery.data?.items ?? [],
        realTelemetrySeries: canAccessReal ? (realSeriesQuery.data ?? null) : null,
        simulatedTelemetrySeries: simSeriesQuery.data ?? null,
        simulatedNetwork: simNetworkDetailQuery.data ?? null,
        isStale,
        lastSyncAt,
      }),
    [
      viewportTier,
      isDemo,
      effectiveSourceFilter,
      scopedRawAnomalies,
      safeSelectedAnomalyDetail,
      selection,
      canAccessReal,
      realDevicesQuery.data,
      simDevicesQuery.data,
      realSeriesQuery.data,
      simSeriesQuery.data,
      simNetworkDetailQuery.data,
      isStale,
      lastSyncAt,
    ],
  );

  const orderedPageAnomalyIds = React.useMemo(
    () =>
      filterAndSortDetectPageAnomalies(viewModel.allNormalizedAnomalies, search, pageSort).map(
        (a) => a.id,
      ),
    [viewModel.allNormalizedAnomalies, search, pageSort],
  );

  // =========================================================================
  // COORDINATED SELECTION, CAMERA, FILTER & PROVENANCE HANDLERS (Stage D §4/§6)
  // =========================================================================

  const handleManualDockStateChange = React.useCallback((next: DetectDockState) => {
    dockBeforeInspectorRef.current = null;
    setDockState(next);
  }, []);

  const handleSelectEntity = React.useCallback(
    (next: DetectSelection) => {
      setSelection(next);
      setRequestedIncidentId(null);
      setInvestigateError(null);
      if (next.kind === "none") {
        setInspectorOpen(false);
        if (!isMobileViewport && dockBeforeInspectorRef.current !== null) {
          setDockState(dockBeforeInspectorRef.current);
          dockBeforeInspectorRef.current = null;
        }
        setLiveAnnouncement("Selection cleared.");
        return;
      }
      setInspectorOpen(true);
      if (!isMobileViewport && dockStateRef.current !== "collapsed") {
        if (dockBeforeInspectorRef.current === null) {
          dockBeforeInspectorRef.current = dockStateRef.current;
        }
        setDockState("collapsed");
      }
      if (next.kind === "anomaly") {
        const matched = viewModel.allNormalizedAnomalies.find((a) => a.id === next.anomalyId);
        setLiveAnnouncement(
          matched
            ? `Inspecting ${matched.anomalyTypeLabel} on ${matched.deviceLabel}.`
            : `Inspecting anomaly ${next.anomalyId}.`,
        );
      } else if (next.kind === "device") {
        setLiveAnnouncement(`Inspecting monitored device ${next.deviceId}.`);
      } else {
        setLiveAnnouncement(`Inspecting detector tier ${next.method}.`);
      }
    },
    [isMobileViewport, viewModel.allNormalizedAnomalies],
  );

  const handleFocusEntityIn3D = React.useCallback(
    (next: DetectSelection) => {
      handleSelectEntity(next);
      if (next.kind === "none") {
        setCameraPreset("chamber");
        setCameraResetNonce((n) => n + 1);
        return;
      }
      if (next.kind === "detector_tier") {
        setCameraPreset("tier_core");
      } else {
        setCameraPreset("entity_focus");
      }
      setCameraResetNonce((n) => n + 1);
      setLiveAnnouncement(
        `Focused 3D camera on ${getDetectSelectionEntityKey(next) ?? "selected entity"}.`,
      );
    },
    [handleSelectEntity],
  );

  const handleSelectCameraPreset = React.useCallback((preset: DetectCameraPresetId) => {
    setCameraPreset(preset);
    setCameraResetNonce((n) => n + 1);
    const meta = DETECT_CAMERA_PRESETS[preset];
    setLiveAnnouncement(`Camera preset ${meta.code}: ${meta.label}.`);
  }, []);

  const handleResetCameraView = React.useCallback(() => {
    // Preserves active cameraPreset identity (distinct from key `1` -> CAM-01)
    setCameraResetNonce((n) => n + 1);
    const meta = DETECT_CAMERA_PRESETS[cameraPreset];
    setLiveAnnouncement(`Reset camera view on ${meta.code}: ${meta.label}.`);
  }, [cameraPreset]);

  const handleToggleInspector = React.useCallback(() => {
    if (inspectorOpen) {
      setInspectorOpen(false);
      if (!isMobileViewport && dockBeforeInspectorRef.current !== null) {
        setDockState(dockBeforeInspectorRef.current);
        dockBeforeInspectorRef.current = null;
      }
      setLiveAnnouncement("Forensic inspector closed.");
      return;
    }
    if (selection.kind === "none") {
      const first = viewModel.allNormalizedAnomalies[0];
      if (first) {
        handleSelectEntity({
          kind: "anomaly",
          anomalyId: first.id,
          deviceId: first.deviceId,
          source: first.sourceType,
        });
        return;
      }
    }
    setInspectorOpen(true);
    if (!isMobileViewport && dockStateRef.current !== "collapsed") {
      if (dockBeforeInspectorRef.current === null) {
        dockBeforeInspectorRef.current = dockStateRef.current;
      }
      setDockState("collapsed");
    }
    setLiveAnnouncement("Forensic inspector opened.");
  }, [inspectorOpen, isMobileViewport, selection.kind, viewModel.allNormalizedAnomalies, handleSelectEntity]);

  const handleSourceFilterChange = React.useCallback(
    (nextRequested: DetectSourceFilter) => {
      const currentSessionSource = activeScanSession?.sourceType ?? null;
      const currentDeviceSource = deviceIdFilter
        ? (viewModel.realHemisphere.devices.some((d) => d.deviceId === deviceIdFilter)
            ? "REAL_AGENT"
            : viewModel.simulatedHemisphere.devices.some((d) => d.deviceId === deviceIdFilter)
              ? "SIMULATED_ENGINE"
              : null)
        : null;

      const reconciled = reconcileDetectSourceSwitch(
        {
          sourceFilter: effectiveSourceFilter,
          selectedSessionId: requestedSessionId,
          selectedSessionSource: currentSessionSource,
          selectedDeviceId: deviceIdFilter,
          selectedDeviceSource: currentDeviceSource,
          selection,
          page,
        },
        nextRequested,
        isDemo,
      );

      sourceEpochRef.current += 1;
      setSourceFilter(reconciled.sourceFilter);
      setRequestedSessionId(reconciled.selectedSessionId);
      setDeviceIdFilter(reconciled.selectedDeviceId);
      setSelection(reconciled.selection);
      if (reconciled.clearedIncompatibleSelection) {
        setInspectorOpen(false);
        if (!isMobileViewport && dockBeforeInspectorRef.current !== null) {
          setDockState(dockBeforeInspectorRef.current);
          dockBeforeInspectorRef.current = null;
        }
      }
      setRequestedIncidentId(null);
      setPage(reconciled.page);
      setScanStatus({ state: "idle" });
      setInvestigateError(null);
      setSessionScopeNotice(null);

      if (reconciled.sourceFilter === "REAL_AGENT" || reconciled.sourceFilter === "SIMULATED_ENGINE") {
        setActiveMobileSource(reconciled.sourceFilter);
      }

      const nextParams = new URLSearchParams(searchParams);
      if (reconciled.sourceFilter === "ALL") {
        nextParams.delete("source");
      } else {
        nextParams.set("source", reconciled.sourceFilter);
      }
      if (!reconciled.selectedSessionId) nextParams.delete("session");
      if (!reconciled.selectedDeviceId) nextParams.delete("device");
      if (reconciled.clearedIncompatibleSelection) nextParams.delete("anomaly");
      setSearchParams(nextParams, { replace: true });

      setLiveAnnouncement(
        `Provenance filter updated to ${reconciled.sourceFilter}.`,
      );
    },
    [
      activeScanSession,
      deviceIdFilter,
      viewModel.realHemisphere.devices,
      viewModel.simulatedHemisphere.devices,
      effectiveSourceFilter,
      requestedSessionId,
      selection,
      page,
      isDemo,
      searchParams,
      setSearchParams,
    ],
  );

  const handleMobileSourceChange = React.useCallback(
    (nextSource: DataSourceType) => {
      const coerced: DataSourceType = isDemo ? "SIMULATED_ENGINE" : nextSource;
      setActiveMobileSource(coerced);
      if (selection.kind !== "none" && selection.kind !== "detector_tier" && selection.source !== coerced) {
        setSelection({ kind: "none" });
        setInspectorOpen(false);
        setRequestedIncidentId(null);
      }
      setLiveAnnouncement(
        coerced === "REAL_AGENT"
          ? "Mobile hemisphere switched to Real Local."
          : "Mobile hemisphere switched to Simulated Lab.",
      );
    },
    [isDemo, selection],
  );

  const handleRefresh = React.useCallback(() => {
    void anomaliesQuery.refetch();
    if (canAccessReal && effectiveSourceFilter !== "SIMULATED_ENGINE") {
      void realSeriesQuery.refetch();
      void realDevicesQuery.refetch();
    }
    if (isDemo || effectiveSourceFilter !== "REAL_AGENT") {
      void simSeriesQuery.refetch();
      void simDevicesQuery.refetch();
      void simSessionsQuery.refetch();
    }
    if (selectedAnomalyId && selectedAnomalyAllowed) {
      void detailQuery.refetch();
    }
    setLiveAnnouncement("Refreshing PhantomDetect telemetry.");
  }, [
    anomaliesQuery,
    canAccessReal,
    effectiveSourceFilter,
    realSeriesQuery,
    realDevicesQuery,
    isDemo,
    simSeriesQuery,
    simDevicesQuery,
    simSessionsQuery,
    selectedAnomalyId,
    selectedAnomalyAllowed,
    detailQuery,
  ]);

  // =========================================================================
  // UNIFIED KEYBOARD CONTROLLER (Single Listener — Stage A Pure Resolver)
  // =========================================================================

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const eventId = `${event.type}:${event.key}:${event.timeStamp}`;
      const action = resolveDetectKeyboardAction({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        repeat: event.repeat,
        isComposing: event.isComposing,
        defaultPrevented: event.defaultPrevented,
        eventId,
        lastHandledEventId: lastHandledKeyEventIdRef.current,
        target: getKeyboardTargetSnapshot(event.target),
        hasOpenModalDialog: hasOpenModalDialog(),
        isMobileViewport,
        activePreset: cameraPreset,
        selectedAnomalyId,
        anomalyIdsInOrder: orderedPageAnomalyIds,
      });

      if (action.kind === "suppressed" || action.kind === "ignored") {
        return;
      }

      if (action.kind === "dismiss") {
        // Defer Escape to open modals (expanded Mobile Bottom Sheet, Radix Popovers/Dialogs)
        if (hasOpenModalDialog()) {
          return;
        }
        if (selection.kind !== "none" || inspectorOpen) {
          event.preventDefault();
          lastHandledKeyEventIdRef.current = eventId;
          handleSelectEntity({ kind: "none" });
        }
        return;
      }

      event.preventDefault();
      lastHandledKeyEventIdRef.current = eventId;

      switch (action.kind) {
        case "select_preset":
          handleSelectCameraPreset(action.preset);
          break;
        case "reset_active_preset":
          handleResetCameraView();
          break;
        case "cycle_anomaly":
          if (action.targetAnomalyId) {
            const target = viewModel.allNormalizedAnomalies.find(
              (a) => a.id === action.targetAnomalyId,
            );
            if (target) {
              handleFocusEntityIn3D({
                kind: "anomaly",
                anomalyId: target.id,
                deviceId: target.deviceId,
                source: target.sourceType,
              });
            }
          }
          break;
        case "toggle_inspector":
          handleToggleInspector();
          break;
        case "cycle_dock":
          dockBeforeInspectorRef.current = null;
          setDockState((prev) => cycleDetectDockState(prev));
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isMobileViewport,
    cameraPreset,
    selectedAnomalyId,
    orderedPageAnomalyIds,
    selection.kind,
    inspectorOpen,
    viewModel.allNormalizedAnomalies,
    handleSelectEntity,
    handleSelectCameraPreset,
    handleResetCameraView,
    handleFocusEntityIn3D,
    handleToggleInspector,
  ]);

  const handleSpatialModeChange = React.useCallback(
    (mode: "webgl" | "restoring" | "css3d-fallback") => {
      if (mode === "restoring") {
        setLiveAnnouncement("WebGL context lost. Attempting bounded restoration.");
      } else if (mode === "css3d-fallback") {
        setLiveAnnouncement("CSS 3D spatial fallback active. All diagnostic controls remain usable.");
      }
    },
    [],
  );

  const filtersState: DetectFilterControlsState = React.useMemo(
    () => ({
      search,
      severity,
      status: statusFilter,
      detectorMethod,
      sourceFilter: effectiveSourceFilter,
      deviceIdFilter,
      pageSort,
      page,
      pageSize,
      totalItems: anomaliesQuery.data?.total ?? 0,
    }),
    [
      search,
      severity,
      statusFilter,
      detectorMethod,
      effectiveSourceFilter,
      deviceIdFilter,
      pageSort,
      page,
      pageSize,
      anomaliesQuery.data?.total,
    ],
  );

  // E643-F04: Safe spatial viewport insets so CSS 3D fallback stays cleanly framed
  // between Plane 2 Top HUD and Plane 3 Analytical Dock across desktop, laptop, tablet & mobile.
  const fallbackViewportClassName = isMobileViewport
    ? "pt-[156px] pb-3 px-2.5"
    : dockState === "collapsed"
      ? "pt-[214px] xl:pt-[114px] pb-[60px] px-3 sm:px-4"
      : dockState === "expanded"
        ? "pt-[214px] xl:pt-[114px] pb-[396px] 2xl:pb-[476px] px-3 sm:px-4"
        : "pt-[214px] xl:pt-[114px] pb-[226px] xl:pb-[242px] 2xl:pb-[298px] px-3 sm:px-4";

  // Reconciled AppShell height budget matching Milestone 6.4.2 OverviewPage
  const containerHeightClass = isDemo
    ? "h-[calc(100dvh-56px-32px-56px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:h-[calc(100dvh-56px-32px)] lg:h-[calc(100dvh-52px-32px)]"
    : "h-[calc(100dvh-56px-56px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:h-[calc(100dvh-56px)] lg:h-[calc(100dvh-52px)]";

  return (
    <>
      <div
        data-testid="phantom-detect-chamber"
        className={cn(
          "no-print -mx-4 -mt-5 -mb-20 sm:-mx-6 md:-mb-8",
          "relative w-[calc(100%+2rem)] sm:w-[calc(100%+3rem)] overflow-hidden",
          containerHeightClass,
          "min-h-[360px] md:min-h-[540px]",
        )}
      >
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="Signal Telemetry Chamber"
          desiredFrameloop="demand"
          fallbackAssetId="NP-3D-GW-01"
          fallbackStatus={
            viewModel.totalCriticalHighOpen > 0
              ? "OFFLINE"
              : viewModel.totalOpenAnomalies > 0
                ? "DEGRADED"
                : "ONLINE"
          }
          fallbackLabel="Split-Hemisphere Polar Signal Telemetry Chamber"
          fallbackViewportClassName={fallbackViewportClassName}
          fallbackMaxWidthClassName="max-w-[940px]"
          onModeChange={handleSpatialModeChange}
          fallbackContent={
            <CssFallbackErrorBoundary
              onFallbackError={() =>
                setLiveAnnouncement(
                  "CSS 3D fallback encountered an error. Command dock remains active.",
                )
              }
            >
              <DetectCss3DStage
                viewModel={viewModel}
                cameraPreset={cameraPreset}
                selection={selection}
                reducedMotion={reducedMotionPref}
                isMobileViewport={isMobileViewport}
                activeMobileSource={effectiveMobileSource}
                onSelect={handleSelectEntity}
                onSelectCameraPreset={handleSelectCameraPreset}
                onResetCameraView={handleResetCameraView}
                onMobileSourceChange={handleMobileSourceChange}
              />
            </CssFallbackErrorBoundary>
          }
          renderScene={(shellProps) => (
            <React.Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="flex h-full w-full items-center justify-center bg-[#060911] font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#7c8fa9]"
                >
                  Loading Signal Telemetry Chamber…
                </div>
              }
            >
              <LazyAnomalySignalScene
                shell={shellProps}
                viewModel={viewModel}
                cameraPreset={cameraPreset}
                cameraResetNonce={cameraResetNonce}
                selection={selection}
                hoveredEntityKey={hoveredEntityKey}
                activeMobileSource={effectiveMobileSource}
                onSelect={handleSelectEntity}
                onHoverChange={setHoveredEntityKey}
                enableKeyboardShortcuts={false}
              />
            </React.Suspense>
          )}
          overlay={
            <div className="!pointer-events-none relative h-full w-full">
              {sessionScopeNotice && (
                <div
                  role="status"
                  data-testid="detect-session-scope-notice"
                  className="pointer-events-auto absolute top-2 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-[#f59e0b]/45 bg-[#2d210b]/95 px-3 py-1.5 font-mono-tech text-[11px] text-[#fcd34d] shadow-lg"
                >
                  <span>{sessionScopeNotice}</span>
                  <button
                    type="button"
                    onClick={() => setSessionScopeNotice(null)}
                    aria-label="Dismiss session scope notice"
                    className="rounded px-1 text-[#fde68a] hover:bg-white/10 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <DetectSpatialHud
                viewModel={viewModel}
                isLoading={!authLoaded || anomaliesQuery.isLoading}
                isFetching={anomaliesQuery.isFetching}
                listError={listError}
                onRetryList={() => void anomaliesQuery.refetch()}
                onRefresh={handleRefresh}
                cameraPreset={cameraPreset}
                onSelectCameraPreset={handleSelectCameraPreset}
                onResetCameraView={handleResetCameraView}
                selection={selection}
                onSelect={handleSelectEntity}
                inspectorOpen={inspectorOpen}
                onToggleInspector={handleToggleInspector}
                onFocusEntityIn3D={handleFocusEntityIn3D}
                selectedDetailLoading={detailQuery.isFetching}
                selectedDetailError={detailError}
                onRetrySelectedDetail={() => void detailQuery.refetch()}
                selectedIncidentDetail={safeSelectedIncidentDetail}
                selectedIncidentLoading={incidentDetailQuery.isFetching}
                onLoadCorrelatedIncident={(incidentId) => {
                  setInvestigateError(null);
                  if (requestedIncidentId === incidentId) {
                    void incidentDetailQuery.refetch();
                  } else {
                    setRequestedIncidentId(incidentId);
                  }
                }}
                onInvestigateAnomaly={handleInvestigateAnomaly}
                investigatePendingId={investigatePendingId}
                investigateError={investigateError}
                onDismissInvestigateError={() => setInvestigateError(null)}
                filters={filtersState}
                onSearchChange={setSearch}
                onSeverityChange={(next) => {
                  setSeverity(next);
                  setPage(1);
                }}
                onStatusChange={(next) => {
                  setStatusFilter(next);
                  setPage(1);
                }}
                onDetectorMethodChange={(next) => {
                  setDetectorMethod(next);
                  setPage(1);
                }}
                onSourceFilterChange={handleSourceFilterChange}
                onDeviceFilterChange={(nextId) => {
                  setDeviceIdFilter(nextId);
                  setPage(1);
                }}
                onPageSortChange={setPageSort}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
                timeWindow={timeWindow}
                onTimeWindowChange={setTimeWindow}
                timezone={timezone}
                dockState={dockState}
                onDockStateChange={handleManualDockStateChange}
                activeDockTab={activeDockTab}
                onDockTabChange={setActiveDockTab}
                activeScanSession={activeScanSession}
                sessionValidation={sessionValidation}
                scanStatus={scanStatus}
                onTriggerDetectionScan={handleTriggerDetectionScan}
                onDismissScanStatus={() => setScanStatus({ state: "idle" })}
                isMobileViewport={isMobileViewport}
                activeMobileSource={effectiveMobileSource}
                onMobileSourceChange={handleMobileSourceChange}
                liveAnnouncement={liveAnnouncement}
              />
            </div>
          }
          mobileSheet={{
            title: "Signal Forensics",
            subtitle: isDemo
              ? `DEMO SANDBOX · SIMULATED (${viewModel.simulatedHemisphere.openAnomalyCount} open)`
              : effectiveMobileSource === "REAL_AGENT"
                ? `REAL_AGENT · ${viewModel.realHemisphere.openAnomalyCount} open`
                : `SIMULATED_ENGINE · ${viewModel.simulatedHemisphere.openAnomalyCount} open`,
            defaultSnap: isShortMobileViewport ? "peek" : "half",
            content: (
              <DetectMobileSheetContent
                viewModel={viewModel}
                isLoading={!authLoaded || anomaliesQuery.isLoading}
                listError={listError}
                onRetryList={() => void anomaliesQuery.refetch()}
                activeMobileSource={effectiveMobileSource}
                filters={filtersState}
                onSearchChange={setSearch}
                onSeverityChange={(next) => {
                  setSeverity(next);
                  setPage(1);
                }}
                onStatusChange={(next) => {
                  setStatusFilter(next);
                  setPage(1);
                }}
                onDetectorMethodChange={(next) => {
                  setDetectorMethod(next);
                  setPage(1);
                }}
                onDeviceFilterChange={(nextId) => {
                  setDeviceIdFilter(nextId);
                  setPage(1);
                }}
                onPageSortChange={setPageSort}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
                activeTab={activeDockTab}
                onTabChange={setActiveDockTab}
                selection={selection}
                onSelect={handleSelectEntity}
                onFocusEntityIn3D={handleFocusEntityIn3D}
                selectedDetailLoading={detailQuery.isFetching}
                selectedDetailError={detailError}
                onRetrySelectedDetail={() => void detailQuery.refetch()}
                selectedIncidentDetail={safeSelectedIncidentDetail}
                selectedIncidentLoading={incidentDetailQuery.isFetching}
                onLoadCorrelatedIncident={(incidentId) => {
                  setInvestigateError(null);
                  if (requestedIncidentId === incidentId) {
                    void incidentDetailQuery.refetch();
                  } else {
                    setRequestedIncidentId(incidentId);
                  }
                }}
                onInvestigateAnomaly={handleInvestigateAnomaly}
                investigatePendingId={investigatePendingId}
                sessionValidation={sessionValidation}
                scanStatus={scanStatus}
                onTriggerDetectionScan={handleTriggerDetectionScan}
                onDismissScanStatus={() => setScanStatus({ state: "idle" })}
              />
            ),
          }}
        />
      </div>

      {/* Light-Mode Print Summary (UX-DEC-03 — @media print ONLY) */}
      <DetectPrintSummary viewModel={viewModel} />
    </>
  );
}

export default PhantomDetectChamber;
