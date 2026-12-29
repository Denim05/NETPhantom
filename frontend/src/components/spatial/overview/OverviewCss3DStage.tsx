import { cn } from "@/lib/cn";
import {
  IconDnsResolver,
  IconEnterpriseGateway,
  IconProvenanceReal,
  IconProvenanceSim,
  IconSpectralNode,
} from "@/components/icons/netphantom-icons";
import { ConnectionStatusLight } from "@/components/spatial/primitives";
import {
  getSelectionEntityKey,
  type OverviewSelection,
} from "./overview-presets";
import type { OverviewChamberViewModel } from "./overview-view-model";

/**
 * Stage C — CSS 3D Perspective Stage Fallback for the Orbital Command Chamber.
 *
 * STRICT INVARIANT: ZERO Three.js / R3F / Drei imports.
 * Mounted inside Milestone 6.4.1 Css3DSpatialFallback ONLY when WebGL is unsupported,
 * bounded restoration fails, fail-closed teardown gate locks, or user enables static mode.
 * Preserves Twin-Wing Meridian architecture (ADR-041), honest 4-hop Real chain (P64-CRIT-01),
 * and full interactive selection without fetching any lazy 3D chunks.
 */
export function OverviewCss3DStage({
  viewModel,
  selection,
  onSelect,
}: {
  viewModel: OverviewChamberViewModel;
  selection: OverviewSelection;
  onSelect: (next: OverviewSelection) => void;
}) {
  const selectedKey = getSelectionEntityKey(selection);

  return (
    <div
      data-testid="overview-css3d-stage"
      className="space-y-3"
    >
      {/* Twin-Wing Provenance Meridian Layout */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_2px_1fr]">
        {/* Left Emerald Wing — REAL_AGENT */}
        <div
          className={cn(
            "rounded-xl border p-3",
            viewModel.isDemo
              ? "border-[#d97706]/45 bg-[#2d210b]/35"
              : "border-[#10b981]/30 bg-[#0b2922]/25",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6ee7b7]">
              <IconProvenanceReal size={14} />
              REAL WING
            </span>
            <span className="font-mono-tech text-[10.5px] text-[#cbd5e1] tabular-nums">
              {viewModel.real.readiness.score !== null
                ? `${viewModel.real.readiness.score} · ${viewModel.real.readiness.band}`
                : viewModel.isDemo
                  ? "LOCKED"
                  : "UNMEASURED"}
            </span>
          </div>

          {viewModel.isDemo ? (
            <p className="mt-2 font-mono-tech text-[11px] leading-relaxed text-[#fcd34d]">
              Frosted Amber Isolation Active · Zero REAL_AGENT queries issued in Demo Sandbox.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {viewModel.real.hardwareNodes.map((node) => {
                const active = selectedKey === node.entityKey;
                return (
                  <button
                    key={node.entityKey}
                    type="button"
                    onClick={() =>
                      onSelect({
                        kind: "device",
                        source: "REAL_AGENT",
                        entityKey: node.entityKey,
                        deviceId: node.deviceId ?? undefined,
                      })
                    }
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer",
                      active
                        ? "border-[#60a5fa] bg-[#112240]/80 text-white"
                        : "border-white/10 bg-[#090e1a]/80 text-[#cbd5e1] hover:border-white/20",
                    )}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <IconEnterpriseGateway size={14} className="shrink-0 text-[#34d399]" />
                      <span className="truncate font-mono-tech text-[11px]">{node.label}</span>
                    </span>
                    <ConnectionStatusLight status={node.status} size="sm" />
                  </button>
                );
              })}
              <div className="flex flex-wrap gap-1 pt-1">
                {viewModel.real.probeBoundaries.map((pb) => {
                  const active = selectedKey === pb.entityKey;
                  return (
                    <button
                      key={pb.entityKey}
                      type="button"
                      onClick={() => onSelect({ kind: "probe-boundary", hopKey: pb.hopKey })}
                      aria-pressed={active}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-0.5 font-mono-tech text-[9.5px] cursor-pointer",
                        active
                          ? "border-[#60a5fa] bg-[#112240] text-white"
                          : "border-white/15 bg-[#090e1a]/60 text-[#94a3b8] hover:text-white",
                      )}
                    >
                      <IconDnsResolver size={11} />
                      {pb.label.replace(" Boundary", "")}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Obsidian Provenance Meridian */}
        <div
          aria-hidden="true"
          className="hidden bg-gradient-to-b from-transparent via-[#334155] to-transparent sm:block"
        />

        {/* Right Electric-Violet Wing — SIMULATED_ENGINE */}
        <div className="rounded-xl border border-[#8b5cf6]/30 bg-[#22173d]/25 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-semibold uppercase tracking-[0.12em] text-[#c4b5fd]">
              <IconProvenanceSim size={14} />
              SIMULATED WING
            </span>
            <span className="font-mono-tech text-[10.5px] text-[#cbd5e1] tabular-nums">
              {viewModel.simulated.readiness.score !== null
                ? `${viewModel.simulated.readiness.score} · ${viewModel.simulated.readiness.band}`
                : "UNMEASURED"}
            </span>
          </div>

          {viewModel.simulated.visibleClusterNodes.length === 0 ? (
            <p className="mt-2 font-mono-tech text-[11px] text-[#94a3b8]">
              Standby plinths · No active simulation topology loaded.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {viewModel.simulated.visibleClusterNodes.slice(0, 4).map((node) => {
                const active = selectedKey === node.entityKey;
                return (
                  <button
                    key={node.entityKey}
                    type="button"
                    onClick={() =>
                      onSelect({
                        kind: "device",
                        source: "SIMULATED_ENGINE",
                        entityKey: node.entityKey,
                        deviceId: node.deviceId ?? undefined,
                      })
                    }
                    aria-pressed={active}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer",
                      active
                        ? "border-[#a78bfa] bg-[#22173d]/90 text-white"
                        : "border-white/10 bg-[#090e1a]/80 text-[#cbd5e1] hover:border-white/20",
                    )}
                  >
                    <span className="truncate font-mono-tech text-[11px]">{node.label}</span>
                    <ConnectionStatusLight status={node.status} size="sm" />
                  </button>
                );
              })}
              {viewModel.simulated.hiddenOverflowCount > 0 && (
                <div className="font-mono-tech text-[10px] text-[#a78bfa]">
                  +{viewModel.simulated.hiddenOverflowCount} more in PhantomSim
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* System Status Bridge Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090e1a]/85 px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] uppercase tracking-[0.1em] text-[#93c5fd]">
          <IconSpectralNode size={13} />
          System Bridge
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {viewModel.system.subsystems.map((sub) => (
            <button
              key={sub.key}
              type="button"
              onClick={() => onSelect({ kind: "subsystem", subsystem: sub.key })}
              className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] text-[#cbd5e1] hover:text-white cursor-pointer"
            >
              <ConnectionStatusLight status={sub.status} size="sm" />
              <span>{sub.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
