# NetPhantom — Detection & Diagnostic Data Model
## Zero-Migration Reuse of PostgreSQL 16 Schema (`0001_initial_schema`)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-05` |
| **Database** | PostgreSQL 16 (`0001_initial_schema (head)`) |
| **ORM Models** | `backend/app/models/diagnostic.py`, `backend/app/models/enums.py` |
| **Schema Migration Required?** | **NO — 100% reuse of 5 existing diagnostic tables and 6 existing ENUMs** |
| **Date** | 2026-12-22 |

---

## 1. Zero-Migration Schema Audit

Every table, foreign key, PostgreSQL ENUM, `CHECK` constraint, and composite index required for Phase 6 is **already deployed** in `backend/alembic/versions/0001_initial_schema.py` and mapped in `backend/app/models/diagnostic.py`:

| Table | Purpose in Phase 6 | Provenance & Integrity Enforcement | Existing Indexes |
| :--- | :--- | :--- | :--- |
| **`anomalies`** | Persisted Layer 1 detections (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`) with `baseline_snapshot`, `observed_snapshot`, `feature_contributions` JSONB | `source_type` ENUM (`REAL_AGENT` / `SIMULATED_ENGINE`), FK to `monitoring_sessions` & `devices`, optional FK to `incidents` | `idx_anomalies_source_status_time (source_type, status, detected_at DESC)`, `idx_anomalies_incident (incident_id)` |
| **`incidents`** | Correlated Layer 2–3 diagnostic records with `root_cause_category`, `confidence_score`, `confidence_breakdown`, `hypotheses`, `blast_radius`, lifecycle timestamps | `CHECK (confidence_score BETWEEN 0 AND 1)`, `source_type` ENUM, FK to `monitoring_sessions` & `devices` | `idx_incidents_source_status_time (source_type, status, opened_at DESC)`, `idx_incidents_cause (source_type, root_cause_category)` |
| **`diagnostic_evidence`** | Atomic cited evidence items backing an `Incident` (`metric_id`, `metric_name`, `observed_value`, `baseline_value`, `deviation_sigma`, `weight`, `summary_text`) | `source_type` ENUM, FK `incident_id CASCADE`, FK `metric_id SET NULL` | `idx_evidence_incident (incident_id)` |
| **`ai_explanations`** | Layer 4 structured explanations (`GEMINI_GROUNDED` or `DETERMINISTIC_FALLBACK`) cached by `evidence_bundle_hash` | `source_type` ENUM, `generation_mode` ENUM, `explanation_type` ENUM, FK `incident_id CASCADE` | `idx_ai_explanations_incident (incident_id)` |
| **`chat_messages`** | Incident-scoped Q&A turns (`user` / `assistant`) with `cited_evidence_ids` JSONB and `generation_mode` | `CHECK (role IN ('user', 'assistant'))`, `source_type` ENUM, FK `session_id` & `incident_id CASCADE` | `idx_chat_scope_time (session_id, incident_id, created_at ASC)` |

---

## 2. JSONB Payload Contracts (Application-Validated via Pydantic v2)

### `anomalies.baseline_snapshot` / `observed_snapshot` / `feature_contributions`
```json
{
  "baseline_snapshot": { "sample_count": 48, "latency_avg_ms_median": 12.4, "latency_avg_ms_mad": 1.1, "packet_loss_pct_median": 0.0 },
  "observed_snapshot": { "latency_avg_ms": 148.2, "jitter_ms": 24.6, "packet_loss_pct": 18.5, "dns_rcode": "NOERROR" },
  "feature_contributions": { "packet_loss_pct": 14.2, "latency_avg_ms": 8.9, "jitter_ms": 5.4 }
}
```

### `incidents.confidence_breakdown`, `hypotheses`, and `blast_radius`
```json
{
  "confidence_breakdown": {
    "signal_strength": 0.88,
    "corroborating_checks": 0.80,
    "topology_consistency": 0.92,
    "sample_sufficiency": 1.00
  },
  "hypotheses": [
    {
      "category": "LINK_CONGESTION",
      "score": 0.87,
      "supporting_evidence_ids": ["..."],
      "counter_evidence_notes": []
    }
  ],
  "blast_radius": {
    "suspected_root_entity": "lk-rtr-core-gw-edge",
    "affected_node_keys": ["ws-01", "ws-02", "sw-access"],
    "affected_link_ids": ["lk-rtr-core-gw-edge"],
    "path_summary": ["ws-01 -> sw-access -> rtr-core -> gw-edge"]
  }
}
```

---

## 3. Event & Entity Lifecycle

```mermaid
stateDiagram-v2
    [*] --> TelemetryIngested: REAL_AGENT batch or SIMULATED_ENGINE tick
    TelemetryIngested --> AnomalyOPEN: Layer 1 trigger (confirmed >=2 samples or hard rule)
    AnomalyOPEN --> AnomalyUpdated: Deduplicated within cooldown (escalate severity/score)
    AnomalyOPEN --> IncidentOPEN: Correlated within session window (Layers 2-3 RCA)
    IncidentOPEN --> IncidentINVESTIGATING: Operator starts investigation / requests Layer 4 explanation
    IncidentINVESTIGATING --> IncidentRESOLVED: Operator marks RESOLVED (or fault recovers)
    IncidentOPEN --> IncidentDISMISSED: Operator marks DISMISSED (false positive)
    AnomalyOPEN --> AnomalyRESOLVED: >=3 consecutive healthy samples
```

---

## 4. Retention & Storage Bounds

- **Anomalies & Incidents:** Retained for `30 days` for `REAL_AGENT` sessions and `7 days` (or cascade-deleted on session/network deletion) for `SIMULATED_ENGINE` / Demo Sandbox sessions, pruned by the existing authenticated maintenance endpoint (`POST /api/v1/internal/tasks/prune`).
- **Chat Messages:** Capped at `50` messages per incident (`409` or rolling window) and strictly cascade-deleted with parent `incidents` / `monitoring_sessions`.
- **Provenance Cross-Table Guarantee:** Application repository (`diagnostic_repo.py`) enforces that `incident.source_type == session.source_type == anomaly.source_type == evidence.source_type == explanation.source_type` before every insert, reinforcing the existing PostgreSQL triggers/constraints verified in `test_database_schema.py`.
