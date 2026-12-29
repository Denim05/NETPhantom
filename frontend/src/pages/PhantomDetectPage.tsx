import * as React from "react";

/**
 * Milestone 6.4.3 — Stage D: PhantomDetect Route Entry (`/detect`).
 *
 * Strictly code-splits the Signal Telemetry Chamber (`PhantomDetectChamber`) so the
 * main application entry bundle (`index-*.js`) stays well below the 130 kB gzip ceiling
 * and downloads ZERO PhantomDetect HUD, view-model, or 3D scene bytes on `/login` or
 * other routes. `PhantomDetectChamber` in turn lazy-loads `AnomalySignalScene` strictly
 * after `SpatialEnvironmentShell` grants global WebGL ownership.
 */
const LazyPhantomDetectChamber = React.lazy(() => import("./PhantomDetectChamber"));

export function PhantomDetectPage() {
  return (
    <React.Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          data-testid="phantom-detect-route-loading"
          className="flex min-h-[360px] w-full items-center justify-center bg-[#060911] font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#7c8fa9]"
        >
          Loading PhantomDetect Signal Telemetry Chamber…
        </div>
      }
    >
      <LazyPhantomDetectChamber />
    </React.Suspense>
  );
}
