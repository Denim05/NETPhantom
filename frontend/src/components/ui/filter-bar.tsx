import * as React from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DrawerContent,
} from "./dialog";
import { SearchInput } from "./input";

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  /** Number of currently active non-default facets (shown as badge on mobile & Clear All). */
  activeFilterCount?: number;
  onClearAll?: () => void;
  /** Facet controls (Selects, toggles) rendered inline on desktop and in a Bottom Sheet on <768px. */
  facets?: React.ReactNode;
  /** Right-aligned utility controls (e.g., density toggle, export button). */
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Reusable Facet Filter Bar (docs/design/06_COMPONENT_SPECIFICATION.md 2.18, UX-DEC-06).
 * - Desktop (>=768px): inline Search + facet controls + Clear All + right actions.
 * - Mobile (<768px): full-width Search + "Filters (N)" trigger opening an 85vh Bottom Sheet
 *   with >= 44px touch targets and zero horizontal overflow.
 */
export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search…",
  searchAriaLabel = "Filter items",
  activeFilterCount = 0,
  onClearAll,
  facets,
  actions,
  className,
}: FilterBarProps) {
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);

  return (
    <section
      aria-label="Filters"
      className={cn(
        "flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:justify-between",
        className,
      )}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {onSearchChange !== undefined && (
          <div className="w-full md:w-[260px] lg:w-[300px]">
            <SearchInput
              value={searchValue ?? ""}
              onChange={onSearchChange}
              placeholder={searchPlaceholder}
              aria-label={searchAriaLabel}
            />
          </div>
        )}

        {/* Desktop inline facets */}
        {facets && <div className="hidden md:flex md:flex-wrap md:items-center md:gap-2">{facets}</div>}

        {/* Mobile bottom-sheet facet trigger */}
        {facets && (
          <div className="flex w-full items-center gap-2 md:hidden">
            <Button
              variant="outline"
              size="md"
              onClick={() => setMobileFiltersOpen(true)}
              className="flex-1 justify-center"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </Button>
            {activeFilterCount > 0 && onClearAll && (
              <Button variant="ghost" size="md" onClick={onClearAll}>
                <X className="h-4 w-4" aria-hidden="true" />
                Clear
              </Button>
            )}
          </div>
        )}

        {/* Desktop Clear All */}
        {activeFilterCount > 0 && onClearAll && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearAll}
            className="hidden md:inline-flex text-[var(--text-secondary)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters ({activeFilterCount})
          </Button>
        )}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}

      {/* Mobile Facets Bottom Sheet */}
      {facets && (
        <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
          <DrawerContent side="right">
            <DialogHeader>
              <DialogTitle>Filter Controls</DialogTitle>
              <DialogDescription>
                Narrow results by status, provenance, or severity.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <div className="flex flex-col gap-3">{facets}</div>
            </DialogBody>
            <DialogFooter>
              {onClearAll && (
                <Button
                  variant="outline"
                  onClick={() => {
                    onClearAll();
                    setMobileFiltersOpen(false);
                  }}
                >
                  Reset Filters
                </Button>
              )}
              <Button onClick={() => setMobileFiltersOpen(false)}>Apply Filters</Button>
            </DialogFooter>
          </DrawerContent>
        </Dialog>
      )}
    </section>
  );
}
