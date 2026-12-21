import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Circle,
  Clock,
  Lock,
  PauseCircle,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/cn";

export type OperationalStatus =
  | "ONLINE"
  | "HEALTHY"
  | "RUNNING"
  | "DEGRADED"
  | "CRITICAL"
  | "OFFLINE"
  | "NO_ACTIVE_AGENT"
  | "NO_ACTIVE_SIMULATION"
  | "LOCKED_IN_DEMO_SANDBOX"
  | "PAUSED"
  | "PENDING"
  | "REVOKED"
  | "UNAVAILABLE";

interface StatusIndicatorProps {
  status: string;
  label?: string;
  className?: string;
}

/**
 * WCAG 2.2 AA status indicator: ALWAYS pairs distinct icon/shape with explicit text label
 * (never communicates operational state using color alone).
 */
export function StatusIndicator({ status, label, className }: StatusIndicatorProps) {
  const normalized = status.toUpperCase();

  if (normalized === "ONLINE" || normalized === "HEALTHY" || normalized === "RUNNING" || normalized === "CONNECTED") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-[12px] font-medium text-[#34d399]",
          className,
        )}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label ?? normalized}</span>
      </span>
    );
  }

  if (normalized === "DEGRADED" || normalized === "PAUSED" || normalized === "PENDING") {
    const Icon = normalized === "PAUSED" ? PauseCircle : normalized === "PENDING" ? Clock : AlertTriangle;
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-[12px] font-medium text-[#fbbf24]",
          className,
        )}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label ?? normalized}</span>
      </span>
    );
  }

  if (normalized === "CRITICAL" || normalized === "FAILED" || normalized === "REVOKED") {
    const Icon = normalized === "REVOKED" ? Ban : XCircle;
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-[12px] font-medium text-[#f87171]",
          className,
        )}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label ?? normalized}</span>
      </span>
    );
  }

  if (normalized === "LOCKED_IN_DEMO_SANDBOX") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-[12px] font-medium text-[#fcd34d]",
          className,
        )}
      >
        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label ?? "LOCKED IN DEMO"}</span>
      </span>
    );
  }

  const displayLabel =
    label ??
    (normalized === "NO_ACTIVE_AGENT"
      ? "NO ACTIVE AGENT"
      : normalized === "NO_ACTIVE_SIMULATION"
        ? "NO ACTIVE SIMULATION"
        : normalized);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px] font-medium text-[#cbd5e1]",
        className,
      )}
    >
      <Circle className="h-3 w-3 shrink-0 text-[#7c8fa9]" aria-hidden="true" />
      <span>{displayLabel}</span>
    </span>
  );
}
