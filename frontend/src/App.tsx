import { Radio, FlaskConical, ShieldCheck } from "lucide-react";
import { appConfig } from "./config";

/**
 * Milestone 3.1 verified foundation entry point.
 * Full 10-module navigation shell, Auth/Demo Sandbox, Device Center, and Settings
 * will be built in Milestone 3.5 after Backend Milestones 3.2-3.4 are verified.
 */
export function App() {
  const transportLabel =
    appConfig.realtimeTransport === "websocket"
      ? "Optional Local WebSocket"
      : "HTTP Polling (Embarko Compatible)";

  return (
    <main
      id="main-content"
      className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] px-4 py-10 sm:px-6"
    >
      <div className="mx-auto max-w-3xl rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <h1 className="font-[var(--font-display)] text-[22px] font-semibold tracking-tight text-[var(--text-primary)]">
              NetPhantom
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              See What Your Network Hides. · Milestone 3.1 Foundation Scaffold
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded border border-[#566e96] bg-[#1b2538] px-2.5 py-1 font-[var(--font-mono)] text-[11px] font-semibold text-[#cbd5e1]">
            v0.1.0-foundation
          </span>
        </header>

        <section
          aria-label="Provenance and transport baseline"
          className="mt-5 grid gap-3 sm:grid-cols-3"
        >
          <div className="rounded-md border border-[#10b981]/60 bg-[#0b2922] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6ee7b7]">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              REAL AGENT
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              No local agent connected. Live metrics are never fabricated.
            </p>
          </div>

          <div className="rounded-md border border-[#8b5cf6]/60 bg-[#22173d] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#c4b5fd]">
              <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
              SIMULATED
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              PhantomSim virtual network engine isolated from real telemetry.
            </p>
          </div>

          <div className="rounded-md border border-[#d97706]/60 bg-[#2d210b] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#fcd34d]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              TRANSPORT
            </div>
            <p className="mt-1 font-[var(--font-mono)] text-[12px] text-[var(--text-primary)]">
              {transportLabel}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
