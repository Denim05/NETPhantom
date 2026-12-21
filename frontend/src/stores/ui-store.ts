import { create } from "zustand";
import type {
  DataSourceType,
  EnvironmentScope,
  TableDensity,
  TimeWindow,
} from "@/lib/types";

export interface ToastMessage {
  id: string;
  variant: "info" | "success" | "warning" | "error";
  title: string;
  description?: string;
}

export interface AppNotification {
  id: string;
  source: DataSourceType;
  title: string;
  detail: string;
  timestamp: string;
  read: boolean;
  route?: string;
}

export interface PollingStatusState {
  status: "connected" | "degraded" | "paused" | "idle";
  lastSyncAt: string | null;
  cursor: number;
  errorCount: number;
  intervalMs: number;
}

interface UiState {
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  environmentScope: EnvironmentScope;
  scopeUserOverridden: boolean;
  timeWindow: TimeWindow;
  tableDensity: TableDensity;
  reducedMotion: boolean;
  solidSurfaces: boolean;
  timezone: string;
  maskMacAddresses: boolean;
  demoBannerDismissed: boolean;
  toasts: ToastMessage[];
  notifications: AppNotification[];
  polling: PollingStatusState;

  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
  setEnvironmentScope: (scope: EnvironmentScope, userInitiated?: boolean) => void;
  applyResponsiveDemoDefault: (isDemo: boolean) => void;
  setTimeWindow: (window: TimeWindow) => void;
  setTableDensity: (density: TableDensity) => void;
  setReducedMotion: (reduced: boolean) => void;
  setSolidSurfaces: (solid: boolean) => void;
  setTimezone: (tz: string) => void;
  setMaskMacAddresses: (mask: boolean) => void;
  dismissDemoQuickStrip: () => void;
  pushToast: (toast: Omit<ToastMessage, "id">) => void;
  dismissToast: (id: string) => void;
  addNotification: (notif: Omit<AppNotification, "read">) => void;
  markAllNotificationsRead: () => void;
  updatePolling: (patch: Partial<PollingStatusState>) => void;
}

function readInitialCollapsed(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const saved = window.localStorage.getItem("np.sidebarCollapsed");
    if (saved !== null) return saved === "true";
    return window.innerWidth >= 1024 && window.innerWidth < 1280;
  } catch {
    return false;
  }
}

function readInitialSolidSurfaces(): boolean {
  try {
    if (typeof window === "undefined") return false;
    const saved = window.localStorage.getItem("np.solidSurfaces");
    if (saved !== null) {
      const val = saved === "true";
      document.documentElement.classList.toggle("solid-surfaces", val);
      return val;
    }
    return false;
  } catch {
    return false;
  }
}

function defaultScopeForViewport(): EnvironmentScope {
  if (typeof window !== "undefined" && window.innerWidth < 768) {
    return "simulated";
  }
  return "split";
}

export const useUiStore = create<UiState>((set) => ({
  sidebarCollapsed: readInitialCollapsed(),
  mobileMenuOpen: false,
  environmentScope: defaultScopeForViewport(),
  scopeUserOverridden: false,
  timeWindow: "1h",
  tableDensity: "comfortable",
  reducedMotion: false,
  solidSurfaces: readInitialSolidSurfaces(),
  timezone: "UTC",
  maskMacAddresses: true,
  demoBannerDismissed: false,
  toasts: [],
  notifications: [],
  polling: {
    status: "idle",
    lastSyncAt: null,
    cursor: 0,
    errorCount: 0,
    intervalMs: 2000,
  },

  toggleSidebar: () =>
    set((state) => {
      const next = !state.sidebarCollapsed;
      try {
        window.localStorage.setItem("np.sidebarCollapsed", String(next));
      } catch {
        // ignore storage restrictions
      }
      return { sidebarCollapsed: next };
    }),

  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),

  setEnvironmentScope: (scope, userInitiated = true) =>
    set((state) => ({
      environmentScope: scope,
      scopeUserOverridden: userInitiated ? true : state.scopeUserOverridden,
    })),

  // UX-DEC-02: Default to Split View on desktop (>=1280px) and Simulated on mobile (<768px) for Demo Sandbox
  applyResponsiveDemoDefault: (isDemo) =>
    set((state) => {
      if (state.scopeUserOverridden || !isDemo) return state;
      const width = typeof window !== "undefined" ? window.innerWidth : 1440;
      const nextScope: EnvironmentScope = width < 768 ? "simulated" : "split";
      return { environmentScope: nextScope };
    }),

  setTimeWindow: (timeWindow) => set({ timeWindow }),

  setTableDensity: (tableDensity) => set({ tableDensity }),

  setReducedMotion: (reducedMotion) => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("reduced-motion", reducedMotion);
    }
    set({ reducedMotion });
  },

  setSolidSurfaces: (solidSurfaces) => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("solid-surfaces", solidSurfaces);
    }
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem("np.solidSurfaces", String(solidSurfaces));
      }
    } catch {
      // ignore storage restrictions
    }
    set({ solidSurfaces });
  },

  setTimezone: (timezone) => set({ timezone }),

  setMaskMacAddresses: (maskMacAddresses) => set({ maskMacAddresses }),

  dismissDemoQuickStrip: () => set({ demoBannerDismissed: true }),

  pushToast: (toast) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { ...toast, id }],
    }));
    const ttl = toast.variant === "error" ? 6000 : 3500;
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      }, ttl);
    }
  },

  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),

  addNotification: (notif) =>
    set((state) => {
      if (state.notifications.some((n) => n.id === notif.id)) return state;
      return {
        notifications: [{ ...notif, read: false }, ...state.notifications].slice(0, 25),
      };
    }),

  markAllNotificationsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    })),

  updatePolling: (patch) =>
    set((state) => ({ polling: { ...state.polling, ...patch } })),
}));
