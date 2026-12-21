import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Database,
  KeyRound,
  Lock,
  Radio,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatTimestamp } from "@/lib/format";
import type {
  AgentSummaryResponse,
  TableDensity,
  UserPreferencesResponse,
} from "@/lib/types";
import {
  PREFERENCES_KEY,
  SYSTEM_SETTINGS_KEY,
  useAuthSession,
  useLogoutMutation,
} from "@/hooks/use-auth";
import { useUiStore } from "@/stores/ui-store";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody, PanelHeader, PanelTitle } from "@/components/ui/card";
import { FormField, Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  EmptyState,
  ErrorPanel,
  PermissionGate,
  Skeleton,
} from "@/components/ui/state-panels";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/table";
import { EnrollAgentDialog, RevokeAgentDialog } from "@/components/agents/AgentDialogs";

type SettingsSection = "account" | "agents" | "integrations" | "preferences" | "audit";

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: typeof UserIcon }> = [
  { id: "account", label: "Account", icon: UserIcon },
  { id: "agents", label: "Agent Tokens", icon: KeyRound },
  { id: "integrations", label: "Integrations & Health", icon: Sparkles },
  { id: "preferences", label: "Preferences", icon: Sliders },
  { id: "audit", label: "Security & Audit", icon: Shield },
];

export function SettingsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();
  const pushToast = useUiStore((s) => s.pushToast);
  const setTableDensity = useUiStore((s) => s.setTableDensity);
  const setReducedMotion = useUiStore((s) => s.setReducedMotion);
  const solidSurfaces = useUiStore((s) => s.solidSurfaces);
  const setSolidSurfaces = useUiStore((s) => s.setSolidSurfaces);
  const setTimezone = useUiStore((s) => s.setTimezone);
  const setMaskMacAddresses = useUiStore((s) => s.setMaskMacAddresses);
  const tableDensity = useUiStore((s) => s.tableDensity);
  const timezone = useUiStore((s) => s.timezone);

  const [section, setSection] = React.useState<SettingsSection>("integrations");
  const [enrollOpen, setEnrollOpen] = React.useState(false);
  const [revokeTarget, setRevokeTarget] = React.useState<AgentSummaryResponse | null>(null);
  const [auditFilter, setAuditFilter] = React.useState("");
  const [auditPage, setAuditPage] = React.useState(1);
  const [auditPageSize, setAuditPageSize] = React.useState(20);

  const canModifySettings = Boolean(session?.permissions.can_modify_settings);
  const canAccessReal = Boolean(session?.permissions.can_access_real_agents);
  const canViewAudit = Boolean(session?.permissions.can_view_audit_logs);

  const systemQuery = useQuery({
    queryKey: SYSTEM_SETTINGS_KEY,
    queryFn: api.getSystemSettings,
    staleTime: 30_000,
  });

  const prefsQuery = useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: api.getPreferences,
    staleTime: 30_000,
  });

  const agentsQuery = useQuery({
    queryKey: ["agents"],
    queryFn: api.listAgents,
    enabled: canAccessReal && section === "agents",
    staleTime: 15_000,
  });

  const auditQuery = useQuery({
    queryKey: ["audit-logs", auditFilter, auditPage, auditPageSize],
    queryFn: () =>
      api.listAuditLogs({
        action: auditFilter || undefined,
        limit: auditPageSize,
        offset: (auditPage - 1) * auditPageSize,
      }),
    enabled: canViewAudit && section === "audit",
    staleTime: 10_000,
  });

  const [draftPrefs, setDraftPrefs] = React.useState<UserPreferencesResponse | null>(null);
  React.useEffect(() => {
    if (prefsQuery.data && !draftPrefs) {
      setDraftPrefs(prefsQuery.data);
    }
  }, [prefsQuery.data, draftPrefs]);

  const savePrefsMutation = useMutation({
    mutationFn: api.updatePreferences,
    onSuccess: (updated) => {
      qc.setQueryData(PREFERENCES_KEY, updated);
      setDraftPrefs(updated);
      setTableDensity(updated.table_density);
      setReducedMotion(updated.reduced_motion);
      setTimezone(updated.timezone);
      setMaskMacAddresses(updated.mask_mac_addresses);
      pushToast({
        variant: "success",
        title: "Preferences saved",
        description: "Workspace settings persisted to PostgreSQL.",
      });
    },
    onError: (err) => {
      pushToast({
        variant: "error",
        title: "Unable to save preferences",
        description: err instanceof ApiError ? err.message : "Update rejected.",
      });
    },
  });

  const handleSwitchOperator = async () => {
    await logoutMutation.mutateAsync();
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Account posture, local agent credentials, server-side integration status, and workspace preferences. Secret keys are never exposed to the browser."
      />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Vertical Settings Sub-Nav (210px Desktop / Horizontal Strip Mobile) */}
        <nav
          aria-label="Settings sections"
          className="flex gap-1 overflow-x-auto pb-1 lg:col-span-3 lg:flex-col lg:overflow-visible"
        >
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-9 shrink-0 items-center gap-2 rounded-[var(--radius-md)] px-3 text-[13px] font-medium transition-colors cursor-pointer",
                  active
                    ? "bg-[var(--bg-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-default)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{s.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Settings Content Pane (max-w-[780px] for clean scannability) */}
        <div className="min-w-0 space-y-4 lg:col-span-9 max-w-[820px]">
          {section === "account" && session && (
            <Panel>
              <PanelHeader>
                <PanelTitle>Active Session &amp; Role Permissions</PanelTitle>
                {session.session_mode === "DEMO_SANDBOX" ? (
                  <ProvenanceBadge source="DEMO_SANDBOX" />
                ) : (
                  <Badge variant="info" size="sm">
                    {session.role.toUpperCase()}
                  </Badge>
                )}
              </PanelHeader>
              <PanelBody className="space-y-4">
                <dl className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[13px]">
                  <div className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                    <dt className="text-[var(--text-muted)]">Display Name</dt>
                    <dd className="font-medium text-[var(--text-primary)]">{session.display_name}</dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                    <dt className="text-[var(--text-muted)]">Email</dt>
                    <dd className="font-mono-tech text-[var(--text-secondary)]">
                      {session.email ?? "Guest Demo Session"}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                    <dt className="text-[var(--text-muted)]">Session Mode</dt>
                    <dd className="font-mono-tech text-[var(--text-primary)]">{session.session_mode}</dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                    <dt className="text-[var(--text-muted)]">Session Expires</dt>
                    <dd className="font-mono-tech text-[var(--text-secondary)]">
                      {formatTimestamp(session.expires_at, timezone)}
                    </dd>
                  </div>
                </dl>

                <div>
                  <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Server-Enforced Capabilities
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(session.permissions).map(([key, allowed]) => (
                      <div
                        key={key}
                        className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-[12.5px]"
                      >
                        <span className="font-mono-tech text-[11.5px] text-[var(--text-secondary)]">
                          {key}
                        </span>
                        <Badge variant={allowed ? "success" : "neutral"}>
                          {allowed ? "ALLOWED" : "LOCKED"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </PanelBody>
            </Panel>
          )}

          {section === "agents" && (
            <Panel provenanceRail="real">
              <PanelHeader>
                <div className="flex items-center gap-2">
                  <PanelTitle>Local Agent Credentials</PanelTitle>
                  <ProvenanceBadge source="REAL_AGENT" />
                </div>
                {canAccessReal && (
                  <Button size="sm" onClick={() => setEnrollOpen(true)}>
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Enroll Agent
                  </Button>
                )}
              </PanelHeader>
              <PanelBody>
                {!canAccessReal ? (
                  <PermissionGate
                    title="Agent Credentials Locked in Demo Sandbox"
                    description="Enrolling, viewing, and revoking local agent tokens requires an authenticated Operator or Admin session."
                    onSwitchToOperator={() => void handleSwitchOperator()}
                  />
                ) : agentsQuery.isLoading ? (
                  <Skeleton className="h-32 w-full" />
                ) : agentsQuery.isError ? (
                  <ErrorPanel
                    message={
                      agentsQuery.error instanceof ApiError
                        ? agentsQuery.error.message
                        : "Could not load agent tokens."
                    }
                    onRetry={() => void agentsQuery.refetch()}
                  />
                ) : (agentsQuery.data?.items.length ?? 0) === 0 ? (
                  <EmptyState
                    icon={Radio}
                    title="No agent credentials issued"
                    description="Raw enrollment tokens are shown once upon creation; only their SHA-256 digests are persisted in PostgreSQL."
                    action={
                      <Button size="sm" onClick={() => setEnrollOpen(true)}>
                        Enroll Windows Agent
                      </Button>
                    }
                  />
                ) : (
                  <TableContainer>
                    <Table>
                      <TableHead>
                        <tr>
                          <TableHeaderCell>Agent</TableHeaderCell>
                          <TableHeaderCell>Prefix</TableHeaderCell>
                          <TableHeaderCell>Status</TableHeaderCell>
                          <TableHeaderCell align="right">Action</TableHeaderCell>
                        </tr>
                      </TableHead>
                      <TableBody>
                        {agentsQuery.data?.items.map((agent) => (
                          <TableRow key={agent.agent_id}>
                            <TableCell density={tableDensity} className="font-medium">
                              {agent.agent_name}
                            </TableCell>
                            <TableCell density={tableDensity} mono>
                              {agent.token_prefix}…
                            </TableCell>
                            <TableCell density={tableDensity}>
                              <StatusIndicator status={agent.status} />
                            </TableCell>
                            <TableCell density={tableDensity} align="right">
                              {agent.status !== "REVOKED" ? (
                                <Button
                                  variant="destructive-ghost"
                                  size="sm"
                                  onClick={() => setRevokeTarget(agent)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Revoke
                                </Button>
                              ) : (
                                <span className="font-mono-tech text-[11.5px] text-[var(--text-muted)]">
                                  Revoked
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </PanelBody>
            </Panel>
          )}

          {section === "integrations" && (
            <Panel>
              <PanelHeader>
                <PanelTitle>Integrations, Database &amp; Runtime Policies</PanelTitle>
                <Badge variant="neutral" size="sm">
                  Zero Secrets Exposed
                </Badge>
              </PanelHeader>
              <PanelBody className="space-y-3">
                {systemQuery.isLoading ? (
                  <Skeleton className="h-48 w-full" />
                ) : systemQuery.isError ? (
                  <ErrorPanel
                    message={
                      systemQuery.error instanceof ApiError
                        ? systemQuery.error.message
                        : "Could not load system settings."
                    }
                    onRetry={() => void systemQuery.refetch()}
                  />
                ) : systemQuery.data ? (
                  <>
                    <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                          <Sparkles className="h-4 w-4 text-[#a78bfa]" aria-hidden="true" />
                          Google Gemini API (Layer 4 Explanation)
                        </div>
                        <Badge
                          variant={
                            systemQuery.data.ai_mode === "gemini_configured" ? "tier-ai" : "warning"
                          }
                          size="sm"
                        >
                          {systemQuery.data.ai_mode === "gemini_configured"
                            ? `CONFIGURED · ${systemQuery.data.gemini_model}`
                            : "DETERMINISTIC FALLBACK"}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-[12.5px] text-[var(--text-secondary)]">
                        API key is stored strictly server-side (never transmitted to the browser).
                        Timeout: <span className="font-mono-tech">{systemQuery.data.gemini_timeout_seconds}s</span>.
                        Deterministic Layers 1–3 continue operating cleanly whenever Gemini is unset or unreachable.
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
                        <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                          <span className="inline-flex items-center gap-1.5">
                            <Database className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
                            Database Engine
                          </span>
                          <StatusIndicator status={systemQuery.data.database_status} />
                        </div>
                        <p className="mt-1 font-mono-tech text-[13px] text-[var(--text-primary)]">
                          PostgreSQL 16 (DEC-001)
                        </p>
                      </div>

                      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
                        <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                          <span>Realtime Transport</span>
                          <Badge variant="info">{systemQuery.data.realtime_transport_mode}</Badge>
                        </div>
                        <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                          Embarko-compliant cursor HTTP polling (ADR-019).
                        </p>
                      </div>
                    </div>

                    <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5 text-[12.5px] space-y-1.5">
                      <div className="font-medium text-[var(--text-primary)]">
                        Security &amp; Retention Guardrails
                      </div>
                      <p className="text-[var(--text-secondary)]">
                        • Host Safety Policy: {systemQuery.data.read_only_network_policy}
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        • Packet Metadata Inspection: {systemQuery.data.packet_inspection_policy}
                      </p>
                      <p className="font-mono-tech text-[11.5px] text-[var(--text-muted)]">
                        Retention: Real raw {systemQuery.data.retention_policy.real_raw_metrics_days}d ·
                        Sim raw {systemQuery.data.retention_policy.simulated_raw_metrics_hours}h ·
                        Incidents {systemQuery.data.retention_policy.incidents_and_reports_days}d ·
                        Audit {systemQuery.data.retention_policy.audit_logs_days}d
                      </p>
                    </div>
                  </>
                ) : null}
              </PanelBody>
            </Panel>
          )}

          {section === "preferences" && (
            <Panel>
              <PanelHeader>
                <PanelTitle>Workspace &amp; Accessibility Preferences</PanelTitle>
                {!canModifySettings && (
                  <Badge variant="demo-sandbox" size="sm">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Read-Only in Demo
                  </Badge>
                )}
              </PanelHeader>
              <PanelBody className="space-y-4">
                {!draftPrefs ? (
                  <Skeleton className="h-44 w-full" />
                ) : (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField id="pref-tz" label="Display Timezone">
                        <Select
                          value={draftPrefs.timezone}
                          onValueChange={(v) => setDraftPrefs({ ...draftPrefs, timezone: v })}
                          disabled={!canModifySettings}
                        >
                          <SelectTrigger id="pref-tz">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="UTC">UTC</SelectItem>
                            <SelectItem value="Asia/Kolkata">Asia/Kolkata (IST)</SelectItem>
                            <SelectItem value="America/New_York">America/New_York (ET)</SelectItem>
                            <SelectItem value="Europe/London">Europe/London (UK)</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormField>

                      <FormField id="pref-density" label="Table Row Density">
                        <Select
                          value={draftPrefs.table_density}
                          onValueChange={(v) =>
                            setDraftPrefs({ ...draftPrefs, table_density: v as TableDensity })
                          }
                          disabled={!canModifySettings}
                        >
                          <SelectTrigger id="pref-density">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="comfortable">Comfortable (44px)</SelectItem>
                            <SelectItem value="compact">Compact (36px)</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormField>

                      <FormField id="pref-sens" label="Default Anomaly Sensitivity">
                        <Select
                          value={draftPrefs.default_sensitivity}
                          onValueChange={(v) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              default_sensitivity: v as UserPreferencesResponse["default_sensitivity"],
                            })
                          }
                          disabled={!canModifySettings}
                        >
                          <SelectTrigger id="pref-sens">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="conservative">Conservative</SelectItem>
                            <SelectItem value="balanced">Balanced (Default)</SelectItem>
                            <SelectItem value="sensitive">Sensitive</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormField>

                      <FormField id="pref-notif" label="Minimum Notification Severity">
                        <Select
                          value={draftPrefs.notification_min_severity}
                          onValueChange={(v) =>
                            setDraftPrefs({
                              ...draftPrefs,
                              notification_min_severity:
                                v as UserPreferencesResponse["notification_min_severity"],
                            })
                          }
                          disabled={!canModifySettings}
                        >
                          <SelectTrigger id="pref-notif">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="LOW">LOW</SelectItem>
                            <SelectItem value="MEDIUM">MEDIUM</SelectItem>
                            <SelectItem value="HIGH">HIGH</SelectItem>
                            <SelectItem value="CRITICAL">CRITICAL</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormField>
                    </div>

                    <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-[13px] font-medium text-[var(--text-primary)]">
                            Reduced Motion (WCAG 2.2)
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">
                            Disables UI transitions and animated indicators across all modules.
                          </div>
                        </div>
                        <Switch
                          aria-label="Toggle reduced motion"
                          checked={draftPrefs.reduced_motion}
                          disabled={!canModifySettings}
                          onCheckedChange={(checked) =>
                            setDraftPrefs({ ...draftPrefs, reduced_motion: checked })
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-[13px] font-medium text-[var(--text-primary)]">
                            Solid Surfaces — Reduce Transparency (ADR-020)
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">
                            Replaces Phantom Glass backdrop blur with solid obsidian surfaces on this browser.
                          </div>
                        </div>
                        <Switch
                          aria-label="Toggle solid surfaces"
                          checked={solidSurfaces}
                          onCheckedChange={setSolidSurfaces}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-[13px] font-medium text-[var(--text-primary)]">
                            Mask Hardware MAC Addresses
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">
                            Masks the final three octets of host MAC addresses in UI tables (SEC-011).
                          </div>
                        </div>
                        <Switch
                          aria-label="Toggle MAC address masking"
                          checked={draftPrefs.mask_mac_addresses}
                          disabled={!canModifySettings}
                          onCheckedChange={(checked) =>
                            setDraftPrefs({ ...draftPrefs, mask_mac_addresses: checked })
                          }
                        />
                      </div>
                    </div>

                    <div className="flex justify-end border-t border-[var(--border-subtle)] pt-3">
                      {canModifySettings ? (
                        <Button
                          loading={savePrefsMutation.isPending}
                          onClick={() => savePrefsMutation.mutate(draftPrefs)}
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                          Save Preferences
                        </Button>
                      ) : (
                        <Button variant="secondary" onClick={() => void handleSwitchOperator()}>
                          Sign In as Operator to Edit
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </PanelBody>
            </Panel>
          )}

          {section === "audit" && (
            <Panel>
              <PanelHeader>
                <PanelTitle>Security Audit Log (Append-Only)</PanelTitle>
                <Badge variant="neutral" size="sm">
                  Admin Only · SEC-014
                </Badge>
              </PanelHeader>
              <PanelBody className="space-y-3">
                {!canViewAudit ? (
                  <PermissionGate
                    title="Administrator Role Required"
                    description="Viewing the security audit trail (login events, agent enrollments, token revocations, and denied access attempts) requires the Admin role (HTTP 403 enforced server-side)."
                  />
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <Input
                        mono
                        value={auditFilter}
                        onChange={(e) => {
                          setAuditFilter(e.target.value);
                          setAuditPage(1);
                        }}
                        placeholder="Filter by action (e.g. LOGIN_SUCCEEDED, AGENT_ENROLLED)..."
                        aria-label="Filter audit logs by action"
                        className="max-w-[360px]"
                      />
                    </div>
                    {auditQuery.isLoading ? (
                      <Skeleton className="h-36 w-full" />
                    ) : auditQuery.isError ? (
                      <ErrorPanel
                        message={
                          auditQuery.error instanceof ApiError
                            ? auditQuery.error.message
                            : "Unable to load audit trail."
                        }
                        onRetry={() => void auditQuery.refetch()}
                      />
                    ) : (
                      <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                        <TableContainer className="rounded-none border-0">
                          <Table>
                            <TableHead>
                              <tr>
                                <TableHeaderCell>Timestamp</TableHeaderCell>
                                <TableHeaderCell>Action</TableHeaderCell>
                                <TableHeaderCell>Actor</TableHeaderCell>
                                <TableHeaderCell>Resource</TableHeaderCell>
                              </tr>
                            </TableHead>
                            <TableBody>
                              {(auditQuery.data?.items ?? []).map((entry) => (
                                <TableRow key={entry.id}>
                                  <TableCell density={tableDensity} mono>
                                    {formatTimestamp(entry.created_at, timezone)}
                                  </TableCell>
                                  <TableCell density={tableDensity}>
                                    <Badge variant="rcode">{entry.action}</Badge>
                                  </TableCell>
                                  <TableCell density={tableDensity} mono>
                                    {entry.actor_type}
                                  </TableCell>
                                  <TableCell density={tableDensity} mono>
                                    {entry.resource_type}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </TableContainer>
                        <Pagination
                          page={auditPage}
                          pageSize={auditPageSize}
                          totalItems={auditQuery.data?.total ?? 0}
                          onPageChange={setAuditPage}
                          onPageSizeChange={(nextSize) => {
                            setAuditPageSize(nextSize);
                            setAuditPage(1);
                          }}
                          loading={auditQuery.isFetching}
                        />
                      </div>
                    )}
                  </>
                )}
              </PanelBody>
            </Panel>
          )}
        </div>
      </div>

      <EnrollAgentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
      <RevokeAgentDialog agent={revokeTarget} onOpenChange={(o) => !o && setRevokeTarget(null)} />
    </div>
  );
}
