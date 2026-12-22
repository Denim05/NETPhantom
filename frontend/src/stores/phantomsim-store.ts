import { create } from "zustand";
import type {
  NetworkDetailResponse,
  SimHardwareProfileId,
  SimNodeType,
  SimulationLinkResponse,
  SimulationNodeResponse,
} from "@/lib/types";
import {
  computeEditableSpatialPositions,
  enforceMinNodeSpacing,
  findDeterministicPlacement,
  worldToPersistedCoords,
  type Vec3,
} from "@/components/spatial/phantomsim/layout";

export type SpatialCameraPresetId =
  | "OVERVIEW"
  | "NETWORK_CENTER"
  | "GATEWAY"
  | "SECURITY"
  | "SERVER_RACK"
  | "SELECTED_DEVICE";

export type PhantomSimViewMode = "spatial_3d" | "accessible_2d";

export type SelectedEntity =
  | { kind: "node"; nodeId: string; nodeKey: string }
  | { kind: "link"; linkId: string; linkKey: string }
  | null;

/**
 * Strictly opaque client-side receipt returned by POST /simulations/sessions/{id}/faults.
 * Preserves ADR-012: never stores or exposes hidden ground-truth fault types in telemetry views.
 */
export interface OpaqueFaultHandle {
  faultHandleId: string;
  sessionId: string;
  targetLabel: string;
  injectedAtTick: number;
}

export interface PendingDeepLink {
  networkId: string;
  nodeKey?: string;
}

interface PhantomSimStoreState {
  selectedNetworkId: string | null;
  activeSessionId: string | null;
  selectedEntity: SelectedEntity;
  hoveredEntityKey: string | null;
  cameraPreset: SpatialCameraPresetId;
  cameraResetNonce: number;
  cameraFitNonce: number;
  viewMode: PhantomSimViewMode;
  mobileSheetOpen: boolean;
  /** Opaque handles keyed by sessionId so operator can clear faults they injected. */
  opaqueFaultHandles: Record<string, OpaqueFaultHandle[]>;

  // Milestone 5.4 — Opt-in Custom Topology Spatial Editing & Readability State
  editMode: boolean;
  draftNetwork: NetworkDetailResponse | null;
  draftDirty: boolean;
  draggingNodeKey: string | null;
  showCoreLabelsOnly: boolean;
  pendingDeepLink: PendingDeepLink | null;

  setSelectedNetworkId: (networkId: string | null) => void;
  setActiveSessionId: (sessionId: string | null) => void;
  selectNode: (nodeId: string, nodeKey: string, focusCamera?: boolean) => void;
  selectLink: (linkId: string, linkKey: string) => void;
  clearSelection: () => void;
  setHoveredEntityKey: (key: string | null) => void;
  setCameraPreset: (preset: SpatialCameraPresetId) => void;
  triggerCameraReset: () => void;
  triggerCameraFit: () => void;
  setViewMode: (mode: PhantomSimViewMode) => void;
  setMobileSheetOpen: (open: boolean) => void;
  addOpaqueFaultHandle: (handle: OpaqueFaultHandle) => void;
  removeOpaqueFaultHandle: (sessionId: string, faultHandleId: string) => void;
  clearSessionFaultHandles: (sessionId: string) => void;

  // Milestone 5.4 actions
  enterEditMode: (network: NetworkDetailResponse) => void;
  exitEditMode: () => void;
  resetDraftToOriginal: (network: NetworkDetailResponse) => void;
  setDraggingNodeKey: (nodeKey: string | null) => void;
  setShowCoreLabelsOnly: (val: boolean) => void;
  setPendingDeepLink: (link: PendingDeepLink | null) => void;
  repositionDraftNode: (nodeKey: string, candidateWorldPos: Vec3) => void;
  nudgeDraftNode: (nodeKey: string, dxWorld: number, dzWorld: number) => void;
  addDraftNode: (input: {
    label: string;
    node_type: SimNodeType;
    hardware_profile: SimHardwareProfileId;
    ip_label: string;
    base_latency_ms: number;
    is_gateway?: boolean;
  }) => void;
  updateDraftNode: (
    nodeKey: string,
    patch: Partial<{
      label: string;
      ip_label: string;
      node_type: SimNodeType;
      hardware_profile: SimHardwareProfileId;
      base_latency_ms: number;
      is_gateway: boolean;
    }>,
  ) => void;
  removeDraftNode: (nodeKey: string) => void;
  addDraftLink: (input: {
    source_node_key: string;
    target_node_key: string;
    bandwidth_mbps: number;
    base_latency_ms: number;
    base_jitter_ms: number;
    base_packet_loss_pct: number;
  }) => void;
  updateDraftLink: (
    linkKey: string,
    patch: Partial<{
      bandwidth_mbps: number;
      base_latency_ms: number;
      base_jitter_ms: number;
      base_packet_loss_pct: number;
    }>,
  ) => void;
  removeDraftLink: (linkKey: string) => void;
}

function cloneNetworkWithNormalizedLayout(net: NetworkDetailResponse): NetworkDetailResponse {
  const hasSaved = Boolean(net.canvas_viewport?.spatial_layout_v1);
  const worldMap = computeEditableSpatialPositions(net.nodes, hasSaved);
  const nodes = net.nodes.map((n) => {
    const w = worldMap[n.node_key] ?? [0, 0, 0];
    const persisted = worldToPersistedCoords(w);
    return {
      ...n,
      pos_x: persisted.pos_x,
      pos_y: persisted.pos_y,
      config: { ...n.config },
      target_server_keys: [...n.target_server_keys],
    };
  });
  return {
    ...net,
    canvas_viewport: { ...net.canvas_viewport, spatial_layout_v1: true },
    nodes,
    links: net.links.map((l) => ({ ...l })),
  };
}

export const usePhantomSimStore = create<PhantomSimStoreState>((set) => ({
  selectedNetworkId: null,
  activeSessionId: null,
  selectedEntity: null,
  hoveredEntityKey: null,
  cameraPreset: "OVERVIEW",
  cameraResetNonce: 0,
  cameraFitNonce: 0,
  viewMode: "spatial_3d",
  mobileSheetOpen: false,
  opaqueFaultHandles: {},

  editMode: false,
  draftNetwork: null,
  draftDirty: false,
  draggingNodeKey: null,
  showCoreLabelsOnly: false,
  pendingDeepLink: null,

  setSelectedNetworkId: (networkId) =>
    set({
      selectedNetworkId: networkId,
      selectedEntity: null,
      hoveredEntityKey: null,
      cameraPreset: "OVERVIEW",
      editMode: false,
      draftNetwork: null,
      draftDirty: false,
      draggingNodeKey: null,
    }),

  setActiveSessionId: (sessionId) => set({ activeSessionId: sessionId }),

  selectNode: (nodeId, nodeKey, focusCamera = true) =>
    set((state) => ({
      selectedEntity: { kind: "node", nodeId, nodeKey },
      cameraPreset: focusCamera && !state.editMode ? "SELECTED_DEVICE" : state.cameraPreset,
      mobileSheetOpen: true,
    })),

  selectLink: (linkId, linkKey) =>
    set({
      selectedEntity: { kind: "link", linkId, linkKey },
      mobileSheetOpen: true,
    }),

  clearSelection: () =>
    set({
      selectedEntity: null,
      mobileSheetOpen: false,
    }),

  setHoveredEntityKey: (key) => set({ hoveredEntityKey: key }),

  setCameraPreset: (preset) => set({ cameraPreset: preset }),

  triggerCameraReset: () =>
    set((state) => ({
      cameraPreset: "OVERVIEW",
      cameraResetNonce: state.cameraResetNonce + 1,
    })),

  triggerCameraFit: () =>
    set((state) => ({
      cameraPreset: "NETWORK_CENTER",
      cameraFitNonce: state.cameraFitNonce + 1,
    })),

  setViewMode: (mode) => set({ viewMode: mode }),

  setMobileSheetOpen: (open) => set({ mobileSheetOpen: open }),

  addOpaqueFaultHandle: (handle) =>
    set((state) => {
      const existing = state.opaqueFaultHandles[handle.sessionId] ?? [];
      if (existing.some((h) => h.faultHandleId === handle.faultHandleId)) {
        return state;
      }
      return {
        opaqueFaultHandles: {
          ...state.opaqueFaultHandles,
          [handle.sessionId]: [...existing, handle],
        },
      };
    }),

  removeOpaqueFaultHandle: (sessionId, faultHandleId) =>
    set((state) => ({
      opaqueFaultHandles: {
        ...state.opaqueFaultHandles,
        [sessionId]: (state.opaqueFaultHandles[sessionId] ?? []).filter(
          (h) => h.faultHandleId !== faultHandleId,
        ),
      },
    })),

  clearSessionFaultHandles: (sessionId) =>
    set((state) => {
      const next = { ...state.opaqueFaultHandles };
      delete next[sessionId];
      return { opaqueFaultHandles: next };
    }),

  enterEditMode: (network) => {
    if (network.is_preset) return; // Defense-in-depth; backend also enforces 403
    set({
      editMode: true,
      draftNetwork: cloneNetworkWithNormalizedLayout(network),
      draftDirty: false,
      draggingNodeKey: null,
    });
  },

  exitEditMode: () =>
    set({
      editMode: false,
      draftNetwork: null,
      draftDirty: false,
      draggingNodeKey: null,
    }),

  resetDraftToOriginal: (network) =>
    set({
      draftNetwork: cloneNetworkWithNormalizedLayout(network),
      draftDirty: false,
      draggingNodeKey: null,
    }),

  setDraggingNodeKey: (nodeKey) => set({ draggingNodeKey: nodeKey }),

  setShowCoreLabelsOnly: (val) => set({ showCoreLabelsOnly: val }),

  setPendingDeepLink: (link) => set({ pendingDeepLink: link }),

  repositionDraftNode: (nodeKey, candidateWorldPos) =>
    set((state) => {
      if (!state.draftNetwork) return state;
      const worldMap = computeEditableSpatialPositions(state.draftNetwork.nodes, true);
      const others: Vec3[] = Object.entries(worldMap)
        .filter(([k]) => k !== nodeKey)
        .map(([, v]) => v);
      const safeWorld = enforceMinNodeSpacing(candidateWorldPos, others);
      const persisted = worldToPersistedCoords(safeWorld);
      return {
        draftDirty: true,
        draftNetwork: {
          ...state.draftNetwork,
          canvas_viewport: { ...state.draftNetwork.canvas_viewport, spatial_layout_v1: true },
          nodes: state.draftNetwork.nodes.map((n) =>
            n.node_key === nodeKey ? { ...n, pos_x: persisted.pos_x, pos_y: persisted.pos_y } : n,
          ),
        },
      };
    }),

  nudgeDraftNode: (nodeKey, dxWorld, dzWorld) =>
    set((state) => {
      if (!state.draftNetwork) return state;
      const worldMap = computeEditableSpatialPositions(state.draftNetwork.nodes, true);
      const current = worldMap[nodeKey] ?? [0, 0, 0];
      const candidate: Vec3 = [current[0] + dxWorld, 0, current[2] + dzWorld];
      const others: Vec3[] = Object.entries(worldMap)
        .filter(([k]) => k !== nodeKey)
        .map(([, v]) => v);
      const safeWorld = enforceMinNodeSpacing(candidate, others);
      const persisted = worldToPersistedCoords(safeWorld);
      return {
        draftDirty: true,
        draftNetwork: {
          ...state.draftNetwork,
          canvas_viewport: { ...state.draftNetwork.canvas_viewport, spatial_layout_v1: true },
          nodes: state.draftNetwork.nodes.map((n) =>
            n.node_key === nodeKey ? { ...n, pos_x: persisted.pos_x, pos_y: persisted.pos_y } : n,
          ),
        },
      };
    }),

  addDraftNode: (input) =>
    set((state) => {
      if (!state.draftNetwork || state.draftNetwork.nodes.length >= 50) return state;
      const existingKeys = new Set(state.draftNetwork.nodes.map((n) => n.node_key));
      const prefix =
        input.node_type === "router"
          ? "rtr"
          : input.node_type === "server"
            ? "srv"
            : input.node_type === "dns_service"
              ? "dns"
              : "ep";
      let idx = state.draftNetwork.nodes.length + 1;
      let nodeKey = `${prefix}-${idx}`;
      while (existingKeys.has(nodeKey)) {
        idx += 1;
        nodeKey = `${prefix}-${idx}`;
      }
      const worldMap = computeEditableSpatialPositions(state.draftNetwork.nodes, true);
      const placement = findDeterministicPlacement(Object.values(worldMap));
      const persisted = worldToPersistedCoords(placement);

      const newNode: SimulationNodeResponse = {
        id: `draft-node-${nodeKey}`,
        device_id: null,
        node_key: nodeKey,
        label: input.label.trim() || `Device ${idx}`,
        node_type: input.node_type,
        ip_label: input.ip_label.trim() || `10.60.0.${Math.min(254, 10 + idx)}`,
        pos_x: persisted.pos_x,
        pos_y: persisted.pos_y,
        base_latency_ms: Math.max(0, input.base_latency_ms),
        capacity_mbps: 1000,
        hardware_profile: input.hardware_profile,
        dns_node_key: null,
        target_server_keys: [],
        traffic_demand_mbps: input.node_type === "endpoint" ? 15 : 0,
        is_gateway: Boolean(input.is_gateway),
        default_rcode: "NOERROR",
        config: { hardware_profile: input.hardware_profile },
      };

      return {
        draftDirty: true,
        selectedEntity: { kind: "node", nodeId: newNode.id, nodeKey: newNode.node_key },
        draftNetwork: {
          ...state.draftNetwork,
          nodes: [...state.draftNetwork.nodes, newNode],
        },
      };
    }),

  updateDraftNode: (nodeKey, patch) =>
    set((state) => {
      if (!state.draftNetwork) return state;
      return {
        draftDirty: true,
        draftNetwork: {
          ...state.draftNetwork,
          nodes: state.draftNetwork.nodes.map((n) => {
            if (n.node_key !== nodeKey) return n;
            const nextProfile = patch.hardware_profile ?? n.hardware_profile;
            return {
              ...n,
              label: patch.label ?? n.label,
              ip_label: patch.ip_label ?? n.ip_label,
              node_type: patch.node_type ?? n.node_type,
              hardware_profile: nextProfile,
              base_latency_ms: patch.base_latency_ms ?? n.base_latency_ms,
              is_gateway: patch.is_gateway ?? n.is_gateway,
              config: { ...n.config, hardware_profile: nextProfile },
            };
          }),
        },
      };
    }),

  removeDraftNode: (nodeKey) =>
    set((state) => {
      if (!state.draftNetwork || state.draftNetwork.nodes.length <= 1) return state;
      return {
        draftDirty: true,
        selectedEntity:
          state.selectedEntity?.kind === "node" && state.selectedEntity.nodeKey === nodeKey
            ? null
            : state.selectedEntity,
        draftNetwork: {
          ...state.draftNetwork,
          nodes: state.draftNetwork.nodes.filter((n) => n.node_key !== nodeKey),
          links: state.draftNetwork.links.filter(
            (l) => l.source_node_key !== nodeKey && l.target_node_key !== nodeKey,
          ),
        },
      };
    }),

  addDraftLink: (input) =>
    set((state) => {
      if (!state.draftNetwork || state.draftNetwork.links.length >= 100) return state;
      if (input.source_node_key === input.target_node_key) return state;
      const srcNode = state.draftNetwork.nodes.find((n) => n.node_key === input.source_node_key);
      const dstNode = state.draftNetwork.nodes.find((n) => n.node_key === input.target_node_key);
      if (!srcNode || !dstNode) return state;

      const existingKeys = new Set(state.draftNetwork.links.map((l) => l.link_key));
      let linkKey = `lk-${input.source_node_key}-${input.target_node_key}`.slice(0, 60);
      let suffix = 2;
      while (existingKeys.has(linkKey)) {
        linkKey = `lk-${input.source_node_key}-${input.target_node_key}-${suffix}`.slice(0, 60);
        suffix += 1;
      }

      const newLink: SimulationLinkResponse = {
        id: `draft-link-${linkKey}`,
        link_key: linkKey,
        source_node_id: srcNode.id,
        target_node_id: dstNode.id,
        source_node_key: srcNode.node_key,
        target_node_key: dstNode.node_key,
        bandwidth_mbps: Math.max(1, input.bandwidth_mbps),
        base_latency_ms: Math.max(0, input.base_latency_ms),
        base_jitter_ms: Math.max(0, input.base_jitter_ms),
        base_packet_loss_pct: Math.max(0, Math.min(100, input.base_packet_loss_pct)),
        initial_state: "UP",
      };

      return {
        draftDirty: true,
        selectedEntity: { kind: "link", linkId: newLink.id, linkKey: newLink.link_key },
        draftNetwork: {
          ...state.draftNetwork,
          links: [...state.draftNetwork.links, newLink],
        },
      };
    }),

  updateDraftLink: (linkKey, patch) =>
    set((state) => {
      if (!state.draftNetwork) return state;
      return {
        draftDirty: true,
        draftNetwork: {
          ...state.draftNetwork,
          links: state.draftNetwork.links.map((l) =>
            l.link_key === linkKey
              ? {
                  ...l,
                  bandwidth_mbps: patch.bandwidth_mbps ?? l.bandwidth_mbps,
                  base_latency_ms: patch.base_latency_ms ?? l.base_latency_ms,
                  base_jitter_ms: patch.base_jitter_ms ?? l.base_jitter_ms,
                  base_packet_loss_pct: patch.base_packet_loss_pct ?? l.base_packet_loss_pct,
                }
              : l,
          ),
        },
      };
    }),

  removeDraftLink: (linkKey) =>
    set((state) => {
      if (!state.draftNetwork) return state;
      return {
        draftDirty: true,
        selectedEntity:
          state.selectedEntity?.kind === "link" && state.selectedEntity.linkKey === linkKey
            ? null
            : state.selectedEntity,
        draftNetwork: {
          ...state.draftNetwork,
          links: state.draftNetwork.links.filter((l) => l.link_key !== linkKey),
        },
      };
    }),
}));
