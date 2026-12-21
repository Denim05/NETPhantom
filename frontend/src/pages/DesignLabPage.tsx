import * as React from "react";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  Box,
  Cpu,
  Globe,
  Layers,
  Network,
  Router,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { StatusIndicator } from "@/components/ui/status-indicator";
import {
  HARDWARE_ASSET_LIST,
  HARDWARE_ASSET_REGISTRY,
  type HardwareAssetId,
} from "@/components/spatial/hardware-registry";
import { SpatialHardwareViewport } from "@/components/spatial/SpatialHardwareViewport";
import type { LightingPresetId } from "@/components/spatial/materials";
import type {
  HardwareViewPreset,
  HardwareVisualState,
  HardwareVisualTheme,
} from "@/components/spatial/GatewayApplianceScene";

const LazyGatewayApplianceScene = React.lazy(
  () => import("@/components/spatial/GatewayApplianceScene"),
);

import { GatewayApplianceFallback } from "@/components/spatial/GatewayApplianceFallback";

type ConceptId = "A" | "B" | "C" | "CATALOG";

interface ConceptMeta {
  id: ConceptId;
  name: string;
  subtitle: string;
  visualTheme: HardwareVisualTheme;
}

const CONCEPTS: ConceptMeta[] = [
  {
    id: "A",
    name: "Concept A · Cinematic Spatial",
    subtitle: "Obsidian hardware stage · dramatic gallery spotlight · floating spatial blades",
    visualTheme: "cinematic",
  },
  {
    id: "B",
    name: "Concept B · Apple-Inspired Liquid Glass",
    subtitle: "Refractive multi-layer translucent panels · soft studio light · calm spatial hierarchy",
    visualTheme: "liquid_glass",
  },
  {
    id: "C",
    name: "Concept C · Futuristic Cyber Infrastructure",
    subtitle: "Precision telemetry grid · blue/violet rim lighting · technical hardware bay",
    visualTheme: "cyber_infra",
  },
  {
    id: "CATALOG",
    name: "10-Asset NetPhantom Hardware Family",
    subtitle: "Interactive PBR inspection across all 10 cohesive hardware models & 5 lighting presets",
    visualTheme: "default",
  },
];

const LIGHTING_OPTIONS: Array<{ id: LightingPresetId; label: string }> = [
  { id: "hardware_studio", label: "Hardware Studio" },
  { id: "spatial_ambient", label: "Spatial Ambient" },
  { id: "diagnostic_focus", label: "Diagnostic Focus" },
  { id: "technical_rim", label: "Technical Rim" },
  { id: "neutral_inspection", label: "Neutral Inspection" },
];

const PRESETS: Array<{ id: HardwareViewPreset; label: string; code: string }> = [
  { id: "overview", label: "Overview", code: "CAM-01" },
  { id: "wan", label: "WAN / Gateway", code: "CAM-02" },
  { id: "lan", label: "LAN Interfaces", code: "CAM-03" },
  { id: "security", label: "Security Module", code: "CAM-04" },
];

const STATUS_OPTIONS: HardwareVisualState[] = ["ONLINE", "PENDING", "OFFLINE", "REVOKED"];

function detectWebGl(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

class LabErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

/**
 * Isolated Visual Concept Laboratory (/design-lab) for side-by-side browser comparison
 * of Concepts A, B, and C using the exact same shared NetPhantom scenario and NP-1U hardware.
 * Clearly labeled as a representative visual scenario — never claims fake live telemetry.
 */
export default function DesignLabPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialConcept = (searchParams.get("concept")?.toUpperCase() as ConceptId) || "A";
  const [concept, setConcept] = React.useState<ConceptId>(
    initialConcept === "B" || initialConcept === "C" || initialConcept === "CATALOG"
      ? initialConcept
      : "A",
  );
  const [selectedAssetId, setSelectedAssetId] = React.useState<HardwareAssetId>("NP-3D-GW-01");
  const [lightingPreset, setLightingPreset] = React.useState<LightingPresetId>("hardware_studio");
  const [viewPreset, setViewPreset] = React.useState<HardwareViewPreset>("overview");
  const [hwState, setHwState] = React.useState<HardwareVisualState>("ONLINE");
  const [isDesktop, setIsDesktop] = React.useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : false,
  );
  const [reducedMotion, setReducedMotion] = React.useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const [webglOk, setWebglOk] = React.useState<boolean>(() => detectWebGl());
  const [ctxLost, setCtxLost] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mqD = window.matchMedia("(min-width: 768px)");
    const mqM = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onD = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    const onM = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    setIsDesktop(mqD.matches);
    setReducedMotion(mqM.matches);
    setWebglOk(detectWebGl());
    mqD.addEventListener("change", onD);
    mqM.addEventListener("change", onM);
    return () => {
      mqD.removeEventListener("change", onD);
      mqM.removeEventListener("change", onM);
    };
  }, []);

  const selectConcept = (next: ConceptId) => {
    setCtxLost(false);
    setConcept(next);
    setSearchParams({ concept: next }, { replace: true });
  };

  const activeMeta = CONCEPTS.find((c) => c.id === concept) ?? CONCEPTS[0];
  const canRender3D = isDesktop && webglOk && !ctxLost;

  // Shared representative comparison values (explicitly null when not ONLINE — never fake!)
  const isOnline = hwState === "ONLINE";
  const scenario = {
    agentName: "Workstation-Win11-Lab",
    os: "Windows 11 26300",
    runtime: "0.4.0-m4.4",
    gatewayRtt: isOnline ? "2.0 ms" : "—",
    gatewayLoss: isOnline ? "0.0%" : "—",
    dnsRtt: isOnline ? "10.6 ms" : "—",
    dnsRcode: isOnline ? "NOERROR" : "—",
    icmpRtt: isOnline ? "18.4 ms" : "—",
    jitter: isOnline ? "1.9 ms" : "—",
    cpuMem: isOnline ? "28.1% / 64.2%" : "—",
    throughput: isOnline ? "420 / 98 kbps" : "—",
    classification: isOnline ? "CONNECTIVITY_OK" : hwState === "REVOKED" ? "TOKEN_REVOKED" : "AWAITING_AGENT",
  };

  const renderHardwareViewport = (heightClass: string) => {
    const fallback = (
      <GatewayApplianceFallback
        status={hwState}
        agentName={scenario.agentName}
        reason={
          !isDesktop
            ? "Static hardware view on mobile (<768px)"
            : ctxLost
              ? "WebGL context lost — static fallback"
              : "Accessible static hardware view"
        }
      />
    );
    return (
      <div className={cn("relative w-full overflow-hidden", heightClass)}>
        {canRender3D ? (
          <LabErrorBoundary fallback={fallback}>
            <React.Suspense fallback={fallback}>
              <div
                role="img"
                aria-label={`${activeMeta.name} 3D NP-1U Gateway Appliance (${hwState})`}
                className="h-full w-full cursor-grab active:cursor-grabbing"
              >
                <LazyGatewayApplianceScene
                  status={hwState}
                  viewPreset={viewPreset}
                  visualTheme={activeMeta.visualTheme}
                  reducedMotion={reducedMotion}
                  onContextLost={() => setCtxLost(true)}
                />
              </div>
            </React.Suspense>
          </LabErrorBoundary>
        ) : (
          fallback
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Isolated Visual Concept Lab Switcher Header */}
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded bg-[#1e293b] px-2 py-0.5 font-mono-tech text-[10.5px] font-medium text-[#93c5fd]">
                <Layers className="h-3 w-3" aria-hidden="true" />
                VISUAL CONCEPT LAB
              </span>
              <span className="font-mono-tech text-[11px] text-[#fcd34d]">
                REPRESENTATIVE COMPARISON SCENARIO · NOT LIVE TELEMETRY
              </span>
            </div>
            <h1 className="mt-1.5 font-display text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
              {activeMeta.name}
            </h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">{activeMeta.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Concept A / B / C Switcher */}
            <div
              role="tablist"
              aria-label="Visual concept direction"
              className="inline-flex flex-wrap rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-1"
            >
              {CONCEPTS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={concept === c.id}
                  onClick={() => selectConcept(c.id)}
                  className={cn(
                    "rounded-[var(--radius-sm)] px-3 py-1.5 font-mono-tech text-[11.5px] font-medium transition-colors cursor-pointer",
                    concept === c.id
                      ? "bg-[#2563eb] text-white"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {c.id === "CATALOG" ? "10-Asset Library" : `Concept ${c.id}`}
                </button>
              ))}
            </div>

            {/* Hardware State Preview Toggle */}
            <div
              role="group"
              aria-label="Preview hardware state"
              className="inline-flex flex-wrap rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-1"
            >
              {STATUS_OPTIONS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setHwState(st)}
                  aria-pressed={hwState === st}
                  className={cn(
                    "rounded-[var(--radius-sm)] px-2 py-1 font-mono-tech text-[10.5px] transition-colors cursor-pointer",
                    hwState === st
                      ? "bg-[#1e293b] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]",
                  )}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* CONCEPT A — CINEMATIC SPATIAL                                         */}
      {/* ===================================================================== */}
      {concept === "A" && (
        <section
          aria-label="Concept A Cinematic Spatial"
          className="relative overflow-hidden rounded-[14px] border border-[#1f293d] bg-[#04060b] shadow-[0_28px_70px_rgba(0,0,0,0.72)]"
        >
          {/* Dramatic Overhead Studio Spotlight Gradient */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_48%_at_50%_22%,rgba(59,130,246,0.16),rgba(4,6,11,0.96)_72%)]"
          />

          <div className="relative p-4 sm:p-6">
            {/* Floating Spatial Top Header Rail */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#60a5fa]">
                  <Box className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <div className="font-mono-tech text-[10.5px] uppercase tracking-[0.14em] text-[#34d399]">
                    NP-1U · REAL_AGENT APPLIANCE
                  </div>
                  <h2 className="font-display text-[17px] font-semibold text-white">
                    {scenario.agentName}
                  </h2>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusIndicator status={hwState} />
                <span className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono-tech text-[11px] text-[#94a3b8]">
                  {canRender3D ? "3D PBR STUDIO" : "STATIC SCHEMATIC"}
                </span>
              </div>
            </div>

            {/* Centerpiece Obsidian 3D Stage + Floating Spatial Depth Blades */}
            <div className="relative mt-4 rounded-xl border border-white/[0.08] bg-[radial-gradient(circle_at_50%_42%,rgba(30,41,59,0.34),rgba(4,6,11,0.94)_70%)]">
              {renderHardwareViewport("h-[250px] sm:h-[310px] lg:h-[350px]")}

              {/* Floating Spatial Blade: Left Read-Only Posture (Desktop Overlay, Mobile Stacked) */}
              <div className="border-t border-white/[0.07] bg-[#080c15]/80 p-3 backdrop-blur-md md:absolute md:left-4 md:top-4 md:w-[215px] md:rounded-lg md:border">
                <div className="flex items-center gap-1.5 font-mono-tech text-[10px] uppercase tracking-wider text-[#60a5fa]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Host Integrity
                </div>
                <div className="mt-1.5 space-y-1 font-mono-tech text-[11.5px] text-[#cbd5e1]">
                  <div className="flex justify-between">
                    <span className="text-[#64748b]">OS</span>
                    <span>{scenario.os}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748b]">Agent</span>
                    <span>v{scenario.runtime}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748b]">Posture</span>
                    <span className="text-[#34d399]">Read-Only</span>
                  </div>
                </div>
              </div>

              {/* Floating Spatial Camera Preset Strip */}
              {canRender3D && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-white/[0.06] bg-[#060911]/85 px-3 py-2.5 backdrop-blur-md">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setViewPreset(p.id)}
                      aria-pressed={viewPreset === p.id}
                      className={cn(
                        "rounded-md border px-3 py-1 font-mono-tech text-[11px] transition-all cursor-pointer",
                        viewPreset === p.id
                          ? "border-[#3b82f6]/80 bg-[#172554]/80 text-[#eff6ff] shadow-[0_0_16px_rgba(37,99,235,0.28)]"
                          : "border-white/10 bg-white/[0.02] text-[#94a3b8] hover:border-white/20 hover:text-white",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Spatial Telemetry Horizon Bar */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: "1. Local Gateway", val: scenario.gatewayRtt, sub: `Loss ${scenario.gatewayLoss}`, icon: Router },
                { label: "2. DNS Resolver", val: scenario.dnsRtt, sub: `RCODE ${scenario.dnsRcode}`, icon: Globe },
                { label: "3. Edge Latency", val: scenario.icmpRtt, sub: `Jitter ${scenario.jitter}`, icon: Network },
                { label: "Host CPU / Mem", val: scenario.cpuMem, sub: `NIC ${scenario.throughput}`, icon: Cpu },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-lg border border-white/[0.08] bg-white/[0.025] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md"
                >
                  <div className="flex items-center justify-between text-[11.5px] text-[#94a3b8]">
                    <span>{m.label}</span>
                    <m.icon className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
                  </div>
                  <div className="mt-2 font-mono-tech text-[17px] font-semibold text-white">
                    {m.val}
                  </div>
                  <div className="mt-0.5 font-mono-tech text-[11px] text-[#64748b]">{m.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* CONCEPT B — APPLE-INSPIRED LIQUID GLASS                               */}
      {/* ===================================================================== */}
      {concept === "B" && (
        <section
          aria-label="Concept B Apple-Inspired Liquid Glass"
          className="relative overflow-hidden rounded-[22px] border border-white/[0.14] bg-[radial-gradient(ellipse_at_20%_0%,rgba(59,130,246,0.22),transparent_52%),radial-gradient(ellipse_at_85%_100%,rgba(139,92,246,0.16),transparent_50%),linear-gradient(180deg,#0e1526_0%,#090e1a_100%)] p-4 shadow-[0_28px_72px_rgba(0,0,0,0.52)] sm:p-7"
        >
          {/* Inner Multi-Layer Liquid Glass Composition */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Luminous Hardware Showcase Sheet */}
            <div className="flex flex-col justify-between overflow-hidden rounded-[18px] border border-white/[0.16] bg-white/[0.055] shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_20px_50px_rgba(0,0,0,0.35)] backdrop-blur-2xl lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#93c5fd]" aria-hidden="true" />
                  <span className="font-display text-[14px] font-medium tracking-tight text-white">
                    NP-1U Local Appliance
                  </span>
                </div>
                <span className="rounded-full border border-white/[0.14] bg-white/[0.07] px-3 py-0.5 font-mono-tech text-[10.5px] text-[#e2e8f0]">
                  {canRender3D ? "Spatial PBR" : "Static View"}
                </span>
              </div>

              {renderHardwareViewport("h-[235px] sm:h-[290px] lg:h-[315px]")}

              {/* Pill Segmented Camera Controls */}
              {canRender3D && (
                <div className="flex justify-center px-4 pb-4">
                  <div className="inline-flex flex-wrap justify-center gap-1 rounded-full border border-white/[0.14] bg-black/30 p-1 backdrop-blur-xl">
                    {PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setViewPreset(p.id)}
                        aria-pressed={viewPreset === p.id}
                        className={cn(
                          "rounded-full px-3.5 py-1 text-[11.5px] font-medium transition-all cursor-pointer",
                          viewPreset === p.id
                            ? "bg-white/90 text-[#0b1120] shadow-sm"
                            : "text-[#cbd5e1] hover:bg-white/10 hover:text-white",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Liquid Glass Telemetry Stack */}
            <div className="flex flex-col justify-between gap-4 lg:col-span-5">
              <div className="rounded-[18px] border border-white/[0.15] bg-white/[0.06] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-2xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium tracking-wide text-[#93c5fd]">
                    REAL_AGENT · WINDOWS HOST
                  </span>
                  <StatusIndicator status={hwState} />
                </div>
                <h2 className="mt-2 font-display text-[20px] font-semibold tracking-tight text-white">
                  {scenario.agentName}
                </h2>
                <p className="mt-1 text-[13px] leading-relaxed text-[#cbd5e1]">
                  Calm, high-clarity spatial monitoring with refractive glass layering and readable
                  opaque numeric wells.
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-white/[0.1] bg-[#0b1120]/70 p-3">
                    <div className="text-[11px] text-[#94a3b8]">Gateway RTT</div>
                    <div className="mt-1 font-mono-tech text-[16px] font-semibold text-white">
                      {scenario.gatewayRtt}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.1] bg-[#0b1120]/70 p-3">
                    <div className="text-[11px] text-[#94a3b8]">DNS Lookup</div>
                    <div className="mt-1 font-mono-tech text-[16px] font-semibold text-white">
                      {scenario.dnsRtt}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.1] bg-[#0b1120]/70 p-3">
                    <div className="text-[11px] text-[#94a3b8]">ICMP / Jitter</div>
                    <div className="mt-1 font-mono-tech text-[14.5px] font-semibold text-white">
                      {scenario.icmpRtt}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.1] bg-[#0b1120]/70 p-3">
                    <div className="text-[11px] text-[#94a3b8]">Host CPU / Mem</div>
                    <div className="mt-1 font-mono-tech text-[14.5px] font-semibold text-white">
                      {scenario.cpuMem}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-[18px] border border-white/[0.14] bg-white/[0.05] px-5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-[#94a3b8]">Deterministic Classification</span>
                  <span className="font-mono-tech font-medium text-[#6ee7b7]">
                    {scenario.classification}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-[12px]">
                  <span className="text-[#94a3b8]">Host Security Posture</span>
                  <span className="font-mono-tech text-[#e2e8f0]">Read-Only · TLS Verified</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* CONCEPT C — FUTURISTIC CYBER INFRASTRUCTURE                           */}
      {/* ===================================================================== */}
      {concept === "C" && (
        <section
          aria-label="Concept C Futuristic Cyber Infrastructure"
          className="relative overflow-hidden rounded-[10px] border border-[#253453] bg-[#060911]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(59,130,246,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,92,246,0.05) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        >
          {/* Top Precision Telemetry Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e2c48] bg-[#080d19]/90 px-4 py-2.5 font-mono-tech text-[11px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[#60a5fa]">SYS://LOCAL-INFRA/NP-1U</span>
              <span className="text-[#475569]">|</span>
              <span className="text-[#a78bfa]">PROVENANCE: REAL_AGENT</span>
            </div>
            <div className="flex items-center gap-2">
              <StatusIndicator status={hwState} />
              <span className="text-[#94a3b8]">{scenario.classification}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Hardware Inspection Bay */}
            <div className="relative border-b border-[#1e2c48] lg:col-span-7 lg:border-b-0 lg:border-r">
              {/* Technical Corner Brackets */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-3 z-10 h-4 w-4 border-l-2 border-t-2 border-[#3b82f6]/70"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-3 z-10 h-4 w-4 border-r-2 border-t-2 border-[#8b5cf6]/70"
              />

              <div className="bg-[radial-gradient(ellipse_at_50%_45%,rgba(59,130,246,0.12),rgba(139,92,246,0.06)_45%,rgba(6,9,17,0.95)_80%)]">
                {renderHardwareViewport("h-[245px] sm:h-[300px] lg:h-[340px]")}
              </div>

              {canRender3D && (
                <div className="grid grid-cols-2 gap-1.5 border-t border-[#1e2c48] bg-[#080d19]/95 p-2.5 sm:grid-cols-4">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setViewPreset(p.id)}
                      aria-pressed={viewPreset === p.id}
                      className={cn(
                        "flex flex-col items-start rounded border px-2.5 py-1.5 text-left font-mono-tech transition-colors cursor-pointer",
                        viewPreset === p.id
                          ? "border-[#3b82f6] bg-[#172554]/60 text-[#dbeafe]"
                          : "border-[#1e2c48] bg-[#0a1020] text-[#94a3b8] hover:border-[#3b82f6]/50 hover:text-white",
                      )}
                    >
                      <span className="text-[9.5px] text-[#818cf8]">{p.code}</span>
                      <span className="text-[11px] font-medium">{p.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Structured Cyber Diagnostics Rail */}
            <div className="flex flex-col divide-y divide-[#1e2c48] bg-[#070b15]/92 lg:col-span-5">
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#60a5fa]">
                    HOST NODE IDENTITY
                  </span>
                  <Activity className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
                </div>
                <div className="mt-1 font-display text-[17px] font-semibold text-white">
                  {scenario.agentName}
                </div>
                <div className="mt-1 font-mono-tech text-[11.5px] text-[#94a3b8]">
                  {scenario.os} · Agent v{scenario.runtime} · Read-Only
                </div>
              </div>

              {/* Structured Signal-Path Hop Table */}
              <div className="p-4">
                <div className="mb-2.5 font-mono-tech text-[10.5px] uppercase tracking-wider text-[#a78bfa]">
                  DIAGNOSTIC SIGNAL PATH
                </div>
                <div className="space-y-2 font-mono-tech text-[12px]">
                  {[
                    { hop: "HOP-01", name: "Default Gateway", metric: scenario.gatewayRtt, aux: scenario.gatewayLoss },
                    { hop: "HOP-02", name: "DNS Resolver", metric: scenario.dnsRtt, aux: scenario.dnsRcode },
                    { hop: "HOP-03", name: "Edge ICMP Probe", metric: scenario.icmpRtt, aux: `Jit ${scenario.jitter}` },
                  ].map((h) => (
                    <div
                      key={h.hop}
                      className="flex items-center justify-between gap-2 rounded border border-[#1e2c48] bg-[#0a1020] px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-[#60a5fa]">{h.hop}</span>
                        <span className="text-[#e2e8f0]">{h.name}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-semibold text-white">{h.metric}</span>
                        <span className="ml-2 text-[10.5px] text-[#64748b]">{h.aux}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Compact Host Resource Strip */}
              <div className="grid grid-cols-2 divide-x divide-[#1e2c48] font-mono-tech text-[12px]">
                <div className="p-3.5">
                  <div className="text-[10px] text-[#64748b]">HOST CPU / MEM</div>
                  <div className="mt-1 text-[14px] font-semibold text-white">{scenario.cpuMem}</div>
                </div>
                <div className="p-3.5">
                  <div className="text-[10px] text-[#64748b]">NIC RX / TX</div>
                  <div className="mt-1 text-[14px] font-semibold text-white">
                    {scenario.throughput}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* 10-ASSET COHESIVE NETPHANTOM HARDWARE LIBRARY INSPECTOR               */}
      {/* ===================================================================== */}
      {concept === "CATALOG" && (
        <section
          aria-label="NetPhantom 10-Asset 3D Hardware Library"
          className="space-y-4 rounded-[18px] border border-white/[0.12] bg-[#060a13] p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#93c5fd]">
                {HARDWARE_ASSET_REGISTRY[selectedAssetId].id} ·{" "}
                {HARDWARE_ASSET_REGISTRY[selectedAssetId].formFactor}
              </div>
              <h2 className="mt-1 font-display text-[19px] font-semibold text-white">
                {HARDWARE_ASSET_REGISTRY[selectedAssetId].name}
              </h2>
              <p className="text-[12.5px] text-[#94a3b8]">
                {HARDWARE_ASSET_REGISTRY[selectedAssetId].summary}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LIGHTING_OPTIONS.map((lp) => (
                <button
                  key={lp.id}
                  type="button"
                  onClick={() => setLightingPreset(lp.id)}
                  aria-pressed={lightingPreset === lp.id}
                  className={cn(
                    "rounded-full border px-3 py-1 font-mono-tech text-[10.5px] cursor-pointer",
                    lightingPreset === lp.id
                      ? "border-[#3b82f6] bg-[#172554]/80 text-white"
                      : "border-white/10 bg-white/[0.03] text-[#94a3b8] hover:text-white",
                  )}
                >
                  {lp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-white/[0.1] bg-[radial-gradient(ellipse_at_50%_30%,rgba(59,130,246,0.14),rgba(5,8,16,0.96)_72%)]">
            <SpatialHardwareViewport
              assetId={selectedAssetId}
              status={hwState}
              label={HARDWARE_ASSET_REGISTRY[selectedAssetId].name}
              cameraPreset={viewPreset}
              lightingPreset={lightingPreset}
              className="h-[240px] sm:h-[310px] lg:h-[340px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {HARDWARE_ASSET_LIST.map((asset) => {
              const active = asset.id === selectedAssetId;
              return (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    setSelectedAssetId(asset.id);
                    setLightingPreset(asset.defaultLighting);
                  }}
                  aria-pressed={active}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-colors cursor-pointer",
                    active
                      ? "border-[#3b82f6] bg-[#172554]/60 text-white"
                      : "border-white/[0.09] bg-white/[0.025] text-[#cbd5e1] hover:border-white/20",
                  )}
                >
                  <div className="font-mono-tech text-[10px] text-[#60a5fa]">{asset.modelCode}</div>
                  <div className="mt-0.5 text-[12px] font-medium leading-snug">{asset.name}</div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
