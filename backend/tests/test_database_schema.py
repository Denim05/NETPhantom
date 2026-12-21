"""Live PostgreSQL 16 schema, migration, and negative provenance constraint tests (FR-001/ADR-011).

Executes directly against PostgreSQL 16 (never SQLite) to verify all 16 normalized tables,
SQL CHECK constraints, partial unique indexes, and cross-table provenance isolation triggers.
"""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import generate_agent_token, hash_password
from app.db.engine import dispose_engine, get_session_factory
from app.models import (
    AgentCommand,
    AgentRegistration,
    AIExplanation,
    Anomaly,
    AuditLog,
    ChatMessage,
    Device,
    DiagnosticEvidence,
    FaultScenario,
    Incident,
    MonitoringSession,
    NetworkMetric,
    SimulatedNetwork,
    SimulationLink,
    SimulationNode,
    User,
)
from app.models.enums import (
    AgentCommandType,
    AIExplanationType,
    AIGenerationMode,
    AuditActorType,
    DataSourceType,
    DetectorMethod,
    DeviceType,
    FaultType,
    RootCauseCategory,
    Severity,
    UserRole,
)

EXPECTED_TABLES = {
    "users",
    "agent_registrations",
    "simulated_networks",
    "simulation_nodes",
    "simulation_links",
    "devices",
    "monitoring_sessions",
    "fault_scenarios",
    "network_metrics",
    "agent_commands",
    "incidents",
    "anomalies",
    "diagnostic_evidence",
    "ai_explanations",
    "chat_messages",
    "audit_logs",
}


@pytest.fixture
async def db_session() -> AsyncSession:
    """Provide a PostgreSQL 16 AsyncSession wrapped in an outer transaction rolled back per test."""
    settings = Settings(app_env="test")
    factory = get_session_factory(settings)
    async with factory() as session:
        yield session
        await session.rollback()
    await dispose_engine()


async def _create_real_and_sim_fixtures(session: AsyncSession) -> dict[str, object]:
    """Create one clean REAL_AGENT fixture chain and one clean SIMULATED_ENGINE chain."""
    suffix = uuid4().hex[:8]
    user = User(
        email=f"op-{suffix}@netphantom.test",
        display_name="Test Operator",
        password_hash=hash_password("OperatorPass!123"),
        role=UserRole.ADMIN,
    )
    session.add(user)
    await session.flush()

    _, token_hash, token_prefix = generate_agent_token()
    agent = AgentRegistration(
        owner_user_id=user.id,
        agent_name=f"Win11-Host-{suffix}",
        token_hash=token_hash,
        token_prefix=token_prefix,
    )
    session.add(agent)
    await session.flush()

    real_device = Device(
        source_type=DataSourceType.REAL_AGENT,
        agent_registration_id=agent.id,
        name=f"Win11-Host-{suffix}",
        device_type=DeviceType.HOST,
        primary_ip="192.168.1.42",
        os_platform="Windows 11",
    )
    real_session = MonitoringSession(
        source_type=DataSourceType.REAL_AGENT,
        agent_registration_id=agent.id,
        created_by_user_id=user.id,
        is_demo_sandbox=False,
    )
    session.add_all([real_device, real_session])

    sim_net = SimulatedNetwork(
        owner_user_id=user.id,
        name=f"Test Topology {suffix}",
        preset_key=f"test-preset-{suffix}",
        default_seed=42,
    )
    session.add(sim_net)
    await session.flush()

    node_ep = SimulationNode(
        network_id=sim_net.id,
        node_key="ep-1",
        label="Workstation 1",
        node_type=DeviceType.ENDPOINT,
        ip_label="10.10.0.10",
    )
    node_rtr = SimulationNode(
        network_id=sim_net.id,
        node_key="rtr-1",
        label="Core Router",
        node_type=DeviceType.ROUTER,
        ip_label="10.10.0.1",
    )
    session.add_all([node_ep, node_rtr])
    await session.flush()

    sim_link = SimulationLink(
        network_id=sim_net.id,
        source_node_id=node_ep.id,
        target_node_id=node_rtr.id,
        bandwidth_mbps=100.0,
        base_latency_ms=4.0,
    )
    sim_device = Device(
        source_type=DataSourceType.SIMULATED_ENGINE,
        simulation_node_id=node_ep.id,
        name="Workstation 1",
        device_type=DeviceType.ENDPOINT,
        primary_ip="10.10.0.10",
        os_platform="Virtual",
    )
    sim_session = MonitoringSession(
        source_type=DataSourceType.SIMULATED_ENGINE,
        simulated_network_id=sim_net.id,
        is_demo_sandbox=True,
        prng_seed=42,
    )
    session.add_all([sim_link, sim_device, sim_session])
    await session.flush()

    return {
        "user": user,
        "agent": agent,
        "real_device": real_device,
        "real_session": real_session,
        "sim_net": sim_net,
        "node_ep": node_ep,
        "node_rtr": node_rtr,
        "sim_link": sim_link,
        "sim_device": sim_device,
        "sim_session": sim_session,
    }


async def test_all_16_tables_exist_in_postgresql(db_session: AsyncSession) -> None:
    res = await db_session.execute(
        text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
    )
    existing = {row[0] for row in res.fetchall()}
    assert EXPECTED_TABLES.issubset(existing), f"Missing tables: {EXPECTED_TABLES - existing}"


async def test_positive_full_16_table_lifecycle(db_session: AsyncSession) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)
    now = datetime.now(UTC)

    real_metric = NetworkMetric(
        source_type=DataSourceType.REAL_AGENT,
        session_id=fx["real_session"].id,  # type: ignore[attr-defined]
        device_id=fx["real_device"].id,  # type: ignore[attr-defined]
        batch_id=uuid4(),
        sequence_no=1,
        recorded_at=now,
        latency_avg_ms=18.4,
        packet_loss_pct=0.0,
        dns_rcode="NOERROR",
        internet_reachable=True,
    )
    sim_metric = NetworkMetric(
        source_type=DataSourceType.SIMULATED_ENGINE,
        session_id=fx["sim_session"].id,  # type: ignore[attr-defined]
        device_id=fx["sim_device"].id,  # type: ignore[attr-defined]
        recorded_at=now,
        latency_avg_ms=196.2,
        packet_loss_pct=12.0,
        link_utilization_pct=98.4,
    )
    fault = FaultScenario(
        session_id=fx["sim_session"].id,  # type: ignore[attr-defined]
        target_link_id=fx["sim_link"].id,  # type: ignore[attr-defined]
        fault_type=FaultType.LINK_CONGESTION,
        parameters={"traffic_load_multiplier": 1.45},
        injected_at_tick=25,
    )
    cmd = AgentCommand(
        agent_registration_id=fx["agent"].id,  # type: ignore[attr-defined]
        requested_by_user_id=fx["user"].id,  # type: ignore[attr-defined]
        command_type=AgentCommandType.DNS_CHECK,
        parameters={"domain": "example.com"},
    )
    db_session.add_all([real_metric, sim_metric, fault, cmd])
    await db_session.flush()

    incident = Incident(
        source_type=DataSourceType.SIMULATED_ENGINE,
        session_id=fx["sim_session"].id,  # type: ignore[attr-defined]
        primary_device_id=fx["sim_device"].id,  # type: ignore[attr-defined]
        title="Simulated Core Uplink Congestion",
        severity=Severity.HIGH,
        root_cause_category=RootCauseCategory.LINK_CONGESTION,
        confidence_score=Decimal("0.912"),
        confidence_breakdown={"signal_strength": 0.94, "topology_consistency": 0.95},
    )
    db_session.add(incident)
    await db_session.flush()

    anomaly = Anomaly(
        source_type=DataSourceType.SIMULATED_ENGINE,
        session_id=fx["sim_session"].id,  # type: ignore[attr-defined]
        device_id=fx["sim_device"].id,  # type: ignore[attr-defined]
        incident_id=incident.id,
        anomaly_type="LATENCY_AND_LOSS_SURGE",
        severity=Severity.HIGH,
        detector_method=DetectorMethod.ISOLATION_FOREST,
        anomaly_score=0.89,
        baseline_snapshot={"latency_avg_ms": 14.0},
        observed_snapshot={"latency_avg_ms": 196.2},
        feature_contributions={"latency_avg_ms": 6.4},
    )
    evidence = DiagnosticEvidence(
        incident_id=incident.id,
        source_type=DataSourceType.SIMULATED_ENGINE,
        metric_id=sim_metric.id,
        evidence_type="METRIC_DEVIATION",
        metric_name="link_utilization_pct",
        observed_value="98.4%",
        baseline_value="41.2%",
        deviation_sigma=6.4,
        weight=Decimal("0.400"),
        summary_text="Link saturation observed on shared core uplink.",
        recorded_at=now,
    )
    explanation = AIExplanation(
        incident_id=incident.id,
        source_type=DataSourceType.SIMULATED_ENGINE,
        generation_mode=AIGenerationMode.DETERMINISTIC_FALLBACK,
        explanation_type=AIExplanationType.ROOT_CAUSE_SUMMARY,
        evidence_bundle_hash="a" * 64,
        structured_output={"summary": "Deterministic summary"},
        markdown_body="# Deterministic Report",
        troubleshooting_steps=["Verify link utilization on rtr-1."],
    )
    chat = ChatMessage(
        session_id=fx["sim_session"].id,  # type: ignore[attr-defined]
        incident_id=incident.id,
        source_type=DataSourceType.SIMULATED_ENGINE,
        role="assistant",
        content="Utilization reached 98.4% per cited evidence.",
        cited_evidence_ids=[str(evidence.id)],
        generation_mode=AIGenerationMode.DETERMINISTIC_FALLBACK,
    )
    audit = AuditLog(
        actor_type=AuditActorType.USER,
        actor_id=str(fx["user"].id),  # type: ignore[attr-defined]
        action="AGENT_ENROLLED",
        resource_type="agent_registrations",
        resource_id=str(fx["agent"].id),  # type: ignore[attr-defined]
        ip_address="127.0.0.1",
        request_id=uuid4(),
    )
    db_session.add_all([anomaly, evidence, explanation, chat, audit])
    await db_session.flush()
    assert real_metric.id > 0
    assert sim_metric.id > 0
    assert audit.id > 0


async def test_negative_device_cannot_mix_real_and_simulated_fks(db_session: AsyncSession) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)

    # REAL_AGENT device pointing to simulation_node_id MUST FAIL
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(
                Device(
                    source_type=DataSourceType.REAL_AGENT,
                    simulation_node_id=fx["node_rtr"].id,  # type: ignore[attr-defined]
                    name="Contaminated Real Device",
                    device_type=DeviceType.ROUTER,
                )
            )
            await db_session.flush()

    # SIMULATED_ENGINE device pointing to agent_registration_id MUST FAIL
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(
                Device(
                    source_type=DataSourceType.SIMULATED_ENGINE,
                    agent_registration_id=fx["agent"].id,  # type: ignore[attr-defined]
                    name="Contaminated Sim Device",
                    device_type=DeviceType.HOST,
                )
            )
            await db_session.flush()


async def test_negative_real_session_cannot_enable_demo_or_sim_network(
    db_session: AsyncSession,
) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)

    # REAL_AGENT session with is_demo_sandbox=True MUST FAIL
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(
                MonitoringSession(
                    source_type=DataSourceType.REAL_AGENT,
                    agent_registration_id=fx["agent"].id,  # type: ignore[attr-defined]
                    is_demo_sandbox=True,
                )
            )
            await db_session.flush()

    # REAL_AGENT session referencing simulated_network_id MUST FAIL
    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(
                MonitoringSession(
                    source_type=DataSourceType.REAL_AGENT,
                    simulated_network_id=fx["sim_net"].id,  # type: ignore[attr-defined]
                    is_demo_sandbox=False,
                )
            )
            await db_session.flush()


async def test_negative_metrics_cannot_mix_real_and_simulated_across_tables(
    db_session: AsyncSession,
) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)
    now = datetime.now(UTC)

    # REAL_AGENT metric attached to SIMULATED_ENGINE session MUST FAIL (trigger)
    with pytest.raises(IntegrityError, match="PROVENANCE_MISMATCH"):
        async with db_session.begin_nested():
            db_session.add(
                NetworkMetric(
                    source_type=DataSourceType.REAL_AGENT,
                    session_id=fx["sim_session"].id,  # type: ignore[attr-defined]
                    device_id=fx["real_device"].id,  # type: ignore[attr-defined]
                    recorded_at=now,
                    latency_avg_ms=10.0,
                )
            )
            await db_session.flush()

    # SIMULATED_ENGINE metric attached to REAL_AGENT device MUST FAIL (trigger)
    with pytest.raises(IntegrityError, match="PROVENANCE_MISMATCH"):
        async with db_session.begin_nested():
            db_session.add(
                NetworkMetric(
                    source_type=DataSourceType.SIMULATED_ENGINE,
                    session_id=fx["sim_session"].id,  # type: ignore[attr-defined]
                    device_id=fx["real_device"].id,  # type: ignore[attr-defined]
                    recorded_at=now,
                    latency_avg_ms=10.0,
                )
            )
            await db_session.flush()


async def test_negative_fault_scenario_cannot_attach_to_real_session(
    db_session: AsyncSession,
) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)

    with pytest.raises(IntegrityError, match="PROVENANCE_MISMATCH"):
        async with db_session.begin_nested():
            db_session.add(
                FaultScenario(
                    session_id=fx["real_session"].id,  # type: ignore[attr-defined]
                    target_node_id=fx["node_ep"].id,  # type: ignore[attr-defined]
                    fault_type=FaultType.DNS_FAILURE,
                    injected_at_tick=1,
                )
            )
            await db_session.flush()


async def test_negative_incident_evidence_and_ai_cannot_mix_provenance(
    db_session: AsyncSession,
) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)
    now = datetime.now(UTC)

    real_incident = Incident(
        source_type=DataSourceType.REAL_AGENT,
        session_id=fx["real_session"].id,  # type: ignore[attr-defined]
        primary_device_id=fx["real_device"].id,  # type: ignore[attr-defined]
        title="Real DNS Outage",
        severity=Severity.HIGH,
        root_cause_category=RootCauseCategory.DNS_RESOLUTION_FAILURE,
        confidence_score=Decimal("0.900"),
        confidence_breakdown={"signal_strength": 0.9},
    )
    db_session.add(real_incident)
    await db_session.flush()

    # SIMULATED diagnostic_evidence linked to REAL incident MUST FAIL
    with pytest.raises(IntegrityError, match="PROVENANCE_MISMATCH"):
        async with db_session.begin_nested():
            db_session.add(
                DiagnosticEvidence(
                    incident_id=real_incident.id,
                    source_type=DataSourceType.SIMULATED_ENGINE,
                    evidence_type="DNS_FAILURE",
                    metric_name="dns_rcode",
                    observed_value="TIMEOUT",
                    weight=Decimal("0.500"),
                    summary_text="Invalid cross-source evidence",
                    recorded_at=now,
                )
            )
            await db_session.flush()

    # SIMULATED ai_explanation linked to REAL incident MUST FAIL
    with pytest.raises(IntegrityError, match="PROVENANCE_MISMATCH"):
        async with db_session.begin_nested():
            db_session.add(
                AIExplanation(
                    incident_id=real_incident.id,
                    source_type=DataSourceType.SIMULATED_ENGINE,
                    generation_mode=AIGenerationMode.DETERMINISTIC_FALLBACK,
                    explanation_type=AIExplanationType.ROOT_CAUSE_SUMMARY,
                    evidence_bundle_hash="b" * 64,
                    structured_output={},
                    markdown_body="Invalid cross-source explanation",
                    troubleshooting_steps=["Check DNS"],
                )
            )
            await db_session.flush()


async def test_negative_duplicate_agent_batch_idempotency_rejected(
    db_session: AsyncSession,
) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)
    batch_id = uuid4()
    now = datetime.now(UTC)

    db_session.add(
        NetworkMetric(
            source_type=DataSourceType.REAL_AGENT,
            session_id=fx["real_session"].id,  # type: ignore[attr-defined]
            device_id=fx["real_device"].id,  # type: ignore[attr-defined]
            batch_id=batch_id,
            sequence_no=1,
            recorded_at=now,
            latency_avg_ms=15.0,
        )
    )
    await db_session.flush()

    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(
                NetworkMetric(
                    source_type=DataSourceType.REAL_AGENT,
                    session_id=fx["real_session"].id,  # type: ignore[attr-defined]
                    device_id=fx["real_device"].id,  # type: ignore[attr-defined]
                    batch_id=batch_id,
                    sequence_no=1,
                    recorded_at=now,
                    latency_avg_ms=15.0,
                )
            )
            await db_session.flush()


async def test_negative_simulation_link_self_loop_and_invalid_loss_rejected(
    db_session: AsyncSession,
) -> None:
    fx = await _create_real_and_sim_fixtures(db_session)

    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(
                SimulationLink(
                    network_id=fx["sim_net"].id,  # type: ignore[attr-defined]
                    source_node_id=fx["node_ep"].id,  # type: ignore[attr-defined]
                    target_node_id=fx["node_ep"].id,  # type: ignore[attr-defined]
                )
            )
            await db_session.flush()

    with pytest.raises(IntegrityError):
        async with db_session.begin_nested():
            db_session.add(
                SimulationLink(
                    network_id=fx["sim_net"].id,  # type: ignore[attr-defined]
                    source_node_id=fx["node_rtr"].id,  # type: ignore[attr-defined]
                    target_node_id=fx["node_ep"].id,  # type: ignore[attr-defined]
                    base_packet_loss_pct=150.0,
                )
            )
            await db_session.flush()
