# NetPhantom — Recommended Engineering Roadmap (Prioritized)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ENG-ROADMAP` |
| **Baseline Commit** | `339c63d` (`main`) |
| **Scope Constraint** | Recommendations only — zero unapproved implementation performed during Workstream B audit |

---

## Priority Tiers & Execution Sequencing

### P0 — Mandatory Before Production / Next Gate
1. **Stage 6/7 Visual Direction Approval & Selective Rollout (Milestone 4.5.5)**:
   - *Acceptance*: User selects Concept A, B, or C from `/design-lab`; selectively refine Overview, Device Center (using `resolveAssetForDeviceType()` across all 10 models), PhantomTrace, and supported modules with 6-viewport QA passing (`0` console errors, `0px` overflow).
2. **Disposable Live Embarko PostgreSQL TCP Verification (`DEC-001` / `OPT-DEC-05`)**:
   - *Acceptance*: Confirm outbound TLS TCP connectivity from Embarko runtime to a disposable PG16 database OR formally activate approved Hybrid Hosting Fallback (`OPT-DEC-05`).

### P1 — High-Priority Reliability & Security Hardening (Milestone 4.6 & Phase 8)
1. **Per-Agent Ingestion Rate Limiter (`backend/app/core/middleware.py` & `agents.py`)**:
   - *Acceptance*: Bounded sliding-window rate limit per `agent_id` returning HTTP `429` + `Retry-After`, verified by automated Pytest.
2. **Stale-Agent Device Status Synchronization (`backend/app/api/v1/internal_tasks.py`)**:
   - *Acceptance*: Marking an agent `OFFLINE` after >30s heartbeat absence atomically marks its paired `REAL_AGENT` `Device.status = 'OFFLINE'`.
3. **Agent Quarantine Management CLI (`--list-quarantine`, `--requeue-batch`) & 50 MB Host Soak Test (Milestone 4.6)**:
   - *Acceptance*: Operator can inspect/requeue quarantined batches safely from CLI without raw token leakage; 50 MB boundary soak verifies combined `.db/-wal/-shm` stays bounded.
4. **CI Hardening (`.github/workflows/ci.yml`)**:
   - *Acceptance*: Add `mypy --strict` for `agent/netphantom_agent`, plus dependency vulnerability audit checks (`pip-audit`, `npm audit --audit-level=high`).
5. **Polling Cursor Epoch Resilience (`backend/app/realtime/event_bus.py`)**:
   - *Acceptance*: Emit `bus_epoch` in `/api/v1/realtime/poll` so clients automatically re-sync cursor after backend restarts.
6. **PostgreSQL Backup & Restore Runbook + Drill (Phase 8/9)**:
   - *Acceptance*: Tested `pg_dump` / `pg_restore` procedure verified against local PG16 container.

### P2 — Planned Core Product Phases (Phases 5–7)
1. **Phase 5 — PhantomSim Virtual Network Simulation Engine & Shared Topology (`ADR-021`/`ADR-022`)**:
   - Deterministic NetworkX tick engine, 5 fault injection modes, 5 benchmark presets, React Flow 2D editor + optional lazy 3D spatial topology mode using the 10-asset hardware family.
2. **Phase 6 — PhantomDetect & PhantomAI 4-Layer Diagnostics**:
   - Scikit-learn `IsolationForest` (serialized via `Semaphore(1)`), NetworkX blast-radius correlation, deterministic Python RCA, and optional lazy Gemini explanations with offline fallback.
3. **Phase 7 — Diagnostic History, Percentile Analytics & Evidence-Cited Reports**:
   - `GET /api/v1/analytics/summary`, incident comparison, and JSON/Markdown report exports.
4. **Per-Interface NIC Breakdown Panel & Admin Session Revocation / MFA Readiness (Phase 8)**.

### P3 — Post-v1 Extensibility
1. **Allowlisted On-Demand Agent Commands (`PING_BURST`, `DNS_CHECK`, `GATEWAY_CHECK`)** via heartbeat polling.
2. **Signed Outbound Alert Webhooks** (Slack / generic HMAC webhook notifications).
3. **Linux & macOS `PlatformNetworkAdapter` implementations** alongside primary Windows 10/11 support.
