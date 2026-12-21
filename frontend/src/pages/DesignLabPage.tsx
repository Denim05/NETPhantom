import * as React from "react";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  Box,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { ProvenanceBadge } from "@/components/ui/badge";
import { TelemetryChartFrame } from "@/components/ui/telemetry-chart-frame";
import {
  HARDWARE_ASSET_LIST,
  HARDWARE_ASSET_REGISTRY,
  type HardwareAssetId,
} from "@/components/spatial/hardware-registry";
import { SpatialHardwareViewport } from "@/components/spatial/SpatialHardwareViewport";
import { HardwareSchematicFallback } from "@/components/spatial/HardwareSchematicFallback";
import type { SpatialCameraPreset } from "@/components/spatial/hardware-library";
import type { HardwareVisualState, LightingPresetId } from "@/components/spatial/materials";
import {
  DeviceIdentityPlate,
  DiagnosticRail,
  FloatingDataPanel,
  GlassInspector,
  HardwareCameraControls,
  HardwareStage,
  SpatialDivider,
  SpatialPanel,
  TechnicalAnnotation,
  TelemetryOverlay,
} from "@/components/spatial/primitives";
import {
  CompactHardwareIndicator,
  EditorialStatTile,
  RadialHealthGauge,
  SignalArcStrip,
  computeDeterministicReadiness,
} from "@/components/spatial/orbit-telemetry";

type ConceptId = "A" | "B" | "C" | "CATALOG";

interface ConceptMeta {
  id: ConceptId;
  name: string;
  subtitle: string;
  lighting: LightingPresetId;
}

const CONCEPTS: ConceptMeta[] = [
  {
    id: "A",
    name: "Concept A · Orbit Product Intelligence",
    subtitle:
      "Product-led editorial hierarchy · sculptural radial readiness gauge · large tabular numerals · calm whitespace & integrated telemetry storytelling",
    lighting: "diagnostic_focus",
  },
  {
    id: "B",
    name: "Concept B · Spatial Liquid Glass",
    subtitle:
      "Apple-inspired multi-layer refractive frosted planes · soft ambient depth · floating glass inspectors · pill spatial camera controls",
    lighting: "spatial_ambient",
  },
  {
    id: "C",
    name: "Concept C · Hybrid NetPhantom Identity",
    subtitle:
      "Recommended candidate · fuses Orbit radial storytelling, Apple liquid glass surfaces, 3D PBR hardware stage & precision HOP-01..03 diagnostic rail",
    lighting: "hardware_studio",
  },
  {
    id: "CATALOG",
    name: "10-Asset Hardware Family & 4 Presentation Modes",
    subtitle:
      "Interactive PBR inspection across all 10 cohesive hardware models, 5 lighting presets & Hero / Inspection / Compact / Static Mobile modes",
    lighting: "hardware_studio",
  },
];

const LIGHTING_OPTIONS: Array<{ id: LightingPresetId; label: string }> = [
  { id: "hardware_studio", label: "Hardware Studio" },
  { id: "spatial_ambient", label: "Spatial Ambient" },
  { id: "diagnostic_focus", label: "Diagnostic Focus" },
  { id: "technical_rim", label: "Technical Rim" },
  { id: "neutral_inspection", label: "Neutral Inspection" },
];

const PRESETS: Array<{ id: SpatialCameraPreset; label: string; code: string }> = [
  { id: "overview", label: "Overview", code: "CAM-01" },
  { id: "wan", label: "WAN / Gateway", code: "CAM-02" },
  { id: "lan", label: "LAN Interfaces", code: "CAM-03" },
  { id: "security", label: "Security Module", code: "CAM-04" },
];

const STATUS_OPTIONS: HardwareVisualState[] = ["ONLINE", "PENDING", "OFFLINE", "REVOKED"];

const COMPACT_SHOWCASE_ASSETS: HardwareAssetId[] = [
  "NP-3D-GW-01",
  "NP-3D-RTR-01",
  "NP-3D-SW-01",
  "NP-3D-FW-01",
  "NP-3D-RACK-01",
];

// Clearly marked static demonstration fixture series (shown ONLY when ONLINE in Design Lab)
const DEMO_SERIES_ONLINE = [
  { timestamp: "10:00:00", primary: 17.8, secondary: 1.9 },
  { timestamp: "10:00:15", primary: 18.2, secondary: 2.0 },
  { timestamp: "10:00:30", primary: 19.1, secondary: 2.1 },
  { timestamp: "10:00:45", primary: 18.0, secondary: 1.8 },
  { timestamp: "10:01:00", primary: 18.4, secondary: 2.0 },
  { timestamp: "10:01:15", primary: 17.9, secondary: 1.9 },
  { timestamp: "10:01:30", primary: 18.4, secondary: 2.0 },
];

/**
 * Isolated Visual Concept Laboratory (/design-lab) for Stage 6:
 * PHANTOM GLASS — ORBIT SPATIAL INTELLIGENCE.
 * Compares 3 genuinely distinct visual architectures using the exact same shared NetPhantom
 * demonstration fixture & NP-1U hardware. Explicitly labeled as a fixture — never claims live telemetry.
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
  const [viewPreset, setViewPreset] = React.useState<SpatialCameraPreset>("overview");
  const [hwState, setHwState] = React.useState<HardwareVisualState>("ONLINE");
  const [renderMode, setRenderMode] = React.useState<"3d" | "static">("static");

  const selectConcept = (next: ConceptId) => {
    setConcept(next);
    setSearchParams({ concept: next }, { replace: true });
  };

  const activeMeta = CONCEPTS.find((c) => c.id === concept) ?? CONCEPTS[0];
  const isOnline = hwState === "ONLINE";

  // Shared deterministic fixture (all values cleanly null / "—" when not ONLINE — never fabricated!)
  const readiness = computeDeterministicReadiness({
    agentOnline: isOnline,
    gatewayRttMs: isOnline ? 2.0 : null,
    dnsRcode: isOnline ? "NOERROR" : null,
    dnsRttMs: isOnline ? 10.6 : null,
    latencyAvgMs: isOnline ? 18.4 : null,
    packetLossPct: isOnline ? 0.0 : null,
  });

  const scenario = {
    agentName: "Workstation-Win11-Lab",
    os: "Windows 11 26300",
    runtime: "Agent v0.4.0-m4.4",
    gatewayNum: isOnline ? "2.0" : "—",
    gatewayRtt: isOnline ? "2.0 ms" : "—",
    gatewayLoss: isOnline ? "0.0%" : "—",
    dnsNum: isOnline ? "10.6" : "—",
    dnsRtt: isOnline ? "10.6 ms" : "—",
    dnsRcode: isOnline ? "NOERROR" : "—",
    icmpNum: isOnline ? "18.4" : "—",
    icmpRtt: isOnline ? "18.4 ms" : "—",
    jitter: isOnline ? "1.9 ms" : "—",
    cpuNum: isOnline ? "28.1" : "—",
    cpuMem: isOnline ? "28.1% / 64.2%" : "—",
    memPct: isOnline ? "64.2%" : "—",
    rxRate: isOnline ? "420.0 kbps" : "—",
    txRate: isOnline ? "98.0 kbps" : "—",
    classification: isOnline
      ? "CONNECTIVITY_OK"
      : hwState === "REVOKED"
        ? "TOKEN_REVOKED"
        : "AWAITING_AGENT",
  };

  const demoSeries = isOnline ? DEMO_SERIES_ONLINE : [];

  return (
    <div className="space-y-5">
      {/* Isolated Visual Concept Lab Switcher Header */}
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded bg-[#1e293b] px-2 py-0.5 font-mono-tech text-[10.5px] font-medium text-[#93c5fd]">
                <Layers className="h-3 w-3" aria-hidden="true" />
                STAGE 6 · ORBIT SPATIAL DESIGN LAB
              </span>
              <span className="font-mono-tech text-[11px] text-[#fcd34d]">
                DEMONSTRATION FIXTURE · NOT LIVE TELEMETRY
              </span>
            </div>
            <h1 className="mt-1.5 font-display text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
              {activeMeta.name}
            </h1>
            <p className="text-[12.5px] text-[var(--text-secondary)]">{activeMeta.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Concept A / B / C / 10-Asset Switcher */}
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
                  {c.id === "CATALOG" ? "10-Asset & Modes" : `Concept ${c.id}`}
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
      {/* CONCEPT A — ORBIT PRODUCT INTELLIGENCE                                */}
      {/* Product-led editorial hierarchy · radial readiness · calm whitespace  */}
      {/* ===================================================================== */}
      {concept === "A" && (
        <section
          aria-label="Concept A Orbit Product Intelligence"
          className="relative overflow-hidden rounded-[24px] border border-white/[0.1] bg-[radial-gradient(ellipse_70%_45%_at_50%_0%,rgba(16,185,129,0.09),transparent_60%),linear-gradient(180deg,#060a12_0%,#04070d_100%)] p-5 shadow-[0_32px_80px_rgba(0,0,0,0.65)] sm:p-8"
        >
          {/* Serene Editorial Top Header */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[10.5px] uppercase tracking-[0.16em] text-[#34d399]">
                <span>REAL_AGENT · NP-1U APPLIANCE</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#94a3b8]">DEMONSTRATION FIXTURE</span>
              </div>
              <h2 className="mt-2 font-display text-[24px] font-semibold tracking-tight text-white sm:text-[28px]">
                {scenario.agentName}
              </h2>
              <p className="mt-1 text-[13px] text-[#94a3b8]">
                {scenario.os} · {scenario.runtime} · Read-Only Host Posture
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusIndicator status={hwState} />
              <TechnicalAnnotation tag="CLASS" value={scenario.classification} />
            </div>
          </div>

          {/* Orbit Hero Storytelling Composition: Sculptural Radial Gauge + Studio Hardware Plinth */}
          <div className="mt-7 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            {/* Left Editorial Readiness Ring */}
            <div className="flex flex-col items-center rounded-[22px] border border-white/[0.09] bg-[#080d18]/85 p-6 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] lg:col-span-5">
              <RadialHealthGauge
                score={readiness.score}
                band={readiness.band}
                label="Network Readiness"
                sublabel={readiness.summary}
                size={196}
              />
              <SpatialDivider className="my-4" />
              <p className="max-w-[300px] font-mono-tech text-[10.5px] leading-relaxed text-[#64748b]">
                {readiness.formulaDisclosure}
              </p>
            </div>

            {/* Right Minimalist Hardware Presentation Plinth */}
            <div className="flex flex-col justify-between overflow-hidden rounded-[22px] border border-white/[0.09] bg-[radial-gradient(circle_at_50%_38%,rgba(59,130,246,0.14),rgba(5,8,16,0.96)_72%)] lg:col-span-7">
              <div className="flex items-center justify-between px-5 pt-4">
                <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-[0.14em] text-[#93c5fd]">
                  <Box className="h-3.5 w-3.5" aria-hidden="true" />
                  Monitored Hardware Stage
                </span>
                <span className="font-mono-tech text-[10.5px] text-[#94a3b8]">
                  {renderMode === "3d" ? "3D PBR STUDIO" : "STATIC SCHEMATIC"}
                </span>
              </div>

              <SpatialHardwareViewport
                assetId="NP-3D-GW-01"
                status={hwState}
                label={scenario.agentName}
                cameraPreset={viewPreset}
                lightingPreset="diagnostic_focus"
                onRenderModeChange={setRenderMode}
                className="h-[230px] sm:h-[275px]"
              />

              {renderMode === "3d" && (
                <div className="flex justify-center border-t border-white/[0.06] bg-[#050810]/85 px-4 py-3">
                  <HardwareCameraControls
                    presets={PRESETS}
                    value={viewPreset}
                    onChange={(id) => setViewPreset(id as SpatialCameraPreset)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Editorial Sculptural Stat Strip */}
          <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <EditorialStatTile
              label="Gateway RTT"
              value={scenario.gatewayNum}
              unit="ms"
              sublabel={`Packet loss ${scenario.gatewayLoss}`}
              accent="emerald"
            />
            <EditorialStatTile
              label="DNS Resolution"
              value={scenario.dnsNum}
              unit="ms"
              sublabel={`RCODE ${scenario.dnsRcode}`}
              accent="blue"
            />
            <EditorialStatTile
              label="Edge Latency"
              value={scenario.icmpNum}
              unit="ms"
              sublabel={`Jitter ${scenario.jitter}`}
              accent="violet"
            />
            <EditorialStatTile
              label="Host CPU Load"
              value={scenario.cpuNum}
              unit="%"
              sublabel={`Memory ${scenario.memPct}`}
              accent="neutral"
            />
          </div>

          {/* Integrated Telemetry Storytelling Row: Trend Chart + Signal Arc Breakdown */}
          <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-[20px] border border-white/[0.09] bg-[#070b14]/92 p-5 lg:col-span-8">
              <TelemetryChartFrame
                title="Edge Latency & Gateway Rhythm"
                subtitle="Demonstration Fixture Series · connectNulls=false · zero values never invented"
                unit="ms"
                source="REAL_AGENT"
                primaryLabel="Avg Edge Latency"
                secondaryLabel="Local Gateway RTT"
                data={demoSeries}
                emptyTitle="No Signal Samples in Non-Online Preview"
                emptyDescription="Switch preview state to ONLINE to inspect the demonstration series, or connect a real Windows agent on Local Monitor."
              />
            </div>

            <div className="flex flex-col justify-between rounded-[20px] border border-white/[0.09] bg-[#080d18]/90 p-5 lg:col-span-4">
              <div>
                <div className="font-mono-tech text-[10.5px] uppercase tracking-[0.14em] text-[#93c5fd]">
                  Signal Stability Breakdown
                </div>
                <h3 className="mt-1 font-display text-[16px] font-semibold text-white">
                  Measured Path Contributors
                </h3>
                <p className="mt-1 text-[12px] text-[#94a3b8]">
                  Calm proportional indicators bound strictly to measured hop performance.
                </p>
              </div>

              <div className="my-5 space-y-4">
                <SignalArcStrip
                  label="Gateway Reachability"
                  valueText={isOnline ? "99% · 2.0 ms" : "Unmeasured"}
                  fillRatio={isOnline ? 0.99 : null}
                  tone="emerald"
                />
                <SignalArcStrip
                  label="DNS Resolver Speed"
                  valueText={isOnline ? "96% · 10.6 ms" : "Unmeasured"}
                  fillRatio={isOnline ? 0.96 : null}
                  tone="blue"
                />
                <SignalArcStrip
                  label="Edge ICMP Margin"
                  valueText={isOnline ? "92% · 18.4 ms" : "Unmeasured"}
                  fillRatio={isOnline ? 0.92 : null}
                  tone="violet"
                />
                <SignalArcStrip
                  label="Host Compute Headroom"
                  valueText={isOnline ? "72% free" : "Unmeasured"}
                  fillRatio={isOnline ? 0.72 : null}
                  tone="emerald"
                />
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.08] pt-3 font-mono-tech text-[11px] text-[#94a3b8]">
                <span>NIC RX / TX</span>
                <span className="text-white">
                  {isOnline ? "420 / 98 kbps" : "—"}
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* CONCEPT B — SPATIAL LIQUID GLASS                                      */}
      {/* Apple-inspired layered frosted panes · floating spatial inspectors    */}
      {/* ===================================================================== */}
      {concept === "B" && (
        <section
          aria-label="Concept B Spatial Liquid Glass"
          className="relative overflow-hidden rounded-[24px] border border-white/[0.15] bg-[radial-gradient(ellipse_at_18%_0%,rgba(59,130,246,0.22),transparent_52%),radial-gradient(ellipse_at_86%_100%,rgba(139,92,246,0.17),transparent_50%),linear-gradient(180deg,#0d1527_0%,#080d19_100%)] p-4 shadow-[0_30px_76px_rgba(0,0,0,0.56)] sm:p-7"
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Luminous Multi-Layer Frosted Hardware Plane */}
            <SpatialPanel
              provenance="real"
              elevation="elevated"
              className="flex flex-col justify-between lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#93c5fd]" aria-hidden="true" />
                  <span className="font-display text-[15px] font-medium tracking-tight text-white">
                    NP-1U Local Appliance
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ProvenanceBadge source="REAL_AGENT" size="sm" />
                  <span className="rounded-full border border-white/[0.14] bg-white/[0.07] px-3 py-0.5 font-mono-tech text-[10.5px] text-[#e2e8f0]">
                    {renderMode === "3d" ? "Spatial PBR" : "Static View"}
                  </span>
                </div>
              </div>

              <div className="relative">
                <SpatialHardwareViewport
                  assetId="NP-3D-GW-01"
                  status={hwState}
                  label={scenario.agentName}
                  cameraPreset={viewPreset}
                  lightingPreset="spatial_ambient"
                  onRenderModeChange={setRenderMode}
                  className="h-[235px] sm:h-[295px] lg:h-[320px]"
                />
                <div className="px-4 pb-3 md:absolute md:bottom-3 md:left-4 md:p-0">
                  <FloatingDataPanel title="Host Security Posture" className="md:w-[210px]">
                    <div className="flex items-center justify-between font-mono-tech text-[11px] text-[#cbd5e1]">
                      <span className="inline-flex items-center gap-1 text-[#34d399]">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Read-Only
                      </span>
                      <span>TLS Verified</span>
                    </div>
                  </FloatingDataPanel>
                </div>
              </div>

              {renderMode === "3d" && (
                <div className="flex justify-center border-t border-white/[0.08] bg-black/20 px-4 py-3">
                  <HardwareCameraControls
                    presets={PRESETS}
                    value={viewPreset}
                    onChange={(id) => setViewPreset(id as SpatialCameraPreset)}
                  />
                </div>
              )}
            </SpatialPanel>

            {/* Right Floating Liquid Glass Inspector Column */}
            <div className="flex flex-col justify-between gap-4 lg:col-span-5">
              <GlassInspector
                title={scenario.agentName}
                subtitle={`${scenario.os} · ${scenario.runtime}`}
                badge={<StatusIndicator status={hwState} />}
              >
                <div className="flex flex-col items-center gap-4 sm:flex-row">
                  <RadialHealthGauge
                    score={readiness.score}
                    band={readiness.band}
                    label="Readiness"
                    size={144}
                    className="shrink-0"
                  />
                  <div className="w-full space-y-2.5">
                    <SignalArcStrip
                      label="Gateway"
                      valueText={scenario.gatewayRtt}
                      fillRatio={isOnline ? 0.98 : null}
                      tone="emerald"
                    />
                    <SignalArcStrip
                      label="DNS"
                      valueText={scenario.dnsRtt}
                      fillRatio={isOnline ? 0.95 : null}
                      tone="blue"
                    />
                    <SignalArcStrip
                      label="Edge ICMP"
                      valueText={scenario.icmpRtt}
                      fillRatio={isOnline ? 0.91 : null}
                      tone="violet"
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <TelemetryOverlay
                    label="Gateway RTT"
                    value={scenario.gatewayRtt}
                    sublabel={`Loss ${scenario.gatewayLoss}`}
                    tone={isOnline ? "good" : "muted"}
                  />
                  <TelemetryOverlay
                    label="DNS Resolver"
                    value={scenario.dnsRtt}
                    sublabel={scenario.dnsRcode}
                    tone={isOnline ? "default" : "muted"}
                  />
                  <TelemetryOverlay
                    label="Edge Latency"
                    value={scenario.icmpRtt}
                    sublabel={`Jitter ${scenario.jitter}`}
                    tone={isOnline ? "default" : "muted"}
                  />
                  <TelemetryOverlay
                    label="Host CPU / Mem"
                    value={scenario.cpuMem}
                    sublabel={`RX ${scenario.rxRate}`}
                    tone={isOnline ? "default" : "muted"}
                  />
                </div>
              </GlassInspector>

              <SpatialPanel className="px-5 py-4">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-[#94a3b8]">Deterministic Classification</span>
                  <span className="font-mono-tech font-medium text-[#6ee7b7]">
                    {scenario.classification}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-[12px]">
                  <span className="text-[#94a3b8]">Data Provenance Boundary</span>
                  <span className="font-mono-tech text-[#e2e8f0]">REAL_AGENT Isolated</span>
                </div>
              </SpatialPanel>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* CONCEPT C — HYBRID NETPHANTOM IDENTITY (RECOMMENDED CANDIDATE)        */}
      {/* Orbit radial storytelling + Apple liquid glass + 3D PBR + HOP rail    */}
      {/* ===================================================================== */}
      {concept === "C" && (
        <section
          aria-label="Concept C Hybrid NetPhantom Identity"
          className="space-y-5"
        >
          {/* Tier 1: Cinematic Obsidian 3D Hardware Stage + Floating Spatial Context */}
          <HardwareStage
            header={
              <DeviceIdentityPlate
                modelCode="NP-1U-GW"
                name={scenario.agentName}
                osLabel={scenario.os}
                runtimeVersion={scenario.runtime}
                status={hwState}
                provenanceLabel="REAL_AGENT · HYBRID CANDIDATE"
                readOnly
              />
            }
            overlayLeft={
              <FloatingDataPanel title="Host Integrity" className="md:w-[215px]">
                <dl className="space-y-1.5 font-mono-tech text-[11.5px] text-[#cbd5e1]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64748b]">Posture</dt>
                    <dd className="text-[#34d399]">Read-Only</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64748b]">Transport</dt>
                    <dd className="text-white">HTTPS · TLS</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#64748b]">Packet Meta</dt>
                    <dd className="text-[#94a3b8]">Disabled</dd>
                  </div>
                </dl>
              </FloatingDataPanel>
            }
            overlayRight={
              <div className="flex flex-wrap items-center gap-1.5 md:flex-col md:items-end">
                <TechnicalAnnotation
                  tag="RENDER"
                  value={renderMode === "3d" ? "3D PBR STUDIO" : "STATIC SCHEMATIC"}
                />
                <TechnicalAnnotation
                  tag="READINESS"
                  value={readiness.score !== null ? `${readiness.score}/100` : "UNMEASURED"}
                />
                <TechnicalAnnotation tag="CLASS" value={scenario.classification} />
              </div>
            }
            footer={
              <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                <span className="inline-flex items-center gap-2 font-mono-tech text-[11px] text-[#94a3b8]">
                  <Activity className="h-3.5 w-3.5 text-[#34d399]" aria-hidden="true" />
                  Demonstration fixture · Orbit readiness + Liquid Glass + Precision Diagnostics
                </span>
                {renderMode === "3d" && (
                  <HardwareCameraControls
                    presets={PRESETS}
                    value={viewPreset}
                    onChange={(id) => setViewPreset(id as SpatialCameraPreset)}
                  />
                )}
              </div>
            }
          >
            <SpatialHardwareViewport
              assetId="NP-3D-GW-01"
              status={hwState}
              label={scenario.agentName}
              cameraPreset={viewPreset}
              lightingPreset="hardware_studio"
              onRenderModeChange={setRenderMode}
              className="h-[230px] sm:h-[290px] lg:h-[325px]"
            />
          </HardwareStage>

          {/* Tier 2: Asymmetric Orbit Readiness + Editorial Metrics + Precision HOP-01..03 Rail */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Orbit Radial Readiness inside Liquid Glass Inspector */}
            <GlassInspector
              title="Orbit Network Readiness"
              subtitle="Deterministic probe-derived index · never fabricated"
              badge={<ProvenanceBadge source="REAL_AGENT" size="sm" />}
              className="flex flex-col items-center justify-between xl:col-span-4"
            >
              <RadialHealthGauge
                score={readiness.score}
                band={readiness.band}
                label="Readiness"
                sublabel={readiness.summary}
                size={172}
              />
              <div className="mt-4 w-full space-y-2.5">
                <SignalArcStrip
                  label="Gateway Hop"
                  valueText={scenario.gatewayRtt}
                  fillRatio={isOnline ? 0.99 : null}
                  tone="emerald"
                />
                <SignalArcStrip
                  label="DNS Resolution"
                  valueText={scenario.dnsRtt}
                  fillRatio={isOnline ? 0.96 : null}
                  tone="blue"
                />
                <SignalArcStrip
                  label="Edge Latency"
                  valueText={scenario.icmpRtt}
                  fillRatio={isOnline ? 0.92 : null}
                  tone="violet"
                />
              </div>
            </GlassInspector>

            {/* Right 8-col Stack: Sculptural Editorial Tiles + Precision 3-Hop Rail */}
            <div className="flex flex-col justify-between gap-5 xl:col-span-8">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <EditorialStatTile
                  label="Gateway RTT"
                  value={scenario.gatewayNum}
                  unit="ms"
                  sublabel={`Loss ${scenario.gatewayLoss}`}
                  accent="emerald"
                />
                <EditorialStatTile
                  label="DNS Resolver"
                  value={scenario.dnsNum}
                  unit="ms"
                  sublabel={`RCODE ${scenario.dnsRcode}`}
                  accent="blue"
                />
                <EditorialStatTile
                  label="Edge ICMP"
                  value={scenario.icmpNum}
                  unit="ms"
                  sublabel={`Jitter ${scenario.jitter}`}
                  accent="violet"
                />
              </div>

              <DiagnosticRail
                stages={[
                  {
                    code: "HOP-01",
                    title: "Local Gateway",
                    status: isOnline ? "ONLINE" : hwState,
                    statusLabel: isOnline ? "Reachable" : "Unmeasured",
                    primaryMetric: scenario.gatewayRtt,
                    secondaryMetric: `Loss ${scenario.gatewayLoss}`,
                  },
                  {
                    code: "HOP-02",
                    title: "DNS Resolver",
                    status: isOnline ? "ONLINE" : hwState,
                    statusLabel: scenario.dnsRcode,
                    primaryMetric: scenario.dnsRtt,
                    secondaryMetric: "Ref 1.1.1.1",
                  },
                  {
                    code: "HOP-03",
                    title: "Edge Classification",
                    status: isOnline ? "ONLINE" : hwState,
                    statusLabel: scenario.classification,
                    primaryMetric: scenario.icmpRtt,
                    secondaryMetric: `Jit ${scenario.jitter}`,
                  },
                ]}
              />

              <SpatialPanel provenance="real" className="p-4 sm:p-5">
                <TelemetryChartFrame
                  title="Latency & Gateway Trend (Demonstration Fixture)"
                  subtitle="Opaque readable chart well inside Liquid Glass container · connectNulls=false"
                  unit="ms"
                  source="REAL_AGENT"
                  primaryLabel="Edge Latency"
                  secondaryLabel="Gateway RTT"
                  data={demoSeries}
                  emptyTitle="Awaiting ONLINE Preview State"
                  emptyDescription="Toggle preview status back to ONLINE to view the fixture series."
                />
              </SpatialPanel>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 4 — 10-ASSET HARDWARE FAMILY & 4 PRESENTATION MODES               */}
      {/* ===================================================================== */}
      {concept === "CATALOG" && (
        <section
          aria-label="NetPhantom 10-Asset Hardware Family and Presentation Modes"
          className="space-y-5"
        >
          {/* Modes 1 & 2: Hero Stage + Interactive Inspection across all 10 Models */}
          <SpatialPanel elevation="elevated" className="space-y-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#93c5fd]">
                  MODES 1 & 2 · HERO & INTERACTIVE INSPECTION · {HARDWARE_ASSET_REGISTRY[selectedAssetId].id}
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
                onRenderModeChange={setRenderMode}
                className="h-[240px] sm:h-[310px] lg:h-[340px]"
              />
              {renderMode === "3d" && (
                <div className="flex justify-center border-t border-white/[0.08] bg-[#060911]/90 px-4 py-2.5">
                  <HardwareCameraControls
                    presets={PRESETS}
                    value={viewPreset}
                    onChange={(id) => setViewPreset(id as SpatialCameraPreset)}
                  />
                </div>
              )}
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
          </SpatialPanel>

          {/* Modes 3 & 4: Compact Hardware Indicators + Static Mobile Schematic Preview */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <GlassInspector
              title="Mode 3 · Compact Hardware Indicators"
              subtitle="Dense list & header pills bound to real asset status (zero WebGL overhead)"
              className="lg:col-span-7"
            >
              <div className="flex flex-wrap gap-2.5">
                {COMPACT_SHOWCASE_ASSETS.map((aid) => (
                  <CompactHardwareIndicator key={aid} assetId={aid} status={hwState} />
                ))}
              </div>
            </GlassInspector>

            <GlassInspector
              title="Mode 4 · Static Mobile Schematic"
              subtitle="Intentional <768px & reduced-capability view for active selection"
              className="lg:col-span-5"
            >
              <div className="rounded-xl border border-white/[0.08] bg-[#060911]/90">
                <HardwareSchematicFallback
                  assetId={selectedAssetId}
                  status={hwState}
                  label={HARDWARE_ASSET_REGISTRY[selectedAssetId].name}
                  reason="Mobile & accessible static mode · 0 WebGL canvas"
                />
              </div>
            </GlassInspector>
          </div>
        </section>
      )}
    </div>
  );
}
