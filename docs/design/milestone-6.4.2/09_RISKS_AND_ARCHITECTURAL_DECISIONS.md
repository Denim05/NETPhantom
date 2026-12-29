# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 09 — Risks, Mitigations & Approved Architectural Decisions

- **Document ID:** `NP-M642-09`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **ADR Governance:** `ADR-040` through `ADR-043` below are formally **`APPROVED`** following independent planning review. All previously approved `ADR-001` through `ADR-039` constraints remain intact and unmodified (with milestone sequencing updated exclusively per approved `ADR-040`).

---

## 1. Risk Register & Mitigations

| Risk ID | Risk Description | Severity | Likelihood | Mitigation |
| :--- | :--- | :--- | :--- | :--- |
| **`R-642-01`** | **Over-querying backend or triggering unintended simulation catch-up ticks on Overview mount.** | Medium | Medium | Gate all `REAL_AGENT` queries strictly behind `canAccessReal` (`false` in Demo Sandbox); reuse `AppShell`'s cached `SYSTEM_SETTINGS_KEY` and `useRealtimePolling` (zero extra polling loops); use strictly read-only `getSimNetwork()` (NEVER `getSimSessionState()` on passive mount); fetch `getIncidentDetail()` only on explicit incident selection; enforce bounded limits (`limit=60` series, `limit=25` anomalies, `limit=10` incidents) and `staleTime >= 10_000 ms`. |
| **`R-642-02`** | **HUD crowding obscuring the 3D Orbital Command Chamber on `1366×768` / `1024×768` laptops or short mobile viewports (`< 700px` height).** | High | Medium | Default Lower Analytical Dock to `compact` height on `<= 1366px`, dock `GlassInspector` only when `selection.kind !== "none"` (`>= 60%` unobstructed focal 3D area), and reconcile mobile `H_shell` above `AppShell`'s `56px` bottom nav bar with `defaultSnap="peek"` on short viewports (`< 700px` height) and `env(safe-area-inset-*)` padding. |
| **`R-642-03`** | **Draw-call, geometry, or eager bundle bloat when rendering up to 12 hardware models + architectural chamber.** | Medium | Medium | Keep `overview-presets.ts` and `overview-view-model.ts` 100% Three.js-free; isolate `OverviewCommandScene.tsx` + `OverviewArchitectureMeshes.tsx` + `overview-layout.ts` inside a single `React.lazy` chunk (`<= 16 kB` gzip); instance orbit ticks (`1` call) and pedestals (`1` call); cap Overview Simulated cluster at `<= 12` desktop/tablet and `<= 6` mobile (`ADR-042`); run strictly in `frameloop="demand"`. |
| **`R-642-04`** | **Accidental provenance blending or epistemic misrepresentation (treating deterministic readiness as SLA uptime or calibrated probability).** | High | Low | Structural physical separation (Obsidian Meridian + twin semicircular Readiness Rings per `ADR-041`), disjoint TypeScript types (`RealWingViewModel` vs. `SimulatedWingViewModel`), exact documented formulas (`computeDeterministicReadiness()` / `computeSimulatedReadiness()`), permanent epistemic disclosures (`ADR-031` & `ADR-043`), mandatory `ProvenanceBadge` on every row, and automated negative provenance tests. |
| **`R-642-05`** | **Staging backend unavailability or software-only WebGL rasterizer delaying full live acceptance sign-off.** | Medium | High | Keep `overview-view-model.ts`, `overview-presets.ts`, and `OverviewCommandScene` 100% testable in Vitest + live Chrome CDP frontend harness, while explicitly tracking authenticated live-backend QA and hardware-GPU FPS percentiles (`p50/p95/p99`) as required exit gates rather than bypassing auth or substituting SwiftShader FPS. |
| **`R-642-06`** | **Breaking existing `App.test.tsx` Overview assertions or hijacking browser/input keyboard shortcuts.** | Low | Medium | Preserve semantic headings, `Enroll Agent` button, `Real Local` / `Simulated Lab` scope controls, and Demo Sandbox quick-tour links so all `87` existing tests stay green; route all single-key shortcuts (`1`–`4`, `R`, `I`, `D`, `[`, `]`) through `isEditableOrModalFocus(event)` with modifier-key and modal guards. |

---

## 2. Approved Architectural Decisions (`ADR-040` – `ADR-043`)

### `ADR-040` — Re-Sequence Milestone 6.4.2 to Deliver the Overview Orbital Command Chamber First
- **Status:** **`APPROVED`**
- **Context:** In Phase 6.4.0 (`PHASE_6_4_IMPLEMENTATION_ROADMAP.md`), Milestone 6.4.2 originally targeted PhantomAI & PhantomDetect while Overview was planned for Milestone 6.4.3. Following Milestone 6.4.1 foundation hardening, product direction prioritized designing and building the **Overview Orbital Command Chamber (`/`)** first as NetPhantom's primary command center and reference implementation of `SpatialEnvironmentShell`.
- **Decision:** Re-sequence **Milestone 6.4.2** to cover the **Overview Orbital Command Chamber (`/`)** exclusively, shifting PhantomAI & PhantomDetect spatial environments to **Milestone 6.4.3** (and subsequent modules accordingly), while preserving every technical constraint of `ADR-001`–`ADR-039`.
- **Consequences:** Establishes one clean, production-verified full-3D reference page integrating `SpatialEnvironmentShell`, `SpatialContextManager`, `DiagnosticSignalOverlay`, `SpatialBottomSheet`, and `Css3DSpatialFallback` before scaling out to the remaining 6 modules.

### `ADR-041` — Twin-Wing Meridian Architecture for Central Network Core & Readiness Rings
- **Status:** **`APPROVED`**
- **Context:** The Overview command center must present a unified Central Network Core and Network Health Ring while upholding `DEC-006` (never blending `REAL_AGENT` and `SIMULATED_ENGINE` telemetry into a single combined metric).
- **Decision:** Physically bisect the Central Network Core with an anodized **Provenance Meridian**, rendering two strictly independent semicircular Deterministic Readiness Rings (Left Emerald = `REAL_AGENT`; Right Electric Violet = `SIMULATED_ENGINE`), paired with two separate Orbit `RadialHealthGauge` DOM meters explicitly labeled as **Deterministic Readiness (0–100)**.
- **Consequences:** Delivers cohesive architectural monumentality in 3D while guaranteeing mathematical, visual, and epistemic provenance isolation.

### `ADR-042` — Deterministic Representative Cluster Cap for Overview Simulated Wing (`<= 12` Desktop / `<= 6` Mobile)
- **Status:** **`APPROVED`**
- **Context:** A simulated PhantomSim network can contain up to 50 nodes and 100 links; rendering all 50 high-detail PBR appliances inside the right half of the dual-wing Overview chamber would exceed draw-call budgets (`<= 140` desktop / `<= 50` mobile) and duplicate PhantomSim's full-arena role.
- **Decision:** Cap physical 3D device models in Overview's Simulated Wing to `<= 12` on Desktop/Tablet and `<= 6` on Mobile (`mobile-lod`), deterministically prioritizing nodes linked to open/investigating incidents (`primary_device_id` + on-demand `blast_radius`) → anomalous nodes (`AnomalySummaryResponse.device_id`) → core infrastructure → endpoints, with an explicit `+N more in PhantomSim` spatial badge and complete roster access in the inspector/Bottom Sheet.
- **Consequences:** Keeps Overview fast, legible, and distinct from PhantomSim's 50-node spatial arena while never hiding incident-affected hardware.

### `ADR-043` — Honest Heartbeat & Session Availability Metrics (Zero Fabricated Uptime %)
- **Status:** **`APPROVED`**
- **Context:** The Overview Live Telemetry Layer presents availability alongside latency, packet loss, and throughput, while committed Phase 6.3.1 backend endpoints (`ADR-039` zero backend changes) do not compute an SLA percentage uptime column.
- **Decision:** Represent availability strictly via verified backend fields: `overview.real.online_agents / overview.real.total_agents`, `overview.real.last_updated_at`, and `activeAgent.last_heartbeat_at` (`AgentSummaryResponse`, gated behind `can_access_real_agents`) for `REAL_AGENT`; `overview.simulated.active_sessions`, `overview.simulated.virtual_nodes`, `overview.simulated.last_updated_at`, and `latestSimSession.status` / `current_tick` / `last_activity_at` (`SessionSummaryResponse`) for `SIMULATED_ENGINE`; and `SystemSettingsResponse.database_status` + `PollingStatusState.status` for backend connectivity. Strictly prohibit synthesizing or displaying fabricated `"99.9%"` uptime values, and explicitly label readiness gauges as **Deterministic Readiness (0–100)**—never SLA uptime or calibrated probability.
- **Consequences:** Preserves 100% epistemic honesty and avoids any backend schema or API changes in Milestone 6.4.2.
