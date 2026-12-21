import { useQuery } from "@tanstack/react-query";
import { BrainCircuit, Info, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api-client";
import { SYSTEM_SETTINGS_KEY } from "@/hooks/use-auth";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, EpistemicTierBadge } from "@/components/ui/badge";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { EmptyState, MilestoneReadinessBanner } from "@/components/ui/state-panels";

const CONFIDENCE_WEIGHTS = [
  { label: "Signal Strength", weight: "35%" },
  { label: "Corroborating Checks", weight: "30%" },
  { label: "Topology Consistency (NetworkX)", weight: "20%" },
  { label: "Sample Sufficiency", weight: "15%" },
];

export function PhantomAIPage() {
  const systemQuery = useQuery({
    queryKey: SYSTEM_SETTINGS_KEY,
    queryFn: api.getSystemSettings,
    staleTime: 60_000,
  });

  const isGeminiReady = systemQuery.data?.ai_mode === "gemini_configured";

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
            Layers 1–3 (Scikit-learn Isolation Forest, NetworkX failure correlation, deterministic
            Python root cause &amp; confidence scoring, and structured troubleshooting checklists)
            remain 100% operational without Gemini.
          </p>
        </div>
      )}

      <MilestoneReadinessBanner
        phaseLabel="Phase 6 Intelligence Pending"
        title="5-Tier Epistemic Investigation Workbench Ready — Diagnostic Engine Ships in Phase 6"
        description="No unverified AI narratives or placeholder confidence scores are fabricated here. Below is the locked 5-tier visual separation framework enforcing ADR-018 (Gemini can never invent measurements or override Python-computed confidence scores)."
      />

      {/* Top Verdict + Deterministic Confidence Skeleton (8 + 4 Grid — Glass Level 2 per UX-DEC-04) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Panel surface="glass-l2" className="lg:col-span-8">
          <PanelHeader>
            <EpistemicTierBadge tier={3} />
            <Badge variant="neutral">No Incident Selected</Badge>
          </PanelHeader>
          <PanelBody>
            <EmptyState
              icon={BrainCircuit}
              title="No active investigation loaded"
              description="Select a diagnosed incident from PhantomDetect, PhantomSim, or Diagnostic History once Phase 6 root-cause evaluation is active."
            />
          </PanelBody>
        </Panel>

        <Panel surface="glass-l2" className="lg:col-span-4">
          <PanelHeader>
            <PanelTitle>Deterministic Confidence Formula</PanelTitle>
            <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">Python Only</span>
          </PanelHeader>
          <PanelBody className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="type-kpi-lg text-[var(--text-muted)]">—</span>
              <span className="text-[11.5px] text-[var(--text-muted)]">Never LLM-estimated</span>
            </div>
            <ul className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              {CONFIDENCE_WEIGHTS.map((factor) => (
                <li key={factor.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--text-secondary)]">{factor.label}</span>
                    <span className="font-mono-tech text-[var(--text-muted)]">{factor.weight}</span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-[var(--bg-inset)]" aria-hidden="true" />
                </li>
              ))}
            </ul>
          </PanelBody>
        </Panel>
      </div>

      {/* Explicit 5-Tier Epistemic Architecture Matrix (13_PHANTOMAI_DESIGN.md Section 2) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Panel surface="glass-l1" provenanceRail="simulated">
            <PanelHeader>
              <EpistemicTierBadge tier={4} />
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                Post-validated via Pydantic v2 (ADR-018)
              </span>
            </PanelHeader>
            <PanelBody className="text-[13px] text-[var(--text-secondary)]">
              Gemini explanations strictly synthesize validated Layer 3 evidence bundles with
              clickable <span className="font-mono-tech text-[#93c5fd]">[EV-ID]</span> citations
              cross-linked to Tier 1 Observed Facts — never presented as independent measurements.
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader>
              <EpistemicTierBadge tier={1} />
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                Raw PostgreSQL network_metrics
              </span>
            </PanelHeader>
            <PanelBody className="text-[13px] text-[var(--text-secondary)]">
              Cited raw measurements with exact UTC timestamps, units, rolling baselines, and
              standard-deviation deltas will render in this table during active investigations.
            </PanelBody>
          </Panel>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <Panel>
            <PanelHeader>
              <EpistemicTierBadge tier={2} />
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                Isolation Forest Score
              </span>
            </PanelHeader>
            <PanelBody className="text-[13px] text-[var(--text-secondary)]">
              Feature deviation rankings and anomaly score snapshots from Layer 1 ML detection
              appear here, strictly separated from rule conclusions and LLM prose.
            </PanelBody>
          </Panel>

          <Panel>
            <PanelHeader>
              <PanelTitle>NetworkX Correlation Blast Radius</PanelTitle>
              <Badge variant="tier-rule">Layer 2 Graph</Badge>
            </PanelHeader>
            <PanelBody className="text-[13px] text-[var(--text-secondary)]">
              Suspected root choke point and affected downstream endpoints computed deterministically
              via NetworkX dependency topology correlation (blind to hidden simulation fault records
              per ADR-012).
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
        <PanelBody className="text-[13px] text-[var(--text-secondary)]">
          Prioritized human verification steps always include the mandatory safety notice:{" "}
          <em>
            &ldquo;Verify manually before acting. NetPhantom is read-only and never modifies
            network settings.&rdquo;
          </em>
        </PanelBody>
      </Panel>
    </div>
  );
}
