import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { GatewayApplianceHero } from "./GatewayApplianceHero";

describe("GatewayApplianceHero (3D Visual Prototype Gate)", () => {
  it("renders accessible static fallback when WebGL is unavailable and displays honest status", () => {
    render(
      <GatewayApplianceHero
        status="NO_ACTIVE_AGENT"
        agentName={null}
        osName={null}
        agentVersion={null}
        lastHeartbeatLabel="Never"
      />,
    );

    expect(screen.getByText("No Local Agent Enrolled")).toBeInTheDocument();
    expect(screen.getByText("STATIC · NP-1U GATEWAY")).toBeInTheDocument();
    expect(screen.getByText("Pending heartbeat")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("NO_ACTIVE_AGENT"),
    );
  });

  it("respects prefers-reduced-motion and renders genuine agent metadata", () => {
    const matchMediaSpy = vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(
      <GatewayApplianceHero
        status="ONLINE"
        agentName="DevLaptop-Win11"
        osName="Windows 11"
        agentVersion="0.4.0-m4.4"
        lastHeartbeatLabel="5s ago"
      />,
    );

    expect(screen.getByText("DevLaptop-Win11")).toBeInTheDocument();
    expect(screen.getByText("Windows 11")).toBeInTheDocument();
    expect(screen.getByText("0.4.0-m4.4")).toBeInTheDocument();
    expect(screen.getByText("Reduced Motion")).toBeInTheDocument();
    matchMediaSpy.mockRestore();
  });
});
