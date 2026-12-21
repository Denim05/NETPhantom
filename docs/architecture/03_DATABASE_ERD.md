# NetPhantom — Database Entity-Relationship Diagram (ERD)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-03` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Companion Document** | [02_DATABASE_DESIGN.md](file:///d:/NETPhantom/docs/architecture/02_DATABASE_DESIGN.md) |

---

## 1. Master Entity-Relationship Diagram

The diagram below depicts all 16 normalized PostgreSQL tables, cardinality relationships, primary/foreign keys, and provenance isolation boundaries (`REAL_AGENT` vs. `SIMULATED_ENGINE`).

```mermaid
erDiagram
    users ||--o{ agent_registrations : "enrolls"
    users ||--o{ simulated_networks : "owns"
    users ||--o{ monitoring_sessions : "initiates"
    users ||--o{ agent_commands : "requests"

    agent_registrations ||--o| devices : "maps_real_host"
    agent_registrations ||--o{ monitoring_sessions : "runs_real_session"
    agent_registrations ||--o{ agent_commands : "executes"

    simulated_networks ||--|{ simulation_nodes : "contains"
    simulated_networks ||--o{ simulation_links : "connects"
    simulated_networks ||--o{ monitoring_sessions : "runs_sim_session"

    simulation_nodes ||--o| devices : "maps_virtual_node"
    simulation_nodes ||--o{ simulation_links : "source_of"
    simulation_nodes ||--o{ simulation_links : "target_of"
    simulation_nodes ||--o{ fault_scenarios : "node_fault_target"
    simulation_links ||--o{ fault_scenarios : "link_fault_target"

    monitoring_sessions ||--o{ fault_scenarios : "injects_hidden_truth"
    monitoring_sessions ||--o{ network_metrics : "records"
    monitoring_sessions ||--o{ anomalies : "detects"
    monitoring_sessions ||--o{ incidents : "raises"
    monitoring_sessions ||--o{ chat_messages : "scopes_chat"

    devices ||--o{ network_metrics : "measured_on"
    devices ||--o{ anomalies : "affected_entity"
    devices ||--o{ incidents : "suspected_root"

    incidents ||--o{ anomalies : "groups"
    incidents ||--|{ diagnostic_evidence : "cites"
    incidents ||--o{ ai_explanations : "explained_by"
    incidents ||--o{ chat_messages : "discusses"

    network_metrics ||--o{ diagnostic_evidence : "referenced_by"

    users {
        uuid id PK
        varchar email UK
        varchar display_name
        text password_hash
        user_role_enum role
        boolean is_active
        jsonb preferences
        timestamptz created_at
    }

    agent_registrations {
        uuid id PK
        uuid owner_user_id FK
        varchar agent_name
        char token_hash UK
        varchar token_prefix
        agent_status_enum status
        varchar agent_version
        jsonb capabilities
        boolean packet_inspection_opted_in
        jsonb probe_config
        timestamptz last_heartbeat_at
        timestamptz revoked_at
    }

    simulated_networks {
        uuid id PK
        uuid owner_user_id FK
        varchar name
        boolean is_preset
        varchar preset_key UK
        varchar schema_version
        int default_seed
        jsonb canvas_viewport
    }

    simulation_nodes {
        uuid id PK
        uuid network_id FK
        varchar node_key
        varchar label
        device_type_enum node_type
        varchar ip_label
        float pos_x
        float pos_y
        float base_latency_ms
        float capacity_mbps
        jsonb config
    }

    simulation_links {
        uuid id PK
        uuid network_id FK
        uuid source_node_id FK
        uuid target_node_id FK
        float bandwidth_mbps
        float base_latency_ms
        float base_jitter_ms
        float base_packet_loss_pct
        link_state_enum initial_state
    }

    devices {
        uuid id PK
        data_source_type source_type
        uuid agent_registration_id FK
        uuid simulation_node_id FK
        varchar name
        device_type_enum device_type
        varchar primary_ip
        varchar status
        timestamptz last_seen_at
    }

    monitoring_sessions {
        uuid id PK
        data_source_type source_type
        uuid agent_registration_id FK
        uuid simulated_network_id FK
        uuid created_by_user_id FK
        boolean is_demo_sandbox
        int prng_seed
        int current_tick
        session_status_enum status
        timestamptz started_at
        timestamptz last_activity_at
    }

    fault_scenarios {
        uuid id PK
        uuid session_id FK
        uuid target_node_id FK
        uuid target_link_id FK
        fault_type_enum fault_type
        jsonb parameters
        int injected_at_tick
        int cleared_at_tick
        boolean is_active
    }

    network_metrics {
        bigint id PK
        data_source_type source_type
        uuid session_id FK
        uuid device_id FK
        uuid batch_id
        int sequence_no
        timestamptz recorded_at
        float latency_avg_ms
        float jitter_ms
        float packet_loss_pct
        float gateway_rtt_ms
        float dns_rtt_ms
        varchar dns_rcode
        boolean internet_reachable
        float throughput_rx_kbps
        float throughput_tx_kbps
        float link_utilization_pct
        int connection_failures
        jsonb probe_details
    }

    agent_commands {
        uuid id PK
        uuid agent_registration_id FK
        uuid requested_by_user_id FK
        agent_command_type_enum command_type
        jsonb parameters
        command_status_enum status
        jsonb result_payload
    }

    anomalies {
        uuid id PK
        data_source_type source_type
        uuid session_id FK
        uuid device_id FK
        uuid incident_id FK
        varchar anomaly_type
        severity_enum severity
        workflow_status_enum status
        detector_method_enum detector_method
        float anomaly_score
        jsonb baseline_snapshot
        jsonb observed_snapshot
        jsonb feature_contributions
        timestamptz detected_at
    }

    incidents {
        uuid id PK
        data_source_type source_type
        uuid session_id FK
        uuid primary_device_id FK
        varchar title
        severity_enum severity
        workflow_status_enum status
        root_cause_category_enum root_cause_category
        numeric confidence_score
        jsonb confidence_breakdown
        jsonb hypotheses
        jsonb blast_radius
        timestamptz opened_at
    }

    diagnostic_evidence {
        uuid id PK
        uuid incident_id FK
        data_source_type source_type
        bigint metric_id FK
        varchar evidence_type
        varchar metric_name
        varchar observed_value
        varchar baseline_value
        float deviation_sigma
        numeric weight
        text summary_text
    }

    ai_explanations {
        uuid id PK
        uuid incident_id FK
        data_source_type source_type
        ai_generation_mode_enum generation_mode
        varchar model_name
        ai_explanation_type_enum explanation_type
        char evidence_bundle_hash
        jsonb structured_output
        text markdown_body
        jsonb troubleshooting_steps
    }

    chat_messages {
        uuid id PK
        uuid session_id FK
        uuid incident_id FK
        data_source_type source_type
        varchar role
        text content
        jsonb cited_evidence_ids
        ai_generation_mode_enum generation_mode
    }

    audit_logs {
        bigint id PK
        audit_actor_type_enum actor_type
        varchar actor_id
        varchar action
        varchar resource_type
        varchar resource_id
        inet ip_address
        uuid request_id
        jsonb metadata
        timestamptz created_at
    }
```

---

## 2. Provenance & Access-Boundary View

```mermaid
flowchart LR
    subgraph RealDomain["REAL_AGENT Provenance Path"]
        R1["agent_registrations"] --> R2["devices\n(source_type = REAL_AGENT)"]
        R1 --> R3["monitoring_sessions\n(source_type = REAL_AGENT)"]
        R3 --> R4["network_metrics\n(source_type = REAL_AGENT)"]
    end

    subgraph SimDomain["SIMULATED_ENGINE Provenance Path"]
        S1["simulated_networks\n+ simulation_nodes/links"] --> S2["devices\n(source_type = SIMULATED_ENGINE)"]
        S1 --> S3["monitoring_sessions\n(source_type = SIMULATED_ENGINE)"]
        S3 --> S4["network_metrics\n(source_type = SIMULATED_ENGINE)"]
        S3 --> GT["fault_scenarios\n(HIDDEN GROUND TRUTH)"]
    end

    subgraph DiagnosticDomain["Shared Engine — Isolated Per source_type"]
        D1["anomalies"] --> D2["incidents"]
        D2 --> D3["diagnostic_evidence"]
        D2 --> D4["ai_explanations"]
        D2 --> D5["chat_messages"]
    end

    R4 -->|"REAL_AGENT only"| D1
    S4 -->|"SIMULATED_ENGINE only"| D1
    GT -.->|"FORBIDDEN during RCA inference\n(Benchmark Harness Only)"| D2
```

---

## 3. Referential Integrity & Cascading Delete Summary

| Parent Table | Child Table | `ON DELETE` Policy | Rationale |
| :--- | :--- | :--- | :--- |
| `users` | `agent_registrations` | `RESTRICT` | Prevents accidental orphaning of active enrolled agents without revoking tokens first. |
| `users` | `simulated_networks` | `SET NULL` | Preserves shared/preset topologies even if an operator account is deactivated. |
| `simulated_networks` | `simulation_nodes`, `simulation_links` | `CASCADE` | Deleting a custom topology removes its child graph elements cleanly. |
| `monitoring_sessions` | `network_metrics`, `fault_scenarios`, `anomalies`, `incidents` | `CASCADE` | Retention pruning of expired/demo simulation runs cleans up dependent records atomically. |
| `incidents` | `diagnostic_evidence`, `ai_explanations` | `CASCADE` | Evidence and AI narratives belong strictly to their parent incident. |
| `network_metrics` | `diagnostic_evidence` | `SET NULL` | Preserves human-readable evidence citations (`observed_value`, `summary_text`) for 90 days even after 7-day raw telemetry retention prunes `network_metrics` (`NFR-009`). |
