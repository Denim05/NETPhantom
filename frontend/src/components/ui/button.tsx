import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] font-medium transition-colors duration-[120ms] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)] disabled:pointer-events-none disabled:opacity-50 active:scale-[0.99] cursor-pointer select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--accent-primary)] text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]",
        secondary:
          "border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
        outline:
          "border border-[var(--border-input)] bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
        ghost:
          "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
        destructive:
          "bg-[var(--status-critical)] text-[var(--text-on-accent)] hover:bg-[var(--status-critical-hover)]",
        "destructive-ghost":
          "bg-transparent text-[#fca5a5] hover:bg-[#341319] hover:text-[#fecaca]",
        "violet-action":
          "bg-[var(--accent-violet)] text-[var(--text-on-accent)] hover:bg-[#5b21b6]",
      },
      size: {
        sm: "h-7 min-h-[28px] px-2.5 text-[12px]",
        md: "h-9 min-h-[36px] px-3.5 text-[13px] max-sm:min-h-[44px]",
        lg: "h-11 min-h-[44px] px-5 text-[14px]",
        icon: "h-9 w-9 min-h-[36px] min-w-[36px] p-0 max-lg:h-11 max-lg:w-11 max-lg:min-h-[44px] max-lg:min-w-[44px]",
        "icon-sm":
          "h-7 w-7 min-h-[28px] min-w-[28px] p-0 max-lg:h-11 max-lg:w-11 max-lg:min-h-[44px] max-lg:min-w-[44px]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, type = "button", ...props }, ref) => {
    if (asChild) {
      return (
        <Slot
          ref={ref}
          className={cn(buttonVariants({ variant, size }), className)}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
        {children}
      </button>
    );
  },
);

Button.displayName = "Button";
