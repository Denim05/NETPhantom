# NetPhantom — Milestone 6.3 Integration Report
## Intelligence Integration, Persistence & Diagnostics API

- **Milestone:** Phase 6 — Milestone 6.3 (Intelligence Integration, Persistence & Diagnostics API)
- **Baseline Commit:** `5a8015f9e7319da7a98a208a96c71b90d54dae53` (`main` synchronized with `origin/main`)
- **Database Schema:** `0001_initial_schema (head)` — **ZERO** database migrations introduced
- **Core Dependencies (`backend/requirements.txt`):** **UNCHANGED** (`ADR-029` preserved)
- **Status:** **READY FOR MILESTONE 6.3 ACCEPTANCE REVIEW** (Uncommitted; awaiting approval before commit/push or Milestone 6.4)

---

## 1. Delivered Integration Architecture

End-to-end blind diagnostic pipeline wired into NetPhantom's PostgreSQL 16 modular monolith:

```text
REAL_AGENT / SIMULATED_ENGINE telemetry
        ↓
AgentService.ingest_telemetry() / SimulationService._advance_ticks()
        ↓  (M61-F06 freshness guard + strict provenance & ADR-012 blindness)
IntelligenceService.process_ingested_metrics()
        ↓
PhantomDetectEngine (Tier A Rules + Tier B MAD Z-Score + Optional Lazy Tier C IsolationForest)
        ↓
DiagnosticRepository (deduplicated upsert + monotonic severity escalation + auto-recovery)
        ↓
DeterministicRCAEngine (Layer 2 NetworkX static topology correlation + Layer 3 7-class RCA)
        ↓
DiagnosticRepository (active-incident upsert + cited DiagnosticEvidence rows)
        ↓
GroundedGeminiAdapter (LazyGeminiClientProvider + evidence_bundle_hash caching + Deterministic Fallback)
        ↓
/api/v1/diagnostics/* REST API + RealtimeEventBus (Embarko-compatible HTTP polling)
        ↓
PhantomDetectPage + PhantomAIPage (5-tier epistemic workbench) + DiagnosticHistoryPage
```

---

## 2. Backend Implementation Summary

### 2.1 New Modules
- [`backend/app/repositories/diagnostic_repo.py`](../../backend/app/repositories/diagnostic_repo.py): Async SQLAlchemy repository reusing all five existing `0001_initial_schema` tables (`anomalies`, `incidents`, `diagnostic_evidence`, `ai_explanations`, `chat_messages`) with actor-scoped session queries, deduplicated anomaly upsert with monotonic severity escalation, auto-resolution on recovery, active-incident deduplication, `evidence_bundle_hash`-keyed explanation caching, and bounded incident chat storage.
- [`backend/app/schemas/diagnostic.py`](../../backend/app/schemas/diagnostic.py): Versioned Pydantic v2 request/response DTOs for `/api/v1/diagnostics/*`, preserving `is_calibrated_probability: Literal[False] = False` (`ADR-031`).
- [`backend/app/services/intelligence_service.py`](../../backend/app/services/intelligence_service.py): Orchestration layer managing bounded per-session detector state (32-session LRU cache), `M61-F06` timestamp freshness guard (`300s` live staleness / `120s` future skew), actor ownership & Demo Sandbox `403` isolation, blind `RealtimeEventBus` publishing (`anomaly.detected`, `incident.opened`, `incident.updated`, `incident.resolved`, `diagnosis.completed`), and security audit logging (`incident.status_updated`, `diagnostics.explain`, `diagnostics.chat`).
- [`backend/app/api/v1/diagnostics.py`](../../backend/app/api/v1/diagnostics.py): Mounted at `/api/v1/diagnostics/*` via [`backend/app/api/v1/router.py`](../../backend/app/api/v1/router.py) with per-actor sliding-window rate limits (`30/min` compute, `15/min` operator AI, `5/min` Demo Sandbox AI).

### 2.2 Versioned REST Endpoints (`/api/v1/diagnostics/*`)
| Method | Endpoint | Purpose | Rate Limit |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/diagnostics/detect` | Run blind PhantomDetect over recent persisted session metrics | 30 / min |
| `GET` | `/api/v1/diagnostics/anomalies` | List actor-scoped anomalies (provenance, session, device, severity, status, tier filters) | — |
| `GET` | `/api/v1/diagnostics/anomalies/{anomaly_id}` | Full anomaly detail with baseline, observed, and σ contribution snapshots | — |
| `POST` | `/api/v1/diagnostics/analyze` | Run blind topology correlation + 7-class deterministic RCA & persist Incident/Evidence | 30 / min |
| `GET` | `/api/v1/diagnostics/incidents` | List actor-scoped incidents (provenance, session, severity, status, category, search) | — |
| `GET` | `/api/v1/diagnostics/incidents/{incident_id}` | Complete incident dossier (hypotheses, blast radius, evidence, anomalies, explanation) | — |
| `GET` | `/api/v1/diagnostics/incidents/{incident_id}/evidence` | List persisted `DiagnosticEvidence` rows bound to an incident | — |
| `PATCH` | `/api/v1/diagnostics/incidents/{incident_id}/status` | Workflow transition (`OPEN`, `INVESTIGATING`, `RESOLVED`, `DISMISSED`) + audit log | 30 / min |
| `POST` | `/api/v1/diagnostics/incidents/{incident_id}/explain` | Generate or retrieve hash-cached grounded explanation (Gemini or Deterministic Fallback) | 15/min op, 5/min demo |
| `GET` | `/api/v1/diagnostics/incidents/{incident_id}/explanations` | List persisted explanation artifacts for an incident | — |
| `GET` | `/api/v1/diagnostics/incidents/{incident_id}/chat` | List scoped follow-up diagnostic Q&A history (50-message cap) | — |
| `POST` | `/api/v1/diagnostics/incidents/{incident_id}/chat` | Ask evidence-grounded diagnostic question (Gemini or Deterministic Fallback) | 15/min op, 5/min demo |

### 2.3 Telemetry Ingestion Hooks & RCA Refinement
- [`backend/app/services/agent_service.py`](../../backend/app/services/agent_service.py): `ingest_telemetry()` passes newly accepted `REAL_AGENT` `NetworkMetric` rows into `IntelligenceService.process_ingested_metrics()` and returns the live `anomalies_triggered` count.
- [`backend/app/services/simulation_service.py`](../../backend/app/services/simulation_service.py): `_advance_ticks()` runs blind detection on degraded ticks or every 5th tick using only persisted `NetworkMetric` rows (zero `FaultSpec` / `FaultTruthRepository` exposure), and evicts session detector state on `STOP`/`RESET`.
- [`backend/app/ai_engine/rca_engine.py`](../../backend/app/ai_engine/rca_engine.py): Refined IP-level `down_samples` discrimination so DNS-only reachability loss (`dns_rcode` in error set while raw IP `packet_loss_pct < 20%` and `latency_avg_ms` is present) classifies accurately as `DNS_RESOLUTION_FAILURE` rather than `UPSTREAM_WAN_OUTAGE` (discovered via live PostgreSQL 16 simulation E2E testing).

---

## 3. Frontend Integration Summary

Preserved the existing Phantom Glass design system, solid data surfaces, and 5-tier epistemic separation while wiring live `/api/v1/diagnostics/*` endpoints:

- [`frontend/src/lib/types.ts`](../../frontend/src/lib/types.ts) & [`frontend/src/lib/api-client.ts`](../../frontend/src/lib/api-client.ts): Added complete TypeScript interfaces and API client methods for all 12 `/api/v1/diagnostics/*` endpoints.
- [`frontend/src/pages/PhantomDetectPage.tsx`](../../frontend/src/pages/PhantomDetectPage.tsx): Live anomaly summary counters, provenance/severity/status/search filters (locking Demo Sandbox to `SIMULATED_ENGINE`), solid-surface anomaly table, on-click snapshot inspector (`observed_snapshot`, `baseline_snapshot`, `feature_contributions`), and 1-click "Investigate" navigation to PhantomAI.
- [`frontend/src/pages/PhantomAIPage.tsx`](../../frontend/src/pages/PhantomAIPage.tsx): Live incident selector, workflow status controls (`Investigate`, `Mark Resolved`), Tier 3 ranked hypotheses & uncalibrated Evidence-Strength 4-factor breakdown explicitly labeled *"Not a calibrated probability (ADR-031)"*, Tier 4 grounded explanation generator with `GEMINI_GROUNDED` / `DETERMINISTIC_FALLBACK` badges and `[EV-ID]` citations, Tier 1 solid-surface observed evidence table, Tier 2 linked anomalies + NetworkX blast radius, Tier 5 read-only verification steps, and live incident-scoped Q&A chat.
- [`frontend/src/pages/DiagnosticHistoryPage.tsx`](../../frontend/src/pages/DiagnosticHistoryPage.tsx): Live provenance-labeled incident archive with search, source, and status filters (`DEC-006`) plus 1-click drill-down to `/ai?incident=<id>`.

---

## 4. Verification Results

| Verification Gate | Command / Scope | Result |
| :--- | :--- | :--- |
| Backend Lint | `ruff check app tests main.py alembic` | **PASS** (0 errors) |
| Backend Strict Typing | `mypy app main.py` | **PASS** (0 issues across 81 source files) |
| Database Migrations | `alembic current` | **PASS** (`0001_initial_schema (head)` — zero migrations) |
| Backend Full PG16 Suite | `pytest -q` (PostgreSQL 16.16 on `127.0.0.1:5434`) | **PASS** (**85/85 passed** in 55.83s, 0 warnings) |
| New M6.3 PG16 E2E Suite | `tests/test_diagnostics_api_e2e.py` (4 E2E & AST tests) | **PASS** (4/4 passed) |
| Frontend TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| Frontend Vitest Suite | `npm test -- --run` (13 test files incl. `diagnostics-integration.test.tsx`) | **PASS** (**50/50 passed** in 16.20s) |
| Frontend Production Build | `npm run build` (`tsc --noEmit && vite build`) | **PASS** (built in 9.24s) |
| Local Agent Regression | `ruff check` + `pytest -q` | **PASS** (**54/54 passed** in 8.79s, 0 lint errors) |

### Security, Provenance & ADR-012 Checks Verified
1. **ADR-012 AST Boundary Check:** Verified via `test_adr012_ast_blind_ground_truth_isolation_in_diagnostics_modules` that `diagnostic_repo.py`, `intelligence_service.py`, `api/v1/diagnostics.py`, and all `ai_engine/*.py` modules have **zero** imports of `FaultScenario`, `FaultTruthRepository`, or `fault_truth_repo`.
2. **Demo Sandbox Isolation:** Verified HTTP `403` when Demo Sandbox queries `REAL_AGENT` anomalies/incidents or attempts to access any operator-owned session/incident.
3. **Cross-Operator IDOR Protection:** Verified HTTP `403` when Operator B accesses Operator A's incidents, evidence, explanations, chat, status transitions, or `/detect` endpoints.
4. **Rate Limiting:** Verified HTTP `429` on Demo Sandbox exceeding 5 AI explanation requests/minute.
5. **Deterministic Fallback & Hash Caching:** Verified `DETERMINISTIC_FALLBACK` (`fallback_reason="gemini_unconfigured"`), `cached=False` -> `cached=True` with matching `evidence_bundle_hash`, and zero live Gemini network calls.

---

## 5. Preserved Limitations (Honest Scope Disclosure)

- **Gemini Live API Call:** Not exercised against external Google Gemini endpoints during offline automated testing (`GEMINI_API_KEY` intentionally unset; deterministic fallback verified).
- **256 MiB Zero-Swap ML Profile Gate (`MEM-03`–`MEM-05`):** Not yet executed; optional `scikit-learn` (`requirements-ml.txt`) remains unapproved for 256 MiB production deployment until Milestone 6.4 benchmark gates pass.
- **Confidence Calibration (`ADR-031`):** `confidence_score` remains explicitly flagged `is_calibrated_probability: false` across all APIs and UI panels until empirical calibration is completed.
- **Embarko External PostgreSQL Connectivity:** Remains `BLOCKED — NOT TESTABLE WITH AVAILABLE ACCESS` as documented in Milestone 3.4 / 4.6.
