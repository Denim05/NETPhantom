import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Copy,
  ExternalLink,
  FlaskConical,
  Globe,
  KeyRound,
  Lock,
  Monitor,
  Radio,
  Router,
  Server,
} from "lucide-react";
import { api, ApiError } from "@/lib/api-client";
import { formatRelativeTime, formatShortId, formatTimestamp } from "@/lib/format";
import type { DataSourceType, DeviceResponse, DeviceType } from "@/lib/types";
import { useAuthSession, useLogoutMutation } from "@/hooks/use-auth";
import { usePhantomSimStore } from "@/stores/phantomsim-store";
import { useUiStore } from "@/stores/ui-store";
import {
  HARDWARE_ASSET_REGISTRY,
  resolveAssetForDeviceType,
  type HardwareAssetId,
} from "@/components/spatial/hardware-registry";
import type { HardwareVisualState } from "@/components/spatial/materials";
import { SpatialHardwareViewport } from "@/components/spatial/SpatialHardwareViewport";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelBody } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DrawerContent,
} from "@/components/ui/dialog";
import { FilterBar } from "@/components/ui/filter-bar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  EmptyState,
  ErrorPanel,
  PermissionGate,
  Skeleton,
} from "@/components/ui/state-panels";
import { StatusIndicator } from "@/components/ui/status-indicator";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TelemetryChartFrame } from "@/components/ui/telemetry-chart-frame";
import { EnrollAgentDialog } from "@/components/agents/AgentDialogs";

function DeviceTypeIcon({ type }: { type: DeviceType }) {
  switch (type) {
    case "ROUTER":
      return <Router className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />;
    case "SERVER":
      return <Server className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />;
    case "DNS_SERVICE":
      return <Globe className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />;
    default:
      return <Monitor className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />;
  }
}

export function DeviceCenterPage() {
  const navigate = useNavigate();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();
  const tableDensity = useUiStore((s) => s.tableDensity);
  const setTableDensity = useUiStore((s) => s.setTableDensity);
  const timezone = useUiStore((s) => s.timezone);

  const canAccessReal = Boolean(session?.permissions.can_access_real_agents);

  const [activeTab, setActiveTab] = React.useState<DataSourceType>(
    canAccessReal ? "REAL_AGENT" : "SIMULATED_ENGINE",
  );
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [selectedDevice, setSelectedDevice] = React.useState<DeviceResponse | null>(null);
  const [enrollOpen, setEnrollOpen] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!canAccessReal && activeTab === "REAL_AGENT") {
      setActiveTab("SIMULATED_ENGINE");
    }
  }, [canAccessReal, activeTab]);

  const devicesQuery = useQuery({
    queryKey: ["devices", activeTab, statusFilter, search],
    queryFn: () =>
      api.listDevices({
        source_type: activeTab,
        status: statusFilter,
        search,
      }),
    enabled: activeTab === "SIMULATED_ENGINE" || canAccessReal,
    staleTime: 10_000,
  });

  const setPendingDeepLink = usePhantomSimStore((s) => s.setPendingDeepLink);

  const simNetworksQuery = useQuery({
    queryKey: ["sim", "networks", "device-center"],
    queryFn: () => api.listSimNetworks({ limit: 50, offset: 0 }),
    enabled: activeTab === "SIMULATED_ENGINE" || selectedDevice?.source_type === "SIMULATED_ENGINE",
    staleTime: 15_000,
  });

  const simSessionsQuery = useQuery({
    queryKey: ["sim", "sessions", "device-center"],
    queryFn: () => api.listSimSessions({ limit: 20, offset: 0 }),
    enabled: activeTab === "SIMULATED_ENGINE" || selectedDevice?.source_type === "SIMULATED_ENGINE",
    staleTime: 10_000,
  });

  const selectedSimNetworkId =
    selectedDevice?.source_type === "SIMULATED_ENGINE" &&
    typeof selectedDevice.metadata?.network_id === "string"
      ? selectedDevice.metadata.network_id
      : null;

  const selectedSimNodeKey =
    selectedDevice?.source_type === "SIMULATED_ENGINE" &&
    typeof selectedDevice.metadata?.node_key === "string"
      ? selectedDevice.metadata.node_key
      : undefined;

  const selectedSimNetwork = selectedSimNetworkId
    ? (simNetworksQuery.data?.items.find((n) => n.id === selectedSimNetworkId) ?? null)
    : null;

  const selectedSimSession = selectedSimNetworkId
    ? (simSessionsQuery.data?.items.find((s) => s.network_id === selectedSimNetworkId) ?? null)
    : null;

  const resolveSimHardwareAsset = (dev: DeviceResponse): HardwareAssetId => {
    const candidate = dev.metadata?.hardware_profile;
    if (typeof candidate === "string" && candidate in HARDWARE_ASSET_REGISTRY) {
      return candidate as HardwareAssetId;
    }
    return resolveAssetForDeviceType(dev.device_type);
  };

  const toHardwareVisualState = (st: string): HardwareVisualState => {
    const upper = st.toUpperCase();
    if (upper === "ONLINE" || upper === "UP") return "ONLINE";
    if (upper === "DEGRADED") return "DEGRADED";
    if (upper === "DOWN" || upper === "REVOKED") return "REVOKED";
    return "OFFLINE";
  };

  const deviceSeriesQuery = useQuery({
    queryKey: ["telemetry", "series", selectedDevice?.source_type ?? "", selectedDevice?.id ?? ""],
    queryFn: ({ signal }) =>
      api.getTelemetrySeries(
        {
          source_type: selectedDevice!.source_type,
          device_id: selectedDevice!.id,
          window: "1h",
          limit: 60,
        },
        signal,
      ),
    enabled: Boolean(selectedDevice),
    staleTime: 10_000,
  });

  const deviceChartData = React.useMemo(
    () =>
      (deviceSeriesQuery.data?.items ?? [])
        .filter((p) => p.latency_avg_ms !== null || p.gateway_rtt_ms !== null)
        .map((p) => ({
          timestamp: new Date(p.recorded_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          primary: p.latency_avg_ms,
          secondary: p.gateway_rtt_ms,
        })),
    [deviceSeriesQuery.data],
  );

  const handleCopy = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedId(val);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleSwitchOperator = async () => {
    await logoutMutation.mutateAsync();
    navigate("/login", { replace: true });
  };

  const items = devicesQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Device Center"
        subtitle="Strictly separated inventory for enrolled real local agents and virtual simulation nodes."
        actions={
          canAccessReal ? (
            <Button size="sm" onClick={() => setEnrollOpen(true)}>
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Enroll Local Agent
            </Button>
          ) : undefined
        }
      />

      {/* Mandatory Provenance-Separated Tabs (FR-010, 09_DEVICE_CENTER_DESIGN.md) */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as DataSourceType)}>
        <TabsList variant="underline">
          <TabsTrigger value="REAL_AGENT">
            {canAccessReal ? (
              <Radio className="h-3.5 w-3.5 text-[#6ee7b7]" aria-hidden="true" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-[#fcd34d]" aria-hidden="true" />
            )}
            Real Local Agents
          </TabsTrigger>
          <TabsTrigger value="SIMULATED_ENGINE">
            <FlaskConical className="h-3.5 w-3.5 text-[#c4b5fd]" aria-hidden="true" />
            Virtual Simulation Nodes
          </TabsTrigger>
        </TabsList>

        <div className="mt-4">
          {activeTab === "REAL_AGENT" && !canAccessReal ? (
            <Panel provenanceRail="real">
              <PanelBody>
                <PermissionGate
                  title="Real Local Agents Locked in Demo Sandbox"
                  description="Demo Sandbox sessions are restricted to virtual simulation inventory only (HTTP 403 enforced on /api/v1/devices?source_type=REAL_AGENT). Sign in as an Operator to view and enroll real workstations."
                  onSwitchToOperator={() => void handleSwitchOperator()}
                />
              </PanelBody>
            </Panel>
          ) : (
            <div className="space-y-4">
              {/* Filter Toolbar (Reusable FilterBar with Mobile Bottom Sheet per UX-DEC-06) */}
              <FilterBar
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder="Search device name or IP..."
                searchAriaLabel="Search devices"
                activeFilterCount={statusFilter !== "ALL" ? 1 : 0}
                onClearAll={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                }}
                facets={
                  <div className="w-full md:w-[160px]">
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger aria-label="Filter by status">
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Statuses</SelectItem>
                        <SelectItem value="ONLINE">Online</SelectItem>
                        <SelectItem value="PENDING">Pending</SelectItem>
                        <SelectItem value="OFFLINE">Offline</SelectItem>
                        <SelectItem value="RUNNING">Running</SelectItem>
                        <SelectItem value="REVOKED">Revoked</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                }
                actions={
                  <>
                    <span className="font-mono-tech text-[12px] text-[var(--text-muted)]">
                      {devicesQuery.data?.total ?? 0} total
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setTableDensity(tableDensity === "comfortable" ? "compact" : "comfortable")
                      }
                    >
                      Density: {tableDensity === "comfortable" ? "Comfortable" : "Compact"}
                    </Button>
                  </>
                }
              />

              {/* Error State */}
              {devicesQuery.isError && (
                <ErrorPanel
                  title="Unable to load device inventory"
                  message={
                    devicesQuery.error instanceof ApiError
                      ? devicesQuery.error.message
                      : "Unexpected error loading devices."
                  }
                  requestId={
                    devicesQuery.error instanceof ApiError ? devicesQuery.error.requestId : undefined
                  }
                  onRetry={() => void devicesQuery.refetch()}
                />
              )}

              {/* Loading Skeleton */}
              {devicesQuery.isLoading && (
                <div aria-busy="true" className="space-y-2">
                  {[0, 1, 2, 3].map((r) => (
                    <Skeleton key={r} className="h-12 w-full" />
                  ))}
                </div>
              )}

              {/* Empty State */}
              {!devicesQuery.isLoading && !devicesQuery.isError && items.length === 0 && (
                <EmptyState
                  icon={activeTab === "REAL_AGENT" ? Radio : FlaskConical}
                  title={
                    search || statusFilter !== "ALL"
                      ? "No devices match your current filters"
                      : activeTab === "REAL_AGENT"
                        ? "No real local agents enrolled yet"
                        : "No virtual simulation nodes created yet"
                  }
                  description={
                    search || statusFilter !== "ALL"
                      ? "Clear search or status filters to inspect the full inventory."
                      : activeTab === "REAL_AGENT"
                        ? "Enroll a read-only Windows monitoring agent to register your first real workstation."
                        : "Virtual routers, endpoints, servers, and DNS services will appear here once PhantomSim topologies are created in Phase 5."
                  }
                  action={
                    search || statusFilter !== "ALL" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSearch("");
                          setStatusFilter("ALL");
                        }}
                      >
                        Reset Filters
                      </Button>
                    ) : activeTab === "REAL_AGENT" ? (
                      <Button size="sm" onClick={() => setEnrollOpen(true)}>
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Enroll Local Agent
                      </Button>
                    ) : undefined
                  }
                />
              )}

              {/* Desktop / Tablet Data Table (>= 768px) */}
              {!devicesQuery.isLoading && !devicesQuery.isError && items.length > 0 && (
                <>
                  <div className="hidden md:block">
                    <TableContainer>
                      <Table>
                        <TableHead>
                          <tr>
                            <TableHeaderCell>Device</TableHeaderCell>
                            <TableHeaderCell>Source</TableHeaderCell>
                            <TableHeaderCell>Type</TableHeaderCell>
                            <TableHeaderCell>Status</TableHeaderCell>
                            <TableHeaderCell>Primary IP</TableHeaderCell>
                            <TableHeaderCell>OS / Platform</TableHeaderCell>
                            <TableHeaderCell align="right">Last Seen</TableHeaderCell>
                          </tr>
                        </TableHead>
                        <TableBody>
                          {items.map((dev) => (
                            <TableRow
                              key={dev.id}
                              interactive
                              selected={selectedDevice?.id === dev.id}
                              onClick={() => setSelectedDevice(dev)}
                            >
                              <TableCell density={tableDensity}>
                                <div className="font-medium text-[var(--text-primary)]">{dev.name}</div>
                                <div className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                                  {formatShortId(dev.id)}
                                </div>
                              </TableCell>
                              <TableCell density={tableDensity}>
                                <ProvenanceBadge source={dev.source_type} />
                              </TableCell>
                              <TableCell density={tableDensity}>
                                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)]">
                                  <DeviceTypeIcon type={dev.device_type} />
                                  {dev.device_type.replace("_", " ")}
                                </span>
                              </TableCell>
                              <TableCell density={tableDensity}>
                                <StatusIndicator status={dev.status} />
                              </TableCell>
                              <TableCell density={tableDensity} mono>
                                {dev.primary_ip ?? "—"}
                              </TableCell>
                              <TableCell density={tableDensity}>
                                <span className="text-[var(--text-secondary)]">
                                  {dev.os_platform ?? "Unavailable"}
                                </span>
                              </TableCell>
                              <TableCell density={tableDensity} mono align="right">
                                {formatRelativeTime(dev.last_seen_at)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </div>

                  {/* Mobile Stacked Record Cards (< 768px — Zero Horizontal Overflow) */}
                  <ul className="space-y-2.5 md:hidden">
                    {items.map((dev) => (
                      <li key={dev.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedDevice(dev)}
                          className="w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <ProvenanceBadge source={dev.source_type} />
                            <StatusIndicator status={dev.status} />
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <DeviceTypeIcon type={dev.device_type} />
                            <span className="font-medium text-[var(--text-primary)]">{dev.name}</span>
                          </div>
                          <div className="mt-2 flex items-center justify-between font-mono-tech text-[12px] text-[var(--text-muted)]">
                            <span>IP: {dev.primary_ip ?? "—"}</span>
                            <span>{formatRelativeTime(dev.last_seen_at)}</span>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </Tabs>

      {/* Responsive 460px Right Detail Drawer / Mobile Bottom Sheet */}
      <Dialog open={Boolean(selectedDevice)} onOpenChange={(o) => !o && setSelectedDevice(null)}>
        <DrawerContent side="right">
          {selectedDevice && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <ProvenanceBadge source={selectedDevice.source_type} />
                  <StatusIndicator status={selectedDevice.status} />
                </div>
                <DialogTitle className="mt-2">{selectedDevice.name}</DialogTitle>
                <DialogDescription>
                  {selectedDevice.device_type.replace("_", " ")} ·{" "}
                  {selectedDevice.os_platform ?? "Platform pending"}
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                <Tabs defaultValue="overview">
                  <TabsList variant="underline">
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="telemetry">Telemetry</TabsTrigger>
                    <TabsTrigger value="incidents">Incidents</TabsTrigger>
                  </TabsList>

                  <TabsContent value="overview" className="space-y-3">
                    {/* Lightweight Spatial Hardware Inspection for Virtual Simulation Nodes (Milestone 5.4) */}
                    {selectedDevice.source_type === "SIMULATED_ENGINE" && (
                      <div className="overflow-hidden rounded-[var(--radius-md)] border border-[#8b5cf6]/35 bg-[#050810]">
                        <SpatialHardwareViewport
                          assetId={resolveSimHardwareAsset(selectedDevice)}
                          status={toHardwareVisualState(selectedDevice.status)}
                          label={selectedDevice.name}
                          className="h-[190px] w-full"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#080d18] px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate font-mono-tech text-[11px] text-[#c4b5fd]">
                              {selectedSimNetwork ? selectedSimNetwork.name : "Virtual Simulation Node"}
                            </div>
                            <div className="font-mono-tech text-[10px] text-[#94a3b8]">
                              {selectedSimSession
                                ? `Session ${selectedSimSession.status} · Tick ${selectedSimSession.current_tick}`
                                : "No active session on this network"}
                            </div>
                          </div>
                          {selectedSimNetworkId && (
                            <Button
                              variant="violet-action"
                              size="sm"
                              className="h-7 px-2.5 text-[11px]"
                              onClick={() => {
                                setPendingDeepLink({
                                  networkId: selectedSimNetworkId,
                                  nodeKey: selectedSimNodeKey,
                                });
                                setSelectedDevice(null);
                                navigate("/sim");
                              }}
                            >
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              Open in PhantomSim
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    <dl className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[12.5px]">
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <dt className="text-[var(--text-muted)]">Device ID</dt>
                        <dd className="flex items-center gap-1.5 font-mono-tech text-[var(--text-primary)]">
                          <span>{formatShortId(selectedDevice.id)}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(selectedDevice.id)}
                            aria-label="Copy device ID"
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                          >
                            {copiedId === selectedDevice.id ? (
                              <Check className="h-3.5 w-3.5 text-[#34d399]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <dt className="text-[var(--text-muted)]">Primary IP</dt>
                        <dd className="font-mono-tech text-[var(--text-primary)]">
                          {selectedDevice.primary_ip ?? "Unavailable"}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <dt className="text-[var(--text-muted)]">Source Type</dt>
                        <dd>
                          <Badge variant="rcode">{selectedDevice.source_type}</Badge>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <dt className="text-[var(--text-muted)]">Last Seen</dt>
                        <dd className="font-mono-tech text-[var(--text-secondary)]">
                          {formatTimestamp(selectedDevice.last_seen_at, timezone)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <dt className="text-[var(--text-muted)]">Created</dt>
                        <dd className="font-mono-tech text-[var(--text-secondary)]">
                          {formatTimestamp(selectedDevice.created_at, timezone)}
                        </dd>
                      </div>
                    </dl>
                  </TabsContent>

                  <TabsContent value="telemetry" className="space-y-3">
                    {deviceSeriesQuery.isError ? (
                      <ErrorPanel
                        title="Unable to load device telemetry"
                        message={
                          deviceSeriesQuery.error instanceof ApiError
                            ? deviceSeriesQuery.error.message
                            : "Unexpected telemetry query error."
                        }
                        onRetry={() => void deviceSeriesQuery.refetch()}
                      />
                    ) : deviceSeriesQuery.isLoading ? (
                      <Skeleton className="h-48 w-full" />
                    ) : (
                      <TelemetryChartFrame
                        title="Recent Device Latency & Gateway RTT"
                        subtitle={`${selectedDevice.source_type} · last 1h · connectNulls=false`}
                        unit="ms"
                        source={selectedDevice.source_type}
                        primaryLabel="Avg Latency"
                        secondaryLabel="Gateway RTT"
                        data={deviceChartData}
                        emptyTitle="No telemetry samples stored for this device yet"
                        emptyDescription="Historical latency, jitter, and packet-loss series appear here once the local agent streams verified batches (or virtual simulations run in Phase 5)."
                      />
                    )}
                  </TabsContent>

                  <TabsContent value="incidents">
                    <EmptyState
                      title="No linked incidents"
                      description="Diagnosed anomalies and PhantomAI root-cause investigations linked to this device will list here in Phase 6."
                    />
                  </TabsContent>
                </Tabs>
              </DialogBody>
            </>
          )}
        </DrawerContent>
      </Dialog>

      <EnrollAgentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
    </div>
  );
}
