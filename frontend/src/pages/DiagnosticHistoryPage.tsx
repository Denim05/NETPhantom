import * as React from "react";
import { GitCompare, History } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { SearchInput } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, MilestoneReadinessBanner } from "@/components/ui/state-panels";

export function DiagnosticHistoryPage() {
  const [search, setSearch] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState("ALL");
  const [statusFilter, setStatusFilter] = React.useState("ALL");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Diagnostic History"
        subtitle="Searchable, provenance-labeled archive of historical network incidents, cited evidence snapshots, and side-by-side incident comparison."
        actions={
          <Button variant="secondary" size="sm" disabled>
            <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
            Compare Selected (0/2)
          </Button>
        }
      />

      <MilestoneReadinessBanner
        phaseLabel="Phase 6 / 7 Pending"
        title="Incident Archive Schema Ready in PostgreSQL — Diagnostic Writes Activate in Phase 6"
        description="All incidents, cited evidence snapshots, and AI explanations are backed by provenance-checked PostgreSQL tables (`incidents`, `diagnostic_evidence`, `ai_explanations`). Every archived simulated record will always carry explicit SIMULATED badges (DEC-006)."
      />

      <Panel>
        <PanelHeader>
          <div className="flex flex-wrap items-center gap-2">
            <PanelTitle>Incident Archive</PanelTitle>
            <ProvenanceBadge source="REAL_AGENT" />
            <ProvenanceBadge source="SIMULATED_ENGINE" />
          </div>
          <Badge variant="neutral">90-Day Incident Retention</Badge>
        </PanelHeader>
        <PanelBody className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search title, root cause, or device..."
              aria-label="Search historical incidents"
              className="sm:w-[280px]"
            />
            <div className="w-full sm:w-[170px]">
              <Select value={sourceFilter} onValueChange={setSourceFilter}>
                <SelectTrigger aria-label="Filter by provenance source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Sources (Tagged)</SelectItem>
                  <SelectItem value="REAL_AGENT">Real Agent Only</SelectItem>
                  <SelectItem value="SIMULATED_ENGINE">Simulated Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="w-full sm:w-[150px]">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger aria-label="Filter by incident status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  <SelectItem value="OPEN">Open</SelectItem>
                  <SelectItem value="RESOLVED">Resolved</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <EmptyState
            icon={History}
            title="No diagnostic incidents archived yet"
            description="Completed real and simulated root-cause investigations will appear here with chronological timelines, preserved evidence snapshots, and 2-incident comparison once Phase 6 diagnostics run."
          />
        </PanelBody>
      </Panel>
    </div>
  );
}
