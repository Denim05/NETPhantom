import * as React from "react";
import { cn } from "@/lib/cn";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Canonical module header per docs/design/04_INFORMATION_ARCHITECTURE.md 2.3.
 * Space Grotesk 22px H1 + inline provenance badge + crisp technical subtitle + actions.
 */
export function PageHeader({ title, subtitle, badge, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="type-page-title text-[var(--text-primary)]">{title}</h1>
          {badge}
        </div>
        {subtitle && (
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{subtitle}</p>
        )}
      </div>
      {actions && (
        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
}
