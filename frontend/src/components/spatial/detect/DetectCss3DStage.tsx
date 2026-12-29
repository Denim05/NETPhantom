import { AlertTriangle, FlaskConical, Lock, MinusCircle, OctagonAlert, Radio, RotateCcw, Info } from "lucide-react";
import { cn } from "@/lib/cn";
import type { DataSourceType } from "@/lib/types";
import {
  IconAnomalySigma,
  IconDnsResolver,
  IconEnterpriseGateway,
  IconProvenanceReal,
  IconProvenanceSim,
  IconSpectralNode,
} from "@/components/icons/netphantom-icons";
import { Badge, ProvenanceBadge } from "@/components/ui/badge";
import { ConnectionStatusLight } from "@/components/spatial/primitives";
import {
  DETECT_CAMERA_PRESETS,
  DETECT_METHOD_VISUALS,
  DETECT_SELECTABLE_PRESETS,
  DETECT_SEVERITY_RADII,
  DETECT_SEVERITY_VISUALS,
  getDetectSelectionEntityKey,
  type DetectCameraPresetId,
  type DetectSelection,
  type NormalizedSeverity,
} from "./detect-presets";
import type {
  DetectChamberViewModel,
  DetectDeviceVM,
  SpatialAnomalyClusterItem,
} from "./detect-view-model";

/**
 * Milestone 6.4.3 — Stage C: Dedicated CSS 3D Perspective Spatial Fallback for PhantomDetect.
 *
 * STRICT ARCHITECTURAL INVARIANTS:
 *  - ZERO Three.js, React Three Fiber, Drei, or WebGL context creation calls.
 *  - Mounted inside shared Milestone 6.4.1 `Css3DSpatialFallback` via `SpatialEnvironmentShell`
 *    ONLY when WebGL is unavailable, context restoration fails, fail-closed teardown locks, or
 *    the user explicitly enables static mode.
 *  - Preserves Split-Hemisphere provenance separation (West REAL_AGENT Emerald vs. East
 *    SIMULATED_ENGINE Violet), canonical ADR-044 severity hierarchy (1.25u/2.50u/3.85u/5.25u),
 *    accessible camera/focus navigation, mobile single-hemisphere rule, and reduced-motion safety.
 *  - Zero fabricated telemetry, anomalies, scores, or baseline evidence.
 */

export interface DetectCss3DStageProps {
  viewModel: DetectChamberViewModel;
  cameraPreset: DetectCameraPresetId;
  selection: DetectSelection;
  reducedMotion?: boolean;
  isMobileViewport?: boolean;
  activeMobileSource?: DataSourceType;
  onSelect: (next: DetectSelection) => void;
  onSelectCameraPreset?: (preset: DetectCameraPresetId) => void;
  onResetCameraView?: () => void;
  onMobileSourceChange?: (source: DataSourceType) => void;
}

function renderSeverityIcon(severity: NormalizedSeverity) {
  switch (severity) {
    case "CRITICAL":
      return <OctagonAlert className="h-3 w-3 shrink-0 text-[#fca5a5]" aria-hidden="true" />;
    case "HIGH":
      return <AlertTriangle className="h-3 w-3 shrink-0 text-[#fdba74]" aria-hidden="true" />;
    case "MEDIUM":
      return <Info className="h-3 w-3 shrink-0 text-[#fcd34d]" aria-hidden="true" />;
    case "LOW":
      return <MinusCircle className="h-3 w-3 shrink-0 text-[#93c5fd]" aria-hidden="true" />;
    default:
      return <AlertTriangle className="h-3 w-3 shrink-0 text-[#cbd5e1]" aria-hidden="true" />;
  }
}

function resolveBadgeVariant(
  severity: NormalizedSeverity,
): "critical" | "high" | "medium" | "low" | "warning" {
  switch (severity) {
    case "CRITICAL":
      return "critical";
    case "HIGH":
      return "high";
    case "MEDIUM":
      return "medium";
    case "LOW":
      return "low";
    default:
      return "warning";
  }
}

function FallbackHemisphereCard({
  sourceType,
  isLockedInDemo,
  anomalies,
  devices,
  probeBoundaryCount,
  hasTelemetrySeries,
  windowTelemetrySampleCount,
  selectedKey,
  emphasizeCriticalCore,
  onSelect,
}: {
  sourceType: DataSourceType;
  isLockedInDemo: boolean;
  anomalies: readonly SpatialAnomalyClusterItem[];
  devices: readonly DetectDeviceVM[];
  probeBoundaryCount: number;
  hasTelemetrySeries: boolean;
  windowTelemetrySampleCount: number;
  selectedKey: string | null;
  emphasizeCriticalCore: boolean;
  onSelect: (next: DetectSelection) => void;
}) {
  const isReal = sourceType === "REAL_AGENT";
  const visibleAnomalies = emphasizeCriticalCore
    ? anomalies.filter((item) => item.anomaly.severity === "CRITICAL" || item.anomaly.severity === "HIGH")
    : anomalies;
  const displayedAnomalies = (visibleAnomalies.length > 0 ? visibleAnomalies : anomalies).slice(0, 8);

  return (
    <section
      aria-label={isReal ? "Real Local Hemisphere" : "Simulated Lab Hemisphere"}
      data-testid={isReal ? "detect-css3d-real-hemisphere" : "detect-css3d-sim-hemisphere"}
      className={cn(
        "rounded-xl border p-3",
        isLockedInDemo
          ? "border-[#d97706]/50 bg-[#2d210b]/35"
          : isReal
            ? "border-[#10b981]/35 bg-[#0b2922]/25"
            : "border-[#8b5cf6]/35 bg-[#22173d]/25",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 font-mono-tech text-[10px] font-semibold uppercase tracking-[0.12em]",
            isLockedInDemo
              ? "text-[#fcd34d]"
              : isReal
                ? "text-[#6ee7b7]"
                : "text-[#c4b5fd]",
          )}
        >
          {isReal ? <IconProvenanceReal size={14} /> : <IconProvenanceSim size={14} />}
          {isReal ? "WEST · REAL AGENT" : "EAST · SIMULATED LAB"}
        </span>
        <ProvenanceBadge source={isLockedInDemo ? "DEMO_SANDBOX" : sourceType} size="xs" />
      </div>

      {isLockedInDemo ? (
        <div
          data-testid="detect-css3d-demo-lock"
          className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#d97706]/45 bg-[#0e1525]/90 p-2.5 text-[11px] leading-relaxed text-[#fcd34d]"
        >
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            West REAL_AGENT sector locked in Demo Sandbox. Zero REAL_AGENT queries or telemetry are
            accessible in this mode.
          </span>
        </div>
      ) : (
        <div className="mt-2.5 space-y-2.5">
          {/* Bounded Spatial Anomalies ordered by Stage A priority comparator */}
          {displayedAnomalies.length === 0 ? (
            <p className="rounded-lg border border-dashed border-white/15 bg-[#090e1a]/75 px-2.5 py-2 font-mono-tech text-[11px] text-[#94a3b8]">
              No anomalies in this hemisphere for the current filters.
            </p>
          ) : (
            <ul
              className="max-h-[210px] space-y-1.5 overflow-y-auto pr-0.5"
              aria-label="Spatial anomaly pillars"
            >
              {displayedAnomalies.map((item) => {
                const a = item.anomaly;
                const active = selectedKey === `anomaly:${a.id}`;
                const sevMeta = DETECT_SEVERITY_VISUALS[a.severity];
                const barPct = Math.max(12, Math.min(100, Math.round(a.anomalyScore * 100)));

                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onSelect({
                          kind: "anomaly",
                          anomalyId: a.id,
                          deviceId: a.deviceId,
                          source: a.sourceType,
                        })
                      }
                      className={cn(
                        "flex min-h-[44px] w-full flex-col gap-1 rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
                        active
                          ? "border-[#38bdf8] bg-[#112240]/90 text-white"
                          : "border-white/10 bg-[#090e1a]/88 text-[#cbd5e1] hover:border-white/25",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          {renderSeverityIcon(a.severity)}
                          <span className="truncate text-[11.5px] font-medium text-[#f1f5f9]">
                            {a.anomalyTypeLabel}
                          </span>
                        </span>
                        <Badge variant={resolveBadgeVariant(a.severity)} size="xs">
                          {a.severity}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px] text-[#94a3b8]">
                        <span className="truncate">
                          {a.deviceLabel} · R={a.ringRadius.toFixed(2)}u · {a.status}
                        </span>
                        <span className="tabular-nums text-[#e2e8f0]">
                          Score {a.anomalyScore.toFixed(2)}
                        </span>
                      </div>
                      {/* Honest visual score gauge (non-calibrated Layer 1 detector score) */}
                      <div
                        aria-hidden="true"
                        className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: a.isResolved ? "#64748b" : sevMeta.colorHex,
                          }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Selectable Device Pedestals */}
          {devices.length > 0 && (
            <div className="space-y-1">
              <div className="font-mono-tech text-[9.5px] uppercase tracking-[0.1em] text-[#7c8fa9]">
                Monitored Devices ({devices.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {devices.slice(0, 6).map((dev) => {
                  const active = selectedKey === dev.entityKey;
                  return (
                    <button
                      key={dev.entityKey}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onSelect({
                          kind: "device",
                          deviceId: dev.deviceId,
                          source: dev.sourceType,
                        })
                      }
                      className={cn(
                        "inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2 py-1 font-mono-tech text-[10.5px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
                        active
                          ? "border-[#38bdf8] bg-[#112240] text-white"
                          : "border-white/10 bg-[#090e1a]/80 text-[#cbd5e1] hover:border-white/25",
                      )}
                    >
                      <IconEnterpriseGateway
                        size={12}
                        className={isReal ? "text-[#34d399]" : "text-[#a78bfa]"}
                      />
                      <span className="max-w-[116px] truncate">{dev.label}</span>
                      <ConnectionStatusLight status={dev.deviceStatus} size="sm" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Honest Signal Ribbon & Probe Boundary Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-1.5 font-mono-tech text-[10px] text-[#94a3b8]">
            <span>
              Ribbon (R=6.2u):{" "}
              {hasTelemetrySeries ? `${windowTelemetrySampleCount} samples` : "Unmeasured"}
            </span>
            {isReal && probeBoundaryCount > 0 && (
              <span className="inline-flex items-center gap-1 text-[#93c5fd]">
                <IconDnsResolver size={11} />
                {probeBoundaryCount} inferred probe boundaries
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function DetectCss3DStage({
  viewModel,
  cameraPreset,
  selection,
  reducedMotion = false,
  isMobileViewport = false,
  activeMobileSource,
  onSelect,
  onSelectCameraPreset,
  onResetCameraView,
  onMobileSourceChange,
}: DetectCss3DStageProps) {
  const selectedKey = getDetectSelectionEntityKey(selection);
  const resolvedMobileSource: DataSourceType = viewModel.isDemoSandbox
    ? "SIMULATED_ENGINE"
    : activeMobileSource ??
      (viewModel.sourceFilter === "REAL_AGENT"
        ? "REAL_AGENT"
        : viewModel.sourceFilter === "SIMULATED_ENGINE"
          ? "SIMULATED_ENGINE"
          : "SIMULATED_ENGINE");

  const showReal = !isMobileViewport || resolvedMobileSource === "REAL_AGENT";
  const showSim = !isMobileViewport || resolvedMobileSource === "SIMULATED_ENGINE";
  const activePresetMeta = DETECT_CAMERA_PRESETS[cameraPreset];

  return (
    <div
      data-testid="detect-css3d-stage"
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-camera-preset={cameraPreset}
      className="space-y-3 text-left"
    >
      {/* Accessible Spatial Focus Navigation Bar (Preserves CAM-01..05 + R Reset without WebGL) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#090e1a]/90 px-2.5 py-2">
        <div className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] uppercase tracking-[0.1em] text-[#93c5fd]">
          <IconSpectralNode size={13} />
          <span>
            {activePresetMeta.code} · {activePresetMeta.shortLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Fallback spatial focus presets">
          {DETECT_SELECTABLE_PRESETS.map((preset) => {
            const active = cameraPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                disabled={!onSelectCameraPreset}
                onClick={() => onSelectCameraPreset?.(preset.id)}
                className={cn(
                  "min-h-[32px] rounded-md border px-2 py-0.5 font-mono-tech text-[10px] transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
                  active
                    ? "border-[#38bdf8] bg-[#112240] font-semibold text-white"
                    : "border-white/10 bg-[#070b14] text-[#94a3b8] hover:text-white",
                )}
              >
                {preset.code} {preset.shortLabel}
              </button>
            );
          })}
          {onResetCameraView && (
            <button
              type="button"
              onClick={onResetCameraView}
              aria-label="Reset spatial focus view (R)"
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-white/10 bg-[#070b14] px-2 py-0.5 font-mono-tech text-[10px] text-[#cbd5e1] hover:border-white/25 hover:text-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Mobile Single-Hemisphere Scope Switcher */}
      {isMobileViewport && !viewModel.isDemoSandbox && onMobileSourceChange && (
        <div
          role="group"
          aria-label="Mobile fallback hemisphere"
          className="grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#090e1a] p-1"
        >
          <button
            type="button"
            aria-pressed={resolvedMobileSource === "REAL_AGENT"}
            onClick={() => onMobileSourceChange("REAL_AGENT")}
            className={cn(
              "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md font-mono-tech text-[11px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
              resolvedMobileSource === "REAL_AGENT"
                ? "bg-[#0b2922] text-[#6ee7b7]"
                : "text-[#94a3b8]",
            )}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            Real Local
          </button>
          <button
            type="button"
            aria-pressed={resolvedMobileSource === "SIMULATED_ENGINE"}
            onClick={() => onMobileSourceChange("SIMULATED_ENGINE")}
            className={cn(
              "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md font-mono-tech text-[11px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
              resolvedMobileSource === "SIMULATED_ENGINE"
                ? "bg-[#22173d] text-[#c4b5fd]"
                : "text-[#94a3b8]",
            )}
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            Simulated Lab
          </button>
        </div>
      )}

      {/* Canonical ADR-044 Concentric Severity Horizon Reference Legend */}
      <div
        aria-label="Canonical severity horizons"
        className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/[0.08] bg-[#070b14]/90 px-2.5 py-1.5 font-mono-tech text-[10px]"
        style={{
          transform: reducedMotion ? "none" : "perspective(900px) rotateX(4deg)",
        }}
      >
        <span className="text-[#fca5a5]">CRITICAL {DETECT_SEVERITY_RADII.CRITICAL.toFixed(2)}u</span>
        <span className="text-[#fdba74]">HIGH {DETECT_SEVERITY_RADII.HIGH.toFixed(2)}u</span>
        <span className="text-[#fcd34d]">MEDIUM {DETECT_SEVERITY_RADII.MEDIUM.toFixed(2)}u</span>
        <span className="text-[#93c5fd]">LOW / BASELINE {DETECT_SEVERITY_RADII.LOW.toFixed(2)}u</span>
      </div>

      {/* Twin-Hemisphere Polar Signal Grid (Single Hemisphere on Mobile) */}
      <div
        className={cn(
          "grid grid-cols-1 gap-2.5",
          showReal && showSim && "sm:grid-cols-[1fr_2px_1fr]",
        )}
      >
        {showReal && (
          <FallbackHemisphereCard
            sourceType="REAL_AGENT"
            isLockedInDemo={viewModel.realHemisphere.isLockedInDemo}
            anomalies={viewModel.realHemisphere.spatialAnomalies}
            devices={viewModel.realHemisphere.devices}
            probeBoundaryCount={viewModel.realHemisphere.realProbeBoundaries.length}
            hasTelemetrySeries={viewModel.realHemisphere.hasTelemetrySeries}
            windowTelemetrySampleCount={viewModel.realHemisphere.windowTelemetrySampleCount}
            selectedKey={selectedKey}
            emphasizeCriticalCore={cameraPreset === "critical_core"}
            onSelect={onSelect}
          />
        )}

        {showReal && showSim && (
          <div
            aria-hidden="true"
            className="hidden bg-gradient-to-b from-transparent via-[#334155] to-transparent sm:block"
          />
        )}

        {showSim && (
          <FallbackHemisphereCard
            sourceType="SIMULATED_ENGINE"
            isLockedInDemo={false}
            anomalies={viewModel.simulatedHemisphere.spatialAnomalies}
            devices={viewModel.simulatedHemisphere.devices}
            probeBoundaryCount={0}
            hasTelemetrySeries={viewModel.simulatedHemisphere.hasTelemetrySeries}
            windowTelemetrySampleCount={viewModel.simulatedHemisphere.windowTelemetrySampleCount}
            selectedKey={selectedKey}
            emphasizeCriticalCore={cameraPreset === "critical_core"}
            onSelect={onSelect}
          />
        )}
      </div>

      {/* North 3-Tier Detection Monument Summary Strip */}
      <div
        role="group"
        aria-label="Detection tier monument"
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2",
          cameraPreset === "tier_core"
            ? "border-[#38bdf8]/50 bg-[#112240]/60"
            : "border-white/10 bg-[#090e1a]/88",
        )}
      >
        <span className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] uppercase tracking-[0.1em] text-[#93c5fd]">
          <IconAnomalySigma size={13} />
          3-Tier Monument · N &gt;= {viewModel.coldStartGuardSamples}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {viewModel.detectorTierSummaries.map((tier) => {
            const active = selectedKey === `tier:${tier.method}`;
            const meta = DETECT_METHOD_VISUALS[tier.method];
            return (
              <button
                key={tier.method}
                type="button"
                aria-pressed={active}
                onClick={() => onSelect({ kind: "detector_tier", method: tier.method })}
                className={cn(
                  "inline-flex min-h-[32px] items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono-tech text-[10px] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38bdf8]",
                  active
                    ? "border-[#38bdf8] bg-[#112240] text-white"
                    : "border-white/10 bg-[#070b14] text-[#cbd5e1] hover:border-white/25",
                )}
              >
                <ConnectionStatusLight
                  status={tier.isObservedActive ? "ONLINE" : "OFFLINE"}
                  size="sm"
                />
                <span>{meta.shortLabel}</span>
                <span className="text-[#94a3b8] tabular-nums">({tier.anomalyCount})</span>
              </button>
            );
          })}
        </div>
      </div>

      {viewModel.overflowAnomalyCount > 0 && (
        <div className="rounded-md border border-[#38bdf8]/30 bg-[#090e1a] px-2.5 py-1.5 font-mono-tech text-[10.5px] text-[#93c5fd]">
          +{viewModel.overflowAnomalyCount} additional anomalies preserved on the full analytical
          ledger page (spatial cap: {viewModel.maxSpatialAnomalies}).
        </div>
      )}
    </div>
  );
}
