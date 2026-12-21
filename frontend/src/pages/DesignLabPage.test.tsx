import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import DesignLabPage from "./DesignLabPage";

describe("DesignLabPage (Visual Concept Laboratory — Concepts A, B, C)", () => {
  it("switches cleanly between Concept A, Concept B, and Concept C and clears metrics when OFFLINE", () => {
    render(
      <MemoryRouter initialEntries={["/design-lab"]}>
        <DesignLabPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Concept A · Cinematic Spatial")).toBeInTheDocument();
    expect(screen.getByLabelText("Concept A Cinematic Spatial")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Concept B" }));
    expect(screen.getByText("Concept B · Apple-Inspired Liquid Glass")).toBeInTheDocument();
    expect(screen.getByLabelText("Concept B Apple-Inspired Liquid Glass")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Concept C" }));
    expect(screen.getByText("Concept C · Futuristic Cyber Infrastructure")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Concept C Futuristic Cyber Infrastructure"),
    ).toBeInTheDocument();

    // Switching preview state to OFFLINE removes representative numbers (never fabricates when offline)
    fireEvent.click(screen.getByRole("button", { name: "OFFLINE" }));
    expect(screen.getByText("AWAITING_AGENT")).toBeInTheDocument();
  });
});
