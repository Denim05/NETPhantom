# NetPhantom — Phase 6 Testing & Acceptance Plan
## Accuracy, Blindness, Security, Memory & E2E Verification Gates

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-10` |
| **Phase** | Phase 6 — Phantom Intelligence |
| **Date** | 2026-12-22 |

---

## 1. Automated Test Pyramid

### 1.1 Reproducible Detection Evaluation Methodology (Blind Harness Only)

All three detection tiers (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`) must be evaluated side-by-side on a **reproducible, strictly blind evaluation dataset** (never passing `fault_scenarios` or ground-truth labels as detector inputs; labels exist solely in the external evaluation scorer):

- **Blind Evaluation Dataset Composition:**
  1. **Simulated Benchmark Suite (Deterministic Seeds `42, 101, 202`):**
     - `5` healthy baseline runs (120 ticks each across all 5 curated presets → `0` injected faults, used to measure False-Positive Rate).
     - `15` single-fault scenarios (`5` fault types × `3` seeds, each with `30` warm-up ticks, `30` fault-active ticks, and `20` post-clear recovery ticks).
     - `5` cold-start fault scenarios (fault injected at tick `3`, `N < 20`, verifying cold-start guard behavior).
     - `3` subtle/ambiguous degradation scenarios (low-magnitude jitter/loss) verifying conservative false-positive control.
  2. **Real-World Local Agent Replay Suite (Separate from Simulated):**
     - Recorded anonymized Windows agent telemetry traces (normal LAN baseline, DNS timeout trace, gateway loss trace, high-CPU trace) evaluated independently from simulated metrics.

- **Mandatory Detection Metrics Recorded per Method (`RULE_THRESHOLD` vs. `ZSCORE_FALLBACK` vs. `ISOLATION_FOREST`):**

| Metric | Definition | Target (Simulated Benchmark) |
| :--- | :--- | :---: |
| **Precision** | `TP / (TP + FP)` across fault-active vs. healthy windows | `>= 0.85` |
| **Recall** | `TP / (TP + FN)` across injected fault windows | `>= 0.85` |
| **F1 Score** | Harmonic mean of Precision & Recall | `>= 0.85` |
| **False-Positive Rate (FPR)** | Anomalies fired during healthy baseline windows / total healthy windows | **`<= 0.05` (`<= 5%`)** |
| **Detection Delay** | Median & p95 ticks (or seconds) from fault onset to first confirmed `Anomaly` | `<= 3` ticks (`RULE`), `<= 5` ticks (`ZSCORE`/`IF`) |
| **Cold-Start Behavior (`N < 20`)** | Hard-failure detection rate & healthy FPR when `N < 20` | `0` `IsolationForest` fits; `<= 2%` healthy FPR |
| **CPU Time / Inference Latency** | Median & p95 execution time per device window | `<= 5 ms` (`RULE`/`ZSCORE`), `<= 15 ms` (`IF` score), `<= 400 ms` (`IF` fit) |
| **Process RSS Delta** | Measured delta via `capture_memory_snapshot()` | Within `NP-P6-08` 256 MiB budget |

### 1.2 RCA Confidence Calibration Methodology (`ADR-031`)

- **Epistemic Rule:** Until calibrated, `confidence_score` is explicitly reported as an **evidence-strength composite score**, never as a statistical probability of correctness.
- **Calibration Evaluation Protocol (Separate Simulated vs. Real-World Tracks):**
  1. Run Layers 2–3 blind across the `15` single-fault + `3` ambiguous simulated scenarios (Track A: Simulated) and the recorded local-agent failure traces (Track B: Real-World) — **never pool simulated and real metrics into one score**.
  2. Bin predictions into `5` score intervals (`[0.0–0.2)`, `[0.2–0.4)`, `[0.4–0.6)`, `[0.6–0.8)`, `[0.8–1.0]`) and compute:
     - **Reliability Table:** Mean predicted score vs. empirical top-1 accuracy per bin.
     - **Expected Calibration Error (ECE):** $\sum_b \frac{n_b}{N} |\text{acc}(b) - \text{conf}(b)|$.
     - **Brier Score:** $\frac{1}{N} \sum_i (\text{conf}_i - y_i)^2$.
     - **Evidence Sufficiency & Undetermined Handling:** Verify `100%` of deliberately under-evidenced / conflicting scenarios (`N < 5` or top score `< 0.45` or margin `< 0.08`) return `UNDETERMINED_INSUFFICIENT_EVIDENCE` with non-empty `missing_telemetry_notes`.
  3. **Top-1 RCA Accuracy Target (Single-Fault Simulated Benchmark):** `>= 85%`.
  4. **Gemini Validation & Fallback Tests:** Mock Gemini returning (a) valid JSON, (b) timeout (`>15s`), (c) malformed JSON, (d) hallucinated `cited_evidence_ids`, (e) root-cause override attempt, and (f) prompt-injection payload — verify (b)–(f) cleanly fall back to `DETERMINISTIC_FALLBACK` with `200 OK`.

### 1.2 PostgreSQL 16 Integration & Security Tests (`backend/tests/test_diagnostics_api_e2e.py`)
- End-to-end persistence across `anomalies`, `incidents`, `diagnostic_evidence`, `ai_explanations`, and `chat_messages` with `alembic current == 0001_initial_schema (head)`.
- Strict `REAL_AGENT` vs. `SIMULATED_ENGINE` provenance isolation (negative cross-provenance tests).
- Multi-operator IDOR protection (Operator A vs. Operator B → `403`).
- Demo Sandbox isolation (`403` on any `REAL_AGENT` diagnostic endpoint or operator incident; full access to own demo simulated incidents).
- Evidence-bundle hash caching (`cached=True` on repeat `/explain` without extra Gemini call) and rate-limit `429` enforcement.
- **AST Boundary Gate:** Assert zero imports of `FaultTruthRepository` or `FaultScenario` in `app/ai_engine/`, `diagnostic_repo.py`, `intelligence_service.py`, `api/v1/diagnostics.py`, and zero `pandas` imports in backend runtime.

### 1.3 Frontend Vitest & Live 6-Viewport Browser QA
- Vitest tests for `PhantomDetectPage`, `PhantomAIPage` (5-tier rendering, offline deterministic banner, workflow status updates, scoped chat), and `DiagnosticHistoryPage`.
- Live browser E2E against FastAPI + PG16: inject a fault in PhantomSim → run PhantomDetect → open correlated Incident in PhantomAI → verify 5 tiers, blast radius, deterministic fallback explanation, and workflow resolution across desktop (`1440×900`) and mobile (`390×844`, `0` `<canvas>`, `0px` overflow, `0` console errors).

### 1.4 Resource & Performance Gates
- Inline Layer 1A detection: `<= 5 ms` / device.
- Layer 2 + Layer 3 RCA (50N/100L): `<= 50 ms`.
- Peak backend RSS under 256 MiB zero-swap test during serialized `IsolationForest` fit + RCA + 5 active sim sessions: **`< 220 MiB`** (`>= 36 MiB` safety margin under `256 MiB`).
- Full CI: `4/4` GitHub Actions jobs green, `0` Ruff/Mypy/TypeScript errors, `0` pytest warnings.
