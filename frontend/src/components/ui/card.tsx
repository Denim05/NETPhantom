import * as React from "react";
import { cn } from "@/lib/cn";

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Optional 2px top provenance border rail per docs/design/04_INFORMATION_ARCHITECTURE.md */
  provenanceRail?: "real" | "simulated" | "demo" | "none";
}

export function Panel({
  className,
  provenanceRail = "none",
  children,
  ...props
}: PanelProps) {
  return (
    <div
      className={cn(
        "print-panel rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
        provenanceRail === "real" && "border-t-2 border-t-[#10b981]",
        provenanceRail === "simulated" && "border-t-2 border-t-[#8b5cf6]",
        provenanceRail === "demo" && "border-t-2 border-t-[#f59e0b]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function PanelHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function PanelTitle({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn("text-[14px] font-semibold tracking-[-0.005em] text-[var(--text-primary)]", className)}
      {...props}
    >
      {children}
    </h2>
  );
}

export function PanelBody({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("p-4", className)} {...props}>
      {children}
    </div>
  );
}
