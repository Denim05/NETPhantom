import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

export interface PaginationProps {
  /** 1-based current page index. */
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  loading?: boolean;
  className?: string;
}

function buildPageRange(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 5) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

/**
 * Reusable Pagination bar (docs/design/06_COMPONENT_SPECIFICATION.md 2.15, UX-DEC-06).
 * - Semantic <nav aria-label="Pagination"> with aria-current="page".
 * - Desktop: range summary + optional rows-per-page + numbered buttons.
 * - Mobile (<640px): compact "Page X of Y" between 44x44px touch Prev/Next buttons.
 */
export function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  loading = false,
  className,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safePage * pageSize);
  const pageNumbers = buildPageRange(safePage, totalPages);

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-[12.5px] text-[var(--text-secondary)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono-tech text-[12px]">
          {totalItems === 0
            ? "Showing 0 of 0"
            : `Showing ${startItem}–${endItem} of ${totalItems}`}
        </span>
        {onPageSizeChange && (
          <div className="hidden sm:flex items-center gap-2">
            <span className="text-[12px] text-[var(--text-muted)]">Rows</span>
            <Select
              value={String(pageSize)}
              onValueChange={(val) => onPageSizeChange(Number(val))}
              disabled={loading}
            >
              <SelectTrigger aria-label="Rows per page" className="h-8 w-[74px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((opt) => (
                  <SelectItem key={opt} value={String(opt)}>
                    {opt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={loading || safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
          className="max-sm:min-h-[44px] max-sm:min-w-[44px]"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Prev</span>
        </Button>

        {/* Desktop numbered page buttons */}
        <div className="hidden sm:flex items-center gap-1">
          {pageNumbers.map((entry, idx) =>
            entry === "ellipsis" ? (
              <span
                key={`ellipsis-${idx}`}
                className="px-1.5 font-mono-tech text-[12px] text-[var(--text-muted)]"
                aria-hidden="true"
              >
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                disabled={loading}
                aria-current={entry === safePage ? "page" : undefined}
                onClick={() => onPageChange(entry)}
                className={cn(
                  "inline-flex h-8 min-w-[32px] items-center justify-center rounded-[var(--radius-md)] px-2 font-mono-tech text-[12px] transition-colors cursor-pointer",
                  entry === safePage
                    ? "bg-[var(--accent-primary)] font-semibold text-white"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
                  "disabled:pointer-events-none disabled:opacity-50",
                )}
              >
                {entry}
              </button>
            ),
          )}
        </div>

        {/* Mobile compact page readout */}
        <span className="px-2 font-mono-tech text-[12px] text-[var(--text-primary)] sm:hidden">
          Page {safePage} of {totalPages}
        </span>

        <Button
          variant="outline"
          size="sm"
          disabled={loading || safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
          className="max-sm:min-h-[44px] max-sm:min-w-[44px]"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
