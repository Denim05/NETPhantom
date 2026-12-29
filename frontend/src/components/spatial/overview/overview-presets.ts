import type { DataSourceType, EnvironmentScope } from "@/lib/types";

/**
 * Stage A — Pure TypeScript Overview Camera Presets, Selection & Keyboard Guards.
 *
 * STRICT INVARIANT: ZERO Three.js / R3F / Drei imports.
 * Lives safely in the lightweight main entry chunk without pulling any 3D vendor code.
 */

export type OverviewCameraPresetId =
  | "chamber"
  | "real_wing"
  | "sim_wing"
  | "system_core"
  | "entity_focus";

export type OverviewCameraCode = "CAM-01" | "CAM-02" | "CAM-03" | "CAM-04" | "CAM-05";

export interface OverviewCameraPresetDefinition {
  id: OverviewCameraPresetId;
  code: OverviewCameraCode;
  label: string;
  shortLabel: string;
  shortcutKey: "1" | "2" | "3" | "4" | null;
  description: string;
}

/**
 * Canonical Milestone 6.4.2 camera presets (NP-M642-04 §1).
 * Note: `R` is strictly reserved for resetting manual orbit/pan/zoom drift back
 * to the CURRENTLY active preset (distinct from `1` -> CAM-01).
 */
export const OVERVIEW_CAMERA_PRESETS: Record<
  OverviewCameraPresetId,
  OverviewCameraPresetDefinition
> = {
  chamber: {
    id: "chamber",
    code: "CAM-01",
    label: "Command Overview",
    shortLabel: "Chamber",
    shortcutKey: "1",
    description: "Balanced dual-wing view of the Orbital Command Chamber.",
  },
  real_wing: {
    id: "real_wing",
    code: "CAM-02",
    label: "Real Local Wing",
    shortLabel: "Real Wing",
    shortcutKey: "2",
    description: "Focused view of observed local host, gateway, and probe boundaries.",
  },
  sim_wing: {
    id: "sim_wing",
    code: "CAM-03",
    label: "Simulated Fleet",
    shortLabel: "Sim Fleet",
    shortcutKey: "3",
    description: "Focused view of the virtual PhantomSim infrastructure orbit.",
  },
  system_core: {
    id: "system_core",
    code: "CAM-04",
    label: "System Core",
    shortLabel: "System Core",
    shortcutKey: "4",
    description: "Direct view of PostgreSQL, Embarko Polling, and Intelligence Engine status.",
  },
  entity_focus: {
    id: "entity_focus",
    code: "CAM-05",
    label: "Focused Entity",
    shortLabel: "Focused",
    shortcutKey: null,
    description: "Dynamic framing around the selected device, probe boundary, or incident.",
  },
};

export const OVERVIEW_SELECTABLE_PRESETS: OverviewCameraPresetDefinition[] = [
  OVERVIEW_CAMERA_PRESETS.chamber,
  OVERVIEW_CAMERA_PRESETS.real_wing,
  OVERVIEW_CAMERA_PRESETS.sim_wing,
  OVERVIEW_CAMERA_PRESETS.system_core,
];

export type ProbeBoundaryHopKey = "dns_resolver" | "upstream_wan" | "external_target";
export type OverviewSubsystemKey = "postgres" | "polling" | "intelligence";

export type OverviewSelection =
  | { kind: "none" }
  | {
      kind: "device";
      source: DataSourceType;
      entityKey: string;
      deviceId?: string;
    }
  | {
      kind: "probe-boundary";
      hopKey: ProbeBoundaryHopKey;
    }
  | {
      kind: "incident";
      incidentId: string;
      source: DataSourceType;
      targetEntityKey: string | null;
    }
  | {
      kind: "subsystem";
      subsystem: OverviewSubsystemKey;
    };

export type OverviewDockState = "collapsed" | "compact" | "expanded";
export type OverviewDockTab = "telemetry" | "incidents" | "activity";
export type OverviewProvenanceFilter = "all" | "REAL_AGENT" | "SIMULATED_ENGINE";

export function resolveCameraPresetForScope(scope: EnvironmentScope): OverviewCameraPresetId {
  switch (scope) {
    case "real":
      return "real_wing";
    case "simulated":
      return "sim_wing";
    default:
      return "chamber";
  }
}

export function getSelectionEntityKey(selection: OverviewSelection): string | null {
  switch (selection.kind) {
    case "device":
      return selection.entityKey;
    case "probe-boundary":
      return `real:probe:${selection.hopKey}`;
    case "incident":
      return selection.targetEntityKey;
    case "subsystem":
      return `system:${selection.subsystem}`;
    default:
      return null;
  }
}

const EDITABLE_ROLES = new Set([
  "textbox",
  "searchbox",
  "combobox",
  "spinbutton",
]);

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (el instanceof HTMLElement && el.isContentEditable) {
    return true;
  }
  const contentEditableAttr = el.getAttribute("contenteditable");
  if (contentEditableAttr === "" || contentEditableAttr === "true") {
    return true;
  }
  const role = el.getAttribute("role");
  if (role && EDITABLE_ROLES.has(role.toLowerCase())) {
    return true;
  }
  return Boolean(
    el.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]',
    ),
  );
}

export function hasOpenModalDialog(): boolean {
  if (typeof document === "undefined") return false;
  return (
    document.querySelector(
      '[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"]',
    ) !== null
  );
}

/**
 * Unified input-focus, modifier-key, and modal exclusion guard (NP-M642-04 §4.1).
 *
 * Returns `true` when single-key Overview shortcuts (`1`–`4`, `R`, `I`, `D`, `[`, `]`)
 * MUST be suppressed:
 *  1. Any modifier key (`Ctrl`, `Meta`, `Alt`) is held (preserves `Ctrl+R`, `Ctrl+1..4`, `Ctrl+\`).
 *  2. IME composition is active or the event was already handled (`defaultPrevented`).
 *  3. Focus or event target resides inside an editable or form input element.
 *  4. Any modal dialog (`[role="dialog"][aria-modal="true"]`, open Radix `[role="dialog"][data-state="open"]`,
 *     or `[role="alertdialog"]`) is mounted (e.g. EnrollAgentDialog, AppShell slide-over navigation drawer,
 *     or expanded SpatialBottomSheet).
 */
export function isEditableOrModalFocus(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return true;
  }
  if (event.isComposing || event.defaultPrevented) {
    return true;
  }

  const targetEl = event.target instanceof Element ? event.target : null;
  if (isEditableElement(targetEl)) {
    return true;
  }

  if (typeof document !== "undefined") {
    if (isEditableElement(document.activeElement)) {
      return true;
    }
    if (hasOpenModalDialog()) {
      return true;
    }
  }

  return false;
}

export function cycleDockState(current: OverviewDockState): OverviewDockState {
  if (current === "collapsed") return "compact";
  if (current === "compact") return "expanded";
  return "compact";
}
