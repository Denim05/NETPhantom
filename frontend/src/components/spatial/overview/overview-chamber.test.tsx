import presetsSource from "./overview-presets.ts?raw";
import viewModelSource from "./overview-view-model.ts?raw";
import css3dSource from "./OverviewCss3DStage.tsx?raw";
import hudSource from "./OverviewSpatialHud.tsx?raw";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useUiStore } from "@/stores/ui-store";
import { SpatialContextManager } from "@/components/spatial/SpatialContextManager";
import {
  createHardwareGeometryPool,
  HardwareGeometryPoolCapacityError,
} from "@/components/spatial/hardware-geometry-pool";
import {
  OverviewSceneResourceOwner,
  releaseDirectionalLightShadowTargets,
  type DirectionalLightLike,
} from "./overview-resource-lifecycle";
import { OverviewPage } from "@/pages/OverviewPage";
import type {
  AgentSummaryResponse,
  AnomalySummaryResponse,
  AuthSessionResponse,
  DeviceResponse,
  IncidentDetailResponse,
  IncidentSummaryResponse,
  NetworkDetailResponse,
  NetworkSummaryResponse,
  OverviewTelemetryResponse,
  SessionSummaryResponse,
  SystemSettingsResponse,
  TelemetrySeriesPoint,
} from "@/lib/types";
import { isEditableOrModalFocus } from "./overview-presets";
import {
  ADR_031_CONFIDENCE_DISCLOSURE,
  assertBlindOverviewSignal,
  buildOverviewViewModel,
  computeSimulatedReadiness,
  DETERMINISTIC_READINESS_DISCLAIMER,
  DETERMINISTIC_READINESS_LABEL,
  sanitizeNonNegativeFinite,
  sanitizePercentage,
} from "./overview-view-model";

const DEMO_SESSION: AuthSessionResponse = {
  session_mode: "DEMO_SANDBOX",
  role: "demo_viewer",
  user_id: null,
  email: null,
  display_name: "Demo Sandbox Reviewer",
  expires_at: "2026-12-27T00:00:00Z",
  permissions: {
    can_access_real_agents: false,
    can_enroll_agents: false,
    can_run_simulations: true,
    can_use_phantom_ai: true,
    can_modify_settings: false,
    can_view_audit_logs: false,
  },
};

const OPERATOR_SESSION: AuthSessionResponse = {
  session_mode: "OPERATOR",
  role: "admin",
  user_id: "11111111-1111-1111-1111-111111111111",
  email: "admin@netphantom.local",
  display_name: "NetPhantom Admin",
  expires_at: "2026-12-27T02:00:00Z",
  permissions: {
    can_access_real_agents: true,
    can_enroll_agents: true,
    can_run_simulations: true,
    can_use_phantom_ai: true,
    can_modify_settings: true,
    can_view_audit_logs: true,
  },
};

const SAMPLE_AGENT: AgentSummaryResponse = {
  agent_id: "agent-win-01",
  device_id: "dev-real-01",
  owner_user_id: "11111111-1111-1111-1111-111111111111",
  agent_name: "WIN11-OPS-01",
  token_prefix: "np_live_ab",
  status: "ONLINE",
  agent_version: "0.4.6",
  os_name: "Windows",
  os_version: "11 Pro",
  capabilities: { psutil: true, dns: true },
  packet_inspection_opted_in: false,
  probe_config: {
    interval_seconds: 5,
    ping_targets: ["1.1.1.1"],
    dns_domains: ["example.com"],
    reference_dns: "1.1.1.1",
    probes_per_cycle: 5,
  },
  last_heartbeat_at: "2026-12-26T00:30:00Z",
  revoked_at: null,
  created_at: "2026-12-25T10:00:00Z",
};

const SAMPLE_REAL_POINT: TelemetrySeriesPoint = {
  id: 101,
  source_type: "REAL_AGENT",
  session_id: "sess-real-1",
  device_id: "dev-real-01",
  recorded_at: "2026-12-26T00:30:00Z",
  latency_avg_ms: 14.5,
  latency_p95_ms: 19.2,
  jitter_ms: 1.8,
  packet_loss_pct: 0.0,
  gateway_rtt_ms: 2.1,
  gateway_loss_pct: 0.0,
  dns_rtt_ms: 12.0,
  dns_rcode: "NOERROR",
  dns_resolver: "1.1.1.1",
  internet_reachable: true,
  throughput_rx_kbps: 42500,
  throughput_tx_kbps: 11200,
  interface_errors: 0,
  link_utilization_pct: 8.5,
  connection_failures: 0,
  probe_details: { gateway_ip: "192.168.1.1" },
};

const SAMPLE_SIM_POINT: TelemetrySeriesPoint = {
  id: 202,
  source_type: "SIMULATED_ENGINE",
  session_id: "sess-sim-1",
  device_id: "dev-sim-rtr",
  recorded_at: "2026-12-26T00:30:00Z",
  latency_avg_ms: 68.0,
  latency_p95_ms: 82.0,
  jitter_ms: 9.4,
  packet_loss_pct: 6.5,
  gateway_rtt_ms: null,
  gateway_loss_pct: null,
  dns_rtt_ms: 48.0,
  dns_rcode: "NOERROR",
  dns_resolver: "10.0.0.53",
  internet_reachable: true,
  throughput_rx_kbps: 128000,
  throughput_tx_kbps: 94000,
  interface_errors: 2,
  link_utilization_pct: 74.0,
  connection_failures: 1,
  probe_details: {},
};

const SAMPLE_SIM_INCIDENT: IncidentSummaryResponse = {
  id: "inc-sim-001",
  source_type: "SIMULATED_ENGINE",
  session_id: "sess-sim-1",
  primary_device_id: "dev-sim-014",
  title: "DNS resolution failure on simulated corporate core",
  severity: "CRITICAL",
  status: "OPEN",
  root_cause_category: "DNS_RESOLUTION_FAILURE",
  confidence_score: 0.87,
  is_calibrated_probability: false,
  confidence_breakdown: { signal_strength: 0.9, topology_consistency: 0.85 },
  evidence_count: 5,
  opened_at: "2026-12-26T00:28:00Z",
  resolved_at: null,
  updated_at: "2026-12-26T00:29:30Z",
};

const SAMPLE_SIM_INCIDENT_DETAIL: IncidentDetailResponse = {
  ...SAMPLE_SIM_INCIDENT,
  hypotheses: [
    {
      category: "DNS_RESOLUTION_FAILURE",
      score: 0.87,
      supporting_evidence_ids: ["ev-1", "ev-2"],
      counter_evidence_notes: [],
    },
  ],
  blast_radius: {
    suspected_root_entity: "node-14",
    suspected_root_type: "dns_service",
    affected_node_keys: ["node-14", "node-02", "node-03"],
    affected_link_ids: ["link-14"],
    path_summary: ["node-02 -> node-14"],
    topology_consistency: 0.85,
  },
  evidence: [],
  anomalies: [],
  latest_explanation: null,
};

const SAMPLE_SIM_ANOMALY: AnomalySummaryResponse = {
  id: "anom-sim-001",
  source_type: "SIMULATED_ENGINE",
  session_id: "sess-sim-1",
  device_id: "dev-sim-013",
  device_label: "App Server 13",
  incident_id: null,
  anomaly_type: "LATENCY_SPIKE",
  severity: "HIGH",
  status: "OPEN",
  detector_method: "RULE_THRESHOLD",
  anomaly_score: 4.82,
  detected_at: "2026-12-26T00:29:00Z",
};

const SAMPLE_SYSTEM_SETTINGS: SystemSettingsResponse = {
  app_name: "NetPhantom",
  version: "0.6.3",
  database_status: "connected",
  database_engine: "postgresql",
  realtime_transport_mode: "http_polling",
  ai_mode: "deterministic_fallback",
  gemini_model: "gemini-2.5-flash",
  gemini_timeout_seconds: 15,
  demo_sandbox_enabled: true,
  packet_inspection_policy: "Disabled by default",
  read_only_network_policy: "Strictly read-only",
  retention_policy: {
    real_raw_metrics_days: 7,
    simulated_raw_metrics_hours: 72,
    incidents_and_reports_days: 90,
    audit_logs_days: 180,
  },
};

function makeLargeSimNetwork(nodeCount = 16): NetworkDetailResponse {
  const nodes = Array.from({ length: nodeCount }, (_, idx) => {
    const num = String(idx + 1).padStart(2, "0");
    return {
      id: `sim-node-${num}`,
      device_id: `dev-sim-0${num}`,
      node_key: `node-${num}`,
      label: idx === 0 ? "Core Router 01" : `Simulated Node ${num}`,
      node_type: (idx === 0 ? "router" : idx === 13 ? "dns_service" : "endpoint") as
        | "router"
        | "dns_service"
        | "endpoint",
      ip_label: `10.10.0.${idx + 1}`,
      pos_x: idx * 20,
      pos_y: 0,
      base_latency_ms: 5,
      capacity_mbps: 1000,
      hardware_profile: (idx === 0 ? "NP-3D-RTR-01" : "NP-3D-WS-01") as
        | "NP-3D-RTR-01"
        | "NP-3D-WS-01",
      dns_node_key: "node-14",
      target_server_keys: [],
      traffic_demand_mbps: 10,
      is_gateway: idx === 0,
      default_rcode: "NOERROR",
      config: {},
    };
  });

  return {
    id: "net-sim-01",
    source_type: "SIMULATED_ENGINE",
    name: "Enterprise Campus 16-Node",
    description: "Test simulated topology",
    is_preset: true,
    preset_key: "enterprise-campus",
    schema_version: "1.0",
    default_seed: 42,
    canvas_viewport: {},
    nodes,
    links: [
      {
        id: "lnk-1",
        link_key: "lnk-01-14",
        source_node_id: "sim-node-01",
        target_node_id: "sim-node-14",
        source_node_key: "node-01",
        target_node_key: "node-14",
        bandwidth_mbps: 1000,
        base_latency_ms: 2,
        base_jitter_ms: 0.2,
        base_packet_loss_pct: 0,
        initial_state: "UP",
      },
    ],
    warnings: [],
    created_at: "2026-12-25T00:00:00Z",
    updated_at: "2026-12-26T00:00:00Z",
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderOverview() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={["/"]}>
          <OverviewPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

function setViewportSize(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { writable: true, configurable: true, value: height });
  window.dispatchEvent(new Event("resize"));
}

describe("Milestone 6.4.2 — Orbital Command Chamber (Stages A–E)", () => {
  beforeEach(() => {
    SpatialContextManager.resetForTests();
    setViewportSize(1280, 860);
    useUiStore.setState({
      environmentScope: "split",
      scopeUserOverridden: false,
      timeWindow: "1h",
      timezone: "UTC",
      demoBannerDismissed: false,
      notifications: [],
      polling: {
        status: "connected",
        lastSyncAt: "2026-12-26T00:30:00Z",
        cursor: 42,
        errorCount: 0,
        intervalMs: 2000,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    SpatialContextManager.resetForTests();
  });

  // =========================================================================
  // SUITE 1: Pure View-Model Provenance Separation, Formulas & ADR-042 Cap
  // =========================================================================
  describe("1. Pure View-Model Provenance Separation, Readiness Formulas & ADR-042", () => {
    it("enforces zero Three.js/R3F/Drei value imports in pure TS & HUD modules", () => {
      const pureFiles: Array<[string, string]> = [
        ["overview-presets.ts", presetsSource],
        ["overview-view-model.ts", viewModelSource],
        ["OverviewCss3DStage.tsx", css3dSource],
        ["OverviewSpatialHud.tsx", hudSource],
      ];
      for (const [fname, src] of pureFiles) {
        expect(src, `${fname} must not import three`).not.toMatch(/from\s+["']three["']/);
        expect(src, `${fname} must not import @react-three`).not.toMatch(
          /from\s+["']@react-three\//,
        );
        // Value imports from materials.ts or DiagnosticSignalOverlay.tsx would pull Three.js eagerly
        expect(src, `${fname} must not value-import materials.ts`).not.toMatch(
          /import\s+\{[^}]*\}\s+from\s+["']@\/components\/spatial\/materials["']/,
        );
      }
    });

    it("sanitizes non-finite & negative metrics and enforces exact REAL_AGENT & SIMULATED_ENGINE readiness formulas", () => {
      expect(sanitizeNonNegativeFinite(Number.NaN)).toBeNull();
      expect(sanitizeNonNegativeFinite(Number.POSITIVE_INFINITY)).toBeNull();
      expect(sanitizeNonNegativeFinite(-1.5)).toBeNull();
      expect(sanitizePercentage(140)).toBe(100);
      expect(sanitizePercentage(-2)).toBeNull();

      // Simulated idle -> UNMEASURED
      const idleSim = computeSimulatedReadiness({
        status: "NO_ACTIVE_SIMULATION",
        avgLatencyMs: null,
        packetLossPct: null,
        activeIncidentCount: 0,
        activeAnomalyCount: 0,
        criticalCount: 0,
        highCount: 0,
        mediumCount: 0,
      });
      expect(idleSim.score).toBeNull();
      expect(idleSim.band).toBe("UNMEASURED");

      // Simulated healthy running -> OPTIMAL (>=80) without spurious -35 gateway penalty
      const healthySim = computeSimulatedReadiness({
        status: "RUNNING",
        avgLatencyMs: 18,
        packetLossPct: 0,
        activeIncidentCount: 0,
        activeAnomalyCount: 0,
        criticalCount: 0,
        highCount: 0,
        mediumCount: 0,
      });
      expect(healthySim.score).toBe(100);
      expect(healthySim.band).toBe("OPTIMAL");

      // Simulated degraded with loss (6.5% -> -9.75), excess latency ((68-20)/8 = -6), 1 critical (-30) & 1 high (-15) = 100 - 9.75 - 6 - 45 = 39 -> CRITICAL
      const critSim = computeSimulatedReadiness({
        status: "RUNNING",
        avgLatencyMs: 68,
        packetLossPct: 6.5,
        activeIncidentCount: 1,
        activeAnomalyCount: 1,
        criticalCount: 1,
        highCount: 1,
        mediumCount: 0,
      });
      expect(critSim.score).toBe(39);
      expect(critSim.band).toBe("CRITICAL");
      expect(critSim.formulaDisclosure).toContain("NOT SLA uptime");
    });

    it("keeps REAL_AGENT and SIMULATED_ENGINE strictly disjoint, marks Real upstream probes as inferred, and enforces ADR-042 <=12 / <=6 cap", () => {
      const overview: OverviewTelemetryResponse = {
        generated_at: "2026-12-26T00:30:00Z",
        real: {
          source_type: "REAL_AGENT",
          status: "ONLINE",
          notice: "1 local agent online.",
          online_agents: 1,
          total_agents: 1,
          active_incidents: 0,
          avg_latency_ms: 14.5,
          packet_loss_pct: 0,
          jitter_ms: 1.8,
          last_updated_at: "2026-12-26T00:30:00Z",
        },
        simulated: {
          source_type: "SIMULATED_ENGINE",
          status: "RUNNING",
          notice: "1 simulation running.",
          active_sessions: 1,
          virtual_nodes: 16,
          active_incidents: 1,
          avg_latency_ms: 68.0,
          packet_loss_pct: 6.5,
          jitter_ms: 9.4,
          last_updated_at: "2026-12-26T00:30:00Z",
        },
      };

      const simNetwork = makeLargeSimNetwork(16);
      const simSummary: NetworkSummaryResponse = {
        id: simNetwork.id,
        source_type: "SIMULATED_ENGINE",
        name: simNetwork.name,
        description: simNetwork.description,
        is_preset: true,
        preset_key: "enterprise-campus",
        schema_version: "1.0",
        default_seed: 42,
        node_count: 16,
        link_count: 1,
        created_at: simNetwork.created_at,
        updated_at: simNetwork.updated_at,
      };
      const simSession: SessionSummaryResponse = {
        session_id: "sess-sim-1",
        network_id: simNetwork.id,
        source_type: "SIMULATED_ENGINE",
        status: "RUNNING",
        current_tick: 45,
        prng_seed: 42,
        tick_interval_ms: 1000,
        speed_multiplier: 1,
        is_demo_sandbox: false,
        started_at: "2026-12-26T00:25:00Z",
        last_activity_at: "2026-12-26T00:30:00Z",
        ended_at: null,
      };

      const vmDesktop = buildOverviewViewModel({
        isDemo: false,
        canAccessReal: true,
        isMobileViewport: false,
        overview,
        realSeries: [SAMPLE_REAL_POINT],
        simSeries: [SAMPLE_SIM_POINT],
        agents: [SAMPLE_AGENT],
        realDevices: [],
        simDevices: [],
        simNetworks: [simSummary],
        simNetworkDetail: simNetwork,
        simSessions: [simSession],
        realAnomalies: [],
        simAnomalies: [SAMPLE_SIM_ANOMALY],
        realIncidents: [],
        simIncidents: [SAMPLE_SIM_INCIDENT],
        selectedIncidentDetail: null,
        systemSettings: SAMPLE_SYSTEM_SETTINGS,
        polling: useUiStore.getState().polling,
        notifications: [],
      });

      // Strictly disjoint wing telemetry & readiness
      expect(vmDesktop.real.avgLatencyMs).toBe(14.5);
      expect(vmDesktop.simulated.avgLatencyMs).toBe(68.0);
      expect(vmDesktop.real.readiness.band).toBe("OPTIMAL");
      expect(vmDesktop.real.readiness.score).toBe(99);
      expect(vmDesktop.simulated.readiness.band).toBe("CRITICAL");
      expect(vmDesktop.real.epistemicLabel).toBe(DETERMINISTIC_READINESS_LABEL);
      expect(vmDesktop.real.epistemicDisclaimer).toBe(DETERMINISTIC_READINESS_DISCLAIMER);

      // P64-CRIT-01: Real 4-hop chain marks upstream boundaries inferred & NEVER uses NP-3D-CGW-01
      expect(vmDesktop.real.hardwareNodes.every((n) => n.assetId !== "NP-3D-CGW-01")).toBe(true);
      expect(vmDesktop.real.probeBoundaries).toHaveLength(3);
      expect(vmDesktop.real.probeBoundaries.every((pb) => pb.inferredBoundary === true)).toBe(true);

      // ADR-042 desktop cap (<=12) prioritizing open-incident root (node-14) & anomalous node (node-13)
      expect(vmDesktop.simulated.visibleClusterNodes).toHaveLength(12);
      expect(vmDesktop.simulated.hiddenOverflowCount).toBe(4);
      expect(vmDesktop.simulated.visibleClusterNodes[0].nodeKey).toBe("node-14");
      expect(vmDesktop.simulated.visibleClusterNodes[1].nodeKey).toBe("node-13");

      // ADR-042 mobile cap (<=6)
      const vmMobile = buildOverviewViewModel({
        isDemo: false,
        canAccessReal: true,
        isMobileViewport: true,
        overview,
        realSeries: [SAMPLE_REAL_POINT],
        simSeries: [SAMPLE_SIM_POINT],
        agents: [SAMPLE_AGENT],
        realDevices: [],
        simDevices: [],
        simNetworks: [simSummary],
        simNetworkDetail: simNetwork,
        simSessions: [simSession],
        realAnomalies: [],
        simAnomalies: [SAMPLE_SIM_ANOMALY],
        realIncidents: [],
        simIncidents: [SAMPLE_SIM_INCIDENT],
        selectedIncidentDetail: null,
        systemSettings: SAMPLE_SYSTEM_SETTINGS,
        polling: useUiStore.getState().polling,
        notifications: [],
      });
      expect(vmMobile.simulated.visibleClusterNodes).toHaveLength(6);
      expect(vmMobile.simulated.hiddenOverflowCount).toBe(10);
      expect(vmMobile.simulated.visibleClusterNodes[0].nodeKey).toBe("node-14");
    });
  });

  // =========================================================================
  // SUITE 2: Strict Demo Sandbox Zero-REAL_AGENT-Request Isolation
  // =========================================================================
  describe("2. Strict Demo Sandbox Zero-REAL_AGENT-Request Isolation", () => {
    it("issues ZERO REAL_AGENT HTTP requests and never invokes getSimSessionState on mount", async () => {
      const requestedUrls: string[] = [];
      const simNet = makeLargeSimNetwork(6);

      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.endsWith("/api/v1/auth/me")) return jsonResponse(DEMO_SESSION);
        if (url.endsWith("/api/v1/telemetry/overview")) {
          return jsonResponse({
            generated_at: "2026-12-26T00:30:00Z",
            real: {
              source_type: "REAL_AGENT",
              status: "LOCKED_IN_DEMO_SANDBOX",
              notice: "Real agent controls are locked in Demo Sandbox.",
              online_agents: null,
              total_agents: null,
              active_incidents: null,
              avg_latency_ms: null,
              packet_loss_pct: null,
              jitter_ms: null,
              last_updated_at: null,
            },
            simulated: {
              source_type: "SIMULATED_ENGINE",
              status: "RUNNING",
              notice: "Demo virtual lab active.",
              active_sessions: 1,
              virtual_nodes: 6,
              active_incidents: 1,
              avg_latency_ms: 42,
              packet_loss_pct: 1.5,
              jitter_ms: 3.2,
              last_updated_at: "2026-12-26T00:30:00Z",
            },
          });
        }
        if (url.endsWith("/api/v1/settings/system")) return jsonResponse(SAMPLE_SYSTEM_SETTINGS);
        if (url.includes("/api/v1/telemetry/series?source_type=SIMULATED_ENGINE")) {
          return jsonResponse({
            source_type: "SIMULATED_ENGINE",
            window: "1h",
            device_id: null,
            agent_id: null,
            limit: 60,
            total: 1,
            generated_at: "2026-12-26T00:30:00Z",
            items: [SAMPLE_SIM_POINT],
          });
        }
        if (url.includes("/api/v1/devices?source_type=SIMULATED_ENGINE")) {
          return jsonResponse({ source_type: "SIMULATED_ENGINE", items: [], total: 0 });
        }
        if (url.includes("/api/v1/simulations/networks/net-sim-01")) {
          return jsonResponse(simNet);
        }
        if (url.includes("/api/v1/simulations/networks")) {
          return jsonResponse({
            source_type: "SIMULATED_ENGINE",
            items: [{ ...simNet, node_count: 6, link_count: 1 }],
            total: 1,
            limit: 50,
            offset: 0,
          });
        }
        if (url.includes("/api/v1/simulations/sessions")) {
          return jsonResponse({ source_type: "SIMULATED_ENGINE", items: [], total: 0, limit: 20, offset: 0 });
        }
        if (url.includes("/api/v1/diagnostics/anomalies?source_type=SIMULATED_ENGINE")) {
          return jsonResponse({ items: [SAMPLE_SIM_ANOMALY], total: 1, limit: 25, offset: 0 });
        }
        if (url.includes("/api/v1/diagnostics/incidents?source_type=SIMULATED_ENGINE")) {
          return jsonResponse({ items: [SAMPLE_SIM_INCIDENT], total: 1, limit: 10, offset: 0 });
        }
        return jsonResponse({}, 404);
      });

      renderOverview();

      expect(await screen.findByText("Real Agent Controls Locked in Demo Sandbox")).toBeInTheDocument();
      expect(screen.getByText("Virtual Lab Environment")).toBeInTheDocument();
      expect(
        screen.getAllByRole("button", { name: /Switch to Operator Login/i }).length,
      ).toBeGreaterThanOrEqual(1);

      // ZERO REAL_AGENT HTTP requests allowed in Demo Sandbox
      expect(requestedUrls.some((u) => u.includes("/api/v1/agents"))).toBe(false);
      expect(requestedUrls.some((u) => u.includes("source_type=REAL_AGENT"))).toBe(false);
      // Never invokes getSimSessionState catch-up endpoint on passive mount
      expect(requestedUrls.some((u) => /\/api\/v1\/simulations\/sessions\/[^?]+$/.test(u))).toBe(false);
      // Never eagerly calls incident detail until clicked
      expect(requestedUrls.some((u) => /\/api\/v1\/diagnostics\/incidents\/[^?]+$/.test(u))).toBe(false);
    });
  });

  // =========================================================================
  // SUITE 3: ADR-012 Blindness & On-Demand Incident Detail Inspection
  // =========================================================================
  describe("3. ADR-012 Blindness & On-Demand Incident Detail Inspection", () => {
    it("throws immediately if any forbidden ground-truth key enters diagnostic signal builder", () => {
      for (const badKey of [
        "fault_handle_id",
        "fault_id",
        "fault_type",
        "faultScenario",
        "groundTruth",
      ]) {
        expect(() =>
          assertBlindOverviewSignal({
            entityKey: "sim:node-01",
            severity: "HIGH",
            [badKey]: "SECRET_TRUTH",
          }),
        ).toThrow(/ADR-012 Violation/);
      }
    });

    it("fetches GET /diagnostics/incidents/{id} ONLY when an incident is explicitly selected and shows ADR-031 disclosure", async () => {
      const requestedUrls: string[] = [];
      const simNet = makeLargeSimNetwork(16);

      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
        if (url.endsWith("/api/v1/telemetry/overview")) {
          return jsonResponse({
            generated_at: "2026-12-26T00:30:00Z",
            real: {
              source_type: "REAL_AGENT",
              status: "ONLINE",
              notice: "1 local agent online.",
              online_agents: 1,
              total_agents: 1,
              active_incidents: 0,
              avg_latency_ms: 14.5,
              packet_loss_pct: 0,
              jitter_ms: 1.8,
              last_updated_at: "2026-12-26T00:30:00Z",
            },
            simulated: {
              source_type: "SIMULATED_ENGINE",
              status: "RUNNING",
              notice: "Simulation running.",
              active_sessions: 1,
              virtual_nodes: 16,
              active_incidents: 1,
              avg_latency_ms: 68,
              packet_loss_pct: 6.5,
              jitter_ms: 9.4,
              last_updated_at: "2026-12-26T00:30:00Z",
            },
          });
        }
        if (url.endsWith("/api/v1/settings/system")) return jsonResponse(SAMPLE_SYSTEM_SETTINGS);
        if (url.endsWith("/api/v1/agents")) {
          return jsonResponse({ source_type: "REAL_AGENT", items: [SAMPLE_AGENT], total: 1 });
        }
        if (url.includes("/api/v1/telemetry/series?source_type=REAL_AGENT")) {
          return jsonResponse({
            source_type: "REAL_AGENT",
            window: "1h",
            device_id: null,
            agent_id: SAMPLE_AGENT.agent_id,
            limit: 60,
            total: 1,
            generated_at: "2026-12-26T00:30:00Z",
            items: [SAMPLE_REAL_POINT],
          });
        }
        if (url.includes("/api/v1/telemetry/series?source_type=SIMULATED_ENGINE")) {
          return jsonResponse({
            source_type: "SIMULATED_ENGINE",
            window: "1h",
            device_id: null,
            agent_id: null,
            limit: 60,
            total: 1,
            generated_at: "2026-12-26T00:30:00Z",
            items: [SAMPLE_SIM_POINT],
          });
        }
        if (url.includes("/api/v1/devices")) {
          return jsonResponse({
            source_type: url.includes("REAL_AGENT") ? "REAL_AGENT" : "SIMULATED_ENGINE",
            items: [] as DeviceResponse[],
            total: 0,
          });
        }
        if (url.includes("/api/v1/simulations/networks/net-sim-01")) return jsonResponse(simNet);
        if (url.includes("/api/v1/simulations/networks")) {
          return jsonResponse({
            source_type: "SIMULATED_ENGINE",
            items: [{ ...simNet, node_count: 16, link_count: 1 }],
            total: 1,
            limit: 50,
            offset: 0,
          });
        }
        if (url.includes("/api/v1/simulations/sessions")) {
          return jsonResponse({ source_type: "SIMULATED_ENGINE", items: [], total: 0, limit: 20, offset: 0 });
        }
        if (url.includes("/api/v1/diagnostics/anomalies?source_type=REAL_AGENT")) {
          return jsonResponse({ items: [], total: 0, limit: 25, offset: 0 });
        }
        if (url.includes("/api/v1/diagnostics/anomalies?source_type=SIMULATED_ENGINE")) {
          return jsonResponse({ items: [SAMPLE_SIM_ANOMALY], total: 1, limit: 25, offset: 0 });
        }
        if (url.includes("/api/v1/diagnostics/incidents/inc-sim-001")) {
          return jsonResponse(SAMPLE_SIM_INCIDENT_DETAIL);
        }
        if (url.includes("/api/v1/diagnostics/incidents?source_type=REAL_AGENT")) {
          return jsonResponse({ items: [], total: 0, limit: 10, offset: 0 });
        }
        if (url.includes("/api/v1/diagnostics/incidents?source_type=SIMULATED_ENGINE")) {
          return jsonResponse({ items: [SAMPLE_SIM_INCIDENT], total: 1, limit: 10, offset: 0 });
        }
        return jsonResponse({}, 404);
      });

      renderOverview();

      // Wait for initial load; verify incident detail NOT fetched yet
      expect(await screen.findByText("Real Local Environment")).toBeInTheDocument();
      expect(requestedUrls.some((u) => u.includes("/diagnostics/incidents/inc-sim-001"))).toBe(false);

      // Switch to Incidents & Threats tab and click the simulated incident
      fireEvent.click(screen.getByRole("tab", { name: /Incidents & Threats/i }));
      const incBtn = await screen.findByRole("button", {
        name: /DNS resolution failure on simulated corporate core/i,
      });
      fireEvent.click(incBtn);

      // On-demand detail endpoint now called, ADR-031 disclosure & PhantomAI deep link rendered
      await waitFor(() => {
        expect(requestedUrls.some((u) => u.includes("/diagnostics/incidents/inc-sim-001"))).toBe(true);
      });
      const inspector = await screen.findByTestId("overview-glass-inspector");
      expect(inspector).toHaveTextContent(ADR_031_CONFIDENCE_DISCLOSURE);
      expect(inspector).toHaveTextContent("node-14");
      expect(screen.getByRole("link", { name: /Investigate in PhantomAI/i })).toHaveAttribute(
        "href",
        "/ai?incident=inc-sim-001",
      );
    });
  });

  // =========================================================================
  // SUITE 4: Operational Edge States (Offline, Empty, Partial 500, Total Fail)
  // =========================================================================
  describe("4. Operational Edge States", () => {
    it("renders honest UNMEASURED offline/empty states and non-blocking partial diagnostics 500 error", async () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
        if (url.endsWith("/api/v1/telemetry/overview")) {
          return jsonResponse({
            generated_at: "2026-12-26T00:30:00Z",
            real: {
              source_type: "REAL_AGENT",
              status: "NO_ACTIVE_AGENT",
              notice: "No local Windows agent connected.",
              online_agents: 0,
              total_agents: 0,
              active_incidents: 0,
              avg_latency_ms: null,
              packet_loss_pct: null,
              jitter_ms: null,
              last_updated_at: null,
            },
            simulated: {
              source_type: "SIMULATED_ENGINE",
              status: "NO_ACTIVE_SIMULATION",
              notice: "No simulation currently running.",
              active_sessions: 0,
              virtual_nodes: 0,
              active_incidents: 0,
              avg_latency_ms: null,
              packet_loss_pct: null,
              jitter_ms: null,
              last_updated_at: null,
            },
          });
        }
        if (url.endsWith("/api/v1/settings/system")) return jsonResponse(SAMPLE_SYSTEM_SETTINGS);
        if (url.includes("/api/v1/diagnostics/incidents")) {
          return jsonResponse(
            {
              error: {
                code: "DIAGNOSTICS_UNAVAILABLE",
                message: "Diagnostics database temporarily unavailable.",
                request_id: "req-diag-500",
              },
            },
            500,
          );
        }
        return jsonResponse({ items: [], total: 0 });
      });

      renderOverview();

      expect(await screen.findByText("No Active Local Agent Connected")).toBeInTheDocument();
      expect(screen.getByText("No Active Virtual Simulation")).toBeInTheDocument();
      expect(screen.getAllByText("UNMEASURED").length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByRole("button", { name: /Enroll Windows Agent/i }).length).toBeGreaterThanOrEqual(1);

      // Partial diagnostics failure stays localized inside Incidents tab without crashing chamber
      fireEvent.click(screen.getByRole("tab", { name: /Incidents & Threats/i }));
      expect(await screen.findByText(/Diagnostics database temporarily unavailable/i)).toBeInTheDocument();
      expect(screen.getByText(/req-diag-500/)).toBeInTheDocument();
    });
  });

  // =========================================================================
  // SUITE 5: Spatial Lifecycle, CSS 3D Fallback & Reduced Motion
  // =========================================================================
  describe("5. Spatial Lifecycle, CSS 3D Fallback & Reduced Motion", () => {
    it("mounts inside SpatialEnvironmentShell with OverviewCss3DStage fallback when WebGL is unavailable", async () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
        if (url.endsWith("/api/v1/telemetry/overview")) {
          return jsonResponse({
            generated_at: "2026-12-26T00:30:00Z",
            real: {
              source_type: "REAL_AGENT",
              status: "NO_ACTIVE_AGENT",
              notice: "No agent.",
              online_agents: 0,
              total_agents: 0,
              active_incidents: 0,
              avg_latency_ms: null,
              packet_loss_pct: null,
              jitter_ms: null,
              last_updated_at: null,
            },
            simulated: {
              source_type: "SIMULATED_ENGINE",
              status: "NO_ACTIVE_SIMULATION",
              notice: "Idle.",
              active_sessions: 0,
              virtual_nodes: 0,
              active_incidents: 0,
              avg_latency_ms: null,
              packet_loss_pct: null,
              jitter_ms: null,
              last_updated_at: null,
            },
          });
        }
        return jsonResponse({ items: [], total: 0 });
      });

      const { unmount } = renderOverview();

      const shell = await screen.findByTestId("spatial-environment-shell");
      expect(shell).toHaveAttribute("data-environment-id", "overview-command-chamber");
      expect(shell).toHaveAttribute("data-render-mode", "css3d-fallback");
      expect(screen.getByTestId("overview-css3d-stage")).toBeInTheDocument();

      unmount();
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();
    });
  });

  // =========================================================================
  // SUITE 6: Non-Duplicate Camera Shortcuts (1-4 vs R), Focus Exclusions & Mobile Sheet
  // =========================================================================
  describe("6. Non-Duplicate Camera Shortcuts, Input Exclusions & Mobile Bottom Sheet", () => {
    it("enforces distinct 1-4 vs R reset behavior and suppresses shortcuts inside inputs, modifiers & modals", async () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
        if (url.endsWith("/api/v1/telemetry/overview")) {
          return jsonResponse({
            generated_at: "2026-12-26T00:30:00Z",
            real: {
              source_type: "REAL_AGENT",
              status: "ONLINE",
              notice: "Online",
              online_agents: 1,
              total_agents: 1,
              active_incidents: 0,
              avg_latency_ms: 14,
              packet_loss_pct: 0,
              jitter_ms: 1,
              last_updated_at: "2026-12-26T00:30:00Z",
            },
            simulated: {
              source_type: "SIMULATED_ENGINE",
              status: "NO_ACTIVE_SIMULATION",
              notice: "Idle",
              active_sessions: 0,
              virtual_nodes: 0,
              active_incidents: 0,
              avg_latency_ms: null,
              packet_loss_pct: null,
              jitter_ms: null,
              last_updated_at: null,
            },
          });
        }
        if (url.endsWith("/api/v1/settings/system")) return jsonResponse(SAMPLE_SYSTEM_SETTINGS);
        if (url.endsWith("/api/v1/agents")) {
          return jsonResponse({ source_type: "REAL_AGENT", items: [SAMPLE_AGENT], total: 1 });
        }
        return jsonResponse({ items: [], total: 0 });
      });

      renderOverview();
      await screen.findByText("Real Local Environment");

      // Key `2` selects CAM-02 Real Local Wing
      fireEvent.keyDown(window, { key: "2" });
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /CAM-02/i })).toHaveAttribute("aria-pressed", "true");
      });

      // Key `R` resets CURRENT active preset (CAM-02), NOT jumping back to CAM-01!
      fireEvent.keyDown(window, { key: "r" });
      await waitFor(() => {
        expect(screen.getByText(/Reset camera view to CAM-02: Real Local Wing/i)).toBeInTheDocument();
      });
      expect(screen.getByRole("button", { name: /CAM-02/i })).toHaveAttribute("aria-pressed", "true");

      // Key `1` explicitly returns to CAM-01
      fireEvent.keyDown(window, { key: "1" });
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /CAM-01/i })).toHaveAttribute("aria-pressed", "true");
      });

      // Modifier key `Ctrl+2` MUST NOT switch camera preset
      fireEvent.keyDown(window, { key: "2", ctrlKey: true });
      expect(screen.getByRole("button", { name: /CAM-01/i })).toHaveAttribute("aria-pressed", "true");

      // Typing inside search input inside Activity & Roster MUST NOT trigger `3` or `D`
      fireEvent.click(screen.getByRole("tab", { name: /Activity & Roster/i }));
      const searchInput = await screen.findByLabelText("Filter spatial entities");
      searchInput.focus();
      fireEvent.keyDown(searchInput, { key: "3" });
      expect(screen.getByRole("button", { name: /CAM-01/i })).toHaveAttribute("aria-pressed", "true");

      // Unit-test isEditableOrModalFocus helper directly on contenteditable & modal dialog
      const editableDiv = document.createElement("div");
      editableDiv.setAttribute("contenteditable", "true");
      document.body.appendChild(editableDiv);
      const ceEvent = new KeyboardEvent("keydown", { key: "r", bubbles: true });
      Object.defineProperty(ceEvent, "target", { value: editableDiv });
      expect(isEditableOrModalFocus(ceEvent)).toBe(true);
      document.body.removeChild(editableDiv);

      // Opening EnrollAgentDialog (`[role="dialog"][data-state="open"]`) suppresses background shortcuts
      fireEvent.click(screen.getByRole("button", { name: /^Enroll Agent$/i }));
      await waitFor(() => {
        expect(screen.getByRole("dialog")).toBeInTheDocument();
      });
      fireEvent.keyDown(window, { key: "4" });
      expect(screen.getByRole("button", { name: /CAM-01/i, hidden: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByRole("button", { name: /CAM-04/i, hidden: true })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });

    it("mounts SpatialBottomSheet on mobile (half on 390x844, peek on short 390x620) with modal expansion & Esc collapse", async () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("/api/v1/auth/me")) return jsonResponse(DEMO_SESSION);
        if (url.endsWith("/api/v1/telemetry/overview")) {
          return jsonResponse({
            generated_at: "2026-12-26T00:30:00Z",
            real: {
              source_type: "REAL_AGENT",
              status: "LOCKED_IN_DEMO_SANDBOX",
              notice: "Locked.",
              online_agents: null,
              total_agents: null,
              active_incidents: null,
              avg_latency_ms: null,
              packet_loss_pct: null,
              jitter_ms: null,
              last_updated_at: null,
            },
            simulated: {
              source_type: "SIMULATED_ENGINE",
              status: "RUNNING",
              notice: "Active.",
              active_sessions: 1,
              virtual_nodes: 4,
              active_incidents: 0,
              avg_latency_ms: 22,
              packet_loss_pct: 0,
              jitter_ms: 1.5,
              last_updated_at: "2026-12-26T00:30:00Z",
            },
          });
        }
        return jsonResponse({ items: [], total: 0 });
      });

      // Standard mobile 390x844 defaults to "half"
      setViewportSize(390, 844);
      useUiStore.setState({ environmentScope: "simulated" });
      const first = renderOverview();

      const sheet = await screen.findByTestId("spatial-bottom-sheet");
      expect(sheet).toHaveAttribute("data-snap", "half");

      // Expand to modal dialog & verify Esc collapses back to half
      fireEvent.click(screen.getByRole("button", { name: /Set Command Chamber Analytics to Expanded/i }));
      expect(sheet).toHaveAttribute("data-snap", "expanded");
      expect(sheet).toHaveAttribute("role", "dialog");
      expect(sheet).toHaveAttribute("aria-modal", "true");

      fireEvent.keyDown(window, { key: "Escape" });
      expect(sheet).toHaveAttribute("data-snap", "half");
      first.unmount();

      // Short mobile 390x620 defaults to "peek" so 3D viewport stays comfortable
      setViewportSize(390, 620);
      renderOverview();
      const shortSheet = await screen.findByTestId("spatial-bottom-sheet");
      expect(shortSheet).toHaveAttribute("data-snap", "peek");
    });
  });

  // =========================================================================
  // SUITE 7: Responsive Resource Lifecycle, Hardware Geometry Pool & Shadow Targets
  // =========================================================================
  describe("7. Responsive Resource Lifecycle, Hardware Geometry Pool & Mobile Shadow Release", () => {
    function createSpyDisposable() {
      return { dispose: vi.fn() };
    }

    it("preserves persistent material pools across Desktop <-> Mobile LOD transitions and disposes replaced geometries strictly once", () => {
      const pbrMaterials = createSpyDisposable();
      const chamberMaterials = createSpyDisposable();
      const probePrismGeo = createSpyDisposable();
      const ledSphereGeo = createSpyDisposable();
      const hardwareGeometryPool = createSpyDisposable();

      const desktopSet1 = {
        lodKey: "desktop" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };
      const mobileSet1 = {
        lodKey: "mobile" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };
      const desktopSet2 = {
        lodKey: "desktop" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };
      const mobileSet2 = {
        lodKey: "mobile" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };

      const owner = new OverviewSceneResourceOwner(
        {
          pbrMaterials,
          chamberMaterials,
          probePrismGeo,
          ledSphereGeo,
          hardwareGeometryPool,
        },
        desktopSet1,
      );

      // Stable teardown callback identity never changes
      const initialDisposeRef = owner.disposeAll;

      // 1. Desktop -> Mobile transition
      const replaced1 = owner.stageResponsiveGeometries(mobileSet1);
      expect(replaced1).toBe(desktopSet1);
      // Not disposed until post-commit call
      expect(desktopSet1.deviceRim.dispose).toHaveBeenCalledTimes(0);
      owner.disposeReplacedResponsiveSet(replaced1);
      expect(desktopSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet1.probeRim.dispose).toHaveBeenCalledTimes(1);
      // Calling again is strictly idempotent (disposed exactly once)
      owner.disposeReplacedResponsiveSet(replaced1);
      expect(desktopSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);

      // Persistent material pools & static resources survive untouched
      expect(pbrMaterials.dispose).not.toHaveBeenCalled();
      expect(chamberMaterials.dispose).not.toHaveBeenCalled();
      expect(probePrismGeo.dispose).not.toHaveBeenCalled();
      expect(ledSphereGeo.dispose).not.toHaveBeenCalled();
      expect(hardwareGeometryPool.dispose).not.toHaveBeenCalled();

      // 2. Mobile -> Desktop transition
      const replaced2 = owner.stageResponsiveGeometries(desktopSet2);
      expect(replaced2).toBe(mobileSet1);
      owner.disposeReplacedResponsiveSet(replaced2);
      expect(mobileSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet1.probeRim.dispose).toHaveBeenCalledTimes(1);
      expect(pbrMaterials.dispose).not.toHaveBeenCalled();
      expect(chamberMaterials.dispose).not.toHaveBeenCalled();

      // 3. Repeated transition Desktop -> Mobile
      const replaced3 = owner.stageResponsiveGeometries(mobileSet2);
      expect(replaced3).toBe(desktopSet2);
      owner.disposeReplacedResponsiveSet(replaced3);
      expect(desktopSet2.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet2.probeRim.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet2.deviceRim.dispose).toHaveBeenCalledTimes(0);
      expect(pbrMaterials.dispose).not.toHaveBeenCalled();

      // Teardown callback identity remained 100% stable
      expect(owner.disposeAll).toBe(initialDisposeRef);

      // 4. Final unmanaged React unmount disposes persistent pools + LATEST responsive set exactly once
      const unmountResult = owner.onReactUnmount();
      expect(unmountResult.completed).toBe(true);
      expect(unmountResult.errors).toEqual([]);
      expect(owner.isDisposed).toBe(true);
      expect(pbrMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(chamberMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(probePrismGeo.dispose).toHaveBeenCalledTimes(1);
      expect(ledSphereGeo.dispose).toHaveBeenCalledTimes(1);
      expect(hardwareGeometryPool.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet2.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet2.probeRim.dispose).toHaveBeenCalledTimes(1);

      // Previously replaced geometries were NEVER double-disposed
      expect(desktopSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet2.deviceRim.dispose).toHaveBeenCalledTimes(1);

      // Subsequent finalize calls are strict no-ops
      owner.disposeAll();
      expect(pbrMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet2.deviceRim.dispose).toHaveBeenCalledTimes(1);
    });

    it("prevents React unmount from double-disposing manager-owned resources and confirms context loss via SpatialContextManager", async () => {
      const pbrMaterials = createSpyDisposable();
      const chamberMaterials = createSpyDisposable();
      const probePrismGeo = createSpyDisposable();
      const ledSphereGeo = createSpyDisposable();
      const hardwareGeometryPool = createSpyDisposable();
      const desktopSet = {
        lodKey: "desktop" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };
      const mobileSet = {
        lodKey: "mobile" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };

      const owner = new OverviewSceneResourceOwner(
        {
          pbrMaterials,
          chamberMaterials,
          probePrismGeo,
          ledSphereGeo,
          hardwareGeometryPool,
        },
        desktopSet,
      );

      let contextLost = false;
      const stopRendering = vi.fn();
      const glDispose = vi.fn();
      const forceContextLoss = vi.fn(() => {
        contextLost = true;
      });
      const fakeGl = {
        dispose: glDispose,
        forceContextLoss,
        getContext: () => ({
          isContextLost: () => contextLost,
        }),
        domElement: document.createElement("canvas"),
      };

      // Acquire ownership via SpatialContextManager and register stable callback
      const onGranted = vi.fn();
      const onBlocked = vi.fn();
      const req = SpatialContextManager.requestOwnership("overview-lifecycle-test", {
        onGranted,
        onBlocked,
      });
      expect(req.grantedImmediately).toBe(true);
      expect(onGranted).toHaveBeenCalledTimes(1);
      expect(onBlocked).not.toHaveBeenCalled();

      owner.markManagerRegistered();
      SpatialContextManager.registerContextHandle("overview-lifecycle-test", {
        gl: fakeGl,
        scene: null,
        stopRendering,
        disposeResources: owner.disposeAll,
      });

      // Responsive transition while owned by manager
      const replaced = owner.stageResponsiveGeometries(mobileSet);
      owner.disposeReplacedResponsiveSet(replaced);
      expect(desktopSet.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(pbrMaterials.dispose).toHaveBeenCalledTimes(0);

      // React child unmount fires BEFORE parent shell releases SpatialContextManager ownership:
      // must NOT independently dispose manager-owned materials/geometries
      expect(owner.onReactUnmount().completed).toBe(false);
      expect(pbrMaterials.dispose).toHaveBeenCalledTimes(0);
      expect(mobileSet.deviceRim.dispose).toHaveBeenCalledTimes(0);

      // Manager-driven teardown runs stopRendering -> stable disposeAll -> gl.dispose -> forceContextLoss -> isContextLost() === true
      const releaseResult = await SpatialContextManager.beginTeardown("overview-lifecycle-test");
      expect(releaseResult.released).toBe(true);
      expect(releaseResult.confirmedBy).toBe("sync-isContextLost");
      expect(stopRendering).toHaveBeenCalledTimes(1);
      expect(glDispose).toHaveBeenCalledTimes(1);
      expect(forceContextLoss).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();

      // Latest responsive set (mobileSet) and persistent materials disposed strictly once
      expect(pbrMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(chamberMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(hardwareGeometryPool.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet.probeRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet.deviceRim.dispose).toHaveBeenCalledTimes(1);
    });

    it("enforces strict total capacity bound in HardwareGeometryPool, reuses duplicates at capacity, and supports exception-safe retryable disposal", () => {
      const pool = createHardwareGeometryPool(4);
      const b1 = pool.box(3.8, 0.56, 1.56);
      const b2 = pool.box(3.8, 0.56, 1.56);
      const s1 = pool.unitSphere(12, 12);
      const s2 = pool.unitSphere(12, 12);
      const c1 = pool.cylinder(0.026, 0.026, 0.018, 6);
      const t1 = pool.torus(0.52, 0.035, 16, 48);

      // Identical dimensions return the exact same BufferGeometry reference
      expect(b1).toBe(b2);
      expect(s1).toBe(s2);
      expect(pool.size).toBe(4);
      expect(pool.maxEntries).toBe(4);

      // Duplicate key requests STILL succeed and reuse shared references even at capacity
      expect(pool.box(3.8, 0.56, 1.56)).toBe(b1);
      expect(pool.unitSphere(12, 12)).toBe(s1);
      expect(pool.size).toBe(4);

      // Unseen key at capacity throws deterministically (no unbounded overflow, no eviction)
      const spyB1 = vi.spyOn(b1, "dispose");
      const spyS1 = vi.spyOn(s1, "dispose");
      let failOnce = true;
      const spyC1 = vi.spyOn(c1, "dispose").mockImplementation(() => {
        if (failOnce) {
          failOnce = false;
          throw new Error("simulated GPU buffer dispose fault");
        }
      });
      const spyT1 = vi.spyOn(t1, "dispose");

      expect(() => pool.box(1.1, 2.2, 3.3)).toThrow(HardwareGeometryPoolCapacityError);
      expect(pool.size).toBe(4);
      // Active geometries were never evicted/disposed
      expect(spyB1).not.toHaveBeenCalled();

      // First dispose attempt: c1 throws, but b1, s1, t1 are STILL disposed and pool stays retryable
      expect(() => pool.dispose()).toThrow(/HardwareGeometryPool disposal failed/);
      expect(pool.isDisposed).toBe(false);
      expect(pool.size).toBe(1); // only failed c1 remains
      expect(spyB1).toHaveBeenCalledTimes(1);
      expect(spyS1).toHaveBeenCalledTimes(1);
      expect(spyC1).toHaveBeenCalledTimes(1);
      expect(spyT1).toHaveBeenCalledTimes(1);

      // Retry disposes ONLY c1 without double-disposing b1, s1, or t1
      pool.dispose();
      pool.dispose(); // idempotent once complete
      expect(pool.isDisposed).toBe(true);
      expect(pool.size).toBe(0);
      expect(spyB1).toHaveBeenCalledTimes(1);
      expect(spyS1).toHaveBeenCalledTimes(1);
      expect(spyC1).toHaveBeenCalledTimes(2);
      expect(spyT1).toHaveBeenCalledTimes(1);
    });

    it("releases directional-light shadow map and mapPass independently even if one throws and allows safe retry", () => {
      let mapFailOnce = true;
      const shadowMapDispose = vi.fn(() => {
        if (mapFailOnce) {
          mapFailOnce = false;
          throw new Error("shadow map release fault");
        }
      });
      const shadowMapPassDispose = vi.fn();
      const setMapSize = vi.fn();

      const fakeLight: DirectionalLightLike = {
        castShadow: true,
        shadow: {
          map: { dispose: shadowMapDispose },
          mapPass: { dispose: shadowMapPassDispose },
          needsUpdate: true,
          mapSize: { set: setMapSize },
        },
      };

      // First call: map throws, mapPass STILL disposes and clears to null
      const first = releaseDirectionalLightShadowTargets(fakeLight, { enableShadows: false });
      expect(first.releasedAny).toBe(true);
      expect(first.errors).toHaveLength(1);
      expect(first.errors[0].resourceName).toBe("directionalLight.shadow.map");
      expect(fakeLight.shadow.map).not.toBeNull();
      expect(fakeLight.shadow.mapPass).toBeNull();
      expect(shadowMapPassDispose).toHaveBeenCalledTimes(1);

      // Retry: disposes ONLY map without double-disposing mapPass
      const second = releaseDirectionalLightShadowTargets(fakeLight, { enableShadows: false });
      expect(second.releasedAny).toBe(true);
      expect(second.errors).toEqual([]);
      expect(fakeLight.shadow.map).toBeNull();
      expect(shadowMapDispose).toHaveBeenCalledTimes(2);
      expect(shadowMapPassDispose).toHaveBeenCalledTimes(1);

      // Idempotent third call
      const third = releaseDirectionalLightShadowTargets(fakeLight, { enableShadows: false });
      expect(third.releasedAny).toBe(false);
      expect(third.errors).toEqual([]);
    });

    it("P1-01: isolates throwing resources during finalize(), allows safe retry without double-disposal, and preserves SpatialContextManager context-loss confirmation", async () => {
      let shadowMapFailOnce = true;
      let pbrFailOnce = true;

      const shadowMap = {
        dispose: vi.fn(() => {
          if (shadowMapFailOnce) {
            shadowMapFailOnce = false;
            throw new Error("shadow target boom");
          }
        }),
      };
      const fakeLight: DirectionalLightLike = {
        castShadow: true,
        shadow: {
          map: shadowMap,
          mapPass: { dispose: vi.fn() },
          needsUpdate: true,
        },
      };

      const pbrMaterials = {
        dispose: vi.fn(() => {
          if (pbrFailOnce) {
            pbrFailOnce = false;
            throw new Error("pbr material boom");
          }
        }),
      };
      const chamberMaterials = createSpyDisposable();
      const probePrismGeo = createSpyDisposable();
      const ledSphereGeo = createSpyDisposable();
      const hardwareGeometryPool = createSpyDisposable();
      const desktopSet = {
        lodKey: "desktop" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };

      const owner = new OverviewSceneResourceOwner(
        {
          pbrMaterials,
          chamberMaterials,
          probePrismGeo,
          ledSphereGeo,
          hardwareGeometryPool,
        },
        desktopSet,
      );
      owner.attachKeyDirectionalLight(fakeLight);

      let contextLost = false;
      const stopRendering = vi.fn();
      const glDispose = vi.fn();
      const forceContextLoss = vi.fn(() => {
        contextLost = true;
      });
      const fakeGl = {
        dispose: glDispose,
        forceContextLoss,
        getContext: () => ({ isContextLost: () => contextLost }),
        domElement: document.createElement("canvas"),
      };

      SpatialContextManager.requestOwnership("overview-exception-safe-test", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      owner.markManagerRegistered();
      SpatialContextManager.registerContextHandle("overview-exception-safe-test", {
        gl: fakeGl,
        scene: null,
        stopRendering,
        disposeResources: owner.disposeAll,
      });

      // Manager teardown: shadowMap & pbrMaterials throw, yet EVERY other resource is still disposed
      // AND SpatialContextManager still confirms WebGL context loss!
      const teardownRes = await SpatialContextManager.beginTeardown("overview-exception-safe-test");
      expect(teardownRes.released).toBe(true);
      expect(teardownRes.confirmedBy).toBe("sync-isContextLost");
      expect(teardownRes.cleanupErrors?.some((e) => e.step === "disposeResources")).toBe(true);

      // Owner does NOT claim finalized while 2 resources failed
      expect(owner.isDisposed).toBe(false);
      expect(owner.lastErrors).toHaveLength(2);
      expect(chamberMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(probePrismGeo.dispose).toHaveBeenCalledTimes(1);
      expect(ledSphereGeo.dispose).toHaveBeenCalledTimes(1);
      expect(hardwareGeometryPool.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet.probeRim.dispose).toHaveBeenCalledTimes(1);

      // Retry finalize(): retries ONLY shadowMap and pbrMaterials, NEVER double-disposing others
      const retryRes = owner.finalize();
      expect(retryRes.completed).toBe(true);
      expect(retryRes.errors).toEqual([]);
      expect(owner.isDisposed).toBe(true);
      expect(shadowMap.dispose).toHaveBeenCalledTimes(2);
      expect(pbrMaterials.dispose).toHaveBeenCalledTimes(2);
      expect(chamberMaterials.dispose).toHaveBeenCalledTimes(1);
      expect(hardwareGeometryPool.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet.deviceRim.dispose).toHaveBeenCalledTimes(1);
    });

    it("Finding 1: rejects non-finite HardwareGeometryPool capacities and normalizes finite values", () => {
      expect(() => createHardwareGeometryPool(Number.NaN)).toThrow(RangeError);
      expect(() => createHardwareGeometryPool(Number.POSITIVE_INFINITY)).toThrow(RangeError);
      expect(() => createHardwareGeometryPool(Number.NEGATIVE_INFINITY)).toThrow(RangeError);

      // Default capacity preserved at 96
      const defaultPool = createHardwareGeometryPool();
      expect(defaultPool.maxEntries).toBe(96);
      defaultPool.dispose();

      // Zero and negative finite normalize to 1; duplicate key still reuses, second unseen key throws
      const zeroPool = createHardwareGeometryPool(0);
      expect(zeroPool.maxEntries).toBe(1);
      const onlyBox = zeroPool.box(1, 1, 1);
      expect(zeroPool.box(1, 1, 1)).toBe(onlyBox);
      expect(() => zeroPool.box(2, 2, 2)).toThrow(HardwareGeometryPoolCapacityError);
      zeroPool.dispose();

      const negPool = createHardwareGeometryPool(-5);
      expect(negPool.maxEntries).toBe(1);
      negPool.dispose();

      // Fractional finite normalizes via floor, clamped >= 1
      const fracLowPool = createHardwareGeometryPool(0.5);
      expect(fracLowPool.maxEntries).toBe(1);
      fracLowPool.dispose();

      const fracPool = createHardwareGeometryPool(3.9);
      expect(fracPool.maxEntries).toBe(3);
      fracPool.box(1, 1, 1);
      fracPool.box(2, 2, 2);
      fracPool.box(3, 3, 3);
      expect(fracPool.box(2, 2, 2)).toBeDefined(); // duplicate at cap succeeds
      expect(() => fracPool.box(4, 4, 4)).toThrow(HardwareGeometryPoolCapacityError);
      fracPool.dispose();

      // Valid finite integer preserved
      const validPool = createHardwareGeometryPool(12);
      expect(validPool.maxEntries).toBe(12);
      validPool.dispose();
    });

    it("Finding 2: retains failed responsive geometry disposals, retries without repeating succeeded siblings, and never disposes active geometries prematurely", () => {
      const pbrMaterials = createSpyDisposable();
      const chamberMaterials = createSpyDisposable();
      const probePrismGeo = createSpyDisposable();
      const ledSphereGeo = createSpyDisposable();
      const hardwareGeometryPool = createSpyDisposable();

      let deviceRim1FailuresLeft = 2; // fails on initial swap AND first retry, succeeds on finalize()
      const desktopSet1 = {
        lodKey: "desktop" as const,
        deviceRim: {
          dispose: vi.fn(() => {
            if (deviceRim1FailuresLeft > 0) {
              deviceRim1FailuresLeft -= 1;
              throw new Error("transient WebGL geometry release error");
            }
          }),
        },
        probeRim: createSpyDisposable(),
      };
      const mobileSet1 = {
        lodKey: "mobile" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };
      const desktopSet2 = {
        lodKey: "desktop" as const,
        deviceRim: createSpyDisposable(),
        probeRim: createSpyDisposable(),
      };

      const owner = new OverviewSceneResourceOwner(
        {
          pbrMaterials,
          chamberMaterials,
          probePrismGeo,
          ledSphereGeo,
          hardwareGeometryPool,
        },
        desktopSet1,
      );

      // 1. Desktop -> Mobile swap: desktopSet1.deviceRim throws, sibling probeRim succeeds
      const replaced1 = owner.stageResponsiveGeometries(mobileSet1);
      const res1 = owner.disposeReplacedResponsiveSet(replaced1);
      expect(res1.completed).toBe(false);
      expect(res1.errors).toHaveLength(1);
      expect(owner.pendingReplacedCount).toBe(1);
      expect(desktopSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet1.probeRim.dispose).toHaveBeenCalledTimes(1);
      // Active mobileSet1 geometries MUST NOT be disposed
      expect(mobileSet1.deviceRim.dispose).toHaveBeenCalledTimes(0);
      expect(mobileSet1.probeRim.dispose).toHaveBeenCalledTimes(0);

      // 2. Subsequent Mobile -> Desktop2 swap opportunistically retries desktopSet1.deviceRim
      // (still fails once), disposes mobileSet1 cleanly, and NEVER repeats desktopSet1.probeRim
      const replaced2 = owner.stageResponsiveGeometries(desktopSet2);
      const res2 = owner.disposeReplacedResponsiveSet(replaced2);
      expect(res2.completed).toBe(false);
      expect(owner.pendingReplacedCount).toBe(1);
      expect(desktopSet1.deviceRim.dispose).toHaveBeenCalledTimes(2);
      expect(desktopSet1.probeRim.dispose).toHaveBeenCalledTimes(1); // sibling NOT repeated
      expect(mobileSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet1.probeRim.dispose).toHaveBeenCalledTimes(1);
      // Active desktopSet2 geometries MUST NOT be disposed
      expect(desktopSet2.deviceRim.dispose).toHaveBeenCalledTimes(0);
      expect(desktopSet2.probeRim.dispose).toHaveBeenCalledTimes(0);

      // 3. Final teardown retries desktopSet1.deviceRim (now succeeds), disposes active desktopSet2
      // and persistent pools, leaving zero retained resources
      const finalRes = owner.finalize();
      expect(finalRes.completed).toBe(true);
      expect(finalRes.errors).toEqual([]);
      expect(owner.pendingReplacedCount).toBe(0);
      expect(owner.isDisposed).toBe(true);
      expect(desktopSet1.deviceRim.dispose).toHaveBeenCalledTimes(3);
      expect(desktopSet1.probeRim.dispose).toHaveBeenCalledTimes(1);
      expect(mobileSet1.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet2.deviceRim.dispose).toHaveBeenCalledTimes(1);
      expect(desktopSet2.probeRim.dispose).toHaveBeenCalledTimes(1);
    });
  });
});
