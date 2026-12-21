import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EpistemicTierBadge, ProvenanceBadge, SeverityBadge } from "./badge";
import { Button } from "./button";
import { MetricStrip } from "./metric-strip";
import { ErrorPanel } from "./state-panels";
import { StatusIndicator } from "./status-indicator";

describe("NetPhantom Design System Primitives", () => {
  it("renders distinct provenance badges with explicit labels", () => {
    render(
      <div>
        <ProvenanceBadge source="REAL_AGENT" />
        <ProvenanceBadge source="SIMULATED_ENGINE" />
        <ProvenanceBadge source="DEMO_SANDBOX" />
      </div>,
    );
    expect(screen.getByText("REAL AGENT")).toBeInTheDocument();
    expect(screen.getByText("SIMULATED")).toBeInTheDocument();
    expect(screen.getByText("DEMO SANDBOX")).toBeInTheDocument();
  });

  it("renders all 5 PhantomAI epistemic tiers distinctly", () => {
    render(
      <div>
        <EpistemicTierBadge tier={1} />
        <EpistemicTierBadge tier={2} />
        <EpistemicTierBadge tier={3} />
        <EpistemicTierBadge tier={4} />
        <EpistemicTierBadge tier={5} />
        <SeverityBadge severity="CRITICAL" />
      </div>,
    );
    expect(screen.getByText(/OBSERVED FACT/i)).toBeInTheDocument();
    expect(screen.getByText(/ML FINDING/i)).toBeInTheDocument();
    expect(screen.getByText(/RULE-BASED CONCLUSION/i)).toBeInTheDocument();
    expect(screen.getByText(/AI-GENERATED EXPLANATION/i)).toBeInTheDocument();
    expect(screen.getByText(/UNVERIFIED RECOMMENDATION/i)).toBeInTheDocument();
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
  });

  it("sets aria-busy and disables button while loading", () => {
    render(<Button loading>Saving</Button>);
    const btn = screen.getByRole("button", { name: /saving/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("renders non-color-only status indicators and hairline metric strips", () => {
    render(
      <div>
        <StatusIndicator status="NO_ACTIVE_AGENT" />
        <StatusIndicator status="LOCKED_IN_DEMO_SANDBOX" />
        <MetricStrip
          items={[
            { id: "a", label: "Avg Latency", value: "—" },
            { id: "b", label: "Packet Loss", value: "0.0%" },
          ]}
        />
      </div>,
    );
    expect(screen.getByText("NO ACTIVE AGENT")).toBeInTheDocument();
    expect(screen.getByText("LOCKED IN DEMO")).toBeInTheDocument();
    expect(screen.getByText("Avg Latency")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders ErrorPanel alert with request_id and retry callback", () => {
    const onRetry = vi.fn();
    render(
      <ErrorPanel
        message="PostgreSQL database is not reachable."
        requestId="req-abc-123"
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(/req-abc-123/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
