import { cn } from "@/lib/cn";
import type { HardwareVisualState } from "./materials";
import { HARDWARE_ASSET_REGISTRY, type HardwareAssetId } from "./hardware-registry";
import { ConnectionStatusLight } from "./primitives";

interface HardwareSchematicFallbackProps {
  assetId: HardwareAssetId;
  status: HardwareVisualState;
  label?: string | null;
  reason?: string;
  className?: string;
}

/**
 * Tailored static hardware schematics for every asset in the 11-model NetPhantom catalog.
 * Designed intentionally for non-WebGL / context-loss / explicit static-mode CSS 3D fallbacks
 * with zero horizontal overflow at 360px and 390px viewports.
 */
export function HardwareSchematicFallback({
  assetId,
  status,
  label,
  reason,
  className,
}: HardwareSchematicFallbackProps) {
  const meta = HARDWARE_ASSET_REGISTRY[assetId];
  const isOnline = status === "ONLINE";

  return (
    <div
      role="img"
      aria-label={`${meta.name} (${meta.modelCode}) for ${label ?? "unassigned host"}, status ${status}`}
      className={cn(
        "flex h-full w-full flex-col items-center justify-center px-3 py-5 sm:px-5",
        className,
      )}
    >
      {/* Tailored Form-Factor Hardware Visual */}
      {assetId === "NP-3D-AP-01" ? (
        <div className="flex h-28 w-28 items-center justify-center rounded-full border border-white/15 bg-gradient-to-b from-[#253047] to-[#111723] shadow-[0_14px_30px_rgba(0,0,0,0.55)]">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[#3b82f6]/40 bg-[#0b111e]">
            <ConnectionStatusLight status={status} />
          </div>
        </div>
      ) : assetId === "NP-3D-RACK-01" || assetId === "NP-3D-WS-01" ? (
        <div className="w-32 rounded-lg border border-white/15 bg-gradient-to-b from-[#1a2233] to-[#0b101b] p-2.5 shadow-[0_14px_30px_rgba(0,0,0,0.55)]">
          <div className="space-y-1.5">
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="flex items-center justify-between rounded border border-white/10 bg-[#070b14] px-2 py-1.5"
              >
                <ConnectionStatusLight status={slot === 0 || isOnline ? status : "OFFLINE"} size="sm" />
                <span className="h-1.5 w-12 rounded-full bg-[#1e293b]" />
              </div>
            ))}
          </div>
        </div>
      ) : assetId === "NP-3D-LAP-01" ? (
        <div className="flex w-full max-w-[230px] flex-col items-center">
          <div className="flex h-24 w-44 flex-col justify-between rounded-t-lg border border-white/15 bg-gradient-to-b from-[#1e293b] to-[#0b1120] p-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[9px] text-[#93c5fd]">{meta.modelCode}</span>
              <ConnectionStatusLight status={status} size="sm" />
            </div>
            <div className="h-1 w-16 rounded-full bg-[#3b82f6]/60" />
          </div>
          <div className="h-2.5 w-52 rounded-b-md border border-t-0 border-white/15 bg-[#293548]" />
        </div>
      ) : assetId === "NP-3D-IOT-01" ? (
        <div className="flex flex-col items-center">
          <div className="flex gap-14">
            <div className="h-8 w-1.5 rounded-t-full bg-[#334155]" />
            <div className="h-8 w-1.5 rounded-t-full bg-[#334155]" />
          </div>
          <div className="flex w-44 items-center justify-between rounded-md border border-white/15 bg-gradient-to-b from-[#1f293d] to-[#0e1420] px-3 py-3 shadow-[0_12px_26px_rgba(0,0,0,0.5)]">
            <span className="font-mono-tech text-[10px] text-[#cbd5e1]">{meta.modelCode}</span>
            <ConnectionStatusLight status={status} />
          </div>
        </div>
      ) : assetId === "NP-3D-CGW-01" ? (
        /* 2U Dual-Blade Cloud Gateway / Upstream Edge (Simulated / Virtual Edge Only) */
        <div className="w-full max-w-[330px] overflow-hidden rounded-[8px] border border-[#60a5fa]/30 bg-gradient-to-b from-[#172136] to-[#0b101d] p-3 shadow-[0_14px_32px_rgba(0,0,0,0.62)] sm:max-w-[400px]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[#93c5fd]">
              {meta.modelCode} · VIRTUAL EDGE
            </span>
            <ConnectionStatusLight status={status} size="sm" />
          </div>
          {/* Upper QSFP28 fiber blade */}
          <div className="flex items-center justify-between gap-1.5 rounded border border-white/10 bg-[#080d18] px-2.5 py-2">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="flex h-5 flex-1 items-center justify-center rounded-[2px] border border-[#60a5fa]/40 bg-[#050811]"
              >
                <span
                  className={cn(
                    "h-1 w-3 rounded-full",
                    isOnline && idx < 3 ? "bg-[#38bdf8]" : "bg-[#1e293b]",
                  )}
                />
              </div>
            ))}
          </div>
          {/* Recessed smoked-glass optical bridge */}
          <div className="my-1.5 h-[2px] w-full rounded-full bg-gradient-to-r from-[#2563eb]/80 via-[#60a5fa]/90 to-[#8b5cf6]/70" />
          {/* Lower telemetry blade */}
          <div className="flex items-center justify-between rounded border border-white/10 bg-[#070b14] px-2.5 py-1.5 font-mono-tech text-[9px] text-[#94a3b8]">
            <span>OPTICAL BRIDGE</span>
            <span>{status}</span>
          </div>
        </div>
      ) : (
        /* 1U Enterprise Rack Appliance Faceplate (Gateway / Router / Switch / Firewall / Server) */
        <div className="w-full max-w-[330px] overflow-hidden rounded-[8px] border border-white/15 bg-gradient-to-b from-[#1d2638] to-[#101623] p-3 shadow-[0_14px_32px_rgba(0,0,0,0.58)] sm:max-w-[420px]">
          <div className="mb-2 h-[2px] w-full rounded-full bg-gradient-to-r from-[#3b82f6]/85 via-[#60a5fa]/45 to-[#8b5cf6]/60" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex shrink-0 items-center gap-2 rounded border border-white/10 bg-[#080d18] px-2 py-1.5">
              <ConnectionStatusLight status={status} size="sm" />
              <div className="text-left leading-tight">
                <div className="font-mono-tech text-[9.5px] font-semibold text-white">
                  {meta.modelCode}
                </div>
                <div className="font-mono-tech text-[8.5px] text-[#94a3b8]">{status}</div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
                const active = isOnline && idx < 5;
                const isWan = idx < 2;
                return (
                  <div
                    key={idx}
                    className="flex h-6 w-3.5 flex-col items-center justify-between rounded-[2px] border border-[#475569]/75 bg-[#060911] p-0.5 sm:h-7 sm:w-4.5"
                  >
                    <span
                      className={cn(
                        "h-1 w-1.5 rounded-[1px]",
                        active ? (isWan ? "bg-[#3b82f6]" : "bg-[#10b981]") : "bg-[#1e293b]",
                      )}
                    />
                    <span className="h-2.5 w-2 rounded-[1px] bg-[#0f172a]" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {reason && (
        <p className="mt-2.5 text-center font-mono-tech text-[10.5px] text-[#94a3b8]">
          {reason}
        </p>
      )}
    </div>
  );
}
