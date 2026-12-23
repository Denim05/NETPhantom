import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BrainCircuit, Info, MessageSquare, Send, ShieldCheck, Sparkles } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { ApiError, api } from "@/lib/api-client";
import type { WorkflowStatus } from "@/lib/types";
import { SYSTEM_SETTINGS_KEY, useAuthSession } from "@/hooks/use-auth";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, EpistemicTierBadge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/state-panels";
import { formatTimestamp } from "@/lib/format";

function describeDiagnosticError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return "Access denied (403): you do not have permission for this incident.";
    if (err.status === 409) return `Invalid state transition (409): ${err.message}`;
    if (err.status === 429) return "Rate limit exceeded (429): please wait a moment before retrying.";
    if (err.status >= 500) return `Server error (${err.status}): diagnostic service temporarily unavailable.`;
    return err.message;
  }
  return "Diagnostic request failed. Please retry.";
}

const CONFIDENCE_WEIGHTS: Array<{
  key: "signal_strength" | "corroborating_checks" | "topology_consistency" | "sample_sufficiency";
  label: string;
  weight: string;
}> = [
  { key: "signal_strength", label: "Signal Strength", weight: "35%" },
  { key: "corroborating_checks", label: "Corroborating Checks", weight: "30%" },
  { key: "topology_consistency", label: "Topology Consistency (NetworkX)", weight: "20%" },
  { key: "sample_sufficiency", label: "Sample Sufficiency", weight: "15%" },
];

export function PhantomAIPage() {
  const { data: auth } = useAuthSession();
  const isDemo = auth?.session_mode === "DEMO_SANDBOX";
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [question, setQuestion] = React.useState("");

  const systemQuery = useQuery({
    queryKey: SYSTEM_SETTINGS_KEY,
    queryFn: api.getSystemSettings,
    staleTime: 60_000,
  });

  const incidentsQuery = useQuery({
    queryKey: ["diagnostics", "incidents", isDemo ? "SIMULATED_ENGINE" : "ALL"],
    queryFn: () =>
      api.listIncidents({
        source_type: isDemo ? "SIMULATED_ENGINE" : undefined,
        limit: 50,
      }),
    refetchInterval: 20_000,
  });

  const incidents = incidentsQuery.data?.items ?? [];
  const requestedId = searchParams.get("incident");
  const selectedId =
    requestedId && incidents.some((i) => i.id === requestedId)
      ? requestedId
      : (incidents[0]?.id ?? requestedId ?? null);

  const detailQuery = useQuery({
    queryKey: ["diagnostics", "incident-detail", selectedId],
    queryFn: () => api.getIncidentDetail(selectedId!),
    enabled: Boolean(selectedId),
  });

  const chatQuery = useQuery({
    queryKey: ["diagnostics", "incident-chat", selectedId],
    queryFn: () => api.getIncidentChat(selectedId!),
    enabled: Boolean(selectedId),
  });

  const explainMutation = useMutation({
    mutationFn: ({ incidentId, forceRefresh }: { incidentId: string; forceRefresh: boolean }) =>
      api.explainIncident(incidentId, {
        explanation_type: "ROOT_CAUSE_SUMMARY",
        force_refresh: forceRefresh,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["diagnostics", "incident-detail", selectedId],
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ incidentId, status }: { incidentId: string; status: WorkflowStatus }) =>
      api.updateIncidentStatus(incidentId, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["diagnostics"] });
    },
  });

  const chatMutation = useMutation({
    mutationFn: ({ incidentId, text }: { incidentId: string; text: string }) =>
      api.askIncidentChat(incidentId, text),
    onSuccess: () => {
      setQuestion("");
      void queryClient.invalidateQueries({
        queryKey: ["diagnostics", "incident-chat", selectedId],
      });
    },
  });

  const isGeminiReady = systemQuery.data?.ai_mode === "gemini_configured";
  const incident = detailQuery.data ?? null;
  const explanation = incident?.latest_explanation ?? null;
  const chatMessages = chatQuery.data?.items ?? [];

  const handleSelectIncident = (nextId: string) => {
    setSearchParams({ incident: nextId });
  };

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!incident || question.trim().length < 2 || chatMutation.isPending) return;
    chatMutation.mutate({ incidentId: incident.id, text: question.trim() });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="PhantomAI Investigation"
        badge={
          <Badge variant={isGeminiReady ? "tier-ai" : "warning"} size="sm">
            {isGeminiReady
              ? `Gemini Flash Ready (${systemQuery.data?.gemini_model ?? "gemini-2.5-flash"})`
              : "Deterministic Mode · Offline Fallback Active"}
          </Badge>
        }
        subtitle="Evidence-first root-cause investigation workbench separating observed facts, ML findings, deterministic rules, AI synthesis, and read-only guidance."
        actions={
          incidents.length > 0 && selectedId ? (
            <div className="w-[260px]">
              <Select value={selectedId} onValueChange={handleSelectIncident}>
                <SelectTrigger aria-label="Select incident to investigate">
                  <SelectValue placeholder="Select incident" />
                </SelectTrigger>
                <SelectContent>
                  {incidents.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : undefined
        }
      />

      {/* Calm Non-Alarming Deterministic Mode Banner (DEC-004, 13_PHANTOMAI_DESIGN.md) */}
      {!isGeminiReady && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[#d97706]/50 bg-[#2d210b]/55 px-4 py-3 text-[12.5px] text-[#fde68a]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#fcd34d]" aria-hidden="true" />
          <p>
            <strong className="text-[#fcd34d]">Deterministic Mode:</strong>{" "}
            <span className="font-mono-tech">GEMINI_API_KEY</span> is not configured on the backend.
            Layers 1–3 (PhantomDetect, NetworkX failure correlation, deterministic Python root
            cause &amp; evidence-strength scoring, and structured troubleshooting checklists) remain
            100% operational without Gemini.
          </p>
        </div>
      )}

      {/* Inline error feedback for failed incident queries or status transitions */}
      {(detailQuery.isError || statusMutation.isError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[#ef4444]/40 bg-[#3a1216]/70 px-4 py-2.5 text-[12.5px] text-[#fecaca]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" aria-hidden="true" />
            {describeDiagnosticError(statusMutation.error ?? detailQuery.error)}
          </span>
          <div className="flex items-center gap-2">
            {detailQuery.isError && (
              <Button variant="secondary" size="sm" onClick={() => void detailQuery.refetch()}>
                Retry
              </Button>
            )}
            {statusMutation.isError && (
              <Button variant="ghost" size="sm" onClick={() => statusMutation.reset()}>
                Dismiss
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Top Verdict + Deterministic Evidence-Strength Score (8 + 4 Grid — Glass L2 per UX-DEC-04) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel surface="glass-l2" className="lg:col-span-8">
          <PanelHeader>
            <div className="flex flex-wrap items-center gap-2">
              <EpistemicTierBadge tier={3} />
              {incident ? (
                <>
                  <ProvenanceBadge source={incident.source_type} />
                  <Badge variant="neutral" size="sm">
                    {incident.status}
                  </Badge>
                </>
              ) : (
                <Badge variant="neutral">No Incident Selected</Badge>
              )}
            </div>
            {incident && incident.status !== "RESOLVED" && incident.status !== "DISMISSED" && (
              <div className="flex flex-wrap items-center gap-1.5">
                {incident.status !== "INVESTIGATING" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        incidentId: incident.id,
                        status: "INVESTIGATING",
                      })
                    }
                  >
                    Investigate
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  disabled={statusMutation.isPending}
                  onClick={() =>
                    statusMutation.mutate({
                      incidentId: incident.id,
                      status: "RESOLVED",
                    })
                  }
                >
                  Mark Resolved
                </Button>
              </div>
            )}
          </PanelHeader>
          <PanelBody>
            {incidentsQuery.isLoading || (Boolean(selectedId) && detailQuery.isLoading) ? (
              <div role="status" aria-label="Loading incident investigation" className="space-y-2.5 py-3">
                <div className="h-5 w-2/3 animate-pulse rounded bg-[var(--bg-inset)]" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-[var(--bg-inset)]" />
                <div className="h-12 animate-pulse rounded bg-[var(--bg-inset)]" />
              </div>
            ) : incident ? (
              <div className="space-y-3">
                <div>
                  <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                    {incident.title}
                  </h2>
                  <p className="mt-1 font-mono-tech text-[12px] text-[var(--text-secondary)]">
                    Primary Root Cause:{" "}
                    <span className="text-[var(--text-primary)]">
                      {incident.root_cause_category}
                    </span>{" "}
                    · Opened {formatTimestamp(incident.opened_at)}
                  </p>
                </div>
                {incident.hypotheses.length > 0 && (
                  <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      Ranked Layer 3 Hypotheses
                    </div>
                    <ul className="space-y-1.5">
                      {incident.hypotheses.slice(0, 3).map((hyp) => (
                        <li
                          key={hyp.category}
                          className="flex items-center justify-between rounded-[var(--radius-sm)] bg-[var(--bg-inset)]/80 px-2.5 py-1.5 text-[12px]"
                        >
                          <span className="font-mono-tech text-[var(--text-primary)]">
                            {hyp.category}
                          </span>
                          <span className="font-mono-tech text-[var(--text-secondary)]">
                            {(hyp.score * 100).toFixed(0)} / 100
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                icon={BrainCircuit}
                title="No active investigation loaded"
                description="Run PhantomDetect or PhantomSim with a fault to generate a correlated incident, or select a historical incident from Diagnostic History."
              />
            )}
          </PanelBody>
        </Panel>

        <Panel surface="glass-l2" className="lg:col-span-4">
          <PanelHeader>
            <PanelTitle>Evidence-Strength Score</PanelTitle>
            <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
              Uncalibrated · Python Only
            </span>
          </PanelHeader>
          <PanelBody className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="type-kpi-lg text-[var(--text-primary)]">
                {incident ? `${Math.round(incident.confidence_score * 100)}%` : "—"}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Not a calibrated probability (ADR-031)
              </span>
            </div>
            <ul className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              {CONFIDENCE_WEIGHTS.map((factor) => {
                const rawVal = incident?.confidence_breakdown?.[factor.key];
                const pct =
                  typeof rawVal === "number" ? Math.max(0, Math.min(100, rawVal * 100)) : 0;
                return (
                  <li key={factor.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--text-secondary)]">{factor.label}</span>
                      <span className="font-mono-tech text-[var(--text-muted)]">
                        {incident ? `${pct.toFixed(0)}%` : factor.weight}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]">
                      <div
                        className="h-full rounded-full bg-[#38bdf8] transition-all"
                        style={{ width: `${incident ? pct : 0}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </PanelBody>
        </Panel>
      </div>

      {/* Explicit 5-Tier Epistemic Architecture Matrix (13_PHANTOMAI_DESIGN.md Section 2) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Panel
            surface="glass-l1"
            provenanceRail={incident?.source_type === "REAL_AGENT" ? "real" : "simulated"}
          >
            <PanelHeader>
              <div className="flex flex-wrap items-center gap-2">
                <EpistemicTierBadge tier={4} />
                {explanation && (
                  <Badge
                    variant={
                      explanation.generation_mode === "GEMINI_GROUNDED" ? "tier-ai" : "warning"
                    }
                    size="sm"
                  >
                    {explanation.generation_mode}
                  </Badge>
                )}
              </div>
              {incident ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={explainMutation.isPending}
                  onClick={() =>
                    explainMutation.mutate({
                      incidentId: incident.id,
                      forceRefresh: Boolean(explanation),
                    })
                  }
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {explanation ? "Refresh Explanation" : "Generate Explanation"}
                </Button>
              ) : (
                <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                  Post-validated via Pydantic v2 (ADR-018)
                </span>
              )}
            </PanelHeader>
            <PanelBody className="space-y-3 text-[13px] text-[var(--text-secondary)]">
              {explainMutation.isError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[#ef4444]/40 bg-[#3a1216]/70 px-3 py-2 text-[12px] text-[#fecaca]"
                >
                  <span>{describeDiagnosticError(explainMutation.error)}</span>
                  <Button variant="ghost" size="sm" onClick={() => explainMutation.reset()}>
                    Dismiss
                  </Button>
                </div>
              )}
              {explanation ? (
                <>
                  {explanation.structured_output.executive_summary && (
                    <p className="font-medium text-[var(--text-primary)]">
                      {explanation.structured_output.executive_summary}
                    </p>
                  )}
                  {explanation.structured_output.technical_explanation && (
                    <p className="leading-relaxed">
                      {explanation.structured_output.technical_explanation}
                    </p>
                  )}
                  {explanation.fallback_reason && (
                    <p className="font-mono-tech text-[11.5px] text-[#fcd34d]">
                      Fallback reason: {explanation.fallback_reason}
                    </p>
                  )}
                  {Array.isArray(explanation.structured_output.cited_evidence_ids) &&
                    explanation.structured_output.cited_evidence_ids.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {explanation.structured_output.cited_evidence_ids.map((cid) => (
                          <span
                            key={cid}
                            className="rounded bg-[var(--bg-inset)] px-1.5 py-0.5 font-mono-tech text-[11px] text-[#93c5fd]"
                          >
                            [EV-{cid.slice(0, 8)}]
                          </span>
                        ))}
                      </div>
                    )}
                </>
              ) : (
                <p>
                  Gemini explanations strictly synthesize validated Layer 3 evidence bundles with
                  clickable <span className="font-mono-tech text-[#93c5fd]">[EV-ID]</span> citations
                  cross-linked to Tier 1 Observed Facts — never presented as independent
                  measurements.
                </p>
              )}
            </PanelBody>
          </Panel>

          {/* Tier 1 Observed Facts — Strictly Solid Surface per UX-DEC-04 */}
          <Panel>
            <PanelHeader>
              <EpistemicTierBadge tier={1} />
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                {incident
                  ? `${incident.evidence.length} Cited Records`
                  : "Raw PostgreSQL network_metrics"}
              </span>
            </PanelHeader>
            <PanelBody className="text-[13px] text-[var(--text-secondary)]">
              {incident && incident.evidence.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                        <th className="py-2 pr-3">ID</th>
                        <th className="py-2 pr-3">Metric</th>
                        <th className="py-2 pr-3">Observed</th>
                        <th className="py-2 pr-3">Baseline</th>
                        <th className="py-2">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {incident.evidence.map((ev) => (
                        <tr key={ev.id}>
                          <td className="py-2 pr-3 font-mono-tech text-[11px] text-[#93c5fd]">
                            EV-{ev.id.slice(0, 8)}
                          </td>
                          <td className="py-2 pr-3 font-mono-tech text-[var(--text-primary)]">
                            {ev.metric_name}
                          </td>
                          <td className="py-2 pr-3 font-mono-tech text-[var(--text-primary)]">
                            {ev.observed_value}
                          </td>
                          <td className="py-2 pr-3 font-mono-tech text-[var(--text-muted)]">
                            {ev.baseline_value ?? "—"}
                          </td>
                          <td className="py-2 text-[var(--text-secondary)]">{ev.summary_text}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>
                  Cited raw measurements with exact UTC timestamps, units, rolling baselines, and
                  standard-deviation deltas render in this table during active investigations.
                </p>
              )}
            </PanelBody>
          </Panel>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <Panel>
            <PanelHeader>
              <EpistemicTierBadge tier={2} />
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                {incident ? `${incident.anomalies.length} Linked` : "PhantomDetect Score"}
              </span>
            </PanelHeader>
            <PanelBody className="text-[13px] text-[var(--text-secondary)]">
              {incident && incident.anomalies.length > 0 ? (
                <ul className="space-y-2">
                  {incident.anomalies.map((an) => (
                    <li
                      key={an.id}
                      className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 text-[12px]"
                    >
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">
                          {an.anomaly_type}
                        </div>
                        <div className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                          {an.device_label ?? an.device_id.slice(0, 8)} · {an.detector_method}
                        </div>
                      </div>
                      <span className="font-mono-tech text-[var(--text-primary)]">
                        {an.anomaly_score.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  Feature deviation rankings and anomaly score snapshots from Layer 1 detection
                  appear here, strictly separated from rule conclusions and LLM prose.
                </p>
              )}
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader>
              <PanelTitle>NetworkX Correlation Blast Radius</PanelTitle>
              <Badge variant="tier-rule">Layer 2 Graph</Badge>
            </PanelHeader>
            <PanelBody className="space-y-2 text-[13px] text-[var(--text-secondary)]">
              {incident ? (
                <>
                  <div className="font-mono-tech text-[12px] text-[var(--text-primary)]">
                    Suspected Root:{" "}
                    <span>{incident.blast_radius.suspected_root_entity ?? "unknown"}</span>
                  </div>
                  {Array.isArray(incident.blast_radius.affected_node_keys) &&
                    incident.blast_radius.affected_node_keys.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {incident.blast_radius.affected_node_keys.map((nk) => (
                          <Badge key={nk} variant="neutral" size="sm">
                            {nk}
                          </Badge>
                        ))}
                      </div>
                    )}
                </>
              ) : (
                <p>
                  Suspected root choke point and affected downstream endpoints computed
                  deterministically via NetworkX dependency topology correlation (blind to hidden
                  simulation fault records per ADR-012).
                </p>
              )}
            </PanelBody>
          </Panel>

          {/* Scoped Incident Q&A */}
          <Panel>
            <PanelHeader>
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                <PanelTitle>Scoped Incident Q&amp;A</PanelTitle>
              </div>
              <Badge variant="neutral" size="sm">
                Evidence-Grounded
              </Badge>
            </PanelHeader>
            <PanelBody className="space-y-3">
              {incident ? (
                <>
                  {chatMutation.isError && (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[#ef4444]/40 bg-[#3a1216]/70 px-3 py-2 text-[12px] text-[#fecaca]"
                    >
                      <span>{describeDiagnosticError(chatMutation.error)}</span>
                      <Button variant="ghost" size="sm" onClick={() => chatMutation.reset()}>
                        Dismiss
                      </Button>
                    </div>
                  )}
                  <div className="max-h-[220px] space-y-2 overflow-y-auto pr-1">
                    {chatMessages.length === 0 ? (
                      <p className="text-[12px] text-[var(--text-muted)]">
                        Ask a read-only diagnostic question grounded strictly in this
                        incident&apos;s evidence bundle.
                      </p>
                    ) : (
                      chatMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-[var(--radius-sm)] px-3 py-2 text-[12px] ${
                            msg.role === "user"
                              ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                              : "border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">
                            <span>{msg.role}</span>
                            {msg.generation_mode && (
                              <span className="font-mono-tech">{msg.generation_mode}</span>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleAskSubmit} className="flex gap-2">
                    <Input
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Ask about evidence, latency, or verification steps..."
                      aria-label="Ask diagnostic question"
                      disabled={chatMutation.isPending}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={chatMutation.isPending || question.trim().length < 2}
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      Ask
                    </Button>
                  </form>
                </>
              ) : (
                <p className="text-[12.5px] text-[var(--text-muted)]">
                  Select an incident to ask scoped follow-up questions.
                </p>
              )}
            </PanelBody>
          </Panel>
        </div>
      </div>

      {/* Full-Width Tier 5 Read-Only Verification Recommendations Banner */}
      <Panel provenanceRail="demo">
        <PanelHeader>
          <EpistemicTierBadge tier={5} />
          <span className="inline-flex items-center gap-1 text-[11.5px] text-[#fcd34d]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Read-Only Guidance
          </span>
        </PanelHeader>
        <PanelBody className="space-y-2 text-[13px] text-[var(--text-secondary)]">
          {explanation && explanation.troubleshooting_steps.length > 0 ? (
            <ol className="list-decimal space-y-1.5 pl-5 text-[var(--text-primary)]">
              {explanation.troubleshooting_steps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          ) : null}
          <p className="text-[12px] text-[var(--text-muted)]">
            <em>
              &ldquo;Verify manually before acting. NetPhantom is read-only and never modifies
              network settings.&rdquo;
            </em>
          </p>
        </PanelBody>
      </Panel>
    </div>
  );
}
