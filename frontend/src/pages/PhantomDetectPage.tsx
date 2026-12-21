import * as React from "react";
import { Radar } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, EpistemicTierBadge } from "@/components/ui/badge";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { SearchInput } from "@/components/ui/input";
import { MetricStrip } from "@/components/ui/metric-strip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, MilestoneReadinessBanner } from "@/components/ui/state-panels";

export function PhantomDetectPage() {
  const [search, setSearch] = React.useState("");
  const [severity, setSeverity] = React.useState("ALL");

  return (
    <div className="space-y-5">
      <PageHeader
        title="PhantomDetect"
        badge={<EpistemicTierBadge tier={2} label="LAYER 1 · ISOLATION FOREST" />}
        subtitle="Scikit-learn Isolation Forest anomaly overview, feature σ deviations, and rolling baseline comparisons (minimum baseline window N = 20 cycles)."
      />

      <MilestoneReadinessBanner
        phaseLabel="Phase 6 ML Engine Pending"
        title="Anomaly Detection Pipeline Ships in Phase 6"
        description="Per Milestone 3.5 boundaries, no synthetic anomalies are injected here. In Phase 6, lazy-loaded Scikit-learn IsolationForest (serialized via Semaphore(1) on bounded NumPy rolling windows) will score real and simulated telemetry streams independently."
      />

      <Panel>
        <PanelHeader>
          <PanelTitle>Anomaly Detection Telemetry Summary</PanelTitle>
          <Badge variant="neutral">Baseline Warm-Up: N = 20 Cycles</Badge>
        </PanelHeader>
        <MetricStrip
          ariaLabel="Anomaly detection counters"
          items={[
            { id: "det-open", label: "Open Anomalies", value: "0", sublabel: "Active across scope", tone: "muted" },
            { id: "det-crit", label: "Critical / High", value: "0", sublabel: "Requires investigation", tone: "muted" },
            { id: "det-models", label: "Trained Baselines", value: "0", sublabel: "Isolated per source_type", tone: "muted" },
            { id: "det-sens", label: "Cold-Start Guard", value: "N >= 20", sublabel: "Prevents early false positives (RSK-013)" },
          ]}
        />
        <PanelBody className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Filter anomalies by device or metric..."
              aria-label="Filter anomalies"
              className="sm:w-[280px]"
            />
            <div className="w-full sm:w-[160px]">
              <Select value={severity} onValueChange={setSeverity}>
                <SelectTrigger aria-label="Filter by severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Severities</SelectItem>
                  <SelectItem value="CRITICAL">Critical</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="LOW">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <EmptyState
            icon={Radar}
            title="No anomalies detected"
            description="Once Phase 4/5 telemetry feeds reach the minimum 20-cycle baseline window and Phase 6 Isolation Forest scoring activates, anomalous latency spikes, packet drops, and DNS failures will surface here with 1-click drill-down to PhantomAI."
          />
        </PanelBody>
      </Panel>
    </div>
  );
}
