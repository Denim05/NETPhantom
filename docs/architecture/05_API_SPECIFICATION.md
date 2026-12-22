# NetPhantom — Versioned REST API Specification (`/api/v1`)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-05` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **API Version** | `v1` (OpenAPI 3.1 generated via FastAPI + Pydantic v2) |
| **Base Path** | `/api/v1` (Health probes at `/health/live`, `/health/ready`) |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-001`–`FR-033`, `LM-008`–`LM-013`, `SIM-005`–`SIM-012`, `AI-001`–`AI-014`, `SEC-002`, `SEC-006` |

---

## 1. API Conventions

- **Content-Type**: `application/json` (with optional `Content-Encoding: gzip` accepted on agent telemetry push).
- **Provenance Rule (`FR-001`)**: Every telemetry, device, anomaly, incident, analytics, and report response explicitly includes `"source_type": "REAL_AGENT" | "SIMULATED_ENGINE"`. Endpoints aggregating across entities require an explicit `source_type` filter or return separated `real` and `simulated` objects—never merged arrays without labels.
- **Actor Auth Tags**:
  - `[Public]` — No auth required.
  - `[Operator]` — Valid `operator` or `admin` JWT session (`DEC-003`).
  - `[Operator | Demo]` — Operator JWT OR Demo Sandbox JWT (Demo restricted strictly to `SIMULATED_ENGINE` / sandbox-owned resources).
  - `[Agent]` — Scoped Agent Bearer Token (`Authorization: Bearer np_agt_...`) matching `{agent_id}`.
  - `[Cron]` — Internal scheduled task Bearer Token (`Authorization: Bearer $CRON_SECRET`).
- **Standard Error Envelope (`NFR-013`)**: All `4xx`/`5xx` errors return `{ "error": { "code", "message", "details", "request_id", "timestamp" } }`.

---

## 2. Authentication & Demo Sandbox (`/api/v1/auth`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | `[Public]` | Authenticate operator with email/password (Argon2id); sets `HttpOnly; Secure; SameSite=Lax` cookie + returns session profile. |
| `POST` | `/api/v1/auth/logout` | `[Operator \| Demo]` | Clear session cookie and log audit event. |
| `POST` | `/api/v1/auth/demo-session` | `[Public]` | Issue 60-minute scoped `demo_viewer` sandbox session for Embarko judges (`DEC-003`). Zero access to real agents/settings. |
| `GET` | `/api/v1/auth/me` | `[Operator \| Demo]` | Return active user/demo profile, role, and permitted scopes. |

**Example — `POST /api/v1/auth/demo-session` (200 OK)**:
```json
{
  "session_mode": "DEMO_SANDBOX",
  "role": "demo_viewer",
  "expires_at": "2026-12-21T16:30:00Z",
  "permissions": {
    "can_access_real_agents": false,
    "can_run_simulations": true,
    "can_use_phantom_ai": true,
    "can_modify_settings": false
  }
}
```

---

## 3. Agent Enrollment, Heartbeat & Real Metrics Ingestion (`/api/v1/agents`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/agents/enroll` | `[Operator]` | Register a new local Windows agent; returns **one-time raw Bearer token** + copyable CLI instructions (`FR-011`, `SEC-002`). |
| `GET` | `/api/v1/agents` | `[Operator]` | List all enrolled local agents, live status (`ONLINE`/`OFFLINE`), capabilities, and probe configs. |
| `POST` | `/api/v1/agents/{agent_id}/revoke` | `[Operator]` | Immediately revoke agent token (`revoked_at = now()`); subsequent agent pushes get `401`. |
| `PATCH` | `/api/v1/agents/{agent_id}/config` | `[Operator]` | Update validated probe targets and interval (`2s–60s`) (`FR-008`, `SEC-008`). |
| `POST` | `/api/v1/agents/{agent_id}/commands` | `[Operator]` | Enqueue strictly allowlisted read-only check (`PING_BURST`, `DNS_CHECK`, `GATEWAY_CHECK`) (`FR-009`, `LM-013`). |
| `POST` | `/api/v1/agents/{agent_id}/heartbeat` | `[Agent]` | Update liveness, OS metadata, capabilities, buffer backlog; returns latest `probe_config` + pending allowlisted commands (`LM-012`). |
| `POST` | `/api/v1/agents/{agent_id}/telemetry` | `[Agent]` | Ingest 1–200 real telemetry records with `batch_id` idempotency (`LM-008`, `LM-009`, `NFR-011`). |
| `POST` | `/api/v1/agents/{agent_id}/commands/{cmd_id}/result` | `[Agent]` | Upload structured result of an executed allowlisted read-only diagnostic check. |

**Example — `POST /api/v1/agents/enroll` Request**:
```json
{
  "agent_name": "DevLaptop-Win11",
  "probe_config": {
    "interval_seconds": 5,
    "ping_targets": ["1.1.1.1", "8.8.8.8"],
    "dns_domains": ["example.com", "google.com"],
    "reference_dns": "1.1.1.1",
    "probes_per_cycle": 5
  }
}
```

**Example — `POST /api/v1/agents/enroll` Response (201 Created)**:
```json
{
  "agent_id": "2c8d3e41-72b0-42a2-99e1-3b27e91f1a01",
  "agent_name": "DevLaptop-Win11",
  "status": "PENDING",
  "token_prefix": "np_agt_9f2a1c",
  "one_time_token": "np_agt_9f2a1c8e7b3d4f0a19c5d6e2f8a4b7c1d9e0f2a3b4c5d6e7",
  "warning": "Store this token locally in your agent environment. It will not be shown again."
}
```

**Example — `POST /api/v1/agents/{agent_id}/telemetry` Request**:
```json
{
  "batch_id": "d8f0c3a4-8b2f-4e11-94da-02d56bf94e10",
  "source_type": "REAL_AGENT",
  "records": [
    {
      "sequence_no": 1,
      "recorded_at": "2026-12-21T15:25:05Z",
      "latency_avg_ms": 18.4,
      "latency_p95_ms": 24.1,
      "jitter_ms": 2.3,
      "packet_loss_pct": 0.0,
      "gateway_rtt_ms": 1.9,
      "gateway_loss_pct": 0.0,
      "dns_rtt_ms": 14.2,
      "dns_rcode": "NOERROR",
      "dns_resolver": "192.168.1.1",
      "internet_reachable": true,
      "throughput_rx_kbps": 1420.5,
      "throughput_tx_kbps": 310.2,
      "interface_errors": 0,
      "connection_failures": 0,
      "probe_details": {
        "active_interface": "Wi-Fi",
        "link_speed_mbps": 866,
        "dns_domain": "example.com",
        "reference_dns_rtt_ms": 11.8,
        "reference_dns_rcode": "NOERROR",
        "probe_method": "windows_ping_fallback"
      }
    }
  ]
}
```

**Response (202 Accepted)**:
```json
{
  "batch_id": "d8f0c3a4-8b2f-4e11-94da-02d56bf94e10",
  "accepted_count": 1,
  "deduplicated_count": 0,
  "anomalies_triggered": 0
}
```

---

## 4. Device Management & Telemetry Queries (`/api/v1/devices`, `/api/v1/telemetry`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/devices?source_type=...` | `[Operator \| Demo]` | Segmented device inventory (`Demo` restricted to `SIMULATED_ENGINE` only) (`FR-010`). |
| `GET` | `/api/v1/devices/{device_id}` | `[Operator \| Demo]` | Detailed device metadata, interfaces, capability flags, uptime summary (`FR-012`). |
| `GET` | `/api/v1/telemetry/overview` | `[Operator \| Demo]` | Returns cleanly separated `{ "real": {...}, "simulated": {...} }` KPI blocks (`FR-004`). For Demo or offline agent, `real.status = "NO_ACTIVE_AGENT"` (`FR-002`, `DEC-006`). |
| `GET` | `/api/v1/telemetry/series` | `[Operator \| Demo]` | Query time-series metrics filtered by mandatory `source_type`, `device_id`/`session_id`, and `window=15m\|1h\|6h\|24h\|7d` (`FR-006`, `FR-007`). |
| `GET` | `/api/v1/telemetry/trace/{device_id}` | `[Operator \| Demo]` | Assemble **PhantomTrace** hop-by-hop connectivity breakdown + DNS resolver comparison + opt-in packet metadata notice (`FR-017`–`FR-019`). |

---

## 5. Simulation Management & Fault Injection (`/api/v1/simulations`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/simulations/networks` | `[Operator \| Demo]` | Paginated list (`limit`, `offset`) of the 5 curated benchmark presets + actor-owned custom topologies (`FR-014`). |
| `POST` | `/api/v1/simulations/networks` | `[Operator \| Demo]` | Validate and create a custom topology (nodes <= 50, links <= 100) with 1:1 `SIMULATED_ENGINE` device sync (`FR-013`, `SIM-010`). |
| `GET` | `/api/v1/simulations/networks/{network_id}` | `[Operator \| Demo]` | Retrieve full topology nodes (with stable `device_id`), links, and canvas viewport. |
| `PUT` | `/api/v1/simulations/networks/{network_id}` | `[Operator \| Demo]` | Update custom topology nodes/links preserving stable node & 1:1 device IDs (presets are read-only; returns `403`). |
| `DELETE` | `/api/v1/simulations/networks/{network_id}` | `[Operator \| Demo]` | Delete an actor-owned custom topology (presets are read-only; returns `403`). |
| `POST` | `/api/v1/simulations/networks/{network_id}/clone` | `[Operator \| Demo]` | Clone a preset or topology into an independent customizable copy with dedicated 1:1 devices. |
| `GET` | `/api/v1/simulations/sessions` | `[Operator \| Demo]` | Paginated list of actor-owned `SIMULATED_ENGINE` monitoring sessions (`limit`, `offset`). |
| `POST` | `/api/v1/simulations/sessions` | `[Operator \| Demo]` | Start a new deterministic `MonitoringSession` (`source_type=SIMULATED_ENGINE`, `prng_seed`, initial tick 1 persisted) (`SIM-004`, `SIM-009`). |
| `GET` | `/api/v1/simulations/sessions/{session_id}` | `[Operator \| Demo]` | Fetch live blind simulation state (triggers bounded `step_to_now()` <= 10 ticks or 15-min idle auto-pause), node/link observable metrics, and `active_fault_count` only (ADR-012 blind). |
| `GET` | `/api/v1/simulations/sessions/{session_id}/telemetry` | `[Operator \| Demo]` | Paginated observable `network_metrics` time-series (`SIMULATED_ENGINE` only, optional `device_id` filter) with zero fault metadata (ADR-012). |
| `POST` | `/api/v1/simulations/sessions/{session_id}/control` | `[Operator \| Demo]` | Idempotent lifecycle action: `START`, `PAUSE`, `RESUME`, `STEP`, `STOP`, `RESET`, or update `speed_multiplier` (`0.5`–`5.0`) (`SIM-009`). |
| `POST` | `/api/v1/simulations/sessions/{session_id}/faults` | `[Operator \| Demo]` | Inject one of the 5 faults onto a target node or link (`FR-015`, `SIM-005`). Returns an opaque `fault_handle_id` receipt (zero `fault_type` echo). |
| `DELETE` | `/api/v1/simulations/sessions/{session_id}/faults/{fault_handle_id}` | `[Operator \| Demo]` | Clear an active injected fault by opaque handle and observe recovery on subsequent ticks (`FR-015`). |

**Example — `POST /api/v1/simulations/sessions/{session_id}/faults` Request**:
```json
{
  "target_link_id": "7a4f1b20-1c82-4e11-889c-55fa21c031ab",
  "fault_type": "LINK_CONGESTION",
  "parameters": {
    "traffic_load_multiplier": 1.35,
    "queue_buffer_ms": 180
  }
}
```

**Response (201 Created — ADR-012 Opaque Receipt)**:
```json
{
  "fault_handle_id": "e19a4f0c-912d-441b-91cd-221a8e41f009",
  "session_id": "6f3e21b0-7e12-4099-a001-1c881a0290aa",
  "source_type": "SIMULATED_ENGINE",
  "injected_at_tick": 26,
  "is_active": true
}
```

---

## 6. Anomalies, PhantomAI Diagnostics & Incident History (`/api/v1/anomalies`, `/api/v1/diagnostics`, `/api/v1/incidents`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/anomalies` | `[Operator \| Demo]` | Filterable anomaly queue (`source_type`, `severity`, `status`, `session_id`) (`FR-020`). |
| `GET` | `/api/v1/anomalies/{anomaly_id}` | `[Operator \| Demo]` | Feature-level explainability breakdown (baseline vs. observed, Isolation Forest score) (`FR-021`). |
| `PATCH` | `/api/v1/anomalies/{anomaly_id}` | `[Operator \| Demo]` | Update anomaly status (`INVESTIGATING`, `RESOLVED`, `DISMISSED`). |
| `POST` | `/api/v1/diagnostics/investigate` | `[Operator \| Demo]` | Execute the 4-layer PhantomAI pipeline (L1–L3 deterministic + L4 Gemini with automatic fallback) for a `session_id` / `anomaly_id` (`FR-023`, `AI-001`–`AI-008`). |
| `GET` | `/api/v1/incidents` | `[Operator \| Demo]` | Searchable, paginated **Diagnostic History** filtered by `source_type`, `severity`, `root_cause_category`, `status`, `from`, `to` (`FR-026`). |
| `GET` | `/api/v1/incidents/{incident_id}` | `[Operator \| Demo]` | Full incident details, `diagnostic_evidence` citations, NetworkX `blast_radius`, `confidence_breakdown`, and `ai_explanations` (`FR-023`). |
| `GET` | `/api/v1/incidents/compare?left_id=...&right_id=...` | `[Operator \| Demo]` | Side-by-side timeline & peak-metric comparison of two historical incidents (`FR-027`). |
| `POST` | `/api/v1/diagnostics/chat` | `[Operator \| Demo]` | Scoped conversational PhantomAI assistant grounded strictly in `incident_id`/`session_id` evidence bundle (`FR-024`, `AI-010`, `SEC-009`). |

**Example — `POST /api/v1/diagnostics/investigate` Response (200 OK)**:
```json
{
  "incident_id": "c4a9120e-3f41-4e7b-889d-7e91f10b4c21",
  "source_type": "SIMULATED_ENGINE",
  "generation_mode": "GEMINI_GROUNDED",
  "root_cause_category": "LINK_CONGESTION",
  "confidence_score": 0.912,
  "confidence_breakdown": {
    "signal_strength": 0.94,
    "corroborating_checks": 0.90,
    "topology_consistency": 0.95,
    "sample_sufficiency": 0.85
  },
  "blast_radius": {
    "suspected_root_entity": "rtr-core-1 -> srv-app-1",
    "affected_node_keys": ["ep-workstation-1", "ep-workstation-2", "srv-app-1"]
  },
  "evidence": [
    {
      "id": "81c2b9a1-...",
      "metric_name": "link_utilization_pct",
      "observed_value": "98.4%",
      "baseline_value": "41.2%",
      "deviation_sigma": 6.4,
      "summary_text": "Shared core link utilization reached 98.4% coinciding with +176 ms queueing latency across 2 downstream endpoints."
    }
  ],
  "narrative_summary": "Correlated telemetry across ep-workstation-1 and ep-workstation-2 indicates saturation on the shared core router uplink (98.4% utilization vs. 41.2% baseline)...",
  "troubleshooting_steps": [
    "Inspect traffic flows traversing rtr-core-1 to identify bandwidth-heavy endpoints.",
    "Verify QoS/bandwidth allocation on the congested uplink interface.",
    "Note: NetPhantom is read-only and does not alter router or host configurations automatically."
  ]
}
```

---

## 7. Analytics, Reports, Settings, Polling & Internal Tasks

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/analytics/summary?source_type=...&window=...` | `[Operator \| Demo]` | Segmented p50/p95/p99 latency distributions, packet loss & DNS failure trends, incident counts by category, MTTR (`FR-028`). |
| `POST` | `/api/v1/reports/incidents/{incident_id}` | `[Operator \| Demo]` | Generate/export structured report (`format=json\|markdown`) with full evidence citations (`FR-029`, `AI-012`). |
| `GET` | `/api/v1/settings/system` | `[Operator \| Demo]` | Non-sensitive health summary: DB status, Gemini state (`CONFIGURED \| FALLBACK_MODE`), transport mode, retention policy, read-only packet-capture policy (`FR-030`). |
| `PATCH` | `/api/v1/settings/preferences` | `[Operator]` | Persist operator UI preferences (timezone, density, reduced motion, sensitivity defaults) (`FR-031`, `FR-022`). |
| `GET` | `/api/v1/audit-logs` | `[Operator (admin)]` | Paginated immutable security audit trail (`SEC-014`). |
| `GET` | `/api/v1/realtime/poll?source_type=...&cursor=...` | `[Operator \| Demo]` | Cursor-based delta endpoint powering automatic HTTP polling fallback (`DEC-002`, `NFR-012`). |
| `GET` | `/api/v1/internal/tasks/maintenance` | `[Cron]` | `CRON_SECRET`-authenticated route executed by Embarko `schedules` (`embarko.json`) for data retention pruning & stale agent/simulation cleanup (`NFR-009`). |
