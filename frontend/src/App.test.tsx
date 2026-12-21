import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App Foundation Scaffold", () => {
  it("renders NetPhantom identity and strict provenance honesty badges", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "NetPhantom" })).toBeInTheDocument();
    expect(screen.getByText("REAL AGENT")).toBeInTheDocument();
    expect(screen.getByText("SIMULATED")).toBeInTheDocument();
    expect(
      screen.getByText(/Live metrics are never fabricated/i),
    ).toBeInTheDocument();
  });
});
