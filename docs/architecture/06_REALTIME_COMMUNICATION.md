# NetPhantom — Real-Time Communication Architecture

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-06` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `DEC-002`, `ADR-007`, `NFR-003`, `NFR-012`, `FR-001`, `FR-016` |

---

## 1. Dual-Transport Strategy (`DEC-002` + Phase 3 Mandatory Clarification)

Official Embarko documentation confirms that persistent **WebSockets are NOT supported** on Embarko's proxy (`prerequisites.md`). Per the Phase 3 mandatory technical correction (`ADR-019`):

1. **Required Production/Embarko Transport — Cursor-Based HTTP Polling (`GET /api/v1/realtime/poll`)**:
   - On Embarko deployments, `REALTIME_TRANSPORT_MODE=http_polling` is configured explicitly in both `backend` and `frontend/src/config.ts`.
   - The frontend MUST **NOT** repeatedly attempt failing WebSocket upgrades on Embarko and MUST **NOT** display misleading `"WebSocket Connected"` indicators. Status displays honestly as `Live · HTTP Polling`.
2. **Optional Local/Docker Development Transport — FastAPI WebSockets (`/ws/v1/stream`)**:
   - Enabled only when explicitly configured (`REALTIME_TRANSPORT_MODE=websocket` or `auto` in local Docker / WebSocket-capable environments), still falling back automatically to HTTP polling after 2 failed attempts (`<= 3.5s` E2E latency per `NFR-003`, `NFR-012`).
3. **Shared Canonical Event Contract**: Both transports emit the **exact same Pydantic v2 event envelope** (`Section 4`) so zero UI or service logic diverges between environments.

---

## 2. Client Transport State Machine

```mermaid
stateDiagram-v2
    [*] --> ConnectingWS: Page mount / Auth ready
    ConnectingWS --> ConnectedWS: WS upgrade 101 + auth_ok
    ConnectingWS --> RetryWS: WS handshake error / timeout (attempt 1)
    RetryWS --> ConnectedWS: Retry succeeds
    RetryWS --> PollingFallback: Attempt 2 fails (e.g., Embarko proxy)
    ConnectedWS --> ReconnectingWS: Unexpected close / ping timeout
    ReconnectingWS --> ConnectedWS: Reconnect succeeds (backoff 1s, 2s)
    ReconnectingWS --> PollingFallback: 2 consecutive reconnect failures
    PollingFallback --> PollingFallback: Poll every 2s (active sim/monitor) or 5s (idle)
    PollingFallback --> ConnectingWS: Optional manual retry / background probe (every 5m)
```

### Transport Visibility
- The Settings module (`FR-030`) and subtle status indicator display active transport cleanly:
  - `Live Stream (WebSocket)` — connected over WSS.
  - `Live Sync (HTTP Polling)` — automatically downgraded with zero user error banner or broken functionality.

---

## 3. WebSocket Connection & Subscription Protocol

### 3.1 Handshake & Authentication
- **Endpoint**: `wss://{host}/ws/v1/stream` (or `ws://localhost:8000/ws/v1/stream` in local dev).
- **Authentication**:
  - Browser sends existing `HttpOnly` session cookie automatically on same-site WS upgrade, OR for cross-origin Embarko/SPA setups, passes an initial `auth` frame within 5 seconds of connect containing the short-lived session JWT (`NEVER` in the URL query string, avoiding token leakage in server/proxy access logs!).
  - Unauthenticated connections are closed with WebSocket close code `4401`.
  - `demo_viewer` connections are **strictly blocked** from subscribing to `real:*` channels (server responds with `subscription_denied` and logs audit event).

### 3.2 Client-to-Server Control Frames
```json
{
  "type": "subscribe",
  "channels": [
    "sim:session:6f3e21b0-7e12-4099-a001-1c881a0290aa",
    "anomalies:SIMULATED_ENGINE"
  ]
}
```
Supported client frames: `auth`, `subscribe`, `unsubscribe`, `pong`.

### 3.3 Allowed Channel Namespaces
| Channel Pattern | Required Role | Events Emitted |
| :--- | :--- | :--- |
| `real:overview` | `operator` / `admin` | `agent.status`, `telemetry.real`, `anomaly.detected` (real only) |
| `real:agent:{agent_id}` | `operator` / `admin` | `telemetry.real`, `agent.status`, `command.completed` |
| `sim:session:{session_id}` | `operator` / `admin` / `demo_viewer` (owner) | `sim.tick`, `sim.fault_changed`, `anomaly.detected`, `incident.diagnosed` |
| `anomalies:{source_type}` | Role matching `source_type` | `anomaly.detected`, `incident.updated` |

---

## 4. Canonical Event Envelope & Payload Schemas

Every event delivered via **either** WebSockets or HTTP Polling shares one strict Pydantic v2 envelope:

```json
{
  "event_id": "evt_01JFK9X4A2B3C4D5E6F7",
  "cursor": 10482,
  "event_type": "sim.tick",
  "source_type": "SIMULATED_ENGINE",
  "emitted_at": "2026-12-21T15:26:01Z",
  "payload": {}
}
```

### 4.1 Event Catalog

#### 1. `telemetry.real` (`source_type = "REAL_AGENT"`)
```json
{
  "agent_id": "2c8d3e41-72b0-42a2-99e1-3b27e91f1a01",
  "device_id": "9a1c44e0-...",
  "recorded_at": "2026-12-21T15:26:00Z",
  "latency_avg_ms": 18.4,
  "jitter_ms": 2.3,
  "packet_loss_pct": 0.0,
  "gateway_rtt_ms": 1.9,
  "dns_rtt_ms": 14.2,
  "dns_rcode": "NOERROR",
  "internet_reachable": true,
  "throughput_rx_kbps": 1420.5,
  "throughput_tx_kbps": 310.2
}
```

#### 2. `agent.status` (`source_type = "REAL_AGENT"`)
```json
{
  "agent_id": "2c8d3e41-72b0-42a2-99e1-3b27e91f1a01",
  "previous_status": "ONLINE",
  "status": "OFFLINE",
  "last_heartbeat_at": "2026-12-21T15:25:25Z",
  "reason": "Missed 3 consecutive heartbeats (>30s)"
}
```

#### 3. `sim.tick` (`source_type = "SIMULATED_ENGINE"`)
```json
{
  "session_id": "6f3e21b0-7e12-4099-a001-1c881a0290aa",
  "tick": 27,
  "status": "RUNNING",
  "node_states": [
    { "node_key": "ep-workstation-1", "health": "DEGRADED", "latency_avg_ms": 196.2, "packet_loss_pct": 12.0, "dns_rcode": "NOERROR" },
    { "node_key": "rtr-core-1", "health": "CRITICAL", "utilization_pct": 98.4 }
  ],
  "link_states": [
    { "link_id": "7a4f1b20-...", "state": "DEGRADED", "utilization_pct": 98.4, "effective_latency_ms": 184.5, "effective_loss_pct": 11.8 }
  ]
}
```

#### 4. `sim.fault_changed` (`source_type = "SIMULATED_ENGINE"`)
```json
{
  "session_id": "6f3e21b0-7e12-4099-a001-1c881a0290aa",
  "action": "INJECTED",
  "fault_id": "e19a4f0c-912d-441b-91cd-221a8e41f009",
  "fault_type": "LINK_CONGESTION",
  "target_label": "rtr-core-1 -> srv-app-1",
  "tick": 26
}
```

#### 5. `anomaly.detected` (`REAL_AGENT` or `SIMULATED_ENGINE`)
```json
{
  "anomaly_id": "5b12a0f9-...",
  "session_id": "6f3e21b0-...",
  "device_id": "a012c9f1-...",
  "device_name": "ep-workstation-1",
  "anomaly_type": "LATENCY_AND_LOSS_SURGE",
  "severity": "HIGH",
  "detector_method": "ISOLATION_FOREST",
  "anomaly_score": 0.89
}
```

#### 6. `incident.diagnosed` (`REAL_AGENT` or `SIMULATED_ENGINE`)
```json
{
  "incident_id": "c4a9120e-...",
  "root_cause_category": "LINK_CONGESTION",
  "confidence_score": 0.912,
  "generation_mode": "GEMINI_GROUNDED",
  "severity": "HIGH"
}
```

---

## 5. Automatic HTTP Polling Fallback Design (`NFR-012`)

When operating in HTTP Polling Fallback mode (including all Embarko cloud sessions):

1. **Endpoint**:
   `GET /api/v1/realtime/poll?channels=sim:session:{id},anomalies:SIMULATED_ENGINE&after_cursor=10481&limit=50`
2. **Server Behavior**:
   - Enforces identical RBAC channel permissions as WebSocket subscriptions.
   - If a subscribed channel is an active simulation (`sim:session:{id}`), invokes `simulation_service.step_to_now(session_id)` so deterministic ticks advance monotonically even without a background worker loop.
   - Reads new events since `after_cursor` from PostgreSQL / bounded in-memory event ring and returns:
   ```json
   {
     "transport": "HTTP_POLLING",
     "next_cursor": 10484,
     "suggested_poll_interval_ms": 2000,
     "events": [ /* identical event envelopes as WS */ ]
   }
   ```
3. **Frontend Integration**:
   - A single `useRealtimeStream(channels)` hook wraps both WebSocket delivery and TanStack Query `refetchInterval` polling.
   - Incoming events from either transport feed the exact same Zustand store reducer and TanStack Query cache invalidator, pausing polling automatically when `document.visibilityState === 'hidden'` to conserve mobile battery and server CPU.
