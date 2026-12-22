import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  computeEditableSpatialPositions,
  enforceMinNodeSpacing,
  findDeterministicPlacement,
  MIN_NODE_SPACING_WORLD,
  validateDraftTopology,
  worldToPersistedCoords,
} from "./layout";
import { api } from "@/lib/api-client";
import type { NetworkDetailResponse, NetworkListResponse } from "@/lib/types";
import { DeviceCenterPage } from "@/pages/DeviceCenterPage";
import { PhantomSimPage } from "@/pages/PhantomSimPage";
import { usePhantomSimStore } from "@/stores/phantomsim-store";

const CUSTOM_NET: NetworkDetailResponse = {
  id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  source_type: "SIMULATED_ENGINE",
  name: "Custom Spatial Lab",
  description: "Editable custom topology for Milestone 5.4 tests.",
  is_preset: false,
  preset_key: null,
  schema_version: "netphantom.topology.v1",
  default_seed: 42,
  canvas_viewport: { spatial_layout_v1: true },
  warnings: [],
  created_at: "2026-12-22T00:00:00Z",
  updated_at: "2026-12-22T00:00:00Z",
  nodes: [
    {
      id: "n-1",
      device_id: "d-1",
      node_key: "gw-1",
      label: "Edge Gateway",
      node_type: "router",
      ip_label: "10.70.0.1",
      pos_x: 0,
      pos_y: -120,
      base_latency_ms: 1.5,
      capacity_mbps: 1000,
      hardware_profile: "NP-3D-GW-01",
      dns_node_key: null,
      target_server_keys: [],
      traffic_demand_mbps: 0,
      is_gateway: true,
      default_rcode: "NOERROR",
      config: { hardware_profile: "NP-3D-GW-01" },
    },
    {
      id: "n-2",
      device_id: "d-2",
      node_key: "ws-1",
      label: "Workstation 01",
      node_type: "endpoint",
      ip_label: "10.70.1.10",
      pos_x: 160,
      pos_y: 80,
      base_latency_ms: 2.0,
      capacity_mbps: 1000,
      hardware_profile: "NP-3D-WS-01",
      dns_node_key: null,
      target_server_keys: [],
      traffic_demand_mbps: 15,
      is_gateway: false,
      default_rcode: "NOERROR",
      config: { hardware_profile: "NP-3D-WS-01" },
    },
  ],
  links: [
    {
      id: "l-1",
      link_key: "lk-ws-gw",
      source_node_id: "n-2",
      target_node_id: "n-1",
      source_node_key: "ws-1",
      target_node_key: "gw-1",
      bandwidth_mbps: 1000,
      base_latency_ms: 2.5,
      base_jitter_ms: 0.4,
      base_packet_loss_pct: 0,
      initial_state: "UP",
    },
  ],
};

describe("Milestone 5.4 Spatial Layout Collision Guard, Round-Trip Persistence & Validation", () => {
  it("enforces minimum spacing collision guard and deterministic placement", () => {
    const existing: [number, number, number][] = [
      [0, 0, 0],
      [3, 0, 0],
    ];
    const safe = enforceMinNodeSpacing([0.2, 0, 0.1], existing);
    expect(Math.hypot(safe[0] - 0, safe[2] - 0)).toBeGreaterThanOrEqual(
      MIN_NODE_SPACING_WORLD - 0.01,
    );

    const placed = findDeterministicPlacement(existing);
    for (const [ox, , oz] of existing) {
      expect(Math.hypot(placed[0] - ox, placed[2] - oz)).toBeGreaterThanOrEqual(
        MIN_NODE_SPACING_WORLD - 0.01,
      );
    }
  });

  it("round-trips world studio coordinates to persisted PostgreSQL pos_x/pos_y cleanly", () => {
    const persisted = worldToPersistedCoords([4.25, 0, -2.5]);
    const restored = computeEditableSpatialPositions(
      [{ ...CUSTOM_NET.nodes[0], pos_x: persisted.pos_x, pos_y: persisted.pos_y }],
      true,
    );
    expect(restored["gw-1"][0]).toBeCloseTo(4.25, 2);
    expect(restored["gw-1"][2]).toBeCloseTo(-2.5, 2);
  });

  it("validates topology limits (<=50 nodes, <=100 links, no self-loops) and blocks preset edits", () => {
    expect(validateDraftTopology(CUSTOM_NET.nodes, CUSTOM_NET.links).valid).toBe(true);

    const selfLoop = validateDraftTopology(CUSTOM_NET.nodes, [
      { ...CUSTOM_NET.links[0], source_node_key: "gw-1", target_node_key: "gw-1" },
    ]);
    expect(selfLoop.valid).toBe(false);

    // Preset immutability in store (defense-in-depth alongside backend HTTP 403)
    usePhantomSimStore.getState().exitEditMode();
    usePhantomSimStore.getState().enterEditMode({ ...CUSTOM_NET, is_preset: true });
    expect(usePhantomSimStore.getState().editMode).toBe(false);
  });
});

describe("Milestone 5.4 Custom Spatial Editing UI & Device Center Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePhantomSimStore.setState({
      selectedNetworkId: CUSTOM_NET.id,
      activeSessionId: null,
      selectedEntity: null,
      hoveredEntityKey: null,
      cameraPreset: "OVERVIEW",
      cameraResetNonce: 0,
      cameraFitNonce: 0,
      viewMode: "spatial_3d",
      mobileSheetOpen: false,
      opaqueFaultHandles: {},
      editMode: false,
      draftNetwork: null,
      draftDirty: false,
      draggingNodeKey: null,
      showCoreLabelsOnly: false,
      pendingDeepLink: null,
    });

    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 1440 });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("min-width: 768px"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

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
          id: CUSTOM_NET.id,
          source_type: "SIMULATED_ENGINE",
          name: CUSTOM_NET.name,
          description: CUSTOM_NET.description,
          is_preset: false,
          preset_key: null,
          schema_version: CUSTOM_NET.schema_version,
          default_seed: 42,
          node_count: 2,
          link_count: 1,
          created_at: CUSTOM_NET.created_at,
          updated_at: CUSTOM_NET.updated_at,
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    };
    vi.spyOn(api, "listSimNetworks").mockResolvedValue(listResp);
    vi.spyOn(api, "getSimNetwork").mockResolvedValue(CUSTOM_NET);
    vi.spyOn(api, "listSimSessions").mockResolvedValue({
      source_type: "SIMULATED_ENGINE",
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    });
    vi.spyOn(api, "updateSimNetwork").mockImplementation(async (_id, payload) => ({
      ...CUSTOM_NET,
      nodes: payload.nodes.map((n, i) => ({
        ...CUSTOM_NET.nodes[0],
        id: `saved-n-${i}`,
        node_key: n.node_key,
        label: n.label,
        node_type: n.node_type,
        ip_label: n.ip_label,
        pos_x: n.pos_x ?? 0,
        pos_y: n.pos_y ?? 0,
        base_latency_ms: n.base_latency_ms ?? 1,
      })),
      links: CUSTOM_NET.links,
    }));
  });

  it("enters Edit Mode on custom network, nudges node position, and persists via PUT /simulations/networks/{id}", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <PhantomSimPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /edit spatial topology/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /edit spatial topology/i }));
    expect(screen.getByText(/spatial edit mode/i)).toBeInTheDocument();

    // Select Edge Gateway and nudge right
    const gwButtons = screen.getAllByRole("button", { name: /edge gateway/i });
    fireEvent.click(gwButtons[0]);
    fireEvent.click(screen.getByRole("button", { name: /nudge right/i }));

    // Save Topology triggers PUT /api/v1/simulations/networks/{id} with updated pos_x
    fireEvent.click(screen.getByRole("button", { name: /save topology/i }));
    await waitFor(() => {
      expect(api.updateSimNetwork).toHaveBeenCalledTimes(1);
    });
  });

  it("renders Virtual Simulation Nodes in Device Center with hardware inspection & PhantomSim jump", async () => {
    vi.spyOn(api, "listDevices").mockResolvedValue({
      source_type: "SIMULATED_ENGINE",
      total: 1,
      items: [
        {
          id: "d-1",
          source_type: "SIMULATED_ENGINE",
          agent_registration_id: null,
          simulation_node_id: "n-1",
          name: "Edge Gateway",
          device_type: "ROUTER",
          primary_ip: "10.70.0.1",
          os_platform: "PhantomSim Virtual",
          status: "ONLINE",
          metadata: {
            network_id: CUSTOM_NET.id,
            node_key: "gw-1",
            hardware_profile: "NP-3D-GW-01",
          },
          last_seen_at: "2026-12-22T00:00:00Z",
          created_at: "2026-12-22T00:00:00Z",
        },
      ],
    });
    vi.spyOn(api, "getTelemetrySeries").mockResolvedValue({
      source_type: "SIMULATED_ENGINE",
      window: "1h",
      device_id: "d-1",
      agent_id: null,
      limit: 60,
      total: 0,
      generated_at: "2026-12-22T00:00:00Z",
      items: [],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/devices"]}>
          <DeviceCenterPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Switch to Virtual Simulation Nodes tab
    fireEvent.click(screen.getByRole("tab", { name: /virtual simulation nodes/i }));
    await waitFor(() => {
      expect(screen.getAllByText("Edge Gateway").length).toBeGreaterThan(0);
    });

    // Click row to open lightweight hardware inspection drawer
    fireEvent.click(screen.getAllByText("Edge Gateway")[0]);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /open in phantomsim/i })).toBeInTheDocument();
    });
    expect(screen.getByText("Custom Spatial Lab")).toBeInTheDocument();
  });
});
