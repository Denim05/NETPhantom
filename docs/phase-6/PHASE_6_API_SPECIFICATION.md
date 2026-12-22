# NetPhantom — Phase 6 API Specification
## `/api/v1/diagnostics/*` REST Contracts & Realtime Polling Events

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-06` |
| **Router Path** | `backend/app/api/v1/diagnostics.py` (mounted under `/api/v1/diagnostics`) |
| **Transport** | HTTPS REST + Cursor-Based HTTP Polling (`GET /api/v1/realtime/poll`) — Embarko-compatible |
| **Auth / RBAC** | HttpOnly JWT Session Cookie (`OPERATOR`, `ADMIN`, `DEMO_SANDBOX`) |
| **Date** | 2026-12-22 |

---

## 1. Endpoint Inventory

| Method | Path | Purpose | Allowed Roles & Ownership Rules |
| :---: | :--- | :--- | :--- |
| `POST` | `/api/v1/diagnostics/detect` | Run on-demand Layer 1 anomaly detection (including lazy `IsolationForest` when `N >= 20`) for a specific `session_id` | Authenticated actor owning `session_id` (`DEMO_SANDBOX` restricted to demo `SIMULATED_ENGINE` sessions only; `403` on real/operator sessions) |
| `GET` | `/api/v1/diagnostics/anomalies` | Paginated list of actor-scoped anomalies filtered by `source_type`, `session_id`, `device_id`, `severity`, `status`, `detector_method` | Actor-scoped (`DEMO_SANDBOX` forced to `source_type=SIMULATED_ENGINE` & demo sessions; `403` if requesting `REAL_AGENT`) |
| `GET` | `/api/v1/diagnostics/anomalies/{anomaly_id}` | Full anomaly detail including `baseline_snapshot`, `observed_snapshot`, and `feature_contributions` | Actor owning parent session (`403` cross-actor / cross-sandbox) |
| `POST` | `/api/v1/diagnostics/analyze` | Trigger Layers 2–3 NetworkX correlation + Deterministic RCA for a `session_id` (creates/updates correlated `Incident` + `DiagnosticEvidence`) | Actor owning `session_id` (rate-limited: `30 req/min` per actor) |
| `GET` | `/api/v1/diagnostics/incidents` | Paginated actor-scoped incidents filtered by `source_type`, `session_id`, `severity`, `status`, `root_cause_category`, `search` | Actor-scoped (strict `REAL_AGENT` vs `SIMULATED_ENGINE` isolation) |
| `GET` | `/api/v1/diagnostics/incidents/{incident_id}` | Full 5-tier investigation payload: incident verdict, `confidence_breakdown`, `hypotheses`, `blast_radius`, linked `anomalies`, cited `evidence`, and latest `ai_explanation` | Actor owning parent session (`403` cross-actor) |
| `PATCH` | `/api/v1/diagnostics/incidents/{incident_id}/status` | Transition incident workflow status (`OPEN`, `INVESTIGATING`, `RESOLVED`, `DISMISSED`) + audit log entry | `OPERATOR`/`ADMIN` owning session; `DEMO_SANDBOX` allowed ONLY on demo simulated incidents (`403` on any `REAL_AGENT` incident) |
| `POST` | `/api/v1/diagnostics/incidents/{incident_id}/explain` | Generate (or return cached by `evidence_bundle_hash`) Layer 4 explanation (`ROOT_CAUSE_SUMMARY` / `TROUBLESHOOTING_GUIDE` / `DIAGNOSTIC_REPORT`) via Gemini Flash or Deterministic Fallback | Actor owning parent session (rate-limited: `15 req/min` per actor; `5 req/min` for `DEMO_SANDBOX`) |
| `GET` | `/api/v1/diagnostics/incidents/{incident_id}/chat` | List chronological Q&A turns (`chat_messages`) for an incident | Actor owning parent session |
| `POST` | `/api/v1/diagnostics/incidents/{incident_id}/chat` | Ask an evidence-scoped follow-up question (`max 500 chars`); responds via grounded Gemini Flash or Deterministic Fallback with `cited_evidence_ids` | Actor owning parent session (rate-limited: `15 req/min` operator, `5 req/min` demo) |

---

## 2. Key Request / Response Contracts

### `POST /api/v1/diagnostics/analyze`
**Request:**
```json
{
  "session_id": "uuid",
  "run_ml_detection": true,
  "lookback_samples": 60
}
```
**Response (`200 OK`):**
```json
{
  "session_id": "uuid",
  "source_type": "SIMULATED_ENGINE",
  "anomalies_evaluated": 4,
  "incidents": [
    {
      "id": "uuid",
      "source_type": "SIMULATED_ENGINE",
      "title": "Suspected DNS Resolution Failure on dns-primary",
      "severity": "CRITICAL",
      "status": "OPEN",
      "root_cause_category": "DNS_RESOLUTION_FAILURE",
      "confidence_score": 0.892,
      "confidence_breakdown": {
        "signal_strength": 0.91,
        "corroborating_checks": 0.85,
        "topology_consistency": 0.90,
        "sample_sufficiency": 0.92
      },
      "evidence_count": 5,
      "opened_at": "2026-12-22T10:40:00Z"
    }
  ]
}
```

### `POST /api/v1/diagnostics/incidents/{incident_id}/explain`
**Request:**
```json
{
  "explanation_type": "ROOT_CAUSE_SUMMARY",
  "force_refresh": false
}
```
**Response (`200 OK`):**
```json
{
  "id": "uuid",
  "incident_id": "uuid",
  "source_type": "SIMULATED_ENGINE",
  "generation_mode": "DETERMINISTIC_FALLBACK",
  "model_name": null,
  "explanation_type": "ROOT_CAUSE_SUMMARY",
  "evidence_bundle_hash": "sha256-hex",
  "structured_output": {
    "executive_summary": "...",
    "technical_explanation": "...",
    "cited_evidence_ids": ["uuid"],
    "troubleshooting_steps": ["..."],
    "limitations_and_caveats": ["..."]
  },
  "markdown_body": "...",
  "troubleshooting_steps": ["..."],
  "latency_ms": 4,
  "cached": false,
  "created_at": "2026-12-22T10:40:02Z"
}
```

---

## 3. Realtime Polling Event Envelopes (Strictly Blind — Zero Fault Truth)

Published to existing `RealtimeEventBus` and consumed via `GET /api/v1/realtime/poll?cursor=<n>`:
- `anomaly.detected` — `{ anomaly_id, session_id, device_id, severity, detector_method, anomaly_type, detected_at }`
- `incident.opened` / `incident.updated` — `{ incident_id, session_id, severity, status, root_cause_category, confidence_score }`
- `diagnosis.completed` — `{ incident_id, explanation_id, generation_mode, explanation_type }`

All envelopes carry mandatory `source_type` (`REAL_AGENT` or `SIMULATED_ENGINE`) and **never** include `fault_id`, `fault_type`, or raw API secrets.
