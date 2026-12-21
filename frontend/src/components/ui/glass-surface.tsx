import * as React from "react";
import { cn } from "@/lib/cn";

const GlassNestingContext = React.createContext<boolean>(false);

export type GlassLevel = 1 | 2 | 3;
export type GlassProvenanceSheen = "real" | "simulated" | "demo" | "none";

export interface GlassSurfaceProps extends React.HTMLAttributes<HTMLElement> {
  /** Optical glass tier per UX-DEC-04 / ADR-020 (L1=12px/4%, L2=18px/6.5%, L3=26px/9.5%). */
  level?: GlassLevel;
  /** Non-blending 2px top refractive provenance sheen (never mixes real & simulated). */
  provenanceSheen?: GlassProvenanceSheen;
  /** Semantic container element. */
  as?: "div" | "section" | "aside" | "header";
}

const SHEEN_GRADIENT: Record<Exclude<GlassProvenanceSheen, "none">, string> = {
  real: "var(--glass-sheen-real)",
  simulated: "var(--glass-sheen-simulated)",
  demo: "var(--glass-sheen-demo)",
};

/**
 * Canonical Phantom Glass optical surface wrapper (UX-DEC-04, UX-DEC-05, ADR-020).
 * - Automatically prevents nested glass-on-glass by downgrading nested descendants
 *   to an opaque recessed surface (`--bg-inset`) and warning in dev mode (PG-AC-002).
 * - Automatically falls back to Milestone 3.5 solid tokens under @supports,
 *   prefers-reduced-transparency, forced-colors, html.solid-surfaces, and @media print.
 */
export const GlassSurface = React.forwardRef<HTMLElement, GlassSurfaceProps>(
  function GlassSurface(
    {
      level = 1,
      provenanceSheen = "none",
      as = "div",
      className,
      children,
      ...props
    },
    ref,
  ) {
    const isNestedInsideGlass = React.useContext(GlassNestingContext);

    if (isNestedInsideGlass && import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.warn(
        "[NetPhantom Phantom Glass] Nested GlassSurface detected (violates PG-AC-002). Automatically downgraded inner surface to opaque fallback.",
      );
    }

    const levelClass = isNestedInsideGlass
      ? "bg-[var(--bg-inset)] border-[var(--border-subtle)]"
      : level === 1
        ? "glass-l1"
        : level === 2
          ? "glass-l2"
          : "glass-l3";

    const Comp = as as React.ElementType;

    return (
      <GlassNestingContext.Provider value={true}>
        <Comp
          ref={ref}
          data-glass-level={isNestedInsideGlass ? "nested-solid" : `l${level}`}
          className={cn(
            "relative overflow-hidden rounded-[var(--radius-lg)] border",
            level === 3 && "rounded-[var(--radius-2xl)]",
            levelClass,
            className,
          )}
          {...props}
        >
          {provenanceSheen !== "none" && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
              style={{ background: SHEEN_GRADIENT[provenanceSheen] }}
            />
          )}
          {children}
        </Comp>
      </GlassNestingContext.Provider>
    );
  },
);
