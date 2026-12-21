import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useUiStore } from "@/stores/ui-store";
import { App } from "./App";

const DEMO_SESSION = {
  session_mode: "DEMO_SANDBOX",
  role: "demo_viewer",
  user_id: null,
  email: null,
  display_name: "Demo Sandbox Reviewer",
  expires_at: "2026-12-22T00:00:00Z",
  permissions: {
    can_access_real_agents: false,
    can_enroll_agents: false,
    can_run_simulations: true,
    can_use_phantom_ai: true,
    can_modify_settings: false,
    can_view_audit_logs: false,
  },
};

const OPERATOR_SESSION = {
  session_mode: "OPERATOR",
  role: "admin",
  user_id: "11111111-1111-1111-1111-111111111111",
  email: "admin@netphantom.local",
  display_name: "NetPhantom Admin",
  expires_at: "2026-12-22T02:00:00Z",
  permissions: {
    can_access_real_agents: true,
    can_enroll_agents: true,
    can_run_simulations: true,
    can_use_phantom_ai: true,
    can_modify_settings: true,
    can_view_audit_logs: true,
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderApp(initialEntries = ["/"]) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <App />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

describe("NetPhantom Milestone 3.5 Application Shell & Workflows", () => {
  beforeEach(() => {
    useUiStore.setState({
      sidebarCollapsed: false,
      environmentScope: "split",
      scopeUserOverridden: false,
      toasts: [],
      notifications: [],
      demoBannerDismissed: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redirects unauthenticated visitors to Login and allows 1-click Demo Sandbox entry", async () => {
    let authed = false;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/health/live")) {
        return jsonResponse({
          status: "ok",
          service: "netphantom-backend",
          version: "0.1.0-foundation",
          realtime_transport_mode: "http_polling",
          ai_mode: "deterministic_fallback",
        });
      }
      if (url.endsWith("/api/v1/auth/me")) {
        return authed
          ? jsonResponse(DEMO_SESSION)
          : jsonResponse({ error: { code: "UNAUTHORIZED", message: "Auth required" } }, 401);
      }
      if (url.endsWith("/api/v1/auth/demo-session") && init?.method === "POST") {
        authed = true;
        return jsonResponse(DEMO_SESSION);
      }
      if (url.endsWith("/api/v1/telemetry/overview")) {
        return jsonResponse({
          generated_at: "2026-12-21T18:00:00Z",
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
            status: "NO_ACTIVE_SIMULATION",
            notice: "No active virtual simulation running.",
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
      if (url.endsWith("/api/v1/settings/system")) {
        return jsonResponse({
          app_name: "NetPhantom",
          version: "0.1.0-foundation",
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
        });
      }
      if (url.endsWith("/api/v1/settings/preferences")) {
        return jsonResponse({
          timezone: "UTC",
          table_density: "comfortable",
          reduced_motion: false,
          default_sensitivity: "balanced",
          mask_mac_addresses: true,
          notification_min_severity: "HIGH",
        });
      }
      if (url.includes("/api/v1/realtime/poll")) {
        return jsonResponse({
          transport: "HTTP_POLLING",
          next_cursor: 0,
          suggested_poll_interval_ms: 60000,
          events: [],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp(["/"]);

    // Unauthenticated redirects to Login with 1-click Demo Sandbox button
    expect(await screen.findByRole("heading", { name: /Operator Sign In/i })).toBeInTheDocument();
    const demoBtn = screen.getByRole("button", { name: /Enter Demo Sandbox/i });
    fireEvent.click(demoBtn);

    // Demo Sandbox banner & separated Overview zones load cleanly
    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: /Demo Sandbox active banner/i }),
      ).toBeInTheDocument();
    });
    expect(await screen.findByText("Real Local Environment")).toBeInTheDocument();
    expect(screen.getByText("Virtual Lab Environment")).toBeInTheDocument();
    expect(screen.getByText(/Real Agent Controls Locked in Demo Sandbox/i)).toBeInTheDocument();

    // Confirm all 10 modules exist in navigation
    for (const navLabel of [
      "Overview",
      "Local Monitor",
      "Device Center",
      "PhantomSim",
      "PhantomTrace",
      "PhantomDetect",
      "PhantomAI",
      "Diagnostic History",
      "Analytics & Reports",
      "Settings",
    ]) {
      expect(screen.getAllByText(navLabel).length).toBeGreaterThanOrEqual(1);
    }

    // Confirm HTTP polling ran strictly on simulated channels (never real:*)
    await waitFor(() => {
      const pollCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes("/api/v1/realtime/poll"));
      expect(pollCalls.length).toBeGreaterThanOrEqual(1);
      expect(String(pollCalls[0][0])).not.toContain("real:");
    });
  });

  it("renders Operator Local Monitor, PhantomAI 5-tier workspace, and Settings cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
      if (url.endsWith("/api/v1/telemetry/overview")) {
        return jsonResponse({
          generated_at: "2026-12-21T18:00:00Z",
          real: {
            source_type: "REAL_AGENT",
            status: "NO_ACTIVE_AGENT",
            notice: "No local agent connected.",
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
            notice: "No active simulation running.",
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
      if (url.endsWith("/api/v1/agents")) {
        return jsonResponse({ source_type: "REAL_AGENT", items: [], total: 0 });
      }
      if (url.endsWith("/api/v1/settings/system")) {
        return jsonResponse({
          app_name: "NetPhantom",
          version: "0.1.0-foundation",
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
        });
      }
      if (url.endsWith("/api/v1/settings/preferences")) {
        return jsonResponse({
          timezone: "UTC",
          table_density: "comfortable",
          reduced_motion: false,
          default_sensitivity: "balanced",
          mask_mac_addresses: true,
          notification_min_severity: "HIGH",
        });
      }
      if (url.includes("/api/v1/realtime/poll")) {
        return jsonResponse({
          transport: "HTTP_POLLING",
          next_cursor: 0,
          suggested_poll_interval_ms: 60000,
          events: [],
        });
      }
      return jsonResponse({}, 404);
    });

    renderApp(["/local-monitor"]);

    expect(await screen.findByRole("heading", { name: "Local Monitor" })).toBeInTheDocument();
    expect(await screen.findByText(/No active local agent connected/i)).toBeInTheDocument();

    // Navigate to PhantomAI and verify epistemic tier honesty + Deterministic Mode banner
    fireEvent.click(screen.getAllByRole("link", { name: /PhantomAI/i })[0]);
    expect(await screen.findByRole("heading", { name: "PhantomAI Investigation" })).toBeInTheDocument();
    expect(screen.getByText(/TIER 1 · OBSERVED FACT/i)).toBeInTheDocument();
    expect(screen.getByText(/TIER 4 · AI-GENERATED EXPLANATION/i)).toBeInTheDocument();
    expect(screen.getByText(/TIER 5 · UNVERIFIED RECOMMENDATION/i)).toBeInTheDocument();

    // Navigate to Settings and verify live non-secret system telemetry
    fireEvent.click(screen.getAllByRole("link", { name: /Settings/i })[0]);
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByText(/PostgreSQL 16 \(DEC-001\)/i)).toBeInTheDocument();

    // Collapse desktop sidebar rail and verify WCAG accessible labels persist on icon links
    fireEvent.click(screen.getByRole("button", { name: /Collapse sidebar/i }));
    expect(screen.getByRole("button", { name: /Expand sidebar/i })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /PhantomSim/i }).length).toBeGreaterThanOrEqual(1);
  });
});
