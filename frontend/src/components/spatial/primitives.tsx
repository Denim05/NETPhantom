import * as React from "react";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import type { HardwareVisualState } from "./materials";

/**
 * 1. ConnectionStatusLight — Physically calibrated hardware LED dot bound to real state.
 * Never animates pulse when OFFLINE, PENDING, REVOKED, or NO_ACTIVE_AGENT.
 */
export function ConnectionStatusLight({
  status,
  size = "md",
  className,
}: {
  status: HardwareVisualState | string;
  size?: "sm" | "md";
  className?: string;
}) {
  const normalized = status.toUpperCase();
  const isOnline = normalized === "ONLINE" || normalized === "RUNNING" || normalized === "OK";
  const isWarn = normalized === "PENDING" || normalized === "DEGRADED";
  const isCrit = normalized === "REVOKED" || normalized === "FAILED" || normalized === "ERROR";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        size === "sm" ? "h-2 w-2" : "h-2.5 w-2.5",
        className,
      )}
    >
      {isOnline && (
        <span className="absolute inline-flex h-full w-full rounded-full bg-[#10b981]/50 motion-safe:animate-ping" />
      )}
      <span
        className={cn(
          "relative inline-flex rounded-full",
          size === "sm" ? "h-2 w-2" : "h-2.5 w-2.5",
          isOnline
            ? "bg-[#10b981] shadow-[0_0_8px_rgba(16,185,129,0.75)]"
            : isWarn
              ? "bg-[#f59e0b]"
              : isCrit
                ? "bg-[#ef4444]"
                : "bg-[#475569]",
        )}
      />
    </span>
  );
}

/**
 * 2. HardwareStatusIndicator — Monospace hardware state beacon with LED + label.
 */
export function HardwareStatusIndicator({
  status,
  label,
  className,
}: {
  status: HardwareVisualState | string;
  label?: string;
  className?: string;
}) {
  const display = label ?? status.replace(/_/g, " ");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#0a101d]/85 px-3 py-1 font-mono-tech text-[11px] font-medium tracking-wide text-[#e2e8f0]",
        className,
      )}
    >
      <ConnectionStatusLight status={status} size="sm" />
      <span>{display}</span>
    </span>
  );
}

/**
 * 3. SpatialDivider — Subtle specular hairline separator (no heavy solid lines).
 */
export function SpatialDivider({ className }: { className?: string }) {
  return (
    <div
      role="separator"
      className={cn(
        "h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent",
        className,
      )}
    />
  );
}

/**
 * 4. SpatialPanel — Concept B Apple-Inspired Liquid Glass foundation panel.
 * Translucent atmospheric frame with luminous top refractive edge & automatic solid fallback.
 */
export function SpatialPanel({
  children,
  provenance,
  elevation = "base",
  className,
}: {
  children: React.ReactNode;
  provenance?: "real" | "simulated" | "demo";
  elevation?: "base" | "elevated";
  className?: string;
}) {
  const accentRail =
    provenance === "real"
      ? "before:bg-[#10b981]"
      : provenance === "simulated"
        ? "before:bg-[#8b5cf6]"
        : provenance === "demo"
          ? "before:bg-[#f59e0b]"
          : "";

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[18px] border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_20px_50px_rgba(0,0,0,0.42)]",
        elevation === "elevated"
          ? "bg-[#0e1526]/82 backdrop-blur-2xl"
          : "bg-[#0b111e]/78 backdrop-blur-xl",
        provenance && "before:absolute before:inset-y-4 before:left-0 before:w-[2.5px] before:rounded-r-full",
        accentRail,
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * 5. HardwareStage — Concept A Cinematic Obsidian Showcase Stage for 3D / static hardware.
 */
export function HardwareStage({
  children,
  header,
  footer,
  overlayLeft,
  overlayRight,
  className,
}: {
  children: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  overlayLeft?: React.ReactNode;
  overlayRight?: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-[20px] border border-white/[0.12] bg-[#050810] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_28px_72px_rgba(0,0,0,0.68)]",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_64%_50%_at_50%_20%,rgba(59,130,246,0.15),rgba(5,8,16,0.96)_72%)]"
      />
      <div className="relative">
        {header && (
          <div className="border-b border-white/[0.08] px-4 py-3.5 sm:px-6">{header}</div>
        )}
        <div className="relative">
          {children}
          {overlayLeft && (
            <div className="border-t border-white/[0.07] p-3 md:pointer-events-auto md:absolute md:left-4 md:top-4 md:z-10 md:border-t-0 md:p-0">
              {overlayLeft}
            </div>
          )}
          {overlayRight && (
            <div className="border-t border-white/[0.07] p-3 md:pointer-events-auto md:absolute md:right-4 md:top-4 md:z-10 md:border-t-0 md:p-0">
              {overlayRight}
            </div>
          )}
        </div>
        {footer && (
          <div className="border-t border-white/[0.08] bg-[#070b14]/85 px-4 py-3 backdrop-blur-md sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * 6. FloatingDataPanel — Depth-layered spatial glass callout that stacks cleanly on mobile.
 */
export function FloatingDataPanel({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.12] bg-[#090e1a]/82 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_12px_28px_rgba(0,0,0,0.45)] backdrop-blur-xl",
        className,
      )}
    >
      <div className="font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[#93c5fd]">
        {title}
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

/**
 * 7. GlassInspector — Focused floating glass inspector for technical metadata & diagnostics.
 */
export function GlassInspector({
  title,
  subtitle,
  badge,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <SpatialPanel elevation="elevated" className={cn("p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-[15px] font-semibold tracking-tight text-white">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-[12px] text-[#94a3b8]">{subtitle}</p>
          )}
        </div>
        {badge}
      </div>
      <SpatialDivider className="my-3.5" />
      {children}
    </SpatialPanel>
  );
}

/**
 * 8. DeviceIdentityPlate — Precision hardware nameplate for real/simulated hosts.
 */
export function DeviceIdentityPlate({
  modelCode,
  name,
  osLabel,
  runtimeVersion,
  status,
  provenanceLabel = "REAL_AGENT",
  readOnly = true,
  className,
}: {
  modelCode: string;
  name: string;
  osLabel: string;
  runtimeVersion: string;
  status: HardwareVisualState | string;
  provenanceLabel?: string;
  readOnly?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-[0.12em]">
          <span className="text-[#34d399]">{provenanceLabel}</span>
          <span className="text-[#475569]">·</span>
          <span className="text-[#93c5fd]">{modelCode}</span>
          {readOnly && (
            <>
              <span className="text-[#475569]">·</span>
              <span className="inline-flex items-center gap-1 text-[#cbd5e1]">
                <ShieldCheck className="h-3 w-3 text-[#34d399]" aria-hidden="true" />
                READ-ONLY
              </span>
            </>
          )}
        </div>
        <h2 className="mt-1 truncate font-display text-[18px] font-semibold tracking-tight text-white sm:text-[20px]">
          {name}
        </h2>
        <p className="mt-0.5 font-mono-tech text-[11.5px] text-[#94a3b8]">
          {osLabel} · {runtimeVersion}
        </p>
      </div>
      <HardwareStatusIndicator status={status} />
    </div>
  );
}

/**
 * 9. TelemetryOverlay — Opaque high-contrast numeric well nestled inside spatial glass.
 */
export function TelemetryOverlay({
  label,
  value,
  sublabel,
  tone = "default",
  className,
}: {
  label: string;
  value: string;
  sublabel?: string;
  tone?: "default" | "good" | "warn" | "muted";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.09] bg-[#080d18]/92 px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]",
        className,
      )}
    >
      <div className="text-[11px] font-medium text-[#94a3b8]">{label}</div>
      <div
        className={cn(
          "mt-1 font-mono-tech text-[16px] font-semibold tracking-tight sm:text-[17px]",
          tone === "good"
            ? "text-[#6ee7b7]"
            : tone === "warn"
              ? "text-[#fcd34d]"
              : tone === "muted"
                ? "text-[#64748b]"
                : "text-white",
        )}
      >
        {value}
      </div>
      {sublabel && (
        <div className="mt-0.5 truncate font-mono-tech text-[10.5px] text-[#64748b]">
          {sublabel}
        </div>
      )}
    </div>
  );
}

/**
 * 10. DiagnosticRail — Concept C precision stage-by-stage technical telemetry rail.
 */
export interface DiagnosticRailStage {
  code: string;
  title: string;
  status: HardwareVisualState | string;
  statusLabel: string;
  primaryMetric: string;
  secondaryMetric: string;
  note?: string | null;
}

export function DiagnosticRail({
  stages,
  className,
}: {
  stages: DiagnosticRailStage[];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 divide-y divide-white/[0.08] overflow-hidden rounded-[14px] border border-[#1e2c48] bg-[#070b15]/95 md:grid-cols-3 md:divide-x md:divide-y-0",
        className,
      )}
    >
      {stages.map((stage) => (
        <div key={stage.code} className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded bg-[#172554]/70 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-[#93c5fd]">
                {stage.code}
              </span>
              <span className="text-[12.5px] font-medium text-[#e2e8f0]">{stage.title}</span>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10.5px] text-[#cbd5e1]">
              <ConnectionStatusLight status={stage.status} size="sm" />
              {stage.statusLabel}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2 font-mono-tech">
            <span className="text-[15px] font-semibold text-white">{stage.primaryMetric}</span>
            <span className="text-[11.5px] text-[#94a3b8]">{stage.secondaryMetric}</span>
          </div>
          {stage.note && (
            <p className="mt-1.5 text-[11.5px] leading-snug text-[#94a3b8]">{stage.note}</p>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * 11. HardwareCameraControls — Segmented spatial lens selector for 3D inspection presets.
 */
export interface CameraPresetOption {
  id: string;
  code: string;
  label: string;
}

export function HardwareCameraControls({
  presets,
  value,
  onChange,
  className,
}: {
  presets: CameraPresetOption[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Hardware inspection camera preset"
      className={cn(
        "inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-full border border-white/[0.14] bg-[#070b14]/88 p-1 backdrop-blur-xl",
        className,
      )}
    >
      {presets.map((preset) => {
        const active = value === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onChange(preset.id)}
            aria-pressed={active}
            className={cn(
              "inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 font-mono-tech text-[11px] transition-all cursor-pointer sm:min-h-[30px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3b82f6]",
              active
                ? "bg-white/92 font-semibold text-[#090e1a] shadow-sm"
                : "text-[#cbd5e1] hover:bg-white/[0.08] hover:text-white",
            )}
          >
            <span className={cn("text-[9.5px]", active ? "text-[#1d4ed8]" : "text-[#60a5fa]")}>
              {preset.code}
            </span>
            <span>{preset.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * 12. TechnicalAnnotation — Compact precision coordinate / metadata callout pill.
 */
export function TechnicalAnnotation({
  tag,
  value,
  className,
}: {
  tag: string;
  value: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#090e1a]/85 px-2.5 py-1 font-mono-tech text-[10.5px]",
        className,
      )}
    >
      <span className="text-[#60a5fa]">{tag}</span>
      <span className="text-[#cbd5e1]">{value}</span>
    </span>
  );
}

/**
 * 13. SpatialToolbar — Liquid-glass action toolbar for module headers and controls.
 */
export function SpatialToolbar({
  left,
  right,
  className,
}: {
  left?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-white/[0.11] bg-[#0b111e]/80 px-4 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5">{left}</div>
      <div className="flex flex-wrap items-center gap-2">{right}</div>
    </div>
  );
}
