import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api-client";
import type { LoginRequest } from "@/lib/types";
import { useUiStore } from "@/stores/ui-store";

export const AUTH_QUERY_KEY = ["auth", "me"] as const;
export const SYSTEM_SETTINGS_KEY = ["settings", "system"] as const;
export const PREFERENCES_KEY = ["settings", "preferences"] as const;

export function useAuthSession() {
  const applyResponsiveDemoDefault = useUiStore((s) => s.applyResponsiveDemoDefault);

  const query = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: api.getMe,
    retry: (failureCount, error) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 60_000,
  });

  useEffect(() => {
    if (query.data) {
      applyResponsiveDemoDefault(query.data.session_mode === "DEMO_SANDBOX");
    }
  }, [query.data, applyResponsiveDemoDefault]);

  return query;
}

export function useSyncUserPreferences(enabled: boolean) {
  const setTableDensity = useUiStore((s) => s.setTableDensity);
  const setReducedMotion = useUiStore((s) => s.setReducedMotion);
  const setTimezone = useUiStore((s) => s.setTimezone);
  const setMaskMacAddresses = useUiStore((s) => s.setMaskMacAddresses);

  const query = useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: api.getPreferences,
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });

  useEffect(() => {
    if (query.data) {
      setTableDensity(query.data.table_density);
      setReducedMotion(query.data.reduced_motion);
      setTimezone(query.data.timezone);
      setMaskMacAddresses(query.data.mask_mac_addresses);
    }
  }, [query.data, setTableDensity, setReducedMotion, setTimezone, setMaskMacAddresses]);

  return query;
}

export function useLoginMutation() {
  const qc = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  return useMutation({
    mutationFn: (payload: LoginRequest) => api.login(payload),
    onSuccess: (session) => {
      qc.setQueryData(AUTH_QUERY_KEY, session);
      void qc.invalidateQueries({ queryKey: ["telemetry"] });
      void qc.invalidateQueries({ queryKey: ["agents"] });
      void qc.invalidateQueries({ queryKey: ["devices"] });
      void qc.invalidateQueries({ queryKey: PREFERENCES_KEY });
      pushToast({
        variant: "success",
        title: "Signed in as Operator",
        description: `${session.display_name} (${session.role})`,
      });
    },
  });
}

export function useDemoSessionMutation() {
  const qc = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const applyResponsiveDemoDefault = useUiStore((s) => s.applyResponsiveDemoDefault);

  return useMutation({
    mutationFn: () => api.startDemoSession(),
    onSuccess: (session) => {
      qc.setQueryData(AUTH_QUERY_KEY, session);
      applyResponsiveDemoDefault(true);
      void qc.invalidateQueries({ queryKey: ["telemetry"] });
      void qc.invalidateQueries({ queryKey: ["devices"] });
      pushToast({
        variant: "info",
        title: "Demo Sandbox Active",
        description: "Simulated environment ready. Real agent controls remain locked.",
      });
    },
  });
}

export function useLogoutMutation() {
  const qc = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  return useMutation({
    mutationFn: () => api.logout(),
    onSettled: () => {
      qc.setQueryData(AUTH_QUERY_KEY, null);
      qc.clear();
      pushToast({
        variant: "info",
        title: "Session closed",
        description: "You have been signed out cleanly.",
      });
    },
  });
}
