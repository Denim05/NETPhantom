import * as React from "react";
import {
  Activity,
  AlertTriangle,
  Globe,
  Monitor,
  Network,
  Pause,
  Play,
  RotateCcw,
  Router,
  Server,
  SkipForward,
  Zap,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { MetricStrip } from "@/components/ui/metric-strip";
import { EmptyState, MilestoneReadinessBanner } from "@/components/ui/state-panels";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PLANNED_NODE_TYPES = [
  { type: "Endpoint", icon: Monitor, detail: "Virtual client issuing probes & traffic flows" },
  { type: "Router", icon: Router, detail: "Forwarding hop with queue utilization & drop model" },
  { type: "Server", icon: Server, detail: "Target service responding with RTT & availability" },
  { type: "DNS Service", icon: Globe, detail: "Virtual resolver returning NOERROR / SERVFAIL / TIMEOUT" },
];

const PLANNED_FAULTS = [
  { code: "DNS_FAILURE", label: "DNS Failure", desc: "Inject SERVFAIL, NXDOMAIN, or resolver timeout" },
  { code: "PACKET_LOSS", label: "Packet Loss", desc: "Deterministic link drop probability (0–100%)" },
  { code: "LATENCY_SPIKE", label: "Latency Spike", desc: "Additive propagation delay (ms) & jitter burst" },
  { code: "LINK_CONGESTION", label: "Link Congestion", desc: "Bandwidth utilization saturation & queuing delay" },
  { code: "CONNECTION_FAILURE", label: "Connection Failure", desc: "Complete link or node outage isolation" },
];

export function PhantomSimPage() {
  const [mobileView, setMobileView] = React.useState<"list" | "canvas">("list");

  return (
    <div className="space-y-5">
      <PageHeader
        title="PhantomSim"
        badge={<ProvenanceBadge source="SIMULATED_ENGINE" size="sm" />}
        subtitle="Deterministic NetworkX virtual topology builder and fault-injection laboratory — strictly isolated from real local telemetry."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="violet-action" size="sm" disabled title="Activates in Phase 5">
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Start (Phase 5)
            </Button>
            <Button variant="secondary" size="sm" disabled aria-label="Pause simulation">
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="sm" disabled aria-label="Step one tick">
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="sm" disabled aria-label="Reset simulation">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        }
      />

      <MilestoneReadinessBanner
        phaseLabel="Phase 5 Engine Pending"
        title="Virtual Simulation Workbench Shell Ready — Deterministic Engine Ships in Phase 5"
        description="Per Milestone 3.5 scope boundaries, no synthetic ticks or simulated fault calculations are fabricated here. In Phase 5, this workbench connects to the seeded NetworkX simulation backend, React Flow topology canvas (desktop), and list/bottom-sheet inspector (mobile)."
      />

      {/* Mobile View Mode Toggle (< 768px per 10_PHANTOMSIM_DESIGN.md Section 2.2) */}
      <div className="md:hidden">
        <Tabs value={mobileView} onValueChange={(v) => setMobileView(v as "list" | "canvas")}>
          <TabsList variant="segmented" className="grid w-full grid-cols-2">
            <TabsTrigger value="list" variant="segmented">
              Nodes &amp; Links (List)
            </TabsTrigger>
            <TabsTrigger value="canvas" variant="segmented">
              Topology Preview
            </TabsTrigger>
          </TabsList>
          <TabsContent value="list">
            <Panel provenanceRail="simulated">
              <PanelHeader>
                <PanelTitle>Virtual Topology Elements</PanelTitle>
                <Badge variant="simulated">0 Nodes</Badge>
              </PanelHeader>
              <PanelBody>
                <EmptyState
                  icon={Network}
                  title="No simulated topology loaded"
                  description="On mobile viewports, PhantomSim prioritizes a structured Node & Link list with bottom-sheet fault controls rather than forcing a cramped desktop graph."
                />
              </PanelBody>
            </Panel>
          </TabsContent>
          <TabsContent value="canvas">
            <Panel provenanceRail="simulated">
              <PanelBody className="bg-topology-dots min-h-[240px] flex items-center justify-center">
                <p className="text-center text-[12.5px] text-[var(--text-secondary)]">
                  Interactive topology canvas activates in Phase 5.
                </p>
              </PanelBody>
            </Panel>
          </TabsContent>
        </Tabs>
      </div>

      {/* Desktop / Tablet 3-Pane Workbench Architecture (>= 768px) */}
      <div className="hidden md:block">
        <Panel provenanceRail="simulated" className="overflow-hidden">
          <MetricStrip
            ariaLabel="Simulation runtime status"
            items={[
              { id: "sim-tick", label: "Simulation Tick", value: "0", sublabel: "Seeded PRNG pending", tone: "muted" },
              { id: "sim-nodes", label: "Virtual Nodes", value: "0 / 50", sublabel: "Max 50 nodes / 100 links", tone: "muted" },
              { id: "sim-faults", label: "Active Faults", value: "0", sublabel: "5 fault modes planned", tone: "muted" },
              { id: "sim-baseline", label: "ML Baseline Window", value: "0 / 20", sublabel: "Warm-up threshold (N=20)", tone: "muted" },
            ]}
          />

          <div className="grid min-h-[420px] divide-x divide-[var(--border-subtle)] lg:grid-cols-12">
            {/* Left Node Palette (2 cols) */}
            <div className="p-3.5 lg:col-span-3">
              <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Node Palette (Phase 5)
              </div>
              <ul className="space-y-2">
                {PLANNED_NODE_TYPES.map((n) => {
                  const Icon = n.icon;
                  return (
                    <li
                      key={n.type}
                      className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-2.5 opacity-85"
                    >
                      <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--text-primary)]">
                        <Icon className="h-3.5 w-3.5 text-[#a78bfa]" aria-hidden="true" />
                        <span>{n.type}</span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">{n.detail}</p>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Center Topology Canvas Well (6 cols) */}
            <div className="bg-topology-dots flex flex-col items-center justify-center p-6 text-center lg:col-span-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] border border-[#8b5cf6]/50 bg-[#22173d] text-[#c4b5fd]">
                <Network className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-3 type-section-title text-[var(--text-primary)]">
                Interactive Topology Canvas (React Flow)
              </h2>
              <p className="mt-1.5 max-w-[400px] text-[13px] text-[var(--text-secondary)]">
                Load benchmark presets (DNS Outage, WAN Gateway Congestion, Core Link Flap) or build
                custom topologies once the Phase 5 simulation engine is enabled.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Badge variant="simulated" size="sm">Blind RCA Evaluation Enforced</Badge>
                <Badge variant="rcode" size="sm">fault_truth_repo isolated</Badge>
              </div>
            </div>

            {/* Right Fault Injection & Inspector Pane (3 cols) */}
            <div className="p-3.5 lg:col-span-3">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  5 Fault Modes
                </span>
                <Zap className="h-3.5 w-3.5 text-[#a78bfa]" aria-hidden="true" />
              </div>
              <ul className="space-y-2">
                {PLANNED_FAULTS.map((f) => (
                  <li
                    key={f.code}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                        {f.label}
                      </span>
                      <AlertTriangle className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">{f.desc}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bottom Timeline Strip */}
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-inset)] px-4 py-2.5 text-[12px] text-[var(--text-muted)] flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Simulation Event Timeline: No ticks executed yet.</span>
          </div>
        </Panel>
      </div>
    </div>
  );
}
