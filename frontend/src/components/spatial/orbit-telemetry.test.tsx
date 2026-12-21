import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  CompactHardwareIndicator,
  computeDeterministicReadiness,
  EditorialStatTile,
  RadialHealthGauge,
  SignalArcStrip,
} from "./orbit-telemetry";

describe("Orbit Spatial Telemetry Primitives", () => {
  it("computes deterministic readiness strictly from real measurements and returns UNMEASURED when offline", () => {
    const offline = computeDeterministicReadiness({
      agentOnline: false,
      gatewayRttMs: 2.0,
      dnsRcode: "NOERROR",
      dnsRttMs: 10.0,
      latencyAvgMs: 18.0,
      packetLossPct: 0.0,
    });
    expect(offline.score).toBeNull();
    expect(offline.band).toBe("UNMEASURED");

    const healthy = computeDeterministicReadiness({
      agentOnline: true,
      gatewayRttMs: 2.0,
      dnsRcode: "NOERROR",
      dnsRttMs: 10.0,
      latencyAvgMs: 18.0,
      packetLossPct: 0.0,
    });
    expect(healthy.score).toBeGreaterThanOrEqual(95);
    expect(healthy.band).toBe("OPTIMAL");

    const degraded = computeDeterministicReadiness({
      agentOnline: true,
      gatewayRttMs: 4.0,
      dnsRcode: "SERVFAIL",
      dnsRttMs: null,
      latencyAvgMs: 95.0,
      packetLossPct: 12.0,
    });
    expect(degraded.score).not.toBeNull();
    expect(degraded.score!).toBeLessThan(60);
    expect(degraded.band).not.toBe("OPTIMAL");
  });

  it("renders accessible ARIA meter semantics on RadialHealthGauge and editorial tiles", () => {
    render(
      <div>
        <RadialHealthGauge score={96} band="OPTIMAL" label="Network Readiness" />
        <EditorialStatTile label="Gateway RTT" value="2.0" unit="ms" accent="emerald" />
        <CompactHardwareIndicator assetId="NP-3D-GW-01" status="ONLINE" hostName="Win11-Host" />
        <SignalArcStrip label="Packet Delivery" valueText="100.0%" fillRatio={1} tone="emerald" />
      </div>,
    );

    const meter = screen.getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuenow", "96");
    expect(meter).toHaveAttribute("aria-valuetext", "96% OPTIMAL");
    expect(screen.getByText("2.0")).toBeInTheDocument();
    expect(screen.getByText("Win11-Host")).toBeInTheDocument();
    expect(screen.getByText("100.0%")).toBeInTheDocument();
  });
});
