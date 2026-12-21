import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/cn";

export function Toaster() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-label="Notifications"
      className="no-print pointer-events-none fixed inset-x-3 top-16 z-50 flex flex-col gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:w-[360px]"
    >
      {toasts.map((toast) => {
        const isAlert = toast.variant === "error";
        const Icon =
          toast.variant === "success"
            ? CheckCircle2
            : toast.variant === "warning"
              ? AlertTriangle
              : toast.variant === "error"
                ? AlertCircle
                : Info;
        return (
          <div
            key={toast.id}
            role={isAlert ? "alert" : "status"}
            aria-live={isAlert ? "assertive" : "polite"}
            className={cn(
              "pointer-events-auto flex items-start gap-2.5 rounded-[var(--radius-lg)] border bg-[var(--bg-elevated)] px-3.5 py-3 shadow-[var(--shadow-popover)]",
              toast.variant === "success" && "border-[#10b981]/60",
              toast.variant === "warning" && "border-[#f59e0b]/60",
              toast.variant === "error" && "border-[#ef4444]/70",
              toast.variant === "info" && "border-[var(--border-default)]",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 h-4 w-4 shrink-0",
                toast.variant === "success" && "text-[#34d399]",
                toast.variant === "warning" && "text-[#fbbf24]",
                toast.variant === "error" && "text-[#f87171]",
                toast.variant === "info" && "text-[#60a5fa]",
              )}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-[var(--text-primary)]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
