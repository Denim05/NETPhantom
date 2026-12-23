import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, History, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "@/lib/api-client";
import type { DataSourceType, SeverityLevel, WorkflowStatus } from "@/lib/types";
import { useAuthSession } from "@/hooks/use-auth";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { SearchInput } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/state-panels";
import { formatTimestamp } from "@/lib/format";

function describeDiagnosticError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return "Access denied (403): insufficient permissions for this archive.";
    if (err.status === 429) return "Rate limit exceeded (429): please wait a moment and retry.";
    if (err.status >= 500) return `Server error (${err.status}): incident archive temporarily unavailable.`;
    return err.message;
  }
  return "Unable to load diagnostic history. Please retry.";
}

function severityVariant(sev: SeverityLevel): "critical" | "warning" | "info" | "neutral" {
  switch (sev) {
    case "CRITICAL":
      return "critical";
    case "HIGH":
      return "warning";
    case "MEDIUM":
      return "info";
    default:
      return "neutral";
  }
}

export function DiagnosticHistoryPage() {
  const { data: auth } = useAuthSession();
  const isDemo = auth?.session_mode === "DEMO_SANDBOX";
  const navigate = useNavigate();

  const [search, setSearch] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState<"ALL" | DataSourceType>(
    isDemo ? "SIMULATED_ENGINE" : "ALL",
  );
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | WorkflowStatus>("ALL");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);

  const effectiveSource: DataSourceType | undefined = isDemo
    ? "SIMULATED_ENGINE"
    : sourceFilter === "ALL"
      ? undefined
      : sourceFilter;

  const incidentsQuery = useQuery({
    queryKey: ["diagnostics", "history", effectiveSource, statusFilter, search, page, pageSize],
    queryFn: () =>
      api.listIncidents({
        source_type: effectiveSource,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        search: search.trim() || undefined,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
    refetchInterval: 20_000,
  });

  const items = incidentsQuery.data?.items ?? [];
  const totalItems = incidentsQuery.data?.total ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Diagnostic History"
        subtitle="Searchable, provenance-labeled archive of historical network incidents, cited evidence snapshots, and deterministic RCA verdicts (DEC-006)."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void incidentsQuery.refetch()}
            disabled={incidentsQuery.isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${incidentsQuery.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        }
      />

      <Panel>
        <PanelHeader>
          <div className="flex flex-wrap items-center gap-2">
            <PanelTitle>Incident Archive</PanelTitle>
            {!isDemo && <ProvenanceBadge source="REAL_AGENT" />}
            <ProvenanceBadge source="SIMULATED_ENGINE" />
          </div>
          <Badge variant="neutral">{totalItems} Persisted</Badge>
        </PanelHeader>
        <PanelBody className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search incident title..."
              aria-label="Search historical incidents"
              className="sm:w-[280px]"
            />
            {!isDemo && (
              <div className="w-full sm:w-[175px]">
                <Select
                  value={sourceFilter}
                  onValueChange={(v) => {
                    setSourceFilter(v as "ALL" | DataSourceType);
                    setPage(1);
                  }}
                >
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
            )}
            <div className="w-full sm:w-[160px]">
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v as "ALL" | WorkflowStatus);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by incident status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  <SelectItem value="OPEN">Open</SelectItem>
                  <SelectItem value="INVESTIGATING">Investigating</SelectItem>
                  <SelectItem value="RESOLVED">Resolved</SelectItem>
                  <SelectItem value="DISMISSED">Dismissed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {incidentsQuery.isLoading ? (
            <div role="status" aria-label="Loading diagnostic history" className="space-y-2 py-4">
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-inset)]" />
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-inset)]" />
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-inset)]" />
            </div>
          ) : incidentsQuery.isError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[#ef4444]/40 bg-[#3a1216]/70 px-4 py-3 text-[13px] text-[#fecaca]"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" aria-hidden="true" />
                {describeDiagnosticError(incidentsQuery.error)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void incidentsQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={History}
              title="No diagnostic incidents archived yet"
              description="Correlated real and simulated root-cause investigations will appear here with explicit provenance badges, evidence counts, and 1-click drill-down into PhantomAI."
            />
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="px-3 py-2.5 font-medium">Severity</th>
                      <th className="px-3 py-2.5 font-medium">Source</th>
                      <th className="px-3 py-2.5 font-medium">Incident Title</th>
                      <th className="px-3 py-2.5 font-medium">Root Cause</th>
                      <th className="px-3 py-2.5 font-medium">Evidence Strength</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 font-medium">Opened (UTC)</th>
                      <th className="px-3 py-2.5 text-right font-medium">Open</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {items.map((inc) => (
                      <tr
                        key={inc.id}
                        className="transition-colors hover:bg-[var(--bg-elevated)]/60"
                      >
                        <td className="px-3 py-2.5">
                          <Badge variant={severityVariant(inc.severity)} size="sm">
                            {inc.severity}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <ProvenanceBadge source={inc.source_type} />
                        </td>
                        <td className="px-3 py-2.5 font-medium text-[var(--text-primary)]">
                          {inc.title}
                        </td>
                        <td className="px-3 py-2.5 font-mono-tech text-[11.5px] text-[var(--text-secondary)]">
                          {inc.root_cause_category}
                        </td>
                        <td className="px-3 py-2.5 font-mono-tech text-[12px] text-[var(--text-primary)]">
                          {Math.round(inc.confidence_score * 100)}% ({inc.evidence_count} ev)
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="neutral" size="sm">
                            {inc.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 font-mono-tech text-[11.5px] text-[var(--text-muted)]">
                          {formatTimestamp(inc.opened_at)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/ai?incident=${encodeURIComponent(inc.id)}`)}
                          >
                            Inspect
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={page}
                pageSize={pageSize}
                totalItems={totalItems}
                onPageChange={setPage}
                onPageSizeChange={(next) => {
                  setPageSize(next);
                  setPage(1);
                }}
                loading={incidentsQuery.isFetching}
              />
            </div>
          )}
        </PanelBody>
      </Panel>
    </div>
  );
}
