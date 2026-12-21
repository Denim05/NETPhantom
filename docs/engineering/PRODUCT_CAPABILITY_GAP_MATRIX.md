# NetPhantom — Product Capability Gap Matrix

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ENG-CAPABILITY-MATRIX` |
| **Audited Baseline Commit** | `339c63d` (`main`) |

---

## 10-Domain Product Capability Assessment

| # | Capability Domain | Classification | Current Code Evidence | Missing / Deferred Functionality | Priority | Target Phase / Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Network Asset Intelligence** | IMPLEMENTED BUT INCOMPLETE | `devices` table, `DeviceCenterPage.tsx`, `hardware-registry.ts` (10 cohesive 3D models) | Enrolled real hosts register automatically; virtual node inventory & device-type 3D inspector rollout await Stage 7 & Phase 5 | P1 | Stage 7 connects `resolveAssetForDeviceType()` in Device Center; Phase 5 populates simulated nodes |
| 2 | **Device & Interface Inventory** | IMPLEMENTED AND VERIFIED (Agent) / IMPLEMENTED BUT INCOMPLETE (UI) | `agent/metrics/collector.py` collects per-NIC rates/status/errors; `GET /api/v1/devices` lists devices | Per-interface breakdown table (all NICs, MTU, link speed, rx/tx deltas) is captured in agent snapshots but only primary interface is surfaced in Local Monitor UI | P2 | Surface structured per-NIC table in Device Center / Local Monitor detail drawer |
| 3 | **Incident & Investigation Lifecycle** | DEFERRED TO A FUTURE PHASE | DB tables `anomalies`, `incidents`, `diagnostic_evidence`, `ai_explanations` exist (`0001_initial_schema.py`); UI shells in `PhantomDetectPage.tsx` & `PhantomAIPage.tsx` | ML anomaly detection (`IsolationForest`), NetworkX correlation, deterministic RCA, and Gemini L4 narrative endpoints | P1 (Phase 6) | Phase 6 delivers `/api/v1/anomalies`, `/api/v1/diagnostics/investigate`, and `/api/v1/incidents` with deterministic fallback |
| 4 | **Intelligent Alert Management** | IMPLEMENTED BUT INCOMPLETE | `AppShell.tsx` notification center + `use-realtime-polling.ts` event stream + `UserPreferences.notification_min_severity` | Alert threshold rules, acknowledgment workflow, and anomaly-triggered notifications await Phase 6 | P2 | Phase 6 wires real anomaly events into notification center filtered by `notification_min_severity` |
| 5 | **Diagnostic Reporting & Exports** | DEFERRED TO A FUTURE PHASE | Print stylesheet (`UX-DEC-03`), `AnalyticsReportsPage.tsx` shell, `backend/app/reports/__init__.py` | `POST /api/v1/reports/incidents/{id}` JSON/Markdown export & incident comparison | P2 (Phase 7) | Phase 7 implements evidence-cited JSON & Markdown incident reports |
| 6 | **Operational Observability** | IMPLEMENTED AND VERIFIED | `/health/live`, `/health/ready`, `memory_monitor.py`, `/internal/tasks/maintenance`, JSON request logs with `X-Request-ID` | Prometheus/OpenTelemetry exporter not present (not required for Embarko single-process baseline) | P2 | Add optional structured runtime metrics summary on admin Settings panel |
| 7 | **Security & Session Management** | IMPLEMENTED AND VERIFIED (Core) / IMPLEMENTED BUT INCOMPLETE (Enterprise) | Argon2id (`19 MiB` OWASP), HttpOnly JWT cookies, SHA-256 agent tokens, `audit_logs`, Demo Sandbox 403 isolation, TLS verification | Refresh-token rotation, active session revocation table, and optional TOTP MFA for admin accounts | P1 (Phase 8) | Phase 8 adds server-side session revocation & security pen-test suite |
| 8 | **Backup & Disaster Recovery** | DOCUMENTED BUT NOT IMPLEMENTED | PostgreSQL 16 Docker volume (`netphantom_pgdata`) | Automated backup schedule, retention verification, and tested restore script | P1 (Phase 8/9) | Phase 8/9 includes tested `pg_dump` / restore verification runbook |
| 9 | **API Integrations & Webhooks** | NOT IMPLEMENTED | REST `/api/v1/*` OpenAPI schema + agent allowlisted commands table (`agent_commands`) | Outbound incident webhooks (Slack/PagerDuty/generic signed HMAC) and agent on-demand `PING_BURST`/`DNS_CHECK` command polling | P3 (Post-v1 / Phase 7+) | Optional P3 stretch after core Phases 5–8 |
| 10 | **Advanced Analytics** | DEFERRED TO A FUTURE PHASE | `GET /api/v1/telemetry/series` provides raw bounded time-series; `AnalyticsReportsPage.tsx` shell | Percentile aggregations (p50/p95/p99), DNS failure rate trends, and MTTR analytics (`/api/v1/analytics/summary`) | P2 (Phase 7) | Phase 7 delivers PostgreSQL percentile queries and segmented real/simulated analytics charts |
