# NetPhantom — Phase 6.0.1 Architecture Refinement Report
## Pre-Implementation Sign-Off Package (`ADR-024`–`ADR-031`)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-REFINEMENT` |
| **Baseline Commit** | `ae8ba6e` (`main`, Phase 5 Closed) |
| **Execution Mode** | Architecture & Documentation Refinement Only (Zero code, schema, dependency, or CI edits) |
| **Date** | 2026-12-22 |

---

## 1. Changes Made in Phase 6.0.1

1. **Refined `ADR-029`** in `docs/phase-6/PHASE_6_ARCHITECTURAL_DECISIONS.md` to adopt the **3-file lightweight dependency model** (`requirements.txt`, `requirements-ml.txt`, `requirements-ai.txt`) with strict lazy imports, zero breakage when optional packages are absent, and a mandatory 256 MiB zero-swap gate before ML deployment.
2. **Added `ADR-031`** in `docs/phase-6/PHASE_6_ARCHITECTURAL_DECISIONS.md` and updated `docs/phase-6/PHANTOMAI_ARCHITECTURE.md` to explicitly classify the weighted `[0.000, 1.000]` confidence output as an **evidence-strength composite score** (not a calibrated probability of correctness) until empirical calibration is completed.
3. **Rewrote `docs/phase-6/PHASE_6_ML_AND_AI_RESOURCE_BUDGET.md`** to separate **MEASURED** vs. **ESTIMATED** memory figures, account for simultaneous Argon2id (`+19–38 MiB`) + concurrent API requests (`+6–12 MiB`) + NumPy/scikit-learn/google-genai peaks, and define the **5-case controlled 256 MiB zero-swap benchmark matrix (`MEM-01`–`MEM-05`)**.
4. **Expanded `docs/phase-6/PHASE_6_TESTING_AND_ACCEPTANCE_PLAN.md`** with a reproducible blind detection evaluation methodology (`RULE_THRESHOLD` vs. `ZSCORE_FALLBACK` vs. `ISOLATION_FOREST` across Precision, Recall, F1, FPR, Delay, Cold-Start, CPU, RSS, Latency) and a separate Simulated vs. Real-World RCA confidence calibration protocol (reliability bins, ECE, Brier score, undetermined handling).

---

## 2. Final ADR Recommendations (`ADR-024`–`ADR-031`)

| ADR | Decision Summary | Status |
| :--- | :--- | :---: |
| **`ADR-024`** | Hybrid tiered detection: inline pure-Python rules + MAD/z-score (`<= 5 ms`), on-demand/periodic lazy `IsolationForest` (`Semaphore(1)`) | Ready for Sign-off |
| **`ADR-025`** | Ephemeral in-memory 16-model LRU cache; zero pickle persistence | Ready for Sign-off |
| **`ADR-026`** | Deterministic-first 7-class RCA + NetworkX shared-centrality correlator + `UNDETERMINED_INSUFFICIENT_EVIDENCE` gate | Ready for Sign-off |
| **`ADR-027`** | On-demand-only Gemini Flash explanations/chat, SHA-256 `evidence_bundle_hash` caching, `15s` timeout, `DETERMINISTIC_FALLBACK` | Ready for Sign-off |
| **`ADR-028`** | Zero PostgreSQL schema migrations (100% reuse of `0001_initial_schema`) | Ready for Sign-off |
| **`ADR-029`** | Three-profile lightweight dependency packaging (`requirements.txt` core, `requirements-ml.txt`, `requirements-ai.txt`) with 256 MiB ML deployment gate | Ready for Sign-off |
| **`ADR-030`** | Embarko-compatible HTTP polling via existing `RealtimeEventBus` (no Redis/Kafka/Celery) | Ready for Sign-off |
| **`ADR-031`** | Explicit disclosure of `[0.000, 1.000]` confidence as an uncalibrated evidence-strength score + separate Simulated/Real calibration protocol | Ready for Sign-off |

---

## 3. Dependency Packaging Decision Summary (`ADR-029`)

- **`backend/requirements.txt` (Core — Always Installed):** Unchanged 10-package runtime. Runs `RULE_THRESHOLD`, `ZSCORE_FALLBACK` (MAD), NetworkX correlation, 7-class deterministic RCA, and `DETERMINISTIC_FALLBACK` with zero ML/AI dependencies.
- **`backend/requirements-ml.txt` (Optional ML):** Pinned `scikit-learn` (and `numpy`). Imported lazily only when `N >= 20`. Missing package cleanly degrades to `ZSCORE_FALLBACK` without errors. **Deployment gate:** Requires passing `MEM-03`–`MEM-05` (`< 230 MiB` peak, 0 OOMKills) before 256 MiB Embarko approval.
- **`backend/requirements-ai.txt` (Optional AI):** Pinned `google-genai`. Imported lazily only when `GEMINI_API_KEY` is configured. Missing package cleanly degrades to `DETERMINISTIC_FALLBACK`.
- **Testing Matrix:** CI tests Core-Only (verifying graceful fallback with neither optional package) and Core+ML+AI (verifying full stack). `pandas` remains permanently banned from backend runtime.

---

## 4. Memory Benchmark Methodology Summary (`NP-P6-08`)

- **Correction to Phase 6.0 Estimate:** Adding transient Argon2id (`+19–38 MiB` under `Semaphore(2)`) and concurrent API buffers (`+6–12 MiB`) to `91.48 MiB` (measured baseline) + lazy `numpy`/`scikit-learn` (`+63–93 MiB` estimated) + `google-genai` (`+20–30 MiB` estimated) yields a worst-case coincident peak of **`~215–255 MiB`** — confirming that a controlled 256 MiB zero-swap gate is essential before approving `requirements-ml.txt` for 256 MiB Embarko hosting.
- **Controlled Benchmark Matrix (`MEM-01`–`MEM-05`):** Executed in `--memory=256m --memory-swap=256m` Linux Docker measuring `VmRSS`, `VmHWM`, `cgroup_current_mib`, and `cgroup_peak_mib` via existing `capture_memory_snapshot()` across Core-Only, Core+AI, Core+ML, Coincident Peak (`< 230 MiB` gate), and Heap Reclamation (`trim_process_heap()`).

---

## 5. Detection Evaluation Methodology Summary (`NP-P6-10`)

- Evaluates `RULE_THRESHOLD`, `ZSCORE_FALLBACK`, and `ISOLATION_FOREST` independently on a reproducible **blind** dataset (`5` healthy presets, `15` single-fault scenarios across 3 seeds, `5` cold-start `N < 20` scenarios, `3` subtle degradation scenarios, plus separate recorded Windows agent traces).
- Measures **Precision, Recall, F1, FPR (`<= 5%`), Detection Delay, Cold-Start Behavior, CPU ms, Inference Latency, and RSS Delta** without ever exposing `fault_scenarios` to detector inputs.

---

## 6. RCA Confidence Calibration Summary (`ADR-031`)

- Retains `0.35*signal + 0.30*corrob + 0.20*topo + 0.15*samples` as the initial **evidence-strength composite score** (explicitly NOT labeled as a probability of correctness).
- Evaluates reliability bins, **ECE**, **Brier score**, and `UNDETERMINED_INSUFFICIENT_EVIDENCE` coverage **separately** for Simulated benchmarks vs. Real-World agent traces so synthetic accuracy never masks real-world calibration behavior.

---

## 7. Existing Diagnostic Architecture Reuse Matrix

| Existing Component | Current Responsibility | Phase 6 Extension | New Component (If Required) | Duplication Risk | Migration Impact |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `backend/app/models/diagnostic.py` | ORM models for `incidents`, `anomalies`, `diagnostic_evidence`, `ai_explanations`, `chat_messages` | **Reuse as-is** (100% column & index match) | None | None | **Zero migrations** |
| `backend/app/models/enums.py` | All 6 diagnostic PG ENUMs (`DetectorMethod`, `RootCauseCategory`, `AIGenerationMode`, `AIExplanationType`, `Severity`, `WorkflowStatus`) | **Reuse as-is** | None | None | **Zero migrations** |
| `backend/app/ai_engine/runtime.py` | `run_serialized_ml_training()` (`Semaphore(1)` + `ThreadPoolExecutor(1)`), `LazyGeminiClientProvider` (`timeout=15s`, `max_concurrent=2`) | **Reuse directly** by `detector.py` and `gemini_adapter.py`; delegate `_trim_linux_heap()` to `memory_monitor.trim_process_heap()` | `detector.py`, `correlator.py`, `rca_engine.py`, `gemini_adapter.py`, `fallback.py`, `schemas.py` | **Low** (consolidate heap-trim helper) | None |
| `backend/app/core/memory_monitor.py` | `capture_memory_snapshot()`, `trim_process_heap()` | **Reuse directly** for 256 MiB benchmark & runtime monitoring | None | **Low** (avoid duplicating in `runtime.py`) | None |
| `backend/app/services/telemetry_service.py` | Actor-scoped Overview (`active_incidents` already queried from `incidents` table!) | **Already wired** — live `incidents` rows appear automatically in Zone A/B | None | None | None |
| `backend/app/services/settings_service.py` | Exposes `ai_mode` (`gemini_configured` / `deterministic_fallback`), `gemini_model`, `gemini_timeout_seconds` | **Reuse as-is** (already consumed by `PhantomAIPage.tsx`) | None | None | None |
| `backend/app/services/agent_service.py` & `simulation_service.py` | Real telemetry ingestion & simulated tick persistence | Hook lightweight inline Layer 1A check (`<= 5 ms`) after persistence | `backend/app/repositories/diagnostic_repo.py`, `backend/app/services/intelligence_service.py`, `backend/app/api/v1/diagnostics.py`, `backend/app/schemas/diagnostic.py` | **Low** (strict single-owner repo/service) | None |
| `backend/app/realtime/event_bus.py` | Cursor-based HTTP polling event bus | Emit blind `anomaly.detected`, `incident.*`, `diagnosis.completed` events | None | None | None |
| `frontend/src/pages/PhantomDetectPage.tsx`, `PhantomAIPage.tsx`, `DiagnosticHistoryPage.tsx` | Phase 3 Phantom Glass shells with 5-tier epistemic layout & offline mode banner | **Extend in place** by wiring live `/api/v1/diagnostics/*` queries/mutations | Focused diagnostic subcomponents (timeline, evidence table, blast-radius card, scoped Q&A drawer) | **Low** (reuse existing UI primitives) | None |

---

## 8. Security & Provenance Reconfirmation

- **ADR-012 Blindness:** Reconfirmed — `FaultTruthRepository` and `FaultScenario` remain strictly forbidden outside `simulation_service.py` and `fault_truth_repo.py` (CI AST-enforced).
- **Provenance Separation:** Reconfirmed — `REAL_AGENT` and `SIMULATED_ENGINE` remain strictly partitioned at DB, repository, service, API, baseline-window, and UI layers.
- **Demo Sandbox Isolation:** Reconfirmed — `DEMO_SANDBOX` receives `403` on all `REAL_AGENT` diagnostic endpoints and operator incidents, and is rate-limited to `5 req/min` on `/explain` and `/chat`.
- **AI & Remediation Boundaries:** Reconfirmed — zero Gemini tool-calling, zero autonomous remediation, strict XML-fenced `<EVIDENCE_BUNDLE_JSON>`, Pydantic output + citation validation, and guaranteed `DETERMINISTIC_FALLBACK`.

---

## 9. Remaining Decisions for Human Sign-Off

1. **Approve `ADR-024` through `ADR-031`** (including the 3-file dependency packaging model `ADR-029` and uncalibrated evidence-confidence disclosure `ADR-031`).
2. **Approve committing the Phase 5 closure reports (`5` files) + Phase 6.0/6.0.1 architecture package (`13` files)** as a documentation-only commit, OR keeping them uncommitted until Milestone 6.1.
3. **Authorize Milestone 6.1 (`PhantomDetect` pure-Python engine + unit tests)** when ready.

**Stopped cleanly at the Phase 6.0.1 approval gate.** Zero application source code, dependencies, or schemas were modified, and Milestone 6.1 has not started.
