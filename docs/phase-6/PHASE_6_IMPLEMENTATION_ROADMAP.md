# NetPhantom — Phase 6 Implementation Roadmap
## Incremental Milestones (6.0–6.5) with Independent Acceptance Gates

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-11` |
| **Phase** | Phase 6 — Phantom Intelligence |
| **Baseline Commit** | `ae8ba6e` (`main`) |
| **Authorization Status** | Milestone 6.0 (Planning) Complete — Milestones 6.1–6.5 Require Separate Human Approval |
| **Date** | 2026-12-22 |

---

## Milestone Sequence & Acceptance Gates

### Milestone 6.0 — Requirements & Architecture *(Current — Completed)*
- **Deliverables:** All 12 architecture & planning documents under `docs/phase-6/`.
- **Gate:** Human review and approval of `ADR-024` through `ADR-030` and Milestone 6.1 authorization.

### Milestone 6.1 — PhantomDetect Engine (`backend/app/ai_engine/detector.py`)
- **Deliverables:**
  - Pure-Python feature extractor, rolling healthy baseline window (`W=120`), MAD/z-score statistics, cold-start guard (`N < 20`), hard-failure rules (`RULE_THRESHOLD`), deduplication cooldown, and optional lazy `IsolationForest` (`ISOLATION_FOREST` via `run_serialized_ml_training()` + ephemeral 16-model LRU).
  - Unit tests (`test_phantomdetect_core.py`) proving zero false positives on healthy presets, detection of all 5 simulated fault types and real-agent failures, `Semaphore(1)` serialization, and `<= 5 ms` inline / `<= 400 ms` ML fit latency.
- **Security / Boundary Gate:** Zero DB/web/Pandas/`FaultScenario` imports in `app/ai_engine/`.
- **Approval Gate:** Stop after M6.1 tests & benchmarks pass; await approval for M6.2.

### Milestone 6.2 — PhantomAI Diagnostic Engine (`correlator.py`, `rca_engine.py`, `gemini_adapter.py`, `fallback.py`)
- **Deliverables:**
  - NetworkX upstream choke-point & blast-radius correlator (simulated graph + real 4-hop chain).
  - 7-class deterministic RCA engine + itemized 4-factor confidence math + `DiagnosticEvidenceBundle` SHA-256 hashing.
  - Grounded `LazyGeminiClientProvider` adapter with Pydantic validation, 15s timeout, prompt-injection fences, hallucination guard, and 100% functional `DETERMINISTIC_FALLBACK` (summaries, troubleshooting guides, and offline Q&A).
  - Blind evaluation test harness verifying `>= 85%` top-1 accuracy across all 5 fault modes without reading `fault_scenarios`, plus prompt-injection & fallback unit tests.
- **Approval Gate:** Stop after M6.2 verification; await approval for M6.3.

### Milestone 6.3 — Intelligence Integration, Persistence & `/api/v1/diagnostics/*` API
- **Deliverables:**
  - `diagnostic_repo.py`, `intelligence_service.py`, `schemas/diagnostic.py`, and `api/v1/diagnostics.py` (all 10 endpoints) reusing existing `0001_initial_schema` tables (0 migrations).
  - Hook Layer 1A inline detection into `agent_service.py` (real telemetry ingest) and `simulation_service.py` (every `K=5` ticks), plus blind `RealtimeEventBus` events.
  - Full PG16 integration tests (`test_diagnostics_api_e2e.py`): provenance isolation, Op A vs. Op B IDOR `403`, Demo Sandbox `403` on real endpoints, caching, rate limits, and AST ADR-012 boundary verification.
- **Approval Gate:** Stop after M6.3 PG16 & CI verification; await approval for M6.4.

### Milestone 6.4 — UI/UX Integration (`/detect`, `/ai`, `/history`, `/overview`, `/devices`)
- **Deliverables:**
  - Wire `frontend/src/lib/api-client.ts` & `types.ts` to `/api/v1/diagnostics/*`.
  - Complete live `PhantomDetectPage.tsx` (metric strip, Recharts timeline, anomaly table, feature-σ drawer), `PhantomAIPage.tsx` (5-tier epistemic workbench, confidence bars, blast radius, deterministic/Gemini explanation, scoped Q&A), `DiagnosticHistoryPage.tsx`, and Overview/Device Center incident/anomaly badges.
  - Frontend Vitest suite + live 6-viewport browser QA (`360×800` to `1920×1080`, mobile `0` `<canvas>`, `0` console errors).
- **Approval Gate:** Stop after M6.4 visual & E2E verification; await approval for M6.5.

### Milestone 6.5 — End-to-End Testing, 256 MiB Memory Verification & Phase 6 Acceptance
- **Deliverables:**
  - Full live E2E verification (both `SIMULATED_ENGINE` fault-to-RCA flow and `REAL_AGENT` local Windows probe-to-RCA flow).
  - 256 MiB zero-swap memory benchmark confirming `< 220 MiB` peak RSS with lazy `sklearn` + NetworkX + 5 sim sessions.
  - Full regression suite (Backend PG16, Frontend, Local Agent, 4/4 GitHub Actions CI) + Phase 6 Acceptance Audit Report.
- **Approval Gate:** Formal human sign-off to close Phase 6.
