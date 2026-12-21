# NetPhantom — Updated Architecture & Technical Decisions Register

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-12` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Status** | Approved Phase 1 Baseline (`2026-12-21`) |
| **Date** | `2026-12-21` |
| **Extends** | [10_TECHNOLOGY_DECISIONS.md](file:///d:/NETPhantom/docs/10_TECHNOLOGY_DECISIONS.md) (`ADR-001`–`ADR-010`) |

---

## 1. Phase 0 Stakeholder Decision Status Summary (`DEC-001` – `DEC-008`)

All Phase 0 decisions were formally locked on `2026-12-21` and are reflected directly across Phase 1 architecture documents:

| Decision ID | Topic | Stakeholder Verdict | Architectural Realization in Phase 1 |
| :--- | :--- | :--- | :--- |
| **`DEC-001`** | Embarko Hosting & PostgreSQL | **APPROVED WITH VERIFICATION** | Verified official Embarko docs (`11_DEPLOYMENT_ARCHITECTURE.md`). PostgreSQL retained with zero SQLite substitution. 256 MB RAM ceiling & TCP 5432 egress flagged for mandatory Phase 3 live spike. |
| **`DEC-002`** | Real-Time Transport | **APPROVED** | FastAPI WebSockets (`/ws/v1/stream`) primary + automatic cursor-based HTTP polling fallback (`/api/v1/realtime/poll`) sharing one event envelope (`06_REALTIME_COMMUNICATION.md`). |
| **`DEC-003`** | Auth & Demo Sandbox Mode | **APPROVED** | Operator Argon2id/JWT auth for real agents & settings + 1-click `demo_viewer` sandbox strictly blocked (`403`) from real agents, tokens, and sensitive settings (`04_BACKEND_ARCHITECTURE.md`, `10_SECURITY_THREAT_MODEL.md`). |
| **`DEC-004`** | Gemini Configuration | **APPROVED** | Configurable Flash model via `GEMINI_MODEL`, server-only `GEMINI_API_KEY`, 15s timeout, rate limits, Pydantic v2 validation, deterministic offline fallback (`09_PHANTOMAI_ARCHITECTURE.md`). |
| **`DEC-005`** | Packet Inspection (`Scapy`/`tshark`) | **APPROVED AS P2 STRETCH** | Disabled by default, local-only CLI opt-in consent gate, non-triggerable from UI, header metadata only (`07_LOCAL_AGENT_ARCHITECTURE.md`). |
| **`DEC-006`** | Diagnostic History & Offline Monitor | **APPROVED** | Local Monitor renders explicit `OFFLINE` / `NO_ACTIVE_AGENT` when disconnected; archived simulated examples permitted strictly with `SIMULATED` badges (`05_API_SPECIFICATION.md`). |
| **`DEC-007`** | Git Initialization | **APPROVED (EXECUTED)** | Initialized `main` branch with strict `.gitignore` and baseline Phase 0 commit (`2cbc292`); zero `.env` or secret files committed. |
| **`DEC-008`** | UI Typography | **APPROVED** | Locked for Phase 2 Design System: `Space Grotesk` (headings), `Inter` (interface copy), `JetBrains Mono` (metrics & telemetry). |

---

## 2. Phase 1 Detailed Technical Decisions (`ADR-011` – `ADR-018`)

### ADR-011 — Mutual-Exclusion SQL `CHECK` Constraints + Repository Provenance Guards
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: `FR-001` forbids mixing `REAL_AGENT` and `SIMULATED_ENGINE` telemetry across storage, APIs, ML baselines, and UI. Relying solely on application code conventions risks accidental cross-contamination.
- **Decision**: Enforce provenance at the PostgreSQL schema level via `data_source_type` enum + `CHECK` constraints on `devices` and `monitoring_sessions` (`02_DATABASE_DESIGN.md`) paired with repository-level cross-table validation.
- **Trade-Off**: Slightly more verbose migration definitions; eliminates an entire class of silent data-integrity bugs permanently.

### ADR-012 — Isolated `fault_truth_repo` Preventing PhantomAI Inference Leakage
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: `SIM-008` requires that PhantomAI diagnoses simulated failures solely from observable telemetry and static topology—never by peeking at injected fault records.
- **Decision**: Place all `fault_scenarios` queries in a dedicated `repositories/fault_truth_repo.py` imported ONLY by `SimulationService` and the offline CI benchmark harness (`simulation/evaluator.py`), verified by an automated import-boundary test.
- **Trade-Off**: Minimal boilerplate for an extra repository file; guarantees honest, scientifically defensible RCA accuracy scores (`>= 85%` target).

### ADR-013 — Local Agent Offline Ring Buffer Using Local SQLite (WAL Mode) + Batch Idempotency
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: Real network outages disconnect the monitored Windows machine from the cloud backend at the exact moment diagnostic evidence is most valuable (`RSK-007`, `LM-009`).
- **Decision**: Equip the standalone local agent (NOT the backend server database!) with a bounded local SQLite queue (`agent_buffer.db`, WAL mode, max 50 MB / 24h FIFO eviction) transmitting UUID `batch_id` + `sequence_no` backed by PostgreSQL partial unique index `uq_metrics_agent_batch`.
- **Trade-Off**: Uses Python's stdlib `sqlite3` (zero extra dependencies on the host) while keeping the platform database 100% PostgreSQL.

### ADR-014 — Request-Driven Simulation Catch-Up (`step_to_now()`) + Embarko Schedules
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: Verified Embarko documentation (`prerequisites.md`, `schedules.md`, `app-limits.md`) confirms in-process timer libraries (`APScheduler`) are unsupported, multi-process workers are unsupported, and free/temporary server apps experience CPU limits.
- **Decision**:
  1. Execute scheduled maintenance (retention pruning & stale agent/sim cleanup) via `CRON_SECRET`-authenticated `GET /api/v1/internal/tasks/maintenance` invoked by `embarko.json` `schedules` in cloud mode (and an optional async loop in Docker mode).
  2. Combine async tick advancement with deterministic `step_to_now()` catch-up on HTTP poll/read in `SimulationService`, capped at `<= 10` catch-up ticks per call.
- **Trade-Off**: Guarantees deterministic monotonic simulation playback under both WebSocket push and HTTP polling/throttled containers without background worker infrastructure.

### ADR-015 — WebSocket Authentication via Cookie or First-Frame JWT (Zero URL Query Tokens)
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: Passing JWTs in WebSocket query strings (`/ws?token=...`) exposes credentials in proxy access logs and browser history (`THR-I4`).
- **Decision**: Authenticate WebSocket sessions via existing `HttpOnly` session cookies on same-origin setups or a post-handshake `auth` JSON control frame within 5 seconds of connection (`06_REALTIME_COMMUNICATION.md`), closing unauthenticated sockets with code `4401`.
- **Trade-Off**: Adds one lightweight client/server handshake step; eliminates query-string credential leakage.

### ADR-016 — Windows Non-Admin Unprivileged Probe Hierarchy (`ping.exe` + TCP RTT Fallback)
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: Opening raw ICMP sockets in Python (`Scapy` / `SOCK_RAW`) requires elevated Administrator privileges on Windows (`RSK-003`), yet standard users must be able to run NetPhantom safely without admin elevation (`LM-014`).
- **Decision**: Implement `WindowsNetworkAdapter` using `psutil` + `dnspython` + Windows `ctypes` gateway discovery + unprivileged `C:\Windows\System32\ping.exe` (`create_subprocess_exec`, `shell=False`, validated target args), falling back cleanly to async TCP Port 443 handshake RTT if corporate/campus firewalls drop ICMP, and always reporting `probe_method`.
- **Trade-Off**: Slightly coarser millisecond granularity than kernel raw sockets; delivers 100% real measurements for non-admin Windows users with zero crashes or fake metrics.

### ADR-017 — Lazy ML Imports & Bounded NumPy Rolling Windows for 256 MB RAM Discipline
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: Official Embarko docs confirm a hard, non-raisable **256 MB RAM limit** per app (`RSK-001`, `11_DEPLOYMENT_ARCHITECTURE.md`).
- **Decision**: Lazy-import `scikit-learn` and `pandas` inside `ai_engine/detector.py`, run Uvicorn with `workers=1`, maintain fixed-size rolling NumPy buffers (`max_window=120`, LRU capped at 50 active entities), and gate Embarko deployment on an empirical Phase 3/6 live RSS memory spike before Phase 9.
- **Trade-Off**: ~300–600 ms one-time first-inference import warm-up; significantly reduces idle memory pressure and gives clear empirical data before final deployment commitment.

### ADR-018 — Post-Validation Anti-Hallucination Gate on Gemini Responses
- **Status**: `Approved — Subject to Documented Validation Gates (2026-12-21)`
- **Context**: Even with strong system prompts, generative models can occasionally return malformed JSON, exceed latency limits, or contradict structured root cause inputs (`RSK-005`, `SEC-009`).
- **Decision**: Layer 4 (`gemini_client.py`) requests JSON conforming to `GeminiExplanationOutput`, validates strictly with Pydantic v2 (`extra="forbid"`), verifies all `cited_evidence_ids` exist inside Layer 3's `DiagnosticEvidenceBundle`, forbids Gemini from overriding `root_cause_category` or `confidence_score`, and immediately routes any timeout or validation error to `fallback.py` (`DETERMINISTIC_FALLBACK`).
- **Trade-Off**: Guarantees 100% deterministic structural correctness and zero fabricated confidence scores at the cost of a small fallback validation step.

### ADR-019 — Explicit Environment-Configured Realtime Transport (`http_polling` on Embarko; Optional WS Locally)
- **Status**: `Approved (Phase 3 Mandatory Technical Clarification — 2026-12-21)`
- **Context**: Embarko does not support WebSockets (`prerequisites.md`). Attempting WebSocket handshakes repeatedly on Embarko creates unnecessary console/proxy errors and risks misleading transport status UI.
- **Decision**: Introduce an explicit configuration setting (`REALTIME_TRANSPORT_MODE`: `http_polling` | `websocket`) in backend settings and `frontend/src/config.ts`. Embarko production defaults strictly to `http_polling` (zero WS handshake attempts, honest `Live · HTTP Polling` status indicator). Local Docker development may opt into `websocket` (with automatic fallback to `http_polling`). Both transports consume the identical Pydantic v2 event envelope.
- **Trade-Off**: Eliminates wasted WS upgrade retries and status ambiguity on Embarko while preserving full WebSocket capability locally.

### ADR-020 — Phantom Glass Additive Optical Tokens & Solid-Surface Fallback Architecture (`UX-DEC-04`)
- **Status**: `Approved (Phase 3 Sign-Off & Phantom Glass Authorization — 2026-12-22)`
- **Decision**: Layer 3 calibrated optical glass material levels (`L1`: `12px`/4%, `L2`: `18px`/6.5%, `L3`: `26px`/9.5%) additively in `tokens.css` inside `@supports (backdrop-filter: blur(1px))`, preserving all Milestone 3.5 solid tokens as automatic fallbacks under `prefers-reduced-transparency`, `forced-colors`, `html.solid-surfaces`, and `@media print`. Data tables, Recharts plot wells, form inputs, and PhantomAI Tier 1 Observed Facts remain permanently opaque.

### ADR-021 — Phase 5 Dual-View Lazy Spatial Visualization Architecture (2D React Flow + Opt-In 3D R3F v9)
- **Status**: `Architecture Approved for Phase 5 (2026-12-22 — NOT Authorized for Pre-Phase-5 Implementation)`
- **Decision**: Standardize on `@xyflow/react` v12 as the primary accessible 2D topology editor and optional lazy-loaded `three` + `@react-three/fiber` v9 + tree-shaken `@react-three/drei` sharing one canonical `TopologyGraphDTO`, with automatic WebGL fallback and mobile `< 768px` List + Bottom Sheet ergonomics (`UX-DEC-07`).

### ADR-022 — Non-Breaking 3D Hardware Profile Mapping on Existing `simulation_nodes` Schema
- **Status**: `Architecture Approved for Phase 5 (2026-12-22 — Zero DB Schema Change)`
- **Decision**: Map all 6 visual hardware models (`router`, `switch`, `server`, `wireless_ap`, `workstation`, `iot_endpoint`) via `simulation_nodes.config.hardware_profile` with deterministic fallback from `node_type`, preserving existing PostgreSQL migrations and `CHECK` constraints untouched.

### ADR-023 — Phantom Glass Implementation Sequencing (Option A)
- **Status**: `Approved: Option A (2026-12-22)`
- **Decision**: Execute zero-dependency Phantom Glass Waves 1–2 (tokens, `GlassSurface`, `SpotlightCard`, 4 remaining Phase 2 primitives, selective shell/overlay optical upgrades) prior to starting Phase 4 (Real Local Monitoring Agent).
