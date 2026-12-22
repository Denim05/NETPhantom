import { create } from "zustand";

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

  setSelectedNetworkId: (networkId) =>
    set({
      selectedNetworkId: networkId,
      selectedEntity: null,
      hoveredEntityKey: null,
      cameraPreset: "OVERVIEW",
    }),

  setActiveSessionId: (sessionId) => set({ activeSessionId: sessionId }),

  selectNode: (nodeId, nodeKey, focusCamera = true) =>
    set((state) => ({
      selectedEntity: { kind: "node", nodeId, nodeKey },
      cameraPreset: focusCamera ? "SELECTED_DEVICE" : state.cameraPreset,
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
}));
