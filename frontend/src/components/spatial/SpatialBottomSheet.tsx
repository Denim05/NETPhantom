import * as React from "react";
import { ChevronDown, ChevronUp, Minus } from "lucide-react";
import { cn } from "@/lib/cn";

export type BottomSheetSnap = "peek" | "half" | "expanded";

export interface SpatialBottomSheetProps {
  /** Accessible name for the sheet region/dialog */
  title: string;
  /** Optional subtitle or count shown in the header */
  subtitle?: string;
  /** Controlled snap state */
  snap?: BottomSheetSnap;
  /** Initial uncontrolled snap state (defaults to "half") */
  defaultSnap?: BottomSheetSnap;
  /** Fired whenever snap state changes (used by SpatialEnvironmentShell to pause 3D when "expanded") */
  onSnapChange?: (snap: BottomSheetSnap) => void;
  /** Optional badge or action in the sheet header */
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const SNAP_ORDER: BottomSheetSnap[] = ["peek", "half", "expanded"];

const SNAP_HEIGHT_CLASSES: Record<BottomSheetSnap, string> = {
  peek: "h-[24vh] min-h-[148px] max-h-[220px]",
  half: "h-[52vh] min-h-[280px] max-h-[540px]",
  expanded: "h-[86vh] min-h-[420px] max-h-[92vh]",
};

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

/**
 * Accessible Mobile Spatial Glass Bottom Sheet (ADR-038 / NP-P64-08 / NP-P64-10 / P1-01).
 *
 * WCAG 2.2 Level AA modal & non-modal semantics:
 *  - SC 2.5.7 (Dragging Movements): Explicit 1-click/keyboard Peek / Half / Expanded buttons.
 *  - SC 2.5.8 (Target Size): >= 44x44px touch targets on mobile snap controls.
 *  - SC 2.1.1 / 2.1.2 / 2.4.3 / 4.1.2: When expanded, switches to modal role="dialog"
 *    (aria-modal="true"), renders an interaction-blocking backdrop, places initial focus
 *    inside the modal, traps Tab / Shift+Tab focus, preserves Escape collapse to "half",
 *    and restores focus to the triggering control upon collapse.
 */
export function SpatialBottomSheet({
  title,
  subtitle,
  snap: controlledSnap,
  defaultSnap = "half",
  onSnapChange,
  headerRight,
  children,
  className,
}: SpatialBottomSheetProps) {
  const [uncontrolledSnap, setUncontrolledSnap] = React.useState<BottomSheetSnap>(defaultSnap);
  const currentSnap = controlledSnap ?? uncontrolledSnap;

  const dragStartYRef = React.useRef<number | null>(null);
  const modalRootRef = React.useRef<HTMLDivElement>(null);
  const sheetRef = React.useRef<HTMLElement>(null);
  const triggerElementRef = React.useRef<HTMLElement | null>(null);
  const prevSnapRef = React.useRef<BottomSheetSnap>(currentSnap);
  const inertSnapshotsRef = React.useRef<
    Array<{
      el: HTMLElement;
      prevInert: boolean;
      prevAriaHidden: string | null;
    }>
  >([]);

  const restoreBackgroundElements = React.useCallback(() => {
    const snapshots = inertSnapshotsRef.current;
    inertSnapshotsRef.current = [];
    for (const { el, prevInert, prevAriaHidden } of snapshots) {
      el.inert = prevInert;
      if (prevAriaHidden === null) {
        el.removeAttribute("aria-hidden");
      } else {
        el.setAttribute("aria-hidden", prevAriaHidden);
      }
    }
  }, []);

  const isolateBackgroundElements = React.useCallback(() => {
    restoreBackgroundElements();
    const modalRoot = modalRootRef.current;
    if (!modalRoot || typeof document === "undefined") return;

    // Walk up from modalRoot to document.body and mark every sibling subtree that does
    // not contain modalRoot as both inert and aria-hidden="true" (P1 modal isolation).
    const snapshots: Array<{
      el: HTMLElement;
      prevInert: boolean;
      prevAriaHidden: string | null;
    }> = [];

    let current: HTMLElement | null = modalRoot;
    while (current && current.parentElement && current !== document.body) {
      const parent: HTMLElement = current.parentElement;
      for (const child of Array.from(parent.children)) {
        if (child === current || !(child instanceof HTMLElement)) continue;
        snapshots.push({
          el: child,
          prevInert: Boolean(child.inert),
          prevAriaHidden: child.getAttribute("aria-hidden"),
        });
        child.inert = true;
        child.setAttribute("aria-hidden", "true");
      }
      current = parent;
    }

    inertSnapshotsRef.current = snapshots;
  }, [restoreBackgroundElements]);

  const setSnap = React.useCallback(
    (next: BottomSheetSnap) => {
      // Capture the triggering element immediately before expanding into modal dialog
      if (next === "expanded" && currentSnap !== "expanded" && typeof document !== "undefined") {
        const active = document.activeElement;
        if (active instanceof HTMLElement) {
          triggerElementRef.current = active;
        }
      }
      if (controlledSnap === undefined) {
        setUncontrolledSnap(next);
      }
      onSnapChange?.(next);
    },
    [controlledSnap, currentSnap, onSnapChange],
  );

  // Initial focus placement + background inert/aria-hidden isolation when entering "expanded",
  // and deterministic restoration BEFORE returning focus to the triggering control on collapse.
  React.useEffect(() => {
    const prev = prevSnapRef.current;
    prevSnapRef.current = currentSnap;

    if (currentSnap === "expanded" && prev !== "expanded") {
      if (!triggerElementRef.current && typeof document !== "undefined") {
        const active = document.activeElement;
        if (active instanceof HTMLElement && !sheetRef.current?.contains(active)) {
          triggerElementRef.current = active;
        }
      }
      isolateBackgroundElements();
      const focusables = getFocusableElements(sheetRef.current);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        sheetRef.current?.focus();
      }
    } else if (prev === "expanded" && currentSnap !== "expanded") {
      // Restore background inert/aria-hidden FIRST so trigger.focus() succeeds reliably
      restoreBackgroundElements();
      const trigger = triggerElementRef.current;
      triggerElementRef.current = null;
      if (trigger && typeof trigger.focus === "function" && trigger.isConnected) {
        trigger.focus();
      }
    }
  }, [currentSnap, isolateBackgroundElements, restoreBackgroundElements]);

  // Ensure background DOM is always restored on unmount
  React.useEffect(() => {
    return () => {
      restoreBackgroundElements();
    };
  }, [restoreBackgroundElements]);

  // Modal keyboard & focus-containment guard:
  //  - Escape collapses expanded -> half
  //  - Tab / Shift+Tab traps focus inside dialog
  //  - focusin redirects any background focus attempt back into the modal dialog
  React.useEffect(() => {
    if (currentSnap !== "expanded") return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSnap("half");
        return;
      }

      if (e.key === "Tab") {
        const container = sheetRef.current;
        if (!container) return;
        const focusables = getFocusableElements(container);
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const container = sheetRef.current;
      const target = e.target;
      if (!container || !(target instanceof Node) || container.contains(target)) {
        return;
      }
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [currentSnap, setSnap]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = e.clientY - dragStartYRef.current;
    dragStartYRef.current = null;

    const idx = SNAP_ORDER.indexOf(currentSnap);
    if (deltaY < -36 && idx < SNAP_ORDER.length - 1) {
      setSnap(SNAP_ORDER[idx + 1]);
    } else if (deltaY > 36 && idx > 0) {
      setSnap(SNAP_ORDER[idx - 1]);
    }
  };

  const isExpanded = currentSnap === "expanded";

  return (
    <div ref={modalRootRef} className="contents">
      {/* Modal backdrop blocks background pointer interaction when expanded (P1-01) */}
      {isExpanded && (
        <div
          data-testid="spatial-bottom-sheet-backdrop"
          aria-hidden="true"
          onClick={() => setSnap("half")}
          className="fixed inset-0 z-30 bg-[#060911]/65 backdrop-blur-[2px]"
        />
      )}

      <section
        ref={sheetRef}
        tabIndex={isExpanded ? -1 : undefined}
        role={isExpanded ? "dialog" : "region"}
        aria-modal={isExpanded ? true : undefined}
        aria-label={title}
        aria-expanded={isExpanded}
        data-testid="spatial-bottom-sheet"
        data-snap={currentSnap}
        className={cn(
          "glass-l3 z-40 flex w-full flex-col overflow-hidden rounded-t-[20px] border border-b-0 border-white/[0.18] bg-[#0c1322]/90 shadow-[0_-18px_48px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.16)] transition-[height] duration-[220ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa]",
          isExpanded ? "fixed inset-x-0 bottom-0" : "relative",
          SNAP_HEIGHT_CLASSES[currentSnap],
          className,
        )}
      >
        {/* Drag handle zone + accessible snap controls (WCAG 2.2 SC 2.5.7 & 2.5.8 >= 44x44px) */}
        <div
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          className="flex shrink-0 cursor-grab flex-col border-b border-[#1e2a42] px-3 pt-2 pb-2 active:cursor-grabbing"
        >
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#475569]/80"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate font-display text-[14px] font-semibold tracking-tight text-[#f1f5f9]">
                {title}
              </h2>
              {subtitle && (
                <p className="truncate font-mono-tech text-[10.5px] text-[#7c8fa9]">
                  {subtitle}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {headerRight}
              <div
                role="group"
                aria-label="Bottom sheet height controls"
                className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#090e1a]/90 p-0.5"
              >
                {(
                  [
                    { id: "peek", label: "Peek", Icon: ChevronDown },
                    { id: "half", label: "Half", Icon: Minus },
                    { id: "expanded", label: "Expanded", Icon: ChevronUp },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = currentSnap === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSnap(id)}
                      aria-pressed={active}
                      aria-label={`Set ${title} to ${label}`}
                      className={cn(
                        "inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-md px-2 font-mono-tech text-[10px] transition-colors cursor-pointer",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa]",
                        active
                          ? "bg-[#2563eb] font-semibold text-white"
                          : "text-[#a3b3c9] hover:bg-white/[0.08] hover:text-white",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden xs:inline sm:inline">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Plane 3 Solid Analytical Content Well (scroll-padding for WCAG 2.2 SC 2.4.11) */}
        <div
          className="min-h-0 flex-1 overflow-y-auto bg-[#0e1525] p-3"
          style={{ scrollPaddingTop: "16px", scrollPaddingBottom: "72px" }}
        >
          {children}
        </div>
      </section>
    </div>
  );
}
