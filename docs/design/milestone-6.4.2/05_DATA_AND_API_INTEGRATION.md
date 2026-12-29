# NetPhantom — Milestone 6.4.2: Orbital Command Chamber
## 05 — Data Integration, Readiness Formula, Provenance Isolation & Epistemic Honesty

- **Document ID:** `NP-M642-05`
- **Status:** `PLANNING APPROVED WITH CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Backend Impact:** **ZERO** new backend endpoints, **ZERO** schema/migration changes, **ZERO** contract modifications (`ADR-039`). Every endpoint and response field below is verified line-by-line against `frontend/src/lib/api-client.ts` and `frontend/src/lib/types.ts`.

---

## 1. Strict Data Flow & TanStack Query Architecture

```mermaid
flowchart LR
    subgraph API["Committed FastAPI Backend (/api/v1/*)"]
        OV["GET /telemetry/overview"]
        SR_R["GET /telemetry/series?source_type=REAL_AGENT"]
        SR_S["GET /telemetry/series?source_type=SIMULATED_ENGINE"]
        AG["GET /agents"]
        DV_R["GET /devices?source_type=REAL_AGENT"]
        DV_S["GET /devices?source_type=SIMULATED_ENGINE"]
        SN["GET /simulations/networks & /networks/{id} & /sessions"]
        AN_R["GET /diagnostics/anomalies?source_type=REAL_AGENT"]
        AN_S["GET /diagnostics/anomalies?source_type=SIMULATED_ENGINE"]
        IN_R["GET /diagnostics/incidents?source_type=REAL_AGENT"]
        IN_S["GET /diagnostics/incidents?source_type=SIMULATED_ENGINE"]
        IND["GET /diagnostics/incidents/{id} (On-Demand Selection Only)"]
        SYS["GET /settings/system"]
        POLL["GET /realtime/poll (AppShell useRealtimePolling)"]
    end

    subgraph GATE["RBAC & Provenance Gate (OverviewPage.tsx)"]
        PERM["canAccessReal = session.permissions.can_access_real_agents\n(Strictly FALSE in DEMO_SANDBOX)"]
    end

    subgraph VM["Pure Selector (overview-view-model.ts)"]
        REAL_VM["RealWingViewModel\n(REAL_AGENT ONLY)"]
        SIM_VM["SimulatedWingViewModel\n(SIMULATED_ENGINE ONLY)"]
        SYS_VM["SystemStatusViewModel\n(DB / Polling / AI Mode)"]
        ACT_VM["ActivityTimelineViewModel\n(Tagged by source_type)"]
    end

    OV --> VM
    SYS --> SYS_VM
    POLL -->|"Selective QC invalidate + notifications"| ACT_VM

    PERM -->|"enabled: canAccessReal"| SR_R & AG & DV_R & AN_R & IN_R
    SR_R & AG & DV_R & AN_R & IN_R --> REAL_VM

    SR_S & DV_S & SN & AN_S & IN_S --> SIM_VM
    IND -->|"Scoped by source_type"| VM
```

> **Read-Only Simulation Rule:** Overview intentionally uses **`api.listSimNetworks()`**, **`api.getSimNetwork(activeNetworkId)`**, and **`api.listSimSessions()`**—all strictly read-only. Overview does **NOT** call `api.getSimSessionState(sessionId)` on passive mount because `GET /api/v1/simulations/sessions/{session_id}` executes bounded `step_to_now` catch-up stepping when a session is `RUNNING`.

---

## 2. Verified Query Matrix, Committed Types & RBAC Gating

Every API call and TypeScript response contract below exists verbatim in `frontend/src/lib/api-client.ts` and `frontend/src/lib/types.ts`:

| Query Key | API Client Method & Response Type | `enabled` Condition | `staleTime` | Provenance |
| :--- | :--- | :--- | :--- | :--- |
| `["telemetry", "overview"]` | `api.getOverview()` → `OverviewTelemetryResponse` | Always (authenticated) | `10_000 ms` | Segmented (`real` & `simulated` sub-objects) |
| `["agents"]` | `api.listAgents()` → `AgentListResponse` (`AgentSummaryResponse[]`) | `canAccessReal` | `15_000 ms` | `REAL_AGENT` ONLY |
| `["telemetry", "series", "REAL_AGENT", activeAgentId, timeWindow]` | `api.getTelemetrySeries({ source_type: "REAL_AGENT", agent_id: activeAgentId, window: timeWindow, limit: 60 }, signal)` → `TelemetrySeriesResponse` | `canAccessReal && showReal` | `10_000 ms` | `REAL_AGENT` ONLY |
| `["telemetry", "series", "SIMULATED_ENGINE", timeWindow]` | `api.getTelemetrySeries({ source_type: "SIMULATED_ENGINE", window: timeWindow, limit: 60 }, signal)` → `TelemetrySeriesResponse` | `showSimulated` | `10_000 ms` | `SIMULATED_ENGINE` ONLY |
| `["devices", "REAL_AGENT", "overview"]` | `api.listDevices({ source_type: "REAL_AGENT" })` → `DeviceListResponse` | `canAccessReal` | `15_000 ms` | `REAL_AGENT` ONLY |
| `["devices", "SIMULATED_ENGINE", "overview"]` | `api.listDevices({ source_type: "SIMULATED_ENGINE" })` → `DeviceListResponse` | Always | `15_000 ms` | `SIMULATED_ENGINE` ONLY |
| `["sim", "networks", "overview"]` | `api.listSimNetworks({ limit: 50, offset: 0 })` → `NetworkListResponse` (`NetworkSummaryResponse[]`) | Always | `15_000 ms` | `SIMULATED_ENGINE` ONLY |
| `["sim", "sessions", "overview"]` | `api.listSimSessions({ limit: 20, offset: 0 })` → `SessionListResponse` (`SessionSummaryResponse[]`) | Always | `10_000 ms` | `SIMULATED_ENGINE` ONLY |
| `["sim", "network", activeNetworkId]` | `api.getSimNetwork(activeNetworkId)` → `NetworkDetailResponse` (`nodes: SimulationNodeResponse[]`, `links: SimulationLinkResponse[]`) | `Boolean(activeNetworkId)` | `30_000 ms` | `SIMULATED_ENGINE` ONLY |
| `["diagnostics", "anomalies", "REAL_AGENT", "overview"]` | `api.listAnomalies({ source_type: "REAL_AGENT", limit: 25 })` → `AnomalyListResponse` (`AnomalySummaryResponse[]`; client-filtered to active `OPEN` / `INVESTIGATING`) | `canAccessReal` | `10_000 ms` | `REAL_AGENT` ONLY |
| `["diagnostics", "anomalies", "SIMULATED_ENGINE", "overview"]` | `api.listAnomalies({ source_type: "SIMULATED_ENGINE", limit: 25 })` → `AnomalyListResponse` (`AnomalySummaryResponse[]`; client-filtered to active `OPEN` / `INVESTIGATING`) | Always | `10_000 ms` | `SIMULATED_ENGINE` ONLY |
| `["diagnostics", "incidents", "REAL_AGENT", "overview"]` | `api.listIncidents({ source_type: "REAL_AGENT", limit: 10 })` → `IncidentListResponse` (`IncidentSummaryResponse[]`) | `canAccessReal` | `10_000 ms` | `REAL_AGENT` ONLY |
| `["diagnostics", "incidents", "SIMULATED_ENGINE", "overview"]` | `api.listIncidents({ source_type: "SIMULATED_ENGINE", limit: 10 })` → `IncidentListResponse` (`IncidentSummaryResponse[]`) | Always | `10_000 ms` | `SIMULATED_ENGINE` ONLY |
| `["diagnostics", "incident-detail", selectedIncidentId]` | `api.getIncidentDetail(selectedIncidentId)` → `IncidentDetailResponse` (`blast_radius`, `hypotheses`, `evidence`, `anomalies`, `latest_explanation`) | `selection.kind === "incident" && (selection.source === "SIMULATED_ENGINE" || canAccessReal)` | `15_000 ms` | Scoped to selected incident |
| `SYSTEM_SETTINGS_KEY` (`["settings", "system"]`) | `api.getSystemSettings()` → `SystemSettingsResponse` | Shared cache from `AppShell` | `60_000 ms` | System Metadata |

### Hard Security & Isolation Invariants
1. **Strict Demo Sandbox Zero-`REAL_AGENT`-Request Isolation (`DEC-003`):** When `session.session_mode === "DEMO_SANDBOX"`, `can_access_real_agents === false`. **ZERO** HTTP requests are issued to `/api/v1/agents`, `/api/v1/telemetry/series?source_type=REAL_AGENT`, `/api/v1/devices?source_type=REAL_AGENT`, `/api/v1/diagnostics/anomalies?source_type=REAL_AGENT`, `/api/v1/diagnostics/incidents?source_type=REAL_AGENT`, or `/api/v1/diagnostics/incidents/{id}` for any real incident. The Real Wing renders exclusively from `overview.real.status === "LOCKED_IN_DEMO_SANDBOX"` and `overview.real.notice`.
2. **Actor-Scoped Polling (`ADR-019`, `M63-F02`):** `useRealtimePolling` in `AppShell` already polls `real:overview:<user_id>` (Operator), `real:overview` (Admin), or `anomalies:SIMULATED_ENGINE` (Demo Sandbox) and invalidates `["telemetry", "overview"]`, `["telemetry", "series"]`, `["agents"]`, `["devices"]`, and `["diagnostics"]`. Overview subscribes purely to TanStack Query cache updates and `useUiStore.notifications` — zero duplicate polling loops!
3. **Zero Provenance Blending (`DEC-006`):** `overview-view-model.ts` NEVER sums, averages, or merges `real` and `simulated` numbers. Activity Timeline & Incidents Dock display explicit `ProvenanceBadge` (`REAL AGENT` emerald vs. `SIMULATED` violet) on every single row and provide instant provenance filter pills (`All Separated` / `Real Only` / `Simulated Only`; Demo Sandbox omits `Real Only`).
4. **Summary vs. Detail Contract Discipline:** `api.listIncidents()` returns **`IncidentSummaryResponse`** (which exposes `primary_device_id`, `evidence_count`, `severity`, `status`, `root_cause_category`, `confidence_score`, `is_calibrated_probability`, `confidence_breakdown`, `opened_at`, `resolved_at`, `updated_at` — and does **NOT** expose `blast_radius`, `suspected_root_entity`, or `affected_node_keys`). Overview maps 3D root beacons from `incident.primary_device_id` (and active `AnomalySummaryResponse.device_id`), and ONLY displays `blast_radius.suspected_root_entity` / `blast_radius.affected_node_keys` after on-demand `api.getIncidentDetail(incidentId)` resolves.

---

## 3. Deterministic Readiness Score Specification (Exact Formulas & Epistemic Labeling)

> **MANDATORY EPISTEMIC DISCLOSURE:** The Orbital Command Chamber Network Health Ring and Orbit `RadialHealthGauge` display a **Deterministic Readiness Score (0–100)**. Every visual caption, tooltip, and ARIA description MUST explicitly identify it as a **deterministic readiness heuristic derived from observed telemetry — NOT an SLA uptime percentage and NOT a calibrated probability**.

### 3.1 `REAL_AGENT` Wing — Exact Committed `computeDeterministicReadiness()` (`frontend/src/components/spatial/orbit-telemetry.tsx`)

Overview reuses the committed `computeDeterministicReadiness()` function **without modification**:

#### Valid Inputs & Defensive Sanitization (`overview-view-model.ts`)
Before calling `computeDeterministicReadiness()`, `overview-view-model.ts` sanitizes fields from `activeAgent: AgentSummaryResponse | null` (most recent non-revoked agent from `api.listAgents()`) and `latestProbePoint: TelemetrySeriesPoint | null` (most recent point in `REAL_AGENT` `TelemetrySeriesResponse.items` where any of `gateway_rtt_ms`, `dns_rtt_ms`, `dns_rcode`, `latency_avg_ms`, or `internet_reachable` is non-null):

| Parameter | Source Field(s) | Valid Domain & Sanitization Rule |
| :--- | :--- | :--- |
| `agentOnline` | `activeAgent.status` (`AgentStatus`) | `true` iff `activeAgent !== null && (activeAgent.status === "ONLINE" || activeAgent.status === "DEGRADED")`; `false` for `OFFLINE`, `PENDING`, `REVOKED`, `null`, or Demo Sandbox. |
| `gatewayRttMs` | `latestProbePoint.gateway_rtt_ms` | Finite `number >= 0` (ms), else `null` (`NaN`, `±Infinity`, or `< 0` coerced to `null`). |
| `dnsRcode` | `latestProbePoint.dns_rcode` | Trimmed non-empty `string` (e.g. `"NOERROR"`, `"NXDOMAIN"`, `"SERVFAIL"`, `"TIMEOUT"`), else `null`. |
| `dnsRttMs` | `latestProbePoint.dns_rtt_ms` | Finite `number >= 0` (ms), else `null`. |
| `latencyAvgMs` | `latestProbePoint.latency_avg_ms` | Finite `number >= 0` (ms), else `null`. |
| `packetLossPct` | `latestProbePoint.packet_loss_pct` | Finite `number` clamped to `[0, 100]` (%), else `null`. |

#### Missing-Data & Offline Behavior
If `!agentOnline` **OR** (`gatewayRttMs === null && dnsRcode === null && latencyAvgMs === null`):
- Returns `{ score: null, band: "UNMEASURED", summary: "Awaiting verified gateway, DNS, and ICMP probe evidence." }`.
- Renders unlit slate `#334155` arc and `—` readout; NEVER invents a default score.

#### Exact Penalty Formula (Lines 42–62 of `orbit-telemetry.tsx`)
Starting from $S_0 = 100$:
1. **Gateway penalty ($P_{\text{gw}}$):**
   - If `gatewayRttMs === null`: $P_{\text{gw}} = 35$
   - Else: $P_{\text{gw}} = \min(15,\; \text{gatewayRttMs} / 10)$ *(reaches cap `15` at `>= 150 ms`)*
2. **DNS penalty ($P_{\text{dns}}$):**
   - If `dnsRcode !== null && dnsRcode !== "NOERROR"`: $P_{\text{dns}} = 30$
   - Else if `dnsRttMs !== null`: $P_{\text{dns}} = \min(10,\; \text{dnsRttMs} / 25)$ *(reaches cap `10` at `>= 250 ms`)*
   - Else: $P_{\text{dns}} = 0$
3. **Packet loss penalty ($P_{\text{loss}}$):**
   - If `packetLossPct !== null`: $P_{\text{loss}} = \min(35,\; \text{packetLossPct} \times 1.5)$ *(reaches cap `35` at `>= 23.33%`)*
   - Else: $P_{\text{loss}} = 0$
4. **Excess edge latency penalty ($P_{\text{lat}}$):**
   - If `latencyAvgMs !== null && latencyAvgMs > 20`: $P_{\text{lat}} = \min(15,\; (\text{latencyAvgMs} - 20) / 8)$ *(reaches cap `15` at `>= 140 ms`)*
   - Else: $P_{\text{lat}} = 0$
5. **Clamping & Rounding:**
   $$\text{score} = \max\big(0,\; \min\big(100,\; \text{round}(100 - P_{\text{gw}} - P_{\text{dns}} - P_{\text{loss}} - P_{\text{lat}})\big)\big)$$

### 3.2 `SIMULATED_ENGINE` Wing — `computeSimulatedReadiness()` (`overview-view-model.ts`)

Because simulated topologies aggregate heterogeneous router/server/endpoint nodes (where a server or switch node legitimately has `gateway_rtt_ms === null`), the Simulated Wing uses a dedicated pure deterministic function `computeSimulatedReadiness()` that avoids spurious missing-gateway penalties and uses **strictly blind observable data** (`ADR-012` — zero `FaultScenario` inputs):

- **Valid Inputs:** `status` (`overview.simulated.status`), sanitized `avgLatencyMs` (`overview.simulated.avg_latency_ms`), sanitized `packetLossPct` (`overview.simulated.packet_loss_pct`), and blind counts of active (`OPEN` / `INVESTIGATING`) `SIMULATED_ENGINE` incidents/anomalies by severity (`criticalCount`, `highCount`, `mediumCount`).
- **Missing-Data / Idle Behavior:** If `status === "NO_ACTIVE_SIMULATION"` OR (`avgLatencyMs === null && packetLossPct === null && activeIncidents === 0 && activeAnomalies === 0`) → returns `{ score: null, band: "UNMEASURED" }` (unlit `#334155` arc, `—`).
- **Exact Penalty Formula (starting from $S_0 = 100$):**
  - $P_{\text{loss}} = \min(35,\; \text{packetLossPct} \times 1.5)$ if `packetLossPct !== null`, else $0$.
  - $P_{\text{lat}} = \min(20,\; (\text{avgLatencyMs} - 20) / 8)$ if `avgLatencyMs !== null && avgLatencyMs > 20`, else $0$.
  - $P_{\text{diag}} = \min(45,\; 30 \cdot N_{\text{critical}} + 15 \cdot N_{\text{high}} + 8 \cdot N_{\text{medium}})$ *(deduplicated so anomalies already linked to an incident via `anomaly.incident_id` are not double-counted)*.
  - $\text{score} = \max(0,\; \min(100,\; \text{round}(100 - P_{\text{loss}} - P_{\text{lat}} - P_{\text{diag}})))$.

### 3.3 Shared Readiness Status Thresholds

| Score Range | Status Band | 3D Readiness Ring Hue (Real / Sim) | `RadialHealthGauge` Stroke | Visual & Accessibility Meaning |
| :--- | :--- | :--- | :--- | :--- |
| `score === null` | **`UNMEASURED`** | `#334155` / `#334155` (unlit) | `#334155` | Offline, locked, idle, or missing required probe evidence (`—`). |
| `80 <= score <= 100` | **`OPTIMAL`** | `#10B981` / `#8B5CF6` | `#10B981` | Nominal deterministic readiness across observed probes/telemetry. |
| `50 <= score <= 79` | **`DEGRADED`** | `#F59E0B` / `#F59E0B` | `#F59E0B` | Elevated latency, DNS delay, packet loss, or active diagnostic warnings. |
| `0 <= score <= 49` | **`CRITICAL`** | `#EF4444` / `#EF4444` | `#EF4444` | Severe connectivity degradation or critical active incident. |

---

## 4. Verified Field-by-Field Telemetry Mapping (Zero Fabricated Metrics)

Every metric displayed in the Orbital Command Chamber maps verbatim to a field in `frontend/src/lib/types.ts`, with honest `—` / `UNMEASURED` presentation whenever `null`:

| Displayed Telemetry Dimension | Verified `REAL_AGENT` Field Mapping | Verified `SIMULATED_ENGINE` Field Mapping | Missing / Offline Presentation |
| :--- | :--- | :--- | :--- |
| **Avg Latency & Jitter** | `overview.real.avg_latency_ms`, `overview.real.jitter_ms` (+ Recharts series `TelemetrySeriesPoint.latency_avg_ms`, `jitter_ms`, `connectNulls={false}`) | `overview.simulated.avg_latency_ms`, `overview.simulated.jitter_ms` (+ Recharts series `latency_avg_ms`, `jitter_ms`, `connectNulls={false}`) | `—` (`muted` tone), honest empty chart notice |
| **Packet Loss** | `overview.real.packet_loss_pct` | `overview.simulated.packet_loss_pct` | `—` |
| **Throughput (RX / TX)** | Latest non-null `TelemetrySeriesPoint.throughput_rx_kbps` & `throughput_tx_kbps` (`REAL_AGENT` series) | Latest non-null `TelemetrySeriesPoint.throughput_rx_kbps` & `throughput_tx_kbps` (`SIMULATED_ENGINE` series) | `Unmeasured` (NEVER `0 kbps` when `null`) |
| **Availability & Freshness (`ADR-043` — NOT Fabricated SLA Uptime %)** | `overview.real.online_agents` / `overview.real.total_agents`, `overview.real.last_updated_at`, and `activeAgent.last_heartbeat_at` (`AgentSummaryResponse`, gated by `canAccessReal`) | `overview.simulated.active_sessions`, `overview.simulated.virtual_nodes`, `overview.simulated.last_updated_at`, and `latestSimSession.status` / `current_tick` / `last_activity_at` (`SessionSummaryResponse`) | `No heartbeat` / `IDLE` — **NEVER fabricates synthetic `"99.98% uptime"`** |
| **Hardware Visual State Mapping** | `activeAgent.status` (`AgentStatus` maps 1:1 to `HardwareVisualState`) or `"NO_ACTIVE_AGENT"` | Maps `SessionSummaryResponse.status` / `SimulationLinkResponse.initial_state` / `DeviceResponse.status` into `HardwareVisualState` (`ONLINE` / `DEGRADED` / `OFFLINE` / `NO_ACTIVE_AGENT`) | Unlit slate `#334155` LED |
| **Incident Confidence (`ADR-031`)** | `IncidentSummaryResponse.confidence_score` (`is_calibrated_probability: false`) labeled **"Evidence-Strength Score (Uncalibrated)"** | `IncidentSummaryResponse.confidence_score` (`is_calibrated_probability: false`) labeled **"Evidence-Strength Score (Uncalibrated)"** | `N/A` |
| **Runtime System Status** | `SystemSettingsResponse.database_status`, `realtime_transport_mode`, `ai_mode` + `PollingStatusState.status`, `lastSyncAt`, `cursor` | Same shared Platform Runtime Status Bridge | `Checking` / `Idle` |

---

## 5. Exhaustive Operational Edge-State Matrix

| State | 3D Orbital Command Chamber Visual Behavior | HUD & Analytical Dock Behavior |
| :--- | :--- | :--- |
| **1. Initial Loading** | Calm dark obsidian chamber floor & silhouette plinths; zero jumping layout. | `aria-busy="true"` skeletons in Wing Capsules and Analytical Dock. |
| **2. Real Agent Offline / No Active Agent** | Real Wing hardware (`NP-3D-WS-01`, `NP-3D-GW-01`) renders with unlit slate diodes (`#334155`, zero pulse), Real Readiness Ring unlit (`score: null`), Real rim light dimmed to `0.15`. | `NO ACTIVE AGENT` / `OFFLINE` status indicator, `UNMEASURED` gauge, and `Enroll Windows Agent` button (when `session.permissions.can_enroll_agents`). |
| **3. No Active Simulation** | Simulated Wing shows standby silhouette plinths with unlit diodes (`#334155`), Simulated Readiness Ring unlit (`score: null`). | `NO ACTIVE SIMULATION` status + `Open PhantomSim Workbench` button. |
| **4. Demo Sandbox** | Left (`REAL_AGENT`) Wing enclosed in translucent frosted amber isolation barrier; zero real hardware telemetry; Right (`SIMULATED_ENGINE`) Wing fully interactive. | Dismissible Glass L1 Demo Tour Strip, Real Wing shows `LOCKED IN DEMO SANDBOX` + `Switch to Operator Login`; **ZERO `REAL_AGENT` network requests**. |
| **5. Partial API Failure (e.g., Diagnostics 500, Overview 200)** | 3D Chamber remains mounted and interactive using available telemetry; Threat Intelligence Overlay omits failed query gracefully instead of crashing. | Inline `ErrorPanel` with `requestId` & `Retry` strictly inside the affected dock tab (Incidents/Anomalies), never blanking the whole page. |
| **6. Total API Unreachable / Network Offline** | Calm standby 3D chamber preserved (or CSS 3D fallback); System Status Bridge Polling diode turns amber/crimson. | Top Plane 2 `ErrorPanel` with explicit offline message and `Retry` action. |
| **7. Session Expired (`401`)** | `useRealtimePolling` invalidates `["auth", "me"]`; router redirects to `/login`, triggering `SpatialContextManager` 7-step fail-closed teardown barrier (`500 ms` timeout) cleanly before unmount. | Clean redirect to `/login` with zero orphaned WebGL contexts. |
