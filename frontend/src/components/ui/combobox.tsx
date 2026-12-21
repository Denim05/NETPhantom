import * as React from "react";
import { Check, ChevronDown, FlaskConical, Radio, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import type { DataSourceType } from "@/lib/types";

export interface ComboboxOption {
  value: string;
  label: string;
  description?: string;
  provenance?: DataSourceType;
  disabled?: boolean;
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Accessible Searchable Combobox (docs/design/06_COMPONENT_SPECIFICATION.md 2.5, UX-DEC-06).
 * - Built natively with full ARIA combobox/listbox keyboard support (ArrowDown/ArrowUp/Enter/Escape).
 * - Renders Glass Level 3 popover surface with opaque search input inside for maximum readability.
 * - Supports explicit REAL_AGENT / SIMULATED_ENGINE provenance indicators per option.
 */
export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = "Select item…",
  searchPlaceholder = "Search options…",
  emptyMessage = "No matching items.",
  ariaLabel = "Select option",
  disabled = false,
  className,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const listboxId = React.useId();

  const selectedOption = options.find((opt) => opt.value === value) ?? null;

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)),
    );
  }, [options, query]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  React.useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const handleSelect = (opt: ComboboxOption) => {
    if (opt.disabled) return;
    onValueChange(opt.value);
    setOpen(false);
    setQuery("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length,
      );
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex]);
    }
  };

  return (
    <div ref={containerRef} className={cn("relative", className)} onKeyDown={handleKeyDown}>
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "inline-flex h-9 max-sm:h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-input)] bg-[var(--bg-inset)] px-3 text-[13px] text-[var(--text-primary)] transition-colors hover:border-[#718bb5]",
          "focus-visible:outline-none focus-visible:border-[var(--border-focus)] focus-visible:ring-2 focus-visible:ring-[#60a5fa]/25",
          "disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
        )}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {selectedOption?.provenance === "REAL_AGENT" && (
            <Radio className="h-3.5 w-3.5 shrink-0 text-[#6ee7b7]" aria-hidden="true" />
          )}
          {selectedOption?.provenance === "SIMULATED_ENGINE" && (
            <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
          )}
          <span className={cn("truncate", !selectedOption && "text-[var(--text-muted)]")}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className="glass-l3 absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-[var(--radius-lg)] border p-1.5 text-[var(--text-primary)]"
        >
          {/* Opaque recessed search input (never blurred) */}
          <div className="relative mb-1.5">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="h-8 max-sm:h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border-input)] bg-[var(--bg-inset)] pl-8 pr-2.5 text-[12.5px] max-sm:text-[16px] text-[var(--text-primary)] placeholder:text-[#7c8fa9] focus-visible:border-[var(--border-focus)] focus-visible:outline-none"
            />
          </div>

          <ul
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="max-h-60 overflow-y-auto space-y-0.5"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-2.5 text-center text-[12.5px] text-[var(--text-secondary)]">
                {emptyMessage}
              </li>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={opt.value}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(opt)}
                    className={cn(
                      "flex min-h-[34px] max-sm:min-h-[44px] cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[13px] transition-colors",
                      isActive && "bg-[var(--bg-hover)]",
                      opt.disabled && "pointer-events-none opacity-50",
                    )}
                  >
                    <Check
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 text-[#60a5fa]",
                        isSelected ? "opacity-100" : "opacity-0",
                      )}
                      aria-hidden="true"
                    />
                    {opt.provenance === "REAL_AGENT" && (
                      <Radio className="h-3.5 w-3.5 shrink-0 text-[#6ee7b7]" aria-hidden="true" />
                    )}
                    {opt.provenance === "SIMULATED_ENGINE" && (
                      <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-[var(--text-primary)]">
                        {opt.label}
                      </div>
                      {opt.description && (
                        <div className="truncate font-mono-tech text-[11px] text-[var(--text-secondary)]">
                          {opt.description}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
