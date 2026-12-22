import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Network, SlidersHorizontal } from "lucide-react";
import { FloatingTelemetryPanel } from "@/components/phantomsim/FloatingTelemetryPanel";
import { NetworkDeviceSelector } from "@/components/phantomsim/NetworkDeviceSelector";
import { NetworkScenarioGallery } from "@/components/phantomsim/NetworkScenarioGallery";
import { SimulationControlDeck } from "@/components/phantomsim/SimulationControlDeck";
import { SpatialCommandBar } from "@/components/phantomsim/SpatialCommandBar";
import { SpatialConnectionLegend } from "@/components/phantomsim/SpatialConnectionLegend";
import { SpatialInspector } from "@/components/phantomsim/SpatialInspector";
import { SpatialTelemetryTimeline } from "@/components/phantomsim/SpatialTelemetryTimeline";
import { TopologyEditControls } from "@/components/phantomsim/TopologyEditControls";
import { HardwareStage, SpatialPanel } from "@/components/spatial/primitives";
import { NetworkTelemetryOverlay } from "@/components/spatial/phantomsim/NetworkTelemetryOverlay";
import { SpatialNetworkCanvas } from "@/components/spatial/phantomsim/SpatialNetworkCanvas";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorPanel } from "@/components/ui/state-panels";
import { useAuthSession } from "@/hooks/use-auth";
import { api } from "@/lib/api-client";
import type {
  FaultInjectRequest,
  NetworkCreateRequest,
  SessionStateResponse,
  SessionSummaryResponse,
  SimControlAction,
} from "@/lib/types";
import { ApiError } from "@/lib/api-client";
import { usePhantomSimStore } from "@/stores/phantomsim-store";

/**
 * Deterministically pick the single authoritative active session (RUNNING > PAUSED,
 * then most recent `last_activity_at`, then `session_id` tie-breaker).
 * If `preferredNetworkId` is provided (e.g. deep-link), match that network first.
 */
export function selectAuthoritativeActiveSession(
  sessions: SessionSummaryResponse[],
  preferredNetworkId?: string | null,
): SessionSummaryResponse | null {
  const eligible = sessions.filter(
    (s) => s.status === "RUNNING" || s.status === "PAUSED",
  );
  if (eligible.length === 0) return null;

  const sortDeterministic = (list: SessionSummaryResponse[]) =>
    [...list].sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === "RUNNING" ? -1 : 1;
      }
      const timeDiff =
        Date.parse(b.last_activity_at) - Date.parse(a.last_activity_at);
      if (Number.isFinite(timeDiff) && timeDiff !== 0) {
        return timeDiff;
      }
      return a.session_id.localeCompare(b.session_id);
    });

  if (preferredNetworkId) {
    const matchingNetwork = eligible.filter(
      (s) => s.network_id === preferredNetworkId,
    );
    if (matchingNetwork.length > 0) {
      return sortDeterministic(matchingNetwork)[0];
    }
  }

  return sortDeterministic(eligible)[0];
}

export function PhantomSimPage() {
  const queryClient = useQueryClient();
  const { data: authSession } = useAuthSession();
  const isDemoSandbox = authSession?.session_mode === "DEMO_SANDBOX";

  const {
    selectedNetworkId,
    activeSessionId,
    selectedEntity,
    hoveredEntityKey,
    cameraPreset,
    cameraResetNonce,
    cameraFitNonce,
    viewMode,
    mobileSheetOpen,
    opaqueFaultHandles,
    editMode,
    draftNetwork,
    draftDirty,
    draggingNodeKey,
    showCoreLabelsOnly,
    pendingDeepLink,
    setSelectedNetworkId,
    setActiveSessionId,
    selectNode,
    selectLink,
    clearSelection,
    setHoveredEntityKey,
    setCameraPreset,
    triggerCameraReset,
    triggerCameraFit,
    setViewMode,
    setMobileSheetOpen,
    addOpaqueFaultHandle,
    removeOpaqueFaultHandle,
    clearSessionFaultHandles,
    enterEditMode,
    exitEditMode,
    resetDraftToOriginal,
    setDraggingNodeKey,
    setShowCoreLabelsOnly,
    setPendingDeepLink,
    repositionDraftNode,
    nudgeDraftNode,
    addDraftNode,
    updateDraftNode,
    removeDraftNode,
    addDraftLink,
    updateDraftLink,
    removeDraftLink,
  } = usePhantomSimStore();

  const [galleryOpen, setGalleryOpen] = React.useState(false);
  const [inspectorOpen, setInspectorOpen] = React.useState(true);
  const [renderEngine, setRenderEngine] = React.useState<"3d" | "2d" | "static">("3d");
  const [actionError, setActionError] = React.useState<string | null>(null);
  const restoredSessionOnMountRef = React.useRef(false);

  // Detect viewport >= 768px so mobile NEVER even mounts SpatialNetworkCanvas / Three.js
  const [isDesktopViewport, setIsDesktopViewport] = React.useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : false,
  );
  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    setIsDesktopViewport(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // 1. Fetch curated presets + user/sandbox custom networks
  const networksQuery = useQuery({
    queryKey: ["sim", "networks"],
    queryFn: () => api.listSimNetworks({ limit: 50, offset: 0 }),
  });

  const networks = networksQuery.data?.items ?? [];

  // 1b. Authoritative active-session discovery on mount (P55-F03):
  // Always query backend for current actor's RUNNING/PAUSED sessions so browser
  // refreshes reattach cleanly without trusting stale client state or creating duplicates.
  const activeSessionsQuery = useQuery({
    queryKey: ["sim", "sessions", "active-restore"],
    queryFn: () => api.listSimSessions({ limit: 20, offset: 0 }),
    staleTime: 0,
    refetchOnMount: "always",
    retry: false,
  });

  React.useEffect(() => {
    if (restoredSessionOnMountRef.current) return;
    if (activeSessionsQuery.isPending) return;
    restoredSessionOnMountRef.current = true;

    if (activeSessionsQuery.isError) {
      // Do not block the workspace or fabricate a session if backend is unavailable.
      return;
    }

    const sessions = activeSessionsQuery.data?.items ?? [];
    const preferredNetId = pendingDeepLink?.networkId ?? selectedNetworkId;

    // If an activeSessionId is already in store, verify it is still active on the backend
    if (activeSessionId) {
      const stillActive = sessions.find(
        (s) =>
          s.session_id === activeSessionId &&
          (s.status === "RUNNING" || s.status === "PAUSED"),
      );
      if (stillActive) {
        if (selectedNetworkId !== stillActive.network_id) {
          setSelectedNetworkId(stillActive.network_id);
        }
        return;
      }
      // Stale client session ID is no longer active on backend — clear before reattaching
      setActiveSessionId(null);
    }

    const authoritative = selectAuthoritativeActiveSession(sessions, preferredNetId);
    if (authoritative) {
      // If a deep-link targets a different network, honor the deep-link's network choice
      if (pendingDeepLink && pendingDeepLink.networkId !== authoritative.network_id) {
        return;
      }
      setSelectedNetworkId(authoritative.network_id);
      setActiveSessionId(authoritative.session_id);
    }
  }, [
    activeSessionsQuery.isPending,
    activeSessionsQuery.isError,
    activeSessionsQuery.data,
    activeSessionId,
    selectedNetworkId,
    pendingDeepLink,
    setActiveSessionId,
    setSelectedNetworkId,
  ]);

  // Auto-select first preset once loaded if none selected (only AFTER mount session discovery
  // finishes, and checking live store state so we never overwrite a restored session's network)
  React.useEffect(() => {
    if (activeSessionsQuery.isPending) return;
    const currentSelected = usePhantomSimStore.getState().selectedNetworkId;
    if (!currentSelected && networks.length > 0) {
      setSelectedNetworkId(networks[0].id);
    }
  }, [activeSessionsQuery.isPending, networks, selectedNetworkId, setSelectedNetworkId]);

  // 2. Fetch full selected topology detail (nodes, links, hardware profiles)
  const networkDetailQuery = useQuery({
    queryKey: ["sim", "network", selectedNetworkId],
    queryFn: () => api.getSimNetwork(selectedNetworkId!),
    enabled: Boolean(selectedNetworkId),
  });
  const network = networkDetailQuery.data ?? null;

  // 3. Fetch active session state (HTTP polling every 2s while RUNNING; stops when PAUSED/STOPPED)
  const sessionStateQuery = useQuery({
    queryKey: ["sim", "session", activeSessionId],
    queryFn: () => api.getSimSessionState(activeSessionId!),
    enabled: Boolean(activeSessionId),
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
        return false;
      }
      return failureCount < 1;
    },
    refetchInterval: (query) => {
      const data = query.state.data as SessionStateResponse | undefined;
      return data?.status === "RUNNING" ? 2000 : false;
    },
  });

  // Handle expired / inaccessible session gracefully (clear stale handle without crashing)
  React.useEffect(() => {
    if (!activeSessionId || !sessionStateQuery.isError) return;
    const err = sessionStateQuery.error;
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
      clearSessionFaultHandles(activeSessionId);
      setActiveSessionId(null);
      setActionError(
        err.status === 403
          ? "Previously attached simulation session is no longer accessible for this account."
          : "Previously attached simulation session expired or was removed.",
      );
    }
  }, [activeSessionId, sessionStateQuery.isError, sessionStateQuery.error, clearSessionFaultHandles, setActiveSessionId]);

  const sessionState =
    sessionStateQuery.data && sessionStateQuery.data.network_id === selectedNetworkId
      ? sessionStateQuery.data
      : null;

  // 4. Fetch persisted observable telemetry series for active session
  const telemetryQuery = useQuery({
    queryKey: ["sim", "telemetry", sessionState?.session_id, sessionState?.current_tick],
    queryFn: () =>
      api.getSimSessionTelemetry(sessionState!.session_id, {
        limit: 240,
        offset: 0,
      }),
    enabled: Boolean(sessionState?.session_id),
  });

  // 5. Mutations (never fabricate optimistic acceptance — always update from backend response)
  const createSessionMutation = useMutation({
    mutationFn: () =>
      api.createSimSession({
        network_id: selectedNetworkId!,
        prng_seed: network?.default_seed ?? 42,
        tick_interval_ms: 1000,
        speed_multiplier: 1,
        auto_start: true,
      }),
    onSuccess: (created) => {
      setActionError(null);
      setActiveSessionId(created.session_id);
      queryClient.setQueryData(["sim", "session", created.session_id], created);
      void queryClient.invalidateQueries({ queryKey: ["sim", "telemetry"] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to create simulation session.");
    },
  });

  const controlMutation = useMutation({
    mutationFn: (payload: { action?: SimControlAction; speed_multiplier?: 1 | 2 | 5 }) =>
      api.controlSimSession(sessionState!.session_id, payload),
    onSuccess: (updated, vars) => {
      setActionError(null);
      if (vars.action === "RESET" || vars.action === "STOP") {
        clearSessionFaultHandles(updated.session_id);
      }
      queryClient.setQueryData(["sim", "session", updated.session_id], updated);
      void queryClient.invalidateQueries({ queryKey: ["sim", "telemetry"] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Simulation control request failed.");
    },
  });

  const cloneMutation = useMutation({
    mutationFn: ({ networkId, name }: { networkId: string; name?: string }) =>
      api.cloneSimNetwork(networkId, name ? { name } : {}),
    onSuccess: (cloned) => {
      setActionError(null);
      setActiveSessionId(null);
      setSelectedNetworkId(cloned.id);
      void queryClient.invalidateQueries({ queryKey: ["sim", "networks"] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to clone network.");
    },
  });

  const deleteNetworkMutation = useMutation({
    mutationFn: (networkId: string) => api.deleteSimNetwork(networkId),
    onSuccess: (_data, deletedId) => {
      setActionError(null);
      if (selectedNetworkId === deletedId) {
        setSelectedNetworkId(null);
        setActiveSessionId(null);
      }
      void queryClient.invalidateQueries({ queryKey: ["sim", "networks"] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to delete network.");
    },
  });

  const createCustomNetwork = async (payload: NetworkCreateRequest) => {
    const created = await api.createSimNetwork(payload);
    setActionError(null);
    setActiveSessionId(null);
    setSelectedNetworkId(created.id);
    await queryClient.invalidateQueries({ queryKey: ["sim", "networks"] });
  };

  const handleInjectFault = async (payload: FaultInjectRequest, targetLabel: string) => {
    if (!sessionState) return;
    const receipt = await api.injectSimFault(sessionState.session_id, payload);
    addOpaqueFaultHandle({
      faultHandleId: receipt.fault_handle_id,
      sessionId: receipt.session_id,
      targetLabel,
      injectedAtTick: receipt.injected_at_tick,
    });
    await queryClient.invalidateQueries({ queryKey: ["sim", "session", sessionState.session_id] });
  };

  const handleClearFault = async (faultHandleId: string) => {
    if (!sessionState) return;
    await api.clearSimFault(sessionState.session_id, faultHandleId);
    removeOpaqueFaultHandle(sessionState.session_id, faultHandleId);
    await queryClient.invalidateQueries({ queryKey: ["sim", "session", sessionState.session_id] });
  };

  const handleUpdateNodeConfig = async (
    nodeKey: string,
    patch: { label: string; ip_label: string; base_latency_ms: number },
  ) => {
    if (!network || network.is_preset) return;
    const updated = await api.updateSimNetwork(network.id, {
      name: network.name,
      description: network.description,
      default_seed: network.default_seed,
      canvas_viewport: network.canvas_viewport,
      nodes: network.nodes.map((n) => ({
        node_key: n.node_key,
        label: n.node_key === nodeKey ? patch.label : n.label,
        node_type: n.node_type,
        ip_label: n.node_key === nodeKey ? patch.ip_label : n.ip_label,
        pos_x: n.pos_x,
        pos_y: n.pos_y,
        base_latency_ms: n.node_key === nodeKey ? patch.base_latency_ms : n.base_latency_ms,
        capacity_mbps: n.capacity_mbps,
        dns_node_key: n.dns_node_key,
        target_server_keys: n.target_server_keys,
        traffic_demand_mbps: n.traffic_demand_mbps,
        is_gateway: n.is_gateway,
        default_rcode: n.default_rcode,
        config: n.config,
      })),
      links: network.links.map((l) => ({
        link_key: l.link_key,
        source_node_key: l.source_node_key,
        target_node_key: l.target_node_key,
        bandwidth_mbps: l.bandwidth_mbps,
        base_latency_ms: l.base_latency_ms,
        base_jitter_ms: l.base_jitter_ms,
        base_packet_loss_pct: l.base_packet_loss_pct,
        initial_state: l.initial_state,
      })),
    });
    queryClient.setQueryData(["sim", "network", network.id], updated);
  };

  // Consume deep-link from Device Center -> PhantomSim (Milestone 5.4)
  React.useEffect(() => {
    if (!pendingDeepLink) return;
    if (selectedNetworkId !== pendingDeepLink.networkId) {
      setActiveSessionId(null);
      setSelectedNetworkId(pendingDeepLink.networkId);
      return;
    }
    if (network && network.id === pendingDeepLink.networkId) {
      if (pendingDeepLink.nodeKey) {
        const target = network.nodes.find((n) => n.node_key === pendingDeepLink.nodeKey);
        if (target) {
          selectNode(target.id, target.node_key, true);
        }
      }
      setPendingDeepLink(null);
    }
  }, [pendingDeepLink, selectedNetworkId, network, setActiveSessionId, setSelectedNetworkId, selectNode, setPendingDeepLink]);

  // Keyboard Arrow-Key Nudging in Edit Mode (Milestone 5.4 Accessibility)
  React.useEffect(() => {
    if (!editMode || selectedEntity?.kind !== "node") return;
    const nodeKey = selectedEntity.nodeKey;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const step = e.shiftKey ? 1.5 : 0.75;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        nudgeDraftNode(nodeKey, -step, 0);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        nudgeDraftNode(nodeKey, step, 0);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        nudgeDraftNode(nodeKey, 0, -step);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        nudgeDraftNode(nodeKey, 0, step);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editMode, selectedEntity, nudgeDraftNode]);

  const saveDraftMutation = useMutation({
    mutationFn: () => {
      if (!draftNetwork || draftNetwork.is_preset) {
        throw new Error("Presets are read-only; clone before editing.");
      }
      return api.updateSimNetwork(draftNetwork.id, {
        name: draftNetwork.name,
        description: draftNetwork.description,
        default_seed: draftNetwork.default_seed,
        canvas_viewport: { ...draftNetwork.canvas_viewport, spatial_layout_v1: true },
        nodes: draftNetwork.nodes.map((n) => ({
          node_key: n.node_key,
          label: n.label,
          node_type: n.node_type,
          ip_label: n.ip_label,
          pos_x: n.pos_x,
          pos_y: n.pos_y,
          base_latency_ms: n.base_latency_ms,
          capacity_mbps: n.capacity_mbps,
          dns_node_key: n.dns_node_key,
          target_server_keys: n.target_server_keys,
          traffic_demand_mbps: n.traffic_demand_mbps,
          is_gateway: n.is_gateway,
          default_rcode: n.default_rcode,
          config: { ...n.config, hardware_profile: n.hardware_profile },
        })),
        links: draftNetwork.links.map((l) => ({
          link_key: l.link_key,
          source_node_key: l.source_node_key,
          target_node_key: l.target_node_key,
          bandwidth_mbps: l.bandwidth_mbps,
          base_latency_ms: l.base_latency_ms,
          base_jitter_ms: l.base_jitter_ms,
          base_packet_loss_pct: l.base_packet_loss_pct,
          initial_state: l.initial_state,
        })),
      });
    },
    onSuccess: (saved) => {
      setActionError(null);
      queryClient.setQueryData(["sim", "network", saved.id], saved);
      exitEditMode();
      void queryClient.invalidateQueries({ queryKey: ["sim", "networks"] });
      void queryClient.invalidateQueries({ queryKey: ["devices", "SIMULATED_ENGINE"] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to save topology changes.");
    },
  });

  const activeNetwork = editMode && draftNetwork ? draftNetwork : network;

  const isAnyBusy =
    createSessionMutation.isPending ||
    controlMutation.isPending ||
    cloneMutation.isPending ||
    deleteNetworkMutation.isPending ||
    saveDraftMutation.isPending;

  const currentHandles = sessionState ? (opaqueFaultHandles[sessionState.session_id] ?? []) : [];
  const selectedNodeKey = selectedEntity?.kind === "node" ? selectedEntity.nodeKey : null;

  return (
    <div className="space-y-4">
      {/* 1. Spatial Command Bar */}
      <SpatialCommandBar
        networks={networks}
        selectedNetworkId={selectedNetworkId}
        sessionState={sessionState}
        isDemoSandbox={isDemoSandbox}
        isCloning={cloneMutation.isPending}
        onSelectNetwork={(id) => {
          setActionError(null);
          setActiveSessionId(null);
          setSelectedNetworkId(id);
        }}
        onCloneSelected={() => {
          if (selectedNetworkId && network) {
            cloneMutation.mutate({ networkId: selectedNetworkId, name: `${network.name} (Copy)` });
          }
        }}
        onOpenScenarioGallery={() => setGalleryOpen(true)}
      />

      {/* 2. Backend-Authoritative Simulation Control Deck */}
      <SimulationControlDeck
        network={network}
        sessionState={sessionState}
        isBusy={isAnyBusy}
        apiError={
          actionError ??
          (networksQuery.error instanceof Error ? networksQuery.error.message : null) ??
          (sessionStateQuery.error instanceof Error ? sessionStateQuery.error.message : null)
        }
        onCreateSession={() => createSessionMutation.mutate()}
        onControl={(action) => controlMutation.mutate({ action })}
        onSpeedChange={(speed) => controlMutation.mutate({ speed_multiplier: speed })}
      />

      {/* 2B. Custom Spatial Topology Editing Strip (Milestone 5.4) */}
      {activeNetwork && (
        <TopologyEditControls
          network={activeNetwork}
          editMode={editMode}
          draftDirty={draftDirty}
          sessionRunning={sessionState?.status === "RUNNING"}
          isSaving={saveDraftMutation.isPending}
          saveError={saveDraftMutation.error instanceof Error ? saveDraftMutation.error.message : null}
          onEnterEditMode={() => {
            if (network) enterEditMode(network);
          }}
          onCancelEditMode={exitEditMode}
          onResetLayout={() => {
            if (network) resetDraftToOriginal(network);
          }}
          onSaveDraft={() => saveDraftMutation.mutate()}
          onClonePreset={() => {
            if (selectedNetworkId && network) {
              cloneMutation.mutate({ networkId: selectedNetworkId, name: `${network.name} (Copy)` });
            }
          }}
          onAddNode={addDraftNode}
          onAddLink={addDraftLink}
        />
      )}

      {/* Error or Empty Loading States */}
      {networksQuery.isError ? (
        <ErrorPanel
          title="Unable to load PhantomSim scenarios"
          message={
            networksQuery.error instanceof Error
              ? networksQuery.error.message
              : "Check backend connectivity and try again."
          }
          onRetry={() => void networksQuery.refetch()}
        />
      ) : !activeNetwork ? (
        <SpatialPanel provenance="simulated" className="p-8">
          <EmptyState
            icon={Network}
            title={
              networksQuery.isLoading || networkDetailQuery.isLoading
                ? "Loading simulated topology…"
                : "No simulated network selected"
            }
            description="Select a curated benchmark scenario or create a custom topology to launch the 3D Spatial Network Workbench."
          />
        </SpatialPanel>
      ) : (
        <>
          {/* 3A. DESKTOP & TABLET (>= 768px): 3D Spatial Network Workbench */}
          {isDesktopViewport ? (
            <div className="grid gap-4 lg:grid-cols-12">
              <div className={inspectorOpen ? "lg:col-span-8 xl:col-span-9" : "lg:col-span-12"}>
                <HardwareStage
                  header={
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-display text-[15px] font-semibold text-white">
                          {activeNetwork.name}
                        </div>
                        <p className="text-[12px] text-[#94a3b8]">
                          {activeNetwork.description || "Deterministic 3D simulated hardware topology."}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <SpatialConnectionLegend />
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setInspectorOpen((v) => !v)}
                          aria-expanded={inspectorOpen}
                          className="h-7 px-2.5 text-[11px]"
                        >
                          <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                          {inspectorOpen ? "Hide Inspector" : "Show Inspector"}
                        </Button>
                      </div>
                    </div>
                  }
                  footer={
                    <NetworkTelemetryOverlay
                      cameraPreset={cameraPreset}
                      hasSelectedNode={selectedEntity?.kind === "node"}
                      viewMode={viewMode}
                      renderEngine={renderEngine}
                      nodeCount={activeNetwork.nodes.length}
                      linkCount={activeNetwork.links.length}
                      showCoreLabelsOnly={showCoreLabelsOnly}
                      onToggleCoreLabelsOnly={() => setShowCoreLabelsOnly(!showCoreLabelsOnly)}
                      onSelectPreset={setCameraPreset}
                      onResetCamera={triggerCameraReset}
                      onFitNetwork={triggerCameraFit}
                      onToggleViewMode={setViewMode}
                    />
                  }
                >
                  <div className="h-[440px] w-full xl:h-[520px]">
                    <SpatialNetworkCanvas
                      network={activeNetwork}
                      sessionState={sessionState}
                      selectedEntity={selectedEntity}
                      hoveredEntityKey={hoveredEntityKey}
                      cameraPreset={cameraPreset}
                      cameraResetNonce={cameraResetNonce}
                      cameraFitNonce={cameraFitNonce}
                      viewMode={viewMode}
                      editMode={editMode}
                      draggingNodeKey={draggingNodeKey}
                      showCoreLabelsOnly={showCoreLabelsOnly}
                      onSelectNode={(nodeId, nodeKey) => {
                        selectNode(nodeId, nodeKey, true);
                        setInspectorOpen(true);
                      }}
                      onSelectLink={(linkId, linkKey) => {
                        selectLink(linkId, linkKey);
                        setInspectorOpen(true);
                      }}
                      onClearSelection={clearSelection}
                      onHoverChange={setHoveredEntityKey}
                      onDragStartNode={(nodeId, nodeKey) => {
                        selectNode(nodeId, nodeKey, false);
                        setDraggingNodeKey(nodeKey);
                      }}
                      onDragMoveNode={repositionDraftNode}
                      onDragEndNode={() => setDraggingNodeKey(null)}
                      onRenderEngineChange={setRenderEngine}
                    />
                  </div>
                </HardwareStage>
              </div>

              {inspectorOpen && (
                <div className="space-y-4 lg:col-span-4 xl:col-span-3">
                  <SpatialInspector
                    network={activeNetwork}
                    sessionState={sessionState}
                    selectedEntity={selectedEntity}
                    opaqueHandles={currentHandles}
                    isBusy={isAnyBusy}
                    editMode={editMode}
                    onSelectLink={selectLink}
                    onSelectNode={(id, key) => selectNode(id, key, true)}
                    onClearSelection={clearSelection}
                    onInjectFault={handleInjectFault}
                    onClearFault={handleClearFault}
                    onUpdateNodeConfig={activeNetwork.is_preset ? undefined : handleUpdateNodeConfig}
                    onDraftNodeChange={updateDraftNode}
                    onDraftNodeNudge={nudgeDraftNode}
                    onDraftNodeRemove={removeDraftNode}
                    onDraftLinkChange={updateDraftLink}
                    onDraftLinkRemove={removeDraftLink}
                  />

                  <SpatialPanel provenance="simulated" className="p-3.5">
                    <div className="mb-2.5 font-mono-tech text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#94a3b8]">
                      Quick Target Directory
                    </div>
                    <NetworkDeviceSelector
                      network={activeNetwork}
                      sessionState={sessionState}
                      selectedEntity={selectedEntity}
                      showSchematics={false}
                      onSelectNode={(id, key) => selectNode(id, key, true)}
                      onSelectLink={selectLink}
                    />
                  </SpatialPanel>
                </div>
              )}
            </div>
          ) : (
            /* 3B. MOBILE (< 768px): Static Hardware Schematics + Interactive Device List + Bottom Sheet (ZERO WebGL!) */
            <div className="space-y-3" data-testid="phantomsim-mobile-workbench">
              <SpatialPanel provenance="simulated" className="p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-[15px] font-semibold text-white">
                      {activeNetwork.name}
                    </h2>
                    <p className="font-mono-tech text-[10.5px] text-[#94a3b8]">
                      Static hardware schematics · Tap any device or link to inspect
                    </p>
                  </div>
                </div>
                <SpatialConnectionLegend className="mb-3" />
                <NetworkDeviceSelector
                  network={activeNetwork}
                  sessionState={sessionState}
                  selectedEntity={selectedEntity}
                  showSchematics
                  onSelectNode={(id, key) => selectNode(id, key, false)}
                  onSelectLink={selectLink}
                />
              </SpatialPanel>

              {/* Mobile Bottom-Sheet Inspector */}
              <Dialog
                open={mobileSheetOpen && selectedEntity !== null}
                onOpenChange={(open) => {
                  setMobileSheetOpen(open);
                  if (!open) clearSelection();
                }}
              >
                <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
                  <DialogHeader>
                    <DialogTitle>Spatial Target Inspector</DialogTitle>
                  </DialogHeader>
                  <SpatialInspector
                    network={activeNetwork}
                    sessionState={sessionState}
                    selectedEntity={selectedEntity}
                    opaqueHandles={currentHandles}
                    isBusy={isAnyBusy}
                    editMode={editMode}
                    onSelectLink={selectLink}
                    onSelectNode={(id, key) => selectNode(id, key, false)}
                    onClearSelection={clearSelection}
                    onInjectFault={handleInjectFault}
                    onClearFault={handleClearFault}
                    onUpdateNodeConfig={activeNetwork.is_preset ? undefined : handleUpdateNodeConfig}
                    onDraftNodeChange={updateDraftNode}
                    onDraftNodeNudge={nudgeDraftNode}
                    onDraftNodeRemove={removeDraftNode}
                    onDraftLinkChange={updateDraftLink}
                    onDraftLinkRemove={removeDraftLink}
                    className="border-0 bg-transparent p-0 shadow-none"
                  />
                </DialogContent>
              </Dialog>
            </div>
          )}

          {/* 4. Orbit-Inspired Telemetry Summary */}
          <FloatingTelemetryPanel
            sessionState={sessionState}
            isLoading={sessionStateQuery.isLoading}
          />

          {/* 5. Persisted Session Telemetry Timeline (Opaque Data Surface) */}
          <SpatialTelemetryTimeline
            sessionState={sessionState}
            telemetryItems={telemetryQuery.data?.items ?? []}
            selectedNodeKey={selectedNodeKey}
            isLoading={telemetryQuery.isLoading}
            errorMessage={
              telemetryQuery.error instanceof Error ? telemetryQuery.error.message : null
            }
          />
        </>
      )}

      {/* 6. Scenario Gallery & Custom Topology Dialog */}
      <NetworkScenarioGallery
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        networks={networks}
        selectedNetworkId={selectedNetworkId}
        isBusy={isAnyBusy}
        onSelectNetwork={(id) => {
          setActionError(null);
          setActiveSessionId(null);
          setSelectedNetworkId(id);
        }}
        onCloneNetwork={(networkId, name) => cloneMutation.mutate({ networkId, name })}
        onDeleteNetwork={(networkId) => deleteNetworkMutation.mutate(networkId)}
        onCreateCustomNetwork={createCustomNetwork}
      />
    </div>
  );
}
