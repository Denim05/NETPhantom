import * as React from "react";
import { cn } from "@/lib/cn";
import type { TableDensity } from "@/lib/types";

export function TableContainer({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "w-full overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return <table className={cn("w-full border-collapse text-left text-[13px]", className)} {...props} />;
}

export function TableHead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        "sticky top-0 z-10 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[11.5px] font-medium uppercase tracking-[0.03em] text-[var(--text-muted)]",
        className,
      )}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("divide-y divide-[var(--border-subtle)]", className)} {...props} />;
}

export function TableRow({
  className,
  interactive = false,
  selected = false,
  ...props
}: React.HTMLAttributes<HTMLTableRowElement> & {
  interactive?: boolean;
  selected?: boolean;
}) {
  return (
    <tr
      className={cn(
        "transition-colors duration-[120ms]",
        interactive && "cursor-pointer hover:bg-[var(--bg-hover)]",
        selected && "bg-[#112240]",
        className,
      )}
      {...props}
    />
  );
}

export function TableHeaderCell({
  className,
  align = "left",
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" }) {
  return (
    <th
      scope="col"
      className={cn(
        "whitespace-nowrap px-3.5 py-2.5 font-medium",
        align === "right" && "text-right",
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({
  className,
  density = "comfortable",
  mono = false,
  align = "left",
  ...props
}: React.TdHTMLAttributes<HTMLTableCellElement> & {
  density?: TableDensity;
  mono?: boolean;
  align?: "left" | "right";
}) {
  return (
    <td
      className={cn(
        density === "compact" ? "px-3 py-2" : "px-3.5 py-2.5",
        mono && "font-mono-tech text-[12.5px]",
        align === "right" && "text-right",
        className,
      )}
      {...props}
    />
  );
}
