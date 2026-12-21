# NetPhantom — PostgreSQL Database Design

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-02` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Database Engine** | PostgreSQL 16+ (Managed via SQLAlchemy 2 + Alembic) |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `DEC-001`, `ADR-004`, `ADR-009`, `FR-001`, `NFR-009`, `SEC-002`, `SEC-014` |

---

## 1. Design Principles & Provenance Enforcement

1. **Approved Database Compliance (`DEC-001`)**: Standard PostgreSQL 16+ is the sole approved database for local Docker Compose and cloud/Embarko deployments. No silent SQLite fallback is permitted.
2. **Third Normal Form (3NF) + Controlled JSONB**: Core relational keys, provenance enums, numeric time-series columns, and foreign keys are strictly typed relational columns for indexing and SQL `CHECK` integrity; semi-structured diagnostic payloads (interface arrays, confidence sub-factor maps, raw probe details) use indexed `JSONB`.
3. **Database-Enforced Provenance Separation (`FR-001`, `ADR-009`)**:
   - A custom PostgreSQL enum `data_source_type` (`'REAL_AGENT'`, `'SIMULATED_ENGINE'`) is mandatory (`NOT NULL`) on `devices`, `monitoring_sessions`, `network_metrics`, `anomalies`, `incidents`, `diagnostic_evidence`, `ai_explanations`, and `chat_messages`.
   - Mutual-exclusion `CHECK` constraints guarantee that a `REAL_AGENT` row can **never** link to a simulated network/node and a `SIMULATED_ENGINE` row can **never** link to a local agent registration.
4. **Blind-Evaluation Isolation (`SIM-008`)**: Injected faults live exclusively in `fault_scenarios`, which the PhantomAI service repository is architecturally forbidden from querying during diagnostic inference.
5. **UUIDv7 / UUIDv4 Primary Keys + `BIGINT` Identity for High-Volume Tables**: Domain entities use `UUID` primary keys (preventing sequential ID enumeration); high-write append tables (`network_metrics`, `audit_logs`) use `BIGINT GENERATED ALWAYS AS IDENTITY` for compact B-tree index locality.
6. **UTC Timestamps Everywhere**: Every timestamp uses `TIMESTAMPTZ` stored in UTC.

---

## 2. PostgreSQL Custom Enums

```sql
CREATE TYPE user_role_enum AS ENUM ('admin', 'operator');
CREATE TYPE data_source_type AS ENUM ('REAL_AGENT', 'SIMULATED_ENGINE');
CREATE TYPE agent_status_enum AS ENUM ('PENDING', 'ONLINE', 'DEGRADED', 'OFFLINE', 'REVOKED');
CREATE TYPE device_type_enum AS ENUM ('host', 'endpoint', 'router', 'server', 'dns_service');
CREATE TYPE link_state_enum AS ENUM ('UP', 'DEGRADED', 'DOWN');
CREATE TYPE session_status_enum AS ENUM ('RUNNING', 'PAUSED', 'STOPPED', 'COMPLETED', 'EXPIRED');
CREATE TYPE fault_type_enum AS ENUM (
    'DNS_FAILURE', 'PACKET_LOSS', 'LATENCY_SPIKE', 'LINK_CONGESTION', 'CONNECTION_FAILURE'
);
CREATE TYPE severity_enum AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE workflow_status_enum AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED');
CREATE TYPE detector_method_enum AS ENUM ('ISOLATION_FOREST', 'ZSCORE_FALLBACK', 'RULE_THRESHOLD');
CREATE TYPE root_cause_category_enum AS ENUM (
    'DNS_RESOLUTION_FAILURE',
    'LOCAL_GATEWAY_FAILURE',
    'UPSTREAM_WAN_OUTAGE',
    'LINK_CONGESTION',
    'PACKET_LOSS_DEGRADATION',
    'TARGET_SERVICE_FAILURE',
    'UNDETERMINED_INSUFFICIENT_EVIDENCE'
);
CREATE TYPE ai_generation_mode_enum AS ENUM ('GEMINI_GROUNDED', 'DETERMINISTIC_FALLBACK');
CREATE TYPE ai_explanation_type_enum AS ENUM (
    'ROOT_CAUSE_SUMMARY', 'TROUBLESHOOTING_GUIDE', 'DIAGNOSTIC_REPORT'
);
CREATE TYPE agent_command_type_enum AS ENUM ('PING_BURST', 'DNS_CHECK', 'GATEWAY_CHECK');
CREATE TYPE command_status_enum AS ENUM ('PENDING', 'DISPATCHED', 'COMPLETED', 'FAILED', 'EXPIRED');
CREATE TYPE audit_actor_type_enum AS ENUM ('USER', 'AGENT', 'DEMO_SANDBOX', 'SYSTEM');
```

---

## 3. Normalized Table Definitions (16 Tables)

### 3.1 `users` — Operator Accounts
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Unique operator ID |
| `email` | `VARCHAR(255)` | `UNIQUE NOT NULL` | Normalized lowercase |
| `display_name` | `VARCHAR(120)` | `NOT NULL` | UI display label |
| `password_hash` | `TEXT` | `NOT NULL` | Argon2id hash (`SEC-006`) |
| `role` | `user_role_enum` | `NOT NULL DEFAULT 'operator'` | RBAC role (`admin` / `operator`) |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Account disable flag |
| `preferences` | `JSONB` | `NOT NULL DEFAULT '{}'` | Timezone, density, reduced motion (`FR-031`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 3.2 `agent_registrations` — Local Monitoring Agent Registry & Credentials
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Agent registration ID |
| `owner_user_id` | `UUID` | `NOT NULL FK -> users(id) ON DELETE RESTRICT` | Enrolling operator |
| `agent_name` | `VARCHAR(120)` | `NOT NULL` | Human-readable label (e.g., `Laptop-Win11-Home`) |
| `token_hash` | `CHAR(64)` | `UNIQUE NOT NULL` | SHA-256 hex of >= 256-bit bearer token (`SEC-002`) |
| `token_prefix` | `VARCHAR(16)` | `NOT NULL` | Non-secret display prefix (e.g., `np_agt_9f2a...`) |
| `status` | `agent_status_enum` | `NOT NULL DEFAULT 'PENDING'` | Transitions to `OFFLINE` after > 30s without heartbeat |
| `agent_version` | `VARCHAR(32)` | `NULL` | Reported via heartbeat (`LM-012`) |
| `os_name` | `VARCHAR(64)` | `NULL` | e.g., `Windows` |
| `os_version` | `VARCHAR(128)` | `NULL` | e.g., `11.0.22631` |
| `capabilities` | `JSONB` | `NOT NULL DEFAULT '{}'` | `{icmp_raw, ping_fallback, dns, packet_meta}` (`LM-014`) |
| `packet_inspection_opted_in` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Strictly read-only mirror reported by local host (`SEC-004`) |
| `probe_config` | `JSONB` | `NOT NULL DEFAULT '{}'` | Validated probe targets & interval (`2s–60s`) (`FR-008`) |
| `last_heartbeat_at` | `TIMESTAMPTZ` | `NULL` | Last valid heartbeat timestamp |
| `revoked_at` | `TIMESTAMPTZ` | `NULL` | Non-null when revoked |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

- **Indexes**: `idx_agents_owner (owner_user_id)`, `idx_agents_status_hb (status, last_heartbeat_at)`.

### 3.3 `simulated_networks` — Saved Virtual Network Topologies
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Topology ID |
| `owner_user_id` | `UUID` | `NULL FK -> users(id) ON DELETE SET NULL` | `NULL` for built-in system presets / demo sandbox |
| `name` | `VARCHAR(140)` | `NOT NULL` | Scenario/topology display name |
| `description` | `TEXT` | `NOT NULL DEFAULT ''` | Purpose & learning summary |
| `is_preset` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | `TRUE` for the 5 curated benchmark presets (`SIM-007`) |
| `preset_key` | `VARCHAR(64)` | `UNIQUE NULL` | Stable slug (e.g., `dns-resolver-outage`) |
| `schema_version` | `VARCHAR(32)` | `NOT NULL DEFAULT 'netphantom.topology.v1'` | Export/import versioning (`SIM-012`) |
| `default_seed` | `INTEGER` | `NOT NULL DEFAULT 42` | Reproducible PRNG seed (`SIM-004`) |
| `canvas_viewport` | `JSONB` | `NOT NULL DEFAULT '{}'` | React Flow pan/zoom metadata |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 3.4 `simulation_nodes` — Virtual Nodes in a Topology
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Node ID |
| `network_id` | `UUID` | `NOT NULL FK -> simulated_networks(id) ON DELETE CASCADE` | Owning topology |
| `node_key` | `VARCHAR(64)` | `NOT NULL` | Stable node handle within topology (e.g., `rtr-core-1`) |
| `label` | `VARCHAR(120)` | `NOT NULL` | Display label |
| `node_type` | `device_type_enum` | `NOT NULL CHECK (node_type IN ('endpoint','router','server','dns_service'))` | 4 core virtual types (`SIM-002`) |
| `ip_label` | `VARCHAR(64)` | `NOT NULL` | Virtual IPv4/CIDR label (e.g., `10.10.0.1`) |
| `pos_x` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 0` | React Flow X coordinate |
| `pos_y` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 0` | React Flow Y coordinate |
| `base_latency_ms` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 1.0 CHECK (base_latency_ms >= 0)` | Internal processing delay |
| `capacity_mbps` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 1000.0 CHECK (capacity_mbps > 0)` | Forwarding/service capacity |
| `config` | `JSONB` | `NOT NULL DEFAULT '{}'` | e.g., `default_dns_node_key`, `target_server_keys`, `traffic_demand_mbps` |

- **Constraints**: `UNIQUE (network_id, node_key)`.

### 3.5 `simulation_links` — Virtual Links Between Simulation Nodes
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Link ID |
| `network_id` | `UUID` | `NOT NULL FK -> simulated_networks(id) ON DELETE CASCADE` | Owning topology |
| `source_node_id` | `UUID` | `NOT NULL FK -> simulation_nodes(id) ON DELETE CASCADE` | Endpoint A |
| `target_node_id` | `UUID` | `NOT NULL FK -> simulation_nodes(id) ON DELETE CASCADE` | Endpoint B |
| `bandwidth_mbps` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 100.0 CHECK (bandwidth_mbps > 0)` | Link capacity (`SIM-003`) |
| `base_latency_ms` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 5.0 CHECK (base_latency_ms >= 0)` | Propagation delay |
| `base_jitter_ms` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 0.5 CHECK (base_jitter_ms >= 0)` | Baseline delay variance |
| `base_packet_loss_pct` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 0.0 CHECK (base_packet_loss_pct BETWEEN 0 AND 100)` | Baseline drop % |
| `initial_state` | `link_state_enum` | `NOT NULL DEFAULT 'UP'` | Starting operational state |

- **Constraints**: `CHECK (source_node_id <> target_node_id)`, `UNIQUE (network_id, source_node_id, target_node_id)`.

### 3.6 `devices` — Provenance-Isolated Endpoint & Node Inventory
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Canonical device/entity ID |
| `source_type` | `data_source_type` | `NOT NULL` | `REAL_AGENT` or `SIMULATED_ENGINE` |
| `agent_registration_id` | `UUID` | `UNIQUE NULL FK -> agent_registrations(id) ON DELETE CASCADE` | Populated ONLY if `REAL_AGENT` |
| `simulation_node_id` | `UUID` | `UNIQUE NULL FK -> simulation_nodes(id) ON DELETE CASCADE` | Populated ONLY if `SIMULATED_ENGINE` |
| `name` | `VARCHAR(140)` | `NOT NULL` | Display name |
| `device_type` | `device_type_enum` | `NOT NULL` | `host` for real agent; `endpoint/router/server/dns_service` for sim |
| `primary_ip` | `VARCHAR(64)` | `NULL` | Reported local IP or virtual IP label |
| `os_platform` | `VARCHAR(64)` | `NULL` | `Windows 11` or `Virtual` |
| `metadata` | `JSONB` | `NOT NULL DEFAULT '{}'` | Interfaces snapshot, tags, anonymized MAC |
| `status` | `VARCHAR(32)` | `NOT NULL DEFAULT 'OFFLINE'` | Current health state |
| `last_seen_at` | `TIMESTAMPTZ` | `NULL` | Last verified metric/tick timestamp |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

- **Provenance Constraint**:
  ```sql
  CONSTRAINT chk_devices_provenance CHECK (
      (source_type = 'REAL_AGENT' AND agent_registration_id IS NOT NULL AND simulation_node_id IS NULL)
      OR
      (source_type = 'SIMULATED_ENGINE' AND simulation_node_id IS NOT NULL AND agent_registration_id IS NULL)
  )
  ```
- **Indexes**: `idx_devices_source_status (source_type, status)`.

### 3.7 `monitoring_sessions` — Active & Historical Monitoring / Simulation Runs
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Session / Run ID |
| `source_type` | `data_source_type` | `NOT NULL` | Provenance lock |
| `agent_registration_id` | `UUID` | `NULL FK -> agent_registrations(id) ON DELETE CASCADE` | Set ONLY for `REAL_AGENT` |
| `simulated_network_id` | `UUID` | `NULL FK -> simulated_networks(id) ON DELETE CASCADE` | Set ONLY for `SIMULATED_ENGINE` |
| `created_by_user_id` | `UUID` | `NULL FK -> users(id) ON DELETE SET NULL` | `NULL` for anonymous Demo Sandbox runs |
| `is_demo_sandbox` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Identifies Demo Sandbox runs (`DEC-003`) |
| `prng_seed` | `INTEGER` | `NULL` | Deterministic seed for simulation runs (`SIM-004`) |
| `tick_interval_ms` | `INTEGER` | `NOT NULL DEFAULT 1000 CHECK (tick_interval_ms BETWEEN 200 AND 60000)` | Tick or probe cadence |
| `speed_multiplier` | `DOUBLE PRECISION` | `NOT NULL DEFAULT 1.0 CHECK (speed_multiplier IN (1.0, 2.0, 5.0))` | Simulation playback speed (`SIM-009`) |
| `current_tick` | `INTEGER` | `NOT NULL DEFAULT 0` | Monotonic simulation tick counter |
| `sensitivity_profile` | `VARCHAR(24)` | `NOT NULL DEFAULT 'balanced'` | `conservative` / `balanced` / `sensitive` (`FR-022`) |
| `status` | `session_status_enum` | `NOT NULL DEFAULT 'RUNNING'` | Auto-pauses after 15m idle (`SIM-009`) |
| `started_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `last_activity_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Used for idle auto-pause |
| `ended_at` | `TIMESTAMPTZ` | `NULL` | |

- **Provenance Constraint**:
  ```sql
  CONSTRAINT chk_sessions_provenance CHECK (
      (source_type = 'REAL_AGENT' AND agent_registration_id IS NOT NULL AND simulated_network_id IS NULL AND is_demo_sandbox = FALSE)
      OR
      (source_type = 'SIMULATED_ENGINE' AND simulated_network_id IS NOT NULL AND agent_registration_id IS NULL)
  )
  ```
- **Indexes**: `idx_sessions_source_status (source_type, status, last_activity_at DESC)`.

### 3.8 `fault_scenarios` — Injected Simulation Faults (Hidden Ground Truth)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Fault injection ID |
| `session_id` | `UUID` | `NOT NULL FK -> monitoring_sessions(id) ON DELETE CASCADE` | Must reference a `SIMULATED_ENGINE` session |
| `target_node_id` | `UUID` | `NULL FK -> simulation_nodes(id) ON DELETE CASCADE` | Node-level fault target |
| `target_link_id` | `UUID` | `NULL FK -> simulation_links(id) ON DELETE CASCADE` | Link-level fault target |
| `fault_type` | `fault_type_enum` | `NOT NULL` | 5 core fault types (`SIM-005`) |
| `parameters` | `JSONB` | `NOT NULL DEFAULT '{}'` | e.g., `{"loss_pct": 25}`, `{"added_ms": 180}`, `{"rcode": "SERVFAIL"}` |
| `injected_at_tick` | `INTEGER` | `NOT NULL` | Tick when fault began |
| `cleared_at_tick` | `INTEGER` | `NULL` | Tick when fault cleared |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Active modifier flag |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

- **Constraints**: `CHECK ((target_node_id IS NOT NULL AND target_link_id IS NULL) OR (target_node_id IS NULL AND target_link_id IS NOT NULL))`.
- **Architectural Access Policy (`SIM-008`)**: Only `SimulationService` and the offline CI benchmark harness (`SIM-011`) may read `fault_scenarios`. `PhantomDetect` and `PhantomAI` services have **zero repository access** to this table.

### 3.9 `network_metrics` — Core Telemetry Time-Series
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PK` | Compact sequential key |
| `source_type` | `data_source_type` | `NOT NULL` | Provenance lock (`FR-001`) |
| `session_id` | `UUID` | `NOT NULL FK -> monitoring_sessions(id) ON DELETE CASCADE` | Owning monitoring or simulation session |
| `device_id` | `UUID` | `NOT NULL FK -> devices(id) ON DELETE CASCADE` | Measured real host or simulated node |
| `batch_id` | `UUID` | `NULL` | Agent idempotency key (`LM-009`, `NFR-011`) |
| `sequence_no` | `INTEGER` | `NULL` | Position inside batch / tick number |
| `recorded_at` | `TIMESTAMPTZ` | `NOT NULL` | Host/sim measurement timestamp (UTC) |
| `ingested_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Server receipt timestamp (UTC) |
| `latency_avg_ms` | `DOUBLE PRECISION` | `NULL CHECK (latency_avg_ms >= 0)` | Average RTT (null if 100% loss) |
| `latency_p95_ms` | `DOUBLE PRECISION` | `NULL CHECK (latency_p95_ms >= 0)` | 95th percentile RTT |
| `jitter_ms` | `DOUBLE PRECISION` | `NULL CHECK (jitter_ms >= 0)` | Delay variation |
| `packet_loss_pct` | `DOUBLE PRECISION` | `NULL CHECK (packet_loss_pct BETWEEN 0 AND 100)` | Measured loss percentage |
| `gateway_rtt_ms` | `DOUBLE PRECISION` | `NULL CHECK (gateway_rtt_ms >= 0)` | Default gateway RTT |
| `gateway_loss_pct` | `DOUBLE PRECISION` | `NULL CHECK (gateway_loss_pct BETWEEN 0 AND 100)` | Default gateway packet loss |
| `dns_rtt_ms` | `DOUBLE PRECISION` | `NULL CHECK (dns_rtt_ms >= 0)` | DNS query duration |
| `dns_rcode` | `VARCHAR(16)` | `NULL` | `NOERROR`, `NXDOMAIN`, `SERVFAIL`, `TIMEOUT` |
| `dns_resolver` | `VARCHAR(64)` | `NULL` | Queried resolver IP/node |
| `internet_reachable` | `BOOLEAN` | `NULL` | Multi-target WAN check result |
| `throughput_rx_kbps` | `DOUBLE PRECISION` | `NULL CHECK (throughput_rx_kbps >= 0)` | Inbound throughput |
| `throughput_tx_kbps` | `DOUBLE PRECISION` | `NULL CHECK (throughput_tx_kbps >= 0)` | Outbound throughput |
| `interface_errors` | `BIGINT` | `NULL CHECK (interface_errors >= 0)` | NIC errin/errout/drops delta |
| `link_utilization_pct` | `DOUBLE PRECISION` | `NULL CHECK (link_utilization_pct BETWEEN 0 AND 100)` | Link saturation (simulated or NIC speed ratio) |
| `connection_failures` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (connection_failures >= 0)` | Failed connect/timeout count |
| `probe_details` | `JSONB` | `NOT NULL DEFAULT '{}'` | Per-interface array, fallback DNS comparison, hop timings, optional P2 header counts |

- **Indexes**:
  - `uq_metrics_agent_batch UNIQUE (session_id, batch_id, sequence_no) WHERE batch_id IS NOT NULL` (enforces zero-duplicate offline replay per `NFR-011`).
  - `idx_metrics_source_device_time (source_type, device_id, recorded_at DESC)` (serves Local Monitor, PhantomTrace, ML baseline windowing, and Analytics).
  - `idx_metrics_session_time (session_id, recorded_at DESC)` (serves active simulation feeds and polling cursors).
  - `idx_metrics_recorded_brin USING BRIN (recorded_at)` (fast retention pruning per `NFR-009`).

### 3.10 `agent_commands` — Allowlisted On-Demand Read-Only Checks
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Command ID |
| `agent_registration_id` | `UUID` | `NOT NULL FK -> agent_registrations(id) ON DELETE CASCADE` | Target agent |
| `requested_by_user_id` | `UUID` | `NOT NULL FK -> users(id) ON DELETE RESTRICT` | Operator |
| `command_type` | `agent_command_type_enum` | `NOT NULL` | Strictly allowlisted read-only checks (`LM-013`) |
| `parameters` | `JSONB` | `NOT NULL DEFAULT '{}'` | Validated target domain/IP & packet count cap |
| `status` | `command_status_enum` | `NOT NULL DEFAULT 'PENDING'` | Lifecycle state |
| `result_payload` | `JSONB` | `NULL` | Structured probe response |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `completed_at` | `TIMESTAMPTZ` | `NULL` | |

### 3.11 `incidents` — Correlated Diagnostic Incidents & Root Causes
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Incident ID |
| `source_type` | `data_source_type` | `NOT NULL` | Provenance lock |
| `session_id` | `UUID` | `NOT NULL FK -> monitoring_sessions(id) ON DELETE CASCADE` | Owning session |
| `primary_device_id` | `UUID` | `NULL FK -> devices(id) ON DELETE SET NULL` | Suspected root device/node |
| `title` | `VARCHAR(200)` | `NOT NULL` | Concise deterministic title |
| `severity` | `severity_enum` | `NOT NULL` | Highest correlated severity |
| `status` | `workflow_status_enum` | `NOT NULL DEFAULT 'OPEN'` | Lifecycle state |
| `root_cause_category` | `root_cause_category_enum` | `NOT NULL` | Deterministic RCA classification (`AI-003`) |
| `confidence_score` | `NUMERIC(4,3)` | `NOT NULL CHECK (confidence_score BETWEEN 0 AND 1)` | Computed solely by Python (`AI-005`) |
| `confidence_breakdown` | `JSONB` | `NOT NULL` | `{signal_strength, corroborating_checks, topology_consistency, sample_sufficiency}` |
| `hypotheses` | `JSONB` | `NOT NULL DEFAULT '[]'` | Ranked primary & secondary hypotheses |
| `blast_radius` | `JSONB` | `NOT NULL DEFAULT '{}'` | NetworkX subgraph (`root_node`, `affected_nodes[]`, `affected_edges[]`) |
| `opened_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `resolved_at` | `TIMESTAMPTZ` | `NULL` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

- **Indexes**: `idx_incidents_source_status_time (source_type, status, opened_at DESC)`, `idx_incidents_cause (source_type, root_cause_category)`.

### 3.12 `anomalies` — Detected ML & Statistical Anomalies
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Anomaly ID |
| `source_type` | `data_source_type` | `NOT NULL` | Provenance lock |
| `session_id` | `UUID` | `NOT NULL FK -> monitoring_sessions(id) ON DELETE CASCADE` | Owning session |
| `device_id` | `UUID` | `NOT NULL FK -> devices(id) ON DELETE CASCADE` | Affected entity |
| `incident_id` | `UUID` | `NULL FK -> incidents(id) ON DELETE SET NULL` | Linked parent incident |
| `anomaly_type` | `VARCHAR(64)` | `NOT NULL` | e.g., `LATENCY_SPIKE`, `DNS_TIMEOUT_BURST`, `PACKET_LOSS_SURGE` |
| `severity` | `severity_enum` | `NOT NULL` | |
| `status` | `workflow_status_enum` | `NOT NULL DEFAULT 'OPEN'` | |
| `detector_method` | `detector_method_enum` | `NOT NULL` | `ISOLATION_FOREST` / `ZSCORE_FALLBACK` / `RULE_THRESHOLD` |
| `anomaly_score` | `DOUBLE PRECISION` | `NOT NULL` | Normalized `[0.0, 1.0]` anomaly severity score |
| `baseline_snapshot` | `JSONB` | `NOT NULL` | Rolling mean/std/IQR values (`FR-021`) |
| `observed_snapshot` | `JSONB` | `NOT NULL` | Exact observed values at detection |
| `feature_contributions` | `JSONB` | `NOT NULL` | Per-feature deviation weights |
| `detected_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

- **Indexes**: `idx_anomalies_source_status_time (source_type, status, detected_at DESC)`, `idx_anomalies_incident (incident_id)`.

### 3.13 `diagnostic_evidence` — Cited Evidence Records
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Evidence citation ID |
| `incident_id` | `UUID` | `NOT NULL FK -> incidents(id) ON DELETE CASCADE` | Parent incident |
| `source_type` | `data_source_type` | `NOT NULL` | Must match `incidents.source_type` |
| `metric_id` | `BIGINT` | `NULL FK -> network_metrics(id) ON DELETE SET NULL` | Exact raw metric row pointer |
| `evidence_type` | `VARCHAR(64)` | `NOT NULL` | e.g., `METRIC_DEVIATION`, `DNS_FAILURE`, `GATEWAY_HEALTHY`, `TOPOLOGY_CORRELATION` |
| `metric_name` | `VARCHAR(64)` | `NOT NULL` | e.g., `dns_rtt_ms`, `packet_loss_pct` |
| `observed_value` | `VARCHAR(128)` | `NOT NULL` | Exact observed value with unit |
| `baseline_value` | `VARCHAR(128)` | `NULL` | Expected rolling baseline |
| `deviation_sigma` | `DOUBLE PRECISION` | `NULL` | Z-score magnitude |
| `weight` | `NUMERIC(4,3)` | `NOT NULL` | Contribution weight to RCA score |
| `summary_text` | `TEXT` | `NOT NULL` | Deterministic factual evidence sentence |
| `recorded_at` | `TIMESTAMPTZ` | `NOT NULL` | Original observation time |

- **Indexes**: `idx_evidence_incident (incident_id)`.

### 3.14 `ai_explanations` — Grounded Gemini & Deterministic Fallback Outputs
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Explanation/Report ID |
| `incident_id` | `UUID` | `NOT NULL FK -> incidents(id) ON DELETE CASCADE` | Parent incident |
| `source_type` | `data_source_type` | `NOT NULL` | Provenance lock |
| `generation_mode` | `ai_generation_mode_enum` | `NOT NULL` | `GEMINI_GROUNDED` or `DETERMINISTIC_FALLBACK` (`AI-008`) |
| `model_name` | `VARCHAR(64)` | `NULL` | Populated from `GEMINI_MODEL` when Gemini used |
| `explanation_type` | `ai_explanation_type_enum` | `NOT NULL` | Summary, guide, or full diagnostic report |
| `evidence_bundle_hash` | `CHAR(64)` | `NOT NULL` | SHA-256 of `DiagnosticEvidenceBundle` JSON used as input |
| `structured_output` | `JSONB` | `NOT NULL` | Pydantic-validated structured sections |
| `markdown_body` | `TEXT` | `NOT NULL` | Exportable Markdown narrative |
| `troubleshooting_steps` | `JSONB` | `NOT NULL` | Ordered read-only checklist (`AI-009`) |
| `latency_ms` | `INTEGER` | `NOT NULL DEFAULT 0` | Generation latency |
| `token_usage` | `JSONB` | `NULL` | `{prompt_tokens, output_tokens}` when Gemini used |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 3.15 `chat_messages` — Scoped PhantomAI Conversational Assistant History
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | Message ID |
| `session_id` | `UUID` | `NOT NULL FK -> monitoring_sessions(id) ON DELETE CASCADE` | Context boundary |
| `incident_id` | `UUID` | `NULL FK -> incidents(id) ON DELETE CASCADE` | Optional specific incident scope |
| `source_type` | `data_source_type` | `NOT NULL` | Provenance lock |
| `role` | `VARCHAR(16)` | `NOT NULL CHECK (role IN ('user', 'assistant'))` | Turn speaker |
| `content` | `TEXT` | `NOT NULL` | Message text |
| `cited_evidence_ids` | `JSONB` | `NOT NULL DEFAULT '[]'` | Evidence UUIDs cited by assistant |
| `generation_mode` | `ai_generation_mode_enum` | `NULL` | Set on `assistant` turns |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

- **Indexes**: `idx_chat_scope_time (session_id, incident_id, created_at ASC)`.

### 3.16 `audit_logs` — Append-Only Security & Operational Audit Trail
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PK` | Sequential audit entry |
| `actor_type` | `audit_actor_type_enum` | `NOT NULL` | `USER`, `AGENT`, `DEMO_SANDBOX`, `SYSTEM` |
| `actor_id` | `VARCHAR(64)` | `NOT NULL` | User UUID, Agent UUID, or `demo` |
| `action` | `VARCHAR(80)` | `NOT NULL` | e.g., `AGENT_ENROLLED`, `AGENT_TOKEN_REVOKED`, `LOGIN_FAILED`, `PACKET_OPTIN_DETECTED` |
| `resource_type` | `VARCHAR(64)` | `NOT NULL` | Target table/entity |
| `resource_id` | `VARCHAR(64)` | `NULL` | Target entity UUID |
| `ip_address` | `INET` | `NULL` | Client source IP |
| `request_id` | `UUID` | `NOT NULL` | Correlated HTTP request ID |
| `metadata` | `JSONB` | `NOT NULL DEFAULT '{}'` | Non-secret contextual fields |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

- **Indexes**: `idx_audit_created (created_at DESC)`, `idx_audit_action (action, created_at DESC)`.

---

## 4. Retention, Pruning & Indexing Strategy (`NFR-009`, `ADR-004`)

| Table / Scope | Default Retention | Cleanup Trigger | Index Supporting Fast Delete |
| :--- | :--- | :--- | :--- |
| `network_metrics` (`REAL_AGENT`) | 7 days (configurable) | Scheduled cleanup task (`embarko.json` cron / Docker cron) | `idx_metrics_recorded_brin` |
| `network_metrics` (`SIMULATED_ENGINE`) | 72 hours (24h for `is_demo_sandbox=TRUE`) | Scheduled cleanup task | `idx_metrics_session_time` |
| `incidents`, `diagnostic_evidence`, `ai_explanations` | 90 days (sample preset retained) | Scheduled cleanup task | `idx_incidents_source_status_time` |
| `audit_logs` | 180 days (append-only) | Manual admin archive | `idx_audit_created` |

### Cross-Table Provenance Consistency Rule
In addition to row-level `CHECK` constraints on `devices` and `monitoring_sessions`, the Backend Repository Layer validates before every insert that `network_metrics.source_type == monitoring_sessions.source_type == devices.source_type`, and `incidents.source_type == diagnostic_evidence.source_type == ai_explanations.source_type`, raising an immediate domain error (`PROVENANCE_MISMATCH`) if ever violated.
