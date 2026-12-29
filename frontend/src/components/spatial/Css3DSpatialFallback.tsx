import * as React from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/cn";
import type { HardwareAssetId } from "./hardware-registry";
import type { HardwareVisualState } from "./materials";
import { HardwareSchematicFallback } from "./HardwareSchematicFallback";

export type SpatialFallbackReason =
  | "webgl-unsupported"
  | "context-lost"
  | "release-failed"
  | "error-boundary"
  | "user-static-mode";

export interface Css3DSpatialFallbackProps {
  /** Human-readable module or environment title */
  environmentTitle: string;
  /** Why CSS 3D fallback is active */
  reason: SpatialFallbackReason;
  /** Optional hardware schematic to project onto the CSS 3D plinth */
  assetId?: HardwareAssetId;
  /** Hardware visual state for the schematic */
  status?: HardwareVisualState;
  /** Optional entity label */
  label?: string | null;
  /** Custom fallback visual content (replaces default hardware schematic) */
  children?: React.ReactNode;
  /** Safe manual retry handler; omitted when WebGL is fundamentally unsupported */
  onRetry3D?: () => void;
  /** Whether retry button is currently on cooldown or retrying */
  retryDisabled?: boolean;
  /** Remaining cooldown seconds if applicable */
  retryCooldownSeconds?: number;
  /** Whether reduced motion is active (disables perspective tilt) */
  reducedMotion?: boolean;
  /** Optional safe viewport inset classes for scrollable custom fallback stages */
  contentViewportClassName?: string;
  /** Optional max-width override for custom fallback card container */
  contentMaxWidthClassName?: string;
  className?: string;
}

const REASON_COPY: Record<SpatialFallbackReason, string> = {
  "webgl-unsupported": "WebGL unavailable — CSS 3D spatial stage active",
  "context-lost": "3D renderer paused — CSS 3D spatial view active",
  "release-failed": "3D context handoff locked — CSS 3D spatial view active",
  "error-boundary": "3D scene recovered safely — CSS 3D spatial view active",
  "user-static-mode": "Static CSS 3D spatial mode active",
};

/**
 * CSS 3D Perspective Spatial Fallback (ADR-038 / NP-P64-03 §5).
 *
 * Triggered ONLY by unsupported WebGL, failed bounded context restoration,
 * fail-closed teardown gate, ErrorBoundary recovery, or explicit user static mode.
 * NEVER triggered solely by prefers-reduced-motion.
 */
export function Css3DSpatialFallback({
  environmentTitle,
  reason,
  assetId = "NP-3D-GW-01",
  status = "NO_ACTIVE_AGENT",
  label,
  children,
  onRetry3D,
  retryDisabled = false,
  retryCooldownSeconds = 0,
  reducedMotion = false,
  contentViewportClassName,
  contentMaxWidthClassName,
  className,
}: Css3DSpatialFallbackProps) {
  const showRetry = Boolean(onRetry3D) && reason !== "webgl-unsupported";

  return (
    <div
      data-testid="css3d-spatial-fallback"
      data-fallback-reason={reason}
      className={cn(
        "relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#060911]",
        className,
      )}
      style={{ perspective: "1100px" }}
    >
      {/* Ambient spatial floor grid in CSS 3D perspective */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[-20%] bottom-[-18%] h-[62%] opacity-45"
        style={{
          transform: reducedMotion ? "none" : "rotateX(62deg)",
          transformOrigin: "50% 100%",
          backgroundImage:
            "linear-gradient(to right, rgba(96,165,250,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(96,165,250,0.14) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse at center, rgba(0,0,0,0.9) 20%, transparent 76%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at center, rgba(0,0,0,0.9) 20%, transparent 76%)",
        }}
      />

      {/* Subtle studio overhead radial key */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 52% at 50% 38%, rgba(37,99,235,0.14) 0%, rgba(6,9,17,0) 70%)",
        }}
      />

      {/* Layered CSS 3D plinth card inside safe scrollable viewport band */}
      <div
        data-testid="css3d-fallback-viewport"
        className={cn(
          "relative z-10 flex h-full w-full flex-col items-center overflow-y-auto px-4 py-5",
          contentViewportClassName ? "justify-start" : "justify-center",
          contentViewportClassName,
        )}
      >
        <div
          className={cn(
            "my-auto flex w-full flex-col items-center",
            contentMaxWidthClassName ?? "max-w-[460px]",
          )}
          style={{
            transform: reducedMotion ? "none" : "rotateX(1.5deg)",
            transformStyle: "preserve-3d",
          }}
        >
          <div className="w-full rounded-[16px] border border-white/[0.14] bg-[#0e1525]/88 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#1e2a42] pb-2">
              <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#93c5fd]">
                {environmentTitle}
              </span>
              <span className="rounded-full border border-white/10 bg-[#090e1a] px-2 py-0.5 font-mono-tech text-[9.5px] uppercase tracking-[0.08em] text-[#a3b3c9]">
                CSS 3D STAGE
              </span>
            </div>

            {children ? (
              children
            ) : (
              <HardwareSchematicFallback
                assetId={assetId}
                status={status}
                label={label}
                className="py-3"
              />
            )}
          </div>

          {/* Non-alarming status pill & optional safe Retry 3D Renderer button */}
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/[0.14] bg-[#0b111e]/92 px-3.5 py-1.5 text-[11px] text-[#cbd5e1] shadow-md"
          >
            <span className="font-mono-tech">{REASON_COPY[reason]}</span>
            {showRetry && (
              <button
                type="button"
                onClick={onRetry3D}
                disabled={retryDisabled}
                className={cn(
                  "inline-flex min-h-[28px] items-center gap-1.5 rounded-full border border-[#60a5fa]/40 bg-[#112240] px-2.5 py-0.5 font-mono-tech text-[10.5px] font-medium text-[#93c5fd] transition-colors",
                  "hover:bg-[#1d3560] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa]",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                )}
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                {retryCooldownSeconds > 0
                  ? `Retry 3D (${retryCooldownSeconds}s)`
                  : "Retry 3D Renderer"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
