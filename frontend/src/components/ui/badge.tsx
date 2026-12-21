import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {
  AlertTriangle,
  ClipboardCheck,
  Database,
  FlaskConical,
  Info,
  MinusCircle,
  OctagonAlert,
  Radar,
  Radio,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border font-semibold uppercase tracking-[0.04em] select-none",
  {
    variants: {
      variant: {
        "real-agent": "border-[#10b981]/70 bg-[#0b2922] text-[#6ee7b7]",
        simulated: "border-[#8b5cf6]/70 bg-[#22173d] text-[#c4b5fd]",
        "demo-sandbox": "border-[#d97706]/80 bg-[#2d210b] text-[#fcd34d]",
        critical: "border-[#ef4444]/70 bg-[#341319] text-[#fca5a5]",
        high: "border-[#f59e0b]/70 bg-[#2d210b] text-[#fcd34d]",
        medium: "border-[#3b82f6]/70 bg-[#112240] text-[#93c5fd]",
        low: "border-[#566e96] bg-[#1b2538] text-[#cbd5e1]",
        success: "border-[#10b981]/60 bg-[#0b2922] text-[#6ee7b7]",
        warning: "border-[#f59e0b]/60 bg-[#2d210b] text-[#fcd34d]",
        info: "border-[#0284c7]/70 bg-[#112240] text-[#93c5fd]",
        neutral: "border-[#566e96] bg-[#1b2538] text-[#cbd5e1]",
        rcode: "border-[#2a3a57] bg-[#090e1a] text-[#cbd5e1] font-mono-tech",
        // 5-tier epistemic badges per docs/design/13_PHANTOMAI_DESIGN.md
        "tier-observed": "border-[#3b82f6]/70 bg-[#112240] text-[#93c5fd]",
        "tier-ml": "border-[#06b6d4]/70 bg-[#0f2933] text-[#67e8f9]",
        "tier-rule": "border-[#10b981]/70 bg-[#0b2922] text-[#6ee7b7]",
        "tier-ai": "border-[#8b5cf6]/70 bg-[#22173d] text-[#c4b5fd]",
        "tier-rec": "border-[#d97706]/70 bg-[#2d210b] text-[#fcd34d]",
      },
      size: {
        xs: "h-5 px-1.5 text-[10.5px] leading-none",
        sm: "h-6 px-2 text-[11px] leading-none",
      },
    },
    defaultVariants: {
      variant: "neutral",
      size: "xs",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, size }), className)} {...props} />;
}

export function ProvenanceBadge({
  source,
  size = "xs",
  className,
}: {
  source: "REAL_AGENT" | "SIMULATED_ENGINE" | "DEMO_SANDBOX";
  size?: "xs" | "sm";
  className?: string;
}) {
  if (source === "REAL_AGENT") {
    return (
      <Badge variant="real-agent" size={size} className={className}>
        <Radio className="h-3 w-3 shrink-0" aria-hidden="true" />
        REAL AGENT
      </Badge>
    );
  }
  if (source === "SIMULATED_ENGINE") {
    return (
      <Badge variant="simulated" size={size} className={className}>
        <FlaskConical className="h-3 w-3 shrink-0" aria-hidden="true" />
        SIMULATED
      </Badge>
    );
  }
  return (
    <Badge variant="demo-sandbox" size={size} className={className}>
      <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
      DEMO SANDBOX
    </Badge>
  );
}

export function SeverityBadge({
  severity,
  size = "xs",
}: {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  size?: "xs" | "sm";
}) {
  switch (severity) {
    case "CRITICAL":
      return (
        <Badge variant="critical" size={size}>
          <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
          CRITICAL
        </Badge>
      );
    case "HIGH":
      return (
        <Badge variant="high" size={size}>
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          HIGH
        </Badge>
      );
    case "MEDIUM":
      return (
        <Badge variant="medium" size={size}>
          <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
          MEDIUM
        </Badge>
      );
    default:
      return (
        <Badge variant="low" size={size}>
          <MinusCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          LOW
        </Badge>
      );
  }
}

export function EpistemicTierBadge({
  tier,
  label,
}: {
  tier: 1 | 2 | 3 | 4 | 5;
  label?: string;
}) {
  const configs = {
    1: {
      variant: "tier-observed" as const,
      icon: Database,
      text: label ?? "TIER 1 · OBSERVED FACT",
    },
    2: {
      variant: "tier-ml" as const,
      icon: Radar,
      text: label ?? "TIER 2 · ML FINDING",
    },
    3: {
      variant: "tier-rule" as const,
      icon: Scale,
      text: label ?? "TIER 3 · RULE-BASED CONCLUSION",
    },
    4: {
      variant: "tier-ai" as const,
      icon: Sparkles,
      text: label ?? "TIER 4 · AI-GENERATED EXPLANATION",
    },
    5: {
      variant: "tier-rec" as const,
      icon: ClipboardCheck,
      text: label ?? "TIER 5 · UNVERIFIED RECOMMENDATION",
    },
  };
  const cfg = configs[tier];
  const Icon = cfg.icon;
  return (
    <Badge variant={cfg.variant} size="sm">
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {cfg.text}
    </Badge>
  );
}
