# NetPhantom — Milestone 6.3.1 Final M63-F02 Security Closure Report
## Actor-Scoped `real:overview:<user_id>` Isolation Across HTTP Polling & WebSockets

- **Milestone:** Phase 6 — Milestone 6.3.1 (Final `M63-F02` Security Closure)
- **Git Baseline:** `main` at `5a8015f9e7319da7a98a208a96c71b90d54dae53` (`HEAD == origin/main`)
- **Database Schema:** `0001_initial_schema (head)` — **ZERO** database migrations added
- **Core Dependencies (`backend/requirements.txt`):** **UNCHANGED** (`ADR-029` preserved)
- **Status:** **READY FOR FINAL INDEPENDENT ACCEPTANCE** (Uncommitted; Milestone 6.4 not started)

---

## 1. Security Audit of `real:overview` Publishers & Payloads

Inspection of all four `AgentService` publications to `"real:overview"` (`backend/app/services/agent_service.py`) confirmed that **all four** exposed operator-specific information:

| Publisher Method | Event Type | Operator-Specific Fields Exposed |
| :--- | :--- | :--- |
| `AgentService.enroll()` | `agent.status` | `agent_id`, `device_id`, `status`, `agent_name` |
| `AgentService.revoke()` | `agent.status` | `agent_id`, `previous_status`, `status` |
| `AgentService.heartbeat()` | `agent.status` | `agent_id`, `device_id`, `status`, `agent_name` |
| `AgentService.ingest_telemetry()` | `telemetry.sample` | `agent_id`, `device_id`, `session_id`, `batch_id`, `latency_avg_ms`, `packet_loss_pct`, `gateway_rtt_ms`, `dns_rtt_ms`, `internet_reachable`, `throughput_rx_kbps`, `throughput_tx_kbps` |

Because non-admin operators could previously poll or subscribe to global `"real:overview"`, Operator B could observe Operator A's agent names, device IDs, session IDs, and live network telemetry.

---

## 2. Implemented Actor-Scoped Channel Architecture

### 2.1 Backend Authorization (`backend/app/realtime/event_bus.py`)
- Added `"real:overview:"` to `ALLOWED_CHANNEL_PREFIXES`.
- Enforced strict authorization in `authorize_channels()` (shared identically by `GET /api/v1/realtime/poll` and `/ws/v1/stream`):
  - **`real:overview` (global):** Strictly **Administrator-only** (`principal.is_admin`). Non-admin operators and Demo Sandbox viewers receive HTTP `403` / WebSocket `subscription_denied`.
  - **`real:overview:<user_id>`:** Must be a valid UUID; Demo Sandbox receives `403` / `subscription_denied`; non-admin operators MUST satisfy `principal.user_id == target_user_id` (`403` / `subscription_denied` for any other operator's UUID); administrators are explicitly authorized.
  - **`real:agent:<agent_id>`, `real:session:<session_id>`, `sim:session:<session_id>`:** Existing strict UUID + actor ownership enforcement preserved.

### 2.2 Backend Publishers (`backend/app/services/agent_service.py`)
- Updated all four `AgentService` event publishers (`enroll`, `revoke`, `heartbeat`, `ingest_telemetry`) to publish to:
  1. `f"real:overview:{owner_user_id}"` (strictly scoped to the owning operator / admin), and
  2. `"real:overview"` (strictly admin-only global overview feed).

### 2.3 Frontend Subscriber (`frontend/src/hooks/use-realtime-polling.ts`)
- Updated `useRealtimePolling()` so:
  - **Administrators** poll `"real:overview"` (preserving full admin overview visibility).
  - **Operators** poll `real:overview:${session.user_id}` (receiving only their own live agent & telemetry events).
  - **Demo Sandbox** polls strictly `["anomalies:SIMULATED_ENGINE"]` (zero `real:*` channels, and removed legacy non-UUID `"sim:session:demo"`).
  - Added `["diagnostics"]` query invalidation when fresh events arrive.

---

## 3. Multi-Operator HTTP Polling & WebSocket Verification

Added `test_m63_f02_real_overview_actor_isolation_http_and_websocket` in `backend/tests/test_diagnostics_api_e2e.py` verifying all roles against PostgreSQL 16 across **both** HTTP polling and WebSocket `/ws/v1/stream`:

| Actor | Target Channel | HTTP Polling | WebSocket `/ws/v1/stream` |
| :--- | :--- | :--- | :--- |
| **Operator A** | `real:overview:<op_a_id>` | `200 OK` (receives ONLY `agent-A` events) | `subscribed` |
| **Operator A** | `real:overview:<op_b_id>` | `403 Forbidden` | `subscription_denied` |
| **Operator A** | `real:overview` (global) | `403 Forbidden` | `subscription_denied` |
| **Operator B** | `real:overview:<op_b_id>` | `200 OK` (receives ONLY `agent-B` events) | `subscribed` |
| **Operator B** | `real:overview:<op_a_id>` | `403 Forbidden` | `subscription_denied` |
| **Operator B** | `real:overview` (global) | `403 Forbidden` | `subscription_denied` |
| **Operator B** | `real:overview:not-a-uuid` | `403 Forbidden` | `subscription_denied` |
| **Demo Sandbox** | `real:overview` & `real:overview:<op_a_id>` | `403 Forbidden` | `subscription_denied` |
| **Admin** | `real:overview` (global) | `200 OK` (receives both `agent-A` & `agent-B`) | `subscribed` |

---

## 4. Full Regression Suite Results

| Verification Gate | Command / Scope | Result |
| :--- | :--- | :--- |
| Backend Lint | `ruff check app tests main.py alembic` | **PASS** (0 errors) |
| Backend Strict Typing | `mypy app main.py` | **PASS** (0 issues across 81 source files) |
| Database Migrations | `alembic current` | **PASS** (`0001_initial_schema (head)` — zero migrations) |
| Backend Full PG16 Suite | `pytest -q` (PostgreSQL 16.16 on `127.0.0.1:5434`) | **PASS** (**95/95 passed** in 46.92s, 0 failures) |
| Diagnostics & Security E2E | `tests/test_diagnostics_api_e2e.py` (14 tests) | **PASS** (14/14 passed) |
| Frontend TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| Frontend Vitest Suite | `npm test -- --run` (13 test files) | **PASS** (**52/52 passed** in 7.57s) |
| Frontend Production Build | `npm run build` (`tsc --noEmit && vite build`) | **PASS** (built in 24.01s) |
| Local Agent Regression | `ruff check` + `pytest -q` | **PASS** (**54/54 passed** in 7.25s, 0 lint errors) |

---

## 5. Files Modified for Final `M63-F02` Closure
- `backend/app/realtime/event_bus.py` — Added `real:overview:` prefix, restricted global `real:overview` to administrators, enforced strict UUID + owner check on `real:overview:<user_id>`.
- `backend/app/services/agent_service.py` — Published all 4 `AgentService` overview events to actor-scoped `real:overview:{owner_user_id}` plus admin-only `real:overview`.
- `frontend/src/hooks/use-realtime-polling.ts` — Subscribed operators to `real:overview:${session.user_id}`, admins to `real:overview`, and Demo Sandbox strictly to `anomalies:SIMULATED_ENGINE`.
- `backend/tests/test_diagnostics_api_e2e.py` — Added `test_m63_f02_real_overview_actor_isolation_http_and_websocket`.
- `docs/testing/MILESTONE_6_3_1_FINAL_SECURITY_CLOSURE_REPORT.md` — This report.
