import "@testing-library/jest-dom/vitest";

// Polyfill ResizeObserver for Radix UI & Recharts inside jsdom test environment
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
}
