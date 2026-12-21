import * as React from "react";
import { Box, Cpu, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { GlassSurface } from "@/components/ui/glass-surface";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { Badge } from "@/components/ui/badge";
import { GatewayApplianceFallback } from "./GatewayApplianceFallback";
import type { HardwareViewPreset, HardwareVisualState } from "./GatewayApplianceScene";

const LazyGatewayApplianceScene = React.lazy(() => import("./GatewayApplianceScene"));

interface GatewayApplianceHeroProps {
  status: HardwareVisualState;
  agentName?: string | null;
  osName?: string | null;
  agentVersion?: string | null;
  lastHeartbeatLabel?: string;
}

class SpatialErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function detectWebGlSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

const PRESET_TABS: Array<{ id: HardwareViewPreset; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "wan", label: "WAN / Gateway" },
  { id: "lan", label: "LAN Interfaces" },
  { id: "security", label: "Security Module" },
];

export function GatewayApplianceHero({
  status,
  agentName,
  osName,
  agentVersion,
  lastHeartbeatLabel = "Never",
}: GatewayApplianceHeroProps) {
  const [viewPreset, setViewPreset] = React.useState<HardwareViewPreset>("overview");
  const [isDesktop, setIsDesktop] = React.useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : false,
  );
  const [reducedMotion, setReducedMotion] = React.useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const [webglAvailable, setWebglAvailable] = React.useState<boolean>(() => detectWebGlSupport());
  const [contextLost, setContextLost] = React.useState<boolean>(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mqDesktop = window.matchMedia("(min-width: 768px)");
    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const onDesktopChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    const onMotionChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);

    setIsDesktop(mqDesktop.matches);
    setReducedMotion(mqMotion.matches);
    setWebglAvailable(detectWebGlSupport());

    mqDesktop.addEventListener("change", onDesktopChange);
    mqMotion.addEventListener("change", onMotionChange);
    return () => {
      mqDesktop.removeEventListener("change", onDesktopChange);
      mqMotion.removeEventListener("change", onMotionChange);
    };
  }, []);

  const canRender3D = isDesktop && webglAvailable && !contextLost;

  const fallbackReason = !isDesktop
    ? "Static hardware view active on mobile viewport (<768px)"
    : contextLost
      ? "WebGL context lost — static hardware fallback active"
      : !webglAvailable
        ? "WebGL unavailable — accessible static hardware view"
        : undefined;

  const fallbackNode = (
    <GatewayApplianceFallback
      status={status}
      agentName={agentName}
      reason={fallbackReason}
    />
  );

  return (
    <GlassSurface
      level={2}
      className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Realistic 3D Enterprise Hardware Stage (Lazy WebGL on Desktop, Static on Mobile) */}
        <div className="relative h-[240px] border-b border-[var(--border-subtle)] bg-[radial-gradient(ellipse_at_50%_35%,rgba(37,99,235,0.12),rgba(8,11,18,0.96)_72%)] sm:h-[260px] lg:col-span-7 lg:h-[280px] lg:border-b-0 lg:border-r">
          <div className="pointer-events-none absolute left-3.5 top-3 z-10 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border-subtle)] bg-[#0b101b]/85 px-2 py-0.5 font-mono-tech text-[10.5px] text-[var(--text-secondary)]">
              <Box className="h-3 w-3 text-[#60a5fa]" aria-hidden="true" />
              {canRender3D ? "3D PBR · NP-1U GATEWAY" : "STATIC · NP-1U GATEWAY"}
            </span>
          </div>

          {canRender3D ? (
            <SpatialErrorBoundary fallback={fallbackNode}>
              <React.Suspense fallback={fallbackNode}>
                <div
                  role="img"
                  aria-label={`Interactive 3D NetPhantom NP-1U hardware appliance representing ${agentName ?? "local host"}, current status ${status}`}
                  className="h-full w-full cursor-grab active:cursor-grabbing"
                >
                  <LazyGatewayApplianceScene
                    status={status}
                    viewPreset={viewPreset}
                    reducedMotion={reducedMotion}
                    onContextLost={() => setContextLost(true)}
                  />
                </div>
              </React.Suspense>
            </SpatialErrorBoundary>
          ) : (
            fallbackNode
          )}

          {/* Interactive Subsystem Camera Inspection Controls (Desktop 3D Only) */}
          {canRender3D && (
            <div
              role="group"
              aria-label="Hardware inspection angle"
              className="absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-center gap-1.5"
            >
              {PRESET_TABS.map((tab) => {
                const active = viewPreset === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewPreset(tab.id)}
                    aria-pressed={active}
                    className={cn(
                      "rounded-[var(--radius-sm)] border px-2.5 py-1 font-mono-tech text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3b82f6]",
                      active
                        ? "border-[#3b82f6]/70 bg-[#172554]/85 text-[#dbeafe]"
                        : "border-[var(--border-subtle)] bg-[#0b101b]/80 text-[var(--text-muted)] hover:border-[#334155] hover:text-[var(--text-primary)]",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Genuine Real-Agent Hardware Identity & Read-Only Posture */}
        <div className="flex flex-col justify-between gap-4 p-5 lg:col-span-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-tech text-[11px] uppercase tracking-wider text-[#34d399]">
                REAL_AGENT HARDWARE NODE
              </span>
              <StatusIndicator status={status} />
            </div>

            <div>
              <h2 className="font-display text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
                {agentName ?? "No Local Agent Enrolled"}
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                Status LEDs reflect genuine backend agent state only. No telemetry or traffic
                activity is ever animated when disconnected.
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-[12px]">
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">Host OS</dt>
              <dd className="mt-0.5 font-mono-tech text-[var(--text-primary)]">
                {osName ?? "Pending heartbeat"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">Agent Runtime</dt>
              <dd className="mt-0.5 font-mono-tech text-[var(--text-primary)]">
                {agentVersion ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">Last Heartbeat</dt>
              <dd className="mt-0.5 font-mono-tech text-[var(--text-primary)]">
                {lastHeartbeatLabel}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--text-muted)]">Host Posture</dt>
              <dd className="mt-0.5 inline-flex items-center gap-1 font-mono-tech text-[#34d399]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Read-Only
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
              Drag to orbit · Select subsystem view
            </span>
            <Badge variant="neutral" size="sm">
              {reducedMotion ? "Reduced Motion" : "PBR Studio Rig"}
            </Badge>
          </div>
        </div>
      </div>
    </GlassSurface>
  );
}
