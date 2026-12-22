import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import DesignLabPage from "./DesignLabPage";

vi.mock("recharts", async () => {
  const actual = await vi.importActual<typeof import("recharts")>("recharts");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => (
      <div style={{ width: 640, height: 240 }}>
        {React.isValidElement(children)
          ? React.cloneElement(children as React.ReactElement<{ width?: number; height?: number }>, {
              width: 640,
              height: 240,
            })
          : children}
      </div>
    ),
  };
});

describe("DesignLabPage (Stage 6 Orbit Spatial Intelligence Concepts A, B, C)", () => {
  it("switches cleanly between Concepts A, B, C and 10-Asset Modes and clears readiness to UNMEASURED when OFFLINE", () => {
    render(
      <MemoryRouter initialEntries={["/design-lab"]}>
        <DesignLabPage />
      </MemoryRouter>,
    );

    // Concept A — Orbit Product Intelligence
    expect(screen.getByText("Concept A · Orbit Product Intelligence")).toBeInTheDocument();
    expect(screen.getByLabelText("Concept A Orbit Product Intelligence")).toBeInTheDocument();
    expect(screen.getByRole("meter")).toBeInTheDocument();

    // Concept B — Spatial Liquid Glass
    fireEvent.click(screen.getByRole("tab", { name: "Concept B" }));
    expect(screen.getByText("Concept B · Spatial Liquid Glass")).toBeInTheDocument();
    expect(screen.getByLabelText("Concept B Spatial Liquid Glass")).toBeInTheDocument();

    // Concept C — Hybrid NetPhantom Identity
    fireEvent.click(screen.getByRole("tab", { name: "Concept C" }));
    expect(screen.getByText("Concept C · Hybrid NetPhantom Identity")).toBeInTheDocument();
    expect(screen.getByLabelText("Concept C Hybrid NetPhantom Identity")).toBeInTheDocument();

    // Switching preview state to OFFLINE removes deterministic readiness score (never fabricates when offline)
    fireEvent.click(screen.getByRole("button", { name: "OFFLINE" }));
    expect(screen.getAllByText("AWAITING_AGENT").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("UNMEASURED").length).toBeGreaterThanOrEqual(1);

    // 10-Asset Library & 4 Presentation Modes tab
    fireEvent.click(screen.getByRole("tab", { name: "10-Asset & Modes" }));
    expect(
      screen.getByLabelText("NetPhantom 10-Asset Hardware Family and Presentation Modes"),
    ).toBeInTheDocument();
    expect(screen.getByText("Mode 3 · Compact Hardware Indicators")).toBeInTheDocument();
    expect(screen.getByText("Mode 4 · Static Mobile Schematic")).toBeInTheDocument();
  });
});
