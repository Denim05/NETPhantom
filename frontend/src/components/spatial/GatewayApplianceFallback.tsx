import { cn } from "@/lib/cn";
import type { HardwareVisualState } from "./GatewayApplianceScene";

interface GatewayApplianceFallbackProps {
  status: HardwareVisualState;
  agentName?: string | null;
  reason?: string;
  className?: string;
}

function ledStyle(status: HardwareVisualState): string {
  switch (status) {
    case "ONLINE":
      return "bg-[#10b981] shadow-[0_0_8px_rgba(16,185,129,0.75)]";
    case "DEGRADED":
    case "PENDING":
      return "bg-[#f59e0b]";
    case "REVOKED":
      return "bg-[#ef4444]";
    default:
      return "bg-[#475569]";
  }
}

/**
 * Accessible static hardware faceplate representation used automatically on mobile
 * viewports (<768px), non-WebGL environments, or WebGL context-loss fallback.
 */
export function GatewayApplianceFallback({
  status,
  agentName,
  reason,
  className,
}: GatewayApplianceFallbackProps) {
  const portIndices = [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div
      role="img"
      aria-label={`NetPhantom NP-1U Local Monitoring Appliance (${agentName ?? "No active agent"}, status ${status})`}
      className={cn(
        "flex h-full w-full flex-col items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-gradient-to-b from-[#0d121d] to-[#080b12] px-4 py-6",
        className,
      )}
    >
      {/* Realistic 1U Brushed Faceplate Schematic */}
      <div className="w-full max-w-[440px] rounded-[6px] border border-[#2a3449] bg-gradient-to-b from-[#1a2233] to-[#111622] p-3.5 shadow-[0_14px_30px_rgba(0,0,0,0.55)]">
        <div className="mb-2.5 h-[2px] w-full rounded-full bg-gradient-to-r from-[#3b82f6]/80 via-[#60a5fa]/40 to-[#8b5cf6]/50" />
        <div className="flex items-center justify-between gap-3">
          {/* Status Module */}
          <div className="flex items-center gap-2 rounded border border-[#253047] bg-[#0a0f18] px-2.5 py-2">
            <span className={cn("h-2.5 w-2.5 rounded-full", ledStyle(status))} />
            <div className="text-left">
              <div className="font-mono-tech text-[10px] font-semibold tracking-wider text-[var(--text-primary)]">
                NP-1U
              </div>
              <div className="font-mono-tech text-[9px] text-[var(--text-muted)]">{status}</div>
            </div>
          </div>

          {/* 8 RJ45 Port Array */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5" aria-hidden="true">
            {portIndices.map((idx) => {
              const active = status === "ONLINE" && idx < 5;
              const isWan = idx < 2;
              return (
                <div
                  key={idx}
                  className="flex h-6 w-4 flex-col items-center justify-between rounded-[2px] border border-[#475569]/70 bg-[#070a10] p-0.5 sm:h-7 sm:w-5"
                >
                  <span
                    className={cn(
                      "h-1 w-1.5 rounded-[1px] sm:w-2",
                      active ? (isWan ? "bg-[#3b82f6]" : "bg-[#10b981]") : "bg-[#1e293b]",
                    )}
                  />
                  <span className="h-2.5 w-2.5 rounded-[1px] bg-[#0f172a] sm:h-3 sm:w-3" />
                </div>
              );
            })}
          </div>

          {/* SFP+ Uplinks */}
          <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
            <div className="h-6 w-6 rounded-[2px] border border-[#64748b]/70 bg-[#070a10]" />
            <div className="h-6 w-6 rounded-[2px] border border-[#64748b]/70 bg-[#070a10]" />
          </div>
        </div>
      </div>

      {reason && (
        <p className="mt-3 text-center font-mono-tech text-[11px] text-[var(--text-muted)]">
          {reason}
        </p>
      )}
    </div>
  );
}
