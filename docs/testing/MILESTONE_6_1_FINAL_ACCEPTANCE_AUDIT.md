# NetPhantom — Milestone 6.1 Final Acceptance Audit
## Independent Engineering Review of PhantomDetect Engine

| Field | Value |
| :--- | :--- |
| **Milestone Audited** | Phase 6 — Milestone 6.1 (`PhantomDetect` Layer 1 Engine) |
| **Preceding Docs Commit** | `965d9d8` (`main`, Phase 6.0/6.0.1 approved) |
| **Audit Scope** | `backend/app/ai_engine/{schemas.py,detector.py,__init__.py}`, `backend/tests/test_phantomdetect_core.py`, `docs/testing/MILESTONE_6_1_PHANTOMDETECT_REPORT.md` |
| **Execution Mode** | Read-Only Audit (Zero source, dependency, schema, or CI modifications; zero commits/pushes) |
| **Audit Date** | 2026-12-23 |
| **Final Recommendation** | **`CONDITIONALLY ACCEPT`** |

---

## 1. Executive Verdict

**Verdict: `CONDITIONALLY ACCEPT`** (0 Blockers, 1 Major, 4 Minor, 2 Informational findings).

Milestone 6.1 delivers a clean, pure-Python, provenance-isolated, multi-tier anomaly detection engine (`backend/app/ai_engine/detector.py`) with zero PostgreSQL schema migrations (`0001_initial_schema (head)`), zero changes to `backend/requirements.txt`, strict ADR-012 AST & schema boundaries, and 100% passing regression tests (`70/70` PG16 pytest, `0` warnings, Ruff `0`, strict Mypy `0` across `73` files).

However, independent edge-case probing uncovered **1 Major input-safety defect (`M61-F03`)** — unbounded `+inf` float telemetry (e.g., `jitter_ms=float("inf")`) passes `TelemetrySample` validation and permanently poisons the entity's rolling healthy baseline — plus **4 Minor findings** (repeated failed `sklearn` import/executor dispatch on every sample in Core-Only mode, `LINK_CONGESTION` test parameter mismatch `"load_multiplier"` vs `"traffic_load_multiplier"`, non-opaque `session_id` in one unit test + unpersisted benchmark script, and multi-metric z-score flapping resetting the 2-sample persistence streak).

Milestone 6.1 may be accepted on the condition that **`M61-F03` (Major)** and **`M61-F04` / `M61-F01` / `M61-F02` (Minor)** are remediated in a small pre-commit hardening patch (or before Milestone 6.3 live ingestion). Milestone 6.2 has **not** started.

---

## 2. Audit Findings Register

| ID | Severity | Area | Finding & Concrete Evidence | Required Action |
| :--- | :---: | :--- | :--- | :--- |
| **M61-F03** | **Major** | Non-Finite Telemetry (`schemas.py:31–41`, `detector.py:197,640`) | `TelemetrySample` uses `Field(default=None, ge=0.0)` without `allow_inf_nan=False` on unbounded float fields (`latency_avg_ms`, `jitter_ms`, `gateway_rtt_ms`, `dns_rtt_ms`, `throughput_rx_kbps`, `throughput_tx_kbps`). Independent probe `P3` proved `jitter_ms=float("inf")` is **accepted** by Pydantic, triggers `0` findings (because `_compute_feature_zscores` skips non-finite `z` at `detector.py:197`), and is appended to `state.healthy_vectors` (`baseline_contains_nonfinite=True`), poisoning median/MAD calculations. (`NaN` and bounded `[0, 100]` fields are already rejected.) | Add `allow_inf_nan=False` on `TelemetrySample` (or `ConfigDict(allow_inf_nan=False)`) and add a negative unit test for `+inf`/`-inf`/`nan` before Milestone 6.3 live ingestion. |
| **M61-F04** | **Minor** | Missing-`sklearn` Fallback Cost (`detector.py:203–207,690–703`) | In Profile A (Core-Only, `sklearn` absent), `evaluate_batch(..., enable_ml=True)` leaves `cached=None` and re-dispatches `run_serialized_ml_training(_fit_isolation_model_sync)` (`ThreadPoolExecutor` + `gc.collect()` + failed `importlib.import_module`) on **every single sample** once `N >= 20`. Probe `P6` measured **`537.9 ms`** for a 40-sample batch without `sklearn` (vs. `~8 ms` inline). | Memoize `_sklearn_unavailable = True` on the default factory (or engine instance) after the first `ModuleNotFoundError` so subsequent samples skip threadpool/GC dispatch in `O(1)`. |
| **M61-F01** | **Minor** | Benchmark / Test Fault Parameter (`test_phantomdetect_core.py:376`, `engine.py:410`) | `test_blind_detection_of_all_five_simulated_fault_modes` and the M6.1 benchmark passed `parameters={"load_multiplier": 6.0}` for `LINK_CONGESTION`, whereas `SimulationWorld._phase1_apply_faults()` (`engine.py:410`) reads `params.get("traffic_load_multiplier", 1.45)` (validated in `[1.1, 3.0]` by `FaultSpec`). Thus congestion ran at default `1.45×` rather than `6.0×`. | Update test/benchmark to use valid `{"traffic_load_multiplier": 2.5}` (within `[1.1, 3.0]`). |
| **M61-F02** | **Minor** | Benchmark Reproducibility & Opaque IDs (`test_phantomdetect_core.py:397`) | (a) The NP-P6-10 benchmark was run via an inline CLI script rather than checked into a reproducible script/module. (b) `test_phantomdetect_core.py:397` passes `session_id=f"bench-{spec.fault_type}"`. Although `PhantomDetectEngine` treats `session_id` purely as an opaque dict key (`detector.py:87`) and never parses it, a strict ADR-012 blind harness should pass opaque run IDs (`run-0001`). | Use opaque `session_id` values in blind tests and optionally check in a small reproducible benchmark script under `backend/tests/` or `scripts/`. |
| **M61-F05** | **Minor** | Subtle Multi-Metric Persistence Flapping (`detector.py:374,552`) | `_evaluate_zscore` selects only `top_feat = max(positive_z)` (`detector.py:374`). Probe `P1` showed that during subtle `+25 ms` latency drift on `ep-a1`, the top feature alternated `11` times between `LATENCY_ANOMALY` (21 ticks) and `GATEWAY_LATENCY_ANOMALY` (9 ticks); each flip reset `consecutive_hits` to `0` (`detector.py:552`), suppressing `12/30` ticks of a continuous fault (`0.7833` recall in subtle regime). | Consider tracking an entity-level statistical persistence streak (or per-feature streaks across all `z >= z_thresh` features) rather than resetting when two correlated features trade rank #1. |
| **M61-F06** | **Informational** | Stale / Out-of-Order Timestamps (`detector.py:496`) | Probe `P4` confirmed a sample with `recorded_at` 1 hour older than the latest sample is accepted and evaluated normally (`abs(...)` used for cooldown). Acceptable for batch replay, but live ingestion (M6.3) should enforce staleness bounds or monotonic ordering at the service layer. | Enforce/document staleness policy in Milestone 6.3 `intelligence_service.py`. |
| **M61-F07** | **Informational** | Purely Multivariate IF Outlier Baseline Ordering (`detector.py:640,676`) | In `evaluate_batch`, `evaluate_sample_inline` appends a sample to `healthy_vectors` (`detector.py:640`) *before* Tier C (`IsolationForest`) scores it (`detector.py:710`). For outliers that also trigger Tier B (`P2`), baseline was NOT poisoned (`healthy_vectors` unchanged). However, a purely multivariate IF outlier that does not trigger Tier A or Tier B on sample 1 would be appended to `healthy_vectors` before Tier C flags it. | Defer `healthy_vectors.append()` until after Tier C scores when `enable_ml=True`. |

---

## 3. Detailed Verification by Audit Objective

### 3.1 Blind Ground-Truth Isolation (ADR-012) — **VERIFIED (with Minor hygiene note `M61-F02`)**
- **Schema Enforcement:** `TelemetrySample` (`backend/app/ai_engine/schemas.py:20–44`) declares `ConfigDict(extra="forbid")` (`line 23`) and contains strictly observable telemetry fields (`latency_avg_ms`, `jitter_ms`, `packet_loss_pct`, `gateway_rtt_ms`, `gateway_loss_pct`, `dns_rtt_ms`, `dns_rcode`, `link_utilization_pct`, `throughput_rx_kbps`, `throughput_tx_kbps`, `cpu_pct`, `memory_pct`, `internet_reachable`, `operational_state`). Passing `fault_id` raises `ValidationError` (`test_phantomdetect_core.py:155–162`).
- **Simulation Frame Conversion:** `_frame_to_blind_samples()` (`test_phantomdetect_core.py:70–99`) reads exclusively from `TickTelemetryFrame` (`models.py:276`), which itself is AST/runtime-verified blind (`test_observable_telemetry_never_leaks_fault_ids_or_fault_types`). No shared mutable `SimulationWorld` or `FaultSpec` reference is ever passed to `PhantomDetectEngine`.
- **AST Import Boundaries:** `test_ai_engine_package_ast_boundaries_and_blind_schema` (`test_phantomdetect_core.py:136–153`) and `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary` (`test_simulation_api_and_persistence.py`) both passed, confirming `backend/app/ai_engine/` has zero imports of `fastapi`, `sqlalchemy`, `asyncpg`, `pandas`, `fault_truth_repo`, or `FaultScenario`.
- **Hygiene Caveat (`M61-F02`):** `test_phantomdetect_core.py:397` embeds `spec.fault_type` in `session_id`; `detector.py` never inspects `session_id` contents, so no leakage occurs, but opaque IDs should be used.

### 3.2 Benchmark Reproducibility (`NP-P6-10`) — **REPRODUCED EXACTLY (Dataset Scope Bounded)**
An independent scratch reconstruction (`m61_audit_benchmark.py`) reproduced the Milestone 6.1 hard-fault + healthy-preset benchmark **identically** (`RESULT_DIGEST=ad94292c7b3645d5`):

- **Exact Tested Dataset:**
  - **Healthy Baseline:** 5 curated presets (`healthy-baseline-lan`, `dns-degradation-office`, `wan-bottleneck-branch`, `wireless-loss-campus`, `cascading-core-outage`) × `120` ticks each = `600` healthy ticks (`seed=42`).
  - **Single-Fault Scenarios:** `cascading-core-outage` (9N/8L) × `5` fault types × `3` seeds (`42, 101, 202`) × `60` ticks (`30` warm-up healthy ticks + `30` fault-active ticks) = `450` warm-up healthy ticks + `450` fault-active ticks.
  - **Total Tick-Level Distribution:** `1,050` healthy ticks (`600 + 450`), `450` fault-active ticks (`12,705` device-level samples evaluated across all scenarios + cold-start).
  - **Cold-Start Suite:** `5` fault types injected at tick `3` (`N < 20`), evaluated over ticks `1–9` (`seed=42`).
  - **Baseline Independence:** Warm-up ticks `1–30` build the entity's rolling baseline online before fault injection at tick `31`; healthy-preset runs (`600` ticks) are completely separate sessions with zero injected faults.
- **Reproduced Results (Valid Strictly for This Synthetic Dataset — Do Not Generalize to Unseen Production Traffic):**
  - `RULE_ONLY`: `TP=450, FP=0, FN=0, TN=1050` (`Prec=1.0000, Rec=1.0000, F1=1.0000, FPR=0.0000`, `Delay=0/0`, `ColdStart=4/5` missing `LATENCY_SPIKE`, detector-only `p50=0.125 ms / p95=0.393 ms`, detector-only CPU `1,750.0 ms`).
  - `ZSCORE_ONLY`: `TP=450, FP=0, FN=0, TN=1050` (`Prec=1.0000, Rec=1.0000, F1=1.0000, FPR=0.0000`, `Delay=0/0`, `ColdStart=0/5`, detector-only `p50=0.133 ms / p95=0.376 ms`, detector-only CPU `1,687.5 ms`).
  - `HYBRID_A_B`: `TP=450, FP=0, FN=0, TN=1050` (`Prec=1.0000, Rec=1.0000, F1=1.0000, FPR=0.0000`, `Delay=0/0`, `ColdStart=4/5` missing `LATENCY_SPIKE`, detector-only `p50=0.158 ms / p95=0.428 ms`, detector-only CPU `2,375.0 ms`).
  - *Note:* The M6.1 report's `~4,031–4,672 ms` CPU figure included `SimulationWorld.step()` overhead; isolated detector-only CPU over `12,705` samples is `1,687–2,375 ms` (`~0.19 ms/sample`).

### 3.3 Detection Logic Audit
- **Baseline Isolation (`detector.py:87,252–258`):** Strictly keyed by `(source_type, session_id, device_id)`; `evict_session()` cleanly purges entities, active anomalies, and cached models.
- **HIGH/CRITICAL Exclusion (`detector.py:638–641`):** Verified — samples triggering any finding or `HIGH`/`CRITICAL` rule are excluded from `healthy_vectors` (note `M61-F07` for purely multivariate IF outliers).
- **Cold-Start Guard (`detector.py:39,181,687`):** Verified — `cold_start_active = (n < 20)` prevents `IsolationForest` fitting for `N < 20`; `ZSCORE_MIN_SAMPLES = 8` prevents premature statistical firing.
- **Persistence Confirmation (`detector.py:485–490`):** Verified — suppresses 1-tick random spikes (`PERSISTENCE_CONFIRMATION_HITS = 2`); see `M61-F05` for multi-feature flapping.
- **Cooldown, Deduplication, Escalation & Recovery (`detector.py:492–507,542–569`):** Verified — `60s` / `10-sample` cooldown marks repeats `deduplicated=True`, monotonic severity escalation overrides cooldown, and `3` consecutive healthy samples emit `resolved_anomaly_keys`.
- **Concurrency (`P5`):** 4 concurrent `evaluate_batch` calls on a shared entity completed with `0` exceptions and `1` cached model via `Semaphore(1)`.

### 3.4 Isolation Forest Verification Boundary (Verified vs. Unverified)
- **VERIFIED:**
  - Lazy import via `importlib.import_module("sklearn.ensemble")` (`detector.py:205`); `'sklearn' not in sys.modules` and `'numpy' not in sys.modules` confirmed in Profile A (`P6`).
  - Deterministic fallback when `scikit-learn` is absent (`sklearn_available=False`, zero exceptions).
  - `Semaphore(1)` serialization (`run_serialized_ml_training`, `detector.py:696`), `MAX_CACHED_MODELS = 16` LRU eviction (`detector.py:269–273`), and `evict_session()` verified via `_DeterministicStubIsolationForest`.
  - No real `IsolationForest` precision/recall/latency claims are made in `MILESTONE_6_1_PHANTOMDETECT_REPORT.md` (explicitly marked *Deferred*).
- **UNVERIFIED (Subject to `ADR-029` & `NP-P6-08` Gate):**
  - Real `scikit-learn` `IsolationForest` accuracy, fit latency, and 256 MiB zero-swap memory profile (`MEM-03`–`MEM-05`) have **not** been executed because `requirements-ml.txt` is not yet installed or approved for deployment.

### 3.5 Regression, Schema, Dependency & Hygiene Verification (Rerun During This Audit)

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **Backend Ruff** | `ruff check app tests main.py alembic` | **PASS** (`0` errors) |
| **Backend Strict Mypy** | `mypy app main.py` | **PASS** (`0` issues across `73` source files) |
| **Alembic Schema Head** | `alembic current` + `backend/alembic/versions/` | **`0001_initial_schema (head)`** (`1` file, `0` new migrations) |
| **Core Dependencies** | `git diff backend/requirements.txt` | **PASS** (empty diff — `0` packages added) |
| **Backend PG16 Full Suite** | `pytest -v` against live Docker PG16 (`127.0.0.1:5434`) | **PASS (`70/70 passed`, `0` warnings)** — includes all provenance, RBAC, Demo Sandbox, and ADR-012 tests |
| **Working Tree Hygiene** | `git status --short` | Strictly 5 expected M6.1 files (`__init__.py`, `detector.py`, `schemas.py`, `test_phantomdetect_core.py`, `MILESTONE_6_1_PHANTOMDETECT_REPORT.md`) + this audit report |

---

## 4. Explicit Limitations

1. **Real `scikit-learn` `IsolationForest` Unbenchmarked:** Only the lazy-import guard, fallback path, `Semaphore(1)` dispatch, and 16-model LRU cache have been verified (via stub). Real `sklearn` accuracy and `MEM-03`–`MEM-05` 256 MiB zero-swap memory compliance remain pending `requirements-ml.txt` approval.
2. **Real-World Local Agent Telemetry Dataset Not Yet Benchmarked:** All precision/recall/FPR metrics above are measured strictly on synthetic `PhantomSim` frames (`cascading-core-outage` + 5 presets); real Windows agent traces remain to be benchmarked in Milestone 6.5.
3. **In-Memory Engine State:** `PhantomDetectEngine` baselines and active-anomaly cooldowns live in memory; PostgreSQL persistence and service integration occur in Milestone 6.3.

---

## 5. Final Recommendation & Approval Gate

- **Recommendation:** **`CONDITIONALLY ACCEPT`** Milestone 6.1.
- **Conditions (Recommended Small Hardening Patch Before Committing M6.1 or Starting M6.2):**
  1. **Fix `M61-F03` (Major):** Enforce `allow_inf_nan=False` on `TelemetrySample` float fields + add non-finite regression tests.
  2. **Fix `M61-F04` (Minor):** Memoize unavailable `sklearn` so Profile A `evaluate_batch(enable_ml=True)` does not re-dispatch `ThreadPoolExecutor`/`gc.collect()` per sample.
  3. **Fix `M61-F01` & `M61-F02` (Minor):** Correct `"traffic_load_multiplier"` in `test_phantomdetect_core.py` and replace `session_id=f"bench-{spec.fault_type}"` with an opaque run ID.
  4. *(Optional in M6.1 or M6.3)* Address `M61-F05` (subtle multi-metric flapping) and `M61-F07` (defer baseline append when `enable_ml=True`).

**Stopped at the Milestone 6.1 Final Acceptance Audit gate.** Zero application source code, dependencies, database schemas, or CI files were modified, nothing was committed or pushed, and Milestone 6.2 has **not** started.
