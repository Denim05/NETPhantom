import {
  Activity,
  BarChart3,
  BrainCircuit,
  History,
  LayoutDashboard,
  Network,
  Radar,
  Route,
  Server,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  path: string;
  group: "MONITOR" | "SIMULATE & TRACE" | "INTELLIGENCE" | "RECORDS & SYSTEM";
  icon: LucideIcon;
  /** Single-environment routes lock the top Environment Switcher to their canonical provenance */
  lockedProvenance?: "REAL_AGENT" | "SIMULATED_ENGINE";
  /** Modules implementing Phase 4-7 engines display a subtle milestone indicator in headers, never fake data */
  roadmapPhase?: string;
}

export const NAV_GROUPS: Array<NavItem["group"]> = [
  "MONITOR",
  "SIMULATE & TRACE",
  "INTELLIGENCE",
  "RECORDS & SYSTEM",
];

/** Canonical 10-module navigation architecture per docs/design/04_INFORMATION_ARCHITECTURE.md */
export const NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    shortLabel: "Overview",
    path: "/",
    group: "MONITOR",
    icon: LayoutDashboard,
  },
  {
    id: "local-monitor",
    label: "Local Monitor",
    shortLabel: "Local",
    path: "/local-monitor",
    group: "MONITOR",
    icon: Activity,
    lockedProvenance: "REAL_AGENT",
  },
  {
    id: "devices",
    label: "Device Center",
    shortLabel: "Devices",
    path: "/devices",
    group: "MONITOR",
    icon: Server,
  },
  {
    id: "sim",
    label: "PhantomSim",
    shortLabel: "Sim",
    path: "/sim",
    group: "SIMULATE & TRACE",
    icon: Network,
    lockedProvenance: "SIMULATED_ENGINE",
    roadmapPhase: "Phase 5",
  },
  {
    id: "trace",
    label: "PhantomTrace",
    shortLabel: "Trace",
    path: "/trace",
    group: "SIMULATE & TRACE",
    icon: Route,
    roadmapPhase: "Phase 4 / 5",
  },
  {
    id: "detect",
    label: "PhantomDetect",
    shortLabel: "Detect",
    path: "/detect",
    group: "INTELLIGENCE",
    icon: Radar,
    roadmapPhase: "Phase 6",
  },
  {
    id: "ai",
    label: "PhantomAI",
    shortLabel: "AI",
    path: "/ai",
    group: "INTELLIGENCE",
    icon: BrainCircuit,
    roadmapPhase: "Phase 6",
  },
  {
    id: "history",
    label: "Diagnostic History",
    shortLabel: "History",
    path: "/history",
    group: "RECORDS & SYSTEM",
    icon: History,
    roadmapPhase: "Phase 6 / 7",
  },
  {
    id: "analytics",
    label: "Analytics & Reports",
    shortLabel: "Analytics",
    path: "/analytics",
    group: "RECORDS & SYSTEM",
    icon: BarChart3,
    roadmapPhase: "Phase 7",
  },
  {
    id: "settings",
    label: "Settings",
    shortLabel: "Settings",
    path: "/settings",
    group: "RECORDS & SYSTEM",
    icon: Settings,
  },
];

export const MOBILE_QUICK_NAV_IDS = ["overview", "sim", "detect", "ai"] as const;

export function findNavItem(pathname: string): NavItem {
  if (pathname === "/") return NAV_ITEMS[0];
  if (pathname.startsWith("/design-lab")) {
    return {
      id: "design-lab",
      label: "Design Lab",
      shortLabel: "Design Lab",
      path: "/design-lab",
      group: "RECORDS & SYSTEM",
      icon: Settings,
    };
  }
  return (
    NAV_ITEMS.find((item) => item.path !== "/" && pathname.startsWith(item.path)) ??
    NAV_ITEMS[0]
  );
}
