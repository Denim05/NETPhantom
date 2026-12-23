# NetPhantom — Milestone 6.2 Completion & Verification Report
## PhantomAI Diagnostic Engine (Layers 2–4: Correlator, 7-Class RCA, Grounded Gemini & Fallback)

| Field | Value |
| :--- | :--- |
| **Phase / Milestone** | Phase 6 — Milestone 6.2 (`PhantomAI` Diagnostic Engine) |
| **Baseline Commit** | `59b2424` (`main`, Milestones 6.1 & 6.1.1 accepted) |
| **Database Schema** | `0001_initial_schema (head)` — **0 migrations** |
| **Dependency Profile** | **Profile A (Core Only)** — `backend/requirements.txt` unchanged (`0` packages added) |
| **Date** | 2026-12-23 |
| **Status** | COMPLETE — Stopped at Milestone 6.2 Acceptance Gate (Not committed; M6.3 not started) |

---

## 1. Deliverables Implemented

1. **`backend/app/ai_engine/schemas.py`** — Extended with strict Pydantic v2 (`extra="forbid"`, `allow_inf_nan=False`) PhantomAI DTOs: `StaticTopologyNode`, `StaticTopologyLink`, `StaticTopologySnapshot`, `BlastRadiusGraph`, `EvidenceItem`, `ConfidenceBreakdown`, `RootCauseHypothesis`, `DiagnosticEvidenceBundle` (with SHA-256 `evidence_bundle_hash` and `is_calibrated_probability: Literal[False] = False` per `ADR-031`), `GeminiExplanationOutput`, `PhantomAIExplanationResult`, `ChatTurn`, and `ScopedChatAnswer`.
2. **`backend/app/ai_engine/correlator.py`** — Layer 2 NetworkX Dependency & Blast-Radius Correlator:
   - `correlate_simulated_topology()`: Builds undirected `nx.Graph` from static topology only (zero access to `fault_scenarios`), computes shortest paths from anomalous vs. healthy endpoints, scores candidate nodes and links via Upstream Shared Centrality, and emits `BlastRadiusGraph` with `topology_consistency`.
   - `correlate_real_host_chain()`: Evaluates the canonical 4-hop `REAL_AGENT` chain (`local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target`).
3. **`backend/app/ai_engine/rca_engine.py`** — Layer 3 `DeterministicRCAEngine`:
   - Scores all 7 canonical `RootCauseCategory` classes (`DNS_RESOLUTION_FAILURE`, `LOCAL_GATEWAY_FAILURE`, `UPSTREAM_WAN_OUTAGE`, `LINK_CONGESTION`, `PACKET_LOSS_DEGRADATION`, `TARGET_SERVICE_FAILURE`, `UNDETERMINED_INSUFFICIENT_EVIDENCE`).
   - Enforces the `UNDETERMINED_INSUFFICIENT_EVIDENCE` gate whenever `N < 5`, no anomalies exist, top score `< 0.45`, or runner-up margin `< 0.08`, populating explicit `missing_telemetry_notes`.
   - Computes the 4-factor **Evidence-Strength Composite Score** (`0.35*signal + 0.30*corrob + 0.20*topo + 0.15*samples`), explicitly flagged `is_calibrated_probability=False` (`ADR-031`).
   - Enforces strict `REAL_AGENT` vs. `SIMULATED_ENGINE` provenance matching before analysis.
4. **`backend/app/ai_engine/fallback.py`** — Layer 4A 100% self-contained pure-Python deterministic formatter (`build_deterministic_explanation`, `render_explanation_markdown`) and evidence-retrieval Q&A (`answer_chat_deterministic`) with read-only operator checks and explicit provenance/calibration caveats.
5. **`backend/app/ai_engine/gemini_adapter.py`** — Layer 4B `GroundedGeminiAdapter` reusing existing `LazyGeminiClientProvider` (`runtime.py`):
   - Zero `google.genai` import when unconfigured (`'google.genai' not in sys.modules`).
   - XML-fenced `<EVIDENCE_BUNDLE_JSON>` (`<= 12,000` chars cap, max `6` chat turns), zero tool-calling, hard `15s` timeout, max `1` transient retry on `503`/`429`.
   - Strict `validate_gemini_explanation()` checking Pydantic schema, `cited_evidence_ids ⊆ bundle.evidence`, autonomous-remediation ban, and root-cause override rejection — seamlessly degrading to `DETERMINISTIC_FALLBACK` on any failure.
6. **`backend/app/ai_engine/__init__.py`** — Updated public package exports.
7. **`backend/tests/test_phantomai_core.py`** — Unit, security, provenance, 7-class RCA, Gemini validation/fallback, and blind 5-fault integration tests.
8. **`backend/tests/benchmarks/np_p6_10_phantomai_rca_benchmark.py`** — Reproducible blind RCA accuracy & calibration benchmark script.

---

## 2. Reproducible Blind RCA & Calibration Benchmark (`NP-P6-10`, Track A Simulated Only)

**Exact Command (from `d:/NETPhantom/backend`):**
```powershell
.\.venv\Scripts\python.exe tests/benchmarks/np_p6_10_phantomai_rca_benchmark.py
```

- **Dataset:** `15` blind single-fault runs (`cascading-core-outage`, 5 fault modes × seeds `42, 101, 202`, `traffic_load_multiplier=2.5`, opaque `session_id`) + `3` under-evidenced runs (`N = 3 < 5`, zero anomalies).
- **Repeatability Digest (Verified Identical Across 2 Independent Runs):** **`result_digest = "1ff9b614554ebbd7"`**
- **Results (Synthetic Simulated Track A Only — Not Generalized to Unseen Real-World Traffic):**
  - **Top-1 RCA Accuracy:** **`15 / 15` (`1.0000`, target `>= 0.85`)**
  - **Undetermined Sufficiency Coverage:** **`3 / 3` (`100%`)**
  - **Diagnostic-Only Uncalibrated Metrics (`ADR-031`, `M62-F03`):** Brier Score `0.0054` | ECE `0.0462` (`is_calibrated_probability = False`). **Disclosure:** These are diagnostic-only metrics calculated on an uncalibrated evidence-strength composite score and are **NOT** probability-calibration evidence. All `15` synthetic observations occupied a single `[0.8, 1.0]` bin (`mean_score=0.9538`, `empirical_accuracy=1.0000`).
  - **Layer 2 + Layer 3 RCA Latency:** **`p50 = 1.593 ms` / `p95 = 2.290 ms`** (target `<= 50 ms` — **21.8× headroom**)
  - **Layer 4A Deterministic Fallback Latency:** **`p50 = 0.136 ms` / `p95 = 0.202 ms`** (target `<= 5 ms` — **24.7× headroom**)

---

## 3. Automated Verification & Regression Results

| Check | Result |
| :--- | :--- |
| **Backend Ruff (`app tests main.py alembic`)** | **PASS** (`0` errors) |
| **Backend Strict Mypy (`app main.py`)** | **PASS** (`0` issues across `77` source files) |
| **Alembic Head (`alembic current`)** | **`0001_initial_schema (head)`** (`0` migrations) |
| **Core Dependencies (`git diff backend/requirements.txt`)** | **PASS** (empty diff — `0` packages added) |
| **Backend PG16 Full Regression (`pytest -v`)** | **PASS (`78/78 passed`, `0` warnings)** — includes 4 new Milestone 6.2 test suites + 10 Milestone 6.1 tests + 64 existing tests |
| **ADR-012 & Package AST Boundary Check** | **PASS** (`test_ai_engine_package_ast_boundaries_and_blind_schema` + `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary`) |

---

## 4. Security & Provenance Verification

- **ADR-012 Blindness:** Zero `FaultScenario` or `fault_truth_repo` imports across `backend/app/ai_engine/`; `StaticTopologyNode`/`TelemetrySample` enforce `extra="forbid"`.
- **Gemini Safety Guards (All Tested in `test_deterministic_fallback_and_gemini_security_validation`):**
  - Unconfigured key → `DETERMINISTIC_FALLBACK` (`'google.genai' not in sys.modules`).
  - Transient `503` → single retry succeeds cleanly.
  - Timeout → `DETERMINISTIC_FALLBACK` (`gemini_timeout`).
  - Malformed JSON → `DETERMINISTIC_FALLBACK` (`gemini_validation_failed`).
  - Hallucinated `cited_evidence_ids` → rejected & `DETERMINISTIC_FALLBACK`.
  - Autonomous remediation claim → rejected & `DETERMINISTIC_FALLBACK`.
  - Root-cause override prompt injection → rejected & `DETERMINISTIC_FALLBACK`.
- **Provenance Separation:** Mixed `REAL_AGENT` / `SIMULATED_ENGINE` inputs raise `ValueError` in `DeterministicRCAEngine.analyze()`.

---

## 5. Remaining Limitations & Gate Status

1. **Real-World Calibration Track B:** Recorded Windows local-agent failure traces remain to be benchmarked in Milestone 6.5; `confidence_score` remains explicitly labeled `is_calibrated_probability=False` (`ADR-031`).
2. **Optional Profiles (`ADR-029`):** Live `google-genai` SDK integration and `scikit-learn` `IsolationForest` 256 MiB zero-swap memory gates (`MEM-03`–`MEM-05`) remain deferred until optional profiles are approved.
3. **Persistence & REST API Integration:** Wiring `PhantomDetectEngine` + `DeterministicRCAEngine` + `GroundedGeminiAdapter` to PostgreSQL (`diagnostic_repo.py`), `intelligence_service.py`, and `/api/v1/diagnostics/*` is scoped to **Milestone 6.3** (not started).

**Stopped at the Milestone 6.2 acceptance gate.** Nothing committed or pushed; awaiting human review and approval.
