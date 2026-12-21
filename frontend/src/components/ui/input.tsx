import * as React from "react";
import { AlertCircle, Eye, EyeOff, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  mono?: boolean;
  invalid?: boolean;
  unit?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, mono = false, invalid = false, unit, ...props }, ref) => {
    const baseClasses = cn(
      "flex h-9 w-full rounded-[var(--radius-md)] border bg-[var(--bg-inset)] px-3 text-[13px] max-sm:h-11 max-sm:text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-[120ms]",
      "focus-visible:outline-none focus-visible:border-[var(--border-focus)] focus-visible:ring-2 focus-visible:ring-[#60a5fa]/25",
      "disabled:cursor-not-allowed disabled:opacity-50",
      invalid ? "border-[#ef4444]" : "border-[var(--border-input)] hover:border-[#718bb5]",
      mono && "font-mono-tech",
      unit && "pr-12",
      className,
    );

    if (unit) {
      return (
        <div className="relative flex items-center">
          <input ref={ref} aria-invalid={invalid || undefined} className={baseClasses} {...props} />
          <span
            className="pointer-events-none absolute right-3 font-mono-tech text-[12px] text-[var(--text-muted)]"
            aria-hidden="true"
          >
            {unit}
          </span>
        </div>
      );
    }

    return <input ref={ref} aria-invalid={invalid || undefined} className={baseClasses} {...props} />;
  },
);
Input.displayName = "Input";

export const PasswordInput = React.forwardRef<HTMLInputElement, Omit<InputProps, "type">>(
  ({ className, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false);
    return (
      <div className="relative flex items-center">
        <Input
          ref={ref}
          type={visible ? "text" : "password"}
          className={cn("pr-10", className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-1.5 inline-flex h-7 w-7 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    );
  },
);
PasswordInput.displayName = "PasswordInput";

export interface SearchInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  value: string;
  onChange: (value: string) => void;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ value, onChange, placeholder = "Search...", className, ...props }, ref) => {
    return (
      <div className={cn("relative flex items-center", className)}>
        <Search
          className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <input
          ref={ref}
          role="searchbox"
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-input)] bg-[var(--bg-inset)] pl-9 pr-8 text-[13px] max-sm:h-11 max-sm:text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:border-[var(--border-focus)] focus-visible:ring-2 focus-visible:ring-[#60a5fa]/25"
          {...props}
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Clear search"
            className="absolute right-1.5 inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  },
);
SearchInput.displayName = "SearchInput";

export function FormField({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[12px] font-medium tracking-[0.01em] text-[var(--text-secondary)]"
      >
        {label}
        {required && <span className="ml-0.5 text-[#f87171]" aria-hidden="true">*</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="flex items-center gap-1.5 text-[12px] text-[#f87171]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[12px] text-[var(--text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
