# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 05 — Data Flow, Verified API Contracts & Backend Boundary Specification

- **Document ID:** `NP-M643-05`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Backend Modification Policy (`ADR-039`, `ADR-047` — APPROVED):** **ZERO** backend code changes, **ZERO** new endpoints, **ZERO** PostgreSQL schema/migration changes in Milestone 6.4.3. Every field below has been verified directly against `backend/app/api/v1/diagnostics.py`, `backend/app/schemas/diagnostic.py`, `backend/app/ai_engine/detector.py`, `backend/app/services/intelligence_service.py`, `frontend/src/lib/api-client.ts`, and `frontend/src/lib/types.ts`.

---

## 1. End-to-End Detection & Persistence Data Flow

```mermaid
flowchart LR
    subgraph Ingest["Observable Telemetry Sources (Strictly Disjoint)"]
        Real["Windows Local Agent\n(REAL_AGENT · HTTPS)"]
        Sim["PhantomSim Engine\n(SIMULATED_ENGINE · Deterministic)"]
    end

    subgraph Engine["Backend Layer 1: PhantomDetectEngine (Pure Python, ADR-012 Blind)"]
        Fresh["Freshness Guard\n(<=300s staleness, <=120s future skew)"]
        TierA["Tier A: RULE_THRESHOLD\n(N >= 1 · Hard Failures)"]
        TierB["Tier B: ZSCORE_FALLBACK\n(N >= 8 · Median + MAD, 2-hit confirm)"]
        TierC["Tier C: ISOLATION_FOREST\n(N >= 20 · Optional Lazy sklearn, Semaphore(1))"]
        Dedup["Dedup & Escalation\n(60s/10-sample engine · 300s DB cooldown\nSeverity escalation re-emits)"]
        Recov["Auto-Recovery\n(3 consecutive healthy samples -> RESOLVED)"]
    end

    subgraph PG["PostgreSQL 16 (0001_initial_schema)"]
        TblAnom["anomalies\n(source_type, session_id, device_id,\nseverity, status, detector_method,\nanomaly_score, snapshots, contributions)"]
        TblMet["network_metrics"]
        TblInc["incidents + diagnostic_evidence"]
    end

    subgraph UI["Frontend: PhantomDetect Signal Telemetry Chamber (/detect)"]
        QList["TanStack Query: listAnomalies\n(Server Filter + Pagination)"]
        QDet["On-Demand: getAnomalyDetail\n(Fires ONLY on Explicit Selection)"]
        QSer["Read-Only: getTelemetrySeries\n(Per-Provenance Signal Ribbon & Chart)"]
        QDev["Read-Only: listDevices / getSimNetwork\n(Hardware Profiles & Static Links)"]
        VM["detect-view-model.ts\n(Disjoint Real/Sim Hemispheres · ADR-012 Guard)"]
        Scene["Lazy AnomalySignalScene + DetectSpatialHud"]
    end

    Real --> Fresh
    Sim --> Fresh
    Fresh --> TierA & TierB & TierC --> Dedup --> TblAnom
    Dedup --> Recov --> TblAnom
    Real & Sim --> TblMet
    TblAnom --> TblInc

    TblAnom --> QList & QDet
    TblMet --> QSer
    TblInc -. "On-Demand Preview" .-> QDet
    QList & QDet & QSer & QDev --> VM --> Scene
```

---

## 2. Verified Committed API Contract Mapping

Every endpoint, method, parameter, and response field below is verified in `frontend/src/lib/api-client.ts` and `frontend/src/lib/types.ts`:

| Endpoint & `api.*` Method | Trigger Condition | Exact Verified Parameters | Exact Verified Response Fields Used | Demo Sandbox Behavior |
| :--- | :--- | :--- | :--- | :--- |
| **`GET /api/v1/diagnostics/anomalies`** (`api.listAnomalies`) | Route mount, filter/page change, manual Refresh, `15_000 ms` active refetch, or realtime `["diagnostics"]` invalidation | `source_type?`, `session_id?`, `device_id?`, `severity?`, `status?`, `detector_method?`, `limit` (`1..100`), `offset` (`>= 0`) | `AnomalyListResponse`: `items[]` (`id`, `source_type`, `session_id`, `device_id`, `device_label`, `incident_id`, `anomaly_type`, `severity`, `status`, `detector_method`, `anomaly_score`, `detected_at`), `total`, `limit`, `offset` | Hard-locked `source_type: "SIMULATED_ENGINE"`. Never queries `REAL_AGENT`. |
| **`GET /api/v1/diagnostics/anomalies/{id}`** (`api.getAnomalyDetail`) | **On-Demand ONLY** when `selection.kind === "anomaly"` | Path `anomalyId: string` | `AnomalyDetailResponse`: extends summary + `baseline_snapshot` (`sample_count`, `cold_start_active`, `medians`, `mads`), `observed_snapshot`, `feature_contributions` (signed `σ` z-scores) | Scoped to actor's Demo Sandbox sessions (`403` on non-demo). |
| **`POST /api/v1/diagnostics/detect`** (`api.runDetection`) | **Explicit user click ONLY** on `"Run Detection Scan"` when an accessible `session_id` exists | `{ session_id, enable_ml?: boolean, lookback_samples?: 1..240 }` | `DetectRunResponse`: `samples_evaluated`, `anomalies_created`, `anomalies_updated`, `anomalies_resolved`, `detector_methods_used`, `sklearn_available`, `elapsed_ms`, `anomalies` | Allowed for Demo Sandbox's own simulated session only (`30/60s` rate limit). |
| **`POST /api/v1/diagnostics/analyze`** (`api.runAnalysis`) | **Explicit user click ONLY** on `"Investigate"` / `"Correlate & Investigate"` when `row.incident_id === null` | `{ session_id, run_detection_first: false }` | `AnalyzeRunResponse`: `session_id`, `source_type`, `anomalies_evaluated`, `incident` (`IncidentDetailResponse \| null`) | Allowed for Demo Sandbox's own simulated session (`30/60s` rate limit). |
| **`GET /api/v1/diagnostics/incidents/{id}`** (`api.getIncidentDetail`) | **On-Demand ONLY** when user clicks `"Load Correlated Evidence"` inside Inspector for an anomaly with `incident_id !== null` | Path `incidentId: string` | `IncidentDetailResponse`: `id`, `title`, `severity`, `status`, `root_cause_category`, `confidence_score`, `is_calibrated_probability: false`, `confidence_breakdown`, `evidence[]`, `blast_radius`, `anomalies[]` | Scoped strictly to actor's Demo Sandbox sessions. |
| **`GET /api/v1/telemetry/series`** (`api.getTelemetrySeries`) | Route mount & `timeWindow` change (separate queries per active provenance; `staleTime: 10_000`) | `source_type` (`REAL_AGENT` or `SIMULATED_ENGINE`), `window` (`15m\|1h\|6h\|24h\|7d`), `device_id?`, `agent_id?`, `limit: 120` | `TelemetrySeriesResponse` envelope (`source_type`, `window`, `device_id`, `agent_id`, `limit`, `total`, `generated_at`) + `items: TelemetrySeriesPoint[]` (`id`, `source_type`, `session_id`, `device_id`, `recorded_at`, `latency_avg_ms`, `latency_p95_ms`, `jitter_ms`, `packet_loss_pct`, `gateway_rtt_ms`, `gateway_loss_pct`, `dns_rtt_ms`, `dns_rcode`, `dns_resolver`, `internet_reachable`, `throughput_rx_kbps`, `throughput_tx_kbps`, `interface_errors`, `link_utilization_pct`, `connection_failures`, `probe_details`) — verified in `backend/app/schemas/telemetry.py` & `frontend/src/lib/types.ts` | **ONLY `source_type: "SIMULATED_ENGINE"` query enabled!** `REAL_AGENT` query has `enabled: !isDemo && canAccessReal` (backend returns `403` for Demo Sandbox). |
| **`GET /api/v1/devices`** (`api.listDevices`) | Route mount (separate per active provenance; `staleTime: 30_000`) | `source_type: "REAL_AGENT" \| "SIMULATED_ENGINE"` | `DeviceListResponse`: `items[]` (`id`, `source_type`, `name`, `device_type`, `primary_ip`, `status`, `metadata`, `last_seen_at`) | **ONLY `source_type: "SIMULATED_ENGINE"` query enabled!** |
| **`GET /api/v1/simulations/sessions`** (`api.listSimSessions`) | Route mount & after Demo/Operator simulation changes (`staleTime: 15_000`) to resolve valid accessible `SIMULATED_ENGINE` sessions for scan/filter selection. **Read-only list — NEVER calls `getSimSessionState()` on passive mount!** | `limit?: 20`, `offset?: 0` | `SessionListResponse`: `items[]` (`session_id`, `network_id`, `source_type: "SIMULATED_ENGINE"`, `status`, `current_tick`, `is_demo_sandbox`, `started_at`, `last_activity_at`, `ended_at`) | Returns ONLY actor's own Demo Sandbox sessions (`is_demo_sandbox: true`, `source_type: "SIMULATED_ENGINE"`). |
| **`GET /api/v1/simulations/networks`** & **`GET /api/v1/simulations/networks/{id}`** (`api.listSimNetworks`, `api.getSimNetwork`) | Read-only static topology for `SIMULATED_ENGINE` neighbor conduits (`staleTime: 60_000`). **NEVER invokes `getSimSessionState()` on passive mount!** | Network `id` from active simulated session/list | `NetworkDetailResponse`: `nodes[]` (`id`, `device_id`, `node_key`, `label`, `hardware_profile`, `is_gateway`), `links[]` (`link_key`, `source_node_key`, `target_node_key`) | Allowed (read-only). |
| **`GET /api/v1/agents`** (`api.listAgents`) | **Operator/Admin ONLY** (`enabled: canAccessReal && !isDemo`) | None | `AgentListResponse`: `items[]` (`agent_id`, `device_id`, `agent_name`, `status`, `last_heartbeat_at`) | **STRICTLY DISABLED (`0` HTTP requests in Demo Sandbox).** |

---

## 3. Verified Anomaly Lifecycle, Escalation & Recovery Rules

Grounded directly in `backend/app/ai_engine/detector.py` and `backend/app/repositories/diagnostic_repo.py`:

| Lifecycle Phase | Exact Backend Behaviour | PhantomDetect 3D & UI Reflection |
| :--- | :--- | :--- |
| **1. Cold-Start Warm-Up** | Tier A (`RULE_THRESHOLD`) fires immediately at `N >= 1`. Tier B (`ZSCORE_FALLBACK`) requires `N >= 8` healthy samples + `2` consecutive hits (`PERSISTENCE_CONFIRMATION_HITS = 2`; `3` hits for `HOST_RESOURCE_EXHAUSTION`). Tier C (`ISOLATION_FOREST`) requires `N >= 20` healthy samples (`COLD_START_MIN_SAMPLES = 20`) + `sklearn` availability. | Top bar displays permanent `Cold-Start Guard: N >= 20` pill. When an anomaly detail is inspected, displays exact `baseline_snapshot.sample_count` and `"Warm-up active"` vs. `"Baseline established"` from `baseline_snapshot.cold_start_active`. |
| **2. Trigger & Deduplication** | Engine suppresses duplicate emissions within `60s` and `10` samples unless severity escalates. Repository `upsert_anomaly()` deduplicates active (`OPEN`/`INVESTIGATING`) rows matching `(source_type, session_id, device_id, anomaly_type)` within `300s` (`cooldown_seconds=300`), updating `anomaly_score = max(...)`, `observed_snapshot`, `feature_contributions`, and `detected_at`. | Existing 3D pillar updates height and `detected_at` smoothly in-place without duplicating pillars or jittering angular slot positions. |
| **3. Severity Escalation** | If new `severity` rank exceeds existing (`LOW < MEDIUM < HIGH < CRITICAL`), `upsert_anomaly()` escalates `existing.severity` and emits a fresh `anomaly.detected` event. | Device node migrates radially inward to the higher-severity ring (e.g., `R = 3.85u` → `R = 1.25u`), pillar shifts color/height, and `DiagnosticSignalOverlay` activates suspected-root/severity halo. |
| **4. Auto-Recovery (`RESOLVED`)** | After `3` consecutive healthy samples (`RECOVERY_HEALTHY_STREAK = 3`), engine emits `resolved_anomaly_keys` and `resolve_recovered_anomalies()` transitions matching `OPEN` rows to `RESOLVED`. | Pillar collapses to a recessed translucent `0.18u` floor ring and moves to Outer Baseline Horizon (`R = 5.25u`) if no other active anomalies exist on that device. |
| **5. Correlated Incident Link** | `IntelligenceService` auto-correlates triggered anomalies (or on explicit `POST /api/v1/diagnostics/analyze`) into a Layer 3 `Incident` (`anomaly.incident_id` populated). | Selecting an anomaly with `incident_id !== null` renders an elevated glass Correlation Arc to peer anomalies sharing that `incident_id` and enables one-click `"Investigate in PhantomAI"`. |

### Exact Verified `anomaly_type` Vocabulary (`detector.py`)
- **Tier A (`RULE_THRESHOLD`):** `DNS_FAILURE_SIGNAL`, `TOTAL_CONNECTIVITY_LOSS`, `GATEWAY_UNREACHABLE`, `LINK_SATURATION`, `PACKET_LOSS_ELEVATED`, `SEVERE_LATENCY_SPIKE`, `HOST_RESOURCE_EXHAUSTION` (`REAL_AGENT` only).
- **Tier B (`ZSCORE_FALLBACK`):** `LATENCY_ANOMALY`, `JITTER_ANOMALY`, `PACKET_LOSS_ANOMALY`, `GATEWAY_LATENCY_ANOMALY`, `GATEWAY_LOSS_ANOMALY`, `DNS_LATENCY_ANOMALY`, `THROUGHPUT_UTILIZATION_ANOMALY`, `CPU_ANOMALY`, `MEMORY_ANOMALY`, `STATISTICAL_ANOMALY`.
- **Tier C (`ISOLATION_FOREST`):** `MULTIVARIATE_<FEATURE_NAME>` or `MULTIVARIATE_ANOMALY`.
- **UI Mapping:** `detect-view-model.ts` formats every known type into a crisp human-readable label (with clean title-case fallback for any unrecognized future string) while preserving the raw code in monospace for forensic auditability.

---

## 4. Explicit Session-Selection & Provenance Validation Contract (Zero New Endpoints)

Every detection scan (`POST /api/v1/diagnostics/detect`) and ad-hoc correlation (`POST /api/v1/diagnostics/analyze`) requires a verified `session_id` owned by the authenticated principal and matching the active provenance scope. Because `ADR-039` / `ADR-047` prohibit inventing new backend endpoints, session resolution uses **strictly committed APIs**:

### 4.1 Role- & Provenance-Specific Session Resolution

| Actor & Provenance | Committed Discovery Sources (Exact APIs) | Deterministic Selection Order | Unavailable / Empty Behaviour |
| :--- | :--- | :--- | :--- |
| **Demo Sandbox (`SIMULATED_ENGINE` ONLY)** | 1. `GET /api/v1/simulations/sessions` (`api.listSimSessions`), filtered strictly to `source_type === "SIMULATED_ENGINE" && is_demo_sandbox === true`.<br>2. Secondary check: loaded Demo `SIMULATED_ENGINE` anomalies' `session_id`.<br>**ZERO `REAL_AGENT` API calls ever emitted.** | 1. Explicit valid `?session=<uuid>` or user-selected session ONLY if present in the verified Demo Sandbox session set.<br>2. Most recently active `RUNNING` Demo session (`last_activity_at DESC`).<br>3. Most recently active `PAUSED` Demo session.<br>4. Most recent `STOPPED` Demo session (clearly badged `"Stopped · Replay"`). | `resolvedSession = null`; `"Run Detection Scan"` button is **disabled** with tooltip *"No accessible Demo Sandbox simulation session — launch a scenario in PhantomSim first"*. |
| **Operator / Admin (`SIMULATED_ENGINE`)** | 1. `GET /api/v1/simulations/sessions` (`api.listSimSessions`, backend-scoped to caller; excludes Demo Sandbox sessions for non-admin Operators).<br>2. Fallback: distinct `session_id` from actor-scoped `GET /api/v1/diagnostics/anomalies?source_type=SIMULATED_ENGINE` (never from unscoped telemetry series). | 1. Explicit user-selected or `?session=<uuid>` session verified within the caller's accessible `SIMULATED_ENGINE` sessions (rejecting `is_demo_sandbox === true` for non-admin Operators).<br>2. Most recent `RUNNING` → `PAUSED` → `STOPPED` session. | `resolvedSession = null`; scan button disabled with honest notice *"No accessible simulated session available"*. |
| **Operator / Admin (`REAL_AGENT`)** | *(No dedicated `/api/v1/real-sessions` endpoint exists in committed backend; zero new endpoint invented.)*<br>1. Verified per-point fields `item.session_id` (`UUID`, non-null) and `item.source_type` (`"REAL_AGENT"`, non-null) on `TelemetrySeriesResponse.items` from `GET /api/v1/telemetry/series?source_type=REAL_AGENT&window=<timeWindow>&limit=120` (ordered by latest `item.recorded_at DESC`; backend `telemetry_service.py` enforces `AgentRegistration.owner_user_id == principal.user_id` for non-admin Operators and `403` for Demo Sandbox).<br>2. Fallback: distinct `row.session_id` from actor-scoped `GET /api/v1/diagnostics/anomalies?source_type=REAL_AGENT` (`row.source_type === "REAL_AGENT"`). | 1. Explicit user-selected or `?session=<uuid>` ONLY if confirmed in the caller's verified `REAL_AGENT` session set.<br>2. Most recent `REAL_AGENT` `TelemetrySeriesPoint.session_id` by `recorded_at DESC` (with response envelope `res.source_type === "REAL_AGENT"` and item `item.source_type === "REAL_AGENT"` both checked). | `resolvedSession = null`; scan button disabled with honest notice *"No active REAL_AGENT telemetry session in selected window — connect a Windows Local Agent to stream metrics"*. |

### 4.2 Provenance Agreement, Guardrails & Source-Switching Invariants
1. **Strict Provenance-Session Agreement (`detect-view-model.ts`):**
   - Every candidate session carries an explicit `{ sessionId: string; sourceType: DataSourceType; isDemoSandbox: boolean; status?: string }` tuple.
   - Before invoking `POST /api/v1/diagnostics/detect`:
     - If `sourceFilter === "REAL_AGENT"` → ONLY a `sourceType === "REAL_AGENT"` session may be dispatched (and strictly forbidden if `isDemo === true`).
     - If `sourceFilter === "SIMULATED_ENGINE"` → ONLY a `sourceType === "SIMULATED_ENGINE"` session may be dispatched (and strictly requires `isDemoSandbox === true` when `isDemo === true`).
     - If `sourceFilter === "ALL"` (Operator/Admin) → the user's explicit session selector dropdown displays provenance-badged sessions (`[REAL]` vs. `[SIMULATED]`) and dispatches strictly the selected session's verified `(sessionId, sourceType)`.
   - Before invoking `POST /api/v1/diagnostics/analyze` from an anomaly row:
     - Validates `row.session_id` belongs to an allowed provenance (`!isDemo || row.source_type === "SIMULATED_ENGINE"`), never cross-posting a `REAL_AGENT` row in Demo Sandbox.
2. **Preventing Requests Against Inaccessible / Unverified Sessions:**
   - Unrecognized URL deep-link `?session=<uuid>` values that do not appear in the actor's resolved accessible session set are **NOT** silently dispatched to `POST /detect` or `POST /analyze`; the UI clears or flags the URL session filter with a calm notice (*"Requested session is unavailable or outside your authorized scope"*).
   - Backend `_require_accessible_session()` remains the authoritative enforcement barrier (`403` / `404`), and client UI never bypasses or overrides backend authorization.
3. **Source Switching & Query Invalidation Rules:**
   - Changing `sourceFilter` (`ALL` ↔ `REAL_AGENT` ↔ `SIMULATED_ENGINE`) immediately:
     1. Resets `page` to `1`.
     2. Clears `selectedDeviceId`, `selectedSessionId`, and `selection` whenever their `source_type` conflicts with the new `sourceFilter` (zero stale cross-provenance inspector or scan target!).
     3. Resets any stale scan receipt/error banner from the prior provenance.
     4. Queries the scoped TanStack Query keys (`["diagnostics", "anomalies", effectiveSource, ...]`), ensuring zero `REAL_AGENT` requests when `isDemo === true`.
   - On successful `POST /api/v1/diagnostics/detect` or `POST /api/v1/diagnostics/analyze`, invalidates `["diagnostics"]` and displays the exact `DetectRunResponse` receipt (`samples_evaluated`, `anomalies_created`, `anomalies_updated`, `anomalies_resolved`, `detector_methods_used`, `sklearn_available`, `elapsed_ms`).
4. **Missing, Expired & Rate-Limited Session Handling:**
   - **`401` (Expired Auth Session):** Clears active mutation state, invalidates `["auth", "me"]`, and redirects cleanly to `/login`.
   - **`403` (Forbidden Session / Provenance):** Displays `role="alert"` *"Access denied (403): session is outside your authorized scope"*, clears invalid `selectedSessionId`, and does not auto-retry.
   - **`404` (Expired / Deleted Monitoring Session):** Clears stale `selectedSessionId`, invalidates `["simulations", "sessions"]` and `["diagnostics"]`, and displays calm notice *"Monitoring session is no longer available (404)"*.
   - **`429` (Compute Rate Limit — `30/60s` per actor):** Preserves existing backend rate limits, renders `role="alert"` with retry-after guidance, and never loops automatically.

---

## 5. Realtime Synchronization & Error/Stale Behaviour

### 5.1 Realtime Policy (Decision Confirmed: Keep `useRealtimePolling.ts` Unchanged)
- **`frontend/src/hooks/use-realtime-polling.ts` MUST remain untouched in Milestone 6.4.3.**
- Live synchronization relies strictly on:
  1. Existing `15_000 ms` TanStack Query refetch on `listAnomalies` (`refetchIntervalInBackground: false` so hidden browser tabs never poll).
  2. Existing global `useRealtimePolling` invalidation of `["diagnostics"]` on fresh events.
  3. Manual **Refresh** button in the Top Command Bar.
  4. Explicit user-initiated **Run Detection Scan** (`POST /api/v1/diagnostics/detect`).
- **Strictly Prohibited:** Zero duplicate polling loops inside `PhantomDetectPage` and zero unapproved backend event subscriptions.

### 5.2 Error Handling & Stale Data Behaviour
| Error Class | HTTP / Client Code | UI & 3D Behaviour |
| :--- | :--- | :--- |
| **Session Expired** | `401` | Redirect to `/login` cleanly via existing auth session invalidation (`["auth", "me"]`). |
| **Scope Forbidden** | `403` | Localized banner: *"Access denied (403): insufficient permissions for this provenance or session scope."* In Demo Sandbox, frontend proactively prevents `REAL_AGENT` queries so `403` never occurs during normal navigation. |
| **Anomaly / Session Not Found** | `404` on `getAnomalyDetail` / `runDetection` | Clear stale selection (`selection -> none` or stale `selectedSessionId`), show calm info toast *"Record or monitoring session is no longer available"*, and refetch list. |
| **Rate Limit Exceeded** | `429` on `POST /detect` or `POST /analyze` | Localized `role="alert"` banner showing retry guidance without wiping the 3D chamber or loaded anomaly ledger. |
| **Backend Unavailable / Timeout** | `5xx` or `status === 0` (`REQUEST_TIMEOUT` / `NETWORK_UNREACHABLE`) | Keep last cached chamber state readable with `"Stale Data"` badge + UTC `lastSyncAt`; show explicit `Retry` button + `request_id` (when present) inside Plane 3 error panel. |

---

## 6. Identified Non-Blocking Backend Gaps (Deferred — NOT Part of Milestone 6.4.3)

Per approved `ADR-039` and `ADR-047`, **none** of the items below are implemented in Milestone 6.4.3. They are documented transparently for potential future phase prioritization:

1. **Optional Server-Side `search`, `sort_by`, `sort_dir`, and `since` Query Params on `GET /api/v1/diagnostics/anomalies`:** Currently server supports exact filters (`source_type`, `session_id`, `device_id`, `severity`, `status`, `detector_method`, `limit`, `offset`) sorted by `detected_at DESC`. Milestone 6.4.3 honestly labels client search and alternate sort orders as `"Current Page"`.
2. **Optional Live In-Memory Baseline Cold-Start Summary Endpoint (`GET /api/v1/diagnostics/baselines`):** Currently `baseline_snapshot.sample_count` is exposed only on persisted `AnomalyDetailResponse` rows. Milestone 6.4.3 displays observed `TelemetrySeriesResponse.total` window sample count plus exact persisted `baseline_snapshot.sample_count` on selected anomalies — never fabricating live warm-up counters.
3. **Optional `max_sigma` Summary Field on `AnomalySummaryResponse`:** Under approved `ADR-045`, Milestone 6.4.3 honestly maps list-level radial rings to `severity` & `anomaly_score` (`0.0..1.0`) and renders exact MAD `σ` feature bars strictly on demand from `getAnomalyDetail()`.
4. **Optional Dedicated `REAL_AGENT` Session Listing Endpoint:** Under Milestone 6.4.3's Session-Selection Contract (§4), `REAL_AGENT` sessions are resolved cleanly from committed `getTelemetrySeries` and `listAnomalies` responses with zero backend changes.
