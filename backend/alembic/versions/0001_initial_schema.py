"""Initial 16-table PostgreSQL schema with strict REAL_AGENT vs SIMULATED_ENGINE isolation.

Revision ID: 0001_initial_schema
Revises: None
Create Date: 2026-12-21
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


ENUM_DEFINITIONS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("user_role_enum", ("admin", "operator")),
    ("data_source_type", ("REAL_AGENT", "SIMULATED_ENGINE")),
    ("agent_status_enum", ("PENDING", "ONLINE", "DEGRADED", "OFFLINE", "REVOKED")),
    ("device_type_enum", ("host", "endpoint", "router", "server", "dns_service")),
    ("link_state_enum", ("UP", "DEGRADED", "DOWN")),
    ("session_status_enum", ("RUNNING", "PAUSED", "STOPPED", "COMPLETED", "EXPIRED")),
    (
        "fault_type_enum",
        (
            "DNS_FAILURE",
            "PACKET_LOSS",
            "LATENCY_SPIKE",
            "LINK_CONGESTION",
            "CONNECTION_FAILURE",
        ),
    ),
    ("severity_enum", ("LOW", "MEDIUM", "HIGH", "CRITICAL")),
    ("workflow_status_enum", ("OPEN", "INVESTIGATING", "RESOLVED", "DISMISSED")),
    ("detector_method_enum", ("ISOLATION_FOREST", "ZSCORE_FALLBACK", "RULE_THRESHOLD")),
    (
        "root_cause_category_enum",
        (
            "DNS_RESOLUTION_FAILURE",
            "LOCAL_GATEWAY_FAILURE",
            "UPSTREAM_WAN_OUTAGE",
            "LINK_CONGESTION",
            "PACKET_LOSS_DEGRADATION",
            "TARGET_SERVICE_FAILURE",
            "UNDETERMINED_INSUFFICIENT_EVIDENCE",
        ),
    ),
    ("ai_generation_mode_enum", ("GEMINI_GROUNDED", "DETERMINISTIC_FALLBACK")),
    (
        "ai_explanation_type_enum",
        ("ROOT_CAUSE_SUMMARY", "TROUBLESHOOTING_GUIDE", "DIAGNOSTIC_REPORT"),
    ),
    ("agent_command_type_enum", ("PING_BURST", "DNS_CHECK", "GATEWAY_CHECK")),
    ("command_status_enum", ("PENDING", "DISPATCHED", "COMPLETED", "FAILED", "EXPIRED")),
    ("audit_actor_type_enum", ("USER", "AGENT", "DEMO_SANDBOX", "SYSTEM")),
)


def _enum_col(name: str, values: tuple[str, ...]) -> postgresql.ENUM:
    return postgresql.ENUM(*values, name=name, create_type=False)


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")

    for enum_name, values in ENUM_DEFINITIONS:
        quoted_vals = ", ".join(f"'{v}'" for v in values)
        op.execute(f"CREATE TYPE {enum_name} AS ENUM ({quoted_vals})")

    enums = {name: _enum_col(name, vals) for name, vals in ENUM_DEFINITIONS}

    # 1. users
    op.create_table(
        "users",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column(
            "role",
            enums["user_role_enum"],
            nullable=False,
            server_default=sa.text("'operator'"),
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "preferences",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )

    # 2. agent_registrations
    op.create_table(
        "agent_registrations",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "owner_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("agent_name", sa.String(120), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("token_prefix", sa.String(16), nullable=False),
        sa.Column(
            "status",
            enums["agent_status_enum"],
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column("agent_version", sa.String(32), nullable=True),
        sa.Column("os_name", sa.String(64), nullable=True),
        sa.Column("os_version", sa.String(128), nullable=True),
        sa.Column(
            "capabilities",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "packet_inspection_opted_in",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "probe_config",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("last_heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("idx_agents_owner", "agent_registrations", ["owner_user_id"])
    op.create_index("idx_agents_status_hb", "agent_registrations", ["status", "last_heartbeat_at"])

    # 3. simulated_networks
    op.create_table(
        "simulated_networks",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "owner_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=sa.text("''")),
        sa.Column("is_preset", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("preset_key", sa.String(64), nullable=True, unique=True),
        sa.Column(
            "schema_version",
            sa.String(32),
            nullable=False,
            server_default=sa.text("'netphantom.topology.v1'"),
        ),
        sa.Column("default_seed", sa.Integer(), nullable=False, server_default=sa.text("42")),
        sa.Column(
            "canvas_viewport",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )

    # 4. simulation_nodes
    op.create_table(
        "simulation_nodes",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "network_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulated_networks.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("node_key", sa.String(64), nullable=False),
        sa.Column("label", sa.String(120), nullable=False),
        sa.Column("node_type", enums["device_type_enum"], nullable=False),
        sa.Column("ip_label", sa.String(64), nullable=False),
        sa.Column("pos_x", sa.Double(), nullable=False, server_default=sa.text("0")),
        sa.Column("pos_y", sa.Double(), nullable=False, server_default=sa.text("0")),
        sa.Column("base_latency_ms", sa.Double(), nullable=False, server_default=sa.text("1.0")),
        sa.Column("capacity_mbps", sa.Double(), nullable=False, server_default=sa.text("1000.0")),
        sa.Column(
            "config",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.UniqueConstraint("network_id", "node_key", name="uq_sim_nodes_network_key"),
        sa.CheckConstraint(
            "node_type IN ('endpoint', 'router', 'server', 'dns_service')",
            name="ck_simulation_nodes_sim_node_type_valid",
        ),
        sa.CheckConstraint(
            "base_latency_ms >= 0", name="ck_simulation_nodes_sim_node_latency_nonneg"
        ),
        sa.CheckConstraint("capacity_mbps > 0", name="ck_simulation_nodes_sim_node_capacity_pos"),
    )

    # 5. simulation_links
    op.create_table(
        "simulation_links",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "network_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulated_networks.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "source_node_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulation_nodes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "target_node_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulation_nodes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("bandwidth_mbps", sa.Double(), nullable=False, server_default=sa.text("100.0")),
        sa.Column("base_latency_ms", sa.Double(), nullable=False, server_default=sa.text("5.0")),
        sa.Column("base_jitter_ms", sa.Double(), nullable=False, server_default=sa.text("0.5")),
        sa.Column(
            "base_packet_loss_pct", sa.Double(), nullable=False, server_default=sa.text("0.0")
        ),
        sa.Column(
            "initial_state",
            enums["link_state_enum"],
            nullable=False,
            server_default=sa.text("'UP'"),
        ),
        sa.CheckConstraint(
            "source_node_id <> target_node_id", name="ck_simulation_links_sim_link_no_self_loop"
        ),
        sa.CheckConstraint("bandwidth_mbps > 0", name="ck_simulation_links_sim_link_bw_pos"),
        sa.CheckConstraint(
            "base_latency_ms >= 0", name="ck_simulation_links_sim_link_latency_nonneg"
        ),
        sa.CheckConstraint(
            "base_jitter_ms >= 0", name="ck_simulation_links_sim_link_jitter_nonneg"
        ),
        sa.CheckConstraint(
            "base_packet_loss_pct BETWEEN 0 AND 100",
            name="ck_simulation_links_sim_link_loss_range",
        ),
        sa.UniqueConstraint(
            "network_id", "source_node_id", "target_node_id", name="uq_sim_links_endpoints"
        ),
    )

    # 6. devices (strict REAL_AGENT vs SIMULATED_ENGINE provenance CHECK)
    op.create_table(
        "devices",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column(
            "agent_registration_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("agent_registrations.id", ondelete="CASCADE"),
            nullable=True,
            unique=True,
        ),
        sa.Column(
            "simulation_node_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulation_nodes.id", ondelete="CASCADE"),
            nullable=True,
            unique=True,
        ),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("device_type", enums["device_type_enum"], nullable=False),
        sa.Column("primary_ip", sa.String(64), nullable=True),
        sa.Column("os_platform", sa.String(64), nullable=True),
        sa.Column(
            "metadata",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("status", sa.String(32), nullable=False, server_default=sa.text("'OFFLINE'")),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "(source_type = 'REAL_AGENT' AND agent_registration_id IS NOT NULL "
            "AND simulation_node_id IS NULL) OR "
            "(source_type = 'SIMULATED_ENGINE' AND simulation_node_id IS NOT NULL "
            "AND agent_registration_id IS NULL)",
            name="ck_devices_devices_provenance",
        ),
    )
    op.create_index("idx_devices_source_status", "devices", ["source_type", "status"])

    # 7. monitoring_sessions (strict REAL_AGENT vs SIMULATED_ENGINE provenance CHECK)
    op.create_table(
        "monitoring_sessions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column(
            "agent_registration_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("agent_registrations.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "simulated_network_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulated_networks.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "created_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("is_demo_sandbox", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("prng_seed", sa.Integer(), nullable=True),
        sa.Column("tick_interval_ms", sa.Integer(), nullable=False, server_default=sa.text("1000")),
        sa.Column("speed_multiplier", sa.Double(), nullable=False, server_default=sa.text("1.0")),
        sa.Column("current_tick", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column(
            "sensitivity_profile",
            sa.String(24),
            nullable=False,
            server_default=sa.text("'balanced'"),
        ),
        sa.Column(
            "status",
            enums["session_status_enum"],
            nullable=False,
            server_default=sa.text("'RUNNING'"),
        ),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "last_activity_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "(source_type = 'REAL_AGENT' AND agent_registration_id IS NOT NULL "
            "AND simulated_network_id IS NULL AND is_demo_sandbox = FALSE) OR "
            "(source_type = 'SIMULATED_ENGINE' AND simulated_network_id IS NOT NULL "
            "AND agent_registration_id IS NULL)",
            name="ck_monitoring_sessions_sessions_provenance",
        ),
        sa.CheckConstraint(
            "tick_interval_ms BETWEEN 200 AND 60000",
            name="ck_monitoring_sessions_sessions_tick_bounds",
        ),
        sa.CheckConstraint(
            "speed_multiplier IN (1.0, 2.0, 5.0)",
            name="ck_monitoring_sessions_sessions_speed_enum",
        ),
    )
    op.create_index(
        "idx_sessions_source_status",
        "monitoring_sessions",
        ["source_type", "status", sa.text("last_activity_at DESC")],
    )

    # 8. fault_scenarios (hidden ground truth for SIMULATED_ENGINE sessions only)
    op.create_table(
        "fault_scenarios",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "target_node_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulation_nodes.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "target_link_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("simulation_links.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("fault_type", enums["fault_type_enum"], nullable=False),
        sa.Column(
            "parameters",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("injected_at_tick", sa.Integer(), nullable=False),
        sa.Column("cleared_at_tick", sa.Integer(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "(target_node_id IS NOT NULL AND target_link_id IS NULL) OR "
            "(target_node_id IS NULL AND target_link_id IS NOT NULL)",
            name="ck_fault_scenarios_fault_single_target",
        ),
    )
    op.create_index("idx_faults_session_active", "fault_scenarios", ["session_id", "is_active"])

    # 9. network_metrics
    op.create_table(
        "network_metrics",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "device_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("devices.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("batch_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("sequence_no", sa.Integer(), nullable=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "ingested_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("latency_avg_ms", sa.Double(), nullable=True),
        sa.Column("latency_p95_ms", sa.Double(), nullable=True),
        sa.Column("jitter_ms", sa.Double(), nullable=True),
        sa.Column("packet_loss_pct", sa.Double(), nullable=True),
        sa.Column("gateway_rtt_ms", sa.Double(), nullable=True),
        sa.Column("gateway_loss_pct", sa.Double(), nullable=True),
        sa.Column("dns_rtt_ms", sa.Double(), nullable=True),
        sa.Column("dns_rcode", sa.String(16), nullable=True),
        sa.Column("dns_resolver", sa.String(64), nullable=True),
        sa.Column("internet_reachable", sa.Boolean(), nullable=True),
        sa.Column("throughput_rx_kbps", sa.Double(), nullable=True),
        sa.Column("throughput_tx_kbps", sa.Double(), nullable=True),
        sa.Column("interface_errors", sa.BigInteger(), nullable=True),
        sa.Column("link_utilization_pct", sa.Double(), nullable=True),
        sa.Column("connection_failures", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column(
            "probe_details",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.CheckConstraint(
            "latency_avg_ms IS NULL OR latency_avg_ms >= 0",
            name="ck_network_metrics_metrics_lat_nonneg",
        ),
        sa.CheckConstraint(
            "latency_p95_ms IS NULL OR latency_p95_ms >= 0",
            name="ck_network_metrics_metrics_p95_nonneg",
        ),
        sa.CheckConstraint(
            "jitter_ms IS NULL OR jitter_ms >= 0", name="ck_network_metrics_metrics_jitter_nonneg"
        ),
        sa.CheckConstraint(
            "packet_loss_pct IS NULL OR packet_loss_pct BETWEEN 0 AND 100",
            name="ck_network_metrics_metrics_loss_range",
        ),
        sa.CheckConstraint(
            "gateway_rtt_ms IS NULL OR gateway_rtt_ms >= 0",
            name="ck_network_metrics_metrics_gw_rtt_nonneg",
        ),
        sa.CheckConstraint(
            "gateway_loss_pct IS NULL OR gateway_loss_pct BETWEEN 0 AND 100",
            name="ck_network_metrics_metrics_gw_loss_range",
        ),
        sa.CheckConstraint(
            "dns_rtt_ms IS NULL OR dns_rtt_ms >= 0", name="ck_network_metrics_metrics_dns_nonneg"
        ),
        sa.CheckConstraint(
            "throughput_rx_kbps IS NULL OR throughput_rx_kbps >= 0",
            name="ck_network_metrics_metrics_rx_nonneg",
        ),
        sa.CheckConstraint(
            "throughput_tx_kbps IS NULL OR throughput_tx_kbps >= 0",
            name="ck_network_metrics_metrics_tx_nonneg",
        ),
        sa.CheckConstraint(
            "interface_errors IS NULL OR interface_errors >= 0",
            name="ck_network_metrics_metrics_err_nonneg",
        ),
        sa.CheckConstraint(
            "link_utilization_pct IS NULL OR link_utilization_pct BETWEEN 0 AND 100",
            name="ck_network_metrics_metrics_util_range",
        ),
        sa.CheckConstraint(
            "connection_failures >= 0", name="ck_network_metrics_metrics_conn_fail_nonneg"
        ),
    )
    op.create_index(
        "uq_metrics_agent_batch",
        "network_metrics",
        ["session_id", "batch_id", "sequence_no"],
        unique=True,
        postgresql_where=sa.text("batch_id IS NOT NULL"),
    )
    op.create_index(
        "idx_metrics_source_device_time",
        "network_metrics",
        ["source_type", "device_id", sa.text("recorded_at DESC")],
    )
    op.create_index(
        "idx_metrics_session_time",
        "network_metrics",
        ["session_id", sa.text("recorded_at DESC")],
    )
    op.create_index(
        "idx_metrics_recorded_brin",
        "network_metrics",
        ["recorded_at"],
        postgresql_using="brin",
    )

    # 10. agent_commands
    op.create_table(
        "agent_commands",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "agent_registration_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("agent_registrations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "requested_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("command_type", enums["agent_command_type_enum"], nullable=False),
        sa.Column(
            "parameters",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "status",
            enums["command_status_enum"],
            nullable=False,
            server_default=sa.text("'PENDING'"),
        ),
        sa.Column("result_payload", postgresql.JSONB(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "idx_agent_commands_agent_status", "agent_commands", ["agent_registration_id", "status"]
    )

    # 11. incidents
    op.create_table(
        "incidents",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "primary_device_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("devices.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("severity", enums["severity_enum"], nullable=False),
        sa.Column(
            "status",
            enums["workflow_status_enum"],
            nullable=False,
            server_default=sa.text("'OPEN'"),
        ),
        sa.Column("root_cause_category", enums["root_cause_category_enum"], nullable=False),
        sa.Column("confidence_score", sa.Numeric(4, 3), nullable=False),
        sa.Column("confidence_breakdown", postgresql.JSONB(), nullable=False),
        sa.Column(
            "hypotheses",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "blast_radius",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "opened_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "confidence_score BETWEEN 0 AND 1", name="ck_incidents_incidents_conf_range"
        ),
    )
    op.create_index(
        "idx_incidents_source_status_time",
        "incidents",
        ["source_type", "status", sa.text("opened_at DESC")],
    )
    op.create_index("idx_incidents_cause", "incidents", ["source_type", "root_cause_category"])

    # 12. anomalies
    op.create_table(
        "anomalies",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "device_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("devices.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "incident_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("incidents.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("anomaly_type", sa.String(64), nullable=False),
        sa.Column("severity", enums["severity_enum"], nullable=False),
        sa.Column(
            "status",
            enums["workflow_status_enum"],
            nullable=False,
            server_default=sa.text("'OPEN'"),
        ),
        sa.Column("detector_method", enums["detector_method_enum"], nullable=False),
        sa.Column("anomaly_score", sa.Double(), nullable=False),
        sa.Column("baseline_snapshot", postgresql.JSONB(), nullable=False),
        sa.Column("observed_snapshot", postgresql.JSONB(), nullable=False),
        sa.Column("feature_contributions", postgresql.JSONB(), nullable=False),
        sa.Column(
            "detected_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "idx_anomalies_source_status_time",
        "anomalies",
        ["source_type", "status", sa.text("detected_at DESC")],
    )
    op.create_index("idx_anomalies_incident", "anomalies", ["incident_id"])

    # 13. diagnostic_evidence
    op.create_table(
        "diagnostic_evidence",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "incident_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("incidents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column(
            "metric_id",
            sa.BigInteger(),
            sa.ForeignKey("network_metrics.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("evidence_type", sa.String(64), nullable=False),
        sa.Column("metric_name", sa.String(64), nullable=False),
        sa.Column("observed_value", sa.String(128), nullable=False),
        sa.Column("baseline_value", sa.String(128), nullable=True),
        sa.Column("deviation_sigma", sa.Double(), nullable=True),
        sa.Column("weight", sa.Numeric(4, 3), nullable=False),
        sa.Column("summary_text", sa.Text(), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("idx_evidence_incident", "diagnostic_evidence", ["incident_id"])

    # 14. ai_explanations
    op.create_table(
        "ai_explanations",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "incident_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("incidents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column("generation_mode", enums["ai_generation_mode_enum"], nullable=False),
        sa.Column("model_name", sa.String(64), nullable=True),
        sa.Column("explanation_type", enums["ai_explanation_type_enum"], nullable=False),
        sa.Column("evidence_bundle_hash", sa.String(64), nullable=False),
        sa.Column("structured_output", postgresql.JSONB(), nullable=False),
        sa.Column("markdown_body", sa.Text(), nullable=False),
        sa.Column("troubleshooting_steps", postgresql.JSONB(), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("token_usage", postgresql.JSONB(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("idx_ai_explanations_incident", "ai_explanations", ["incident_id"])

    # 15. chat_messages
    op.create_table(
        "chat_messages",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("monitoring_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "incident_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("incidents.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("source_type", enums["data_source_type"], nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column(
            "cited_evidence_ids",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("generation_mode", enums["ai_generation_mode_enum"], nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "role IN ('user', 'assistant')", name="ck_chat_messages_chat_role_valid"
        ),
    )
    op.create_index(
        "idx_chat_scope_time",
        "chat_messages",
        ["session_id", "incident_id", sa.text("created_at ASC")],
    )

    # 16. audit_logs
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), primary_key=True),
        sa.Column("actor_type", enums["audit_actor_type_enum"], nullable=False),
        sa.Column("actor_id", sa.String(64), nullable=False),
        sa.Column("action", sa.String(80), nullable=False),
        sa.Column("resource_type", sa.String(64), nullable=False),
        sa.Column("resource_id", sa.String(64), nullable=True),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("request_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "metadata",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("idx_audit_created", "audit_logs", [sa.text("created_at DESC")])
    op.create_index("idx_audit_action", "audit_logs", ["action", sa.text("created_at DESC")])

    # Cross-table SQL provenance isolation triggers (FR-001, ADR-011)
    # Dedicated per-shape PL/pgSQL functions so every NEW.* column reference is statically valid.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_session_and_device_provenance()
        RETURNS TRIGGER AS $$
        DECLARE
            sess_src data_source_type;
            dev_src data_source_type;
        BEGIN
            SELECT source_type INTO sess_src FROM monitoring_sessions WHERE id = NEW.session_id;
            IF sess_src IS NULL OR sess_src <> NEW.source_type THEN
                RAISE EXCEPTION 'PROVENANCE_MISMATCH: %.source_type (%) != monitoring_sessions.source_type (%)',
                    TG_TABLE_NAME, NEW.source_type, sess_src
                    USING ERRCODE = 'check_violation';
            END IF;

            SELECT source_type INTO dev_src FROM devices WHERE id = NEW.device_id;
            IF dev_src IS NULL OR dev_src <> NEW.source_type THEN
                RAISE EXCEPTION 'PROVENANCE_MISMATCH: %.source_type (%) != devices.source_type (%)',
                    TG_TABLE_NAME, NEW.source_type, dev_src
                    USING ERRCODE = 'check_violation';
            END IF;

            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_incident_provenance()
        RETURNS TRIGGER AS $$
        DECLARE
            sess_src data_source_type;
            dev_src data_source_type;
        BEGIN
            SELECT source_type INTO sess_src FROM monitoring_sessions WHERE id = NEW.session_id;
            IF sess_src IS NULL OR sess_src <> NEW.source_type THEN
                RAISE EXCEPTION 'PROVENANCE_MISMATCH: incidents.source_type (%) != monitoring_sessions.source_type (%)',
                    NEW.source_type, sess_src
                    USING ERRCODE = 'check_violation';
            END IF;

            IF NEW.primary_device_id IS NOT NULL THEN
                SELECT source_type INTO dev_src FROM devices WHERE id = NEW.primary_device_id;
                IF dev_src IS NULL OR dev_src <> NEW.source_type THEN
                    RAISE EXCEPTION 'PROVENANCE_MISMATCH: incidents.source_type (%) != primary_device.source_type (%)',
                        NEW.source_type, dev_src
                        USING ERRCODE = 'check_violation';
                END IF;
            END IF;

            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_chat_provenance()
        RETURNS TRIGGER AS $$
        DECLARE
            sess_src data_source_type;
            inc_src data_source_type;
        BEGIN
            SELECT source_type INTO sess_src FROM monitoring_sessions WHERE id = NEW.session_id;
            IF sess_src IS NULL OR sess_src <> NEW.source_type THEN
                RAISE EXCEPTION 'PROVENANCE_MISMATCH: chat_messages.source_type (%) != monitoring_sessions.source_type (%)',
                    NEW.source_type, sess_src
                    USING ERRCODE = 'check_violation';
            END IF;

            IF NEW.incident_id IS NOT NULL THEN
                SELECT source_type INTO inc_src FROM incidents WHERE id = NEW.incident_id;
                IF inc_src IS NULL OR inc_src <> NEW.source_type THEN
                    RAISE EXCEPTION 'PROVENANCE_MISMATCH: chat_messages.source_type (%) != incidents.source_type (%)',
                        NEW.source_type, inc_src
                        USING ERRCODE = 'check_violation';
                END IF;
            END IF;

            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_evidence_provenance()
        RETURNS TRIGGER AS $$
        DECLARE
            inc_src data_source_type;
            met_src data_source_type;
        BEGIN
            SELECT source_type INTO inc_src FROM incidents WHERE id = NEW.incident_id;
            IF inc_src IS NULL OR inc_src <> NEW.source_type THEN
                RAISE EXCEPTION 'PROVENANCE_MISMATCH: diagnostic_evidence.source_type (%) != incidents.source_type (%)',
                    NEW.source_type, inc_src
                    USING ERRCODE = 'check_violation';
            END IF;

            IF NEW.metric_id IS NOT NULL THEN
                SELECT source_type INTO met_src FROM network_metrics WHERE id = NEW.metric_id;
                IF met_src IS NULL OR met_src <> NEW.source_type THEN
                    RAISE EXCEPTION 'PROVENANCE_MISMATCH: diagnostic_evidence.source_type (%) != network_metrics.source_type (%)',
                        NEW.source_type, met_src
                        USING ERRCODE = 'check_violation';
                END IF;
            END IF;

            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_ai_explanation_provenance()
        RETURNS TRIGGER AS $$
        DECLARE
            inc_src data_source_type;
        BEGIN
            SELECT source_type INTO inc_src FROM incidents WHERE id = NEW.incident_id;
            IF inc_src IS NULL OR inc_src <> NEW.source_type THEN
                RAISE EXCEPTION 'PROVENANCE_MISMATCH: ai_explanations.source_type (%) != incidents.source_type (%)',
                    NEW.source_type, inc_src
                    USING ERRCODE = 'check_violation';
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION enforce_fault_simulated_only()
        RETURNS TRIGGER AS $$
        DECLARE
            sess_src data_source_type;
        BEGIN
            SELECT source_type INTO sess_src FROM monitoring_sessions WHERE id = NEW.session_id;
            IF sess_src IS DISTINCT FROM 'SIMULATED_ENGINE' THEN
                RAISE EXCEPTION 'PROVENANCE_MISMATCH: fault_scenarios may only attach to SIMULATED_ENGINE sessions'
                    USING ERRCODE = 'check_violation';
            END IF;
            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )

    for tbl in ("network_metrics", "anomalies"):
        op.execute(
            f"""
            CREATE TRIGGER trg_{tbl}_provenance
            BEFORE INSERT OR UPDATE ON {tbl}
            FOR EACH ROW EXECUTE FUNCTION enforce_session_and_device_provenance();
            """
        )

    op.execute(
        """
        CREATE TRIGGER trg_incidents_provenance
        BEFORE INSERT OR UPDATE ON incidents
        FOR EACH ROW EXECUTE FUNCTION enforce_incident_provenance();
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_chat_messages_provenance
        BEFORE INSERT OR UPDATE ON chat_messages
        FOR EACH ROW EXECUTE FUNCTION enforce_chat_provenance();
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_diagnostic_evidence_provenance
        BEFORE INSERT OR UPDATE ON diagnostic_evidence
        FOR EACH ROW EXECUTE FUNCTION enforce_evidence_provenance();
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_ai_explanations_provenance
        BEFORE INSERT OR UPDATE ON ai_explanations
        FOR EACH ROW EXECUTE FUNCTION enforce_ai_explanation_provenance();
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_fault_scenarios_sim_only
        BEFORE INSERT OR UPDATE ON fault_scenarios
        FOR EACH ROW EXECUTE FUNCTION enforce_fault_simulated_only();
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_fault_scenarios_sim_only ON fault_scenarios")
    op.execute("DROP TRIGGER IF EXISTS trg_ai_explanations_provenance ON ai_explanations")
    op.execute("DROP TRIGGER IF EXISTS trg_diagnostic_evidence_provenance ON diagnostic_evidence")
    op.execute("DROP TRIGGER IF EXISTS trg_chat_messages_provenance ON chat_messages")
    op.execute("DROP TRIGGER IF EXISTS trg_incidents_provenance ON incidents")
    op.execute("DROP TRIGGER IF EXISTS trg_anomalies_provenance ON anomalies")
    op.execute("DROP TRIGGER IF EXISTS trg_network_metrics_provenance ON network_metrics")

    op.execute("DROP FUNCTION IF EXISTS enforce_fault_simulated_only()")
    op.execute("DROP FUNCTION IF EXISTS enforce_ai_explanation_provenance()")
    op.execute("DROP FUNCTION IF EXISTS enforce_evidence_provenance()")
    op.execute("DROP FUNCTION IF EXISTS enforce_chat_provenance()")
    op.execute("DROP FUNCTION IF EXISTS enforce_incident_provenance()")
    op.execute("DROP FUNCTION IF EXISTS enforce_session_and_device_provenance()")

    for table_name in (
        "audit_logs",
        "chat_messages",
        "ai_explanations",
        "diagnostic_evidence",
        "anomalies",
        "incidents",
        "agent_commands",
        "network_metrics",
        "fault_scenarios",
        "monitoring_sessions",
        "devices",
        "simulation_links",
        "simulation_nodes",
        "simulated_networks",
        "agent_registrations",
        "users",
    ):
        op.drop_table(table_name)

    for enum_name, _ in reversed(ENUM_DEFINITIONS):
        op.execute(f"DROP TYPE IF EXISTS {enum_name}")
