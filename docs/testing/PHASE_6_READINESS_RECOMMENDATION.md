# NetPhantom — Phase 6 Readiness Recommendation
## PhantomDetect (ML Anomaly Detection) & PhantomAI (4-Layer Root Cause Analysis)

| Field | Value |
| :--- | :--- |
| **Baseline Commit** | `ae8ba6e` (`main`, 4/4 CI Green) |
| **Review Date** | 2026-12-22 |
| **Phase 5 Closure Recommendation** | **A. FORMALLY ACCEPT PHASE 5** |
| **Phase 6 Readiness Recommendation** | **READY FOR PHASE 6 WITH CONDITIONS** |
| **Authorization Status** | **RECOMMENDATION ONLY — Phase 6 is NOT started and requires explicit human authorization.** |

---

## 1. Sufficiency of Phase 5 Foundations for Phase 6

Phase 6 (`PhantomDetect` + `PhantomAI` 4-layer diagnostics, per `docs/engineering/RECOMMENDED_ENGINEERING_ROADMAP.md` and Phase 1 architecture) depends on five core prerequisites from Phases 3–5. All five are verified in place on `ae8ba6e`:

1. **Genuine & Simulated Telemetry Ingestion (`REAL_AGENT` & `SIMULATED_ENGINE`):**
   - Both real Windows local agent telemetry (`POST /api/v1/agents/{id}/telemetry`) and deterministic virtual network telemetry (`network_metrics`, `GET /api/v1/simulations/sessions/{id}/telemetry`, `GET /api/v1/telemetry/series`) persist cleanly into PostgreSQL 16 with strict provenance constraints.
2. **Deterministic Fault Ground Truth + Blind Evaluation Boundary (ADR-012):**
   - Five reproducible fault modes (`DNS_FAILURE`, `PACKET_LOSS`, `LATENCY_SPIKE`, `LINK_CONGESTION`, `CONNECTION_FAILURE`) and five curated benchmark presets provide repeatable diagnostic test cases.
   - AST-enforced ADR-012 isolation (`FaultTruthRepository` imported exclusively by `simulation_service.py`) guarantees Phase 6 detectors and RCA engines can be evaluated **blind** against observable telemetry without any risk of cheating or data leakage.
3. **16-Table PostgreSQL Schema Ready for Incidents, Evidence & AI Analyses:**
   - The `incidents`, `diagnostic_evidence`, and `ai_analyses` tables with provenance `CHECK` constraints already exist in `0001_initial_schema.py` and are tested by `test_database_schema.py` — enabling Phase 6 without destabilizing Phase 5 schema contracts.
4. **Memory Headroom & Lazy ML/GenAI Guardrails Already Proven:**
   - Full-stack RSS sits at `91.48 MiB` (`<256 MiB` budget), `ml_training_semaphore = Semaphore(1)` is already implemented and tested (`test_ml_training_serialized_by_semaphore_one`), Pandas is banned from hot paths (`test_no_pandas_or_eager_ml_sdk_imports_in_backend_app`), and lazy `google-genai` provider with deterministic offline fallback is already verified (`test_lazy_gemini_provider_optional_fallback_redaction_and_timeout`).
5. **Stable UI Shell & Design System (`PHANTOM GLASS — ORBIT SPATIAL INTELLIGENCE`):**
   - `/detect`, `/ai`, and `/trace` routes already exist in the responsive shell with honest empty states ready to be wired to real Phase 6 backend services.

---

## 2. Do Any Open Limitations Block Phase 6?

- **No Phase 5 defect blocks Phase 6.** All five Phase 5.5 findings (`P55-F01`–`P55-F05`) are closed and verified.
- **Carried-forward Phase 4 limitations (`TD-01`–`TD-03`) do NOT block Phase 6 development:**
  - Live Embarko PostgreSQL connectivity (`TD-01`), multi-hour SQLite WAL soak (`TD-02`), and physical hotspot switchover (`TD-03`) are deployment/field-release gates, not development blockers for building `PhantomDetect` and `PhantomAI` against local PostgreSQL 16 and CI.
  - They **must remain visible** in project status and **must not** be confused with production deployment readiness.

---

## 3. Conditions for Entering Phase 6 (`READY FOR PHASE 6 WITH CONDITIONS`)

If Phase 5 is formally accepted and Phase 6 is authorized, Phase 6 must operate under these five mandatory engineering conditions:

1. **Preserve Strict ADR-012 Blindness:** Neither `PhantomDetect`, `PhantomTrace`, nor `PhantomAI` may import `FaultTruthRepository` or query `fault_scenarios`. Any benchmark accuracy harness comparing RCA outputs against ground truth must live strictly in isolated evaluation/test code.
2. **Maintain Zero-Migration / Existing-Schema Discipline First:** Reuse the existing `incidents`, `diagnostic_evidence`, and `ai_analyses` tables and provenance `CHECK` constraints unless a schema change is explicitly proposed and approved.
3. **Respect the 256 MiB Memory Ceiling:** Keep `scikit-learn` and `google-genai` strictly lazy-imported, keep `Pandas` out of backend runtime hot paths, serialize `IsolationForest` training via `Semaphore(1)`, and re-measure peak RSS during Phase 6 verification.
4. **Deterministic Fallback Is Mandatory:** `PhantomAI` must produce complete, evidence-cited root-cause analyses purely from deterministic Python rules + NetworkX topology correlation even when `GEMINI_API_KEY` is unset, timed out, or rate-limited.
5. **Preserve Provenance & Demo Sandbox Boundaries:** Real-agent incidents and simulated incidents must never be mixed, and Demo Sandbox users must only be able to run diagnostics on simulated/demo sessions.

---

## 4. Recommended Next Step (Awaiting Human Decision)

1. Review this closure package (`docs/testing/PHASE_5_*.md` and `PHASE_6_READINESS_RECOMMENDATION.md`).
2. Issue explicit human sign-off to **Formally Accept & Close Phase 5**.
3. Separately authorize **Phase 6 Planning / Milestone 6.1** when ready (do not begin Phase 6 implementation without explicit authorization).
