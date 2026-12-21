import * as React from "react";
import { cn } from "@/lib/cn";
import { GlassSurface } from "./glass-surface";

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Optional 2px top provenance border rail per docs/design/04_INFORMATION_ARCHITECTURE.md */
  provenanceRail?: "real" | "simulated" | "demo" | "none";
  /**
   * Surface mode per UX-DEC-04 / ADR-020:
   * Defaults strictly to "solid" so tables, chart wells, inputs, and Tier 1 evidence
   * never accidentally inherit backdrop-filter blur.
   */
  surface?: "solid" | "glass-l1" | "glass-l2";
}

export function Panel({
  className,
  provenanceRail = "none",
  surface = "solid",
  children,
  ...props
}: PanelProps) {
  if (surface === "glass-l1" || surface === "glass-l2") {
    return (
      <GlassSurface
        level={surface === "glass-l1" ? 1 : 2}
        provenanceSheen={provenanceRail}
        className={cn("print-panel", className)}
        {...props}
      >
        {children}
      </GlassSurface>
    );
  }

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
