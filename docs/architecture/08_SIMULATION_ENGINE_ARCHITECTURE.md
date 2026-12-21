# NetPhantom — Virtual Network Simulation Engine Architecture (`PhantomSim`)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-08` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Package Path** | `backend/app/simulation/` (Decoupled Pure-Python Package) |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `SIM-001`–`SIM-012`, `FR-013`–`FR-016`, `NFR-007`, `NFR-018` |

---

## 1. Design Goals & Architectural Isolation

**PhantomSim** is a standalone, deterministic discrete-time network simulation engine written in pure Python + **NetworkX**.

- **Zero Web/DB Coupling (`SIM-001`, `NFR-018`)**: `backend/app/simulation/` imports ONLY Python stdlib, `networkx`, `numpy`, and Pydantic v2 models. It can be instantiated, stepped 1,000 ticks, and verified in Pytest with zero FastAPI or PostgreSQL dependency.
- **Deterministic Reproducibility (`SIM-004`)**: Every `SimulationWorld` instance holds its own isolated `random.Random(seed)` (never mutating Python's global RNG). Given identical topology, seed, and fault schedule, every tick produces identical numeric telemetry down to floating-point determinism.
- **Strict Ground-Truth Blindness (`SIM-008`)**: Active fault specs reside inside the simulation runtime and `fault_scenarios` table. The exported `TickTelemetryFrame` passed to PostgreSQL (`network_metrics`) and `PhantomAI` contains **only observable metrics**—never fault labels or fault IDs.

---

## 2. NetworkX Graph Representation (`SIM-002`, `SIM-003`)

A topology is compiled into an undirected weighted `networkx.Graph` `G = (V, E)` where:

### 2.1 Node Attributes (`V`)
| `node_type` | Role in Tick Routing | Key Parameters |
| :--- | :--- | :--- |
| `endpoint` | Traffic originator; issues periodic DNS lookups and target server requests each tick. | `ip_label`, `dns_node_key`, `target_server_keys[]`, `traffic_demand_mbps`, `base_latency_ms` |
| `router` | Intermediate forwarding hop; aggregates traversing flows and computes forwarding capacity pressure. | `ip_label`, `capacity_mbps`, `base_latency_ms`, `is_gateway` |
| `server` | Application destination responding to endpoint flows. | `ip_label`, `capacity_mbps`, `base_latency_ms` |
| `dns_service` | Authoritative/recursive resolver servicing endpoint domain lookups before server flow establishment. | `ip_label`, `base_latency_ms`, `default_rcode="NOERROR"` |

### 2.2 Link Attributes (`E`)
Each edge `(u, v)` stores:
- `link_id` (UUID), `bandwidth_mbps` (> 0), `base_latency_ms` (>= 0), `base_jitter_ms` (>= 0), `base_packet_loss_pct` (`0.0–100.0`), `state` (`UP` | `DEGRADED` | `DOWN`).
- Dynamic per-tick state: `active_load_mbps`, `utilization_pct`, `effective_latency_ms`, `effective_jitter_ms`, `effective_loss_pct`, `effective_state`.

### 2.3 Validation Guardrails (`SIM-010`, `NFR-007`)
- Hard caps: **<= 50 nodes**, **<= 100 links** per topology (ensuring `<= 150 ms` per tick compute budget).
- Rejects self-loops, negative latency/bandwidth, invalid loss %, duplicate `node_key`s.
- Emits non-blocking warnings for isolated nodes or endpoints without a reachable `dns_service`.

---

## 3. Deterministic Simulation Tick Algorithm (`step()`)

Each discrete tick `t` executes in **5 deterministic phases** (O((V + E) log V) per tick):

```mermaid
flowchart LR
    P1["Phase 1\nApply Active Fault\nModifiers to Graph"] --> P2["Phase 2\nRoute Resolution\n(NetworkX Shortest Path)"]
    P2 --> P3["Phase 3\nAggregate Link Load\n& Queueing Congestion"]
    P3 --> P4["Phase 4\nEnd-to-End DNS &\nEndpoint Metric Rollup"]
    P4 --> P5["Phase 5\nEmit Provenance-Tagged\nTickTelemetryFrame"]
```

### Phase 1 — Apply Active Fault Modifiers
Create an operational copy of edge/node effective attributes for tick `t` (never mutating base topology):
- Apply node/link `DOWN` overrides (`CONNECTION_FAILURE`).
- Apply additive latency/jitter (`LATENCY_SPIKE`), additive packet loss (`PACKET_LOSS`), DNS RCODE/delay overrides (`DNS_FAILURE`), and synthetic traffic load injection (`LINK_CONGESTION`).

### Phase 2 — Active Path Computation (NetworkX)
Construct an operational subgraph `G_up` containing only `state != DOWN` nodes and links, weighted by `effective_latency_ms`:
- For each `endpoint e`:
  1. Compute shortest path `P_dns(e)` from `e` to its configured `dns_service` (if reachable).
  2. Compute shortest path `P_srv(e, s)` from `e` to each configured target `server s` (if reachable).
  3. Identify first-hop router on `P_srv` as `e`'s `local_gateway`.

### Phase 3 — Link Load Aggregation & M/M/1-Inspired Congestion Math
For every active flow traversing each edge `(u, v)` in `G_up`:
1. Sum traversing endpoint demand (`traffic_demand_mbps` × slight seeded diurnal jitter `±5%`) plus any active `LINK_CONGESTION` load multiplier into `active_load_mbps(u, v)`.
2. Compute utilization ratio `rho = active_load_mbps / bandwidth_mbps` (`utilization_pct = min(100.0, rho * 100)`).
3. Compute queueing delay and tail-drop packet loss when `rho > 0.70`:
   - If `rho <= 0.70`: `queue_delay_ms = 0`, `congestion_loss_pct = 0`.
   - If `0.70 < rho < 0.98`: smooth nonlinear queueing curve `queue_delay_ms = queue_scale * ((rho - 0.70) / (1.0 - rho))` (capped at `queue_buffer_ms`, default 250 ms) and `jitter += 0.25 * queue_delay_ms`.
   - If `rho >= 0.98`: link buffer saturates → `queue_delay_ms = queue_buffer_ms`, tail-drop packet loss `congestion_loss_pct = min(65.0, (rho - 0.95) * 80.0)`, link `effective_state = DEGRADED`.

### Phase 4 — Multi-Hop Propagation & Metric Composition (`SIM-006`)
For each `endpoint e`:
1. **Local Gateway Check**: Measure RTT & loss across first hop `(e, gateway)` — allows PhantomAI to distinguish local LAN failure from upstream WAN/DNS failure.
2. **DNS Resolution Rollup**:
   - If `P_dns(e)` does not exist (network partition or DNS node `DOWN`): `dns_rcode = "TIMEOUT"`, `dns_rtt_ms = null`.
   - Else if `dns_service` has active `DNS_FAILURE`: apply configured fault (`TIMEOUT`, `SERVFAIL`, `NXDOMAIN`, or high resolver delay).
   - Else: `dns_rtt_ms = sum(edge_latency on P_dns) + dns_node.base_latency_ms + seeded_noise`; effective DNS path loss determines chance of `TIMEOUT`.
3. **End-to-End Path Rollup (Multiplicative Survival Probability)**:
   - Total path latency: `L_path = sum(effective_latency_ms on P_srv) + sum(node_processing_ms)`.
   - Total path jitter: `J_path = sqrt(sum(effective_jitter_ms^2 on P_srv))`.
   - Total path packet loss: `Loss_path = 1 - prod(1 - effective_loss_i / 100)` (converted back to `0–100%`).
   - **DNS-to-Connection Coupling**: When `dns_rcode != "NOERROR"`, simulated hostname-based application flows record elevated `connection_failures` even while direct IP gateway RTT remains healthy—mirroring real-world networking behavior so PhantomAI can accurately diagnose DNS failure!

### Phase 5 — Emit Observable `TickTelemetryFrame`
Emit `source_type = "SIMULATED_ENGINE"` records for all endpoints, routers, servers, and DNS nodes plus link health visual states (`UP` / `DEGRADED` / `DOWN`) for React Flow animations—containing **zero ground-truth fault tags**.

---

## 4. Five Core Fault Injection Modes (`SIM-005`)

| # | Fault Type | Valid Targets | Parameters | Observable Symptom Signature (Without Reading Ground Truth) |
| :-: | :--- | :--- | :--- | :--- |
| **1** | `DNS_FAILURE` | `dns_service` node | `mode` (`TIMEOUT`\|`SERVFAIL`\|`NXDOMAIN`\|`SLOW`), `added_delay_ms`, `failure_rate_pct` | High `dns_rtt_ms` or non-`NOERROR` RCODE + rising `connection_failures`, while `gateway_rtt_ms` and direct link loss remain normal. |
| **2** | `PACKET_LOSS` | Any link or router | `loss_pct` (`1–100`), `bursty` (`bool`) | Elevated `packet_loss_pct` across all endpoints traversing the faulty link, without high link utilization (`< 70%`). |
| **3** | `LATENCY_SPIKE` | Any link or router/server | `added_ms` (`10–2000`), `added_jitter_ms` (`0–500`) | Sharp spike in `latency_avg_ms` and `jitter_ms` on traversing flows while `packet_loss_pct` and `utilization_pct` remain low. |
| **4** | `LINK_CONGESTION` | Any link or router | `traffic_load_multiplier` (`1.1–3.0`), `queue_buffer_ms` (`50–500`) | High `link_utilization_pct` (`> 85%`) paired with correlated queueing `latency_avg_ms`, `jitter_ms`, AND tail-drop `packet_loss_pct`. |
| **5** | `CONNECTION_FAILURE` | Any node or link | `hard_down` (`true`) | Link/node removed from `G_up`; affected downstream nodes see `100%` loss / `internet_reachable=false` / `connection_failures` surge (if no alternate path exists) or sudden hop-path reroute if redundant path exists. |

---

## 5. Five Curated Benchmark Scenario Presets (`SIM-007`)

| Preset Key | Topology Summary | Pre-Configured Learning / Demo Fault | Expected PhantomAI Root Cause |
| :--- | :--- | :--- | :--- |
| `healthy-baseline-lan` | 2 Endpoints → Access Router → Core Router → DNS + App Server | None (healthy control baseline) | No incident / Healthy |
| `dns-resolver-outage` | 3 Endpoints → Office Router → Primary DNS + Web/DB Servers | `DNS_FAILURE` (`TIMEOUT` 100%) on Primary DNS | `DNS_RESOLUTION_FAILURE` |
| `wan-gateway-congestion` | 3 Endpoints → Edge Gateway → Congested WAN Link → Cloud Server + DNS | `LINK_CONGESTION` (`1.45x` load) on Edge→WAN link | `LINK_CONGESTION` |
| `intermittent-access-loss` | 2 Endpoints → Wi-Fi AP Router → Core Router → App Server + DNS | `PACKET_LOSS` (28% bursty) on Endpoint-1 access link | `PACKET_LOSS_DEGRADATION` |
| `cascading-core-outage` | 4 Endpoints (2 subnets) → 2 Access Routers → Core Router → Cloud Server + DNS | `CONNECTION_FAILURE` on Core Router | `UPSTREAM_WAN_OUTAGE` / shared core choke point blast radius across all 4 endpoints |

---

## 6. Request-Driven Catch-Up Stepping (Embarko Single-Process Resilience)

To work seamlessly both in local WebSocket servers AND under Embarko's CPU-limited single-process HTTP polling runtime:
- `SimulationService` records `last_tick_wall_time` and `tick_interval_ms` per active `RUNNING` session.
- On every async loop iteration OR incoming HTTP poll/read, `step_to_now()` computes `missed_ticks = min(10, floor((now - last_tick_wall_time) * speed_multiplier / tick_interval_ms))` and steps the deterministic engine forward safely, updating `last_activity_at`.
- Any `RUNNING` session with zero client polls/WS subscribers for `> 15 minutes` automatically transitions to `PAUSED` (`SIM-009`, `RSK-010`).

---

## 7. Blind Accuracy Evaluation Harness (`SIM-011`)

Located in `backend/app/simulation/evaluator.py` (executed strictly in Pytest / CI—never imported by production routes):
1. Instantiates each of the 5 presets with fixed seeds (`42`, `101`, `202`).
2. Steps 25 healthy ticks (warm baseline), then injects the target fault and steps 15 fault ticks.
3. Passes ONLY the observable telemetry stream + static topology graph to `PhantomAI.pipeline.analyze()` (zero access to `fault_scenarios`).
4. Asserts predicted `root_cause_category` and `blast_radius` match ground truth across `>= 85%` of test cases (`AC-012`).
