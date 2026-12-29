import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AnomalyDetailResponse,
  AnomalySummaryResponse,
  DetectRunResponse,
  DeviceResponse,
  IncidentDetailResponse,
  TelemetrySeriesResponse,
} from "@/lib/types";
import { SpatialContextManager } from "@/components/spatial/SpatialContextManager";
import { SpatialEnvironmentShell } from "@/components/spatial/SpatialEnvironmentShell";
import css3dSourceRaw from "./DetectCss3DStage.tsx?raw";
import hudSourceRaw from "./DetectSpatialHud.tsx?raw";
import { buildDetectChamberViewModel, type ResolvedDetectSession } from "./detect-view-model";
import { DetectCss3DStage } from "./DetectCss3DStage";
import {
  ADR_031_INCIDENT_DISCLOSURE,
  ADR_045_SCORE_DISCLOSURE,
  DetectMobileSheetContent,
  DetectPrintSummary,
  DetectSpatialHud,
  type DetectFilterControlsState,
  type DetectSpatialHudProps,
} from "./DetectSpatialHud";

// ============================================================================
// Fixtures
// ============================================================================

const UUID_SESS_REAL = "11111111-1111-4111-8111-111111111111";
const UUID_SESS_SIM = "22222222-2222-4222-8222-222222222222";
const UUID_DEV_REAL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_DEV_SIM_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const UUID_DEV_SIM_2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const UUID_INCIDENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const FIXED_NOW_MS = Date.parse("2026-12-27T11:00:00Z");

function makeAnomaly(
  idx: number,
  overrides: Partial<AnomalySummaryResponse> = {},
): AnomalySummaryResponse {
  return {
    id: `99999999-9999-4999-8999-${String(idx).padStart(12, "0")}`,
    source_type: "SIMULATED_ENGINE",
    session_id: UUID_SESS_SIM,
    device_id: UUID_DEV_SIM_1,
    device_label: `sim-router-${idx}`,
    incident_id: null,
    anomaly_type: "LATENCY_ANOMALY",
    severity: "HIGH",
    status: "OPEN",
    detector_method: "ZSCORE_FALLBACK",
    anomaly_score: 0.84,
    detected_at: new Date(FIXED_NOW_MS - idx * 1000).toISOString(),
    ...overrides,
  };
}

function makeDevice(
  id: string,
  sourceType: "REAL_AGENT" | "SIMULATED_ENGINE",
  overrides: Partial<DeviceResponse> = {},
): DeviceResponse {
  return {
    id,
    source_type: sourceType,
    agent_registration_id: sourceType === "REAL_AGENT" ? "77777777-7777-4777-8777-777777777777" : null,
    simulation_node_id: sourceType === "SIMULATED_ENGINE" ? `node-${id.slice(0, 4)}` : null,
    name: sourceType === "REAL_AGENT" ? "WIN-HOST-01" : `Sim-Edge-${id.slice(0, 4)}`,
    device_type: sourceType === "REAL_AGENT" ? "HOST" : "ROUTER",
    primary_ip: sourceType === "REAL_AGENT" ? "192.168.1.10" : "10.0.0.1",
    os_platform: sourceType === "REAL_AGENT" ? "Windows" : "NetPhantomOS",
    status: "ONLINE",
    metadata: {},
    last_seen_at: "2026-12-27T10:59:50Z",
    created_at: "2026-12-27T10:00:00Z",
    ...overrides,
  };
}

const VALID_SIM_SESSION: ResolvedDetectSession = {
  sessionId: UUID_SESS_SIM,
  sourceType: "SIMULATED_ENGINE",
  isDemoSandbox: false,
  status: "RUNNING",
  lastActivityAt: "2026-12-27T10:59:55Z",
  lastActivityMs: FIXED_NOW_MS - 5000,
  discoveryOrigin: "sim_sessions_api",
};

const DEFAULT_FILTERS: DetectFilterControlsState = {
  search: "",
  severity: "ALL",
  status: "ALL",
  detectorMethod: "ALL",
  sourceFilter: "ALL",
  deviceIdFilter: null,
  pageSort: "detected_desc",
  page: 1,
  pageSize: 20,
  totalItems: 3,
};

function makeBaseHudProps(
  overrides: Partial<DetectSpatialHudProps> = {},
): DetectSpatialHudProps {
  const vm = buildDetectChamberViewModel({
    viewportTier: "desktop",
    isDemoSandbox: false,
    sourceFilter: "ALL",
    anomalies: [
      makeAnomaly(1, {
        source_type: "REAL_AGENT",
        session_id: UUID_SESS_REAL,
        device_id: UUID_DEV_REAL,
        device_label: "WIN-HOST-01",
        severity: "CRITICAL",
        detector_method: "RULE_THRESHOLD",
        anomaly_type: "DNS_FAILURE_SIGNAL",
        anomaly_score: 0.96,
      }),
      makeAnomaly(2, {
        source_type: "SIMULATED_ENGINE",
        session_id: UUID_SESS_SIM,
        device_id: UUID_DEV_SIM_1,
        device_label: "Sim-Core-01",
        severity: "HIGH",
        incident_id: UUID_INCIDENT,
        anomaly_score: 0.84,
      }),
      makeAnomaly(3, {
        source_type: "SIMULATED_ENGINE",
        session_id: UUID_SESS_SIM,
        device_id: UUID_DEV_SIM_2,
        device_label: "Sim-DNS-02",
        severity: "MEDIUM",
        incident_id: UUID_INCIDENT,
        detector_method: "ISOLATION_FOREST",
        anomaly_score: 0.67,
      }),
    ],
    realDevices: [makeDevice(UUID_DEV_REAL, "REAL_AGENT")],
    simulatedDevices: [
      makeDevice(UUID_DEV_SIM_1, "SIMULATED_ENGINE"),
      makeDevice(UUID_DEV_SIM_2, "SIMULATED_ENGINE"),
    ],
  });

  return {
    viewModel: vm,
    isLoading: false,
    isFetching: false,
    listError: null,
    onRetryList: vi.fn(),
    onRefresh: vi.fn(),
    cameraPreset: "chamber",
    onSelectCameraPreset: vi.fn(),
    onResetCameraView: vi.fn(),
    selection: { kind: "none" },
    onSelect: vi.fn(),
    inspectorOpen: true,
    onToggleInspector: vi.fn(),
    onFocusEntityIn3D: vi.fn(),
    selectedDetailLoading: false,
    selectedDetailError: null,
    onRetrySelectedDetail: vi.fn(),
    selectedIncidentDetail: null,
    selectedIncidentLoading: false,
    onLoadCorrelatedIncident: vi.fn(),
    onInvestigateAnomaly: vi.fn(),
    investigatePendingId: null,
    investigateError: null,
    onDismissInvestigateError: vi.fn(),
    filters: DEFAULT_FILTERS,
    onSearchChange: vi.fn(),
    onSeverityChange: vi.fn(),
    onStatusChange: vi.fn(),
    onDetectorMethodChange: vi.fn(),
    onSourceFilterChange: vi.fn(),
    onDeviceFilterChange: vi.fn(),
    onPageSortChange: vi.fn(),
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    timeWindow: "1h",
    onTimeWindowChange: vi.fn(),
    timezone: "UTC",
    dockState: "compact",
    onDockStateChange: vi.fn(),
    activeDockTab: "ledger",
    onDockTabChange: vi.fn(),
    activeScanSession: VALID_SIM_SESSION,
    sessionValidation: { valid: true, session: VALID_SIM_SESSION },
    scanStatus: { state: "idle" },
    onTriggerDetectionScan: vi.fn(),
    onDismissScanStatus: vi.fn(),
    isMobileViewport: false,
    activeMobileSource: "SIMULATED_ENGINE",
    onMobileSourceChange: vi.fn(),
    liveAnnouncement: "Signal Telemetry Chamber ready.",
    ...overrides,
  };
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
}

describe("Milestone 6.4.3 — Stage C: PhantomDetect Spatial HUD & CSS 3D Fallback", () => {
  beforeEach(() => {
    SpatialContextManager.resetForTests();
    setViewportWidth(1440);
  });

  afterEach(() => {
    cleanup();
    SpatialContextManager.resetForTests();
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. Static Architecture Protection Audit (Zero Three.js, API, or Stores)
  // =========================================================================
  describe("1. Static Architectural Boundary Audit (Zero Three.js, API calls, or Competing Stores)", () => {
    it("contains ZERO Three.js, R3F, Drei, WebGL, API client, fetch, Zustand store, or unsafe any in Stage C components", () => {
      for (const [name, src] of [
        ["DetectCss3DStage.tsx", css3dSourceRaw],
        ["DetectSpatialHud.tsx", hudSourceRaw],
      ] as const) {
        expect(src, `${name} must not import three`).not.toMatch(/from\s+["']three["']/);
        expect(src, `${name} must not import @react-three`).not.toMatch(/from\s+["']@react-three/);
        expect(src, `${name} must not import api-client`).not.toMatch(/from\s+["']@\/lib\/api-client["']/);
        expect(src, `${name} must not import Zustand stores`).not.toMatch(/from\s+["']@\/stores\//);
        expect(src, `${name} must not call fetch directly`).not.toMatch(/\bfetch\s*\(/);
        expect(src, `${name} must not allocate WebGL context`).not.toMatch(/getContext\s*\(\s*["']webgl/);
        expect(src, `${name} must not suppress TypeScript errors`).not.toMatch(
          /@ts-(ignore|expect-error|nocheck)/,
        );
        expect(src, `${name} must not use explicit any`).not.toMatch(/:\s*any\b|\bas\s+any\b/);
      }
    });
  });

  // =========================================================================
  // 2. Spatial HUD Rendering, Provenance, Severity Summaries & Callbacks
  // =========================================================================
  describe("2. DetectSpatialHud Rendering, Provenance Labels, Severity Summaries & Callbacks", () => {
    it("renders operating mode, provenance badges, non-color severity counts, tier statuses, and coordinates camera & scan callbacks", () => {
      const props = makeBaseHudProps();
      render(<DetectSpatialHud {...props} />);

      expect(screen.getByRole("heading", { name: "PhantomDetect" })).toBeInTheDocument();
      expect(screen.getByText("OPERATOR")).toBeInTheDocument();
      expect(screen.getByTestId("detect-freshness-badge")).toHaveTextContent("LIVE TELEMETRY");

      // Non-color severity & provenance summary badges
      const summary = screen.getByLabelText("Severity and provenance summary");
      expect(within(summary).getByText("CRIT 1")).toBeInTheDocument();
      expect(within(summary).getByText("HIGH 1")).toBeInTheDocument();
      expect(within(summary).getByText("MED 1")).toBeInTheDocument();
      expect(within(summary).getByText("REAL 1")).toBeInTheDocument();
      expect(within(summary).getByText("SIM 2")).toBeInTheDocument();

      // Camera preset selection vs. distinct Reset callback
      fireEvent.click(screen.getByRole("button", { name: /CAM-02/i }));
      expect(props.onSelectCameraPreset).toHaveBeenCalledWith("critical_core");
      fireEvent.click(screen.getByRole("button", { name: /Reset current camera view/i }));
      expect(props.onResetCameraView).toHaveBeenCalledTimes(1);
      expect(props.onSelectCameraPreset).toHaveBeenCalledTimes(1);

      // Run Detection Scan dispatches strictly via callback (zero internal API call)
      fireEvent.click(screen.getByRole("button", { name: "Run Detection Scan" }));
      expect(props.onTriggerDetectionScan).toHaveBeenCalledTimes(1);

      // Selecting an anomaly row and clicking Investigate dispatch explicit typed callbacks
      fireEvent.click(screen.getByRole("button", { name: "DNS Resolution Failure" }));
      expect(props.onSelect).toHaveBeenCalledWith({
        kind: "anomaly",
        anomalyId: props.viewModel.allNormalizedAnomalies[0].id,
        deviceId: UUID_DEV_REAL,
        source: "REAL_AGENT",
      });

      const investigateButtons = screen.getAllByRole("button", { name: /Investigate/i });
      fireEvent.click(investigateButtons[0]);
      expect(props.onInvestigateAnomaly).toHaveBeenCalledTimes(1);

      // Detector tier status button selects detector_tier
      fireEvent.click(screen.getByRole("button", { name: /TIER_A/i }));
      expect(props.onSelect).toHaveBeenCalledWith({
        kind: "detector_tier",
        method: "RULE_THRESHOLD",
      });

      // Dock minimize/expand toggle delegates cleanly with WCAG 2.5.3 matching accessible name (E643-F01)
      fireEvent.click(screen.getByRole("button", { name: /Full analytical dock/i }));
      expect(props.onDockStateChange).toHaveBeenCalledWith("expanded");
    });

    it("E643-F01: keeps analytical dock toggle accessible name aligned with visible text across all three states (Expand, Full, Minimize)", () => {
      const states: Array<{
        dockState: "collapsed" | "compact" | "expanded";
        visibleLabel: string;
        expectedAriaLabel: string;
        expectedNext: "collapsed" | "compact" | "expanded";
      }> = [
        {
          dockState: "collapsed",
          visibleLabel: "Expand",
          expectedAriaLabel: "Expand analytical dock (D)",
          expectedNext: "compact",
        },
        {
          dockState: "compact",
          visibleLabel: "Full",
          expectedAriaLabel: "Full analytical dock (D)",
          expectedNext: "expanded",
        },
        {
          dockState: "expanded",
          visibleLabel: "Minimize",
          expectedAriaLabel: "Minimize analytical dock (D)",
          expectedNext: "collapsed",
        },
      ];

      for (const item of states) {
        const props = makeBaseHudProps({ dockState: item.dockState });
        const { unmount } = render(<DetectSpatialHud {...props} />);
        const btn = screen.getByRole("button", { name: item.expectedAriaLabel });
        expect(btn).toBeInTheDocument();
        expect(btn.textContent?.trim()).toContain(item.visibleLabel);
        expect(btn.getAttribute("aria-label")).toContain(item.visibleLabel);
        fireEvent.click(btn);
        expect(props.onDockStateChange).toHaveBeenCalledWith(item.expectedNext);
        unmount();
      }
    });

    it("E643-F07: prevents search placeholder and provenance select truncation and uses responsive tablet ledger columns", () => {
      const props = makeBaseHudProps();
      const { container } = render(<DetectSpatialHud {...props} />);

      const searchInput = screen.getByRole("searchbox", { name: "Search anomalies on loaded page" });
      expect(searchInput).toHaveAttribute("placeholder", "Search...");

      const provenanceTrigger = screen.getByRole("combobox", { name: "Filter by provenance" });
      expect(provenanceTrigger).toHaveTextContent("All Sources");
      expect(provenanceTrigger.textContent).not.toContain("Disjoint");

      // Secondary columns hide below lg (1024px) to eliminate tablet 768px horizontal overflow
      const headers = Array.from(container.querySelectorAll("thead th"));
      const tierHeader = headers.find((th) => th.textContent?.trim() === "Tier");
      const statusHeader = headers.find((th) => th.textContent?.trim() === "Status");
      const detectedHeader = headers.find((th) => th.textContent?.trim() === "Detected (UTC)");
      expect(tierHeader?.className).toContain("hidden");
      expect(tierHeader?.className).toContain("lg:table-cell");
      expect(statusHeader?.className).toContain("hidden");
      expect(statusHeader?.className).toContain("lg:table-cell");
      expect(detectedHeader?.className).toContain("hidden");
      expect(detectedHeader?.className).toContain("lg:table-cell");
    });

    it("renders honest unknown/unavailable values, never fabricates statistical detail, and displays ADR-045 & ADR-031 disclosures", () => {
      const unknownRow = makeAnomaly(10, {
        severity: "WEIRD_SEV" as AnomalySummaryResponse["severity"],
        status: "WEIRD_STATUS" as AnomalySummaryResponse["status"],
        detector_method: "FUTURE_TIER" as AnomalySummaryResponse["detector_method"],
        anomaly_score: 0.73,
      });

      // 1. Unloaded detail -> zero fabricated MAD sigma or baseline sample count
      const unloadedVm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [unknownRow],
        isStale: true,
      });

      const props = makeBaseHudProps({
        viewModel: unloadedVm,
        selection: {
          kind: "anomaly",
          anomalyId: unknownRow.id,
          deviceId: unknownRow.device_id,
          source: unknownRow.source_type,
        },
        sessionValidation: {
          valid: false,
          code: "SESSION_NOT_ACCESSIBLE",
          message: "No accessible monitoring session available.",
        },
      });

      const { rerender } = render(<DetectSpatialHud {...props} />);

      expect(screen.getByTestId("detect-freshness-badge")).toHaveTextContent("STALE DATA");
      expect(screen.getByTestId("detect-integrity-notice")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Run Detection Scan" })).toBeDisabled();

      const inspector = screen.getByTestId("detect-forensic-inspector");
      // Focus moved into inspector upon selection
      expect(inspector.contains(document.activeElement)).toBe(true);
      expect(within(inspector).getByText(ADR_045_SCORE_DISCLOSURE)).toBeInTheDocument();
      expect(within(inspector).getByText("UNKNOWN")).toBeInTheDocument();
      expect(
        within(inspector).getByText(/Statistical values are never fabricated from summary rows/i),
      ).toBeInTheDocument();

      // 2. Loaded on-demand detail + correlated incident preview -> exact persisted values + ADR-031
      const validRow = makeAnomaly(11, {
        severity: "CRITICAL",
        incident_id: UUID_INCIDENT,
        anomaly_score: 0.91,
      });
      const detail: AnomalyDetailResponse = {
        ...validRow,
        baseline_snapshot: {
          sample_count: 28,
          cold_start_active: false,
          medians: { latency_avg_ms: 19.5 },
          mads: { latency_avg_ms: 2.0 },
        },
        observed_snapshot: {
          latency_avg_ms: 162.4,
          dns_rcode: "TIMEOUT",
        },
        feature_contributions: {
          latency_avg_ms: 6.4,
        },
      };
      const incidentDetail: IncidentDetailResponse = {
        id: UUID_INCIDENT,
        source_type: "SIMULATED_ENGINE",
        session_id: UUID_SESS_SIM,
        primary_device_id: UUID_DEV_SIM_1,
        title: "Simulated DNS Upstream Stall",
        severity: "CRITICAL",
        status: "OPEN",
        root_cause_category: "DNS_RESOLUTION_FAILURE",
        confidence_score: 0.88,
        is_calibrated_probability: false,
        confidence_breakdown: {},
        evidence_count: 4,
        opened_at: "2026-12-27T10:55:00Z",
        resolved_at: null,
        updated_at: "2026-12-27T10:59:00Z",
        hypotheses: [],
        blast_radius: {},
        evidence: [],
        anomalies: [],
        latest_explanation: null,
      };
      const loadedVm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [validRow],
        selectedAnomalyDetail: detail,
        selection: {
          kind: "anomaly",
          anomalyId: validRow.id,
          deviceId: validRow.device_id,
          source: validRow.source_type,
        },
      });

      rerender(
        <DetectSpatialHud
          {...props}
          viewModel={loadedVm}
          selection={{
            kind: "anomaly",
            anomalyId: validRow.id,
            deviceId: validRow.device_id,
            source: validRow.source_type,
          }}
          selectedIncidentDetail={incidentDetail}
        />,
      );

      expect(screen.getByText("N = 28 · Established")).toBeInTheDocument();
      expect(screen.getByText(/\+6\.40σ/)).toBeInTheDocument();
      expect(screen.getByText("162.40")).toBeInTheDocument();
      expect(screen.getByText("DNS: TIMEOUT")).toBeInTheDocument();
      expect(screen.getByText(ADR_031_INCIDENT_DISCLOSURE)).toBeInTheDocument();

      // Close inspector clears selection cleanly
      fireEvent.click(screen.getByRole("button", { name: "Close forensic inspector" }));
      expect(props.onSelect).toHaveBeenCalledWith({ kind: "none" });
    });

    it("renders selected device & detector-tier inspectors honestly when IP/score are unavailable and dispatches focus/filter callbacks", () => {
      const healthyDevice = makeDevice(UUID_DEV_SIM_2, "SIMULATED_ENGINE", {
        primary_ip: null,
        name: "Silent-Edge-Node",
      });
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [],
        simulatedDevices: [healthyDevice],
      });

      const props = makeBaseHudProps({
        viewModel: vm,
        selection: {
          kind: "device",
          deviceId: UUID_DEV_SIM_2,
          source: "SIMULATED_ENGINE",
        },
      });
      const { rerender } = render(<DetectSpatialHud {...props} />);

      const devInspector = screen.getByTestId("detect-forensic-inspector");
      expect(
        within(devInspector).getByRole("heading", { level: 3, name: "Silent-Edge-Node" }),
      ).toBeInTheDocument();
      expect(within(devInspector).getByText("IP unavailable")).toBeInTheDocument();
      expect(within(devInspector).getByText("Unmeasured")).toBeInTheDocument();

      fireEvent.click(within(devInspector).getByRole("button", { name: /Focus in 3D/i }));
      expect(props.onFocusEntityIn3D).toHaveBeenCalledWith({
        kind: "device",
        deviceId: UUID_DEV_SIM_2,
        source: "SIMULATED_ENGINE",
      });
      fireEvent.click(within(devInspector).getByRole("button", { name: /Filter Ledger/i }));
      expect(props.onDeviceFilterChange).toHaveBeenCalledWith(UUID_DEV_SIM_2);

      // Detector tier inspection (standby tier with zero detections on loaded page)
      rerender(
        <DetectSpatialHud
          {...props}
          selection={{ kind: "detector_tier", method: "ISOLATION_FOREST" }}
        />,
      );
      const tierInspector = screen.getByTestId("detect-forensic-inspector");
      expect(within(tierInspector).getByText("STANDBY")).toBeInTheDocument();
      fireEvent.click(within(tierInspector).getByRole("button", { name: /Filter Ledger by Isolation Forest/i }));
      expect(props.onDetectorMethodChange).toHaveBeenCalledWith("ISOLATION_FOREST");
    });

    it("handles loading, empty, list error, scan receipt/error, Signal History unmeasured state, and print summary", () => {
      const emptyVm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [],
      });

      // Loading state
      const loadingProps = makeBaseHudProps({
        viewModel: emptyVm,
        isLoading: true,
        filters: { ...DEFAULT_FILTERS, totalItems: 0 },
      });
      const { rerender } = render(<DetectSpatialHud {...loadingProps} />);
      expect(screen.getByLabelText("Loading anomalies")).toHaveAttribute("aria-busy", "true");

      // Error state + Retry callback
      const retrySpy = vi.fn();
      rerender(
        <DetectSpatialHud
          {...loadingProps}
          isLoading={false}
          listError={{
            kind: "server_error",
            status: 503,
            message: "Server error (503): diagnostics service temporarily unavailable.",
            requestId: "req-stage-c-503",
            retryable: true,
            shouldRedirectToLogin: false,
            shouldClearSessionSelection: false,
          }}
          onRetryList={retrySpy}
        />,
      );
      expect(screen.getByRole("alert")).toHaveTextContent("req-stage-c-503");
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      expect(retrySpy).toHaveBeenCalledTimes(1);

      // Empty state + Scan success receipt
      const receipt: DetectRunResponse = {
        session_id: UUID_SESS_SIM,
        source_type: "SIMULATED_ENGINE",
        samples_evaluated: 40,
        anomalies_created: 1,
        anomalies_updated: 0,
        anomalies_resolved: 0,
        detector_methods_used: ["RULE_THRESHOLD", "ZSCORE_FALLBACK"],
        sklearn_available: false,
        elapsed_ms: 14.2,
        anomalies: [],
      };
      rerender(
        <DetectSpatialHud
          {...loadingProps}
          isLoading={false}
          listError={null}
          scanStatus={{ state: "succeeded", receipt }}
        />,
      );
      expect(screen.getByText("No anomalies detected")).toBeInTheDocument();
      expect(screen.getByTestId("detect-scan-receipt")).toHaveTextContent("Samples: 40");
      expect(screen.getByTestId("detect-scan-receipt")).toHaveTextContent("Deterministic Fallback");

      // Signal History tab shows honest Unmeasured text when zero telemetry series exist
      rerender(
        <DetectSpatialHud
          {...loadingProps}
          isLoading={false}
          listError={null}
          activeDockTab="history"
        />,
      );
      expect(screen.getByText(/No REAL_AGENT telemetry samples/i)).toBeInTheDocument();
      expect(screen.getByText(/No SIMULATED_ENGINE telemetry samples/i)).toBeInTheDocument();

      // Print Summary renders honest ADR-045/ADR-031 disclosures
      cleanup();
      render(<DetectPrintSummary viewModel={makeBaseHudProps().viewModel} />);
      const printEl = screen.getByTestId("detect-print-summary");
      expect(printEl).toHaveTextContent(ADR_045_SCORE_DISCLOSURE);
      expect(printEl).toHaveTextContent(ADR_031_INCIDENT_DISCLOSURE);
    });
  });

  // =========================================================================
  // 3. Dedicated DetectCss3DStage & WebGL-Unavailable Fallback Behavior
  // =========================================================================
  describe("3. DetectCss3DStage & Shared SpatialEnvironmentShell Fallback Integration", () => {
    it("renders inside shared Css3DSpatialFallback when WebGL is unavailable with zero canvas, provenance separation, and interactive selection", () => {
      const simSeries: TelemetrySeriesResponse = {
        source_type: "SIMULATED_ENGINE",
        window: "1h",
        device_id: UUID_DEV_SIM_1,
        agent_id: null,
        limit: 120,
        total: 2,
        generated_at: "2026-12-27T11:00:00Z",
        items: [
          {
            id: 1,
            source_type: "SIMULATED_ENGINE",
            session_id: UUID_SESS_SIM,
            device_id: UUID_DEV_SIM_1,
            recorded_at: "2026-12-27T10:58:00Z",
            latency_avg_ms: 22,
            latency_p95_ms: 30,
            jitter_ms: 2,
            packet_loss_pct: 0,
            gateway_rtt_ms: 2,
            gateway_loss_pct: 0,
            dns_rtt_ms: 10,
            dns_rcode: "NOERROR",
            dns_resolver: "10.0.0.53",
            internet_reachable: true,
            throughput_rx_kbps: 1000,
            throughput_tx_kbps: 500,
            interface_errors: 0,
            link_utilization_pct: 20,
            connection_failures: 0,
            probe_details: {},
          },
          {
            id: 2,
            source_type: "SIMULATED_ENGINE",
            session_id: UUID_SESS_SIM,
            device_id: UUID_DEV_SIM_1,
            recorded_at: "2026-12-27T10:59:50Z",
            latency_avg_ms: 140,
            latency_p95_ms: 180,
            jitter_ms: 12,
            packet_loss_pct: 6,
            gateway_rtt_ms: 4,
            gateway_loss_pct: 0,
            dns_rtt_ms: 90,
            dns_rcode: "TIMEOUT",
            dns_resolver: "10.0.0.53",
            internet_reachable: false,
            throughput_rx_kbps: 400,
            throughput_tx_kbps: 200,
            interface_errors: 2,
            link_utilization_pct: 80,
            connection_failures: 3,
            probe_details: {},
          },
        ],
      };

      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: true,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [
          makeAnomaly(1, { source_type: "REAL_AGENT", session_id: UUID_SESS_REAL, device_id: UUID_DEV_REAL }),
          makeAnomaly(2, {
            source_type: "SIMULATED_ENGINE",
            session_id: UUID_SESS_SIM,
            device_id: UUID_DEV_SIM_1,
            severity: "CRITICAL",
            anomaly_type: "DNS_FAILURE_SIGNAL",
            anomaly_score: 0.95,
          }),
        ],
        simulatedDevices: [makeDevice(UUID_DEV_SIM_1, "SIMULATED_ENGINE")],
        simulatedTelemetrySeries: simSeries,
      });

      const onSelect = vi.fn();
      const onSelectPreset = vi.fn();
      const onReset = vi.fn();
      const renderSceneSpy = vi.fn(() => null);

      const { container } = render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          webglSupportedOverride={false}
          renderScene={renderSceneSpy}
          fallbackContent={
            <DetectCss3DStage
              viewModel={vm}
              cameraPreset="chamber"
              selection={{ kind: "none" }}
              reducedMotion
              onSelect={onSelect}
              onSelectCameraPreset={onSelectPreset}
              onResetCameraView={onReset}
            />
          }
        />,
      );

      // Zero WebGL canvas created; shared Css3DSpatialFallback hosts DetectCss3DStage
      expect(renderSceneSpy).not.toHaveBeenCalled();
      expect(container.querySelector("canvas")).toBeNull();
      expect(screen.getByTestId("css3d-spatial-fallback")).toHaveAttribute(
        "data-fallback-reason",
        "webgl-unsupported",
      );

      const stage = screen.getByTestId("detect-css3d-stage");
      expect(stage).toHaveAttribute("data-reduced-motion", "true");

      // Canonical ADR-044 radii displayed
      expect(stage).toHaveTextContent("CRITICAL 1.25u");
      expect(stage).toHaveTextContent("HIGH 2.50u");
      expect(stage).toHaveTextContent("MEDIUM 3.85u");
      expect(stage).toHaveTextContent("LOW / BASELINE 5.25u");

      // Demo Sandbox locks West Real hemisphere while East Simulated hemisphere is interactive
      expect(screen.getByTestId("detect-css3d-demo-lock")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /DNS Resolution Failure/i }));
      expect(onSelect).toHaveBeenCalledWith({
        kind: "anomaly",
        anomalyId: vm.simulatedHemisphere.spatialAnomalies[0].anomaly.id,
        deviceId: UUID_DEV_SIM_1,
        source: "SIMULATED_ENGINE",
      });

      // Fallback camera preset & reset controls work via keyboard/click
      fireEvent.click(screen.getByRole("button", { name: /CAM-04 Tier Core/i }));
      expect(onSelectPreset).toHaveBeenCalledWith("tier_core");
      fireEvent.click(screen.getByRole("button", { name: /Reset spatial focus view/i }));
      expect(onReset).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================================
  // 4. Mobile Experience, Single-Hemisphere Rule & Bottom-Sheet Focus Modal
  // =========================================================================
  describe("4. Mobile Spatial HUD, Single-Hemisphere Rule & SpatialBottomSheet Focus Management", () => {
    it("enforces single-hemisphere scoping, omits desktop dock, and integrates modal SpatialBottomSheet with Escape collapse", () => {
      setViewportWidth(390);
      const props = makeBaseHudProps({
        isMobileViewport: true,
        activeMobileSource: "SIMULATED_ENGINE",
      });

      render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          webglSupportedOverride={false}
          renderScene={() => null}
          fallbackContent={
            <DetectCss3DStage
              viewModel={props.viewModel}
              cameraPreset="chamber"
              selection={{ kind: "none" }}
              isMobileViewport
              activeMobileSource="SIMULATED_ENGINE"
              onSelect={props.onSelect}
              onMobileSourceChange={props.onMobileSourceChange}
            />
          }
          overlay={<DetectSpatialHud {...props} />}
          mobileSheet={{
            title: "PhantomDetect Forensics",
            subtitle: "Simulated Lab Hemisphere",
            defaultSnap: "half",
            content: (
              <DetectMobileSheetContent
                viewModel={props.viewModel}
                isLoading={false}
                listError={null}
                onRetryList={props.onRetryList}
                activeMobileSource="SIMULATED_ENGINE"
                filters={props.filters}
                onSearchChange={props.onSearchChange}
                onSeverityChange={props.onSeverityChange}
                onStatusChange={props.onStatusChange}
                onDetectorMethodChange={props.onDetectorMethodChange}
                onDeviceFilterChange={props.onDeviceFilterChange}
                onPageSortChange={props.onPageSortChange}
                onPageChange={props.onPageChange}
                onPageSizeChange={props.onPageSizeChange}
                activeTab="ledger"
                onTabChange={props.onDockTabChange}
                selection={props.selection}
                onSelect={props.onSelect}
                onFocusEntityIn3D={props.onFocusEntityIn3D}
                selectedDetailLoading={false}
                selectedDetailError={null}
                onInvestigateAnomaly={props.onInvestigateAnomaly}
                sessionValidation={props.sessionValidation}
                scanStatus={props.scanStatus}
                onTriggerDetectionScan={props.onTriggerDetectionScan}
              />
            ),
          }}
        />,
      );

      // Desktop dock omitted on mobile so 3D viewport stays clean; mobile sheet mounted
      expect(screen.queryByTestId("detect-analytical-dock")).not.toBeInTheDocument();
      expect(screen.getByTestId("detect-mobile-sheet-content")).toBeInTheDocument();

      // Single-hemisphere rule in fallback: only Simulated hemisphere rendered while activeMobileSource === SIMULATED_ENGINE
      expect(screen.queryByTestId("detect-css3d-real-hemisphere")).not.toBeInTheDocument();
      expect(screen.getByTestId("detect-css3d-sim-hemisphere")).toBeInTheDocument();

      // Mobile provenance switcher triggers callback cleanly
      const hudScopeGroup = screen.getByRole("group", { name: "Mobile provenance hemisphere" });
      fireEvent.click(within(hudScopeGroup).getByRole("button", { name: "Real Local" }));
      expect(props.onMobileSourceChange).toHaveBeenCalledWith("REAL_AGENT");

      // E643-F06: All 3 mobile tab buttons meet >= 44px touch target height
      const mobileSheetContent = screen.getByTestId("detect-mobile-sheet-content");
      const mobileTabs = within(mobileSheetContent).getAllByRole("tab");
      expect(mobileTabs).toHaveLength(3);
      for (const tab of mobileTabs) {
        expect(tab.className).toContain("min-h-[44px]");
      }

      // E643-F06: Mobile Filters drawer starts collapsed (anomaly cards immediately accessible) and expands on demand
      expect(screen.queryByTestId("detect-mobile-filters-drawer")).not.toBeInTheDocument();
      const filtersToggle = within(mobileSheetContent).getByRole("button", { name: /^Filters$/i });
      expect(filtersToggle).toHaveAttribute("aria-expanded", "false");
      expect(filtersToggle.className).toContain("min-h-[44px]");
      fireEvent.click(filtersToggle);
      expect(filtersToggle).toHaveAttribute("aria-expanded", "true");
      const drawer = screen.getByTestId("detect-mobile-filters-drawer");
      expect(within(drawer).getByLabelText("Search anomalies on mobile")).toBeInTheDocument();
      expect(within(drawer).getByLabelText("Mobile severity filter")).toBeInTheDocument();
      expect(within(drawer).getByLabelText("Mobile status filter")).toBeInTheDocument();
      expect(within(drawer).getByLabelText("Mobile detector tier filter")).toBeInTheDocument();
      expect(within(drawer).getByLabelText("Sort loaded anomaly page")).toBeInTheDocument();

      // E643-F06: Mobile camera controls suppress scrollbar chrome without disabling horizontal scroll
      const mobileCamGroup = screen.getByRole("group", { name: "Hardware inspection camera preset" });
      expect(mobileCamGroup.className).toContain("[scrollbar-width:none]");
      expect(mobileCamGroup.className).toContain("[&::-webkit-scrollbar]:hidden");

      // Expanding SpatialBottomSheet transitions to modal role="dialog" (aria-modal="true") and Escape collapses back
      const expandBtn = screen.getByRole("button", { name: /expand/i });
      fireEvent.click(expandBtn);
      const dialog = screen.getByRole("dialog");
      expect(dialog).toHaveAttribute("aria-modal", "true");

      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
