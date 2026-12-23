import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { appConfig } from "@/config";
import { api, ApiError } from "@/lib/api-client";
import type { AuthSessionResponse } from "@/lib/types";
import { useUiStore } from "@/stores/ui-store";

/**
 * ADR-019 Cursor-Based HTTP Polling Hook (Embarko Required Realtime Transport).
 * - Zero WebSocket connection attempts when `appConfig.realtimeTransport === "http_polling"`.
 * - Role-safe channel list: Demo Sandbox polls ONLY simulated channels (never real:*).
 * - Automatically pauses when browser tab is hidden (`document.visibilityState === "hidden"`).
 * - Applies exponential backoff (2s -> 4s -> 8s -> 16s, cap 30s) on transient failures.
 */
export function useRealtimePolling(session: AuthSessionResponse | null | undefined) {
  const qc = useQueryClient();
  const updatePolling = useUiStore((s) => s.updatePolling);
  const addNotification = useUiStore((s) => s.addNotification);

  const cursorRef = useRef(0);
  const errorCountRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!session) {
      updatePolling({ status: "idle" });
      return;
    }

    let cancelled = false;
    const channels = session.permissions.can_access_real_agents
      ? [
          session.role === "admin"
            ? "real:overview"
            : session.user_id
              ? `real:overview:${session.user_id}`
              : "anomalies:SIMULATED_ENGINE",
          "anomalies:REAL_AGENT",
          "anomalies:SIMULATED_ENGINE",
        ].filter((ch, idx, arr) => arr.indexOf(ch) === idx)
      : ["anomalies:SIMULATED_ENGINE"];

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        void tick();
      }, delayMs);
    };

    const tick = async () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        updatePolling({ status: "paused" });
        return;
      }

      try {
        const res = await api.pollRealtime({
          channels,
          afterCursor: cursorRef.current,
          limit: 50,
        });
        if (cancelled) return;

        cursorRef.current = res.next_cursor;
        errorCountRef.current = 0;

        const nextInterval = Math.max(
          appConfig.pollIntervalActiveMs,
          res.suggested_poll_interval_ms || appConfig.pollIntervalIdleMs,
        );

        updatePolling({
          status: "connected",
          lastSyncAt: new Date().toISOString(),
          cursor: res.next_cursor,
          errorCount: 0,
          intervalMs: nextInterval,
        });

        if (res.events.length > 0) {
          const freshEvents = res.events.filter((ev) => !seenEventIdsRef.current.has(ev.event_id));
          if (freshEvents.length > 0) {
            void qc.invalidateQueries({ queryKey: ["telemetry", "overview"] });
            void qc.invalidateQueries({ queryKey: ["telemetry", "series"] });
            void qc.invalidateQueries({ queryKey: ["agents"] });
            void qc.invalidateQueries({ queryKey: ["devices"] });
            void qc.invalidateQueries({ queryKey: ["diagnostics"] });

            for (const ev of freshEvents) {
              seenEventIdsRef.current.add(ev.event_id);
              if (seenEventIdsRef.current.size > 200) {
                const oldest = seenEventIdsRef.current.values().next().value;
                if (oldest) seenEventIdsRef.current.delete(oldest);
              }
              addNotification({
                id: ev.event_id,
                source: ev.source_type,
                title: ev.event_type.replace(/\./g, " ").toUpperCase(),
                detail: `Channel ${ev.channel} · Event #${ev.cursor}`,
                timestamp: ev.emitted_at,
              });
            }
          }
        }

        scheduleNext(nextInterval);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          updatePolling({ status: "idle" });
          void qc.invalidateQueries({ queryKey: ["auth", "me"] });
          return;
        }
        errorCountRef.current += 1;
        const backoff = Math.min(30_000, appConfig.pollIntervalActiveMs * 2 ** Math.min(errorCountRef.current, 4));
        updatePolling({
          status: "degraded",
          errorCount: errorCountRef.current,
          intervalMs: backoff,
        });
        scheduleNext(backoff);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void tick();
      } else {
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        updatePolling({ status: "paused" });
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    void tick();

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [session, qc, updatePolling, addNotification]);
}
