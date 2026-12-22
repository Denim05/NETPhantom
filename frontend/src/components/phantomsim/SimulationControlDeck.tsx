import {
  AlertCircle,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  SkipForward,
  Square,
} from "lucide-react";
import { SpatialPanel } from "@/components/spatial/primitives";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { NetworkDetailResponse, SessionStateResponse, SimControlAction } from "@/lib/types";

const SPEEDS = [1, 2, 5] as const;

export interface SimulationControlDeckProps {
  network: NetworkDetailResponse | null;
  sessionState: SessionStateResponse | null;
  isBusy: boolean;
  apiError: string | null;
  onCreateSession: () => void;
  onControl: (action: SimControlAction) => void;
  onSpeedChange: (speed: 1 | 2 | 5) => void;
}

/**
 * Backend-authoritative Simulation Control Deck.
 * Never optimistically fakes backend acceptance — every button dispatches an actual
 * `/api/v1/simulations/sessions*` REST call and reflects the returned SessionStateResponse.
 */
export function SimulationControlDeck({
  network,
  sessionState,
  isBusy,
  apiError,
  onCreateSession,
  onControl,
  onSpeedChange,
}: SimulationControlDeckProps) {
  const status = sessionState?.status ?? null;
  const isRunning = status === "RUNNING";
  const isPaused = status === "PAUSED";
  const isStopped = status === "STOPPED";
  const hasSession = sessionState !== null;

  const formattedUpdate = sessionState?.last_activity_at
    ? new Date(sessionState.last_activity_at).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

  return (
    <SpatialPanel provenance="simulated" className="p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Primary Lifecycle Controls */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Simulation lifecycle controls">
          <Button
            variant="violet-action"
            size="sm"
            onClick={onCreateSession}
            disabled={!network || isBusy}
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {hasSession ? "New Session" : "Create Session"}
          </Button>

          {hasSession && (isPaused || isStopped) && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onControl(isPaused ? "RESUME" : "START")}
              disabled={isBusy || isStopped}
              title={isStopped ? "Stopped sessions cannot restart; create a new session" : "Resume simulation"}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {isPaused ? "Resume" : "Start"}
            </Button>
          )}

          {hasSession && isRunning && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onControl("PAUSE")}
              disabled={isBusy}
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              Pause
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onControl("STEP")}
            disabled={!hasSession || isStopped || isBusy}
            title="Advance simulation by exactly 1 deterministic tick"
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            Step
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onControl("RESET")}
            disabled={!hasSession || isStopped || isBusy}
            title="Reset tick counter & clear active faults"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>

          <Button
            variant="destructive"
            size="sm"
            onClick={() => onControl("STOP")}
            disabled={!hasSession || isStopped || isBusy}
            title="Permanently stop this simulation session"
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            Stop
          </Button>
        </div>

        {/* Speed Selector & Live Metadata */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#070b14] p-0.5"
            role="group"
            aria-label="Simulation speed multiplier"
          >
            {SPEEDS.map((spd) => {
              const active = sessionState?.speed_multiplier === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  disabled={!hasSession || isStopped || isBusy}
                  onClick={() => onSpeedChange(spd)}
                  className={cn(
                    "rounded-md px-2 py-0.5 font-mono-tech text-[11px] transition-colors",
                    active
                      ? "bg-[#8b5cf6] text-white"
                      : "text-[#94a3b8] hover:text-white",
                    (!hasSession || isStopped || isBusy) && "cursor-not-allowed opacity-40",
                  )}
                >
                  {spd}x
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono-tech text-[11px] text-[#94a3b8]">
            <span>
              Tick:{" "}
              <strong className="text-white tabular-nums">
                {sessionState ? sessionState.current_tick : "—"}
              </strong>
            </span>
            <span>
              Seed:{" "}
              <strong className="text-white tabular-nums">
                {sessionState?.prng_seed ?? network?.default_seed ?? "—"}
              </strong>
            </span>
            <span>
              Updated: <strong className="text-white tabular-nums">{formattedUpdate}</strong>
            </span>
          </div>
        </div>
      </div>

      {sessionState?.auto_paused && (
        <div className="mt-2.5 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-1.5 text-[12px] text-[#fde68a]">
          Session auto-paused after 15 minutes of inactivity. Click <strong>Resume</strong> to continue.
        </div>
      )}

      {apiError && (
        <div
          role="alert"
          className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-1.5 text-[12px] text-[#fecaca]"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#f87171]" aria-hidden="true" />
          <span>{apiError}</span>
        </div>
      )}
    </SpatialPanel>
  );
}
