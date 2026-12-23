import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpRight, Radar, RefreshCw, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "@/lib/api-client";
import type { AnomalySummaryResponse, DataSourceType, SeverityLevel, WorkflowStatus } from "@/lib/types";
import { useAuthSession } from "@/hooks/use-auth";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, EpistemicTierBadge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { SearchInput } from "@/components/ui/input";
import { MetricStrip } from "@/components/ui/metric-strip";
import { Pagination } from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/state-panels";
import { formatTimestamp } from "@/lib/format";

function describeDiagnosticError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 403) return "Access denied (403): insufficient permissions for this scope.";
    if (err.status === 429) return "Rate limit exceeded (429): please wait a moment and retry.";
    if (err.status >= 500) return `Server error (${err.status}): diagnostic service temporarily unavailable.`;
    return err.message;
  }
  return "Unable to reach the diagnostics service. Please retry.";
}

function severityBadgeVariant(severity: SeverityLevel): "critical" | "warning" | "info" | "neutral" {
  switch (severity) {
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

export function PhantomDetectPage() {
  const { data: auth } = useAuthSession();
  const isDemo = auth?.session_mode === "DEMO_SANDBOX";
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [severity, setSeverity] = React.useState<"ALL" | SeverityLevel>("ALL");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | WorkflowStatus>("ALL");
  const [sourceFilter, setSourceFilter] = React.useState<"ALL" | DataSourceType>(
    isDemo ? "SIMULATED_ENGINE" : "ALL",
  );
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [selectedAnomalyId, setSelectedAnomalyId] = React.useState<string | null>(null);

  const effectiveSource: DataSourceType | undefined = isDemo
    ? "SIMULATED_ENGINE"
    : sourceFilter === "ALL"
      ? undefined
      : sourceFilter;

  const anomaliesQuery = useQuery({
    queryKey: ["diagnostics", "anomalies", effectiveSource, severity, statusFilter, page, pageSize],
    queryFn: () =>
      api.listAnomalies({
        source_type: effectiveSource,
        severity: severity === "ALL" ? undefined : severity,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
    refetchInterval: 15_000,
  });

  const detailQuery = useQuery({
    queryKey: ["diagnostics", "anomaly-detail", selectedAnomalyId],
    queryFn: () => api.getAnomalyDetail(selectedAnomalyId!),
    enabled: Boolean(selectedAnomalyId),
  });

  const analyzeMutation = useMutation({
    mutationFn: (sessionId: string) =>
      api.runAnalysis({ session_id: sessionId, run_detection_first: false }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["diagnostics"] });
      if (res.incident) {
        navigate(`/ai?incident=${encodeURIComponent(res.incident.id)}`);
      }
    },
  });

  const items = anomaliesQuery.data?.items ?? [];
  const totalItems = anomaliesQuery.data?.total ?? 0;

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (a) =>
        a.anomaly_type.toLowerCase().includes(q) ||
        (a.device_label ?? a.device_id).toLowerCase().includes(q) ||
        a.detector_method.toLowerCase().includes(q),
    );
  }, [items, search]);

  const openCount = items.filter((a) => a.status === "OPEN" || a.status === "INVESTIGATING").length;
  const highCritCount = items.filter(
    (a) =>
      (a.status === "OPEN" || a.status === "INVESTIGATING") &&
      (a.severity === "CRITICAL" || a.severity === "HIGH"),
  ).length;
  const distinctMethods = new Set(items.map((a) => a.detector_method)).size;

  const handleInvestigate = (row: AnomalySummaryResponse) => {
    if (row.incident_id) {
      navigate(`/ai?incident=${encodeURIComponent(row.incident_id)}`);
      return;
    }
    analyzeMutation.mutate(row.session_id);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="PhantomDetect"
        badge={<EpistemicTierBadge tier={2} label="LAYER 1 · MULTI-TIER DETECTION" />}
        subtitle="Real-time deterministic rules, robust MAD z-score baselines, and optional lazy Isolation Forest scoring isolated by provenance."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void anomaliesQuery.refetch()}
            disabled={anomaliesQuery.isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${anomaliesQuery.isFetching ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        }
      />

      <Panel>
        <PanelHeader>
          <PanelTitle>Anomaly Detection Telemetry Summary</PanelTitle>
          <Badge variant="neutral">Baseline Warm-Up: N = 20 Cycles</Badge>
        </PanelHeader>
        <MetricStrip
          ariaLabel="Anomaly detection counters"
          items={[
            {
              id: "det-open",
              label: "Open Anomalies",
              value: String(openCount),
              sublabel: "Active across authorized scope",
              tone: openCount > 0 ? "degraded" : "muted",
            },
            {
              id: "det-crit",
              label: "Critical / High",
              value: String(highCritCount),
              sublabel: "Requires investigation",
              tone: highCritCount > 0 ? "critical" : "muted",
            },
            {
              id: "det-methods",
              label: "Active Detector Tiers",
              value: String(distinctMethods),
              sublabel: "Rule / MAD Z-Score / IF",
              tone: distinctMethods > 0 ? "healthy" : "muted",
            },
            {
              id: "det-sens",
              label: "Cold-Start Guard",
              value: "N >= 20",
              sublabel: "Prevents early false positives (RSK-013)",
            },
          ]}
        />
        <PanelBody className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Filter anomalies by device, type, or tier..."
              aria-label="Filter anomalies"
              className="sm:w-[280px]"
            />
            <div className="w-full sm:w-[160px]">
              <Select
                value={severity}
                onValueChange={(v) => {
                  setSeverity(v as "ALL" | SeverityLevel);
                  setPage(1);
                }}
              >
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
            <div className="w-full sm:w-[160px]">
              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v as "ALL" | WorkflowStatus);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by status">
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
            {!isDemo && (
              <div className="w-full sm:w-[175px]">
                <Select
                  value={sourceFilter}
                  onValueChange={(v) => {
                    setSourceFilter(v as "ALL" | DataSourceType);
                    setPage(1);
                  }}
                >
                  <SelectTrigger aria-label="Filter by provenance">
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
          </div>

          {analyzeMutation.isError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[#ef4444]/40 bg-[#3a1216]/70 px-3.5 py-2.5 text-[12.5px] text-[#fecaca]"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" aria-hidden="true" />
                {describeDiagnosticError(analyzeMutation.error)}
              </span>
              <Button variant="ghost" size="sm" onClick={() => analyzeMutation.reset()}>
                Dismiss
              </Button>
            </div>
          )}

          {anomaliesQuery.isLoading ? (
            <div role="status" aria-label="Loading anomalies" className="space-y-2 py-4">
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-inset)]" />
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-inset)]" />
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-inset)]" />
            </div>
          ) : anomaliesQuery.isError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[#ef4444]/40 bg-[#3a1216]/70 px-4 py-3 text-[13px] text-[#fecaca]"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#f87171]" aria-hidden="true" />
                {describeDiagnosticError(anomaliesQuery.error)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void anomaliesQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Radar}
              title="No anomalies detected"
              description="No persisted anomalies match your active filters. Run a PhantomSim scenario with a fault or connect a Local Agent to stream observable telemetry into PhantomDetect."
            />
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="px-3 py-2.5 font-medium">Severity</th>
                      <th className="px-3 py-2.5 font-medium">Source</th>
                      <th className="px-3 py-2.5 font-medium">Device</th>
                      <th className="px-3 py-2.5 font-medium">Anomaly Type</th>
                      <th className="px-3 py-2.5 font-medium">Detector Tier</th>
                      <th className="px-3 py-2.5 font-medium">Score</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 font-medium">Detected (UTC)</th>
                      <th className="px-3 py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {filtered.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setSelectedAnomalyId(row.id)}
                        className={`cursor-pointer transition-colors hover:bg-[var(--bg-elevated)]/60 ${
                          selectedAnomalyId === row.id ? "bg-[var(--bg-elevated)]/80" : ""
                        }`}
                      >
                        <td className="px-3 py-2.5">
                          <Badge variant={severityBadgeVariant(row.severity)} size="sm">
                            {row.severity}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <ProvenanceBadge source={row.source_type} />
                        </td>
                        <td className="px-3 py-2.5 font-mono-tech text-[12px] text-[var(--text-primary)]">
                          {row.device_label ?? row.device_id.slice(0, 8)}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-[var(--text-primary)]">
                          {row.anomaly_type}
                        </td>
                        <td className="px-3 py-2.5 font-mono-tech text-[11.5px] text-[var(--text-secondary)]">
                          {row.detector_method}
                        </td>
                        <td className="px-3 py-2.5 font-mono-tech text-[12px] text-[var(--text-primary)]">
                          {row.anomaly_score.toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="neutral" size="sm">
                            {row.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 font-mono-tech text-[11.5px] text-[var(--text-muted)]">
                          {formatTimestamp(row.detected_at)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={analyzeMutation.isPending}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleInvestigate(row);
                            }}
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            Investigate
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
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
                loading={anomaliesQuery.isFetching}
              />
            </div>
          )}
        </PanelBody>
      </Panel>

      {selectedAnomalyId && detailQuery.data && (
        <Panel>
          <PanelHeader>
            <div className="flex flex-wrap items-center gap-2">
              <PanelTitle>Anomaly Snapshot: {detailQuery.data.anomaly_type}</PanelTitle>
              <ProvenanceBadge source={detailQuery.data.source_type} />
              <Badge variant={severityBadgeVariant(detailQuery.data.severity)} size="sm">
                {detailQuery.data.severity}
              </Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSelectedAnomalyId(null)}>
              Close
            </Button>
          </PanelHeader>
          <PanelBody className="grid gap-4 md:grid-cols-3">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Observed Snapshot
              </div>
              <pre className="overflow-x-auto font-mono-tech text-[11.5px] text-[var(--text-primary)]">
                {JSON.stringify(detailQuery.data.observed_snapshot, null, 2)}
              </pre>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Rolling Baseline Snapshot
              </div>
              <pre className="overflow-x-auto font-mono-tech text-[11.5px] text-[var(--text-secondary)]">
                {JSON.stringify(detailQuery.data.baseline_snapshot, null, 2)}
              </pre>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Feature Contributions (σ)
              </div>
              <pre className="overflow-x-auto font-mono-tech text-[11.5px] text-[var(--text-primary)]">
                {JSON.stringify(detailQuery.data.feature_contributions, null, 2)}
              </pre>
            </div>
          </PanelBody>
        </Panel>
      )}
    </div>
  );
}
