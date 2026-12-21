import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useUiStore } from "@/stores/ui-store";
import { Combobox } from "./combobox";
import { FilterBar } from "./filter-bar";
import { GlassSurface } from "./glass-surface";
import { Pagination } from "./pagination";
import { SpotlightCard } from "./spotlight-card";
import { TimeRangeControl } from "./time-range-control";

describe("Phantom Glass Waves 1–2 Optical & Phase 2 Primitives", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.classList.remove("solid-surfaces", "reduced-motion");
  });

  it("renders GlassSurface L1/L2/L3 and downgrades nested glass-on-glass to opaque fallback (PG-AC-002)", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(
      <GlassSurface level={2} provenanceSheen="simulated" data-testid="outer-glass">
        <span>Outer L2</span>
        <GlassSurface level={1} data-testid="inner-glass">
          <span>Inner Forced Solid</span>
        </GlassSurface>
      </GlassSurface>,
    );

    const outer = screen.getByTestId("outer-glass");
    const inner = screen.getByTestId("inner-glass");
    expect(outer).toHaveAttribute("data-glass-level", "l2");
    expect(outer.className).toContain("glass-l2");
    expect(inner).toHaveAttribute("data-glass-level", "nested-solid");
    expect(inner.className).not.toContain("glass-l1");
    expect(container.querySelectorAll(".glass-l1").length).toBe(0);
    expect(warnSpy).toHaveBeenCalled();
  });

  it("activates SpotlightCard on mouse pointer and ignores touch pointers (UX-DEC-05)", () => {
    render(
      <SpotlightCard data-testid="spot-card" spotTone="emerald">
        <span>Operator Card</span>
      </SpotlightCard>,
    );
    const card = screen.getByTestId("spot-card");
    expect(card).toHaveAttribute("data-spot-active", "false");

    const touchEvt = new Event("pointermove", { bubbles: true });
    Object.defineProperty(touchEvt, "pointerType", { value: "touch" });
    card.dispatchEvent(touchEvt);
    expect(card).toHaveAttribute("data-spot-active", "false");

    const mouseEvt = new Event("pointermove", { bubbles: true });
    Object.defineProperty(mouseEvt, "pointerType", { value: "mouse" });
    Object.defineProperty(mouseEvt, "clientX", { value: 80 });
    Object.defineProperty(mouseEvt, "clientY", { value: 40 });
    card.dispatchEvent(mouseEvt);
    expect(card).toHaveAttribute("data-spot-active", "true");

    fireEvent.pointerLeave(card);
    expect(card).toHaveAttribute("data-spot-active", "false");
  });

  it("toggles html.solid-surfaces and html.reduced-motion cleanly via ui-store (ADR-020)", () => {
    useUiStore.getState().setSolidSurfaces(true);
    expect(document.documentElement.classList.contains("solid-surfaces")).toBe(true);
    useUiStore.getState().setSolidSurfaces(false);
    expect(document.documentElement.classList.contains("solid-surfaces")).toBe(false);

    useUiStore.getState().setReducedMotion(true);
    expect(document.documentElement.classList.contains("reduced-motion")).toBe(true);
    useUiStore.getState().setReducedMotion(false);
    expect(document.documentElement.classList.contains("reduced-motion")).toBe(false);
  });

  it("renders Pagination with accessible aria-current, range summary, and page navigation (2.15)", () => {
    const onPageChange = vi.fn();
    render(
      <Pagination page={2} pageSize={20} totalItems={95} onPageChange={onPageChange} />,
    );

    expect(screen.getByRole("navigation", { name: /Pagination/i })).toBeInTheDocument();
    expect(screen.getByText("Showing 21–40 of 95")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("renders FilterBar search, active facet count, and Clear filters action (2.18)", () => {
    const onSearchChange = vi.fn();
    const onClearAll = vi.fn();
    render(
      <FilterBar
        searchValue="router"
        onSearchChange={onSearchChange}
        activeFilterCount={2}
        onClearAll={onClearAll}
        facets={<span>Facet Controls</span>}
      />,
    );

    expect(screen.getByRole("region", { name: /Filters/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear filters \(2\)/i }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it("supports TimeRangeControl presets and validates custom date ranges (2.19)", () => {
    const onChange = vi.fn();
    const onCustomRangeChange = vi.fn();
    render(
      <TimeRangeControl
        value="1h"
        onChange={onChange}
        timezone="UTC"
        allowCustomRange
        onCustomRangeChange={onCustomRangeChange}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "24h" }));
    expect(onChange).toHaveBeenCalledWith("24h");
    onCustomRangeChange.mockClear();

    fireEvent.click(screen.getByRole("button", { name: /Select custom date range/i }));
    fireEvent.change(screen.getByLabelText(/Start Date & Time/i), {
      target: { value: "2026-12-22T12:00" },
    });
    fireEvent.change(screen.getByLabelText(/End Date & Time/i), {
      target: { value: "2026-12-22T10:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Apply Range/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("End time must be after start time.");
    expect(onCustomRangeChange).not.toHaveBeenCalled();
  });

  it("supports searchable keyboard-accessible Combobox with provenance options (2.5)", () => {
    const onValueChange = vi.fn();
    render(
      <Combobox
        ariaLabel="Select target node"
        value=""
        onValueChange={onValueChange}
        options={[
          { value: "dev-1", label: "DevLaptop-Win11", provenance: "REAL_AGENT" },
          { value: "sim-1", label: "Core Router (rtr-core-1)", provenance: "SIMULATED_ENGINE" },
        ]}
      />,
    );

    const trigger = screen.getByRole("combobox", { name: /Select target node/i });
    fireEvent.click(trigger);

    const searchInput = screen.getByRole("searchbox");
    fireEvent.change(searchInput, { target: { value: "Core" } });
    expect(screen.queryByText("DevLaptop-Win11")).not.toBeInTheDocument();
    expect(screen.getByText("Core Router (rtr-core-1)")).toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: "Enter" });
    expect(onValueChange).toHaveBeenCalledWith("sim-1");
  });
});
