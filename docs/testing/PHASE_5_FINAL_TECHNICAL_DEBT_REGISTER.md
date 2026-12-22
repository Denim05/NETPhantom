# NetPhantom — Phase 5 Final Technical Debt Register

**Baseline Commit:** `ae8ba6e` (`main`)  
**Review Date:** 2026-12-22  
**Scope:** Consolidated register of all known open technical debt, carried-forward Phase 4 limitations, and deferred roadmap hardening items at Phase 5 closure.

---

## Open Technical Debt & Carried-Forward Limitations

| Finding ID | Description | Severity | Affected Component | Business / Operational Impact | Recommended Priority | Blocks Phase 6? | Blocks Production? |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: |
| **TD-01** | **Live Embarko external PostgreSQL TCP/TLS connectivity unverified** (`DEC-001` / `OPT-DEC-05`). Cannot be validated without live Embarko deployment access. | **High** | Deployment / Infrastructure (`embarko.json`, `backend/app/db/engine.py`) | Determines whether backend runs directly on Embarko or via approved Hybrid Hosting Fallback (`OPT-DEC-05`). | **P0** (Pre-deployment) | **No** | **Yes** |
| **TD-02** | **Full multi-hour 50 MB SQLite WAL soak test outstanding** (only a 6-minute soak was verified in Milestone 4.6). | **Medium** | Local Agent (`agent/netphantom_agent/buffer.py`) | Long offline outages (>24h / near 50 MB disk cap) have bounded unit/short-soak coverage but lack multi-hour host soak proof. | **P1** (Pre-release) | **No** | **Yes** (for field agent release) |
| **TD-03** | **Physical Wi-Fi-to-mobile-hotspot network switchover not yet executed** (simulated outage/recovery passed in M4.6). | **Medium** | Local Agent (`agent/netphantom_agent/transport.py`, `probes.py`) | Real Windows NIC handoff edge cases (DNS cache flap, gateway IP change) are not field-verified on hardware. | **P1** (Pre-release) | **No** | **Yes** (for field agent release) |
| **TD-04** | **Per-agent telemetry ingestion rate limiter** (`HTTP 429` + `Retry-After` per `agent_id`) deferred from roadmap. | **Medium** | Backend (`backend/app/api/v1/agents.py`) | A misbehaving or compromised enrolled agent could flood telemetry writes up to global middleware bounds. | **P1** (Phase 8 hardening) | **No** | **Yes** |
| **TD-05** | **PostgreSQL backup & restore runbook + drill** (`pg_dump` / `pg_restore`) not yet executed and documented. | **Medium** | Database / Ops | No verified RTO/RPO recovery procedure for managed PostgreSQL 16. | **P1** (Phase 8/9) | **No** | **Yes** |
| **TD-06** | **CI dependency vulnerability scanning & agent strict mypy** (`pip-audit`, `npm audit --audit-level=high`, `mypy --strict` on `agent/`). | **Low–Medium** | CI (`.github/workflows/ci.yml`) | Automated CVE detection and strict typing on agent package are currently manual rather than CI-gated. | **P1** (Phase 8) | **No** | **Recommended** |
| **TD-07** | **Polling cursor epoch resilience (`bus_epoch`)** on `/api/v1/realtime/poll` after backend process restarts. | **Low** | Backend (`backend/app/realtime/event_bus.py`) | After a backend restart, in-memory cursor sequence resets to 0; clients relying on high cursor numbers could miss events until refresh. | **P1** (Phase 6/8) | **No** | **Recommended** |
| **TD-08** | **Agent quarantine management CLI** (`--list-quarantine`, `--requeue-batch`) & stale-agent `Device.status = OFFLINE` sync in `internal_tasks.py`. | **Low** | Local Agent CLI & Backend `internal_tasks.py` | Operators cannot inspect/requeue quarantined batches via CLI without inspecting SQLite; offline device sync relies on heartbeat view. | **P2** (Phase 8) | **No** | **No** |
| **TD-09** | **Minor Stage 6 UI polish & Admin session revocation / MFA** (`CAM-04` camera label wrapping, Design Lab breadcrumb fallback, admin forced-logout). | **Low** | Frontend UI & Auth | Minor cosmetic polish and enterprise auth enhancements; zero functional impact. | **P2** (Phase 8) | **No** | **No** |
| **TD-10** | **Checkpoints stored in `simulated_networks.canvas_viewport` JSONB** (`_session_checkpoints`, capped at 16/network). | **Low** | Backend (`simulation_service.py`) | Zero-migration design works cleanly at current scale (~7.4 KB/checkpoint, <=120 KB max/network). If multi-tenant concurrency grows beyond 16 active sessions per single network, moving checkpoints to a dedicated column/table would improve write contention. | **P3** (Post-v1) | **No** | **No** |

---

## Resolved Phase 5.5 Findings (Closed in Phase 5.5.1 `ae8ba6e`)

- **`P55-F01` (Closed):** Actor-scoped simulated overview aggregation implemented and PG16-tested.
- **`P55-F02` (Closed):** Deterministic blind PRNG checkpointing implemented and benchmarked (`4,158.82 ms → 1.95–41.14 ms` at 5K ticks; `8,366.65 ms → 2.80–44.79 ms` at 10K ticks).
- **`P55-F03` (Closed):** Authoritative `/sim` session restoration on browser refresh implemented, unit-tested (6 tests), and live desktop/mobile browser verified.
- **`P55-F04` (Closed):** Targeted `UserWarning` filter eliminates `StarletteDeprecationWarning` (`0` backend pytest warnings).
- **`P55-F05` (Closed):** `docs/architecture/PHASE_5_PHANTOMSIM_MILESTONE_PLAN.md` preserved and committed.
