import { cn } from "@/lib/cn";
import { HARDWARE_ASSET_REGISTRY, type HardwareAssetId } from "./hardware-registry";
import type { HardwareVisualState } from "./materials";
import { ConnectionStatusLight } from "./primitives";

export interface ReadinessResult {
  score: number | null;
  band: "OPTIMAL" | "DEGRADED" | "CRITICAL" | "UNMEASURED";
  summary: string;
  formulaDisclosure: string;
}

/**
 * Transparent, deterministic Network Readiness calculation strictly derived from
 * real measured gateway, DNS, and ICMP probe results.
 * Returns score=null ("UNMEASURED") whenever the agent is offline or required probe
 * evidence is absent — NEVER fabricates a readiness score.
 */
export function computeDeterministicReadiness(input: {
  agentOnline: boolean;
  gatewayRttMs: number | null;
  dnsRcode: string | null;
  dnsRttMs: number | null;
  latencyAvgMs: number | null;
  packetLossPct: number | null;
}): ReadinessResult {
  const formulaDisclosure =
    "Deterministic score = 100 - gateway penalty - DNS penalty - packet loss (1.5x%) - excess edge RTT; null when unmeasured.";

  if (
    !input.agentOnline ||
    (input.gatewayRttMs === null && input.dnsRcode === null && input.latencyAvgMs === null)
  ) {
    return {
      score: null,
      band: "UNMEASURED",
      summary: "Awaiting verified gateway, DNS, and ICMP probe evidence.",
      formulaDisclosure,
    };
  }

  let score = 100;
  if (input.gatewayRttMs === null) {
    score -= 35;
  } else {
    score -= Math.min(15, input.gatewayRttMs / 10);
  }

  if (input.dnsRcode !== null && input.dnsRcode !== "NOERROR") {
    score -= 30;
  } else if (input.dnsRttMs !== null) {
    score -= Math.min(10, input.dnsRttMs / 25);
  }

  if (input.packetLossPct !== null) {
    score -= Math.min(35, input.packetLossPct * 1.5);
  }

  if (input.latencyAvgMs !== null && input.latencyAvgMs > 20) {
    score -= Math.min(15, (input.latencyAvgMs - 20) / 8);
  }

  const rounded = Math.max(0, Math.min(100, Math.round(score)));
  const band: ReadinessResult["band"] =
    rounded >= 80 ? "OPTIMAL" : rounded >= 50 ? "DEGRADED" : "CRITICAL";

  return {
    score: rounded,
    band,
    summary:
      band === "OPTIMAL"
        ? "Gateway, DNS, and edge latency within nominal thresholds."
        : band === "DEGRADED"
          ? "Elevated latency, DNS delay, or partial packet loss detected."
          : "Severe connectivity degradation across measured probe stages.",
    formulaDisclosure,
  };
}

/**
 * Orbit-inspired sculptural circular/radial Network Health Gauge with precision
 * calibration ticks, editorial tabular numeral, and honest UNMEASURED fallback.
 */
export function RadialHealthGauge({
  score,
  band,
  label = "Network Readiness",
  sublabel,
  size = 168,
  className,
}: {
  score: number | null;
  band: ReadinessResult["band"];
  label?: string;
  sublabel?: string;
  size?: number;
  className?: string;
}) {
  const strokeWidth = 9;
  const radius = (size - strokeWidth * 2 - 16) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = score === null ? 0 : Math.max(0, Math.min(100, score));
  const dashOffset = circumference * (1 - clamped / 100);

  const strokeColor =
    band === "OPTIMAL"
      ? "#10b981"
      : band === "DEGRADED"
        ? "#f59e0b"
        : band === "CRITICAL"
          ? "#ef4444"
          : "#334155";

  const tickAngles = Array.from({ length: 24 }, (_, i) => i * 15);

  return (
    <div
      role="meter"
      aria-label={`${label}: ${score !== null ? `${score} out of 100 (${band})` : "Unmeasured"}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={score ?? undefined}
      aria-valuetext={score !== null ? `${score}% ${band}` : "Unmeasured"}
      className={cn("relative inline-flex flex-col items-center justify-center", className)}
    >
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          aria-hidden="true"
        >
          {/* Outer precision calibration ticks */}
          {tickAngles.map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const rOuter = center - 2;
            const rInner = center - (deg % 90 === 0 ? 8 : 5);
            return (
              <line
                key={deg}
                x1={center + rInner * Math.cos(rad)}
                y1={center + rInner * Math.sin(rad)}
                x2={center + rOuter * Math.cos(rad)}
                y2={center + rOuter * Math.sin(rad)}
                stroke="rgba(148,163,184,0.28)"
                strokeWidth={deg % 90 === 0 ? 1.5 : 1}
              />
            );
          })}

          {/* Track ring */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="rgba(148,163,184,0.14)"
            strokeWidth={strokeWidth}
          />

          {/* Value arc */}
          {score !== null && (
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                transition: "stroke-dashoffset var(--motion-data, 280ms) var(--easing-spatial, ease-out)",
              }}
            />
          )}
        </svg>

        {/* Center editorial numeral */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#94a3b8]">
            {band}
          </span>
          <span className="mt-0.5 font-display text-[36px] font-semibold leading-none tracking-tight text-white tabular-nums">
            {score !== null ? score : "—"}
          </span>
          <span className="mt-1 font-mono-tech text-[10px] text-[#64748b]">{label}</span>
        </div>
      </div>

      {sublabel && (
        <p className="mt-2 max-w-[220px] text-center text-[11.5px] leading-snug text-[#94a3b8]">
          {sublabel}
        </p>
      )}
    </div>
  );
}

/**
 * Orbit-inspired editorial telemetry metric tile: large sculptural tabular numeral,
 * subtle unit suffix, clean breathing room, opaque readable background.
 */
export function EditorialStatTile({
  label,
  value,
  unit,
  sublabel,
  accent = "neutral",
  className,
}: {
  label: string;
  value: string;
  unit?: string;
  sublabel?: string;
  accent?: "neutral" | "emerald" | "blue" | "violet" | "amber";
  className?: string;
}) {
  const accentBar =
    accent === "emerald"
      ? "bg-[#10b981]"
      : accent === "blue"
        ? "bg-[#3b82f6]"
        : accent === "violet"
          ? "bg-[#8b5cf6]"
          : accent === "amber"
            ? "bg-[#f59e0b]"
            : "bg-[#475569]";

  return (
    <div
      className={cn(
        "rounded-2xl border border-white/[0.1] bg-[#080d18]/92 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-medium tracking-wide text-[#94a3b8]">{label}</span>
        <span aria-hidden="true" className={cn("h-1.5 w-5 rounded-full opacity-80", accentBar)} />
      </div>
      <div className="mt-2.5 flex items-baseline gap-1.5 tabular-nums">
        <span className="font-display text-[26px] font-semibold leading-none tracking-tight text-white sm:text-[28px]">
          {value}
        </span>
        {unit && value !== "—" && (
          <span className="font-mono-tech text-[12px] text-[#94a3b8]">{unit}</span>
        )}
      </div>
      {sublabel && (
        <div className="mt-1.5 truncate font-mono-tech text-[11px] text-[#64748b]">{sublabel}</div>
      )}
    </div>
  );
}

/**
 * Presentation Mode 3: Compact Hardware Indicator pill for dense lists & headers.
 */
export function CompactHardwareIndicator({
  assetId,
  status,
  hostName,
  className,
}: {
  assetId: HardwareAssetId;
  status: HardwareVisualState;
  hostName?: string;
  className?: string;
}) {
  const meta = HARDWARE_ASSET_REGISTRY[assetId];
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2.5 rounded-xl border border-white/[0.11] bg-[#0a101d]/90 px-3 py-2",
        className,
      )}
    >
      <ConnectionStatusLight status={status} size="sm" />
      <div className="min-w-0 leading-tight">
        <div className="truncate font-mono-tech text-[11px] font-semibold text-white">
          {hostName ?? meta.name}
        </div>
        <div className="font-mono-tech text-[9.5px] text-[#94a3b8]">
          {meta.modelCode} · {status}
        </div>
      </div>
    </div>
  );
}

/**
 * Minimal Orbit-style signal telemetry bar (renders muted track when ratio is null).
 */
export function SignalArcStrip({
  label,
  valueText,
  fillRatio,
  tone = "blue",
}: {
  label: string;
  valueText: string;
  fillRatio: number | null;
  tone?: "emerald" | "blue" | "violet" | "amber";
}) {
  const clamped = fillRatio === null ? 0 : Math.max(4, Math.min(100, Math.round(fillRatio * 100)));
  const barColor =
    tone === "emerald"
      ? "bg-[#10b981]"
      : tone === "violet"
        ? "bg-[#8b5cf6]"
        : tone === "amber"
          ? "bg-[#f59e0b]"
          : "bg-[#3b82f6]";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11.5px]">
        <span className="text-[#94a3b8]">{label}</span>
        <span className="font-mono-tech font-medium text-white tabular-nums">{valueText}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
        {fillRatio !== null && (
          <div
            className={cn("h-full rounded-full", barColor)}
            style={{
              width: `${clamped}%`,
              transition: "width var(--motion-data, 280ms) var(--easing-spatial, ease-out)",
            }}
          />
        )}
      </div>
    </div>
  );
}
