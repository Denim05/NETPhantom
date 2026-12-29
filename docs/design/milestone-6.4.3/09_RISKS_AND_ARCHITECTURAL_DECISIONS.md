# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 09 — Risk Register, Final Planning Decisions & Approved ADRs (`ADR-044` – `ADR-047`)

- **Document ID:** `NP-M643-09`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **ADR Governance:** `ADR-044` through `ADR-047` below are formally **`APPROVED`** following independent architectural review. All previously approved `ADR-001` through `ADR-043` constraints remain intact and unmodified.

---

## 1. Risk Register & Mitigations

| Risk ID | Risk Description | Severity | Likelihood | Mitigation |
| :--- | :--- | :--- | :--- | :--- |
| **`R-643-01`** | **N+1 API storm if the 3D scene attempts to fetch `GET /api/v1/diagnostics/anomalies/{id}` for every anomaly on a page to obtain MAD `σ` values.** | High | Medium | Enforce `ADR-045`: map list-level 3D spatial pillars strictly from `AnomalySummaryResponse` (`severity`, `anomaly_score`, `detector_method`, `status`), and fetch `getAnomalyDetail()` **strictly on demand** for the single selected anomaly (`<= 1` detail call per click). |
| **`R-643-02`** | **Breaking existing `diagnostics-integration.test.tsx` assertions on `PhantomDetectPage` when upgrading from 2D table to 3D Spatial Chamber.** | High | Medium | Audit `frontend/src/pages/diagnostics-integration.test.tsx` before Stage D; preserve `"PhantomDetect"` heading, live anomaly rows, snapshot inspector DOM text (`observed_snapshot` / `baseline_snapshot` / `feature_contributions`), 500 error Retry button, and `Pagination` controls in Plane 3 DOM (visible even under `DetectCss3DStage` in jsdom!). |
| **`R-643-03`** | **Draw-call or geometry explosion when a loaded page contains 20–50 anomalies across many devices (especially on Cold Mobile Mount `<= 50` draws).** | High | Medium | Enforce `ADR-046` cluster caps (`<= 24` pillars desktop/tablet, `<= 12` mobile), batch all pillars via `InstancedMesh` (`<= 5` draw calls total), cap high-detail hero hardware models to `<= 2` on desktop/tablet and `0` on mobile (`mobile-lod` via bounded `HardwareGeometryPool`), gate rear Tier Monument on mobile to `CAM-04`, and update the Signal-Field Ribbon in-place. |
| **`R-643-04`** | **Per-poll `BufferGeometry` memory leaks or premature material disposal during live responsive transitions or repeated `/` ↔ `/detect` navigation.** | High | Low | Use `DetectSceneResourceOwner` (exact Milestone 6.4.2 hardened pattern): persistent materials + `HardwareGeometryPool` survive responsive swaps, failed replaced geometries retain in `pendingReplacedDisposals` for retry, `releaseDirectionalLightShadowTargets()` frees mobile shadow maps, and `SpatialContextManager` enforces the `500 ms` `isContextLost() === true` teardown barrier. |
| **`R-643-05`** | **Delayed anomaly updates because `IntelligenceService` emits `anomaly.detected` on session-scoped channels (`sim:session:{id}` / `real:session:{id}`) not currently subscribed by `AppShell`'s `useRealtimePolling`.** | Medium | High | **Decision Finalized:** Keep `useRealtimePolling.ts` strictly unchanged (zero duplicate polling or unapproved backend subscriptions). Rely on existing `15_000 ms` TanStack Query refetch (`refetchIntervalInBackground: false`), existing `["diagnostics"]` invalidation, manual Refresh, and explicit user-initiated `"Run Detection Scan"`. |
| **`R-643-06`** | **Unverified live Chrome benchmarks if local Docker Desktop PostgreSQL 16 (`5434`) is offline during Stage E.** | Medium | Medium | Require local Docker PostgreSQL 16 + staging FastAPI (`0` production requests) for Stage E Chrome acceptance; never substitute SQLite or fabricate browser metrics. |
| **`R-643-07`** | **Prematurely claiming global cross-app single-WebGL-context compliance while `/sim`, `/local-monitor`, `/devices` (3D inspector), and `/design-lab` remain unmanaged.** | High | Low | Scope Milestone 6.4.3 WebGL verification explicitly to managed transitions (`/` ↔ `/detect` ↔ non-WebGL routes) and keep legacy unmanaged route risks explicitly tracked until Milestone `6.4.6` migration and Milestone `6.4.7` global acceptance complete. |

---

## 2. Approved Architectural Decision Records (`ADR-044` – `ADR-047`)

### `ADR-044` — Split-Hemisphere Polar Signal Telemetry Chamber Architecture
- **Status:** **`APPROVED`**
- **Context:** PhantomDetect (`/detect`) must deliver a genuinely distinctive 3D spatial forensics environment clearly differentiated from Overview's Twin-Wing Meridian Chamber (`/`) while maintaining strict `DEC-006` provenance separation (`REAL_AGENT` vs. `SIMULATED_ENGINE`) and `P64-CRIT-01` honest real-host topology.
- **Decision:** Design `/detect` as a **Concentric Polar Signal Telemetry Chamber** bisected along `X = 0` by an anodized Obsidian Provenance Meridian:
  - West Hemisphere (`X < 0`, Emerald `#10B981`): `REAL_AGENT` anomalies, canonical 4-hop local chain with translucent probe-boundary markers (`NP-3D-CGW-01` strictly disallowed), and low-profile frosted amber `DemoSandboxSectorBarrier` in Demo Sandbox.
  - East Hemisphere (`X > 0`, Electric Violet `#8B5CF6`): `SIMULATED_ENGINE` anomalies and read-only static topology conduits.
  - 4 concentric severity horizons (`R = 1.25u` `CRITICAL`, `R = 2.50u` `HIGH`, `R = 3.85u` `MEDIUM`, `R = 5.25u` `LOW`/Healthy), North 3-Tier Detection Monument (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`), and rear per-hemisphere 3D Signal-Field Waveform Ribbon driven strictly by `GET /api/v1/telemetry/series`.
- **Consequences:** Immediate visual recognition of severity escalation, detector agreement, provenance separation, and temporal signal context without duplicating Overview's layout or violating `ADR-036` (zero post-processing bloom).

### `ADR-045` — Honest Two-Tier Spatial Signal Encoding (List Score/Severity Rings + On-Demand MAD `σ` Inspection)
- **Status:** **`APPROVED`**
- **Context:** Phase 6.4.0's initial sketch referenced `2σ/3σ/5σ+` rings in PhantomDetect, whereas audit of committed `backend/app/schemas/diagnostic.py` (`AnomalySummaryResponse`) proves the list API returns `anomaly_score` (`0.0..1.0`) and `severity`, while per-feature `σ` z-scores (`feature_contributions`) and `baseline_snapshot` exist only on `GET /api/v1/diagnostics/anomalies/{id}`.
- **Decision:** Uphold `ADR-039` (zero backend schema changes) and epistemic honesty by encoding the 3D Polar Chamber's concentric rings strictly to persisted list-level `severity` + pillar height `anomaly_score` (`0.00–1.00`, explicitly labeled *"Layer 1 Detector Score — Not Calibrated Probability"*), and fetching `GET /api/v1/diagnostics/anomalies/{id}` strictly **on demand** when an anomaly is selected to display exact Observed vs. Rolling MAD Baseline tables, `σ` feature contribution bars, and `baseline_snapshot.sample_count` / `cold_start_active`. Strictly prohibit N+1 detail fetching and fabricated `σ` values.
- **Consequences:** Preserves zero backend changes, bounded API latency on Embarko, and 100% mathematical fidelity to PostgreSQL truth.

### `ADR-046` — Bounded Spatial Anomaly Cluster Cap (`<= 24` Desktop / `<= 12` Mobile) & Self-Contained Exception-Safe Resource Lifecycle
- **Status:** **`APPROVED`**
- **Context:** Server pages can return up to `100` anomalies (`limit <= 100`), which would exceed mobile/desktop draw-call and spatial legibility budgets if rendered unbatched or uncapped. Meanwhile, Milestone 6.4.2's hardening established a battle-tested exception-safe resource lifecycle (`OverviewSceneResourceOwner`, `pendingReplacedDisposals` retry, shadow-target release, and finite-validated `HardwareGeometryPool`).
- **Decision:** Cap rendered 3D anomaly pillars to **`<= 24` on Desktop/Tablet** and **`<= 12` on Mobile** (deterministically prioritizing selected anomaly → active `CRITICAL`/`HIGH`/`MEDIUM`/`LOW` by `anomaly_score` → `RESOLVED`/`DISMISSED`, with an explicit `"+N more on page"` badge and full server-paginated Plane 3 Ledger). Batch pillars via `InstancedMesh` (`<= 5` draw calls), reuse `HardwareGeometryPool` (`maxEntries=96`), and implement a **self-contained** `DetectSceneResourceOwner` in `detect-resource-lifecycle.ts` (without extracting a shared generic abstraction or modifying accepted Milestone 6.4.2 source files) with full exception-safe teardown, `pendingReplacedDisposals` retry, and mobile shadow-target release.
- **Consequences:** Guarantees predictable GPU/memory footprints (`<= 140` / `<= 50` draw calls, `<= 160` / `<= 60` geometries, `<= 2 MiB` mobile textures) while leaving accepted Milestone 6.4.2 source files 100% untouched.

### `ADR-047` — Zero-Backend-Change PhantomDetect Integration & Explicit Scope Boundary
- **Status:** **`APPROVED`**
- **Context:** Repository audit identified optional future backend/realtime improvements (server-side `search`/`sort_by`/`since` on `/anomalies`, live in-memory baseline progress endpoint, list-level `max_sigma`, dedicated real-session listing) as well as four remaining unmanaged legacy 3D routes (`/sim`, `/local-monitor`, `/devices` 3D inspector, `/design-lab`).
- **Decision:** Keep Milestone 6.4.3 strictly frontend-only (`ADR-039`: zero backend, schema, migration, agent, or dependency changes) and keep `useRealtimePolling.ts` unchanged (`15_000 ms` TanStack Query refetch + existing `["diagnostics"]` invalidation + manual Refresh + explicit Run Detection Scan). Clearly label client search/alternate sorting as `"Current Page"`, enforce the explicit Session-Selection & Provenance Validation Contract (Document `05` §4), defer optional backend enhancements to a separate future review, and scope Milestone 6.4.3's WebGL single-context acceptance strictly to managed routes (`/` ↔ `/detect` ↔ non-WebGL routes) without claiming global 8-route compliance prior to Milestones `6.4.6`–`6.4.7`.
- **Consequences:** Preserves Milestone 6.3.1 security/concurrency verification and Embarko 256 MiB runtime stability untouched while maintaining strict architectural honesty.

---

## 3. Resolved Planning Decisions (All Sign-Off Questions Closed)

| Topic | Final Approved Decision |
| :--- | :--- |
| **1. Scope & Roadmap Sequence** | Milestone `6.4.3` covers **PhantomDetect (`/detect`) ONLY**. Future sequence locked in Document `08` §3: `6.4.4` PhantomAI (`/ai`) → `6.4.5` Diagnostic History (`/history`) → `6.4.6` Legacy WebGL migrations (`/sim`, `/local-monitor`, `/devices`, `/settings`, `/design-lab`) → `6.4.7` Final global all-8-route single-context WebGL acceptance. |
| **2. Resource Lifecycle Ownership** | Keep `detect-resource-lifecycle.ts` **self-contained**; do NOT extract a shared generic resource-owner abstraction and do NOT modify accepted Milestone `6.4.2` source files. |
| **3. Realtime Synchronization** | Keep `useRealtimePolling.ts` **unchanged**; rely on existing `15_000 ms` TanStack Query refetch, existing `["diagnostics"]` invalidation, manual Refresh, and explicit Run Detection Scan (zero duplicate polling or unapproved backend subscriptions). |
| **4. Demo Sandbox Detection Scan** | **Permitted** for Demo Sandbox viewers strictly via explicit user action against their own validated `is_demo_sandbox === true` simulated session (`POST /api/v1/diagnostics/detect`), preserving backend rate limits (`30/60s`), zero `REAL_AGENT` queries, honest progress/receipt/error display, and safe handling of missing/expired/invalid sessions. |
| **5. Session-Selection Contract** | Codified in Document `05` §4 covering Operator `REAL_AGENT`, Operator `SIMULATED_ENGINE`, Demo Sandbox `SIMULATED_ENGINE`, missing/expired sessions, source switching & invalidation, provenance agreement, and refusal to dispatch inaccessible sessions — using strictly committed APIs (zero invented endpoints). |
| **6. Live Verification Prerequisite** | Stage E live Chrome WebGL2 benchmarks and the `10×` `/` ↔ `/detect` managed loop require local Docker PostgreSQL 16 (`5434`) + staging FastAPI (`0` production requests); no SQLite substitution or fabricated browser results permitted. |
