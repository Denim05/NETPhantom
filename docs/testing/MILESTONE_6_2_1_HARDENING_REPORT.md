# NetPhantom — Milestone 6.2.1 Hardening Report
## PhantomAI Security & Reliability Audit Remediation (`M62-F01`–`M62-F05`)

| Field | Value |
| :--- | :--- |
| **Phase / Milestone** | Phase 6 — Milestone 6.2.1 (PhantomAI Security & Reliability Hardening) |
| **Baseline Commit** | `59b2424` (`main`, Milestones 6.1 & 6.1.1 accepted) |
| **Database Schema** | `0001_initial_schema (head)` — **0 migrations** |
| **Core Dependencies** | `backend/requirements.txt` — **unchanged** (`0` packages added) |
| **Date** | 2026-12-23 |
| **Status** | COMPLETE — Stopped at Milestone 6.2.1 Acceptance Gate (Not committed; M6.3 not started) |

---

## 1. Before / After Remediation Matrix

| Finding ID | Severity | Before (Audit Baseline) | After (Milestone 6.2.1 Hardening) | Regression Test Evidence |
| :--- | :---: | :--- | :--- | :--- |
| **`M62-F01`** | **Major** | `validate_gemini_explanation()` accepted empty `cited_evidence_ids: []` on non-empty bundles, missed autonomous-remediation phrasings without `"automatically"` or in passive voice, and only checked `executive_summary` for root-cause overrides. | 1. **Citation completeness:** Rejects empty `cited_evidence_ids` in both explanations and chat whenever `bundle.evidence` is non-empty (zero-citation explicitly permitted *only* when `bundle.evidence == []`).<br>2. **Conservative autonomous-remediation rejection:** Structural actor+mutation, passive-voice target+mutation, and automated-action rules across **all** free-text fields (`executive_summary`, `technical_explanation`, `troubleshooting_steps`, `limitations_and_caveats`, `chat.content`).<br>3. **Full-text RCA & probability override guard:** Scans every free-text field for contradicting categories, override phrasing, and calibrated-probability claims (`ADR-031`). Any failure rejects the complete response and returns `DETERMINISTIC_FALLBACK`. | `test_m62_f01_adversarial_gemini_bypasses_fall_back_to_deterministic` (7 adversarial explanation payloads + legitimate empty-bundle zero-citation case + chat empty-citation rejection) |
| **`M62-F02`** | **Minor** | User chat questions and evidence fields containing `</UNTRUSTED_USER_QUESTION>` or `</EVIDENCE_BUNDLE_JSON>` were interpolated unescaped into XML fences (`raw_closing_tag_count_in_chat=2`). | Added `_escape_xml_fence()` (`html.escape(text, quote=False)`) applied to serialized `<EVIDENCE_BUNDLE_JSON>`, `<RECENT_CONVERSATION_JSON>`, and `<UNTRUSTED_USER_QUESTION>` while preserving original user question text as readable data. | `test_m62_f02_xml_fence_escaping_blocks_tag_breakout` (verifies exact single opening/closing fence tag counts and `&lt;/...&gt;` escaping) |
| **`M62-F03`** | **Minor** | Benchmark JSON & report reported `brier_score` and `ece` without an explicit diagnostic-only / single-bin concentration warning. | Added `"diagnostic_only_uncalibrated_score": true` and explicit `"calibration_disclosure"` warning in `np_p6_10_phantomai_rca_benchmark.py` and `MILESTONE_6_2_PHANTOMAI_REPORT.md` noting all `15` synthetic observations occupied `[0.8, 1.0]` and are NOT probability-calibration evidence (`ADR-031`). | Verified in 2 reproducible benchmark runs (`result_digest = "1ff9b614554ebbd7"`) |
| **`M62-F04`** | **Info** | Simultaneous `DNS_FAILURE + LINK_CONGESTION` preserved both hypotheses but emitted a high single-verdict composite score (`0.936`) without a concurrent-fault caveat. | `DeterministicRCAEngine.analyze()` appends an explicit `"Concurrent-fault caveat"` to `missing_telemetry_notes` whenever a runner-up hypothesis scores `>= 0.70` alongside the primary verdict. | `test_m62_f04_concurrent_multi_fault_surfaces_explicit_caveat` |
| **`M62-F05`** | **Info** | In the 50N/100L stress probe where all 50 nodes reported DNS timeout simultaneously in a star topology, `rtr-core` ranked above `dns-core` on shared path-traversal centrality while primary RCA still classified `DNS_RESOLUTION_FAILURE`. | **Reviewed — No Defect.** Because `rtr-core` carries both endpoint→DNS and endpoint→server flows in a star topology, higher path-traversal centrality on `rtr-core` is mathematically expected when every endpoint is anomalous on both paths; primary RCA correctly identified `DNS_RESOLUTION_FAILURE`. Topology scoring preserved unchanged. | Documented; no code change needed |

---

## 2. Reproducible NP-P6-10 RCA Benchmark & Calibration Disclosure

**Command (from `d:/NETPhantom/backend`):**
```powershell
.\.venv\Scripts\python.exe tests/benchmarks/np_p6_10_phantomai_rca_benchmark.py
```
- **Repeatability Digest (2 independent runs):** **`result_digest = "1ff9b614554ebbd7"`**
- **Top-1 Accuracy (Track A Simulated Only, `15` runs across seeds `42, 101, 202`):** **`15 / 15` (`1.0000`)**
- **Undetermined Sufficiency Coverage:** **`3 / 3` (`100%`)**
- **Diagnostic-Only Uncalibrated Metrics (`ADR-031`):** `is_calibrated_probability = false`, `diagnostic_only_uncalibrated_score = true`, Brier Score `0.0054`, ECE `0.0462` — **Diagnostic-only metrics calculated on an uncalibrated evidence-strength composite score. They are not probability-calibration evidence.** All `15` observations occupied a single `[0.8, 1.0]` bin (`mean_score=0.9538`, `empirical_accuracy=1.0000`).
- **Latency:** Layer 2 + Layer 3 RCA `p50 = 0.480 ms / p95 = 0.542 ms`; Layer 4A deterministic fallback `p50 = 0.048 ms / p95 = 0.062 ms`.

---

## 3. Complete Verification Gates

| Check | Result |
| :--- | :--- |
| **Backend Ruff (`app tests main.py alembic`)** | **PASS** (`0` errors) |
| **Backend Strict Mypy (`app main.py`)** | **PASS** (`0` issues across `77` source files) |
| **Alembic Head (`alembic current`)** | **`0001_initial_schema (head)`** (`0` migrations) |
| **Core Dependencies (`git diff backend/requirements.txt`)** | **PASS** (empty diff — `0` packages added) |
| **Backend PG16 Full Regression (`pytest -v`)** | **PASS (`81/81 passed`, `0` warnings)** — 7 PhantomAI tests + 10 PhantomDetect tests + 64 existing regression, provenance, RBAC, and ADR-012 tests |
| **ADR-012 & Package AST Boundary Tests** | **PASS** |

---

## 4. Remaining Limitations & Approval Gate

1. **Real-World Calibration Track B:** Recorded Windows agent failure traces remain scheduled for Milestone 6.5; `confidence_score` remains explicitly uncalibrated (`is_calibrated_probability = False`).
2. **Optional ML/AI Profiles (`ADR-029`):** Live `google-genai` SDK integration and `scikit-learn` 256 MiB zero-swap memory gates (`MEM-03`–`MEM-05`) remain outstanding until optional dependency profiles are approved.
3. **Persistence & REST API Integration:** Wiring `PhantomDetect` + `PhantomAI` to PostgreSQL (`diagnostic_repo.py`), `intelligence_service.py`, and `/api/v1/diagnostics/*` remains scoped to **Milestone 6.3** (not started).

**Stopped at the Milestone 6.2.1 acceptance gate.** Nothing committed or pushed; awaiting human review and approval.
