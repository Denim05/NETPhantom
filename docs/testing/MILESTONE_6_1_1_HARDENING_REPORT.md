# NetPhantom — Milestone 6.1.1 Hardening Report
## PhantomDetect Acceptance Audit Remediation (`M61-F01`–`M61-F05`, `M61-F07`)

| Field | Value |
| :--- | :--- |
| **Phase / Milestone** | Phase 6 — Milestone 6.1.1 (PhantomDetect Hardening) |
| **Preceding Docs Commit** | `965d9d8` (`main`, Phase 6.0/6.0.1 approved) |
| **Database Schema** | `0001_initial_schema (head)` — **0 migrations** |
| **Core Dependencies** | `backend/requirements.txt` — **unchanged** (`0` packages added) |
| **Audit Date** | 2026-12-23 |
| **Status** | COMPLETE — Stopped at Milestone 6.1.1 Approval Gate (Not committed; M6.2 not started) |

---

## 1. Before / After Remediation Matrix

| Finding ID | Severity | Before (Audit Baseline) | After (Milestone 6.1.1 Hardening) | Regression Test Evidence |
| :--- | :---: | :--- | :--- | :--- |
| **`M61-F03`** | **Major** | Unbounded `+inf` (e.g., `jitter_ms=inf`) accepted by `TelemetrySample` and appended to `state.healthy_vectors`, poisoning median/MAD baselines. | `allow_inf_nan=False` added to all 11 float fields in `TelemetrySample` (`schemas.py:31–41`), PLUS defensive `math.isfinite()` guard in `extract_feature_dict()` (`detector.py:124–152`) executed *before* mutating any entity state. | `test_m61_f03_rejects_non_finite_values_on_all_float_fields_and_protects_baseline` (33 schema rejection cases + `model_construct` bypass check confirming zero baseline mutation) |
| **`M61-F04`** | **Minor** | Missing `sklearn` re-dispatched `run_serialized_ml_training` + `gc.collect()` + failed `importlib.import_module` on every eligible sample (`537.9 ms` for 40 samples). | Memoized `self._ml_backend_unavailable = True` on first `None` factory return (`detector.py:224,710–713`). 40-sample batch dropped **`537.9 ms` → `64.32 ms`** (**8.4× faster**; factory called strictly once). | `test_m61_f04_memoizes_missing_sklearn_availability_check` (`factory_calls == 1` across 45 samples) |
| **`M61-F01`** | **Minor** | `LINK_CONGESTION` test/benchmark passed `"load_multiplier": 6.0`, silently ignored by `engine.py:410` (`traffic_load_multiplier` defaulted to `1.45`). | Corrected to `"traffic_load_multiplier": 2.5` (valid within `FaultSpec` `[1.1, 3.0]`, exercising genuine heavy congestion). | `test_blind_detection_of_all_five_simulated_fault_modes` + `np_p6_10_phantomdetect_benchmark.py` |
| **`M61-F02`** | **Minor** | Benchmark ran inline via CLI; `test_phantomdetect_core.py:397` passed `session_id=f"bench-{spec.fault_type}"`. | Persisted reproducible script at `backend/tests/benchmarks/np_p6_10_phantomdetect_benchmark.py` with opaque run IDs (`run-0001..`); replaced test `session_id` with opaque `run-0001..`. | 2 independent runs produced identical `result_digest = "0e75c1882a6fa4f8"` |
| **`M61-F05`** | **Minor** | Alternating `LATENCY_ANOMALY` / `GATEWAY_LATENCY_ANOMALY` top-feature flips reset 2-sample persistence (`12/30` subtle ticks missed; `HYBRID_A_B` subtle recall `0.7833`). | Grouped equivalent statistical latency attribution labels (`LATENCY_ANOMALY`, `GATEWAY_LATENCY_ANOMALY`, `JITTER_ANOMALY`) under `_PERSISTENCE_FAMILY_MAP` (`STAT_LATENCY_FAMILY`) while keeping unrelated families strictly separate. Subtle recall rose **`0.7833` → `0.9667`** (`F1: 0.8785 → 0.9831`, `FP = 0`). | `test_m61_f05_subtle_latency_flapping_confirms_while_unrelated_types_stay_separate` |
| **`M61-F07`** | **Info** | `evaluate_batch` appended samples to `healthy_vectors` before Tier C `IsolationForest` scored them. | Added `_defer_baseline_update=True` in `evaluate_sample_inline` so `evaluate_batch` admits a sample to `healthy_vectors` ONLY after Tier A, Tier B, and Tier C all confirm no anomaly (`detector.py:739–745`). | `test_m61_f07_tier_c_only_multivariate_outlier_excluded_from_healthy_baseline` |
| **`M61-F06`** | **Info** | No stale/out-of-order timestamp guard in `detector.py`. | **Deferred to Milestone 6.3 live ingestion** per approved scope (documented limitation). | N/A (deferred) |

---

## 2. Reproducible NP-P6-10 Benchmark Results (`backend/tests/benchmarks/np_p6_10_phantomdetect_benchmark.py`)

**Exact Command (from `d:/NETPhantom/backend`):**
```powershell
.\.venv\Scripts\python.exe tests/benchmarks/np_p6_10_phantomdetect_benchmark.py
```
- **Dataset:** 5 curated healthy presets × 120 ticks (`seed=42`, `600` healthy ticks) + 15 hard single-fault runs (`cascading-core-outage`, 5 fault modes × seeds `42, 101, 202`, `traffic_load_multiplier=2.5`, 30 warm-up + 30 fault ticks = `450` healthy + `450` fault ticks) + 5 cold-start runs (`N < 20`, tick 3) + 2 subtle degradation runs (`6%` packet loss, `+25 ms` latency drift). Total `12,705` device samples in hard+healthy+cold-start.
- **Deterministic Repeatability Digest (Verified Across 2 Independent Runs):** **`result_digest = "0e75c1882a6fa4f8"`**
- **Process RSS (ctypes PSAPI):** `45.79 MiB` → `50.16 MiB` (**`+4.37 MiB` delta** across full benchmark).

| Regime & Method | Precision | Recall | F1 | FPR | Delay (Med/Max) | Cold-Start (`N<20`) | Detector Latency (p50 / p95) | Detector CPU |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Hard + Healthy:** `RULE_ONLY` | `1.0000` | `1.0000` | `1.0000` | `0.0000` | `0 / 0` ticks | `4 / 5` | `0.125 / 0.340 ms` | `1,843.8 ms` |
| **Hard + Healthy:** `ZSCORE_ONLY` | `1.0000` | `1.0000` | `1.0000` | `0.0000` | `0 / 0` ticks | `0 / 5` | `0.155 / 0.458 ms` | `2,375.0 ms` |
| **Hard + Healthy:** `HYBRID_A_B` | **`1.0000`** | **`1.0000`** | **`1.0000`** | **`0.0000`** | **`0 / 0` ticks** | **`4 / 5`** | **`0.167 / 0.444 ms`** | `2,500.0 ms` |
| **Subtle (`6%` loss, `+25 ms` lat):** `RULE_ONLY` | `0.0000` | `0.0000` | `0.0000` | `0.0000` | — | — | — | — |
| **Subtle (`6%` loss, `+25 ms` lat):** `ZSCORE_ONLY` | `1.0000` | `1.0000` | `1.0000` | `0.0000` | — | — | — | — |
| **Subtle (`6%` loss, `+25 ms` lat):** `HYBRID_A_B` | **`1.0000`** | **`0.9667`** | **`0.9831`** | **`0.0000`** | `1` tick *(confirm)* | — | — | — |

*Note: Results apply strictly to the tested synthetic PhantomSim dataset and must not be generalized to unseen real-world network traffic.*

---

## 3. Complete Verification Gates

| Check | Result |
| :--- | :--- |
| **Backend Ruff (`app tests main.py alembic`)** | **PASS** (`0` errors) |
| **Backend Strict Mypy (`app main.py`)** | **PASS** (`0` issues across `73` source files) |
| **Alembic Head (`alembic current`)** | **`0001_initial_schema (head)`** (`0` migrations) |
| **Core Dependencies (`git diff backend/requirements.txt`)** | **PASS** (empty diff — `0` packages added) |
| **Backend PG16 Full Regression (`pytest -v`)** | **PASS (`74/74 passed`, `0` warnings)** — 10 PhantomDetect tests + 64 existing tests |
| **ADR-012 & Package AST Boundary Tests** | **PASS** |

---

## 4. Remaining Documented Limitations

1. **`M61-F06` (Deferred to Milestone 6.3):** Timestamp freshness and out-of-order arrival policies will be enforced at the live ingestion service layer (`intelligence_service.py`), keeping the pure detector engine compatible with historical batch replay.
2. **Optional `IsolationForest` (`requirements-ml.txt`):** Not installed in Profile A Core-Only per `ADR-029`; real `scikit-learn` accuracy and `MEM-03`–`MEM-05` 256 MiB zero-swap memory compliance remain gated on optional ML profile approval.
3. **Real-World Agent Traces:** Real Windows agent telemetry benchmark remains scheduled for Milestone 6.5.
