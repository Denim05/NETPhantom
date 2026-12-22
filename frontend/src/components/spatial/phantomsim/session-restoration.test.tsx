import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api-client";
import type {
  NetworkDetailResponse,
  NetworkListResponse,
  SessionListResponse,
  SessionStateResponse,
  SessionSummaryResponse,
} from "@/lib/types";
import {
  PhantomSimPage,
  selectAuthoritativeActiveSession,
} from "@/pages/PhantomSimPage";
import { usePhantomSimStore } from "@/stores/phantomsim-store";

const NET_A_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const NET_B_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

const NET_LIST: NetworkListResponse = {
  source_type: "SIMULATED_ENGINE",
  items: [
    {
      id: NET_A_ID,
      source_type: "SIMULATED_ENGINE",
      name: "Preset Alpha",
      description: "First preset.",
      is_preset: true,
      preset_key: "preset-alpha",
      schema_version: "netphantom.topology.v1",
      default_seed: 42,
      node_count: 2,
      link_count: 1,
      created_at: "2026-12-22T00:00:00Z",
      updated_at: "2026-12-22T00:00:00Z",
    },
    {
      id: NET_B_ID,
      source_type: "SIMULATED_ENGINE",
      name: "Preset Beta",
      description: "Second preset.",
      is_preset: true,
      preset_key: "preset-beta",
      schema_version: "netphantom.topology.v1",
      default_seed: 99,
      node_count: 2,
      link_count: 1,
      created_at: "2026-12-22T00:00:00Z",
      updated_at: "2026-12-22T00:00:00Z",
    },
  ],
  total: 2,
  limit: 50,
  offset: 0,
};

function makeNetworkDetail(id: string, name: string): NetworkDetailResponse {
  return {
    id,
    source_type: "SIMULATED_ENGINE",
    name,
    description: `${name} description`,
    is_preset: true,
    preset_key: name.toLowerCase().replace(/\s+/g, "-"),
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
        pos_y: -100,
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
}

function makeSessionSummary(
  overrides: Partial<SessionSummaryResponse> = {},
): SessionSummaryResponse {
  return {
    session_id: "sess-running-1",
    network_id: NET_B_ID,
    source_type: "SIMULATED_ENGINE",
    status: "RUNNING",
    current_tick: 12,
    prng_seed: 42,
    tick_interval_ms: 1000,
    speed_multiplier: 1,
    is_demo_sandbox: false,
    started_at: "2026-12-22T10:00:00Z",
    last_activity_at: "2026-12-22T10:05:00Z",
    ended_at: null,
    ...overrides,
  };
}

function makeSessionState(
  overrides: Partial<SessionStateResponse> = {},
): SessionStateResponse {
  return {
    session_id: "sess-running-1",
    network_id: NET_B_ID,
    source_type: "SIMULATED_ENGINE",
    status: "RUNNING",
    current_tick: 12,
    prng_seed: 42,
    tick_interval_ms: 1000,
    speed_multiplier: 1,
    auto_paused: false,
    ticks_advanced: 0,
    active_fault_count: 0,
    started_at: "2026-12-22T10:00:00Z",
    last_activity_at: "2026-12-22T10:05:00Z",
    ended_at: null,
    node_metrics: [],
    link_statuses: [],
    ...overrides,
  };
}

function renderSimPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/sim"]}>
        <PhantomSimPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 5.5.1 (P55-F03) — Active Session Restoration After Browser Refresh", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Simulate fresh browser refresh: client Zustand store has NO selectedNetworkId / activeSessionId
    usePhantomSimStore.setState({
      selectedNetworkId: null,
      activeSessionId: null,
      selectedEntity: null,
      hoveredEntityKey: null,
      editMode: false,
      draftNetwork: null,
      draftDirty: false,
      draggingNodeKey: null,
      pendingDeepLink: null,
      opaqueFaultHandles: {},
    });
    // Use mobile viewport width so WebGL canvas is not mounted in jsdom
    Object.defineProperty(window, "innerWidth", { value: 390, writable: true });
    vi.spyOn(api, "getMe").mockResolvedValue({
      session_mode: "OPERATOR",
      role: "OPERATOR",
      user_id: "u-op",
      email: "op@netphantom.local",
      display_name: "Operator",
      demo_sandbox: false,
    } as never);
    vi.spyOn(api, "listSimNetworks").mockResolvedValue(NET_LIST);
    vi.spyOn(api, "getSimNetwork").mockImplementation(async (id: string) =>
      id === NET_B_ID
        ? makeNetworkDetail(NET_B_ID, "Preset Beta")
        : makeNetworkDetail(NET_A_ID, "Preset Alpha"),
    );
    vi.spyOn(api, "getSimSessionTelemetry").mockResolvedValue({
      session_id: "sess-running-1",
      source_type: "SIMULATED_ENGINE",
      items: [],
      total: 0,
      limit: 240,
      offset: 0,
    });
  });

  it("selectAuthoritativeActiveSession deterministically prefers RUNNING > PAUSED and most recent activity", () => {
    const stopped = makeSessionSummary({
      session_id: "s-stopped",
      status: "STOPPED",
      last_activity_at: "2026-12-22T12:00:00Z",
    });
    const pausedNewer = makeSessionSummary({
      session_id: "s-paused-newer",
      status: "PAUSED",
      last_activity_at: "2026-12-22T11:30:00Z",
    });
    const runningOlder = makeSessionSummary({
      session_id: "s-running-older",
      status: "RUNNING",
      last_activity_at: "2026-12-22T11:00:00Z",
    });
    const runningNewest = makeSessionSummary({
      session_id: "s-running-newest",
      status: "RUNNING",
      last_activity_at: "2026-12-22T11:15:00Z",
    });

    expect(
      selectAuthoritativeActiveSession([stopped, pausedNewer, runningOlder, runningNewest])
        ?.session_id,
    ).toBe("s-running-newest");

    expect(
      selectAuthoritativeActiveSession([stopped, pausedNewer])?.session_id,
    ).toBe("s-paused-newer");

    expect(selectAuthoritativeActiveSession([stopped])).toBeNull();
  });

  it("reattaches to an existing RUNNING session after browser refresh with zero duplicate creation", async () => {
    const createSpy = vi.spyOn(api, "createSimSession");
    vi.spyOn(api, "listSimSessions").mockResolvedValue({
      source_type: "SIMULATED_ENGINE",
      items: [makeSessionSummary({ session_id: "sess-run-42", network_id: NET_B_ID, status: "RUNNING" })],
      total: 1,
      limit: 20,
      offset: 0,
    } satisfies SessionListResponse);
    const getStateSpy = vi
      .spyOn(api, "getSimSessionState")
      .mockResolvedValue(
        makeSessionState({
          session_id: "sess-run-42",
          network_id: NET_B_ID,
          status: "RUNNING",
          current_tick: 19,
        }),
      );

    renderSimPage();

    await waitFor(() => {
      expect(usePhantomSimStore.getState().activeSessionId).toBe("sess-run-42");
      expect(usePhantomSimStore.getState().selectedNetworkId).toBe(NET_B_ID);
    });
    await waitFor(() => {
      expect(getStateSpy).toHaveBeenCalledWith("sess-run-42");
    });
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("reattaches to an existing PAUSED session after browser refresh", async () => {
    const createSpy = vi.spyOn(api, "createSimSession");
    vi.spyOn(api, "listSimSessions").mockResolvedValue({
      source_type: "SIMULATED_ENGINE",
      items: [makeSessionSummary({ session_id: "sess-paused-7", network_id: NET_B_ID, status: "PAUSED" })],
      total: 1,
      limit: 20,
      offset: 0,
    } satisfies SessionListResponse);
    vi.spyOn(api, "getSimSessionState").mockResolvedValue(
      makeSessionState({
        session_id: "sess-paused-7",
        network_id: NET_B_ID,
        status: "PAUSED",
        current_tick: 8,
      }),
    );

    renderSimPage();

    await waitFor(() => {
      expect(usePhantomSimStore.getState().activeSessionId).toBe("sess-paused-7");
      expect(usePhantomSimStore.getState().selectedNetworkId).toBe(NET_B_ID);
    });
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("falls back cleanly to first preset when no active sessions exist", async () => {
    const createSpy = vi.spyOn(api, "createSimSession");
    vi.spyOn(api, "listSimSessions").mockResolvedValue({
      source_type: "SIMULATED_ENGINE",
      items: [makeSessionSummary({ session_id: "sess-old", status: "STOPPED" })],
      total: 1,
      limit: 20,
      offset: 0,
    } satisfies SessionListResponse);

    renderSimPage();

    await waitFor(() => {
      expect(usePhantomSimStore.getState().selectedNetworkId).toBe(NET_A_ID);
    });
    expect(usePhantomSimStore.getState().activeSessionId).toBeNull();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("clears expired/inaccessible (404/403) session handle gracefully without crashing", async () => {
    vi.spyOn(api, "listSimSessions").mockResolvedValue({
      source_type: "SIMULATED_ENGINE",
      items: [makeSessionSummary({ session_id: "sess-gone", network_id: NET_A_ID, status: "RUNNING" })],
      total: 1,
      limit: 20,
      offset: 0,
    } satisfies SessionListResponse);
    vi.spyOn(api, "getSimSessionState").mockRejectedValue(
      new ApiError({
        status: 404,
        code: "NOT_FOUND",
        message: "Simulation session not found.",
      }),
    );

    renderSimPage();

    await waitFor(() => {
      expect(usePhantomSimStore.getState().activeSessionId).toBeNull();
    });
    expect(
      await screen.findByText(/previously attached simulation session expired/i),
    ).toBeInTheDocument();
  });

  it("handles API unavailability during session discovery without crashing or creating duplicates", async () => {
    const createSpy = vi.spyOn(api, "createSimSession");
    vi.spyOn(api, "listSimSessions").mockRejectedValue(new Error("Network unreachable"));

    renderSimPage();

    await waitFor(() => {
      expect(usePhantomSimStore.getState().selectedNetworkId).toBe(NET_A_ID);
    });
    expect(usePhantomSimStore.getState().activeSessionId).toBeNull();
    expect(createSpy).not.toHaveBeenCalled();
  });
});
