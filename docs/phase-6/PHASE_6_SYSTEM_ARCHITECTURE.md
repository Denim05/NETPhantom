# NetPhantom — Phase 6 System Architecture
## End-to-End Intelligence Pipeline & Modular Monolith Boundaries

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-02` |
| **Phase** | Phase 6 — Phantom Intelligence |
| **Baseline Commit** | `ae8ba6e` (`main`) |
| **Database Schema** | `0001_initial_schema (head)` — Zero migrations planned |
| **Date** | 2026-12-22 |

---

## 1. Architectural Alignment

Phase 6 extends NetPhantom's **modular monolith** (`api -> services -> repositories -> models`) with a decoupled pure-Python intelligence package under `backend/app/ai_engine/`:

- `backend/app/ai_engine/runtime.py` *(existing)* — `run_serialized_ml_training`, `Semaphore(1)`, `_trim_linux_heap`, `LazyGeminiClientProvider`.
- `backend/app/ai_engine/schemas.py` *(new in M6.1/M6.2)* — Pure Pydantic v2 DTOs (`FeatureWindow`, `DetectionFinding`, `CorrelationResult`, `DiagnosticEvidenceBundle`, `GeminiExplanationOutput`).
- `backend/app/ai_engine/detector.py` *(new in M6.1)* — Pure-Python feature extraction, robust z-score/MAD statistics, hard-failure rules, and optional lazy `IsolationForest`.
- `backend/app/ai_engine/correlator.py` *(new in M6.2)* — NetworkX blast-radius & upstream choke-point correlator (static topology only).
- `backend/app/ai_engine/rca_engine.py` *(new in M6.2)* — 7-class deterministic root-cause scorer and itemized confidence math.
- `backend/app/ai_engine/gemini_adapter.py` *(new in M6.2)* — Grounded Gemini Flash prompt builder, structured JSON schema validator, and hallucination guard.
- `backend/app/ai_engine/fallback.py` *(new in M6.2)* — Deterministic offline narrative, troubleshooting checklist, and evidence-retrieval Q&A engine.

**Orchestration Layer (Database & Auth Aware):**
- `backend/app/repositories/diagnostic_repo.py` *(new in M6.3)* — CRUD/query repository for `anomalies`, `incidents`, `diagnostic_evidence`, `ai_explanations`, `chat_messages` (never imports `FaultScenario` or `FaultTruthRepository`).
- `backend/app/services/intelligence_service.py` *(new in M6.3)* — Connects telemetry ingestion (`agent_service.py` / `simulation_service.py`) and on-demand API endpoints (`api/v1/diagnostics.py`) to `ai_engine`, PostgreSQL persistence, RBAC/ownership checks, audit logging, and `RealtimeEventBus`.

---

## 2. End-to-End Intelligence Dataflow

```mermaid
flowchart LR
    subgraph Sources["Provenance-Isolated Telemetry Sources"]
        RA["Local Agent Ingestion\nPOST /agents/{id}/telemetry\n(REAL_AGENT)"]
        SE["PhantomSim Tick Engine\nSimulationService._advance_ticks\n(SIMULATED_ENGINE)"]
    end

    subgraph Storage["PostgreSQL 16 (0001_initial_schema)"]
        NM[("network_metrics\n+ devices + static topology")]
        DIAG[("anomalies · incidents\ndiagnostic_evidence\nai_explanations · chat_messages")]
    end

    subgraph Engine["backend/app/ai_engine (Decoupled, Zero DB/Web Imports, ADR-012 Blind)"]
        D["Layer 1: PhantomDetect\nRules + Robust Z-Score\n+ Lazy IsolationForest (Semaphore 1)"]
        C["Layer 2: NetworkX Correlator\nUpstream Choke Point +\nBlast-Radius Subgraph"]
        R["Layer 3: Deterministic RCA\n7-Class Rules + Confidence Math +\nDiagnosticEvidenceBundle"]
        G["Layer 4: Gemini Flash (Optional)\n15s timeout · Pydantic check\n-> Deterministic Fallback"]
        D --> C --> R --> G
    end

    subgraph Delivery["API & UI (HTTP Polling)"]
        API["/api/v1/diagnostics/*\nActor-Scoped + Provenance-Tagged"]
        BUS["RealtimeEventBus\n(HTTP Polling Cursor)"]
        UI["Overview · Device Center\nPhantomDetect · PhantomAI\nDiagnostic History"]
    end

    RA --> NM
    SE --> NM
    NM -->|"Continuous fast check (Rules+ZScore)\n+ On-demand / periodic ML"| D
    G --> DIAG
    DIAG --> API --> UI
    Engine --> BUS --> UI
```

---

## 3. Execution Mode Split: Continuous vs. On-Demand (256 MiB Constrained Hosting)

To stay safely under the **256 MiB** backend memory ceiling and `<= 150 ms` tick/ingest latency targets without adding Celery/Redis:

| Pipeline Stage | Execution Trigger | Latency Target | Memory Behavior |
| :--- | :--- | :---: | :--- |
| **Layer 1A: Hard Rules + Robust Z-Score/MAD** | **Continuous** (inline after real telemetry ingest or every `K=5` simulated ticks, or on-demand) | `<= 5 ms` per device | Pure Python/stdlib (`< 1 MiB` delta) |
| **Layer 1B: `IsolationForest` Fit & Score** | **On-Demand / Periodic** (`POST /diagnostics/detect` or every 30 samples when `N >= 20`, serialized via `Semaphore(1)`) | `<= 400 ms` fit, `<= 15 ms` score | Lazy `sklearn` import; single worker thread; `malloc_trim(0)` after fit |
| **Layer 2 + Layer 3: NetworkX Correlator + Deterministic RCA** | **Automatic on new/updated correlated anomaly** + **On-Demand** (`POST /diagnostics/analyze`) | `<= 50 ms` (up to 50N/100L) | NetworkX already loaded (`< 2 MiB` delta) |
| **Layer 4A: Deterministic Offline Formatter** | **Always-on default** when Gemini unconfigured or fallback triggered | `<= 5 ms` | Pure Python (`< 0.5 MiB`) |
| **Layer 4B: Gemini Flash Synthesis / Chat** | **On-Demand user-triggered** (`POST /diagnostics/incidents/{id}/explain`, `POST /diagnostics/chat`) — never auto-called on every tick! | `<= 15 s` hard timeout (`max_concurrent=2`) | Lazy `google-genai` import; cached by `evidence_bundle_hash` |

**Key Architectural Guard:** Gemini is **never** called automatically inside a simulation tick loop or agent telemetry ingestion loop. It is invoked strictly on explicit operator/demo user request (with `evidence_bundle_hash` deduplication caching in `ai_explanations`) to prevent runaway API quota burn, latency spikes, and memory pressure.

---

## 4. Strictly Enforced Package Import Boundaries

| Package | Allowed Imports | Forbidden Imports |
| :--- | :--- | :--- |
| `app/ai_engine/*` | Python stdlib, `pydantic`, `networkx`, lazy `numpy`/`sklearn`/`google.genai` | `fastapi`, `sqlalchemy`, `asyncpg`, `pandas`, `app.db`, `app.models`, `app.repositories`, `fault_truth_repo` |
| `app/repositories/diagnostic_repo.py` | `sqlalchemy`, `app.models.diagnostic`, `app.models.telemetry`, `app.models.device`, `app.models.simulation` | `FaultScenario`, `fault_truth_repo`, `app.services`, `app.api` |
| `app/services/intelligence_service.py` | `app.ai_engine`, `diagnostic_repo`, `simulation_repo`, `device_repo`, `audit_repo`, `RealtimeEventBus` | `FaultTruthRepository`, `FaultScenario` |

Automated AST boundary tests (extending `test_adr012_fault_truth_repo_and_fault_scenario_import_boundary` and `test_modular_monolith_import_boundaries`) will enforce these boundaries in CI.
