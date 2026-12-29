import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { SYSTEM_SETTINGS_KEY, useAuthSession, useLogoutMutation } from "@/hooks/use-auth";
import { useUiStore } from "@/stores/ui-store";
import { EnrollAgentDialog } from "@/components/agents/AgentDialogs";
import { SpatialEnvironmentShell } from "@/components/spatial/SpatialEnvironmentShell";
import {
  cycleDockState,
  getSelectionEntityKey,
  hasOpenModalDialog,
  isEditableOrModalFocus,
  OVERVIEW_CAMERA_PRESETS,
  resolveCameraPresetForScope,
  type OverviewCameraPresetId,
  type OverviewDockState,
  type OverviewDockTab,
  type OverviewProvenanceFilter,
  type OverviewSelection,
} from "@/components/spatial/overview/overview-presets";
import { buildOverviewViewModel } from "@/components/spatial/overview/overview-view-model";
import { OverviewCss3DStage } from "@/components/spatial/overview/OverviewCss3DStage";
import {
  OverviewMobileSheetContent,
  OverviewPrintSummary,
  OverviewSpatialHud,
} from "@/components/spatial/overview/OverviewSpatialHud";

/**
 * Strictly lazy-loaded 3D Orbital Command Chamber scene.
 * Imported ONLY when SpatialEnvironmentShell grants WebGL ownership — zero bytes fetched
 * on /login, when WebGL is disabled, or when staticMode is active.
 */
const LazyOverviewCommandScene = React.lazy(
  () => import("@/components/spatial/overview/OverviewCommandScene"),
);

function extractApiErrorInfo(err: unknown): { message: string; requestId?: string } {
  if (err instanceof ApiError) {
    return { message: err.message, requestId: err.requestId };
  }
  return { message: "Unexpected API error while loading overview data." };
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();

  const environmentScope = useUiStore((s) => s.environmentScope);
  const setEnvironmentScope = useUiStore((s) => s.setEnvironmentScope);
  const timeWindow = useUiStore((s) => s.timeWindow);
  const setTimeWindow = useUiStore((s) => s.setTimeWindow);
  const timezone = useUiStore((s) => s.timezone);
  const demoBannerDismissed = useUiStore((s) => s.demoBannerDismissed);
  const dismissDemoQuickStrip = useUiStore((s) => s.dismissDemoQuickStrip);
  const notifications = useUiStore((s) => s.notifications);
  const polling = useUiStore((s) => s.polling);

  const isDemo = session?.session_mode === "DEMO_SANDBOX";
  const canAccessReal = Boolean(session?.permissions.can_access_real_agents) && !isDemo;
  const canEnrollAgents = Boolean(session?.permissions.can_enroll_agents) && !isDemo;

  // Viewport tracking for responsive mobile composition, short-height sheet defaults & dock ergonomics
  const [viewportDims, setViewportDims] = React.useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  }));

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      setViewportDims({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isMobileViewport = viewportDims.width < 768;
  const isShortMobileViewport = isMobileViewport && viewportDims.height < 700;

  // Spatial Chamber UI state (preserved across WebGL recovery, CSS 3D fallback & breakpoint resize)
  const [enrollOpen, setEnrollOpen] = React.useState(false);
  const [cameraPreset, setCameraPreset] = React.useState<OverviewCameraPresetId>(() =>
    resolveCameraPresetForScope(environmentScope),
  );
  const [cameraResetNonce, setCameraResetNonce] = React.useState(0);
  const [selection, setSelection] = React.useState<OverviewSelection>({ kind: "none" });
  const [hoveredEntityKey, setHoveredEntityKey] = React.useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = React.useState(false);
  const [dockState, setDockState] = React.useState<OverviewDockState>(() =>
    viewportDims.width < 1280 || viewportDims.height < 820 ? "collapsed" : "compact",
  );
  // Keep compact/tablet viewports cleanly unobstructed when resized below 820px height
  React.useEffect(() => {
    if (viewportDims.width >= 768 && (viewportDims.width < 1280 || viewportDims.height < 820)) {
      setDockState((prev) => (prev === "compact" ? "collapsed" : prev));
    }
  }, [viewportDims.width, viewportDims.height]);
  const [activeDockTab, setActiveDockTab] = React.useState<OverviewDockTab>("telemetry");
  const [provenanceFilter, setProvenanceFilter] =
    React.useState<OverviewProvenanceFilter>("all");
  const [liveAnnouncement, setLiveAnnouncement] = React.useState("");

  // Synchronize camera preset smoothly ONLY when AppShell environmentScope actually changes
  const prevScopeRef = React.useRef(environmentScope);
  React.useEffect(() => {
    if (prevScopeRef.current === environmentScope) return;
    prevScopeRef.current = environmentScope;
    if (selection.kind === "none") {
      setCameraPreset(resolveCameraPresetForScope(environmentScope));
    }
    setLiveAnnouncement(`Environment scope set to ${environmentScope}.`);
  }, [environmentScope, selection.kind]);

  // Reset invalid provenance filter if Demo Sandbox is active
  React.useEffect(() => {
    if (isDemo && provenanceFilter === "REAL_AGENT") {
      setProvenanceFilter("all");
    }
  }, [isDemo, provenanceFilter]);

  const showReal = environmentScope === "split" || environmentScope === "real";
  const showSimulated = environmentScope === "split" || environmentScope === "simulated";

  // =========================================================================
  // VERIFIED PHASE 6.3.1 READ-ONLY DATA QUERIES (ZERO BACKEND CHANGES, ADR-039)
  // Demo Sandbox strictly issues ZERO REAL_AGENT queries (DEC-003).
  // =========================================================================

  const overviewQuery = useQuery({
    queryKey: ["telemetry", "overview"],
    queryFn: api.getOverview,
    staleTime: 10_000,
  });

  const systemSettingsQuery = useQuery({
    queryKey: SYSTEM_SETTINGS_KEY,
    queryFn: api.getSystemSettings,
    staleTime: 60_000,
    retry: 1,
  });

  // REAL_AGENT queries — STRICTLY gated by `canAccessReal` (false in Demo Sandbox)
  const agentsQuery = useQuery({
    queryKey: ["agents"],
    queryFn: api.listAgents,
    enabled: canAccessReal,
    staleTime: 15_000,
  });

  const activeAgentId = React.useMemo(() => {
    const items = agentsQuery.data?.items ?? [];
    const primary =
      items.find((a) => a.status === "ONLINE") ??
      items.find((a) => a.status === "DEGRADED") ??
      items[0];
    return primary?.agent_id;
  }, [agentsQuery.data]);

  const realSeriesQuery = useQuery({
    queryKey: ["telemetry", "series", "REAL_AGENT", activeAgentId ?? "", timeWindow],
    queryFn: ({ signal }) =>
      api.getTelemetrySeries(
        {
          source_type: "REAL_AGENT",
          agent_id: activeAgentId,
          window: timeWindow,
          limit: 60,
        },
        signal,
      ),
    enabled: canAccessReal && showReal,
    staleTime: 10_000,
  });

  const realDevicesQuery = useQuery({
    queryKey: ["devices", "REAL_AGENT", "overview"],
    queryFn: () => api.listDevices({ source_type: "REAL_AGENT" }),
    enabled: canAccessReal,
    staleTime: 15_000,
  });

  const realAnomaliesQuery = useQuery({
    queryKey: ["diagnostics", "anomalies", "REAL_AGENT", "overview"],
    queryFn: () => api.listAnomalies({ source_type: "REAL_AGENT", limit: 25 }),
    enabled: canAccessReal,
    staleTime: 10_000,
  });

  const realIncidentsQuery = useQuery({
    queryKey: ["diagnostics", "incidents", "REAL_AGENT", "overview"],
    queryFn: () => api.listIncidents({ source_type: "REAL_AGENT", limit: 10 }),
    enabled: canAccessReal,
    staleTime: 10_000,
  });

  // SIMULATED_ENGINE queries (strictly read-only; NEVER calls getSimSessionState on passive mount)
  const simSeriesQuery = useQuery({
    queryKey: ["telemetry", "series", "SIMULATED_ENGINE", timeWindow],
    queryFn: ({ signal }) =>
      api.getTelemetrySeries(
        { source_type: "SIMULATED_ENGINE", window: timeWindow, limit: 60 },
        signal,
      ),
    enabled: showSimulated,
    staleTime: 10_000,
  });

  const simDevicesQuery = useQuery({
    queryKey: ["devices", "SIMULATED_ENGINE", "overview"],
    queryFn: () => api.listDevices({ source_type: "SIMULATED_ENGINE" }),
    staleTime: 15_000,
  });

  const simNetworksQuery = useQuery({
    queryKey: ["sim", "networks", "overview"],
    queryFn: () => api.listSimNetworks({ limit: 50, offset: 0 }),
    staleTime: 15_000,
  });

  const simSessionsQuery = useQuery({
    queryKey: ["sim", "sessions", "overview"],
    queryFn: () => api.listSimSessions({ limit: 20, offset: 0 }),
    staleTime: 10_000,
  });

  const activeNetworkId = React.useMemo(() => {
    const sessions = simSessionsQuery.data?.items ?? [];
    const activeSession =
      sessions.find((s) => s.status === "RUNNING") ??
      sessions.find((s) => s.status === "PAUSED") ??
      sessions[0];
    return activeSession?.network_id ?? simNetworksQuery.data?.items?.[0]?.id ?? null;
  }, [simSessionsQuery.data, simNetworksQuery.data]);

  const simNetworkDetailQuery = useQuery({
    queryKey: ["sim", "network", activeNetworkId],
    queryFn: () => api.getSimNetwork(activeNetworkId!),
    enabled: Boolean(activeNetworkId),
    staleTime: 30_000,
  });

  const simAnomaliesQuery = useQuery({
    queryKey: ["diagnostics", "anomalies", "SIMULATED_ENGINE", "overview"],
    queryFn: () => api.listAnomalies({ source_type: "SIMULATED_ENGINE", limit: 25 }),
    staleTime: 10_000,
  });

  const simIncidentsQuery = useQuery({
    queryKey: ["diagnostics", "incidents", "SIMULATED_ENGINE", "overview"],
    queryFn: () => api.listIncidents({ source_type: "SIMULATED_ENGINE", limit: 10 }),
    staleTime: 10_000,
  });

  // On-demand IncidentDetailResponse query — ONLY fetched on explicit incident selection
  const selectedIncidentId = selection.kind === "incident" ? selection.incidentId : null;
  const selectedIncidentAllowed =
    selection.kind === "incident" &&
    (selection.source === "SIMULATED_ENGINE" || canAccessReal);

  const selectedIncidentDetailQuery = useQuery({
    queryKey: ["diagnostics", "incident-detail", selectedIncidentId],
    queryFn: () => api.getIncidentDetail(selectedIncidentId!),
    enabled: Boolean(selectedIncidentId) && selectedIncidentAllowed,
    staleTime: 15_000,
  });

  // Pure provenance-isolated view model (Stage A)
  const viewModel = React.useMemo(
    () =>
      buildOverviewViewModel({
        isDemo,
        canAccessReal,
        isMobileViewport,
        overview: overviewQuery.data,
        realSeries: realSeriesQuery.data?.items ?? [],
        simSeries: simSeriesQuery.data?.items ?? [],
        agents: agentsQuery.data?.items ?? [],
        realDevices: realDevicesQuery.data?.items ?? [],
        simDevices: simDevicesQuery.data?.items ?? [],
        simNetworks: simNetworksQuery.data?.items ?? [],
        simNetworkDetail: simNetworkDetailQuery.data,
        simSessions: simSessionsQuery.data?.items ?? [],
        realAnomalies: realAnomaliesQuery.data?.items ?? [],
        simAnomalies: simAnomaliesQuery.data?.items ?? [],
        realIncidents: realIncidentsQuery.data?.items ?? [],
        simIncidents: simIncidentsQuery.data?.items ?? [],
        selectedIncidentDetail: selectedIncidentDetailQuery.data,
        systemSettings: systemSettingsQuery.data,
        polling,
        notifications,
      }),
    [
      isDemo,
      canAccessReal,
      isMobileViewport,
      overviewQuery.data,
      realSeriesQuery.data,
      simSeriesQuery.data,
      agentsQuery.data,
      realDevicesQuery.data,
      simDevicesQuery.data,
      simNetworksQuery.data,
      simNetworkDetailQuery.data,
      simSessionsQuery.data,
      realAnomaliesQuery.data,
      simAnomaliesQuery.data,
      realIncidentsQuery.data,
      simIncidentsQuery.data,
      selectedIncidentDetailQuery.data,
      systemSettingsQuery.data,
      polling,
      notifications,
    ],
  );

  // Selection, camera preset, and distinct Reset View handlers
  const handleSelectEntity = React.useCallback(
    (next: OverviewSelection) => {
      setSelection(next);
      if (next.kind === "none") {
        setInspectorOpen(false);
        setCameraPreset(resolveCameraPresetForScope(environmentScope));
        setLiveAnnouncement("Selection cleared. Returned to chamber overview.");
        return;
      }
      setInspectorOpen(true);
      if (next.kind === "subsystem") {
        setCameraPreset("system_core");
        setLiveAnnouncement(`Inspecting ${next.subsystem} runtime subsystem (CAM-04).`);
      } else {
        setCameraPreset("entity_focus");
        setLiveAnnouncement(
          next.kind === "incident"
            ? `Focused on ${next.source} incident (CAM-05).`
            : `Focused on spatial entity ${getSelectionEntityKey(next) ?? ""} (CAM-05).`,
        );
      }
    },
    [environmentScope],
  );

  const handleSelectCameraPreset = React.useCallback((preset: OverviewCameraPresetId) => {
    setCameraPreset(preset);
    setCameraResetNonce((n) => n + 1);
    const meta = OVERVIEW_CAMERA_PRESETS[preset];
    setLiveAnnouncement(`Camera preset ${meta.code}: ${meta.label}.`);
  }, []);

  const handleResetCurrentCameraView = React.useCallback(() => {
    // Distinct from key `1` (CAM-01): re-centers the CURRENTLY active preset (CAM-01..05)
    setCameraResetNonce((n) => n + 1);
    const meta = OVERVIEW_CAMERA_PRESETS[cameraPreset];
    setLiveAnnouncement(`Reset camera view to ${meta.code}: ${meta.label}.`);
  }, [cameraPreset]);

  const handleToggleInspector = React.useCallback(() => {
    if (inspectorOpen) {
      setInspectorOpen(false);
      setLiveAnnouncement("Spatial inspector closed.");
      return;
    }
    if (selection.kind === "none") {
      const first = viewModel.rosterEntities[0];
      if (first) {
        handleSelectEntity(first.selection);
        return;
      }
    }
    setInspectorOpen(true);
    setLiveAnnouncement("Spatial inspector opened.");
  }, [inspectorOpen, selection.kind, viewModel.rosterEntities, handleSelectEntity]);

  const handleStepEntity = React.useCallback(
    (direction: -1 | 1) => {
      const list = viewModel.rosterEntities;
      if (list.length === 0) return;
      const currentKey = getSelectionEntityKey(selection);
      const currentIdx = currentKey
        ? list.findIndex((item) => item.entityKey === currentKey)
        : -1;
      const nextIdx =
        currentIdx === -1
          ? direction > 0
            ? 0
            : list.length - 1
          : (currentIdx + direction + list.length) % list.length;
      handleSelectEntity(list[nextIdx].selection);
    },
    [viewModel.rosterEntities, selection, handleSelectEntity],
  );

  // Unified WCAG 2.2 keyboard shortcuts with strict input-focus, modifier & modal exclusions
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Defer to any open modal dialog (EnrollAgentDialog, nav drawer, expanded Bottom Sheet)
        if (hasOpenModalDialog()) {
          return;
        }
        if (selection.kind !== "none" || inspectorOpen) {
          e.preventDefault();
          handleSelectEntity({ kind: "none" });
        }
        return;
      }

      if (isEditableOrModalFocus(e)) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "1") {
        e.preventDefault();
        handleSelectCameraPreset("chamber");
      } else if (key === "2") {
        e.preventDefault();
        handleSelectCameraPreset("real_wing");
      } else if (key === "3") {
        e.preventDefault();
        handleSelectCameraPreset("sim_wing");
      } else if (key === "4") {
        e.preventDefault();
        handleSelectCameraPreset("system_core");
      } else if (key === "r") {
        e.preventDefault();
        handleResetCurrentCameraView();
      } else if (key === "i") {
        e.preventDefault();
        handleToggleInspector();
      } else if (key === "d") {
        e.preventDefault();
        setDockState((prev) => cycleDockState(prev));
      } else if (e.key === "[") {
        e.preventDefault();
        handleStepEntity(-1);
      } else if (e.key === "]") {
        e.preventDefault();
        handleStepEntity(1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selection.kind,
    inspectorOpen,
    handleSelectEntity,
    handleSelectCameraPreset,
    handleResetCurrentCameraView,
    handleToggleInspector,
    handleStepEntity,
  ]);

  const handleSwitchToOperator = React.useCallback(async () => {
    await logoutMutation.mutateAsync();
    navigate("/login", { replace: true });
  }, [logoutMutation, navigate]);

  // Partial diagnostics error surface (never blanks out the 3D Orbital Command Chamber)
  const diagnosticsFailure =
    (canAccessReal && realIncidentsQuery.isError ? realIncidentsQuery.error : null) ??
    (canAccessReal && realAnomaliesQuery.isError ? realAnomaliesQuery.error : null) ??
    (simIncidentsQuery.isError ? simIncidentsQuery.error : null) ??
    (simAnomaliesQuery.isError ? simAnomaliesQuery.error : null);

  const overviewError = overviewQuery.isError ? extractApiErrorInfo(overviewQuery.error) : null;
  const diagnosticsError = diagnosticsFailure ? extractApiErrorInfo(diagnosticsFailure) : null;

  const handleRetryDiagnostics = React.useCallback(() => {
    if (canAccessReal) {
      void realAnomaliesQuery.refetch();
      void realIncidentsQuery.refetch();
    }
    void simAnomaliesQuery.refetch();
    void simIncidentsQuery.refetch();
  }, [
    canAccessReal,
    realAnomaliesQuery,
    realIncidentsQuery,
    simAnomaliesQuery,
    simIncidentsQuery,
  ]);

  // Exact reconciled height budget above AppShell chrome & mobile bottom quick-nav bar (NP-M642-04 §4.2)
  const containerHeightClass = isDemo
    ? "h-[calc(100dvh-56px-32px-56px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:h-[calc(100dvh-56px-32px)] lg:h-[calc(100dvh-52px-32px)]"
    : "h-[calc(100dvh-56px-56px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:h-[calc(100dvh-56px)] lg:h-[calc(100dvh-52px)]";

  return (
    <>
      <div
        data-testid="overview-command-chamber"
        className={cn(
          "no-print -mx-4 -mt-5 -mb-20 sm:-mx-6 md:-mb-8",
          "relative w-[calc(100%+2rem)] sm:w-[calc(100%+3rem)] overflow-hidden",
          containerHeightClass,
          "min-h-[360px] md:min-h-[540px]",
        )}
      >
        <SpatialEnvironmentShell
          environmentId="overview-command-chamber"
          environmentTitle="Orbital Command Chamber"
          desiredFrameloop="demand"
          fallbackAssetId="NP-3D-GW-01"
          fallbackStatus={
            viewModel.isDemo
              ? "DEGRADED"
              : viewModel.real.activeAgent?.status ?? "NO_ACTIVE_AGENT"
          }
          fallbackLabel="Twin-Wing Meridian Architecture"
          fallbackContent={
            <OverviewCss3DStage
              viewModel={viewModel}
              selection={selection}
              onSelect={handleSelectEntity}
            />
          }
          renderScene={(shellProps) => (
            <React.Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="flex h-full w-full items-center justify-center bg-[#060911] font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#7c8fa9]"
                >
                  Loading Orbital Command Chamber…
                </div>
              }
            >
              <LazyOverviewCommandScene
                shell={shellProps}
                viewModel={viewModel}
                environmentScope={environmentScope}
                cameraPreset={cameraPreset}
                cameraResetNonce={cameraResetNonce}
                selection={selection}
                hoveredEntityKey={hoveredEntityKey}
                onSelect={handleSelectEntity}
                onHoverChange={setHoveredEntityKey}
              />
            </React.Suspense>
          )}
          overlay={
            <OverviewSpatialHud
              viewModel={viewModel}
              isLoading={overviewQuery.isLoading}
              overviewError={overviewError}
              diagnosticsError={diagnosticsError}
              onRetryOverview={() => void overviewQuery.refetch()}
              onRetryDiagnostics={handleRetryDiagnostics}
              environmentScope={environmentScope}
              onScopeChange={(scope) => setEnvironmentScope(scope, true)}
              timeWindow={timeWindow}
              onTimeWindowChange={setTimeWindow}
              timezone={timezone}
              cameraPreset={cameraPreset}
              onSelectCameraPreset={handleSelectCameraPreset}
              onResetCameraView={handleResetCurrentCameraView}
              selection={selection}
              onSelect={handleSelectEntity}
              inspectorOpen={inspectorOpen}
              onToggleInspector={handleToggleInspector}
              dockState={dockState}
              onDockStateChange={setDockState}
              activeDockTab={activeDockTab}
              onDockTabChange={setActiveDockTab}
              provenanceFilter={provenanceFilter}
              onProvenanceFilterChange={setProvenanceFilter}
              selectedIncidentDetailLoading={selectedIncidentDetailQuery.isFetching}
              selectedIncidentDetail={selectedIncidentDetailQuery.data ?? null}
              canEnrollAgents={canEnrollAgents}
              onOpenEnrollAgent={() => setEnrollOpen(true)}
              onSwitchToOperator={() => void handleSwitchToOperator()}
              demoBannerDismissed={demoBannerDismissed}
              onDismissDemoBanner={dismissDemoQuickStrip}
              liveAnnouncement={liveAnnouncement}
              isMobileViewport={isMobileViewport}
            />
          }
          mobileSheet={{
            title: "Command Chamber Analytics",
            subtitle:
              environmentScope === "real"
                ? `REAL_AGENT · ${viewModel.real.status}`
                : `SIMULATED_ENGINE · ${viewModel.simulated.status}`,
            defaultSnap: isShortMobileViewport ? "peek" : "half",
            content: (
              <OverviewMobileSheetContent
                viewModel={viewModel}
                environmentScope={environmentScope}
                timeWindow={timeWindow}
                activeTab={activeDockTab}
                onTabChange={setActiveDockTab}
                provenanceFilter={provenanceFilter}
                onProvenanceFilterChange={setProvenanceFilter}
                selection={selection}
                onSelect={handleSelectEntity}
                selectedIncidentDetailLoading={selectedIncidentDetailQuery.isFetching}
                selectedIncidentDetail={selectedIncidentDetailQuery.data ?? null}
                diagnosticsError={diagnosticsError}
                onRetryDiagnostics={handleRetryDiagnostics}
                canEnrollAgents={canEnrollAgents}
                onOpenEnrollAgent={() => setEnrollOpen(true)}
                onSwitchToOperator={() => void handleSwitchToOperator()}
              />
            ),
          }}
        />
      </div>

      {/* Light-mode Print Summary (UX-DEC-03) */}
      <OverviewPrintSummary viewModel={viewModel} />

      <EnrollAgentDialog open={enrollOpen} onOpenChange={setEnrollOpen} />
    </>
  );
}
