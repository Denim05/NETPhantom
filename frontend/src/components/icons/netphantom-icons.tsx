import * as React from "react";

/**
 * NetPhantom Unified Dual-Layer Technical SVG Iconography (ADR-032 / NP-P64-03 §6).
 *
 * 18 bespoke cybersecurity & network infrastructure vector icons on a 24x24 grid
 * with uniform 1.5px stroke, rounded technical caps/joins, and zero emoji or extra icon libraries.
 */

export interface NetPhantomIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
  strokeWidth?: number;
  /** Accessible label; when omitted, icon is marked aria-hidden="true" */
  label?: string;
}

function createTechnicalIcon(
  displayName: string,
  renderPaths: () => React.ReactNode,
): React.FC<NetPhantomIconProps> {
  const IconComponent: React.FC<NetPhantomIconProps> = ({
    size = 18,
    strokeWidth = 1.5,
    label,
    className,
    ...rest
  }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      {...rest}
    >
      {renderPaths()}
    </svg>
  );
  IconComponent.displayName = displayName;
  return IconComponent;
}

/** 1. Spectral Node — NetPhantom flagship core emblem */
export const IconSpectralNode = createTechnicalIcon("IconSpectralNode", () => (
  <>
    <polygon points="12 2.5 20 7.2 20 16.8 12 21.5 4 16.8 4 7.2" />
    <circle cx="12" cy="12" r="2.5" />
    <line x1="12" y1="2.5" x2="12" y2="9.5" />
    <line x1="20" y1="16.8" x2="14.2" y2="13.3" />
    <line x1="4" y1="16.8" x2="9.8" y2="13.3" />
  </>
));

/** 2. Enterprise Gateway (1U rack appliance with WAN/LAN ports) */
export const IconEnterpriseGateway = createTechnicalIcon("IconEnterpriseGateway", () => (
  <>
    <rect x="2.5" y="7" width="19" height="10" rx="2" />
    <circle cx="6.2" cy="12" r="1.2" />
    <line x1="10" y1="10.5" x2="10" y2="13.5" />
    <line x1="13" y1="10.5" x2="13" y2="13.5" />
    <line x1="16" y1="10.5" x2="16" y2="13.5" />
    <rect x="18" y="10.5" width="1.8" height="3" rx="0.4" />
  </>
));

/** 3. Edge Router (bidirectional uplink vectors) */
export const IconEdgeRouter = createTechnicalIcon("IconEdgeRouter", () => (
  <>
    <rect x="3" y="12.5" width="18" height="6.5" rx="1.8" />
    <circle cx="6.5" cy="15.75" r="1" />
    <line x1="11" y1="15.75" x2="17.5" y2="15.75" />
    <path d="M8 12.5V6.5m0 0-2.5 2.5M8 6.5l2.5 2.5" />
    <path d="M16 6.5v6m0 0-2.5-2.5m2.5 2.5 2.5-2.5" />
  </>
));

/** 4. Managed Switch (dual-row RJ45 port matrix) */
export const IconManagedSwitch = createTechnicalIcon("IconManagedSwitch", () => (
  <>
    <rect x="2.5" y="6.5" width="19" height="11" rx="2" />
    <path d="M6 10h2M10 10h2M14 10h2M18 10h0.5" />
    <path d="M6 14h2M10 14h2M14 14h2M18 14h0.5" />
  </>
));

/** 5. Firewall Appliance (packet inspection barrier) */
export const IconFirewallAppliance = createTechnicalIcon("IconFirewallAppliance", () => (
  <>
    <rect x="3" y="4.5" width="18" height="15" rx="2" />
    <line x1="3" y1="9.5" x2="21" y2="9.5" />
    <line x1="3" y1="14.5" x2="21" y2="14.5" />
    <line x1="9" y1="4.5" x2="9" y2="9.5" />
    <line x1="15" y1="9.5" x2="15" y2="14.5" />
    <line x1="9" y1="14.5" x2="9" y2="19.5" />
  </>
));

/** 6. Server Rack (multi-U vertical chassis) */
export const IconServerRack = createTechnicalIcon("IconServerRack", () => (
  <>
    <rect x="5" y="2.5" width="14" height="19" rx="2" />
    <line x1="5" y1="8.8" x2="19" y2="8.8" />
    <line x1="5" y1="15.2" x2="19" y2="15.2" />
    <circle cx="8.5" cy="5.7" r="0.8" />
    <circle cx="8.5" cy="12" r="0.8" />
    <circle cx="8.5" cy="18.3" r="0.8" />
    <line x1="12" y1="5.7" x2="15.5" y2="5.7" />
    <line x1="12" y1="12" x2="15.5" y2="12" />
    <line x1="12" y1="18.3" x2="15.5" y2="18.3" />
  </>
));

/** 7. Cloud Gateway (upstream virtual/simulated edge transit) */
export const IconCloudGateway = createTechnicalIcon("IconCloudGateway", () => (
  <>
    <path d="M6.8 14.5h10.8a3.4 3.4 0 0 0 .5-6.75A5 5 0 0 0 8.4 6.6a3.8 3.8 0 0 0-1.6 7.9Z" />
    <rect x="6" y="17" width="12" height="4" rx="1.2" />
    <line x1="12" y1="14.5" x2="12" y2="17" />
    <circle cx="9" cy="19" r="0.6" />
    <line x1="12" y1="19" x2="15.5" y2="19" />
  </>
));

/** 8. Wireless Access Point (concentric RF emitter) */
export const IconWirelessAp = createTechnicalIcon("IconWirelessAp", () => (
  <>
    <circle cx="12" cy="12" r="2.2" />
    <path d="M7.8 7.8a6 6 0 0 0 0 8.4" />
    <path d="M16.2 7.8a6 6 0 0 1 0 8.4" />
    <path d="M4.8 4.8a10.2 10.2 0 0 0 0 14.4" />
    <path d="M19.2 4.8a10.2 10.2 0 0 1 0 14.4" />
  </>
));

/** 9. DNS Resolver (name-to-address lookup node) */
export const IconDnsResolver = createTechnicalIcon("IconDnsResolver", () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <ellipse cx="12" cy="12" rx="3.8" ry="8.5" />
    <line x1="3.8" y1="9.5" x2="20.2" y2="9.5" />
    <line x1="3.8" y1="14.5" x2="20.2" y2="14.5" />
  </>
));

/** 10. Blast Radius (topological propagation rings) */
export const IconBlastRadius = createTechnicalIcon("IconBlastRadius", () => (
  <>
    <circle cx="12" cy="12" r="2.2" />
    <circle cx="12" cy="12" r="5.8" strokeDasharray="2.5 2.5" />
    <circle cx="12" cy="12" r="9.5" strokeDasharray="3.5 3" />
    <line x1="12" y1="2.5" x2="12" y2="5.5" />
    <line x1="19" y1="16" x2="16.5" y2="14.6" />
    <line x1="5" y1="16" x2="7.5" y2="14.6" />
  </>
));

/** 11. Provenance Real (REAL_AGENT hardware sensor pulse) */
export const IconProvenanceReal = createTechnicalIcon("IconProvenanceReal", () => (
  <>
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
    <path d="M6.5 12h2.4l1.6-3.2 2.4 6.4 1.6-3.2h3" />
  </>
));

/** 12. Provenance Sim (SIMULATED_ENGINE virtual topology cube) */
export const IconProvenanceSim = createTechnicalIcon("IconProvenanceSim", () => (
  <>
    <path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4Z" />
    <path d="M12 12 20 7.4M12 12 4 7.4M12 12v9.2" />
  </>
));

/** 13. Epistemic Fact (Tier 1 verified measurement badge) */
export const IconEpistemicFact = createTechnicalIcon("IconEpistemicFact", () => (
  <>
    <rect x="4" y="3.5" width="16" height="17" rx="2" />
    <path d="m8.5 12 2.2 2.2 4.8-4.8" />
    <line x1="8" y1="17" x2="16" y2="17" />
  </>
));

/** 14. Anomaly Sigma (statistical deviation curve + threshold) */
export const IconAnomalySigma = createTechnicalIcon("IconAnomalySigma", () => (
  <>
    <path d="M18 5H7l5.5 7L7 19h11" />
    <circle cx="19" cy="12" r="1.5" />
  </>
));

/** 15. Deterministic Rule (logic gate / rule tree) */
export const IconDeterministicRule = createTechnicalIcon("IconDeterministicRule", () => (
  <>
    <circle cx="6" cy="6" r="2.2" />
    <circle cx="6" cy="18" r="2.2" />
    <circle cx="18" cy="12" r="2.2" />
    <path d="M8.2 6H12v12H8.2M12 12h3.8" />
  </>
));

/** 16. Grounded AI (citation-anchored synthesis prism) */
export const IconGroundedAi = createTechnicalIcon("IconGroundedAi", () => (
  <>
    <path d="M12 3 14.4 9.6 21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z" />
    <circle cx="12" cy="12" r="1.5" />
  </>
));

/** 17. Read-Only Shield (strict non-mutating diagnostic guarantee) */
export const IconReadOnlyShield = createTechnicalIcon("IconReadOnlyShield", () => (
  <>
    <path d="M12 2.8 19.5 6v5.5c0 4.6-3.1 8.5-7.5 9.7-4.4-1.2-7.5-5.1-7.5-9.7V6Z" />
    <rect x="9.5" y="11" width="5" height="4" rx="0.8" />
    <path d="M10.5 11V9.5a1.5 1.5 0 0 1 3 0V11" />
  </>
));

/** 18. Packet Conduit (curved spatial telemetry path) */
export const IconPacketConduit = createTechnicalIcon("IconPacketConduit", () => (
  <>
    <circle cx="5" cy="16.5" r="2" />
    <circle cx="19" cy="7.5" r="2" />
    <path d="M6.8 15.4C9.5 10 14.5 14 17.2 8.6" />
    <circle cx="12" cy="12" r="1.2" />
  </>
));

export const NETPHANTOM_ICON_REGISTRY = {
  IconSpectralNode,
  IconEnterpriseGateway,
  IconEdgeRouter,
  IconManagedSwitch,
  IconFirewallAppliance,
  IconServerRack,
  IconCloudGateway,
  IconWirelessAp,
  IconDnsResolver,
  IconBlastRadius,
  IconProvenanceReal,
  IconProvenanceSim,
  IconEpistemicFact,
  IconAnomalySigma,
  IconDeterministicRule,
  IconGroundedAi,
  IconReadOnlyShield,
  IconPacketConduit,
} as const;

export type NetPhantomIconName = keyof typeof NETPHANTOM_ICON_REGISTRY;
