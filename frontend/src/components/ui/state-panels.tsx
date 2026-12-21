import * as React from "react";
import {
  AlertTriangle,
  Construction,
  Info,
  Lock,
  RefreshCw,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-hover)]/80", className)}
    />
  );
}

export function EmptyState({
  icon: Icon = Info,
  title,
  description,
  action,
  secondaryAction,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-inset)]/50 px-5 py-8 text-center",
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-[14px] font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 max-w-[440px] text-[13px] leading-[1.45] text-[var(--text-secondary)]">
        {description}
      </p>
      {(action || secondaryAction) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export function ErrorPanel({
  title = "Unable to load operational data",
  message,
  requestId,
  onRetry,
  className,
}: {
  title?: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-[var(--radius-md)] border border-[#ef4444]/50 bg-[#341319]/60 p-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#f87171]" aria-hidden="true" />
          <div>
            <p className="text-[13px] font-semibold text-[#fca5a5]">{title}</p>
            <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">{message}</p>
            {requestId && (
              <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
                Request ID: {requestId}
              </p>
            )}
          </div>
        </div>
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}

export function PermissionGate({
  title = "Operator Login Required",
  description,
  onSwitchToOperator,
  className,
}: {
  title?: string;
  description: string;
  onSwitchToOperator?: () => void;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-[#d97706]/50 bg-[#2d210b]/50 px-5 py-7 text-center",
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[#d97706]/60 bg-[#2d210b] text-[#fcd34d]">
        <Lock className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-[14px] font-semibold text-[#fcd34d]">{title}</h3>
      <p className="mt-1 max-w-[460px] text-[13px] text-[var(--text-secondary)]">{description}</p>
      {onSwitchToOperator && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onSwitchToOperator}>
          Switch to Operator Login
        </Button>
      )}
    </div>
  );
}

export function OfflineBanner({
  title,
  detail,
  action,
  className,
}: {
  title: string;
  detail: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-2.5",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
        <div>
          <p className="text-[13px] font-medium text-[var(--text-primary)]">{title}</p>
          <p className="text-[12px] text-[var(--text-secondary)]">{detail}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

export function MilestoneReadinessBanner({
  phaseLabel,
  title,
  description,
  className,
}: {
  phaseLabel: string;
  title: string;
  description: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-start gap-3 rounded-[var(--radius-md)] border border-[#0284c7]/50 bg-[#112240]/70 px-4 py-3",
        className,
      )}
    >
      <Construction className="mt-0.5 h-4 w-4 shrink-0 text-[#38bdf8]" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-[#090e1a] px-1.5 py-0.5 font-mono-tech text-[10.5px] font-semibold uppercase tracking-wider text-[#93c5fd]">
            {phaseLabel}
          </span>
          <p className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</p>
        </div>
        <p className="mt-1 text-[12.5px] leading-[1.45] text-[var(--text-secondary)]">
          {description}
        </p>
      </div>
    </div>
  );
}
