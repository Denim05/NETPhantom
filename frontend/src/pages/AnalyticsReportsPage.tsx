import * as React from "react";
import { useNavigate } from "react-router-dom";
import { FileDown, FlaskConical, Lock, Printer, Radio } from "lucide-react";
import type { DataSourceType } from "@/lib/types";
import { useAuthSession, useLogoutMutation } from "@/hooks/use-auth";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MetricStrip } from "@/components/ui/metric-strip";
import { MilestoneReadinessBanner, PermissionGate } from "@/components/ui/state-panels";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TelemetryChartFrame } from "@/components/ui/telemetry-chart-frame";
import { TimeRangeControl, type CustomTimeRange } from "@/components/ui/time-range-control";
import { useUiStore } from "@/stores/ui-store";

export function AnalyticsReportsPage() {
  const navigate = useNavigate();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();

  const canAccessReal = Boolean(session?.permissions.can_access_real_agents);
  const timeWindow = useUiStore((s) => s.timeWindow);
  const setTimeWindow = useUiStore((s) => s.setTimeWindow);
  const timezone = useUiStore((s) => s.timezone);
  const [customRange, setCustomRange] = React.useState<CustomTimeRange | null>(null);
  const [sourceTab, setSourceTab] = React.useState<DataSourceType>(
    canAccessReal ? "REAL_AGENT" : "SIMULATED_ENGINE",
  );
  const [exportOpen, setExportOpen] = React.useState(false);

  const handleSwitchOperator = async () => {
    await logoutMutation.mutateAsync();
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Analytics & Reports"
        badge={<ProvenanceBadge source={sourceTab} size="sm" />}
        subtitle="Strictly non-blended percentile reliability trends (p50/p95/p99) and evidence-backed Markdown, JSON, and print-to-PDF diagnostic reports."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TimeRangeControl
              value={timeWindow}
              onChange={setTimeWindow}
              timezone={timezone}
              allowCustomRange
              customRange={customRange}
              onCustomRangeChange={setCustomRange}
            />
            <Button variant="secondary" size="sm" onClick={() => setExportOpen(true)}>
              <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
              Export Report Preview
            </Button>
          </div>
        }
      />

      <MilestoneReadinessBanner
        phaseLabel="Phase 7 Analytics Pending"
        title="Segmented Analytics Framework & Light Print Stylesheet Ready — Report Generation Ships in Phase 7"
        description="Analytics strictly forbids plotting Real and Simulated telemetry on shared chart axes (FR-028). Real percentile calculations and Markdown/JSON diagnostic exports activate in Phase 7."
      />

      {/* Mandatory Non-Blending Provenance Tabs (FR-028, 14_REPORTS_AND_SETTINGS_DESIGN.md) */}
      <Tabs value={sourceTab} onValueChange={(v) => setSourceTab(v as DataSourceType)}>
        <TabsList variant="underline">
          <TabsTrigger value="REAL_AGENT">
            {canAccessReal ? (
              <Radio className="h-3.5 w-3.5 text-[#6ee7b7]" aria-hidden="true" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-[#fcd34d]" aria-hidden="true" />
            )}
            REAL AGENT Analytics
          </TabsTrigger>
          <TabsTrigger value="SIMULATED_ENGINE">
            <FlaskConical className="h-3.5 w-3.5 text-[#c4b5fd]" aria-hidden="true" />
            SIMULATED Lab Analytics
          </TabsTrigger>
        </TabsList>

        <div className="mt-4 space-y-4">
          {sourceTab === "REAL_AGENT" && !canAccessReal ? (
            <Panel provenanceRail="real">
              <PanelBody>
                <PermissionGate
                  title="Real Agent Analytics Locked in Demo Sandbox"
                  description="Switch to the SIMULATED Lab Analytics tab to explore simulated report structures, or sign in as an Operator to view real host reliability analytics."
                  onSwitchToOperator={() => void handleSwitchOperator()}
                />
              </PanelBody>
            </Panel>
          ) : (
            <>
              <Panel provenanceRail={sourceTab === "REAL_AGENT" ? "real" : "simulated"}>
                <PanelHeader>
                  <PanelTitle>
                    {sourceTab === "REAL_AGENT"
                      ? "Real Host Reliability Summary"
                      : "Simulated Lab Reliability Summary"}
                  </PanelTitle>
                  <Badge variant="neutral">Window: Last 7d (UTC)</Badge>
                </PanelHeader>
                <MetricStrip
                  ariaLabel="Segmented reliability summary"
                  items={[
                    { id: "an-lat", label: "Latency p50 / p95 / p99", value: "—", sublabel: "Insufficient samples", tone: "muted" },
                    { id: "an-loss", label: "Avg Packet Loss", value: "—", sublabel: "Percentage (%)", tone: "muted" },
                    { id: "an-dns", label: "DNS Failure Rate", value: "—", sublabel: "Non-NOERROR ratio", tone: "muted" },
                    { id: "an-mttr", label: "Resolved Incidents", value: "0", sublabel: "MTTR: —", tone: "muted" },
                  ]}
                />
              </Panel>

              <div className="grid gap-4 lg:grid-cols-2">
                <TelemetryChartFrame
                  title="Latency Percentiles (p50 / p95 / p99)"
                  subtitle="Last 7d · Segmented provenance"
                  unit="ms"
                  source={sourceTab}
                  primaryLabel="p50 Latency"
                  secondaryLabel="p95 Latency"
                  data={[]}
                  emptyTitle="Not enough telemetry recorded to compute percentiles"
                  emptyDescription="Real percentile time-series charts will populate automatically once Phase 4/5 telemetry ingestion records samples."
                />
                <TelemetryChartFrame
                  title="Packet Loss & DNS Failure Rate"
                  subtitle="Last 7d · Segmented provenance"
                  unit="%"
                  source={sourceTab}
                  primaryLabel="Packet Loss"
                  secondaryLabel="DNS Failure Rate"
                  data={[]}
                  emptyTitle="No loss or DNS failure series recorded"
                  emptyDescription="Measured packet loss bursts and resolver RCODE failure rates will render here with connectNulls=false."
                />
              </div>
            </>
          )}
        </div>
      </Tabs>

      {/* Report Export Preview Dialog (UX-DEC-03 Light Print Stylesheet Ready) */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Diagnostic Report Export Preview</DialogTitle>
            <DialogDescription>
              Full Markdown (.md), JSON (.json), and Print/PDF report compilation ships in Phase 7.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3 text-[13px] text-[var(--text-secondary)]">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--text-primary)]">Export Contract</span>
                <ProvenanceBadge source={sourceTab} />
              </div>
              <p className="text-[12.5px]">
                Every exported report will embed its explicit provenance header, generation mode
                (<span className="font-mono-tech">Gemini Flash</span> vs.{" "}
                <span className="font-mono-tech">Deterministic Fallback</span>), cited metric
                evidence table, deterministic confidence breakdown, and read-only safety checklist.
              </p>
              <p className="text-[12px] text-[var(--text-muted)]">
                UX-DEC-03: A dedicated high-contrast light <span className="font-mono-tech">@media print</span>{" "}
                stylesheet is active in this build for clean black-on-white PDF printing.
              </p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setExportOpen(false)}>
              Close
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              Test Print Stylesheet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
