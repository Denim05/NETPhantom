import * as React from "react";
import { cn } from "@/lib/cn";
import { GlassSurface, type GlassProvenanceSheen } from "./glass-surface";

export type SpotlightTone = "blue" | "emerald" | "violet" | "amber";

export interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Surface mode: optical Glass Level 1/2 or opaque solid fallback. */
  surface?: "solid" | "glass-l1" | "glass-l2";
  /** Optional 2px top provenance rail/sheen. */
  provenanceRail?: GlassProvenanceSheen;
  /** Restrained specular spotlight hue matching card provenance. */
  spotTone?: SpotlightTone;
}

const TONE_VAR: Record<SpotlightTone, string> = {
  blue: "var(--glass-spotlight-tint)",
  emerald: "var(--glass-spotlight-emerald)",
  violet: "var(--glass-spotlight-violet)",
  amber: "var(--glass-spotlight-amber)",
};

/**
 * Native CSS/React pointer-tracked specular highlight card (UX-DEC-05).
 * - Zero external animation libraries (no GSAP/OGL/Framer Motion).
 * - Updates CSS custom properties directly on the DOM node (0 React re-renders per mousemove).
 * - Automatically disabled on touch pointers, prefers-reduced-motion, and html.reduced-motion.
 */
export function SpotlightCard({
  surface = "glass-l2",
  provenanceRail = "none",
  spotTone = "blue",
  className,
  style,
  children,
  onPointerMove,
  onPointerLeave,
  ...props
}: SpotlightCardProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" || e.pointerType === "pen") && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      containerRef.current.style.setProperty("--spot-x", `${e.clientX - rect.left}px`);
      containerRef.current.style.setProperty("--spot-y", `${e.clientY - rect.top}px`);
      containerRef.current.setAttribute("data-spot-active", "true");
    }
    onPointerMove?.(e);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    containerRef.current?.setAttribute("data-spot-active", "false");
    onPointerLeave?.(e);
  };

  const mergedStyle = {
    ...style,
    "--spot-color": TONE_VAR[spotTone],
  } as React.CSSProperties;

  if (surface === "solid") {
    return (
      <div
        ref={containerRef}
        data-spot-active="false"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={mergedStyle}
        className={cn(
          "spotlight-surface print-panel rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
          provenanceRail === "real" && "border-t-2 border-t-[#10b981]",
          provenanceRail === "simulated" && "border-t-2 border-t-[#8b5cf6]",
          provenanceRail === "demo" && "border-t-2 border-t-[#f59e0b]",
          className,
        )}
        {...props}
      >
        {children}
      </div>
    );
  }

  return (
    <GlassSurface
      ref={containerRef as React.Ref<HTMLElement>}
      level={surface === "glass-l1" ? 1 : 2}
      provenanceSheen={provenanceRail}
      data-spot-active="false"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={mergedStyle}
      className={cn("spotlight-surface print-panel", className)}
      {...props}
    >
      {children}
    </GlassSurface>
  );
}
