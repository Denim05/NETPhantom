import { describe, expect, it, vi } from "vitest";
import type {
  AnomalyDetailResponse,
  AnomalySummaryResponse,
  AuthSessionResponse,
  DeviceResponse,
  NetworkDetailResponse,
  SessionSummaryResponse,
  TelemetrySeriesResponse,
} from "@/lib/types";
import presetsSourceRaw from "./detect-presets.ts?raw";
import viewModelSourceRaw from "./detect-view-model.ts?raw";
import layoutSourceRaw from "./detect-layout.ts?raw";
import lifecycleSourceRaw from "./detect-resource-lifecycle.ts?raw";
import {
  cycleDetectDockState,
  DETECT_CAMERA_PRESETS,
  DETECT_HEMISPHERES,
  DETECT_MERIDIAN_MIN_CLEARANCE,
  DETECT_METHOD_VISUALS,
  DETECT_RESPONSIVE_LIMITS,
  DETECT_SELECTABLE_PRESETS,
  DETECT_SEVERITY_RADII,
  DETECT_SEVERITY_VISUALS,
  DETECT_SIGNAL_RIBBON_RADIUS,
  getDetectResponsiveLimits,
  resolveDetectKeyboardAction,
} from "./detect-presets";
import {
  assertBlindDetectRecord,
  buildDetectChamberViewModel,
  classifyDetectApiError,
  discoverAccessibleDetectSessions,
  filterAndSortDetectPageAnomalies,
  isValidUuid,
  reconcileDetectSourceSwitch,
  resolveDetectHardwareAsset,
  validateDetectSessionAction,
} from "./detect-view-model";
import {
  computeDetectChamberLayout,
  enforceHemisphereSeparation,
  polarToCartesian,
  resolveDetectCameraPose,
} from "./detect-layout";
import {
  DetectSceneResourceOwner,
  releaseDetectDirectionalLightShadows,
  type DetectDirectionalLightLike,
} from "./detect-resource-lifecycle";

const UUID_SESS_REAL = "11111111-1111-4111-8111-111111111111";
const UUID_SESS_SIM = "22222222-2222-4222-8222-222222222222";
const UUID_SESS_DEMO = "33333333-3333-4333-8333-333333333333";
const UUID_SESS_FOREIGN = "44444444-4444-4444-8444-444444444444";
const UUID_DEV_REAL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_DEV_SIM_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const UUID_DEV_SIM_2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const UUID_INCIDENT = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const FUTURE_EXPIRES_AT = "2099-01-01T00:00:00Z";
const PAST_EXPIRES_AT = "2020-01-01T00:00:00Z";
const FIXED_NOW_MS = Date.parse("2026-12-27T10:00:00Z");

const OPERATOR_AUTH: AuthSessionResponse = {
  session_mode: "OPERATOR",
  role: "operator",
  user_id: "55555555-5555-4555-8555-555555555555",
  email: "op@netphantom.local",
  display_name: "Lead Operator",
  expires_at: FUTURE_EXPIRES_AT,
  permissions: {
    can_access_real_agents: true,
    can_enroll_agents: true,
    can_run_simulations: true,
    can_use_phantom_ai: true,
    can_modify_settings: true,
    can_view_audit_logs: false,
  },
};

const DEMO_AUTH: AuthSessionResponse = {
  session_mode: "DEMO_SANDBOX",
  role: "demo_viewer",
  user_id: null,
  email: null,
  display_name: "Demo Viewer",
  expires_at: FUTURE_EXPIRES_AT,
  permissions: {
    can_access_real_agents: false,
    can_enroll_agents: false,
    can_run_simulations: true,
    can_use_phantom_ai: true,
    can_modify_settings: false,
    can_view_audit_logs: false,
  },
};

function makeAnomaly(
  idx: number,
  overrides: Partial<AnomalySummaryResponse> = {},
): AnomalySummaryResponse {
  const padded = String(idx).padStart(12, "0");
  return {
    id: `99999999-9999-4999-8999-${padded}`,
    source_type: "SIMULATED_ENGINE",
    session_id: UUID_SESS_SIM,
    device_id: UUID_DEV_SIM_1,
    device_label: `sim-node-${idx}`,
    incident_id: null,
    anomaly_type: "LATENCY_ANOMALY",
    severity: "MEDIUM",
    status: "OPEN",
    detector_method: "ZSCORE_FALLBACK",
    anomaly_score: 0.65,
    detected_at: new Date(FIXED_NOW_MS - idx * 1000).toISOString(),
    ...overrides,
  };
}

describe("Milestone 6.4.3 — Stage A: Pure TypeScript Foundation & Domain Logic", () => {
  // =========================================================================
  // 1. Static Architectural Boundary Audit
  // =========================================================================
  describe("1. Static Architectural Invariants (Zero Three.js, React, DOM, or unsafe any)", () => {
    const stageASources: readonly [string, string][] = [
      ["detect-presets.ts", presetsSourceRaw],
      ["detect-view-model.ts", viewModelSourceRaw],
      ["detect-layout.ts", layoutSourceRaw],
      ["detect-resource-lifecycle.ts", lifecycleSourceRaw],
    ];

    it("contains ZERO static Three.js, React, R3F, Drei, circular imports, or browser DOM globals across all Stage A modules", () => {
      for (const [name, src] of stageASources) {
        expect(src, `${name} must not import three`).not.toMatch(/from\s+["']three["']/);
        expect(src, `${name} must not import @react-three`).not.toMatch(/from\s+["']@react-three/);
        expect(src, `${name} must not import react`).not.toMatch(/from\s+["']react["']/);
        expect(src, `${name} must not reference window/document globals`).not.toMatch(
          /\b(window|document)\./,
        );
        expect(src, `${name} must not suppress TypeScript errors`).not.toMatch(
          /@ts-(ignore|expect-error|nocheck)/,
        );
        expect(src, `${name} must not introduce explicit any`).not.toMatch(/:\s*any\b/);
      }

      // Acyclic DAG invariant: presets -> (no sibling); view-model -> presets; layout -> presets + view-model; lifecycle -> (standalone)
      expect(presetsSourceRaw).not.toMatch(/from\s+["']\.\/detect-/);
      expect(viewModelSourceRaw).not.toMatch(/from\s+["']\.\/detect-(layout|resource-lifecycle)/);
      expect(lifecycleSourceRaw).not.toMatch(/from\s+["']\.\/detect-/);
      expect(lifecycleSourceRaw).not.toMatch(/overview-resource-lifecycle/);
    });
  });

  // =========================================================================
  // 2. Canonical Presets, Radii, Hemispheres & Responsive Limits
  // =========================================================================
  describe("2. Canonical Presets (ADR-044 / ADR-046)", () => {
    it("enforces exact canonical ADR-044 severity-ring radii without alternate values", () => {
      expect(DETECT_SEVERITY_RADII.CRITICAL).toBe(1.25);
      expect(DETECT_SEVERITY_RADII.HIGH).toBe(2.5);
      expect(DETECT_SEVERITY_RADII.MEDIUM).toBe(3.85);
      expect(DETECT_SEVERITY_RADII.LOW).toBe(5.25);
      expect(DETECT_SEVERITY_RADII.HEALTHY).toBe(5.25);
      expect(DETECT_SIGNAL_RIBBON_RADIUS).toBe(6.2);
      expect(DETECT_MERIDIAN_MIN_CLEARANCE).toBe(0.45);

      // Visual metadata maps match canonical radii exactly
      expect(DETECT_SEVERITY_VISUALS.CRITICAL.ringRadius).toBe(1.25);
      expect(DETECT_SEVERITY_VISUALS.HIGH.ringRadius).toBe(2.5);
      expect(DETECT_SEVERITY_VISUALS.MEDIUM.ringRadius).toBe(3.85);
      expect(DETECT_SEVERITY_VISUALS.LOW.ringRadius).toBe(5.25);
      expect(DETECT_METHOD_VISUALS.RULE_THRESHOLD.tierCode).toBe("TIER_A");
      expect(DETECT_METHOD_VISUALS.ZSCORE_FALLBACK.tierCode).toBe("TIER_B");
      expect(DETECT_METHOD_VISUALS.ISOLATION_FOREST.tierCode).toBe("TIER_C");
    });

    it("defines unique CAM-01 through CAM-05 presets with non-duplicate shortcut keys", () => {
      const presets = Object.values(DETECT_CAMERA_PRESETS);
      expect(presets).toHaveLength(5);
      expect(new Set(presets.map((p) => p.code)).size).toBe(5);
      expect(new Set(presets.map((p) => p.id)).size).toBe(5);

      const shortcuts = DETECT_SELECTABLE_PRESETS.map((p) => p.shortcutKey);
      expect(shortcuts).toEqual(["1", "2", "3", "4"]);
      expect(DETECT_CAMERA_PRESETS.entity_focus.shortcutKey).toBeNull();
    });

    it("separates REAL_AGENT (West, signX=-1) and SIMULATED_ENGINE (East, signX=+1) hemispheres", () => {
      expect(DETECT_HEMISPHERES.REAL_AGENT.side).toBe("west");
      expect(DETECT_HEMISPHERES.REAL_AGENT.signX).toBe(-1);
      expect(DETECT_HEMISPHERES.SIMULATED_ENGINE.side).toBe("east");
      expect(DETECT_HEMISPHERES.SIMULATED_ENGINE.signX).toBe(1);
    });

    it("enforces responsive spatial caps (24 desktop/tablet, 12 mobile) and mobile shadow disable", () => {
      expect(getDetectResponsiveLimits("desktop").maxSpatialAnomalies).toBe(24);
      expect(getDetectResponsiveLimits("tablet").maxSpatialAnomalies).toBe(24);
      expect(getDetectResponsiveLimits("mobile").maxSpatialAnomalies).toBe(12);
      expect(DETECT_RESPONSIVE_LIMITS.mobile.shadowsEnabled).toBe(false);
      expect(DETECT_RESPONSIVE_LIMITS.mobile.shadowMapSize).toBe(0);
      expect(DETECT_RESPONSIVE_LIMITS.mobile.drawCallBudget).toBe(50);
    });
  });

  // =========================================================================
  // 3. Pure View Models, Prioritization, Caps & Data Integrity
  // =========================================================================
  describe("3. View Models, Bounded Caps & Data Integrity (ADR-012 / ADR-045 / ADR-046)", () => {
    it("produces deterministic view models, prioritizes severity accurately, caps 24 desktop / 12 mobile, and preserves full collection", () => {
      const mixed: AnomalySummaryResponse[] = [];
      for (let i = 1; i <= 30; i++) {
        const sev =
          i <= 4 ? "CRITICAL" : i <= 12 ? "HIGH" : i <= 22 ? "MEDIUM" : "LOW";
        const status = i === 29 || i === 30 ? "RESOLVED" : "OPEN";
        mixed.push(
          makeAnomaly(i, {
            severity: sev,
            status,
            anomaly_score: Number((0.4 + (i % 6) * 0.1).toFixed(2)),
            source_type: i % 5 === 0 ? "REAL_AGENT" : "SIMULATED_ENGINE",
            session_id: i % 5 === 0 ? UUID_SESS_REAL : UUID_SESS_SIM,
            device_id: i % 5 === 0 ? UUID_DEV_REAL : i % 2 === 0 ? UUID_DEV_SIM_2 : UUID_DEV_SIM_1,
          }),
        );
      }

      // Select a LOW resolved anomaly (#30) to confirm selected anomaly is always promoted to slot #1
      const selectedId = mixed[29].id;
      const vmDesktop1 = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: mixed,
        selection: {
          kind: "anomaly",
          anomalyId: selectedId,
          deviceId: mixed[29].device_id,
          source: mixed[29].source_type,
        },
      });
      const vmDesktop2 = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: mixed,
        selection: {
          kind: "anomaly",
          anomalyId: selectedId,
          deviceId: mixed[29].device_id,
          source: mixed[29].source_type,
        },
      });

      // Strictly deterministic output
      expect(vmDesktop1).toEqual(vmDesktop2);

      // Full collection preserved outside spatial cap
      expect(vmDesktop1.allNormalizedAnomalies).toHaveLength(30);
      expect(vmDesktop1.spatialAnomalies).toHaveLength(24);
      expect(vmDesktop1.overflowAnomalyCount).toBe(6);

      // Selected anomaly is guaranteed in slot 0, followed by CRITICAL before HIGH/MEDIUM/LOW
      expect(vmDesktop1.spatialAnomalies[0].anomaly.id).toBe(selectedId);
      expect(vmDesktop1.spatialAnomalies[1].anomaly.severity).toBe("CRITICAL");
      expect(vmDesktop1.spatialAnomalies[1].anomaly.isScoreUncalibrated).toBe(true);
      expect(vmDesktop1.spatialAnomalies[1].anomaly.detailState).toBe("not_loaded");
      expect(vmDesktop1.spatialAnomalies[1].anomaly.detailEvidence).toBeNull();

      // Provenance separation preserved across hemispheres
      expect(vmDesktop1.realHemisphere.allAnomalies.every((a) => a.sourceType === "REAL_AGENT")).toBe(true);
      expect(
        vmDesktop1.simulatedHemisphere.allAnomalies.every((a) => a.sourceType === "SIMULATED_ENGINE"),
      ).toBe(true);

      // Mobile strictly capped at 12 while preserving all 30 normalized items
      const vmMobile = buildDetectChamberViewModel({
        viewportTier: "mobile",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: mixed,
      });
      expect(vmMobile.spatialAnomalies).toHaveLength(12);
      expect(vmMobile.allNormalizedAnomalies).toHaveLength(30);
      expect(vmMobile.overflowAnomalyCount).toBe(18);
    });

    it("enforces ADR-012 deep blindness, Demo Sandbox isolation, and P64-CRIT-01 Real-host asset honesty", () => {
      expect(() =>
        assertBlindDetectRecord({ id: "1", fault_handle_id: "secret-handle" }),
      ).toThrow(/ADR-012 Violation/);
      expect(() =>
        assertBlindDetectRecord({ id: "1", fault_type: "DNS_FAILURE" }),
      ).toThrow(/ADR-012 Violation/);
      expect(() =>
        assertBlindDetectRecord({
          id: "1",
          observed_snapshot: { nested: { ground_truth: "DNS_OUTAGE" } },
        }),
      ).toThrow(/ADR-012 Violation/);
      expect(() =>
        assertBlindDetectRecord({
          id: "1",
          items: [{ fault_id: "hidden-fault-uuid" }],
        }),
      ).toThrow(/ADR-012 Violation/);

      // Demo Sandbox locks Real hemisphere and filters out any leaked REAL_AGENT row
      const realRow = makeAnomaly(1, {
        source_type: "REAL_AGENT",
        session_id: UUID_SESS_REAL,
        device_id: UUID_DEV_REAL,
      });
      const simRow = makeAnomaly(2, {
        source_type: "SIMULATED_ENGINE",
        session_id: UUID_SESS_SIM,
        device_id: UUID_DEV_SIM_1,
      });
      const demoVm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: true,
        sourceFilter: "REAL_AGENT",
        anomalies: [realRow, simRow],
      });
      expect(demoVm.sourceFilter).toBe("SIMULATED_ENGINE");
      expect(demoVm.realHemisphere.isLockedInDemo).toBe(true);
      expect(demoVm.realHemisphere.allAnomalies).toHaveLength(0);
      expect(demoVm.simulatedHemisphere.allAnomalies).toHaveLength(1);
      expect(demoVm.integrityIssues.some((i) => i.code === "DEMO_REAL_RECORD_FILTERED")).toBe(true);

      // P64-CRIT-01: NP-3D-CGW-01 is strictly prohibited for REAL_AGENT devices
      const realDeviceWithCgwMeta: DeviceResponse = {
        id: UUID_DEV_REAL,
        source_type: "REAL_AGENT",
        agent_registration_id: "77777777-7777-4777-8777-777777777777",
        simulation_node_id: null,
        name: "Local Gateway",
        device_type: "ROUTER",
        primary_ip: "192.168.1.1",
        os_platform: "Windows",
        status: "ONLINE",
        metadata: { hardware_profile: "NP-3D-CGW-01" },
        last_seen_at: "2026-12-27T09:59:00Z",
        created_at: "2026-12-27T09:00:00Z",
      };
      expect(resolveDetectHardwareAsset("REAL_AGENT", realDeviceWithCgwMeta)).toBe("NP-3D-GW-01");
      expect(
        resolveDetectHardwareAsset("SIMULATED_ENGINE", {
          ...realDeviceWithCgwMeta,
          source_type: "SIMULATED_ENGINE",
        }),
      ).toBe("NP-3D-CGW-01");
    });

    it("handles malformed, duplicate, unknown-severity, and unsupported-method records without faking healthy status", () => {
      const dupOlder = makeAnomaly(1, {
        severity: "MEDIUM",
        anomaly_score: 0.55,
        detected_at: "2026-12-27T09:00:00Z",
      });
      const dupNewer = makeAnomaly(1, {
        severity: "CRITICAL",
        anomaly_score: 0.94,
        detected_at: "2026-12-27T09:05:00Z",
      });
      const unknownSevAndMethod = makeAnomaly(2, {
        severity: "EXTREME_UNKNOWN" as AnomalySummaryResponse["severity"],
        status: "UNRECOGNIZED_STATUS" as AnomalySummaryResponse["status"],
        detector_method: "EXPERIMENTAL_V9" as AnomalySummaryResponse["detector_method"],
        device_id: UUID_DEV_SIM_2,
        anomaly_score: 0.77,
      });
      const invalidScore = makeAnomaly(3, { anomaly_score: Number.NaN });
      const invalidTime = makeAnomaly(4, { detected_at: "not-a-timestamp" });
      const missingSession = makeAnomaly(5, { session_id: "" });

      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [dupOlder, dupNewer, unknownSevAndMethod, invalidScore, invalidTime, missingSession],
        isStale: true,
        lastSyncAt: "2026-12-27T09:00:00Z",
      });

      // Valid deduplicated items: #1 (newer CRITICAL won) and #2 (retained honestly as UNKNOWN)
      expect(vm.allNormalizedAnomalies).toHaveLength(2);
      const item1 = vm.allNormalizedAnomalies.find((a) => a.id === dupNewer.id)!;
      expect(item1.severity).toBe("CRITICAL");
      expect(item1.anomalyScore).toBe(0.94);

      const item2 = vm.allNormalizedAnomalies.find((a) => a.id === unknownSevAndMethod.id)!;
      expect(item2.severity).toBe("UNKNOWN");
      expect(item2.isUnknownSeverity).toBe(true);
      expect(item2.isUnknownStatus).toBe(true);
      expect(item2.isResolved).toBe(false);
      expect(item2.detectorMethod).toBe("UNSUPPORTED");
      expect(item2.isUnsupportedDetectorMethod).toBe(true);

      // Device holding an unknown-severity/unknown-status anomaly is NEVER marked HEALTHY
      const dev2 = vm.simulatedHemisphere.devices.find((d) => d.deviceId === UUID_DEV_SIM_2)!;
      expect(dev2.highestSeverity).toBe("UNKNOWN");

      const codes = new Set(vm.integrityIssues.map((i) => i.code));
      expect(codes.has("DUPLICATE_ANOMALY_ID")).toBe(true);
      expect(codes.has("UNKNOWN_SEVERITY")).toBe(true);
      expect(codes.has("UNKNOWN_WORKFLOW_STATUS")).toBe(true);
      expect(codes.has("UNSUPPORTED_DETECTOR_METHOD")).toBe(true);
      expect(codes.has("INVALID_ANOMALY_SCORE")).toBe(true);
      expect(codes.has("INVALID_TIMESTAMP")).toBe(true);
      expect(codes.has("MISSING_REQUIRED_IDENTIFIER")).toBe(true);
      expect(vm.isStale).toBe(true);
      expect(vm.freshnessState).toBe("stale");

      // Empty collection yields explicit "empty" freshnessState and zero fabricated waves/devices
      const emptyVm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [],
      });
      expect(emptyVm.freshnessState).toBe("empty");
      expect(emptyVm.allNormalizedAnomalies).toHaveLength(0);
      expect(emptyVm.realHemisphere.signalRibbonPoints).toHaveLength(0);
      expect(emptyVm.simulatedHemisphere.signalRibbonPoints).toHaveLength(0);
    });

    it("parses on-demand AnomalyDetailResponse without fabricating missing baseline or sigma keys", () => {
      const row = makeAnomaly(10, {
        severity: "HIGH",
        incident_id: UUID_INCIDENT,
        anomaly_score: 0.86,
      });
      const peer = makeAnomaly(11, {
        severity: "MEDIUM",
        incident_id: UUID_INCIDENT,
        device_id: UUID_DEV_SIM_2,
        anomaly_score: 0.62,
      });
      const detail: AnomalyDetailResponse = {
        ...row,
        baseline_snapshot: {
          sample_count: 24,
          cold_start_active: false,
          medians: { latency_avg_ms: 18.2 },
          mads: { latency_avg_ms: 2.1 },
        },
        observed_snapshot: {
          latency_avg_ms: 142.5,
          dns_rcode: "TIMEOUT",
        },
        feature_contributions: {
          latency_avg_ms: 6.4,
          jitter_ms: 1.2,
          bad_metric: Number.NaN,
        },
      };

      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [row, peer],
        selectedAnomalyDetail: detail,
        selection: {
          kind: "anomaly",
          anomalyId: row.id,
          deviceId: row.device_id,
          source: row.source_type,
        },
      });

      expect(vm.selectedAnomaly?.detailState).toBe("loaded");
      expect(vm.selectedAnomaly?.detailEvidence?.baselineSampleCount).toBe(24);
      expect(vm.selectedAnomaly?.detailEvidence?.coldStartActive).toBe(false);
      expect(vm.selectedAnomaly?.detailEvidence?.featureContributions).toHaveLength(2);
      expect(vm.selectedAnomaly?.detailEvidence?.featureContributions[0].feature).toBe("latency_avg_ms");
      expect(vm.selectedAnomaly?.detailEvidence?.featureContributions[0].exceedsBalancedThreshold).toBe(true);
      expect(vm.selectedAnomaly?.detailEvidence?.observedDnsRcode).toBe("TIMEOUT");
      expect(vm.correlatedPeerAnomalyIds).toEqual([peer.id]);
      expect(vm.integrityIssues.some((i) => i.code === "MALFORMED_DETAIL_METRIC")).toBe(true);

      // Page search & sort helper works deterministically
      const sorted = filterAndSortDetectPageAnomalies(vm.allNormalizedAnomalies, "", "score_desc");
      expect(sorted[0].id).toBe(row.id);
    });
  });

  // =========================================================================
  // 4. Deterministic Spatial Layout, Hemisphere Separation & Collisions
  // =========================================================================
  describe("4. Deterministic Polar Spatial Layout (ADR-044)", () => {
    it("places REAL_AGENT strictly in West (X <= -0.45) and SIMULATED_ENGINE strictly in East (X >= +0.45) on canonical radii", () => {
      const anomalies = [
        makeAnomaly(1, {
          source_type: "REAL_AGENT",
          session_id: UUID_SESS_REAL,
          device_id: UUID_DEV_REAL,
          severity: "CRITICAL",
          anomaly_score: 0.95,
        }),
        makeAnomaly(2, {
          source_type: "SIMULATED_ENGINE",
          session_id: UUID_SESS_SIM,
          device_id: UUID_DEV_SIM_1,
          severity: "HIGH",
          anomaly_score: 0.82,
        }),
        makeAnomaly(3, {
          source_type: "SIMULATED_ENGINE",
          session_id: UUID_SESS_SIM,
          device_id: UUID_DEV_SIM_1,
          severity: "MEDIUM",
          anomaly_score: 0.61,
        }),
        makeAnomaly(4, {
          source_type: "SIMULATED_ENGINE",
          session_id: UUID_SESS_SIM,
          device_id: UUID_DEV_SIM_2,
          severity: "LOW",
          anomaly_score: 0.48,
        }),
      ];

      const simSeries: TelemetrySeriesResponse = {
        source_type: "SIMULATED_ENGINE",
        window: "1h",
        device_id: null,
        agent_id: null,
        limit: 120,
        total: 2,
        generated_at: "2026-12-27T10:00:00Z",
        items: [
          {
            id: 1,
            source_type: "SIMULATED_ENGINE",
            session_id: UUID_SESS_SIM,
            device_id: UUID_DEV_SIM_1,
            recorded_at: "2026-12-27T09:58:00Z",
            latency_avg_ms: 25,
            latency_p95_ms: 35,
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
            recorded_at: "2026-12-27T09:59:59Z",
            latency_avg_ms: 180,
            latency_p95_ms: 210,
            jitter_ms: 14,
            packet_loss_pct: 12,
            gateway_rtt_ms: 4,
            gateway_loss_pct: 0,
            dns_rtt_ms: 120,
            dns_rcode: "TIMEOUT",
            dns_resolver: "10.0.0.53",
            internet_reachable: true,
            throughput_rx_kbps: 400,
            throughput_tx_kbps: 200,
            interface_errors: 1,
            link_utilization_pct: 82,
            connection_failures: 2,
            probe_details: {},
          },
        ],
      };

      const simNetwork: NetworkDetailResponse = {
        id: "66666666-6666-4666-8666-666666666666",
        source_type: "SIMULATED_ENGINE",
        name: "Preset Topology",
        description: "Test",
        is_preset: true,
        preset_key: "dns_outage",
        schema_version: "1.0",
        default_seed: 42,
        canvas_viewport: {},
        nodes: [
          {
            id: "n1",
            device_id: UUID_DEV_SIM_1,
            node_key: "gw-1",
            label: "Gateway 1",
            node_type: "router",
            ip_label: "10.0.0.1",
            pos_x: 0,
            pos_y: 0,
            base_latency_ms: 5,
            capacity_mbps: 1000,
            hardware_profile: "NP-3D-RTR-01",
            dns_node_key: null,
            target_server_keys: [],
            traffic_demand_mbps: 10,
            is_gateway: true,
            default_rcode: "NOERROR",
            config: {},
          },
          {
            id: "n2",
            device_id: UUID_DEV_SIM_2,
            node_key: "srv-1",
            label: "Server 1",
            node_type: "server",
            ip_label: "10.0.0.10",
            pos_x: 1,
            pos_y: 0,
            base_latency_ms: 10,
            capacity_mbps: 1000,
            hardware_profile: "NP-3D-SRV-01",
            dns_node_key: null,
            target_server_keys: [],
            traffic_demand_mbps: 10,
            is_gateway: false,
            default_rcode: "NOERROR",
            config: {},
          },
        ],
        links: [
          {
            id: "l1",
            link_key: "gw-to-srv",
            source_node_id: "n1",
            target_node_id: "n2",
            source_node_key: "gw-1",
            target_node_key: "srv-1",
            bandwidth_mbps: 1000,
            base_latency_ms: 5,
            base_jitter_ms: 1,
            base_packet_loss_pct: 0,
            initial_state: "UP",
          },
        ],
        warnings: [],
        created_at: "2026-12-27T09:00:00Z",
        updated_at: "2026-12-27T09:00:00Z",
      };

      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies,
        simulatedTelemetrySeries: simSeries,
        simulatedNetwork: simNetwork,
      });

      const layout1 = computeDetectChamberLayout(vm);
      const layout2 = computeDetectChamberLayout(vm);
      expect(layout1).toEqual(layout2); // deterministic stability

      // Hemisphere separation & canonical radii
      const realDev = layout1.devices.find((d) => d.sourceType === "REAL_AGENT")!;
      expect(realDev.radius).toBe(1.25); // CRITICAL
      expect(realDev.position[0]).toBeLessThanOrEqual(-DETECT_MERIDIAN_MIN_CLEARANCE);

      const simDev1 = layout1.devices.find((d) => d.deviceId === UUID_DEV_SIM_1)!;
      const simDev2 = layout1.devices.find((d) => d.deviceId === UUID_DEV_SIM_2)!;
      expect(simDev1.radius).toBe(2.5); // HIGH
      expect(simDev2.radius).toBe(5.25); // LOW
      expect(simDev1.position[0]).toBeGreaterThanOrEqual(DETECT_MERIDIAN_MIN_CLEARANCE);
      expect(simDev2.position[0]).toBeGreaterThanOrEqual(DETECT_MERIDIAN_MIN_CLEARANCE);

      // Multi-anomaly pillars on same device (UUID_DEV_SIM_1) get distinct non-overlapping positions
      const dev1Pillars = layout1.anomalyPillars.filter((p) => p.deviceId === UUID_DEV_SIM_1);
      expect(dev1Pillars).toHaveLength(2);
      expect(dev1Pillars[0].position).not.toEqual(dev1Pillars[1].position);
      for (const p of dev1Pillars) {
        expect(p.position[0]).toBeGreaterThanOrEqual(DETECT_MERIDIAN_MIN_CLEARANCE);
      }

      // Real ribbon empty (zero fabricated waves), Sim ribbon has 2 genuine points along R=6.2u
      expect(layout1.realRibbonVertices).toHaveLength(0);
      expect(layout1.simulatedRibbonVertices).toHaveLength(2);
      expect(layout1.conduits).toHaveLength(1);
      expect(layout1.realProbeBoundaries).toHaveLength(3);

      // Mobile renders ONLY active hemisphere
      const mobileVm = buildDetectChamberViewModel({
        viewportTier: "mobile",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies,
      });
      const mobileSimOnly = computeDetectChamberLayout(mobileVm, "SIMULATED_ENGINE");
      expect(mobileSimOnly.devices.every((d) => d.sourceType === "SIMULATED_ENGINE")).toBe(true);

      // Camera pose resolver for CAM-01..CAM-05 verifies exact coordinates and entity focus
      const focusPose = resolveDetectCameraPose({
        preset: "entity_focus",
        selection: {
          kind: "anomaly",
          anomalyId: anomalies[0].id,
          deviceId: UUID_DEV_REAL,
          source: "REAL_AGENT",
        },
        positionIndex: layout1.positionIndex,
        viewportTier: "desktop",
      });
      expect(focusPose.target[0]).toBe(layout1.positionIndex.get(`anomaly:${anomalies[0].id}`)![0]);

      const tierCorePose = resolveDetectCameraPose({
        preset: "tier_core",
        selection: { kind: "none" },
        positionIndex: layout1.positionIndex,
        viewportTier: "desktop",
      });
      expect(tierCorePose).toEqual({ position: [0, 3.2, -1.2], target: [0, 1, -5.4] });

      // Order-independence: reversing input array order produces identical layout coordinates
      const vmReversed = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [...anomalies].reverse(),
        simulatedTelemetrySeries: simSeries,
        simulatedNetwork: simNetwork,
      });
      expect(computeDetectChamberLayout(vmReversed)).toEqual(layout1);
    });

    it("applies collision staggering on crowded CRITICAL ring and sanitizes non-finite inputs safely", () => {
      const crowded: AnomalySummaryResponse[] = Array.from({ length: 6 }, (_, i) =>
        makeAnomaly(i + 1, {
          severity: "CRITICAL",
          device_id: `cccccccc-0000-4000-8000-00000000000${i + 1}`,
        }),
      );
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: crowded,
      });
      const layout = computeDetectChamberLayout(vm);
      expect(layout.devices.some((d) => d.staggeredBandOffset !== 0)).toBe(true);

      // Every coordinate pair is unique and finite
      const coords = new Set(layout.devices.map((d) => d.position.join(",")));
      expect(coords.size).toBe(6);

      // Non-finite input guard
      const safePolar = polarToCartesian(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN);
      expect(safePolar.every((v) => Number.isFinite(v))).toBe(true);
      const safeReal = enforceHemisphereSeparation([Number.NaN, 0, 0], "REAL_AGENT");
      expect(safeReal[0]).toBeLessThanOrEqual(-DETECT_MERIDIAN_MIN_CLEARANCE);
    });
  });

  // =========================================================================
  // 5. Provenance & Session Selection / Validation Contract
  // =========================================================================
  describe("5. Provenance & Session Validation Contract (Doc 05 §4)", () => {
    const simSessions: SessionSummaryResponse[] = [
      {
        session_id: UUID_SESS_SIM,
        network_id: "66666666-6666-4666-8666-666666666666",
        source_type: "SIMULATED_ENGINE",
        status: "RUNNING",
        current_tick: 12,
        prng_seed: 42,
        tick_interval_ms: 1000,
        speed_multiplier: 1,
        is_demo_sandbox: false,
        started_at: "2026-12-27T09:50:00Z",
        last_activity_at: "2026-12-27T09:59:00Z",
        ended_at: null,
      },
      {
        session_id: UUID_SESS_DEMO,
        network_id: "66666666-6666-4666-8666-666666666666",
        source_type: "SIMULATED_ENGINE",
        status: "RUNNING",
        current_tick: 8,
        prng_seed: 42,
        tick_interval_ms: 1000,
        speed_multiplier: 1,
        is_demo_sandbox: true,
        started_at: "2026-12-27T09:52:00Z",
        last_activity_at: "2026-12-27T09:59:30Z",
        ended_at: null,
      },
    ];

    const realSeries: TelemetrySeriesResponse = {
      source_type: "REAL_AGENT",
      window: "1h",
      device_id: UUID_DEV_REAL,
      agent_id: null,
      limit: 120,
      total: 1,
      generated_at: "2026-12-27T10:00:00Z",
      items: [
        {
          id: 101,
          source_type: "REAL_AGENT",
          session_id: UUID_SESS_REAL,
          device_id: UUID_DEV_REAL,
          recorded_at: "2026-12-27T09:59:40Z",
          latency_avg_ms: 14,
          latency_p95_ms: 18,
          jitter_ms: 1,
          packet_loss_pct: 0,
          gateway_rtt_ms: 2,
          gateway_loss_pct: 0,
          dns_rtt_ms: 12,
          dns_rcode: "NOERROR",
          dns_resolver: "1.1.1.1",
          internet_reachable: true,
          throughput_rx_kbps: 500,
          throughput_tx_kbps: 250,
          interface_errors: 0,
          link_utilization_pct: null,
          connection_failures: 0,
          probe_details: {},
        },
      ],
    };

    it("validates Operator REAL_AGENT & SIMULATED_ENGINE sessions and rejects Demo cross-access", () => {
      const opAccessible = discoverAccessibleDetectSessions({
        auth: OPERATOR_AUTH,
        simSessions,
        realTelemetrySeries: realSeries,
        nowMs: FIXED_NOW_MS,
      });

      expect(opAccessible.defaultRealSession?.sessionId).toBe(UUID_SESS_REAL);
      expect(opAccessible.defaultRealSession?.discoveryOrigin).toBe("real_telemetry_series");
      // Operator excludes Demo Sandbox session
      expect(opAccessible.simulatedSessions.map((s) => s.sessionId)).toEqual([UUID_SESS_SIM]);

      const validReal = validateDetectSessionAction({
        auth: OPERATOR_AUTH,
        accessible: opAccessible,
        requestedSessionId: UUID_SESS_REAL,
        expectedSource: "REAL_AGENT",
        nowMs: FIXED_NOW_MS,
      });
      expect(validReal.valid).toBe(true);

      const validSim = validateDetectSessionAction({
        auth: OPERATOR_AUTH,
        accessible: opAccessible,
        requestedSessionId: UUID_SESS_SIM,
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(validSim.valid).toBe(true);

      // Provenance mismatch rejected
      const mismatch = validateDetectSessionAction({
        auth: OPERATOR_AUTH,
        accessible: opAccessible,
        requestedSessionId: UUID_SESS_REAL,
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(mismatch).toMatchObject({ valid: false, code: "PROVENANCE_MISMATCH" });

      // Foreign valid UUID is NOT trusted merely because it is well-formed
      expect(isValidUuid(UUID_SESS_FOREIGN)).toBe(true);
      const foreign = validateDetectSessionAction({
        auth: OPERATOR_AUTH,
        accessible: opAccessible,
        requestedSessionId: UUID_SESS_FOREIGN,
        expectedSource: "ALL",
        nowMs: FIXED_NOW_MS,
      });
      expect(foreign).toMatchObject({ valid: false, code: "SESSION_NOT_ACCESSIBLE" });
    });

    it("permits Demo Sandbox scan on own Demo simulated session and rejects REAL_AGENT, missing, malformed, and expired sessions", () => {
      const demoAccessible = discoverAccessibleDetectSessions({
        auth: DEMO_AUTH,
        simSessions,
        realTelemetrySeries: realSeries,
        nowMs: FIXED_NOW_MS,
      });

      expect(demoAccessible.realSessions).toHaveLength(0);
      expect(demoAccessible.simulatedSessions.map((s) => s.sessionId)).toEqual([UUID_SESS_DEMO]);

      const demoValid = validateDetectSessionAction({
        auth: DEMO_AUTH,
        accessible: demoAccessible,
        requestedSessionId: UUID_SESS_DEMO,
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(demoValid.valid).toBe(true);

      const demoRealRejected = validateDetectSessionAction({
        auth: DEMO_AUTH,
        accessible: demoAccessible,
        requestedSessionId: UUID_SESS_REAL,
        expectedSource: "REAL_AGENT",
        nowMs: FIXED_NOW_MS,
      });
      expect(demoRealRejected).toMatchObject({ valid: false, code: "DEMO_REAL_FORBIDDEN" });

      const missing = validateDetectSessionAction({
        auth: DEMO_AUTH,
        accessible: demoAccessible,
        requestedSessionId: "   ",
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(missing).toMatchObject({ valid: false, code: "MISSING_SESSION_ID" });

      const malformed = validateDetectSessionAction({
        auth: DEMO_AUTH,
        accessible: demoAccessible,
        requestedSessionId: "not-a-uuid",
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(malformed).toMatchObject({ valid: false, code: "MALFORMED_SESSION_ID" });

      const expired = validateDetectSessionAction({
        auth: { ...OPERATOR_AUTH, expires_at: PAST_EXPIRES_AT },
        accessible: demoAccessible,
        requestedSessionId: UUID_SESS_DEMO,
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(expired).toMatchObject({ valid: false, code: "AUTH_SESSION_EXPIRED" });

      // Unauthenticated user and Operator targeting a Demo Sandbox session are both rejected
      const unauth = validateDetectSessionAction({
        auth: null,
        accessible: demoAccessible,
        requestedSessionId: UUID_SESS_DEMO,
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(unauth).toMatchObject({ valid: false, code: "UNAUTHENTICATED" });

      const opTargetingDemo = validateDetectSessionAction({
        auth: OPERATOR_AUTH,
        accessible: demoAccessible,
        requestedSessionId: UUID_SESS_DEMO,
        expectedSource: "SIMULATED_ENGINE",
        nowMs: FIXED_NOW_MS,
      });
      expect(opTargetingDemo).toMatchObject({ valid: false, code: "SESSION_NOT_ACCESSIBLE" });
    });

    it("clears incompatible session/device/selection on source switch and classifies API errors", () => {
      const switched = reconcileDetectSourceSwitch(
        {
          sourceFilter: "REAL_AGENT",
          selectedSessionId: UUID_SESS_REAL,
          selectedSessionSource: "REAL_AGENT",
          selectedDeviceId: UUID_DEV_REAL,
          selectedDeviceSource: "REAL_AGENT",
          selection: {
            kind: "anomaly",
            anomalyId: "a-1",
            deviceId: UUID_DEV_REAL,
            source: "REAL_AGENT",
          },
          page: 3,
        },
        "SIMULATED_ENGINE",
        false,
      );
      expect(switched.sourceFilter).toBe("SIMULATED_ENGINE");
      expect(switched.selectedSessionId).toBeNull();
      expect(switched.selectedDeviceId).toBeNull();
      expect(switched.selection).toEqual({ kind: "none" });
      expect(switched.page).toBe(1);
      expect(switched.clearedIncompatibleSelection).toBe(true);
      expect(switched.clearedIncompatibleSession).toBe(true);

      expect(classifyDetectApiError({ status: 401 }).shouldRedirectToLogin).toBe(true);
      expect(classifyDetectApiError({ status: 403 }).shouldClearSessionSelection).toBe(true);
      expect(classifyDetectApiError({ status: 404 }).shouldClearSessionSelection).toBe(true);
      expect(classifyDetectApiError({ status: 429 }).retryable).toBe(true);
    });
  });

  // =========================================================================
  // 6. Pure Keyboard Interaction Guards & Shortcut Resolver
  // =========================================================================
  describe("6. Pure Keyboard Interaction Logic (NP-M643-04 §2)", () => {
    it("handles 1-4 presets, preserves activePreset on R reset, cycles anomalies, and toggles inspector/dock", () => {
      expect(
        resolveDetectKeyboardAction({ key: "2", activePreset: "chamber" }),
      ).toEqual({ kind: "select_preset", preset: "critical_core" });

      // R preserves activePreset (critical_core) rather than jumping back to CAM-01 chamber
      expect(
        resolveDetectKeyboardAction({ key: "r", activePreset: "critical_core" }),
      ).toEqual({ kind: "reset_active_preset", activePreset: "critical_core" });

      expect(
        resolveDetectKeyboardAction({
          key: "]",
          activePreset: "chamber",
          selectedAnomalyId: "a1",
          anomalyIdsInOrder: ["a1", "a2", "a3"],
        }),
      ).toEqual({ kind: "cycle_anomaly", direction: "next", targetAnomalyId: "a2" });

      expect(
        resolveDetectKeyboardAction({
          key: "[",
          activePreset: "chamber",
          selectedAnomalyId: "a1",
          anomalyIdsInOrder: ["a1", "a2", "a3"],
        }),
      ).toEqual({ kind: "cycle_anomaly", direction: "prev", targetAnomalyId: "a3" });

      expect(resolveDetectKeyboardAction({ key: "i", activePreset: "chamber" })).toEqual({
        kind: "toggle_inspector",
      });
      expect(resolveDetectKeyboardAction({ key: "d", activePreset: "chamber" })).toEqual({
        kind: "cycle_dock",
      });
      expect(
        resolveDetectKeyboardAction({ key: "d", activePreset: "chamber", isMobileViewport: true }),
      ).toEqual({ kind: "ignored" });
      expect(cycleDetectDockState("expanded")).toBe("compact");
      expect(cycleDetectDockState("compact")).toBe("collapsed");
      expect(cycleDetectDockState("collapsed")).toBe("expanded");
    });

    it("suppresses shortcuts inside editable elements, modals, modifiers, repeat keys, and duplicate events while preserving Escape", () => {
      expect(
        resolveDetectKeyboardAction({
          key: "2",
          activePreset: "chamber",
          target: { tagName: "INPUT" },
        }),
      ).toEqual({ kind: "suppressed", reason: "editable_focus" });

      expect(
        resolveDetectKeyboardAction({
          key: "r",
          activePreset: "chamber",
          target: { tagName: "TEXTAREA" },
        }),
      ).toEqual({ kind: "suppressed", reason: "editable_focus" });

      expect(
        resolveDetectKeyboardAction({
          key: "1",
          activePreset: "chamber",
          target: { tagName: "SELECT" },
        }),
      ).toEqual({ kind: "suppressed", reason: "editable_focus" });

      expect(
        resolveDetectKeyboardAction({
          key: "i",
          activePreset: "chamber",
          target: { isContentEditable: true },
        }),
      ).toEqual({ kind: "suppressed", reason: "editable_focus" });

      expect(
        resolveDetectKeyboardAction({
          key: "2",
          activePreset: "chamber",
          hasOpenModalDialog: true,
        }),
      ).toEqual({ kind: "suppressed", reason: "modal_focus" });

      // Escape still works inside a modal dialog
      expect(
        resolveDetectKeyboardAction({
          key: "Escape",
          activePreset: "chamber",
          hasOpenModalDialog: true,
        }),
      ).toEqual({ kind: "dismiss" });

      // Modifier, repeat, and duplicate event suppression
      expect(
        resolveDetectKeyboardAction({ key: "r", ctrlKey: true, activePreset: "chamber" }),
      ).toEqual({ kind: "suppressed", reason: "modifier_key" });

      expect(
        resolveDetectKeyboardAction({ key: "1", repeat: true, activePreset: "chamber" }),
      ).toEqual({ kind: "suppressed", reason: "repeat_key" });

      expect(
        resolveDetectKeyboardAction({
          key: "1",
          activePreset: "chamber",
          eventId: "ev-42",
          lastHandledEventId: "ev-42",
        }),
      ).toEqual({ kind: "suppressed", reason: "duplicate_event" });

      expect(
        resolveDetectKeyboardAction({
          key: "1",
          activePreset: "chamber",
          isComposing: true,
        }),
      ).toEqual({ kind: "suppressed", reason: "ime_composing" });

      expect(
        resolveDetectKeyboardAction({
          key: "2",
          activePreset: "chamber",
          defaultPrevented: true,
        }),
      ).toEqual({ kind: "suppressed", reason: "default_prevented" });
    });
  });

  // =========================================================================
  // 7. Self-Contained Exception-Safe Resource Lifecycle (ADR-046)
  // =========================================================================
  describe("7. Self-Contained DetectSceneResourceOwner Lifecycle", () => {
    function spyDisposable() {
      return { dispose: vi.fn() };
    }

    it("preserves persistent pools across LOD swaps, retries failed replaced geometries, and isolates finalize() errors", () => {
      let horizonFailOnce = true;
      let shadowFailOnce = true;

      const persistent = {
        pbrMaterials: spyDisposable(),
        chamberMaterials: spyDisposable(),
        pillarGeometry: spyDisposable(),
        needleGeometry: spyDisposable(),
        hardwareGeometryPool: spyDisposable(),
      };

      const desktopSet = {
        lodKey: "desktop" as const,
        horizonRings: {
          dispose: vi.fn(() => {
            if (horizonFailOnce) {
              horizonFailOnce = false;
              throw new Error("horizon dispose failure");
            }
          }),
        },
        deviceRim: spyDisposable(),
        ribbonGeometry: spyDisposable(),
      };
      const mobileSet = {
        lodKey: "mobile" as const,
        horizonRings: spyDisposable(),
        deviceRim: spyDisposable(),
        ribbonGeometry: spyDisposable(),
      };

      const fakeLight: DetectDirectionalLightLike = {
        castShadow: true,
        shadow: {
          map: {
            dispose: vi.fn(() => {
              if (shadowFailOnce) {
                shadowFailOnce = false;
                throw new Error("shadow map failure");
              }
            }),
          },
          mapPass: spyDisposable(),
          needsUpdate: true,
        },
      };

      const owner = new DetectSceneResourceOwner(persistent, desktopSet);
      owner.attachKeyDirectionalLight(fakeLight);
      owner.markManagerRegistered();

      // Responsive swap: desktopSet.horizonRings fails once; siblings succeed; persistent pools untouched; active mobileSet untouched
      const replaced = owner.stageResponsiveGeometries(mobileSet);
      const swapRes = owner.disposeReplacedResponsiveSet(replaced);
      expect(swapRes.completed).toBe(false);
      expect(owner.pendingReplacedCount).toBe(1);
      expect(desktopSet.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet.ribbonGeometry.dispose).toHaveBeenCalledTimes(1);
      expect(persistent.pbrMaterials.dispose).not.toHaveBeenCalled();
      expect(mobileSet.horizonRings.dispose).not.toHaveBeenCalled();

      // Manager-owned React child unmount must NOT double-dispose resources
      expect(owner.onReactUnmount().completed).toBe(false);
      expect(persistent.pbrMaterials.dispose).not.toHaveBeenCalled();

      // First finalize(): shadow.map throws, yet pending horizonRings retries & succeeds AND all other resources dispose!
      const fin1 = owner.finalize();
      expect(fin1.completed).toBe(false);
      expect(owner.isDisposed).toBe(false);
      expect(owner.pendingReplacedCount).toBe(0);
      expect(desktopSet.horizonRings.dispose).toHaveBeenCalledTimes(2);
      expect(desktopSet.deviceRim.dispose).toHaveBeenCalledTimes(1); // never repeated
      expect(persistent.pbrMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet.horizonRings.dispose).toHaveBeenCalledTimes(1);
      expect(fakeLight.shadow.mapPass).toBeNull();

      // Second finalize(): retries ONLY failed shadow.map without double-disposing anything else
      const fin2 = owner.finalize();
      expect(fin2.completed).toBe(true);
      expect(owner.isDisposed).toBe(true);
      expect(fakeLight.shadow.map).toBeNull();
      expect(persistent.pbrMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet.horizonRings.dispose).toHaveBeenCalledTimes(1);

      // Direct shadow helper idempotency
      expect(releaseDetectDirectionalLightShadows(fakeLight).releasedAny).toBe(false);
    });
  });
});
