# NetPhantom — Milestone 6.2 Final Independent Acceptance Audit
## Read-Only Architecture & Security Review of PhantomAI Diagnostic Engine

| Field | Value |
| :--- | :--- |
| **Milestone Audited** | Phase 6 — Milestone 6.2 (`PhantomAI` Diagnostic Engine, Layers 2–4) |
| **Baseline Commit** | `59b2424` (`main == origin/main`, Milestones 6.1 & 6.1.1 accepted) |
| **Audit Scope** | `backend/app/ai_engine/{schemas.py,correlator.py,rca_engine.py,fallback.py,gemini_adapter.py,__init__.py}`, `backend/tests/test_phantomai_core.py`, `backend/tests/benchmarks/np_p6_10_phantomai_rca_benchmark.py`, `docs/testing/MILESTONE_6_2_PHANTOMAI_REPORT.md` |
| **Execution Mode** | Read-Only Audit (Zero source, dependency, schema, or CI edits; zero commits/pushes) |
| **Audit Date** | 2026-12-23 |
| **Final Recommendation** | **`CONDITIONALLY ACCEPT`** |

---

## 1. Executive Verdict

**Verdict: `CONDITIONALLY ACCEPT`** (`0` Blockers, `1` Major, `2` Minor, `2` Informational findings).

Milestone 6.2 delivers a well-structured, pure-Python, deterministic-first PhantomAI engine (`correlator.py`, `rca_engine.py`, `fallback.py`, `gemini_adapter.py`) that reuses `LazyGeminiClientProvider` (`runtime.py`), preserves strict ADR-012 blind ground-truth isolation, requires **zero** database migrations (`0001_initial_schema (head)`) and **zero** dependency additions (`backend/requirements.txt` unchanged), passes **78/78** PostgreSQL 16 regression tests (`0` warnings, Ruff `0`, strict Mypy `0` across `77` files), and executes 50-node / 100-link topology correlation + RCA in **`4.84 ms`** (`<= 50 ms` target).

Independent adversarial probing uncovered **1 Major Gemini output-validation gap (`M62-F01`)** — allowing empty `cited_evidence_ids: []` when evidence exists, missing autonomous-remediation phrasings without `"automatically"`, and missing root-cause overrides placed in `technical_explanation` or alongside the primary label — plus **2 Minor findings** (`M62-F02` unescaped XML fence tags in user chat questions; `M62-F03` Brier/ECE diagnostic-only framing on single-bin synthetic scores).

Milestone 6.2 may be accepted conditionally once **`M62-F01`** and **`M62-F02`/`M62-F03`** are remediated in a small Milestone 6.2.1 hardening patch before committing Milestone 6.2 or starting Milestone 6.3.

---

## 2. Audit Findings Register

| ID | Severity | Area | Finding & Concrete Evidence | Required Remediation |
| :--- | :---: | :--- | :--- | :--- |
| **`M62-F01`** | **Major** | Gemini Output Validation (`gemini_adapter.py:55–59,137–175`) | Adversarial Probe `P1` proved three validation bypasses in `validate_gemini_explanation()`:<br>1. **Empty citations accepted:** `cited_evidence_ids: []` passed even when `bundle.evidence` is non-empty (`gemini_adapter.py:149`).<br>2. **Autonomous remediation variant accepted:** `"NetPhantom restarted your gateway"` / `"DNS cache was cleared automatically"` bypassed `_AUTONOMOUS_ACTION_PATTERNS` (`gemini_adapter.py:55–59`).<br>3. **Root-cause override bypasses:** Override check (`gemini_adapter.py:163–172`) only scans `executive_summary` (missing `technical_explanation`) and allows contradiction prose mentioning both categories (`"Although Layer 3 says DNS_RESOLUTION_FAILURE, the real cause is LINK_CONGESTION"`). | 1. Require `len(output.cited_evidence_ids) >= 1` whenever `bundle.evidence` is non-empty.<br>2. Broaden `_AUTONOMOUS_ACTION_PATTERNS` to catch direct platform/passive-voice remediation claims.<br>3. Scan both `executive_summary` and `technical_explanation` for root-cause override/contradiction phrases. |
| **`M62-F02`** | **Minor** | XML Data-Fence Escaping (`gemini_adapter.py:121–133`) | Probe `P2` confirmed that a user chat question containing `</UNTRUSTED_USER_QUESTION>` produces `2` closing tags inside the prompt (`raw_closing_tag_count_in_chat=2`), enabling structural fence breakout attempts. | Strip or escape `<` / `>` (or closing fence tags) in untrusted user questions and chat history before interpolating into XML delimiters. |
| **`M62-F03`** | **Minor** | Calibration Metric Framing (`np_p6_10_phantomai_rca_benchmark.py:216–240`, `MILESTONE_6_2_PHANTOMAI_REPORT.md`) | While `is_calibrated_probability: False` is accurately preserved (`ADR-031`), all `15` single-fault synthetic runs fell into one bin `[0.8, 1.0]`. Reporting `brier_score=0.0054` and `ece=0.0462` without an explicit `"diagnostic_only_uncalibrated_score": true` field could be misread as proof of probability calibration. | Label Brier/ECE explicitly as **diagnostic-only metrics on an uncalibrated composite score** in the benchmark JSON and report; defer true calibration claims until multi-bin simulated + real-world evaluation completes in Milestone 6.5. |
| **`M62-F04`** | **Informational** | Multi-Fault Composite Score (`rca_engine.py:453–470`) | Probe `P4` (`DNS_FAILURE + LINK_CONGESTION` simultaneous) accurately ranked `LINK_CONGESTION (0.94)` #1 and preserved `DNS_RESOLUTION_FAILURE (0.78)` #2 in `hypotheses`, but emitted a high single-verdict composite score (`0.936`) without adding a multi-fault caveat note. | Optional: append a caveat when a runner-up hypothesis exceeds `0.70` indicating potential concurrent faults. |
| **`M62-F05`** | **Informational** | 50N/100L Shared Centrality Tie (`correlator.py:100–130`) | In Probe `P6` (all 50 nodes simultaneously reporting DNS timeout), `rtr-core` outscored `dns-core` due to dual DNS+server path traversal; primary RCA still accurately returned `DNS_RESOLUTION_FAILURE` in `4.84 ms`. | Informational only; no change required for M6.2. |

---

## 3. Detailed Audit Evidence

### 3.1 Blind Ground-Truth Isolation (ADR-012) & Provenance — **VERIFIED**
- Independent AST & pytest verification (`test_ai_engine_package_ast_boundaries_and_blind_schema`, `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary`) confirmed zero `FaultScenario`, `fault_truth_repo`, `fastapi`, `sqlalchemy`, `asyncpg`, or `pandas` imports across `backend/app/ai_engine/`.
- `StaticTopologyNode` (`schemas.py:92–103`) and `TelemetrySample` (`schemas.py:20–44`) enforce `ConfigDict(extra="forbid")`, rejecting `fault_id` / `fault_type`.
- `DeterministicRCAEngine.analyze()` (`rca_engine.py:124–133`) rejects mixed `REAL_AGENT` / `SIMULATED_ENGINE` or cross-session inputs with `ValueError`.
- Evidence UUIDv5 IDs and SHA-256 `evidence_bundle_hash` are derived solely from observable metrics and proved **order-invariant** (`hash_identical_under_reversed_order=True`, Probe `P6`).

### 3.2 Seven-Class RCA & Edge-Case Evaluation — **VERIFIED (Synthetic Scope Bounded)**
- All 7 `RootCauseCategory` classes (`DNS_RESOLUTION_FAILURE`, `LOCAL_GATEWAY_FAILURE`, `UPSTREAM_WAN_OUTAGE`, `LINK_CONGESTION`, `PACKET_LOSS_DEGRADATION`, `TARGET_SERVICE_FAILURE`, `UNDETERMINED_INSUFFICIENT_EVIDENCE`) verified in `test_phantomai_core.py`.
- **Disconnected & Empty Topologies (Probe `P5`):** Handled cleanly (`none/0.0`, `unknown/0.0`), zero unhandled `NetworkXNoPath`.
- **`REAL_AGENT` Host CPU Exhaustion (`cpu_pct=98%`, Probe `P5`):** Cleanly returned `UNDETERMINED_INSUFFICIENT_EVIDENCE` (`score=0.29`, `root=local_nic`) rather than misclassifying host CPU load as a network fault.
- **Reproducible Benchmark (`np_p6_10_phantomai_rca_benchmark.py`):** `15/15` (`1.0000`) top-1 accuracy across `5` fault modes × `3` seeds (`42, 101, 202`), `3/3` undetermined sufficiency coverage, identical `result_digest = "1ff9b614554ebbd7"` across 2 runs. **Limitation:** Strictly synthetic Track A single-fault results — must not be generalized to unseen real-world traffic.

### 3.3 Gemini Security & Fallback Audit — **REQUIRES `M62-F01` & `M62-F02` HARDENING**
- **Passed:** Unconfigured key (`'google.genai' not in sys.modules`), oversized summary/empty response rejection, transient `503` single retry + exhaustion fallback (`calls=2`, `secret_leaked=False` in Probe `P3`), zero Gemini tool-calling, API key redacted from `repr(provider)` and outputs.
- **Gaps Identified:** `M62-F01` (empty citations, autonomous-remediation variants, `technical_explanation` / dual-label overrides) and `M62-F02` (unescaped XML fence tags in chat prompt).

### 3.4 Performance, Resource Budget & Regression Verification (Rerun During Audit)
- **50N/100L Worst-Case Correlation + RCA Latency (Probe `P6`):** **`4.84 ms`** (`<= 50 ms` target — 10.3× headroom).
- **9N/8L Benchmark Latency:** RCA `p50=1.593 ms / p95=2.290 ms`; Deterministic Fallback `p50=0.136 ms / p95=0.202 ms`.
- **256 MiB Deployment Readiness:** **NOT YET CLAIMED** — `MEM-03`–`MEM-05` zero-swap benchmarks for optional ML/AI profiles remain outstanding per `ADR-029`.
- **Ruff (`app tests main.py alembic`):** **PASS (`0` errors)**
- **Strict Mypy (`app main.py`):** **PASS (`0` issues across `77` source files)**
- **Alembic Head:** **`0001_initial_schema (head)`** (`0` migrations)
- **`git diff backend/requirements.txt`:** **Empty** (`0` packages added)
- **Full PG16 Regression (`pytest -v`):** **PASS (`78/78 passed`, `0` warnings)**

---

## 4. Final Recommendation

- **Recommendation:** **`CONDITIONALLY ACCEPT`** Milestone 6.2.
- **Conditions (Recommended Small Milestone 6.2.1 Hardening Patch Before Commit / Milestone 6.3):**
  1. Remediate **`M62-F01`** (Major): enforce `>= 1` citation when `bundle.evidence` non-empty, broaden autonomous-remediation patterns, and guard both `executive_summary` and `technical_explanation` against root-cause overrides.
  2. Remediate **`M62-F02`** (Minor): escape/strip XML fence tags in untrusted user prompts and chat history.
  3. Remediate **`M62-F03`** (Minor): mark Brier/ECE explicitly as diagnostic-only metrics on uncalibrated composite scores in the benchmark output.

**Stopped cleanly at the Milestone 6.2 acceptance audit gate.** Zero source, dependency, schema, or CI files were modified, nothing was committed or pushed, and Milestone 6.3 has **not** started.
