import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DiagnosticHistoryPage } from "./DiagnosticHistoryPage";
import { PhantomAIPage } from "./PhantomAIPage";
import { PhantomDetectPage } from "./PhantomDetectPage";

const OPERATOR_SESSION = {
  session_mode: "OPERATOR",
  role: "operator",
  user_id: "11111111-1111-1111-1111-111111111111",
  email: "op@netphantom.local",
  display_name: "Operator",
  expires_at: "2026-12-23T18:00:00Z",
  permissions: {
    can_access_real_agents: true,
    can_enroll_agents: true,
    can_run_simulations: true,
    can_use_phantom_ai: true,
    can_modify_settings: true,
    can_view_audit_logs: false,
  },
};

const SAMPLE_ANOMALY = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  source_type: "SIMULATED_ENGINE",
  session_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  device_id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  device_label: "dns-core",
  incident_id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
  anomaly_type: "DNS_RESOLUTION_TIMEOUT",
  severity: "CRITICAL",
  status: "OPEN",
  detector_method: "RULE_THRESHOLD",
  anomaly_score: 0.96,
  detected_at: "2026-12-23T12:00:00Z",
};

const SAMPLE_INCIDENT_SUMMARY = {
  id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
  source_type: "SIMULATED_ENGINE",
  session_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  primary_device_id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  title: "[SIMULATED] Suspected DNS Resolution Failure near dns-core",
  severity: "CRITICAL",
  status: "OPEN",
  root_cause_category: "DNS_RESOLUTION_FAILURE",
  confidence_score: 0.87,
  is_calibrated_probability: false,
  confidence_breakdown: {
    signal_strength: 0.95,
    corroborating_checks: 0.85,
    topology_consistency: 0.8,
    sample_sufficiency: 0.75,
  },
  evidence_count: 1,
  opened_at: "2026-12-23T12:00:00Z",
  resolved_at: null,
  updated_at: "2026-12-23T12:00:05Z",
};

const SAMPLE_EXPLANATION = {
  id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
  incident_id: SAMPLE_INCIDENT_SUMMARY.id,
  source_type: "SIMULATED_ENGINE",
  generation_mode: "DETERMINISTIC_FALLBACK",
  model_name: null,
  explanation_type: "ROOT_CAUSE_SUMMARY",
  evidence_bundle_hash: "a".repeat(64),
  structured_output: {
    executive_summary: "Simulated DNS queries timed out while gateway probes remained healthy.",
    technical_explanation: "100% of DNS checks returned TIMEOUT on dns-core.",
    cited_evidence_ids: ["11111111-2222-3333-4444-555555555555"],
    troubleshooting_steps: [
      "Verify DNS resolver reachability on port 53.",
      "Inspect upstream forwarder logs (read-only).",
    ],
  },
  markdown_body: "## Summary",
  troubleshooting_steps: [
    "Verify DNS resolver reachability on port 53.",
    "Inspect upstream forwarder logs (read-only).",
  ],
  latency_ms: 4,
  cached: false,
  fallback_reason: "gemini_unconfigured",
  created_at: "2026-12-23T12:00:10Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderWithProviders(ui: React.ReactNode, initialEntries = ["/"]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <TooltipProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

describe("Milestone 6.3 Diagnostics Frontend Integration", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders live anomalies and snapshot inspector on PhantomDetectPage", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
      if (url.includes("/api/v1/diagnostics/anomalies/")) {
        return jsonResponse({
          ...SAMPLE_ANOMALY,
          baseline_snapshot: { dns_rtt_ms: 14.2 },
          observed_snapshot: { dns_rcode: "TIMEOUT" },
          feature_contributions: { dns_failure_flag: 4.0 },
        });
      }
      if (url.includes("/api/v1/diagnostics/anomalies")) {
        return jsonResponse({ items: [SAMPLE_ANOMALY], total: 1, limit: 100, offset: 0 });
      }
      return jsonResponse({}, 404);
    });

    renderWithProviders(<PhantomDetectPage />, ["/detect"]);

    const anomalyButtons = await screen.findAllByRole(
      "button",
      {
        name: /Dns Resolution Timeout/i,
      },
      { timeout: 5000 },
    );
    expect(anomalyButtons.length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("dns-core").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(anomalyButtons[0]);
    expect(await screen.findByText(/DNS_RESOLUTION_TIMEOUT · dns-core/i)).toBeInTheDocument();
    expect((await screen.findAllByText(/dns_failure_flag/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/DNS: TIMEOUT/i)).toBeInTheDocument();
  });

  it("renders live incident, uncalibrated score, deterministic explanation, and scoped Q&A on PhantomAIPage", async () => {
    let hasExplanation = false;
    let status = "OPEN";
    const chatItems: unknown[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
      if (url.endsWith("/api/v1/settings/system")) {
        return jsonResponse({
          ai_mode: "deterministic_fallback",
          gemini_model: "gemini-2.5-flash",
        });
      }
      if (url.includes("/api/v1/diagnostics/incidents/") && url.endsWith("/explain")) {
        hasExplanation = true;
        return jsonResponse(SAMPLE_EXPLANATION);
      }
      if (url.includes("/api/v1/diagnostics/incidents/") && url.endsWith("/status")) {
        status = "RESOLVED";
        return jsonResponse({
          ...SAMPLE_INCIDENT_SUMMARY,
          status,
          hypotheses: [],
          blast_radius: { suspected_root_entity: "dns-core", affected_node_keys: ["dns-core"] },
          evidence: [],
          anomalies: [SAMPLE_ANOMALY],
          latest_explanation: hasExplanation ? SAMPLE_EXPLANATION : null,
        });
      }
      if (url.includes("/api/v1/diagnostics/incidents/") && url.endsWith("/chat")) {
        if (init?.method === "POST") {
          const userMsg = {
            id: "1",
            session_id: SAMPLE_INCIDENT_SUMMARY.session_id,
            incident_id: SAMPLE_INCIDENT_SUMMARY.id,
            source_type: "SIMULATED_ENGINE",
            role: "user",
            content: "Why did DNS fail?",
            cited_evidence_ids: [],
            generation_mode: null,
            created_at: "2026-12-23T12:01:00Z",
          };
          const asstMsg = {
            id: "2",
            session_id: SAMPLE_INCIDENT_SUMMARY.session_id,
            incident_id: SAMPLE_INCIDENT_SUMMARY.id,
            source_type: "SIMULATED_ENGINE",
            role: "assistant",
            content: "Evidence EV-11111111 recorded DNS TIMEOUT on dns-core.",
            cited_evidence_ids: ["11111111-2222-3333-4444-555555555555"],
            generation_mode: "DETERMINISTIC_FALLBACK",
            created_at: "2026-12-23T12:01:01Z",
          };
          chatItems.push(userMsg, asstMsg);
          return jsonResponse({
            user_message: userMsg,
            assistant_message: asstMsg,
            fallback_reason: "gemini_unconfigured",
          });
        }
        return jsonResponse({
          incident_id: SAMPLE_INCIDENT_SUMMARY.id,
          source_type: "SIMULATED_ENGINE",
          items: chatItems,
          total: chatItems.length,
        });
      }
      if (url.includes(`/api/v1/diagnostics/incidents/${SAMPLE_INCIDENT_SUMMARY.id}`)) {
        return jsonResponse({
          ...SAMPLE_INCIDENT_SUMMARY,
          status,
          hypotheses: [
            {
              category: "DNS_RESOLUTION_FAILURE",
              score: 0.87,
              supporting_evidence_ids: ["11111111-2222-3333-4444-555555555555"],
              counter_evidence_notes: [],
            },
          ],
          blast_radius: {
            suspected_root_entity: "dns-core",
            affected_node_keys: ["dns-core", "ep-1"],
          },
          evidence: [
            {
              id: "11111111-2222-3333-4444-555555555555",
              incident_id: SAMPLE_INCIDENT_SUMMARY.id,
              source_type: "SIMULATED_ENGINE",
              metric_id: 101,
              evidence_type: "dns_probe",
              metric_name: "dns_rcode",
              observed_value: "TIMEOUT",
              baseline_value: "NOERROR",
              deviation_sigma: 4.0,
              weight: 0.9,
              summary_text: "DNS resolver timed out on dns-core",
              recorded_at: "2026-12-23T12:00:00Z",
            },
          ],
          anomalies: [SAMPLE_ANOMALY],
          latest_explanation: hasExplanation ? SAMPLE_EXPLANATION : null,
        });
      }
      if (url.includes("/api/v1/diagnostics/incidents")) {
        return jsonResponse({
          items: [{ ...SAMPLE_INCIDENT_SUMMARY, status }],
          total: 1,
          limit: 50,
          offset: 0,
        });
      }
      return jsonResponse({}, 404);
    });

    renderWithProviders(<PhantomAIPage />, ["/ai"]);

    expect(await screen.findByText("DNS resolver timed out on dns-core")).toBeInTheDocument();
    expect(screen.getByText(/Not a calibrated probability \(ADR-031\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Generate Explanation/i }));
    expect(
      await screen.findByText(/Simulated DNS queries timed out while gateway probes remained healthy/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Verify DNS resolver reachability on port 53/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Ask diagnostic question/i), {
      target: { value: "Why did DNS fail?" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Ask$/i }));
    expect(
      await screen.findByText(/Evidence EV-11111111 recorded DNS TIMEOUT on dns-core/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mark Resolved/i }));
    await waitFor(() => {
      expect(screen.getByText("RESOLVED")).toBeInTheDocument();
    });
  });

  it("renders provenance-labeled incidents on DiagnosticHistoryPage", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
      if (url.includes("/api/v1/diagnostics/incidents")) {
        return jsonResponse({
          items: [SAMPLE_INCIDENT_SUMMARY],
          total: 1,
          limit: 100,
          offset: 0,
        });
      }
      return jsonResponse({}, 404);
    });

    renderWithProviders(<DiagnosticHistoryPage />, ["/history"]);

    expect(
      await screen.findByText("[SIMULATED] Suspected DNS Resolution Failure near dns-core"),
    ).toBeInTheDocument();
    expect(screen.getByText("DNS_RESOLUTION_FAILURE")).toBeInTheDocument();
    expect(screen.getByText("87% (1 ev)")).toBeInTheDocument();
  });

  it("handles 500 errors with Retry and pagination on PhantomDetectPage (M63-F06)", async () => {
    let shouldFail = true;
    const seenUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
      if (url.includes("/api/v1/diagnostics/anomalies")) {
        if (shouldFail) {
          return jsonResponse({ error: { code: "INTERNAL", message: "DB error" } }, 500);
        }
        return jsonResponse({ items: [SAMPLE_ANOMALY], total: 25, limit: 20, offset: 0 });
      }
      return jsonResponse({}, 404);
    });

    renderWithProviders(<PhantomDetectPage />, ["/detect"]);

    expect(await screen.findByRole("alert")).toHaveTextContent(/Server error \(500\)/i);
    shouldFail = false;
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    expect(
      (await screen.findAllByRole("button", { name: /Dns Resolution Timeout/i })).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Showing 1–20 of 25/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Next page/i }));
    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes("offset=20"))).toBe(true);
    });
  });

  it("sends force_refresh=true on Refresh Explanation and surfaces 429 alerts (M63-F05/F06)", async () => {
    const explainPayloads: Array<Record<string, unknown>> = [];
    let explainCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/me")) return jsonResponse(OPERATOR_SESSION);
      if (url.endsWith("/api/v1/settings/system")) {
        return jsonResponse({
          ai_mode: "deterministic_fallback",
          gemini_model: "gemini-2.5-flash",
        });
      }
      if (url.endsWith("/explain")) {
        explainCalls += 1;
        explainPayloads.push(JSON.parse(String(init?.body ?? "{}")));
        if (explainCalls >= 2) {
          return jsonResponse({ error: { code: "RATE_LIMIT_EXCEEDED", message: "Too many" } }, 429);
        }
        return jsonResponse(SAMPLE_EXPLANATION);
      }
      if (url.endsWith("/chat")) {
        return jsonResponse({
          incident_id: SAMPLE_INCIDENT_SUMMARY.id,
          source_type: "SIMULATED_ENGINE",
          items: [],
          total: 0,
        });
      }
      if (url.includes(`/api/v1/diagnostics/incidents/${SAMPLE_INCIDENT_SUMMARY.id}`)) {
        return jsonResponse({
          ...SAMPLE_INCIDENT_SUMMARY,
          hypotheses: [],
          blast_radius: { suspected_root_entity: "dns-core", affected_node_keys: ["dns-core"] },
          evidence: [],
          anomalies: [SAMPLE_ANOMALY],
          latest_explanation: SAMPLE_EXPLANATION,
        });
      }
      if (url.includes("/api/v1/diagnostics/incidents")) {
        return jsonResponse({ items: [SAMPLE_INCIDENT_SUMMARY], total: 1, limit: 50, offset: 0 });
      }
      return jsonResponse({}, 404);
    });

    renderWithProviders(<PhantomAIPage />, ["/ai"]);

    const refreshBtn = await screen.findByRole("button", { name: /Refresh Explanation/i });
    fireEvent.click(refreshBtn);
    await waitFor(() => {
      expect(explainPayloads[0]?.force_refresh).toBe(true);
    });

    // Second click triggers 429 and surfaces inline alert
    fireEvent.click(refreshBtn);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Rate limit exceeded \(429\)/i);
  });
});
