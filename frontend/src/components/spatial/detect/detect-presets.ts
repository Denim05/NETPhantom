import type {
  DataSourceType,
  DetectorMethod,
  SeverityLevel,
  WorkflowStatus,
} from "@/lib/types";

/**
 * Milestone 6.4.3 — Stage A: Pure TypeScript Presets, Canonical Spatial Geometry
 * Constants, Visual Metadata & Keyboard Interaction Guards for PhantomDetect.
 *
 * STRICT ARCHITECTURAL INVARIANTS:
 *  - ZERO Three.js, React, React Three Fiber, Drei, or browser DOM rendering APIs.
 *  - Canonical ADR-044 severity-ring radii ONLY (1.25u / 2.50u / 3.85u / 5.25u).
 *  - Visual metadata strictly separated from diagnostic evidence.
 *  - Distinct `1`-`4` camera preset shortcuts vs. `R` active-preset reset.
 */

// ============================================================================
// 1. Canonical Severity-Ring Radii & Polar Geometry Constants (ADR-044)
// ============================================================================

export type DetectRingKey = SeverityLevel | "HEALTHY";

export const DETECT_SEVERITY_RADII: Readonly<Record<DetectRingKey, number>> = Object.freeze({
  CRITICAL: 1.25,
  HIGH: 2.5,
  MEDIUM: 3.85,
  LOW: 5.25,
  HEALTHY: 5.25,
});

/** Rear 3D Signal-Field Waveform Ribbon arc radius (ADR-044 / NP-M643-02). */
export const DETECT_SIGNAL_RIBBON_RADIUS = 6.2;

/** Minimum physical clearance |X| from the X = 0 Obsidian Provenance Meridian. */
export const DETECT_MERIDIAN_MIN_CLEARANCE = 0.45;

/** North 3-Tier Detection Monument anchor position [x, y, z]. */
export const DETECT_TIER_MONUMENT_POSITION: readonly [number, number, number] = Object.freeze([
  0,
  0,
  -5.6,
]);

/** Vertical severity-pillar elevation bounds (ADR-045 / NP-M643-01). */
export const DETECT_PILLAR_HEIGHT = Object.freeze({
  activeMin: 0.45,
  activeSpan: 2.15,
  activeMax: 2.6,
  resolvedFloorDisc: 0.18,
});

/** Backend PhantomDetect warm-up constants mirrored from backend/app/ai_engine/detector.py. */
export const DETECT_ENGINE_THRESHOLDS = Object.freeze({
  ruleMinSamples: 1,
  zscoreMinSamples: 8,
  coldStartMinSamples: 20,
  balancedZscoreThreshold: 2.8,
  recoveryHealthyStreak: 3,
});

// ============================================================================
// 2. Canonical Split-Hemisphere Configuration (ADR-044)
// ============================================================================

export type DetectHemisphereSide = "west" | "east";

export interface DetectHemisphereConfig {
  readonly sourceType: DataSourceType;
  readonly side: DetectHemisphereSide;
  /** X-axis sign: -1 for West (REAL_AGENT), +1 for East (SIMULATED_ENGINE). */
  readonly signX: -1 | 1;
  /** Canonical azimuthal span in degrees (0 deg = +X East, 180 deg = -X West). */
  readonly minAngleDeg: number;
  readonly maxAngleDeg: number;
  readonly meridianPaddingDeg: number;
  readonly accentHex: string;
  readonly demoBarrierHex: string | null;
  readonly label: string;
  readonly shortLabel: string;
}

export const DETECT_HEMISPHERES: Readonly<Record<DataSourceType, DetectHemisphereConfig>> =
  Object.freeze({
    REAL_AGENT: Object.freeze({
      sourceType: "REAL_AGENT",
      side: "west",
      signX: -1,
      minAngleDeg: 112,
      maxAngleDeg: 248,
      meridianPaddingDeg: 12,
      accentHex: "#10B981",
      demoBarrierHex: "#F59E0B",
      label: "Real Local Hemisphere",
      shortLabel: "Real Local",
    }),
    SIMULATED_ENGINE: Object.freeze({
      sourceType: "SIMULATED_ENGINE",
      side: "east",
      signX: 1,
      minAngleDeg: -68,
      maxAngleDeg: 68,
      meridianPaddingDeg: 12,
      accentHex: "#8B5CF6",
      demoBarrierHex: null,
      label: "Simulated Lab Hemisphere",
      shortLabel: "Simulated Lab",
    }),
  });

// ============================================================================
// 3. Responsive Spatial Limits (ADR-046 / NP-M643-06)
// ============================================================================

export type DetectViewportTier = "desktop" | "tablet" | "mobile";

export interface DetectResponsiveLimits {
  readonly tier: DetectViewportTier;
  /** Maximum spatial anomaly pillars rendered in 3D (24 desktop/tablet, 12 mobile). */
  readonly maxSpatialAnomalies: number;
  /** Maximum simultaneous high-detail PBR hero hardware models. */
  readonly maxHighDetailHeroes: number;
  /** Maximum device pedestals per visible hemisphere. */
  readonly maxDevicesPerHemisphere: number;
  /** Maximum active DiagnosticSignalOverlay beacons. */
  readonly maxOverlaySignals: number;
  /** Signal-Field Waveform Ribbon longitudinal segment count. */
  readonly ribbonSegments: number;
  /** Shadow map dimensions (0 = shadows disabled on mobile). */
  readonly shadowMapSize: number;
  readonly shadowsEnabled: boolean;
  /** Target draw-call budget ceiling (NP-M643-06). */
  readonly drawCallBudget: number;
  /** Target geometry count ceiling (NP-M643-06). */
  readonly geometryBudget: number;
}

export const DETECT_RESPONSIVE_LIMITS: Readonly<
  Record<DetectViewportTier, DetectResponsiveLimits>
> = Object.freeze({
  desktop: Object.freeze({
    tier: "desktop",
    maxSpatialAnomalies: 24,
    maxHighDetailHeroes: 2,
    maxDevicesPerHemisphere: 16,
    maxOverlaySignals: 6,
    ribbonSegments: 60,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    drawCallBudget: 140,
    geometryBudget: 160,
  }),
  tablet: Object.freeze({
    tier: "tablet",
    maxSpatialAnomalies: 24,
    maxHighDetailHeroes: 2,
    maxDevicesPerHemisphere: 16,
    maxOverlaySignals: 6,
    ribbonSegments: 60,
    shadowMapSize: 512,
    shadowsEnabled: true,
    drawCallBudget: 120,
    geometryBudget: 140,
  }),
  mobile: Object.freeze({
    tier: "mobile",
    maxSpatialAnomalies: 12,
    maxHighDetailHeroes: 0,
    maxDevicesPerHemisphere: 8,
    maxOverlaySignals: 3,
    ribbonSegments: 32,
    shadowMapSize: 0,
    shadowsEnabled: false,
    drawCallBudget: 50,
    geometryBudget: 60,
  }),
});

export function getDetectResponsiveLimits(tier: DetectViewportTier): DetectResponsiveLimits {
  return DETECT_RESPONSIVE_LIMITS[tier];
}

// ============================================================================
// 4. Canonical Camera Presets CAM-01 through CAM-05 (NP-M643-04 §1)
// ============================================================================

export type DetectCameraPresetId =
  | "chamber"
  | "critical_core"
  | "signal_ribbon"
  | "tier_core"
  | "entity_focus";

export type DetectCameraCode = "CAM-01" | "CAM-02" | "CAM-03" | "CAM-04" | "CAM-05";

export interface DetectCameraPresetDefinition {
  readonly id: DetectCameraPresetId;
  readonly code: DetectCameraCode;
  readonly label: string;
  readonly shortLabel: string;
  readonly shortcutKey: "1" | "2" | "3" | "4" | null;
  readonly description: string;
}

export const DETECT_CAMERA_PRESETS: Readonly<
  Record<DetectCameraPresetId, DetectCameraPresetDefinition>
> = Object.freeze({
  chamber: Object.freeze({
    id: "chamber",
    code: "CAM-01",
    label: "Signal Chamber Overview",
    shortLabel: "Chamber",
    shortcutKey: "1",
    description:
      "Elevated isometric view of the full Polar Telemetry Well, Obsidian Meridian, and Signal-Field Ribbon.",
  }),
  critical_core: Object.freeze({
    id: "critical_core",
    code: "CAM-02",
    label: "Critical Core & Active Anomalies",
    shortLabel: "Critical Core",
    shortcutKey: "2",
    description:
      "Forensic close-up into the CRITICAL (1.25u) and HIGH (2.50u) inner severity horizons.",
  }),
  signal_ribbon: Object.freeze({
    id: "signal_ribbon",
    code: "CAM-03",
    label: "Signal-Field Timeline Arc",
    shortLabel: "Signal Ribbon",
    shortcutKey: "3",
    description:
      "Oblique sweep across the rear 3D Telemetry Signal-Field Ribbon and temporal anomaly needles.",
  }),
  tier_core: Object.freeze({
    id: "tier_core",
    code: "CAM-04",
    label: "Detection Tier Core",
    shortLabel: "Tier Core",
    shortcutKey: "4",
    description:
      "Focused inspection of the North 3-Tier Detection Monument (Rule, MAD Z-Score, Isolation Forest).",
  }),
  entity_focus: Object.freeze({
    id: "entity_focus",
    code: "CAM-05",
    label: "Focused Anomaly / Device",
    shortLabel: "Focused",
    shortcutKey: null,
    description: "Dynamic camera framing on the explicitly selected anomaly pillar or device node.",
  }),
});

export const DETECT_SELECTABLE_PRESETS: readonly DetectCameraPresetDefinition[] = Object.freeze([
  DETECT_CAMERA_PRESETS.chamber,
  DETECT_CAMERA_PRESETS.critical_core,
  DETECT_CAMERA_PRESETS.signal_ribbon,
  DETECT_CAMERA_PRESETS.tier_core,
]);

export const DETECT_SHORTCUT_TO_PRESET: Readonly<Record<string, DetectCameraPresetId>> =
  Object.freeze({
    "1": "chamber",
    "2": "critical_core",
    "3": "signal_ribbon",
    "4": "tier_core",
  });

// ============================================================================
// 5. Visual Metadata & Deterministic Prioritization Rules
// ============================================================================

export type NormalizedSeverity = SeverityLevel | "UNKNOWN";
export type NormalizedDetectorMethod = DetectorMethod | "UNSUPPORTED";
export type NormalizedWorkflowStatus = WorkflowStatus | "UNKNOWN";

export interface DetectSeverityVisualMeta {
  readonly severity: NormalizedSeverity;
  readonly label: string;
  readonly colorHex: string;
  readonly badgeVariant: "critical" | "warning" | "info" | "neutral";
  readonly ringRadius: number;
  readonly priorityRank: number;
}

/**
 * Visual metadata kept strictly separate from underlying diagnostic evidence.
 * NOTE: `UNKNOWN` is NEVER mapped to healthy; it receives explicit warning rank/metadata.
 */
export const DETECT_SEVERITY_VISUALS: Readonly<
  Record<NormalizedSeverity, DetectSeverityVisualMeta>
> = Object.freeze({
  CRITICAL: Object.freeze({
    severity: "CRITICAL",
    label: "Critical",
    colorHex: "#EF4444",
    badgeVariant: "critical",
    ringRadius: DETECT_SEVERITY_RADII.CRITICAL,
    priorityRank: 4,
  }),
  HIGH: Object.freeze({
    severity: "HIGH",
    label: "High",
    colorHex: "#F97316",
    badgeVariant: "warning",
    ringRadius: DETECT_SEVERITY_RADII.HIGH,
    priorityRank: 3,
  }),
  MEDIUM: Object.freeze({
    severity: "MEDIUM",
    label: "Medium",
    colorHex: "#F59E0B",
    badgeVariant: "info",
    ringRadius: DETECT_SEVERITY_RADII.MEDIUM,
    priorityRank: 2,
  }),
  LOW: Object.freeze({
    severity: "LOW",
    label: "Low",
    colorHex: "#60A5FA",
    badgeVariant: "neutral",
    ringRadius: DETECT_SEVERITY_RADII.LOW,
    priorityRank: 1,
  }),
  UNKNOWN: Object.freeze({
    severity: "UNKNOWN",
    label: "Unknown Severity",
    colorHex: "#94A3B8",
    badgeVariant: "warning",
    ringRadius: DETECT_SEVERITY_RADII.LOW,
    priorityRank: 0,
  }),
});

export interface DetectMethodVisualMeta {
  readonly method: NormalizedDetectorMethod;
  readonly tierCode: "TIER_A" | "TIER_B" | "TIER_C" | "TIER_UNKNOWN";
  readonly label: string;
  readonly shortLabel: string;
  readonly collarShape: "hex" | "split_ring" | "diamond" | "neutral";
  readonly minSamplesLabel: string;
  readonly accentHex: string;
}

export const DETECT_METHOD_VISUALS: Readonly<
  Record<NormalizedDetectorMethod, DetectMethodVisualMeta>
> = Object.freeze({
  RULE_THRESHOLD: Object.freeze({
    method: "RULE_THRESHOLD",
    tierCode: "TIER_A",
    label: "Deterministic Rule Threshold",
    shortLabel: "Rule (Tier A)",
    collarShape: "hex",
    minSamplesLabel: "Active at N >= 1",
    accentHex: "#38BDF8",
  }),
  ZSCORE_FALLBACK: Object.freeze({
    method: "ZSCORE_FALLBACK",
    tierCode: "TIER_B",
    label: "Robust MAD Z-Score",
    shortLabel: "MAD Z-Score (Tier B)",
    collarShape: "split_ring",
    minSamplesLabel: "Active at N >= 8",
    accentHex: "#A78BFA",
  }),
  ISOLATION_FOREST: Object.freeze({
    method: "ISOLATION_FOREST",
    tierCode: "TIER_C",
    label: "Optional Isolation Forest ML",
    shortLabel: "Isolation Forest (Tier C)",
    collarShape: "diamond",
    minSamplesLabel: "Active at N >= 20",
    accentHex: "#34D399",
  }),
  UNSUPPORTED: Object.freeze({
    method: "UNSUPPORTED",
    tierCode: "TIER_UNKNOWN",
    label: "Unsupported Detector Tier",
    shortLabel: "Unknown Tier",
    collarShape: "neutral",
    minSamplesLabel: "Unverified tier",
    accentHex: "#94A3B8",
  }),
});

export const DETECT_ACTIVE_STATUSES: ReadonlySet<string> = new Set<WorkflowStatus>([
  "OPEN",
  "INVESTIGATING",
]);

export const DETECT_RESOLVED_STATUSES: ReadonlySet<string> = new Set<WorkflowStatus>([
  "RESOLVED",
  "DISMISSED",
]);

/**
 * Deterministic anomaly-prioritization comparator (ADR-046):
 *  1. Explicitly selected anomaly always wins slot #1 (keeps user focus in 3D).
 *  2. Active statuses (`OPEN`, `INVESTIGATING`) precede resolved/dismissed/unknown.
 *  3. Higher severity priority rank (`CRITICAL > HIGH > MEDIUM > LOW > UNKNOWN`).
 *  4. Higher `anomaly_score` (`0.0..1.0`).
 *  5. Newer `detectedAtMs` timestamp.
 *  6. Stable lexicographical `id` tie-breaker.
 */
export interface PrioritizableAnomalyLike {
  readonly id: string;
  readonly isActive: boolean;
  readonly severityRank: number;
  readonly anomalyScore: number;
  readonly detectedAtMs: number;
}

export function compareDetectAnomaliesForSpatialPriority(
  a: PrioritizableAnomalyLike,
  b: PrioritizableAnomalyLike,
  selectedAnomalyId: string | null = null,
): number {
  if (selectedAnomalyId) {
    const aSelected = a.id === selectedAnomalyId;
    const bSelected = b.id === selectedAnomalyId;
    if (aSelected !== bSelected) return aSelected ? -1 : 1;
  }
  if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
  if (a.severityRank !== b.severityRank) return b.severityRank - a.severityRank;
  if (a.anomalyScore !== b.anomalyScore) return b.anomalyScore - a.anomalyScore;
  if (a.detectedAtMs !== b.detectedAtMs) return b.detectedAtMs - a.detectedAtMs;
  return a.id.localeCompare(b.id);
}

// ============================================================================
// 6. Selection, Dock & Filter Types
// ============================================================================

export type DetectSelection =
  | { readonly kind: "none" }
  | {
      readonly kind: "anomaly";
      readonly anomalyId: string;
      readonly deviceId: string;
      readonly source: DataSourceType;
    }
  | {
      readonly kind: "device";
      readonly deviceId: string;
      readonly source: DataSourceType;
    }
  | {
      readonly kind: "detector_tier";
      readonly method: DetectorMethod;
    };

export type DetectDockState = "expanded" | "compact" | "collapsed";
export type DetectDockTab = "ledger" | "history" | "devices";
export type DetectSourceFilter = "ALL" | DataSourceType;
export type DetectPageSortKey = "detected_desc" | "score_desc" | "severity_desc" | "device_asc";

export function cycleDetectDockState(current: DetectDockState): DetectDockState {
  switch (current) {
    case "expanded":
      return "compact";
    case "compact":
      return "collapsed";
    case "collapsed":
      return "expanded";
  }
}

export function getDetectSelectionEntityKey(selection: DetectSelection): string | null {
  switch (selection.kind) {
    case "anomaly":
      return `anomaly:${selection.anomalyId}`;
    case "device":
      return `device:${selection.source}:${selection.deviceId}`;
    case "detector_tier":
      return `tier:${selection.method}`;
    case "none":
      return null;
  }
}

// ============================================================================
// 7. Pure Keyboard Interaction Guards & Shortcut Resolver (Zero DOM Globals)
// ============================================================================

const EDITABLE_TAG_NAMES = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const EDITABLE_ARIA_ROLES = new Set(["textbox", "searchbox", "combobox", "spinbutton"]);

export interface KeyboardTargetSnapshot {
  readonly tagName?: string | null;
  readonly isContentEditable?: boolean;
  readonly contentEditableAttr?: string | null;
  readonly role?: string | null;
  readonly insideEditable?: boolean;
  readonly insideModalDialog?: boolean;
}

export interface DetectKeyboardInput {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly repeat?: boolean;
  readonly isComposing?: boolean;
  readonly defaultPrevented?: boolean;
  readonly eventId?: string | null;
  readonly lastHandledEventId?: string | null;
  readonly target?: KeyboardTargetSnapshot | null;
  readonly hasOpenModalDialog?: boolean;
  readonly isMobileViewport?: boolean;
  readonly activePreset: DetectCameraPresetId;
  readonly selectedAnomalyId?: string | null;
  readonly anomalyIdsInOrder?: readonly string[];
}

export type DetectShortcutSuppressionReason =
  | "none"
  | "default_prevented"
  | "ime_composing"
  | "duplicate_event"
  | "repeat_key"
  | "modifier_key"
  | "editable_focus"
  | "modal_focus";

export type DetectKeyboardAction =
  | { readonly kind: "select_preset"; readonly preset: DetectCameraPresetId }
  | {
      readonly kind: "reset_active_preset";
      /** Preserves activePreset identity (distinct from pressing `1` -> CAM-01). */
      readonly activePreset: DetectCameraPresetId;
    }
  | {
      readonly kind: "cycle_anomaly";
      readonly direction: "prev" | "next";
      readonly targetAnomalyId: string | null;
    }
  | { readonly kind: "toggle_inspector" }
  | { readonly kind: "cycle_dock" }
  | { readonly kind: "dismiss" }
  | { readonly kind: "suppressed"; readonly reason: DetectShortcutSuppressionReason }
  | { readonly kind: "ignored" };

/**
 * Pure check for editable focus targets (input, textarea, select, contenteditable, ARIA input roles).
 */
export function isEditableTargetSnapshot(
  target: KeyboardTargetSnapshot | null | undefined,
): boolean {
  if (!target) return false;
  if (target.insideEditable) return true;
  if (target.isContentEditable) return true;
  if (target.contentEditableAttr === "" || target.contentEditableAttr === "true") {
    return true;
  }
  const tag = target.tagName?.trim().toUpperCase();
  if (tag && EDITABLE_TAG_NAMES.has(tag)) {
    return true;
  }
  const role = target.role?.trim().toLowerCase();
  if (role && EDITABLE_ARIA_ROLES.has(role)) {
    return true;
  }
  return false;
}

/**
 * Pure suppression guard for single-key chamber shortcuts.
 * Note: `Escape` is intentionally permitted even when a modal/dialog owns focus so standard
 * modal/inspector dismissal works cleanly.
 */
export function evaluateDetectShortcutSuppression(
  input: DetectKeyboardInput,
): { readonly suppressed: boolean; readonly reason: DetectShortcutSuppressionReason } {
  if (input.defaultPrevented) {
    return { suppressed: true, reason: "default_prevented" };
  }
  if (input.isComposing) {
    return { suppressed: true, reason: "ime_composing" };
  }
  if (
    input.eventId !== undefined &&
    input.eventId !== null &&
    input.eventId !== "" &&
    input.eventId === input.lastHandledEventId
  ) {
    return { suppressed: true, reason: "duplicate_event" };
  }
  if (input.repeat) {
    return { suppressed: true, reason: "repeat_key" };
  }

  const normalizedKey = input.key;
  if (normalizedKey === "Escape") {
    return { suppressed: false, reason: "none" };
  }

  if (input.ctrlKey || input.metaKey || input.altKey) {
    return { suppressed: true, reason: "modifier_key" };
  }
  if (isEditableTargetSnapshot(input.target)) {
    return { suppressed: true, reason: "editable_focus" };
  }
  if (input.hasOpenModalDialog || input.target?.insideModalDialog) {
    return { suppressed: true, reason: "modal_focus" };
  }
  return { suppressed: false, reason: "none" };
}

/**
 * Deterministic keyboard interaction resolver for the Signal Telemetry Chamber.
 * Preserves the strict distinction between `1`–`4` (select preset) and `R` (reset active preset).
 */
export function resolveDetectKeyboardAction(input: DetectKeyboardInput): DetectKeyboardAction {
  const guard = evaluateDetectShortcutSuppression(input);
  if (guard.suppressed) {
    return { kind: "suppressed", reason: guard.reason };
  }

  const key = input.key;

  if (key === "Escape") {
    return { kind: "dismiss" };
  }

  const mappedPreset = DETECT_SHORTCUT_TO_PRESET[key];
  if (mappedPreset) {
    return { kind: "select_preset", preset: mappedPreset };
  }

  const lower = key.toLowerCase();

  if (lower === "r") {
    return { kind: "reset_active_preset", activePreset: input.activePreset };
  }

  if (key === "[" || key === "]") {
    const direction: "prev" | "next" = key === "[" ? "prev" : "next";
    const list = input.anomalyIdsInOrder ?? [];
    if (list.length === 0) {
      return { kind: "cycle_anomaly", direction, targetAnomalyId: null };
    }
    const currentIdx = input.selectedAnomalyId ? list.indexOf(input.selectedAnomalyId) : -1;
    let nextIdx: number;
    if (currentIdx === -1) {
      nextIdx = direction === "next" ? 0 : list.length - 1;
    } else if (direction === "next") {
      nextIdx = (currentIdx + 1) % list.length;
    } else {
      nextIdx = (currentIdx - 1 + list.length) % list.length;
    }
    return {
      kind: "cycle_anomaly",
      direction,
      targetAnomalyId: list[nextIdx] ?? null,
    };
  }

  if (lower === "i") {
    return { kind: "toggle_inspector" };
  }

  if (lower === "d") {
    if (input.isMobileViewport) {
      return { kind: "ignored" };
    }
    return { kind: "cycle_dock" };
  }

  return { kind: "ignored" };
}
