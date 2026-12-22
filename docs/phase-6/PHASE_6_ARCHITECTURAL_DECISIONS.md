# NetPhantom — Phase 6 Architectural Decisions (ADRs)
## Proposed Decisions Requiring Explicit Human Approval Before Milestone 6.1

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-12` |
| **Phase** | Phase 6 — Phantom Intelligence |
| **Status** | Proposed — Pending Human Approval |
| **Date** | 2026-12-22 |

---

## Decision Register (`ADR-024` through `ADR-030`)

### `ADR-024` — Hybrid Tiered Detection (Continuous Rules/MAD-ZScore + On-Demand/Periodic Lazy `IsolationForest`)
- **Context:** Running `IsolationForest` on every 1-second simulation tick would violate CPU and 256 MiB memory constraints, whereas pure thresholds miss multivariate anomalies.
- **Decision:** Run pure-Python `RULE_THRESHOLD` and robust MAD/z-score (`ZSCORE_FALLBACK`) continuously inline (`<= 5 ms`), and run lazy-imported `scikit-learn` `IsolationForest` (`n_estimators=64`, `n_jobs=1`, `Semaphore(1)`) on demand (`POST /diagnostics/detect`) or periodically every 30 samples when `N >= 20`, with automatic fallback to `ZSCORE_FALLBACK` if `scikit-learn` is not installed.
- **Consequences:** Preserves `<= 150 ms` tick latency and `< 220 MiB` peak RSS without external workers.

### `ADR-025` — Ephemeral In-Memory LRU Model Cache (Zero Pickle Persistence)
- **Context:** Persisting fitted `IsolationForest` models to disk or PostgreSQL via `pickle` introduces deserialization RCE risks, schema bloat, and cross-version fragility.
- **Decision:** Keep fitted models strictly in an ephemeral in-memory LRU cache (`MAX_CACHED_MODELS = 16`, 15-min TTL, evicted on `STOP`/`RESET`). Refitting on `<= 120` rows takes `< 150 ms` on cache miss.
- **Consequences:** Zero pickle attack surface, zero disk/DB bloat, bounded `~6 MiB` cache memory.

### `ADR-026` — Deterministic-First 7-Class RCA + NetworkX Shared-Centrality Graph Correlation
- **Context:** Relying on an LLM to infer network root causes from raw metrics is non-deterministic, slow, costly, and prone to hallucination.
- **Decision:** Perform topology correlation in NetworkX (shared upstream centrality over static `simulation_nodes`/`simulation_links` or canonical 4-hop host chain) and root-cause/confidence computation strictly in deterministic Python across the 7 existing `RootCauseCategory` enum classes, returning `UNDETERMINED_INSUFFICIENT_EVIDENCE` whenever top score `< 0.45` or margin `< 0.08`.
- **Consequences:** 100% reproducible, auditable, fast (`<= 50 ms`), and fully operational offline.

### `ADR-027` — On-Demand Gemini Flash Explanations Only (Hash-Cached, Zero Auto-Trigger on Ticks)
- **Context:** Calling Gemini automatically on every detected anomaly or simulation tick would exhaust API quotas, stall request loops, and inflate latency.
- **Decision:** Invoke `LazyGeminiClientProvider` **only** on explicit user action (`POST /diagnostics/incidents/{id}/explain` or `/chat`), cache responses in `ai_explanations` keyed by SHA-256 `evidence_bundle_hash`, enforce `15s` timeout + `max_concurrent=2` + per-actor rate limits (`15/min` op, `5/min` demo), validate strictly against `GeminiExplanationOutput`, and fall back seamlessly to `DETERMINISTIC_FALLBACK` on any failure.
- **Consequences:** Bounded cost, zero single point of failure, and full Demo Sandbox safety.

### `ADR-028` — Zero PostgreSQL Schema Migrations (100% Reuse of `0001_initial_schema`)
- **Context:** `0001_initial_schema.py` already defines `anomalies`, `incidents`, `diagnostic_evidence`, `ai_explanations`, `chat_messages`, and all 6 diagnostic PostgreSQL ENUMs with provenance constraints and indexes.
- **Decision:** Implement all of Phase 6 against the existing schema with **zero Alembic migrations**. Any future schema change requires a documented justification and separate approval.
- **Consequences:** Zero migration risk and full backward compatibility with Phases 3–5.

### `ADR-029` — Three-Profile Lightweight Dependency Packaging (`requirements.txt`, `requirements-ml.txt`, `requirements-ai.txt`)
- **Context:** `backend/requirements.txt` currently contains only the 10 lean core packages. Bundling `scikit-learn` (`numpy` + `scipy`) or `google-genai` unconditionally into core requirements would inflate container image size, cold-start build times, and memory risk on 256 MiB hosts when deterministic diagnostics do not require them.
- **Decision:** Adopt a **3-file lightweight core dependency model** (no packages installed during Phase 6.0.1; modifications require Milestone 6.1/6.2 authorization):
  1. `backend/requirements.txt` (**Core Runtime — Always Installed**): Unchanged 10-package core (`fastapi`, `uvicorn`, `pydantic`, `sqlalchemy`, `asyncpg`, `alembic`, `argon2-cffi`, `PyJWT`, `networkx`). Runs `RULE_THRESHOLD`, `ZSCORE_FALLBACK` (MAD), NetworkX correlation, 7-class deterministic RCA, and `DETERMINISTIC_FALLBACK` with **zero** ML/AI SDKs.
  2. `backend/requirements-ml.txt` (**Optional ML Profile**): Pinned `scikit-learn` (and `numpy`) for lazy-imported Tier C `ISOLATION_FOREST`. **Deployment Acceptance Gate:** Approved for 256 MiB Embarko deployment *only* after passing the controlled 256 MiB zero-swap memory benchmark (`cgroup_peak_mib < 230 MiB`, 0 OOMKills); otherwise restricted to `>= 512 MiB` hosts (`OPT-DEC-05`).
  3. `backend/requirements-ai.txt` (**Optional AI Profile**): Pinned `google-genai` for lazy-imported Tier 4 `GEMINI_GROUNDED` synthesis when `GEMINI_API_KEY` is configured.
  - Both optional profiles are imported **strictly lazily** (`importlib.import_module`) and missing packages **never** break deterministic diagnostics or raise unhandled `ImportError`. `pandas` remains permanently banned from backend runtime.
- **Consequences:** Core deployments remain ultra-lean (`~94 MiB` RSS), CI can test all profiles independently, and Embarko 256 MiB stability is never compromised by optional ML packages.

### `ADR-030` — Embarko-Compatible HTTP Polling for Intelligence Events (No New Infrastructure)
- **Context:** Embarko does not support WebSockets, and adding Redis/Kafka/Celery would violate single-process hosting and memory limits.
- **Decision:** Deliver `anomaly.detected`, `incident.opened`, `incident.updated`, and `diagnosis.completed` events through the existing `RealtimeEventBus` and `GET /api/v1/realtime/poll` cursor endpoint (plus TanStack Query invalidation on user actions).
- **Consequences:** Zero new infrastructure, full Embarko compatibility, and consistent event contracts across all modules.

### `ADR-031` — Uncalibrated Evidence-Confidence Score Disclosure & Calibration Gate
- **Context:** The Phase 1/Phase 6 weighted confidence formula (`0.35 signal + 0.30 corroboration + 0.20 topology + 0.15 sample sufficiency`) outputs a bounded `[0.000, 1.000]` score, which could be misinterpreted by operators as a calibrated statistical probability of correctness (e.g., "85% chance this is the true cause").
- **Decision:** Retain the weighted formula as the initial deterministic **Evidence-Confidence Score**, explicitly label it in API documentation and UI tooltips as an **evidence-strength composite score (not a calibrated probability of correctness)** until empirical calibration (reliability diagram, ECE, Brier score) is completed on separate simulated and real-world evaluation datasets in Milestones 6.2 and 6.5. Never claim calibrated probability before empirical verification.
- **Consequences:** Preserves epistemic honesty, prevents operator over-trust, and creates a measurable path to future calibration (e.g., piecewise/Platt scaling) without changing schema contracts.
