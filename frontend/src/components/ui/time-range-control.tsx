import * as React from "react";
import { Calendar, Clock } from "lucide-react";
import { cn } from "@/lib/cn";
import type { TimeWindow } from "@/lib/types";
import { Button } from "./button";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogContent,
} from "./dialog";
import { FormField, Input } from "./input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

export interface CustomTimeRange {
  startIso: string;
  endIso: string;
}

export interface TimeRangeControlProps {
  value: TimeWindow;
  onChange: (window: TimeWindow) => void;
  presets?: TimeWindow[];
  timezone?: string;
  allowCustomRange?: boolean;
  customRange?: CustomTimeRange | null;
  onCustomRangeChange?: (range: CustomTimeRange | null) => void;
  className?: string;
}

const DEFAULT_PRESETS: TimeWindow[] = ["15m", "1h", "6h", "24h", "7d"];

/**
 * Reusable Observation Time-Range Control (docs/design/06_COMPONENT_SPECIFICATION.md 2.19, UX-DEC-06).
 * - Desktop (>=640px): crisp radiogroup segmented preset pills + timezone indicator + optional Custom Range modal.
 * - Mobile (<640px): compact Select dropdown avoiding horizontal crowding.
 */
export function TimeRangeControl({
  value,
  onChange,
  presets = DEFAULT_PRESETS,
  timezone = "UTC",
  allowCustomRange = false,
  customRange = null,
  onCustomRangeChange,
  className,
}: TimeRangeControlProps) {
  const [customOpen, setCustomOpen] = React.useState(false);
  const [startInput, setStartInput] = React.useState(customRange?.startIso ?? "");
  const [endInput, setEndInput] = React.useState(customRange?.endIso ?? "");
  const [rangeError, setRangeError] = React.useState<string | null>(null);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startInput || !endInput) {
      setRangeError("Enter both a start and end date-time.");
      return;
    }
    const startMs = Date.parse(startInput);
    const endMs = Date.parse(endInput);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      setRangeError("End time must be after start time.");
      return;
    }
    setRangeError(null);
    onCustomRangeChange?.({ startIso: startInput, endIso: endInput });
    setCustomOpen(false);
  };

  return (
    <div className={cn("flex items-center gap-2", className)}>
      {/* Desktop segmented presets */}
      <div
        role="radiogroup"
        aria-label="Observation time range"
        className="hidden sm:inline-flex items-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5"
      >
        {presets.map((preset) => {
          const active = !customRange && value === preset;
          return (
            <button
              key={preset}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                onCustomRangeChange?.(null);
                onChange(preset);
              }}
              className={cn(
                "rounded-[4px] px-2.5 py-1 font-mono-tech text-[12px] transition-colors cursor-pointer",
                active
                  ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              {preset}
            </button>
          );
        })}
      </div>

      {/* Mobile compact select */}
      <div className="sm:hidden w-[138px]">
        <Select
          value={value}
          onValueChange={(v) => {
            onCustomRangeChange?.(null);
            onChange(v as TimeWindow);
          }}
        >
          <SelectTrigger aria-label="Observation time range" className="h-9 font-mono-tech text-[12px]">
            <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {presets.map((preset) => (
              <SelectItem key={preset} value={preset}>
                Last {preset}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {allowCustomRange && onCustomRangeChange && (
        <Button
          variant={customRange ? "secondary" : "outline"}
          size="sm"
          onClick={() => setCustomOpen(true)}
          aria-label="Select custom date range"
        >
          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden md:inline">{customRange ? "Custom Active" : "Custom"}</span>
        </Button>
      )}

      <span className="hidden lg:inline font-mono-tech text-[11px] text-[var(--text-muted)]">
        {timezone}
      </span>

      {allowCustomRange && onCustomRangeChange && (
        <Dialog open={customOpen} onOpenChange={setCustomOpen}>
          <DialogContent size="sm">
            <DialogHeader>
              <DialogTitle>Custom Observation Range ({timezone})</DialogTitle>
              <DialogDescription>
                Specify exact start and end timestamps for analytics or incident filtering.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleApplyCustom}>
              <DialogBody className="space-y-4">
                <FormField id="custom-range-start" label="Start Date & Time" required>
                  <Input
                    id="custom-range-start"
                    type="datetime-local"
                    mono
                    value={startInput}
                    onChange={(e) => setStartInput(e.target.value)}
                  />
                </FormField>
                <FormField
                  id="custom-range-end"
                  label="End Date & Time"
                  required
                  error={rangeError ?? undefined}
                >
                  <Input
                    id="custom-range-end"
                    type="datetime-local"
                    mono
                    value={endInput}
                    onChange={(e) => setEndInput(e.target.value)}
                    invalid={Boolean(rangeError)}
                  />
                </FormField>
              </DialogBody>
              <DialogFooter>
                {customRange && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      onCustomRangeChange(null);
                      setCustomOpen(false);
                    }}
                  >
                    Clear Custom
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={() => setCustomOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit">Apply Range</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
