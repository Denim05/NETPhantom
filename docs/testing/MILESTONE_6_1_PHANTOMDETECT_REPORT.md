# NetPhantom — Milestone 6.1 Completion & Benchmark Report
## PhantomDetect Engine (`backend/app/ai_engine/detector.py`)

| Field | Value |
| :--- | :--- |
| **Phase / Milestone** | Phase 6 — Milestone 6.1 (`PhantomDetect` Layer 1 Engine) |
| **Preceding Docs Commit** | `965d9d8` (`docs(phase-6): commit Phase 5 closure reports and approved Phase 6.0/6.0.1 architecture (ADR-024..ADR-031)`) |
| **Database Schema** | `0001_initial_schema (head)` — **0 migrations** |
| **Dependency Profile** | **Profile A (Core Only)** — `backend/requirements.txt` unchanged (0 packages added) |
| **Date** | 2026-12-22 |

---

## 1. Deliverables Implemented

1. **`backend/app/ai_engine/schemas.py`** — Pure Pydantic v2 blind DTOs (`TelemetrySample` with `extra="forbid"` rejecting `fault_id`/`fault_type`, `EntityBaselineSummary`, `DetectionFinding`, `DetectionBatchResult`).
2. **`backend/app/ai_engine/detector.py`** — Multi-tier `PhantomDetectEngine`:
   - Provenance-isolated rolling healthy baselines (`W = 120`, excluding `HIGH`/`CRITICAL` anomalies to prevent baseline poisoning) keyed strictly by `(source_type, session_id, device_id)`.
   - **Tier A (`RULE_THRESHOLD`):** 7 deterministic hard-failure rules firing at `N >= 1` (`DNS_FAILURE_SIGNAL`, `TOTAL_CONNECTIVITY_LOSS`, `GATEWAY_UNREACHABLE`, `LINK_SATURATION`, `PACKET_LOSS_ELEVATED`, `SEVERE_LATENCY_SPIKE`, and `REAL_AGENT` sustained `HOST_RESOURCE_EXHAUSTION`).
   - **Tier B (`ZSCORE_FALLBACK`):** Pure-Python median + MAD robust z-score (`N >= 8`) with configurable sensitivity (`conservative=3.5σ`, `balanced=2.8σ`, `sensitive=2.2σ`), 2-sample persistence confirmation (suppresses 1-tick noise), per-feature `feature_contributions`, cooldown deduplication, monotonic severity escalation, and 3-sample auto-recovery.
   - **Tier C (`ISOLATION_FOREST`):** Optional lazy-imported `scikit-learn` `IsolationForest` (`N >= 20`), serialized via existing `run_serialized_ml_training()` (`Semaphore(1)` + `ThreadPoolExecutor(1)` + `malloc_trim(0)`), bounded ephemeral 16-model in-memory LRU cache (zero pickle persistence), degrading cleanly to Tier B when `scikit-learn` is absent.
3. **`backend/app/ai_engine/__init__.py`** — Public package exports.
4. **`backend/tests/test_phantomdetect_core.py`** — 6 unit, AST boundary, cold-start, LRU/fallback, provenance, and blind 5-fault tests.

---

## 2. Empirical Blind Detection Benchmark (`NP-P6-10`)

Evaluated strictly blind (converting only observable `TickTelemetryFrame` fields into `TelemetrySample`, zero access to `fault_scenarios`) across:
- **Healthy Baseline Suite:** 5 curated presets × 120 ticks (`600` healthy ticks).
- **Hard Single-Fault Suite:** 5 fault modes (`DNS_FAILURE`, `PACKET_LOSS` 25%, `LATENCY_SPIKE` +140 ms, `LINK_CONGESTION` 6×, `CONNECTION_FAILURE`) × 3 seeds (`42, 101, 202`), 30 warm-up + 30 fault ticks each.
- **Cold-Start Suite (`N < 20`):** 5 fault modes injected at tick `3`.
- **Subtle Degradation Suite:** Below-rule-threshold faults (`6%` packet loss and `+25 ms` latency drift) after 30 warm-up ticks.

### A. Hard Faults, Healthy Baselines & Cold-Start

| Method | Precision | Recall | F1 | FPR (Healthy) | Delay (Med / p95) | Cold-Start (`N < 20`) | Latency (p50 / p95) | Total CPU |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`RULE_ONLY`** | `1.0000` | `1.0000` | `1.0000` | `0.0000` | `0 / 0` ticks | **`4 / 5`** | `0.168 / 0.524 ms` | `4,031.2 ms` |
| **`ZSCORE_ONLY`** | `1.0000` | `1.0000` | `1.0000` | `0.0000` | `0 / 0` ticks | `0 / 5` *(guarded)* | `0.190 / 0.593 ms` | `4,500.0 ms` |
| **`HYBRID_A_B` (Default Profile A)** | **`1.0000`** | **`1.0000`** | **`1.0000`** | **`0.0000`** | **`0 / 0` ticks** | **`4 / 5`** | **`0.206 / 0.610 ms`** | `4,671.9 ms` |
| **`ISOLATION_FOREST` (Profile C)** | *Deferred* | *Deferred* | *Deferred* | *Deferred* | *Deferred* | *0 fits (`N<20`)* | *Deferred* | *Deferred* |

### B. Subtle Degradation Regime (Below Hard-Rule Thresholds: `6%` Loss & `+25 ms` Latency)

| Method | Precision | Recall | F1 | TP / FN / FP | Architectural Takeaway |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`RULE_ONLY`** | `0.0000` | `0.0000` | `0.0000` | `0 / 60 / 0` | Blind to moderate degradations below static rule thresholds |
| **`ZSCORE_ONLY`** | `1.0000` | `1.0000` | `1.0000` | `60 / 0 / 0` | Sensitive to subtle shifts, but unguarded during `N < 8` cold-start |
| **`HYBRID_A_B`** | **`1.0000`** | **`0.7833`** | **`0.8785`** | `47 / 13 / 0` | Combines cold-start hard-rule coverage with subtle statistical detection while trading 1–2 ticks of persistence confirmation for `0.0000` FPR |

### C. Memory Footprint (Measured on Windows x64, Python 3.13.14)
- Process RSS before benchmark: **`52.61 MiB`**
- Process RSS after benchmark: **`53.29 MiB`** (**`+0.68 MiB` delta**, well inside the `+2.5–4.0 MiB` Layer 1A budget in `NP-P6-08`).
- `ISOLATION_FOREST` (`requirements-ml.txt`) is intentionally **not** installed in Profile A Core-Only per `ADR-029`; its `Semaphore(1)` serialization, 16-model LRU eviction, and graceful fallback were verified via an injected deterministic stub in `test_optional_isolation_forest_graceful_fallback_and_lru_cap`.

---

## 3. Automated Verification & Regression Results

| Check | Result |
| :--- | :--- |
| **Backend Ruff (`app tests main.py alembic`)** | **PASS** (0 errors) |
| **Backend Strict Mypy (`app main.py`)** | **PASS** (0 issues across 73 files) |
| **Alembic Head** | **`0001_initial_schema (head)`** (0 schema changes) |
| **Backend PG16 Full Regression (`pytest -v`)** | **PASS (`70/70 passed`, 0 warnings)** — includes all 6 new Milestone 6.1 tests + 64 existing tests |
| **ADR-012 & Package AST Boundary Check** | **PASS** (`test_ai_engine_package_ast_boundaries_and_blind_schema` + `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary`) |

---

## 4. Gate Status

- **Milestone 6.1 Complete** — Stopped at the Milestone 6.1 acceptance gate.
- **Milestone 6.2 (`PhantomAI` Correlator, RCA, Gemini Adapter & Fallback)** has **NOT** started.
- Awaiting explicit human review and approval to commit Milestone 6.1 and/or authorize Milestone 6.2.
