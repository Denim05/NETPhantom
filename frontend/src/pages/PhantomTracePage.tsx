import * as React from "react";
import { Globe, Info, Play, Route } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { FormField, Input } from "@/components/ui/input";
import { EmptyState, MilestoneReadinessBanner } from "@/components/ui/state-panels";
import { useUiStore } from "@/stores/ui-store";

export function PhantomTracePage() {
  const scope = useUiStore((s) => s.environmentScope);
  const [target, setTarget] = React.useState("example.com");

  return (
    <div className="space-y-5">
      <PageHeader
        title="PhantomTrace"
        badge={
          scope === "real" ? (
            <ProvenanceBadge source="REAL_AGENT" size="sm" />
          ) : scope === "simulated" ? (
            <ProvenanceBadge source="SIMULATED_ENGINE" size="sm" />
          ) : (
            <Badge variant="info" size="sm">PATH &amp; DNS DIAGNOSTICS</Badge>
          )
        }
        subtitle="Hop-by-hop connectivity tracing and default-vs-reference DNS resolution checks, clearly distinguishing Unavailable probes from Failed measurements."
      />

      <MilestoneReadinessBanner
        phaseLabel="Phase 4 / 5 Pending"
        title="Trace Runner Activates with Local Agent (Phase 4) and PhantomSim (Phase 5)"
        description="Real Windows host tracing (non-admin ping/TCP RTT + dnspython) activates in Phase 4; virtual NetworkX shortest-path hop tracing activates in Phase 5."
      />

      <Panel>
        <PanelHeader>
          <PanelTitle>Target Connectivity &amp; DNS Trace</PanelTitle>
          <Badge variant="neutral">Read-Only Validation</Badge>
        </PanelHeader>
        <PanelBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-6">
              <FormField
                id="trace-target"
                label="Destination Hostname or Public IP"
                hint="Validated server-side against SSRF and private/link-local IP rules (SEC-008)."
              >
                <Input
                  id="trace-target"
                  mono
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="1.1.1.1 or example.com"
                />
              </FormField>
            </div>
            <div className="sm:col-span-3">
              <FormField id="trace-resolver" label="Reference Resolver">
                <Input id="trace-resolver" mono value="1.1.1.1" readOnly />
              </FormField>
            </div>
            <div className="sm:col-span-3">
              <Button disabled className="w-full" title="Requires Phase 4 local agent or Phase 5 simulator">
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Run Trace (Phase 4/5)
              </Button>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38bdf8]" aria-hidden="true" />
            <span>
              <strong>Unavailable vs. Failed Distinction:</strong> When non-admin host policies or
              corporate firewalls block raw ICMP, PhantomTrace marks ICMP as{" "}
              <span className="font-mono-tech text-[#cbd5e1]">UNAVAILABLE</span> and reports TCP 443
              RTT rather than falsely reporting packet loss.
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <EmptyState
                icon={Route}
                title="No trace path captured yet"
                description="Hop-by-hop latency bars, gateway reachability, and failure pinpoint markers will appear here once a local agent or virtual simulation session executes a trace."
              />
            </div>
            <div className="lg:col-span-5">
              <EmptyState
                icon={Globe}
                title="No DNS comparison results yet"
                description="Side-by-side Default OS Resolver vs. Reference Resolver (1.1.1.1) RCODE and RTT timings will display here."
              />
            </div>
          </div>
        </PanelBody>
      </Panel>
    </div>
  );
}
