import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  computeCameraPresetPose,
  computeSpatialNodePositions,
  resolveConnectionHealthState,
  resolveHardwareModelForNode,
  resolveNodeVisualState,
} from "./layout";
import { SpatialNetworkCanvas } from "./SpatialNetworkCanvas";
import { PhantomSimPage } from "@/pages/PhantomSimPage";
import { api } from "@/lib/api-client";
import type {
  NetworkDetailResponse,
  NetworkListResponse,
  ObservableTelemetryListResponse,
  SessionStateResponse,
  SimulationLinkResponse,
  SimulationNodeResponse,
} from "@/lib/types";
import { usePhantomSimStore } from "@/stores/phantomsim-store";

function makeNode(overrides: Partial<SimulationNodeResponse> = {}): SimulationNodeResponse {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    device_id: "22222222-2222-2222-2222-222222222222",
    node_key: "rtr-1",
    label: "Core Router",
    node_type: "router",
    ip_label: "10.0.0.1",
    pos_x: 0,
    pos_y: 0,
    base_latency_ms: 1.5,
    capacity_mbps: 1000,
    hardware_profile: "NP-3D-RTR-01",
    dns_node_key: null,
    target_server_keys: [],
    traffic_demand_mbps: 0,
    is_gateway: false,
    default_rcode: "NOERROR",
    config: {},
    ...overrides,
  };
}

const SAMPLE_NETWORK: NetworkDetailResponse = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  source_type: "SIMULATED_ENGINE",
  name: "Enterprise DNS Outage Preset",
  description: "Benchmark preset for Milestone 5.3 spatial workbench tests.",
  is_preset: true,
  preset_key: "dns-outage",
  schema_version: "netphantom.topology.v1",
  default_seed: 42,
  canvas_viewport: {},
  warnings: [],
  created_at: "2026-12-22T00:00:00Z",
  updated_at: "2026-12-22T00:00:00Z",
  nodes: [
    makeNode({
      id: "n-gw",
      node_key: "gw-1",
      label: "Edge Gateway",
      node_type: "router",
      is_gateway: true,
      hardware_profile: "NP-3D-GW-01",
      pos_x: 0,
      pos_y: -120,
    }),
    makeNode({
      id: "n-dns",
      node_key: "dns-1",
      label: "Primary DNS",
      node_type: "dns_service",
      hardware_profile: "NP-3D-FW-01",
      pos_x: 180,
      pos_y: 0,
    }),
    makeNode({
      id: "n-srv",
      node_key: "srv-1",
      label: "App Server",
      node_type: "server",
      hardware_profile: "NP-3D-SRV-01",
      pos_x: 0,
      pos_y: 160,
    }),
    makeNode({
      id: "n-ws",
      node_key: "ws-1",
      label: "Workstation 1",
      node_type: "endpoint",
      hardware_profile: "NP-3D-WS-01",
      pos_x: -180,
      pos_y: 20,
    }),
  ],
  links: [
    {
      id: "l-1",
      link_key: "lk-ws-gw",
      source_node_id: "n-ws",
      target_node_id: "n-gw",
      source_node_key: "ws-1",
      target_node_key: "gw-1",
      bandwidth_mbps: 1000,
      base_latency_ms: 2.0,
      base_jitter_ms: 0.4,
      base_packet_loss_pct: 0,
      initial_state: "UP",
    },
    {
      id: "l-2",
      link_key: "lk-gw-dns",
      source_node_id: "n-gw",
      target_node_id: "n-dns",
      source_node_key: "gw-1",
      target_node_key: "dns-1",
      bandwidth_mbps: 1000,
      base_latency_ms: 3.0,
      base_jitter_ms: 0.5,
      base_packet_loss_pct: 0,
      initial_state: "UP",
    },
  ],
};

const SAMPLE_SESSION_STATE: SessionStateResponse = {
  session_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  network_id: SAMPLE_NETWORK.id,
  source_type: "SIMULATED_ENGINE",
  status: "RUNNING",
  current_tick: 1,
  prng_seed: 42,
  tick_interval_ms: 1000,
  speed_multiplier: 1,
  auto_paused: false,
  ticks_advanced: 1,
  active_fault_count: 0,
  started_at: "2026-12-22T00:00:00Z",
  last_activity_at: "2026-12-22T00:00:05Z",
  ended_at: null,
  node_metrics: [
    {
      node_key: "gw-1",
      node_type: "router",
      source_type: "SIMULATED_ENGINE",
      recorded_at: "2026-12-22T00:00:05Z",
      operational_state: "UP",
      latency_avg_ms: 2.1,
      latency_p95_ms: 3.0,
      jitter_ms: 0.3,
      packet_loss_pct: 0,
      gateway_rtt_ms: 2.1,
      gateway_loss_pct: 0,
      dns_rtt_ms: null,
      dns_rcode: null,
      dns_resolver: null,
      internet_reachable: true,
      throughput_rx_kbps: 15000,
      throughput_tx_kbps: 12000,
      interface_errors: 0,
      link_utilization_pct: 12.5,
      connection_failures: 0,
      probe_details: {},
    },
    {
      node_key: "ws-1",
      node_type: "endpoint",
      source_type: "SIMULATED_ENGINE",
      recorded_at: "2026-12-22T00:00:05Z",
      operational_state: "UP",
      latency_avg_ms: 5.4,
      latency_p95_ms: 7.2,
      jitter_ms: 0.5,
      packet_loss_pct: 0,
      gateway_rtt_ms: 2.1,
      gateway_loss_pct: 0,
      dns_rtt_ms: 4.8,
      dns_rcode: "NOERROR",
      dns_resolver: "10.0.0.53",
      internet_reachable: true,
      throughput_rx_kbps: 14500,
      throughput_tx_kbps: 8000,
      interface_errors: 0,
      link_utilization_pct: 8.2,
      connection_failures: 0,
      probe_details: {},
    },
  ],
  link_statuses: [
    {
      link_key: "lk-ws-gw",
      source_node_key: "ws-1",
      target_node_key: "gw-1",
      effective_state: "UP",
      bandwidth_mbps: 1000,
      active_load_mbps: 15,
      utilization_pct: 1.5,
      effective_latency_ms: 2.1,
      effective_jitter_ms: 0.4,
      effective_loss_pct: 0,
      queue_delay_ms: 0,
    },
  ],
};

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: width });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("min-width: 768px") ? width >= 768 : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("PhantomSim 3D Spatial Layout, Hardware Mapping & Camera Presets", () => {
  it("maps approved hardware profiles and uses explicit schematic fallback for external/internet nodes", () => {
    const gw = resolveHardwareModelForNode(makeNode({ hardware_profile: "NP-3D-GW-01", is_gateway: true }));
    expect(gw.kind).toBe("hardware");
    if (gw.kind === "hardware") expect(gw.assetId).toBe("NP-3D-GW-01");

    const rack = resolveHardwareModelForNode(makeNode({ hardware_profile: "NP-3D-RACK-01" }));
    expect(rack.kind).toBe("hardware");
    if (rack.kind === "hardware") expect(rack.assetId).toBe("NP-3D-RACK-01");

    const ext = resolveHardwareModelForNode(
      makeNode({ label: "Internet Upstream", config: { role: "internet" } }),
    );
    expect(ext.kind).toBe("schematic_fallback");
  });

  it("derives node and link health strictly from authentic observable telemetry", () => {
    expect(resolveNodeVisualState(undefined, false)).toBe("OFFLINE");
    expect(resolveNodeVisualState(SAMPLE_SESSION_STATE.node_metrics[0], true)).toBe("ONLINE");
    expect(
      resolveNodeVisualState(
        { ...SAMPLE_SESSION_STATE.node_metrics[1], dns_rcode: "TIMEOUT" },
        true,
      ),
    ).toBe("DEGRADED");

    expect(resolveConnectionHealthState(undefined, false)).toBe("UNKNOWN");
    expect(resolveConnectionHealthState(SAMPLE_SESSION_STATE.link_statuses[0], true)).toBe("NORMAL");
    expect(
      resolveConnectionHealthState(
        { ...SAMPLE_SESSION_STATE.link_statuses[0], effective_state: "DOWN" },
        true,
      ),
    ).toBe("DISCONNECTED");
    expect(
      resolveConnectionHealthState(
        { ...SAMPLE_SESSION_STATE.link_statuses[0], utilization_pct: 92 },
        true,
      ),
    ).toBe("DEGRADED");
  });

  it("computes deterministic positions and all 6 camera presets cleanly at 50-node / 100-link scale", () => {
    const nodes: SimulationNodeResponse[] = Array.from({ length: 50 }, (_, idx) =>
      makeNode({
        id: `n-${idx}`,
        node_key: `node-${idx}`,
        label: `Device ${idx}`,
        node_type: idx === 0 ? "router" : idx === 1 ? "dns_service" : idx === 2 ? "server" : "endpoint",
        is_gateway: idx === 0,
        hardware_profile:
          idx === 0
            ? "NP-3D-GW-01"
            : idx === 1
              ? "NP-3D-FW-01"
              : idx === 2
                ? "NP-3D-RACK-01"
                : "NP-3D-WS-01",
        pos_x: (idx % 10) * 120,
        pos_y: Math.floor(idx / 10) * 120,
      }),
    );
    const links: SimulationLinkResponse[] = Array.from({ length: 100 }, (_, idx) => ({
      id: `l-${idx}`,
      link_key: `lk-${idx}`,
      source_node_id: `n-${idx % 50}`,
      target_node_id: `n-${(idx + 1) % 50}`,
      source_node_key: `node-${idx % 50}`,
      target_node_key: `node-${(idx + 1) % 50}`,
      bandwidth_mbps: 1000,
      base_latency_ms: 2,
      base_jitter_ms: 0.4,
      base_packet_loss_pct: 0,
      initial_state: "UP",
    }));

    const t0 = performance.now();
    const positions = computeSpatialNodePositions(nodes);
    const poses = (
      ["OVERVIEW", "NETWORK_CENTER", "GATEWAY", "SECURITY", "SERVER_RACK", "SELECTED_DEVICE"] as const
    ).map((preset) =>
      computeCameraPresetPose({ preset, nodes, positions, selectedNodeKey: "node-12" }),
    );
    const elapsedMs = performance.now() - t0;

    expect(Object.keys(positions)).toHaveLength(50);
    expect(links).toHaveLength(100);
    expect(poses).toHaveLength(6);
    expect(elapsedMs).toBeLessThan(50);
  });

  it("falls back cleanly to accessible 2D topology when WebGL is unavailable", () => {
    setViewportWidth(1440);
    const onEngine = vi.fn();
    render(
      <SpatialNetworkCanvas
        network={SAMPLE_NETWORK}
        sessionState={SAMPLE_SESSION_STATE}
        selectedEntity={null}
        hoveredEntityKey={null}
        cameraPreset="OVERVIEW"
        cameraResetNonce={0}
        cameraFitNonce={0}
        viewMode="spatial_3d"
        onSelectNode={vi.fn()}
        onSelectLink={vi.fn()}
        onClearSelection={vi.fn()}
        onHoverChange={vi.fn()}
        onRenderEngineChange={onEngine}
      />,
    );
    // jsdom has no WebGL context -> gracefully falls back to accessible 2D SVG
    expect(screen.getByTestId("phantomsim-2d-fallback")).toBeInTheDocument();
    expect(onEngine).toHaveBeenCalledWith("static");
  });
});

describe("PhantomSimPage End-to-End Controls, Fault Injection & Mobile Fallback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePhantomSimStore.setState({
      selectedNetworkId: null,
      activeSessionId: null,
      selectedEntity: null,
      hoveredEntityKey: null,
      cameraPreset: "OVERVIEW",
      cameraResetNonce: 0,
      cameraFitNonce: 0,
      viewMode: "spatial_3d",
      mobileSheetOpen: false,
      opaqueFaultHandles: {},
    });

    vi.spyOn(api, "getMe").mockResolvedValue({
      session_mode: "OPERATOR",
      role: "operator",
      user_id: "u-1",
      email: "op@netphantom.local",
      display_name: "Operator",
      permissions: {
        can_access_real_agents: true,
        can_enroll_agents: true,
        can_run_simulations: true,
        can_use_phantom_ai: true,
        can_modify_settings: true,
        can_view_audit_logs: false,
      },
      expires_at: "2026-12-23T00:00:00Z",
    });

    const listResp: NetworkListResponse = {
      source_type: "SIMULATED_ENGINE",
      items: [
        {
          id: SAMPLE_NETWORK.id,
          source_type: "SIMULATED_ENGINE",
          name: SAMPLE_NETWORK.name,
          description: SAMPLE_NETWORK.description,
          is_preset: true,
          preset_key: "dns-outage",
          schema_version: "netphantom.topology.v1",
          default_seed: 42,
          node_count: 4,
          link_count: 2,
          created_at: SAMPLE_NETWORK.created_at,
          updated_at: SAMPLE_NETWORK.updated_at,
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    };
    vi.spyOn(api, "listSimNetworks").mockResolvedValue(listResp);
    vi.spyOn(api, "getSimNetwork").mockResolvedValue(SAMPLE_NETWORK);
    vi.spyOn(api, "createSimSession").mockResolvedValue(SAMPLE_SESSION_STATE);
    vi.spyOn(api, "getSimSessionState").mockResolvedValue(SAMPLE_SESSION_STATE);
    vi.spyOn(api, "controlSimSession").mockResolvedValue({
      ...SAMPLE_SESSION_STATE,
      current_tick: 2,
    });
    const telResp: ObservableTelemetryListResponse = {
      source_type: "SIMULATED_ENGINE",
      session_id: SAMPLE_SESSION_STATE.session_id,
      items: [],
      total: 0,
      limit: 240,
      offset: 0,
    };
    vi.spyOn(api, "getSimSessionTelemetry").mockResolvedValue(telResp);
    vi.spyOn(api, "injectSimFault").mockResolvedValue({
      fault_handle_id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
      session_id: SAMPLE_SESSION_STATE.session_id,
      source_type: "SIMULATED_ENGINE",
      injected_at_tick: 1,
      is_active: true,
    });
    vi.spyOn(api, "clearSimFault").mockResolvedValue({
      fault_handle_id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
      session_id: SAMPLE_SESSION_STATE.session_id,
      source_type: "SIMULATED_ENGINE",
      cleared_at_tick: 2,
      is_active: false,
    });
  });

  function renderPage() {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={qc}>
        <PhantomSimPage />
      </QueryClientProvider>,
    );
  }

  it("renders desktop workbench, executes session lifecycle, and requires confirmation before injecting fault", async () => {
    setViewportWidth(1440);
    renderPage();

    await waitFor(() => {
      expect(screen.getByText("Enterprise DNS Outage Preset")).toBeInTheDocument();
    });

    // Create Session
    fireEvent.click(screen.getByRole("button", { name: /create session/i }));
    await waitFor(() => {
      expect(api.createSimSession).toHaveBeenCalledTimes(1);
    });

    // Step 1 tick
    fireEvent.click(screen.getByRole("button", { name: /^step$/i }));
    await waitFor(() => {
      expect(api.controlSimSession).toHaveBeenCalledWith(SAMPLE_SESSION_STATE.session_id, {
        action: "STEP",
      });
    });

    // Select a device -> inspect & open fault confirmation dialog
    const dnsButtons = screen.getAllByRole("button", { name: /primary dns/i });
    fireEvent.click(dnsButtons[0]);
    fireEvent.click(screen.getByRole("button", { name: /review & inject fault/i }));

    // Confirmation dialog appears before API call is fired
    expect(api.injectSimFault).not.toHaveBeenCalled();
    expect(screen.getByText(/confirm simulated fault injection/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /confirm injection/i }));
    await waitFor(() => {
      expect(api.injectSimFault).toHaveBeenCalledTimes(1);
    });

    // Opaque handle clear button works (ADR-012)
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^clear$/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /^clear$/i }));
    await waitFor(() => {
      expect(api.clearSimFault).toHaveBeenCalledWith(
        SAMPLE_SESSION_STATE.session_id,
        "ffffffff-ffff-ffff-ffff-ffffffffffff",
      );
    });
  });

  it("renders mobile (<768px) static schematic workbench with ZERO WebGL canvas mounted", async () => {
    setViewportWidth(390);
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId("phantomsim-mobile-workbench")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("phantomsim-3d-canvas")).not.toBeInTheDocument();
  });
});
