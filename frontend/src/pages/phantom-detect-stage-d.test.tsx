import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnomalySummaryResponse } from "@/lib/types";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AUTH_QUERY_KEY } from "@/hooks/use-auth";
import { SpatialContextManager } from "@/components/spatial/SpatialContextManager";
import { useUiStore } from "@/stores/ui-store";
import { PhantomDetectPage } from "./PhantomDetectPage";
import phantomDetectPageRaw from "./PhantomDetectPage.tsx?raw";
import phantomDetectChamberRaw from "./PhantomDetectChamber.tsx?raw";

/**
 * Milestone 6.4.3 — Stage D: PhantomDetect Page & Live API Integration Test Suite.
 *
 * Covers all 17 mandatory Stage D verification areas:
 *  1. Static boundary audit (zero static 3D imports, zero direct fetch(), zero getSimSessionState)
 *  2. /detect route mount inside SpatialEnvironmentShell + live API parameter wiring
 *  3. Session discovery & validation (Operator Real, Operator Sim, Demo Sim, foreign ?session= guard)
 *  4. Strict Demo Sandbox zero-REAL_AGENT-request isolation & URL coercion
 *  5. Provenance switching & cross-provenance selection/filter clearing
 *  6. On-demand anomaly detail loading & localized detail failure retry
 *  7. On-demand incident lookup (ADR-031 disclosure), failure handling, and Investigate / analyze flow
 *  8. Explicit Detection Scan lifecycle, concurrent-click guard, and honest backend receipt
 *  9. Rate-limit (429) handling without auto-looping or wiping chamber
 * 10. Stale async response protection (out-of-order delayed fetch never replaces newer source)
 * 11. Polling & stale-telemetry behavior (15s refetch, zero duplicate polling loops, STALE DATA badge)
 * 12. Spatial camera shortcuts (1-4 vs R), cycling, inspector/dock toggles & input suppression
 * 13. HUD <-> Stage <-> Mobile Sheet synchronization & time-window query wiring
 * 14. CSS 3D fallback mode under WebGL unsupported
 * 15. Mobile SpatialBottomSheet integration (390x844 half, 390x620 peek, modal Escape)
 * 16. Unmount resource & SpatialContextManager ownership cleanup
 * 17. Auth expiry (401 -> /login redirect), revoked session (403/404), and expired auth scan guard
 */

const FUTURE_EXPIRY = "2099-12-31T23:59:59Z";
const PAST_EXPIRY = "2020-01-01T00:00:00Z";

const REAL_SESSION_ID = "11111111-1111-4111-8111-111111111111";
const SIM_SESSION_ID = "22222222-2222-4222-8222-222222222222";
const DEMO_SESSION_ID = "33333333-3333-4333-8333-333333333333";
const FOREIGN_SESSION_ID = "99999999-9999-4999-8999-999999999999";

const REAL_DEVICE_ID = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const SIM_DEVICE_ID = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";

const REAL_ANOMALY_ID = "cccccccc-1111-4111-8111-cccccccccccc";
const SIM_ANOMALY_ID = "dddddddd-2222-4222-8222-dddddddddddd";
const SIM_UNLINKED_ANOMALY_ID = "eeeeeeee-2222-4222-8222-eeeeeeeeeeee";
const SIM_INCIDENT_ID = "ffffffff-2222-4222-8222-ffffffffffff";
const SIM_NETWORK_ID = "77777777-2222-4222-8222-777777777777";

function makeOperatorAuth(expiresAt = FUTURE_EXPIRY) {
  return {
    session_mode: "OPERATOR" as const,
    role: "operator" as const,
    user_id: "10000000-0000-4000-8000-000000000001",
    email: "op@netphantom.local",
    display_name: "Operator",
    expires_at: expiresAt,
    permissions: {
      can_access_real_agents: true,
      can_enroll_agents: true,
      can_run_simulations: true,
      can_use_phantom_ai: true,
      can_modify_settings: true,
      can_view_audit_logs: false,
    },
  };
}

function makeDemoAuth(expiresAt = FUTURE_EXPIRY) {
  return {
    session_mode: "DEMO_SANDBOX" as const,
    role: "demo_viewer" as const,
    user_id: "20000000-0000-4000-8000-000000000002",
    email: "demo@netphantom.local",
    display_name: "Demo Viewer",
    expires_at: expiresAt,
    permissions: {
      can_access_real_agents: false,
      can_enroll_agents: false,
      can_run_simulations: true,
      can_use_phantom_ai: true,
      can_modify_settings: false,
      can_view_audit_logs: false,
    },
  };
}

const REAL_ANOMALY = {
  id: REAL_ANOMALY_ID,
  source_type: "REAL_AGENT" as const,
  session_id: REAL_SESSION_ID,
  device_id: REAL_DEVICE_ID,
  device_label: "workstation-edge",
  incident_id: null,
  anomaly_type: "LATENCY_ANOMALY",
  severity: "HIGH" as const,
  status: "OPEN" as const,
  detector_method: "ZSCORE_FALLBACK" as const,
  anomaly_score: 0.84,
  detected_at: "2026-12-27T12:00:00Z",
};

const SIM_ANOMALY = {
  id: SIM_ANOMALY_ID,
  source_type: "SIMULATED_ENGINE" as const,
  session_id: SIM_SESSION_ID,
  device_id: SIM_DEVICE_ID,
  device_label: "sim-dns-01",
  incident_id: SIM_INCIDENT_ID,
  anomaly_type: "DNS_FAILURE_SIGNAL",
  severity: "CRITICAL" as const,
  status: "OPEN" as const,
  detector_method: "RULE_THRESHOLD" as const,
  anomaly_score: 0.97,
  detected_at: "2026-12-27T12:05:00Z",
};

const SIM_UNLINKED_ANOMALY = {
  id: SIM_UNLINKED_ANOMALY_ID,
  source_type: "SIMULATED_ENGINE" as const,
  session_id: SIM_SESSION_ID,
  device_id: SIM_DEVICE_ID,
  device_label: "sim-dns-01",
  incident_id: null,
  anomaly_type: "PACKET_LOSS_ANOMALY",
  severity: "MEDIUM" as const,
  status: "OPEN" as const,
  detector_method: "ZSCORE_FALLBACK" as const,
  anomaly_score: 0.68,
  detected_at: "2026-12-27T12:03:00Z",
};

const DEMO_ANOMALY = {
  ...SIM_ANOMALY,
  session_id: DEMO_SESSION_ID,
};

const SIM_ANOMALY_DETAIL = {
  ...SIM_ANOMALY,
  baseline_snapshot: {
    sample_count: 24,
    cold_start_active: false,
    medians: { dns_rtt_ms: 14.5, latency_avg_ms: 19.0 },
    mads: { dns_rtt_ms: 2.1, latency_avg_ms: 3.0 },
  },
  observed_snapshot: {
    dns_rtt_ms: 412.0,
    dns_rcode: "SERVFAIL",
    operational_state: "DEGRADED",
  },
  feature_contributions: {
    dns_rtt_ms: 5.4,
    packet_loss_pct: 1.9,
  },
};

const SIM_INCIDENT_DETAIL = {
  id: SIM_INCIDENT_ID,
  source_type: "SIMULATED_ENGINE" as const,
  session_id: SIM_SESSION_ID,
  primary_device_id: SIM_DEVICE_ID,
  title: "[SIMULATED] DNS Resolution Failure on sim-dns-01",
  severity: "CRITICAL" as const,
  status: "OPEN" as const,
  root_cause_category: "DNS_RESOLUTION_FAILURE" as const,
  confidence_score: 0.91,
  is_calibrated_probability: false as const,
  confidence_breakdown: {
    signal_strength: 0.95,
    corroborating_checks: 0.9,
    topology_consistency: 0.88,
    sample_sufficiency: 0.85,
  },
  evidence_count: 2,
  opened_at: "2026-12-27T12:05:01Z",
  resolved_at: null,
  updated_at: "2026-12-27T12:05:05Z",
  hypotheses: [],
  blast_radius: {
    suspected_root_entity: "sim-dns-01",
    affected_node_keys: ["sim-dns-01"],
  },
  evidence: [],
  anomalies: [SIM_ANOMALY],
  latest_explanation: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "X-Request-ID": "req-stage-d-01" },
  });
}

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location-probe">{`${loc.pathname}${loc.search}`}</div>;
}

function renderDetectRoute(initialUrl = "/detect") {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return {
    queryClient: qc,
    ...render(
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[initialUrl]}>
            <LocationProbe />
            <Routes>
              <Route path="/detect" element={<PhantomDetectPage />} />
              <Route path="/ai" element={<div data-testid="ai-route">PhantomAI Route</div>} />
              <Route path="/login" element={<div data-testid="login-route">Login Route</div>} />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    ),
  };
}

function setViewport(width: number, height: number) {
  Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: width });
  Object.defineProperty(window, "innerHeight", { writable: true, configurable: true, value: height });
  window.dispatchEvent(new Event("resize"));
}

function createStandardMockFetch(options?: {
  auth?: ReturnType<typeof makeOperatorAuth> | ReturnType<typeof makeDemoAuth>;
  anomalies?: readonly AnomalySummaryResponse[];
  simSessions?: Array<Record<string, unknown>>;
  realSeriesItems?: Array<Record<string, unknown>>;
  simSeriesItems?: Array<Record<string, unknown>>;
  onRequest?: (url: string, init?: RequestInit) => Response | Promise<Response> | undefined;
}) {
  const seenRequests: Array<{ url: string; method: string; body: string | null }> = [];
  const authPayload = options?.auth ?? makeOperatorAuth();
  const isDemo = authPayload.session_mode === "DEMO_SANDBOX";
  const allAnomalies = options?.anomalies ?? (isDemo ? [DEMO_ANOMALY] : [REAL_ANOMALY, SIM_ANOMALY]);
  const simSessions =
    options?.simSessions ??
    (isDemo
      ? [
          {
            session_id: DEMO_SESSION_ID,
            network_id: SIM_NETWORK_ID,
            source_type: "SIMULATED_ENGINE",
            status: "RUNNING",
            current_tick: 24,
            prng_seed: 42,
            tick_interval_ms: 1000,
            speed_multiplier: 1,
            is_demo_sandbox: true,
            started_at: "2026-12-27T11:50:00Z",
            last_activity_at: "2026-12-27T12:05:00Z",
            ended_at: null,
          },
        ]
      : [
          {
            session_id: SIM_SESSION_ID,
            network_id: SIM_NETWORK_ID,
            source_type: "SIMULATED_ENGINE",
            status: "RUNNING",
            current_tick: 28,
            prng_seed: 101,
            tick_interval_ms: 1000,
            speed_multiplier: 1,
            is_demo_sandbox: false,
            started_at: "2026-12-27T11:50:00Z",
            last_activity_at: "2026-12-27T12:05:00Z",
            ended_at: null,
          },
          {
            session_id: DEMO_SESSION_ID,
            network_id: SIM_NETWORK_ID,
            source_type: "SIMULATED_ENGINE",
            status: "RUNNING",
            current_tick: 10,
            prng_seed: 9,
            tick_interval_ms: 1000,
            speed_multiplier: 1,
            is_demo_sandbox: true,
            started_at: "2026-12-27T11:40:00Z",
            last_activity_at: "2026-12-27T11:45:00Z",
            ended_at: null,
          },
        ]);

  const realSeriesItems = options?.realSeriesItems ?? [
    {
      id: 1001,
      source_type: "REAL_AGENT",
      session_id: REAL_SESSION_ID,
      device_id: REAL_DEVICE_ID,
      recorded_at: "2026-12-27T12:04:00Z",
      latency_avg_ms: 28.4,
      latency_p95_ms: 41.2,
      jitter_ms: 3.1,
      packet_loss_pct: 0.4,
      gateway_rtt_ms: 2.2,
      gateway_loss_pct: 0,
      dns_rtt_ms: 12.1,
      dns_rcode: "NOERROR",
      dns_resolver: "1.1.1.1",
      internet_reachable: true,
      throughput_rx_kbps: 4200,
      throughput_tx_kbps: 1400,
      interface_errors: 0,
      link_utilization_pct: 18,
      connection_failures: 0,
      probe_details: {},
    },
  ];

  const simSeriesItems = options?.simSeriesItems ?? [
    {
      id: 2001,
      source_type: "SIMULATED_ENGINE",
      session_id: isDemo ? DEMO_SESSION_ID : SIM_SESSION_ID,
      device_id: SIM_DEVICE_ID,
      recorded_at: "2026-12-27T12:05:00Z",
      latency_avg_ms: 64.5,
      latency_p95_ms: 92.0,
      jitter_ms: 7.4,
      packet_loss_pct: 1.5,
      gateway_rtt_ms: 4.1,
      gateway_loss_pct: 0,
      dns_rtt_ms: 412.0,
      dns_rcode: "SERVFAIL",
      dns_resolver: "10.0.0.53",
      internet_reachable: true,
      throughput_rx_kbps: 8400,
      throughput_tx_kbps: 3100,
      interface_errors: 0,
      link_utilization_pct: 42,
      connection_failures: 1,
      probe_details: {},
    },
  ];

  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? init.body : null;
    seenRequests.push({ url, method, body });

    if (options?.onRequest) {
      const override = await options.onRequest(url, init);
      if (override) return override;
    }

    if (url.endsWith("/api/v1/auth/me")) {
      return jsonResponse(authPayload);
    }

    if (url.includes("/api/v1/simulations/sessions")) {
      return jsonResponse({
        source_type: "SIMULATED_ENGINE",
        items: simSessions,
        total: simSessions.length,
        limit: 20,
        offset: 0,
      });
    }

    if (url.includes("/api/v1/simulations/networks/")) {
      return jsonResponse({
        id: SIM_NETWORK_ID,
        name: "Campus Core Lab",
        description: "Simulated topology",
        source_type: "SIMULATED_ENGINE",
        preset_key: "campus_core",
        is_preset: true,
        nodes: [
          {
            id: "node-1",
            device_id: SIM_DEVICE_ID,
            node_key: "sim-dns-01",
            label: "sim-dns-01",
            hardware_profile: "NP-3D-DNS-01",
            node_type: "DNS_SERVER",
            is_gateway: false,
            x: 0,
            y: 0,
          },
        ],
        links: [],
      });
    }

    if (url.includes("/api/v1/simulations/networks")) {
      return jsonResponse({
        items: [
          {
            id: SIM_NETWORK_ID,
            name: "Campus Core Lab",
            source_type: "SIMULATED_ENGINE",
            node_count: 1,
            link_count: 0,
          },
        ],
        total: 1,
        limit: 50,
        offset: 0,
      });
    }

    if (url.includes("/api/v1/telemetry/series")) {
      const parsed = new URL(url, "http://localhost");
      const src = parsed.searchParams.get("source_type");
      const win = parsed.searchParams.get("window") ?? "1h";
      if (src === "REAL_AGENT") {
        return jsonResponse({
          source_type: "REAL_AGENT",
          window: win,
          device_id: null,
          agent_id: null,
          limit: 120,
          total: realSeriesItems.length,
          generated_at: "2026-12-27T12:05:00Z",
          items: realSeriesItems,
        });
      }
      return jsonResponse({
        source_type: "SIMULATED_ENGINE",
        window: win,
        device_id: null,
        agent_id: null,
        limit: 120,
        total: simSeriesItems.length,
        generated_at: "2026-12-27T12:05:00Z",
        items: simSeriesItems,
      });
    }

    if (url.includes("/api/v1/devices")) {
      const parsed = new URL(url, "http://localhost");
      const src = parsed.searchParams.get("source_type");
      if (src === "REAL_AGENT") {
        return jsonResponse({
          items: [
            {
              id: REAL_DEVICE_ID,
              source_type: "REAL_AGENT",
              name: "workstation-edge",
              device_type: "WORKSTATION",
              primary_ip: "192.168.1.44",
              status: "DEGRADED",
              metadata: {},
              last_seen_at: "2026-12-27T12:04:00Z",
            },
          ],
          total: 1,
        });
      }
      return jsonResponse({
        items: [
          {
            id: SIM_DEVICE_ID,
            source_type: "SIMULATED_ENGINE",
            name: "sim-dns-01",
            device_type: "SERVER",
            primary_ip: "10.0.0.53",
            status: "DEGRADED",
            metadata: {},
            last_seen_at: "2026-12-27T12:05:00Z",
          },
        ],
        total: 1,
      });
    }

    if (url.includes("/api/v1/diagnostics/anomalies/")) {
      const id = url.split("/api/v1/diagnostics/anomalies/")[1]?.split("?")[0];
      if (id === SIM_ANOMALY_ID) {
        return jsonResponse(
          isDemo ? { ...SIM_ANOMALY_DETAIL, session_id: DEMO_SESSION_ID } : SIM_ANOMALY_DETAIL,
        );
      }
      return jsonResponse({
        ...REAL_ANOMALY,
        baseline_snapshot: { sample_count: 14, cold_start_active: true, medians: { latency_avg_ms: 21 }, mads: { latency_avg_ms: 2 } },
        observed_snapshot: { latency_avg_ms: 95 },
        feature_contributions: { latency_avg_ms: 4.1 },
      });
    }

    if (url.includes("/api/v1/diagnostics/anomalies")) {
      const parsed = new URL(url, "http://localhost");
      const src = parsed.searchParams.get("source_type");
      const sev = parsed.searchParams.get("severity");
      const st = parsed.searchParams.get("status");
      const methodParam = parsed.searchParams.get("detector_method");
      const filtered = allAnomalies.filter((a) => {
        if (src && a.source_type !== src) return false;
        if (sev && a.severity !== sev) return false;
        if (st && a.status !== st) return false;
        if (methodParam && a.detector_method !== methodParam) return false;
        return true;
      });
      return jsonResponse({
        items: filtered,
        total: filtered.length,
        limit: Number(parsed.searchParams.get("limit") ?? 20),
        offset: Number(parsed.searchParams.get("offset") ?? 0),
      });
    }

    if (url.includes("/api/v1/diagnostics/incidents/")) {
      return jsonResponse(
        isDemo ? { ...SIM_INCIDENT_DETAIL, session_id: DEMO_SESSION_ID } : SIM_INCIDENT_DETAIL,
      );
    }

    if (url.endsWith("/api/v1/diagnostics/detect") && method === "POST") {
      const parsedBody = body ? (JSON.parse(body) as { session_id: string }) : { session_id: "" };
      return jsonResponse({
        session_id: parsedBody.session_id,
        source_type: parsedBody.session_id === REAL_SESSION_ID ? "REAL_AGENT" : "SIMULATED_ENGINE",
        samples_evaluated: 42,
        anomalies_created: 1,
        anomalies_updated: 2,
        anomalies_resolved: 0,
        detector_methods_used: ["RULE_THRESHOLD", "ZSCORE_FALLBACK"],
        sklearn_available: false,
        elapsed_ms: 11,
        anomalies: [],
      });
    }

    if (url.endsWith("/api/v1/diagnostics/analyze") && method === "POST") {
      return jsonResponse({
        session_id: isDemo ? DEMO_SESSION_ID : SIM_SESSION_ID,
        source_type: "SIMULATED_ENGINE",
        anomalies_evaluated: 1,
        incident: SIM_INCIDENT_DETAIL,
      });
    }

    return jsonResponse({}, 404);
  });

  return { spy, seenRequests };
}

describe("Milestone 6.4.3 Stage D — PhantomDetectPage Spatial & Live API Integration", () => {
  beforeEach(() => {
    SpatialContextManager.resetForTests();
    setViewport(1280, 820);
    // jsdom polyfills required by Radix Select portals
    if (typeof Element !== "undefined") {
      Element.prototype.scrollIntoView = vi.fn();
      Element.prototype.hasPointerCapture = vi.fn(() => false);
      Element.prototype.releasePointerCapture = vi.fn();
    }
    useUiStore.setState({
      timeWindow: "1h",
      timezone: "UTC",
      reducedMotion: false,
      polling: {
        status: "connected",
        lastSyncAt: "2026-12-27T12:05:00Z",
        cursor: 10,
        errorCount: 0,
        intervalMs: 4000,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    SpatialContextManager.resetForTests();
  });

  it("1. Enforces static architectural boundaries on PhantomDetectPage & PhantomDetectChamber (zero static 3D, zero direct fetch, zero getSimSessionState)", () => {
    for (const raw of [phantomDetectPageRaw, phantomDetectChamberRaw]) {
      const codeWithoutComments = raw
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(codeWithoutComments).not.toMatch(/from\s+["']three["']/);
      expect(codeWithoutComments).not.toMatch(/from\s+["']@react-three\/fiber["']/);
      expect(codeWithoutComments).not.toMatch(/from\s+["']@react-three\/drei["']/);
      expect(codeWithoutComments).not.toMatch(
        /import\s+[\s\S]*?from\s+["'][^"']*AnomalySignalScene["']/,
      );
      expect(codeWithoutComments).not.toMatch(/\bfetch\s*\(/);
      expect(codeWithoutComments).not.toMatch(/getSimSessionState/);
    }
    expect(phantomDetectPageRaw).toMatch(/React\.lazy\s*\(\s*\(\)\s*=>\s*import\s*\(\s*["']\.\/PhantomDetectChamber["']\s*\)\s*\)/);
    expect(phantomDetectChamberRaw).toMatch(/React\.lazy\s*\(\s*\(\)\s*=>\s*import\s*\(/);
    expect(phantomDetectChamberRaw).toMatch(/refetchInterval:\s*15_000/);
    expect(phantomDetectChamberRaw).toMatch(/refetchIntervalInBackground:\s*false/);
  });

  it("2. Mounts /detect inside SpatialEnvironmentShell with live API integration and CSS 3D fallback under WebGL unsupported", async () => {
    const { seenRequests } = createStandardMockFetch();

    renderDetectRoute("/detect");

    const shell = await screen.findByTestId("spatial-environment-shell", undefined, {
      timeout: 5000,
    });
    expect(shell).toHaveAttribute("data-environment-id", "phantom-detect-chamber");
    expect(shell).toHaveAttribute("data-render-mode", "css3d-fallback");
    expect(screen.getByTestId("detect-css3d-stage")).toBeInTheDocument();
    expect(screen.getByTestId("detect-spatial-hud")).toBeInTheDocument();
    expect(screen.getByTestId("detect-print-summary")).toBeInTheDocument();

    // Live anomalies from both Real & Simulated hemispheres render cleanly
    expect(
      (
        await screen.findAllByRole(
          "button",
          { name: /DNS Resolution Failure/i },
          { timeout: 5000 },
        )
      ).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByRole("button", { name: /Latency Deviation/i }).length,
    ).toBeGreaterThanOrEqual(1);

    // On-demand detail & incident endpoints MUST NOT fire before explicit user selection
    expect(
      seenRequests.some((r) => r.url.includes("/api/v1/diagnostics/anomalies/")),
    ).toBe(false);
    expect(
      seenRequests.some((r) => r.url.includes("/api/v1/diagnostics/incidents/")),
    ).toBe(false);
    // Passive mount MUST NOT call getSimSessionState (/state)
    expect(seenRequests.some((r) => r.url.includes("/state"))).toBe(false);
  });

  it("3. Enforces strict Demo Sandbox zero-REAL_AGENT-request isolation, URL coercion, and authorized Demo detection scan", async () => {
    const { seenRequests } = createStandardMockFetch({ auth: makeDemoAuth() });

    // Even with a malicious/erroneous ?source=REAL_AGENT deep link, Demo MUST coerce to SIMULATED_ENGINE
    renderDetectRoute("/detect?source=REAL_AGENT");

    expect(
      (
        await screen.findAllByRole(
          "button",
          { name: /DNS Resolution Failure/i },
          { timeout: 5000 },
        )
      ).length,
    ).toBeGreaterThanOrEqual(1);

    // West REAL_AGENT hemisphere stays visibly locked
    expect(screen.getByTestId("detect-css3d-demo-lock")).toBeInTheDocument();
    // Provenance dropdown hidden in Demo Sandbox
    expect(screen.queryByLabelText("Filter by provenance")).toBeNull();
    // URL coerced away from REAL_AGENT
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toContain("source=SIMULATED_ENGINE");
    });

    // ZERO REAL_AGENT, /api/v1/agents, or /state calls across all network traffic
    const forbidden = seenRequests.filter(
      (r) =>
        r.url.includes("REAL_AGENT") ||
        r.url.includes("/api/v1/agents") ||
        r.url.includes("/state"),
    );
    expect(forbidden).toEqual([]);

    // Demo viewer CAN explicitly run a detection scan on their validated Demo Sandbox session
    const scanBtn = screen.getByRole("button", { name: /Run Detection Scan/i });
    expect(scanBtn).not.toBeDisabled();
    fireEvent.click(scanBtn);

    expect(await screen.findByText(/42 samples evaluated/i)).toBeInTheDocument();
    const detectPost = seenRequests.find(
      (r) => r.url.endsWith("/api/v1/diagnostics/detect") && r.method === "POST",
    );
    expect(detectPost).toBeDefined();
    expect(JSON.parse(detectPost!.body!)).toEqual({ session_id: DEMO_SESSION_ID });
  });

  it("4. Validates session discovery, blocks foreign ?session= UUIDs, and disables scan when no accessible session exists", async () => {
    const { seenRequests } = createStandardMockFetch({
      auth: makeDemoAuth(),
      anomalies: [],
      simSessions: [],
      simSeriesItems: [],
    });

    renderDetectRoute(`/detect?session=${FOREIGN_SESSION_ID}`);

    expect(await screen.findByTestId("detect-session-scope-notice")).toHaveTextContent(
      /outside your authorized provenance scope/i,
    );

    // Scan button MUST be disabled when no validated session is available
    const scanBtn = screen.getByRole("button", { name: /Run Detection Scan/i });
    expect(scanBtn).toBeDisabled();

    // Foreign session was never dispatched to POST /detect or listAnomalies
    expect(seenRequests.some((r) => r.url.includes(FOREIGN_SESSION_ID))).toBe(false);
    expect(seenRequests.some((r) => r.url.endsWith("/api/v1/diagnostics/detect"))).toBe(false);
  });

  it("5. Loads anomaly detail strictly on-demand, handles detail failures with Retry, and loads correlated incident with ADR-031 disclosure", async () => {
    let failDetailOnce = true;
    let failIncidentOnce = true;

    const { seenRequests } = createStandardMockFetch({
      onRequest: (url) => {
        if (url.includes(`/api/v1/diagnostics/anomalies/${SIM_ANOMALY_ID}`) && failDetailOnce) {
          failDetailOnce = false;
          return jsonResponse({ error: { code: "DB_ERR", message: "Snapshot timeout" } }, 500);
        }
        if (url.includes(`/api/v1/diagnostics/incidents/${SIM_INCIDENT_ID}`) && failIncidentOnce) {
          failIncidentOnce = false;
          return jsonResponse({ error: { code: "INC_ERR", message: "Incident service busy" } }, 500);
        }
        return undefined;
      },
    });

    renderDetectRoute("/detect");

    const simButtons = await screen.findAllByRole("button", { name: /DNS Resolution Failure/i });
    fireEvent.click(simButtons[0]);

    // First detail attempt fails -> localized ErrorPanel with Retry inside Forensic Inspector
    expect(await screen.findByText(/Unable to load anomaly detail/i)).toBeInTheDocument();
    const retryButtons = screen.getAllByRole("button", { name: /Retry/i });
    fireEvent.click(retryButtons[0]);

    // Retry succeeds -> displays ADR-045 disclosure, N=24 established baseline, MAD sigma contributions & DNS RCODE
    const hud = screen.getByTestId("detect-spatial-hud");
    expect(
      await within(hud).findByText(
        /Layer 1 Detector Score \(0\.00–1\.00\) — Not a Calibrated Probability/i,
      ),
    ).toBeInTheDocument();
    expect(await within(hud).findByText(/N = 24 · Established/i)).toBeInTheDocument();
    expect(within(hud).getByText(/DNS: SERVFAIL/i)).toBeInTheDocument();
    expect(within(hud).getByText(/\+5\.40σ/i)).toBeInTheDocument();

    // Incident lookup does NOT run until explicit button click
    expect(
      seenRequests.some((r) => r.url.includes(`/api/v1/diagnostics/incidents/${SIM_INCIDENT_ID}`)),
    ).toBe(false);

    fireEvent.click(within(hud).getByRole("button", { name: /Load Correlated Evidence/i }));

    // First incident lookup fails cleanly with role="alert"
    expect(await within(hud).findByText(/Unable to correlate incident/i)).toBeInTheDocument();
    // Dismiss error & click Load Correlated Evidence again -> succeeds with ADR-031 disclosure
    fireEvent.click(within(hud).getByRole("button", { name: /Retry/i }));
    fireEvent.click(within(hud).getByRole("button", { name: /Load Correlated Evidence/i }));

    expect(
      await within(hud).findByText(/\[SIMULATED\] DNS Resolution Failure on sim-dns-01/i),
    ).toBeInTheDocument();
    expect(
      within(hud).getByText(
        /Evidence-Strength Composite Score — Not a Calibrated Probability \(ADR-031\)/i,
      ),
    ).toBeInTheDocument();
  });

  it("6. Handles Investigate navigation (linked incident direct vs. unlinked POST /analyze)", async () => {
    const { seenRequests } = createStandardMockFetch({
      anomalies: [SIM_UNLINKED_ANOMALY],
    });

    renderDetectRoute("/detect");

    const investigateBtns = await screen.findAllByRole("button", { name: /Investigate/i });
    fireEvent.click(investigateBtns[0]);

    expect(await screen.findByTestId("ai-route")).toBeInTheDocument();
    expect(screen.getByTestId("location-probe").textContent).toBe(`/ai?incident=${SIM_INCIDENT_ID}`);

    const analyzeCall = seenRequests.find(
      (r) => r.url.endsWith("/api/v1/diagnostics/analyze") && r.method === "POST",
    );
    expect(analyzeCall).toBeDefined();
    expect(JSON.parse(analyzeCall!.body!)).toEqual({
      session_id: SIM_SESSION_ID,
      run_detection_first: false,
    });
  });

  it("7. Prevents duplicate concurrent detection scans and handles 429 rate limits cleanly without fabricating receipts", async () => {
    let resolvePendingScan: ((res: Response) => void) | null = null;
    let detectCallCount = 0;

    createStandardMockFetch({
      onRequest: (url, init) => {
        if (url.endsWith("/api/v1/diagnostics/detect") && init?.method === "POST") {
          detectCallCount += 1;
          if (detectCallCount === 1) {
            return new Promise<Response>((resolve) => {
              resolvePendingScan = resolve;
            });
          }
          return jsonResponse(
            { error: { code: "RATE_LIMITED", message: "Too many detection requests" } },
            429,
          );
        }
        return undefined;
      },
    });

    renderDetectRoute("/detect?source=REAL_AGENT");

    // Wait for REAL_AGENT session discovery from TelemetrySeriesPoint.session_id
    const scanBtn = await screen.findByRole("button", { name: /Run Detection Scan/i });
    await waitFor(() => expect(scanBtn).not.toBeDisabled());

    // Rapid double-click must dispatch strictly ONE POST /detect
    fireEvent.click(scanBtn);
    fireEvent.click(scanBtn);

    expect(await screen.findByText(/Running Layer 1 detection scan/i)).toBeInTheDocument();
    expect(detectCallCount).toBe(1);

    // Resolve first scan with genuine backend receipt
    await act(async () => {
      resolvePendingScan!(
        jsonResponse({
          session_id: REAL_SESSION_ID,
          source_type: "REAL_AGENT",
          samples_evaluated: 18,
          anomalies_created: 0,
          anomalies_updated: 1,
          anomalies_resolved: 0,
          detector_methods_used: ["ZSCORE_FALLBACK"],
          sklearn_available: false,
          elapsed_ms: 9,
          anomalies: [],
        }),
      );
    });

    expect(await screen.findByText(/18 samples evaluated/i)).toBeInTheDocument();

    // Second explicit scan triggers backend 429 -> alert rendered, zero fabricated receipt
    fireEvent.click(screen.getByRole("button", { name: /Run Detection Scan/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Rate limit exceeded \(429\)/i);
    expect(detectCallCount).toBe(2);
    // Chamber & ledger remain intact after 429
    expect(screen.getByTestId("detect-spatial-hud")).toBeInTheDocument();
  });

  it("8. Clears stale cross-provenance selection on source switch and blocks out-of-order delayed responses", async () => {
    let resolveDelayedRealList: ((res: Response) => void) | null = null;
    let realFetchStarted = false;

    createStandardMockFetch({
      onRequest: (url) => {
        if (url.includes("/api/v1/diagnostics/anomalies") && url.includes("source_type=REAL_AGENT")) {
          if (!realFetchStarted) {
            realFetchStarted = true;
            return new Promise<Response>((resolve) => {
              resolveDelayedRealList = resolve;
            });
          }
        }
        return undefined;
      },
    });

    renderDetectRoute("/detect");

    // Initially loads both Real & Sim in ALL mode; select the REAL_AGENT anomaly
    const realBtns = await screen.findAllByRole("button", { name: /Latency Deviation/i });
    fireEvent.click(realBtns[0]);
    expect(await screen.findByText(/LATENCY_ANOMALY · workstation-edge/i)).toBeInTheDocument();

    // Switch provenance to REAL_AGENT (triggers slow delayed fetch)
    const provTrigger = screen.getByRole("combobox", { name: /Filter by provenance/i });
    fireEvent.click(provTrigger);
    fireEvent.click(await screen.findByRole("option", { name: /Real Agent Only/i }));

    await waitFor(() => expect(realFetchStarted).toBe(true));

    // Before the slow REAL_AGENT fetch resolves, immediately switch to SIMULATED_ENGINE
    fireEvent.click(screen.getByRole("combobox", { name: /Filter by provenance/i }));
    fireEvent.click(await screen.findByRole("option", { name: /Simulated Only/i }));

    // Cross-provenance REAL_AGENT inspector MUST be closed and SIMULATED anomaly rendered
    await waitFor(() => {
      expect(screen.queryByText(/LATENCY_ANOMALY · workstation-edge/i)).toBeNull();
    });
    expect(
      (
        await screen.findAllByRole(
          "button",
          { name: /DNS Resolution Failure/i },
          { timeout: 5000 },
        )
      ).length,
    ).toBeGreaterThanOrEqual(1);

    // Now resolve the stale delayed REAL_AGENT response out-of-order — MUST NOT overwrite SIMULATED view!
    await act(async () => {
      resolveDelayedRealList!(
        jsonResponse({ items: [REAL_ANOMALY], total: 1, limit: 20, offset: 0 }),
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Latency Deviation/i })).toBeNull();
      expect(
        screen.getAllByRole("button", { name: /DNS Resolution Failure/i }).length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it("9. Supports spatial camera controls (1-4 vs R), anomaly cycling, dock/inspector toggles, and editable-input suppression", async () => {
    createStandardMockFetch();

    renderDetectRoute("/detect");
    await screen.findAllByRole("button", { name: /DNS Resolution Failure/i });

    // Key `2` selects CAM-02 (Critical Core)
    fireEvent.keyDown(window, { key: "2" });
    await waitFor(() => {
      expect(screen.getByTestId("detect-css3d-stage")).toHaveAttribute(
        "data-camera-preset",
        "critical_core",
      );
    });

    // Key `R` resets active preset WITHOUT jumping back to CAM-01
    fireEvent.keyDown(window, { key: "r" });
    expect(screen.getByTestId("detect-css3d-stage")).toHaveAttribute(
      "data-camera-preset",
      "critical_core",
    );

    // Key `D` cycles dock compact -> expanded -> collapsed
    const dock = screen.getByTestId("detect-analytical-dock");
    expect(dock).toHaveAttribute("data-dock-state", "compact");
    fireEvent.keyDown(window, { key: "d" });
    expect(dock).toHaveAttribute("data-dock-state", "expanded");

    // Key `]` selects first anomaly and opens Forensic Inspector (switches preset to entity_focus / CAM-05)
    fireEvent.keyDown(window, { key: "]" });
    expect(await screen.findByText(/DNS_FAILURE_SIGNAL · sim-dns-01/i)).toBeInTheDocument();
    expect(screen.getByTestId("detect-css3d-stage")).toHaveAttribute(
      "data-camera-preset",
      "entity_focus",
    );

    // Typing `1` inside SearchInput MUST be suppressed (must NOT change camera preset from entity_focus)
    const searchInput = screen.getByLabelText("Search anomalies on loaded page");
    searchInput.focus();
    fireEvent.keyDown(searchInput, { key: "1" });
    expect(screen.getByTestId("detect-css3d-stage")).toHaveAttribute(
      "data-camera-preset",
      "entity_focus",
    );

    // Modifier key Ctrl+1 MUST be suppressed
    searchInput.blur();
    fireEvent.keyDown(window, { key: "1", ctrlKey: true });
    expect(screen.getByTestId("detect-css3d-stage")).toHaveAttribute(
      "data-camera-preset",
      "entity_focus",
    );

    // Escape dismisses selection & closes inspector
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByText(/DNS_FAILURE_SIGNAL · sim-dns-01/i)).toBeNull();
    });
  });

  it("10. Surfaces stale telemetry state cleanly and handles manual Refresh without duplicate polling", async () => {
    useUiStore.setState({
      polling: {
        status: "degraded",
        lastSyncAt: "2026-12-27T11:55:00Z",
        cursor: 10,
        errorCount: 3,
        intervalMs: 4000,
      },
    });
    const { seenRequests } = createStandardMockFetch();

    renderDetectRoute("/detect");
    await screen.findAllByRole("button", { name: /DNS Resolution Failure/i });

    expect(screen.getByTestId("detect-freshness-badge")).toHaveTextContent("STALE DATA");

    const beforeCount = seenRequests.filter(
      (r) => r.url.includes("/api/v1/diagnostics/anomalies") && !r.url.includes("/anomalies/"),
    ).length;

    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));

    await waitFor(() => {
      const afterCount = seenRequests.filter(
        (r) => r.url.includes("/api/v1/diagnostics/anomalies") && !r.url.includes("/anomalies/"),
      ).length;
      expect(afterCount).toBe(beforeCount + 1);
    });
  });

  it("11. Integrates mobile SpatialBottomSheet (390x844 half, 390x620 peek, modal Escape) and single-hemisphere switching", async () => {
    setViewport(390, 844);
    createStandardMockFetch();

    const { unmount } = renderDetectRoute("/detect");

    // Desktop Plane 3 analytical dock omitted on mobile
    expect(screen.queryByTestId("detect-analytical-dock")).toBeNull();

    const sheet = await screen.findByTestId("spatial-bottom-sheet");
    expect(sheet).toHaveAttribute("data-snap", "half");
    expect(screen.getByTestId("detect-mobile-sheet-content")).toBeInTheDocument();

    // Expand bottom sheet -> activates modal dialog semantics & Escape collapses back to half
    fireEvent.click(screen.getByRole("button", { name: /Set Signal Forensics to Expanded/i }));
    await waitFor(() => {
      expect(sheet).toHaveAttribute("data-snap", "expanded");
      expect(sheet).toHaveAttribute("role", "dialog");
      expect(sheet).toHaveAttribute("aria-modal", "true");
    });

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(sheet).toHaveAttribute("data-snap", "half");
    });

    // Switch mobile hemisphere to Simulated Lab -> mobile sheet & CSS 3D fallback sync together
    const simGroup = screen.getByRole("group", { name: /Mobile provenance hemisphere/i });
    fireEvent.click(within(simGroup).getByRole("button", { name: /Simulated Lab/i }));
    expect(
      (
        await screen.findAllByRole(
          "button",
          { name: /DNS Resolution Failure/i },
          { timeout: 5000 },
        )
      ).length,
    ).toBeGreaterThanOrEqual(1);

    unmount();

    // Short mobile viewport (390x620) defaults to `peek` snap
    setViewport(390, 620);
    renderDetectRoute("/detect");
    const shortSheet = await screen.findByTestId("spatial-bottom-sheet");
    expect(shortSheet).toHaveAttribute("data-snap", "peek");
  });

  it("12. Releases SpatialContextManager cleanly on unmount and handles 401 expiry + 403/404 revoked session errors", async () => {
    // 12a. Unmount cleanup verification
    createStandardMockFetch();
    const { unmount } = renderDetectRoute("/detect");
    await screen.findByTestId("spatial-environment-shell");
    unmount();

    const snap = SpatialContextManager.getSnapshot();
    expect(snap.activeWebGLOwnerId).toBeNull();
    expect(snap.waitingCount).toBe(0);

    vi.restoreAllMocks();

    // 12b. Expired local auth disables scan cleanly via validateDetectSessionAction()
    createStandardMockFetch({ auth: makeOperatorAuth(PAST_EXPIRY) });
    const expiredRun = renderDetectRoute("/detect");
    const disabledScan = await screen.findByRole("button", { name: /Run Detection Scan/i });
    expect(disabledScan).toBeDisabled();
    expiredRun.unmount();

    vi.restoreAllMocks();

    // 12c. Revoked / forbidden session on POST /detect surfaces 403 alert cleanly
    createStandardMockFetch({
      onRequest: (url, init) => {
        if (url.endsWith("/api/v1/diagnostics/detect") && init?.method === "POST") {
          return jsonResponse({ error: { code: "FORBIDDEN", message: "Session revoked" } }, 403);
        }
        return undefined;
      },
    });
    const forbiddenRun = renderDetectRoute("/detect?source=SIMULATED_ENGINE");
    const simScanBtn = await screen.findByRole("button", { name: /Run Detection Scan/i });
    await waitFor(() => expect(simScanBtn).not.toBeDisabled());
    fireEvent.click(simScanBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Access denied \(403\)/i);
    forbiddenRun.unmount();

    vi.restoreAllMocks();

    // 12d. Deleted / expired monitoring session (404) on POST /detect clears session cleanly
    createStandardMockFetch({
      onRequest: (url, init) => {
        if (url.endsWith("/api/v1/diagnostics/detect") && init?.method === "POST") {
          return jsonResponse({ error: { code: "NOT_FOUND", message: "Session gone" } }, 404);
        }
        return undefined;
      },
    });
    const notFoundRun = renderDetectRoute("/detect?source=SIMULATED_ENGINE");
    const nfScanBtn = await screen.findByRole("button", { name: /Run Detection Scan/i });
    await waitFor(() => expect(nfScanBtn).not.toBeDisabled());
    fireEvent.click(nfScanBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(/no longer available \(404\)/i);
    notFoundRun.unmount();

    vi.restoreAllMocks();

    // 12e. Backend HTTP 401 triggers clean redirect to /login
    createStandardMockFetch({
      onRequest: (url) => {
        if (url.includes("/api/v1/diagnostics/anomalies")) {
          return jsonResponse({ error: { code: "UNAUTHORIZED", message: "Token expired" } }, 401);
        }
        return undefined;
      },
    });
    renderDetectRoute("/detect");
    expect(await screen.findByTestId("login-route")).toBeInTheDocument();
  });

  it("13. Synchronizes device selection, device filter, time-window changes, and server filter params across HUD and API", async () => {
    const { seenRequests } = createStandardMockFetch();

    renderDetectRoute("/detect");
    await screen.findAllByRole("button", { name: /DNS Resolution Failure/i });

    // Select a device pedestal in the CSS 3D fallback -> opens Device Forensic Inspector
    const cssStage = screen.getByTestId("detect-css3d-stage");
    const devicePedestalBtn = within(cssStage)
      .getAllByRole("button", { name: /sim-dns-01/i })
      .find((btn) => !btn.textContent?.includes("DNS Resolution Failure"));
    expect(devicePedestalBtn).toBeDefined();
    fireEvent.click(devicePedestalBtn!);
    expect((await screen.findAllByText(/10\.0\.0\.53/i)).length).toBeGreaterThanOrEqual(1);

    // Filter Ledger by selected device -> emits device_id=<SIM_DEVICE_ID> to GET /api/v1/diagnostics/anomalies
    fireEvent.click(screen.getByRole("button", { name: /^Filter Ledger$/i }));
    await waitFor(() => {
      expect(
        seenRequests.some(
          (r) =>
            r.url.includes("/api/v1/diagnostics/anomalies") &&
            r.url.includes(`device_id=${SIM_DEVICE_ID}`),
        ),
      ).toBe(true);
    });

    // Change TimeRangeControl window (1h -> 24h) -> updates getTelemetrySeries window=24h
    const btn24h = screen.getByRole("radio", { name: /^24h$/i });
    fireEvent.click(btn24h);
    await waitFor(() => {
      expect(
        seenRequests.some(
          (r) => r.url.includes("/api/v1/telemetry/series") && r.url.includes("window=24h"),
        ),
      ).toBe(true);
    });

    // Change detector tier filter -> emits detector_method=RULE_THRESHOLD
    const tierSelect = screen.getByRole("combobox", { name: /Filter by detector tier/i });
    fireEvent.click(tierSelect);
    fireEvent.click(await screen.findByRole("option", { name: /Rule Threshold \(A\)/i }));
    await waitFor(() => {
      expect(
        seenRequests.some(
          (r) =>
            r.url.includes("/api/v1/diagnostics/anomalies") &&
            r.url.includes("detector_method=RULE_THRESHOLD"),
        ),
      ).toBe(true);
    });
  });

  it("14. Triggers idempotent single auth-expiry redirect on 401 from realDevices, simDevices, simNetworks, and simNetworkDetail queries", async () => {
    const auxiliaryCases: Array<{
      name: string;
      matcher: (url: string) => boolean;
      auth?: ReturnType<typeof makeOperatorAuth> | ReturnType<typeof makeDemoAuth>;
    }> = [
      {
        name: "realDevicesQuery",
        matcher: (url) => url.includes("/api/v1/devices") && url.includes("source_type=REAL_AGENT"),
      },
      {
        name: "simDevicesQuery",
        matcher: (url) =>
          url.includes("/api/v1/devices") && url.includes("source_type=SIMULATED_ENGINE"),
      },
      {
        name: "simNetworksQuery",
        matcher: (url) =>
          url.includes("/api/v1/simulations/networks") &&
          !url.includes(`/api/v1/simulations/networks/${SIM_NETWORK_ID}`),
      },
      {
        name: "simNetworkDetailQuery",
        matcher: (url) => url.includes(`/api/v1/simulations/networks/${SIM_NETWORK_ID}`),
      },
    ];

    for (const testCase of auxiliaryCases) {
      createStandardMockFetch({
        auth: testCase.auth,
        onRequest: (url) => {
          if (testCase.matcher(url)) {
            return jsonResponse(
              { error: { code: "UNAUTHORIZED", message: `${testCase.name} expired` } },
              401,
            );
          }
          return undefined;
        },
      });

      const rendered = renderDetectRoute("/detect");
      const setQueryDataSpy = vi.spyOn(rendered.queryClient, "setQueryData");

      expect(await screen.findByTestId("login-route", undefined, { timeout: 5000 })).toBeInTheDocument();
      expect(rendered.queryClient.getQueryData(AUTH_QUERY_KEY)).toBeNull();
      const authClearCalls = setQueryDataSpy.mock.calls.filter(
        ([key, val]) => JSON.stringify(key) === JSON.stringify(AUTH_QUERY_KEY) && val === null,
      );
      expect(authClearCalls.length).toBe(1);

      rendered.unmount();
      vi.restoreAllMocks();
    }

    // Concurrent 401 across multiple auxiliary queries must still clear auth & redirect strictly once
    createStandardMockFetch({
      onRequest: (url) => {
        if (
          url.includes("/api/v1/devices") ||
          url.includes("/api/v1/simulations/networks")
        ) {
          return jsonResponse({ error: { code: "UNAUTHORIZED", message: "Multi 401" } }, 401);
        }
        return undefined;
      },
    });
    const concurrentRun = renderDetectRoute("/detect");
    const concurrentSetSpy = vi.spyOn(concurrentRun.queryClient, "setQueryData");
    expect(await screen.findByTestId("login-route", undefined, { timeout: 5000 })).toBeInTheDocument();
    const concurrentAuthClears = concurrentSetSpy.mock.calls.filter(
      ([key, val]) => JSON.stringify(key) === JSON.stringify(AUTH_QUERY_KEY) && val === null,
    );
    expect(concurrentAuthClears.length).toBe(1);
    concurrentRun.unmount();

    vi.restoreAllMocks();

    // Demo Sandbox 401 on simDevicesQuery still redirects without issuing any REAL_AGENT query
    const { seenRequests } = createStandardMockFetch({
      auth: makeDemoAuth(),
      onRequest: (url) => {
        if (url.includes("/api/v1/devices") && url.includes("source_type=SIMULATED_ENGINE")) {
          return jsonResponse({ error: { code: "UNAUTHORIZED", message: "Demo expired" } }, 401);
        }
        return undefined;
      },
    });
    const demoRun = renderDetectRoute("/detect");
    expect(await screen.findByTestId("login-route", undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(seenRequests.some((r) => r.url.includes("REAL_AGENT"))).toBe(false);
    demoRun.unmount();
  });

  it("15. Does NOT trigger auth expiry or redirect on 403, 404, 429, or 5xx errors from auxiliary queries", async () => {
    const { seenRequests } = createStandardMockFetch({
      onRequest: (url) => {
        if (url.includes("/api/v1/devices") && url.includes("source_type=REAL_AGENT")) {
          return jsonResponse({ error: { code: "FORBIDDEN", message: "Scope denied" } }, 403);
        }
        if (url.includes("/api/v1/devices") && url.includes("source_type=SIMULATED_ENGINE")) {
          return jsonResponse({ error: { code: "NOT_FOUND", message: "Missing roster" } }, 404);
        }
        if (
          url.includes("/api/v1/simulations/networks") &&
          !url.includes(`/api/v1/simulations/networks/${SIM_NETWORK_ID}`)
        ) {
          return jsonResponse({ error: { code: "RATE_LIMITED", message: "Slow down" } }, 429);
        }
        if (url.includes(`/api/v1/simulations/networks/${SIM_NETWORK_ID}`)) {
          return jsonResponse({ error: { code: "INTERNAL", message: "Topology DB busy" } }, 503);
        }
        return undefined;
      },
    });

    const rendered = renderDetectRoute("/detect");

    // Wait for anomalies and all four failing auxiliary endpoints to settle
    expect(
      (
        await screen.findAllByRole(
          "button",
          { name: /DNS Resolution Failure/i },
          { timeout: 5000 },
        )
      ).length,
    ).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(seenRequests.some((r) => r.url.includes("/api/v1/devices") && r.url.includes("REAL_AGENT"))).toBe(true);
      expect(seenRequests.some((r) => r.url.includes("/api/v1/devices") && r.url.includes("SIMULATED_ENGINE"))).toBe(true);
      expect(seenRequests.some((r) => r.url.includes(`/api/v1/simulations/networks/${SIM_NETWORK_ID}`))).toBe(true);
    });

    // Must remain on /detect with intact operator auth state (zero redirect to /login)
    expect(screen.queryByTestId("login-route")).toBeNull();
    expect(screen.getByTestId("location-probe").textContent).toBe("/detect");
    expect(rendered.queryClient.getQueryData(AUTH_QUERY_KEY)).toMatchObject({
      session_mode: "OPERATOR",
    });
  });

  it("16. E643-F02 & E643-F04: auto-collapses analytical dock when Forensic Inspector opens, restores on dismiss, and preserves safe CSS 3D fallback insets", async () => {
    createStandardMockFetch();

    renderDetectRoute("/detect");
    const anomalyButtons = await screen.findAllByRole("button", {
      name: /DNS Resolution Failure/i,
    });

    const dock = screen.getByTestId("detect-analytical-dock");
    expect(dock).toHaveAttribute("data-dock-state", "compact");

    // E643-F04: CSS 3D fallback viewport receives safe HUD inset padding and pointer-events pass-through
    const fallbackViewport = screen.getByTestId("css3d-fallback-viewport");
    expect(fallbackViewport.className).toContain("pt-");
    expect(fallbackViewport.className).toContain("pb-");
    expect(fallbackViewport.className).toContain("overflow-y-auto");
    const hud = screen.getByTestId("detect-spatial-hud");
    expect(hud.parentElement?.className).toContain("!pointer-events-none");

    // Selecting an anomaly opens Forensic Inspector and auto-collapses dock for full readability
    fireEvent.click(anomalyButtons[0]);
    expect(await screen.findByTestId("detect-forensic-inspector")).toBeInTheDocument();
    expect(dock).toHaveAttribute("data-dock-state", "collapsed");

    // Dismissing selection via Escape closes Forensic Inspector and restores compact dock
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("detect-forensic-inspector")).not.toBeInTheDocument();
    });
    expect(dock).toHaveAttribute("data-dock-state", "compact");

    // Re-open inspector, then manually expand dock via `D` -> user preference overrides auto-restore
    fireEvent.click(anomalyButtons[0]);
    expect(await screen.findByTestId("detect-forensic-inspector")).toBeInTheDocument();
    expect(dock).toHaveAttribute("data-dock-state", "collapsed");

    fireEvent.keyDown(window, { key: "d" });
    expect(dock).toHaveAttribute("data-dock-state", "compact");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("detect-forensic-inspector")).not.toBeInTheDocument();
    });
    expect(dock).toHaveAttribute("data-dock-state", "compact");
  });
});
