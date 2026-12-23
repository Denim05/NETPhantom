"""Milestone 6.3 PostgreSQL 16 End-to-End Integration Tests for `/api/v1/diagnostics/*`.

Verifies:
1. SIMULATED_ENGINE telemetry -> live detection hook -> anomaly + correlated incident + evidence,
   explicit /detect & /analyze deduplication (no duplicate active incidents), and blind ADR-012.
2. REAL_AGENT telemetry ingestion -> live detection hook -> REAL_AGENT anomaly & gateway failure
   incident strictly separated from SIMULATED_ENGINE records.
3. Deterministic fallback explanations + evidence_bundle_hash caching + scoped incident Q&A +
   incident workflow status transitions (OPEN -> INVESTIGATING -> RESOLVED).
4. Security: Demo Sandbox 403 on REAL_AGENT & operator sessions/incidents; cross-operator IDOR 403;
   Demo Sandbox allowed on its own sandbox simulation session.
5. Per-actor rate limiting (429) and RealtimeEventBus blind diagnostic events.
6. Static AST ADR-012 import boundary enforcement across all diagnostic modules.
"""

from __future__ import annotations

import ast
import asyncio
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from unittest.mock import patch
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app.api.v1.diagnostics import reset_diagnostic_rate_limiters
from app.api.v1.simulations import reset_simulation_rate_limiter
from app.core.config import get_settings
from app.core.security import hash_password
from app.db.engine import dispose_engine, get_session_factory
from app.factory import create_app
from app.models.agent import AgentRegistration
from app.models.enums import AIExplanationType, AIGenerationMode, UserRole
from app.models.simulation import SimulatedNetwork
from app.models.telemetry import MonitoringSession
from app.models.user import User
from app.realtime.event_bus import get_event_bus
from app.repositories.diagnostic_repo import DiagnosticRepository
from app.services.auth_service import demo_rate_limiter, login_rate_limiter
from app.services.intelligence_service import IntelligenceService, clear_detector_cache
from app.services.simulation_service import clear_simulation_world_cache

OP_A_EMAIL = "m63_diag_opa@netphantom.local"
OP_B_EMAIL = "m63_diag_opb@netphantom.local"
TEST_PASS = "NetPhantom-M63-DiagPass!2026"


async def _ensure_test_users() -> None:
    factory = get_session_factory()
    async with factory() as session:
        for email, name in ((OP_A_EMAIL, "M63 Operator A"), (OP_B_EMAIL, "M63 Operator B")):
            existing = (
                await session.execute(select(User).where(User.email == email))
            ).scalar_one_or_none()
            if existing is None:
                session.add(
                    User(
                        email=email,
                        password_hash=hash_password(TEST_PASS),
                        display_name=name,
                        role=UserRole.OPERATOR,
                        is_active=True,
                    )
                )
        await session.commit()


async def _cleanup_test_data() -> None:
    factory = get_session_factory()
    async with factory() as session:
        users = (
            (await session.execute(select(User).where(User.email.in_([OP_A_EMAIL, OP_B_EMAIL]))))
            .scalars()
            .all()
        )
        uids = [u.id for u in users]
        if uids:
            await session.execute(
                delete(MonitoringSession).where(MonitoringSession.created_by_user_id.in_(uids))
            )
            await session.execute(
                delete(AgentRegistration).where(AgentRegistration.owner_user_id.in_(uids))
            )
            await session.execute(
                delete(SimulatedNetwork).where(SimulatedNetwork.owner_user_id.in_(uids))
            )
        await session.execute(
            delete(MonitoringSession).where(MonitoringSession.is_demo_sandbox.is_(True))
        )
        await session.commit()


@pytest.fixture
async def client() -> Any:
    login_rate_limiter._buckets.clear()
    demo_rate_limiter._buckets.clear()
    reset_diagnostic_rate_limiters()
    reset_simulation_rate_limiter()
    clear_detector_cache()
    clear_simulation_world_cache()
    await _ensure_test_users()
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
    await _cleanup_test_data()
    reset_diagnostic_rate_limiters()
    reset_simulation_rate_limiter()
    clear_detector_cache()
    clear_simulation_world_cache()
    await dispose_engine()


async def _login(client: httpx.AsyncClient, email: str) -> None:
    client.cookies.clear()
    res = await client.post("/api/v1/auth/login", json={"email": email, "password": TEST_PASS})
    assert res.status_code == 200, res.text


async def _enter_demo(client: httpx.AsyncClient) -> None:
    client.cookies.clear()
    res = await client.post("/api/v1/auth/demo-session")
    assert res.status_code == 200, res.text


def _assert_no_fault_truth_leak(payload: Any) -> None:
    raw = str(payload).lower()
    for forbidden in ("fault_truth", "faultscenario", "fault_handle_id"):
        assert forbidden not in raw


@pytest.mark.asyncio
async def test_simulated_dns_fault_to_detection_rca_explain_chat_and_workflow(
    client: httpx.AsyncClient,
) -> None:
    await _login(client, OP_A_EMAIL)

    # 1. Pick a curated preset and start a simulation session
    nets_res = await client.get("/api/v1/simulations/networks")
    assert nets_res.status_code == 200
    presets = [n for n in nets_res.json()["items"] if n["is_preset"]]
    assert presets
    small_office = [n for n in presets if n.get("preset_key") == "small_office"]
    preset_id = (small_office or presets)[0]["id"]

    net_detail = (await client.get(f"/api/v1/simulations/networks/{preset_id}")).json()
    dns_nodes = [n for n in net_detail["nodes"] if n["node_type"] == "dns_service"]
    assert dns_nodes
    dns_node_id = dns_nodes[0]["id"]

    sess_res = await client.post(
        "/api/v1/simulations/sessions",
        json={"network_id": preset_id, "prng_seed": 42, "tick_interval_ms": 1000},
    )
    assert sess_res.status_code == 201, sess_res.text
    session_id = sess_res.json()["session_id"]

    # 2. Inject DNS_FAILURE fault and advance 3 ticks (triggers live hook)
    fault_res = await client.post(
        f"/api/v1/simulations/sessions/{session_id}/faults",
        json={
            "target_node_id": dns_node_id,
            "fault_type": "DNS_FAILURE",
            "parameters": {"mode": "TIMEOUT"},
        },
    )
    assert fault_res.status_code == 201, fault_res.text

    for _ in range(3):
        step_res = await client.post(
            f"/api/v1/simulations/sessions/{session_id}/control",
            json={"action": "STEP"},
        )
        assert step_res.status_code == 200

    # 3. Verify explicit /detect & /analyze + deduplication (single active incident)
    det_res = await client.post(
        "/api/v1/diagnostics/detect",
        json={"session_id": session_id, "enable_ml": True, "lookback_samples": 60},
    )
    assert det_res.status_code == 200, det_res.text
    det_body = det_res.json()
    assert det_body["source_type"] == "SIMULATED_ENGINE"
    assert det_body["samples_evaluated"] > 0
    _assert_no_fault_truth_leak(det_body)

    ana1 = await client.post(
        "/api/v1/diagnostics/analyze",
        json={"session_id": session_id, "run_detection_first": False},
    )
    assert ana1.status_code == 200, ana1.text
    inc1 = ana1.json()["incident"]
    assert inc1 is not None
    assert inc1["source_type"] == "SIMULATED_ENGINE"
    assert inc1["root_cause_category"] == "DNS_RESOLUTION_FAILURE", (
        f"Got {inc1['root_cause_category']} hypotheses={inc1['hypotheses']}"
    )
    assert inc1["is_calibrated_probability"] is False
    assert len(inc1["evidence"]) >= 1
    _assert_no_fault_truth_leak(inc1)

    # Re-running /analyze updates the same active incident instead of creating a duplicate
    ana2 = await client.post(
        "/api/v1/diagnostics/analyze",
        json={"session_id": session_id, "run_detection_first": False},
    )
    assert ana2.status_code == 200
    assert ana2.json()["incident"]["id"] == inc1["id"]

    # 4. Verify anomalies list & anomaly detail
    an_list = await client.get(
        f"/api/v1/diagnostics/anomalies?session_id={session_id}&source_type=SIMULATED_ENGINE"
    )
    assert an_list.status_code == 200
    an_items = an_list.json()["items"]
    assert len(an_items) >= 1
    an_detail = await client.get(f"/api/v1/diagnostics/anomalies/{an_items[0]['id']}")
    assert an_detail.status_code == 200
    assert "observed_snapshot" in an_detail.json()

    # 5. Verify incident evidence endpoint
    ev_res = await client.get(f"/api/v1/diagnostics/incidents/{inc1['id']}/evidence")
    assert ev_res.status_code == 200
    assert ev_res.json()["total"] == len(inc1["evidence"])

    # 6. Verify deterministic fallback explanation & hash caching
    exp1 = await client.post(
        f"/api/v1/diagnostics/incidents/{inc1['id']}/explain",
        json={"explanation_type": "ROOT_CAUSE_SUMMARY"},
    )
    assert exp1.status_code == 200, exp1.text
    exp1_body = exp1.json()
    assert exp1_body["generation_mode"] == "DETERMINISTIC_FALLBACK"
    assert exp1_body["cached"] is False
    assert exp1_body["fallback_reason"] == "gemini_unconfigured"
    assert len(exp1_body["troubleshooting_steps"]) >= 1

    exp2 = await client.post(
        f"/api/v1/diagnostics/incidents/{inc1['id']}/explain",
        json={"explanation_type": "ROOT_CAUSE_SUMMARY"},
    )
    assert exp2.status_code == 200
    assert exp2.json()["cached"] is True
    assert exp2.json()["evidence_bundle_hash"] == exp1_body["evidence_bundle_hash"]

    exps_list = await client.get(f"/api/v1/diagnostics/incidents/{inc1['id']}/explanations")
    assert exps_list.status_code == 200
    assert exps_list.json()["total"] == 1

    # 7. Verify scoped incident Q&A
    chat_post = await client.post(
        f"/api/v1/diagnostics/incidents/{inc1['id']}/chat",
        json={"question": "What evidence supports this DNS root cause?"},
    )
    assert chat_post.status_code == 200, chat_post.text
    chat_body = chat_post.json()
    assert chat_body["user_message"]["role"] == "user"
    assert chat_body["assistant_message"]["role"] == "assistant"
    assert chat_body["assistant_message"]["generation_mode"] == "DETERMINISTIC_FALLBACK"

    chat_hist = await client.get(f"/api/v1/diagnostics/incidents/{inc1['id']}/chat")
    assert chat_hist.status_code == 200
    assert chat_hist.json()["total"] == 2

    # 8. Verify workflow transitions OPEN -> INVESTIGATING -> RESOLVED
    p1 = await client.patch(
        f"/api/v1/diagnostics/incidents/{inc1['id']}/status",
        json={"status": "INVESTIGATING"},
    )
    assert p1.status_code == 200
    assert p1.json()["status"] == "INVESTIGATING"

    p2 = await client.patch(
        f"/api/v1/diagnostics/incidents/{inc1['id']}/status",
        json={"status": "RESOLVED"},
    )
    assert p2.status_code == 200
    assert p2.json()["status"] == "RESOLVED"
    assert p2.json()["resolved_at"] is not None

    # 9. Verify RealtimeEventBus published blind diagnostic events
    poll = await client.get(
        f"/api/v1/realtime/poll?channels=sim:session:{session_id}&after_cursor=0&limit=100"
    )
    assert poll.status_code == 200
    ev_types = {e["event_type"] for e in poll.json()["events"]}
    assert "anomaly.detected" in ev_types
    assert "incident.opened" in ev_types
    assert "diagnosis.completed" in ev_types
    assert "incident.resolved" in ev_types
    _assert_no_fault_truth_leak(poll.json())


@pytest.mark.asyncio
async def test_real_agent_ingestion_triggers_isolated_real_agent_incident(
    client: httpx.AsyncClient,
) -> None:
    await _login(client, OP_A_EMAIL)

    enroll = await client.post(
        "/api/v1/agents/enroll",
        json={"agent_name": "m63-real-host"},
    )
    assert enroll.status_code == 201, enroll.text
    agent_id = enroll.json()["agent_id"]
    raw_token = enroll.json()["one_time_token"]

    now = datetime.now(UTC)
    ingest = await client.post(
        f"/api/v1/agents/{agent_id}/telemetry",
        headers={"Authorization": f"Bearer {raw_token}"},
        json={
            "batch_id": str(uuid4()),
            "records": [
                {
                    "sequence_no": seq,
                    "recorded_at": now.isoformat(),
                    "latency_avg_ms": None,
                    "packet_loss_pct": 100.0,
                    "gateway_rtt_ms": None,
                    "gateway_loss_pct": 100.0,
                    "dns_rtt_ms": None,
                    "dns_rcode": "TIMEOUT",
                    "internet_reachable": False,
                    "probe_details": {"cpu_pct": 22.0, "memory_pct": 48.0},
                }
                for seq in range(1, 6)
            ],
        },
    )
    assert ingest.status_code == 202, ingest.text
    ingest_body = ingest.json()
    assert ingest_body["accepted_count"] == 5
    assert ingest_body["anomalies_triggered"] >= 1
    real_session_id = ingest_body["session_id"]

    # REAL_AGENT anomalies & incidents are strictly isolated from SIMULATED_ENGINE
    real_inc = await client.get(
        f"/api/v1/diagnostics/incidents?source_type=REAL_AGENT&session_id={real_session_id}"
    )
    assert real_inc.status_code == 200
    items = real_inc.json()["items"]
    assert len(items) == 1
    assert items[0]["source_type"] == "REAL_AGENT"
    assert items[0]["root_cause_category"] == "LOCAL_GATEWAY_FAILURE"

    sim_inc = await client.get("/api/v1/diagnostics/incidents?source_type=SIMULATED_ENGINE")
    assert sim_inc.status_code == 200
    assert all(i["id"] != items[0]["id"] for i in sim_inc.json()["items"])


@pytest.mark.asyncio
async def test_security_demo_sandbox_403_and_cross_operator_idor_and_rate_limit(
    client: httpx.AsyncClient,
) -> None:
    # Operator A creates a simulated incident
    await _login(client, OP_A_EMAIL)
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sess_a = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 9},
        )
    ).json()["session_id"]
    await client.post(
        f"/api/v1/simulations/sessions/{sess_a}/control",
        json={"action": "STEP"},
    )
    inc_a = (
        await client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_a, "run_detection_first": True},
        )
    ).json()["incident"]
    assert inc_a is not None
    inc_a_id = inc_a["id"]

    # Operator B must get 403 on Operator A's session & incident
    await _login(client, OP_B_EMAIL)
    assert (await client.get(f"/api/v1/diagnostics/incidents/{inc_a_id}")).status_code == 403
    assert (
        await client.get(f"/api/v1/diagnostics/incidents/{inc_a_id}/evidence")
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/diagnostics/incidents/{inc_a_id}/explain",
            json={},
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/diagnostics/incidents/{inc_a_id}/chat",
            json={"question": "Can Op B read Op A?"},
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/diagnostics/incidents/{inc_a_id}/status",
            json={"status": "RESOLVED"},
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/diagnostics/detect",
            json={"session_id": sess_a},
        )
    ).status_code == 403

    # Demo Sandbox must get 403 on REAL_AGENT queries and Operator A's simulated incident
    await _enter_demo(client)
    assert (
        await client.get("/api/v1/diagnostics/anomalies?source_type=REAL_AGENT")
    ).status_code == 403
    assert (
        await client.get("/api/v1/diagnostics/incidents?source_type=REAL_AGENT")
    ).status_code == 403
    assert (await client.get(f"/api/v1/diagnostics/incidents/{inc_a_id}")).status_code == 403

    # Demo Sandbox CAN analyze & explain its own sandbox session, and hits 429 after 5 AI calls
    demo_sess = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 11},
        )
    ).json()["session_id"]
    await client.post(
        f"/api/v1/simulations/sessions/{demo_sess}/control",
        json={"action": "STEP"},
    )
    demo_inc = (
        await client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": demo_sess, "run_detection_first": True},
        )
    ).json()["incident"]
    assert demo_inc is not None

    for _ in range(5):
        r = await client.post(
            f"/api/v1/diagnostics/incidents/{demo_inc['id']}/explain",
            json={"explanation_type": "ROOT_CAUSE_SUMMARY"},
        )
        assert r.status_code == 200
    rate_limited = await client.post(
        f"/api/v1/diagnostics/incidents/{demo_inc['id']}/explain",
        json={"explanation_type": "ROOT_CAUSE_SUMMARY"},
    )
    assert rate_limited.status_code == 429


def test_adr012_ast_blind_ground_truth_isolation_in_diagnostics_modules() -> None:
    """Verify diagnostic repository, service, API, and AI engine NEVER import FaultTruth."""
    backend_root = Path(__file__).resolve().parents[1]
    targets = [
        backend_root / "app" / "repositories" / "diagnostic_repo.py",
        backend_root / "app" / "services" / "intelligence_service.py",
        backend_root / "app" / "api" / "v1" / "diagnostics.py",
        *(backend_root / "app" / "ai_engine").glob("*.py"),
    ]
    forbidden = {"FaultScenario", "FaultTruthRepository", "fault_truth_repo"}

    for path in targets:
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not any(f in alias.name for f in forbidden), (
                        f"ADR-012 violation in {path}: imported {alias.name}"
                    )
            elif isinstance(node, ast.ImportFrom):
                mod = node.module or ""
                assert not any(f in mod for f in forbidden), (
                    f"ADR-012 violation in {path}: from {mod}"
                )
                for alias in node.names:
                    assert alias.name not in forbidden, (
                        f"ADR-012 violation in {path}: imported {alias.name}"
                    )
    # Keep event bus import exercised cleanly
    assert get_event_bus() is not None


# ------------------------------------------------------------------
# Milestone 6.3.1 Hardening Regression Tests (M63-F01 through M63-F07)
# ------------------------------------------------------------------


@pytest.mark.asyncio
async def test_m63_f01_multiple_sequential_incidents_in_same_session_no_pk_collision(
    client: httpx.AsyncClient,
) -> None:
    """Resolving Incident 1 and opening Incident 2 in the same session must never collide."""
    await _login(client, OP_A_EMAIL)
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sess_id = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 19},
        )
    ).json()["session_id"]

    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})
    a1 = await client.post(
        "/api/v1/diagnostics/analyze",
        json={"session_id": sess_id, "run_detection_first": True},
    )
    assert a1.status_code == 200, a1.text
    inc1 = a1.json()["incident"]
    assert inc1 is not None

    # Resolve Incident 1
    res1 = await client.patch(
        f"/api/v1/diagnostics/incidents/{inc1['id']}/status",
        json={"status": "RESOLVED"},
    )
    assert res1.status_code == 200

    # Advance and open Incident 2 in the same session -> zero pk_diagnostic_evidence collision
    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})
    a2 = await client.post(
        "/api/v1/diagnostics/analyze",
        json={"session_id": sess_id, "run_detection_first": True},
    )
    assert a2.status_code == 200, a2.text
    inc2 = a2.json()["incident"]
    assert inc2 is not None
    assert inc2["id"] != inc1["id"]

    ev1_ids = {e["id"] for e in inc1["evidence"]}
    ev2_ids = {e["id"] for e in inc2["evidence"]}
    assert ev1_ids.isdisjoint(ev2_ids)

    # Incident 1's historical evidence remains intact
    ev1_check = await client.get(f"/api/v1/diagnostics/incidents/{inc1['id']}/evidence")
    assert ev1_check.status_code == 200
    assert ev1_check.json()["total"] == len(inc1["evidence"])


@pytest.mark.asyncio
async def test_m63_f02_realtime_tenant_isolation_sim_and_real_channels(
    client: httpx.AsyncClient,
) -> None:
    """Cross-operator and Demo Sandbox polling on foreign session channels must return 403."""
    await _login(client, OP_A_EMAIL)

    # Create Op A simulated session + real agent session
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sim_sess_a = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 23},
        )
    ).json()["session_id"]
    await client.post(
        f"/api/v1/simulations/sessions/{sim_sess_a}/control", json={"action": "STEP"}
    )
    await client.post(
        "/api/v1/diagnostics/analyze",
        json={"session_id": sim_sess_a, "run_detection_first": True},
    )

    enroll = (await client.post("/api/v1/agents/enroll", json={"agent_name": "m631-rt"})).json()
    now_iso = datetime.now(UTC).isoformat()
    ing = (
        await client.post(
            f"/api/v1/agents/{enroll['agent_id']}/telemetry",
            headers={"Authorization": f"Bearer {enroll['one_time_token']}"},
            json={
                "batch_id": str(uuid4()),
                "records": [
                    {
                        "sequence_no": seq,
                        "recorded_at": now_iso,
                        "packet_loss_pct": 100.0,
                        "gateway_loss_pct": 100.0,
                        "dns_rcode": "TIMEOUT",
                        "internet_reachable": False,
                    }
                    for seq in range(1, 6)
                ],
            },
        )
    ).json()
    real_sess_a = ing["session_id"]

    # Operator A CAN poll their own real:session:<id> channel and receive events
    poll_a_real = await client.get(
        f"/api/v1/realtime/poll?channels=real:session:{real_sess_a}&after_cursor=0&limit=50"
    )
    assert poll_a_real.status_code == 200
    assert any(
        e["event_type"] == "incident.opened" for e in poll_a_real.json()["events"]
    )

    # Operator B MUST get 403 on Operator A's sim:session and real:session channels
    await _login(client, OP_B_EMAIL)
    assert (
        await client.get(
            f"/api/v1/realtime/poll?channels=sim:session:{sim_sess_a}&after_cursor=0"
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/realtime/poll?channels=real:session:{real_sess_a}&after_cursor=0"
        )
    ).status_code == 403
    # Malformed & unknown channels must be rejected with 403
    assert (
        await client.get("/api/v1/realtime/poll?channels=sim:session:not-a-uuid&after_cursor=0")
    ).status_code == 403
    assert (
        await client.get("/api/v1/realtime/poll?channels=real:session:not-a-uuid&after_cursor=0")
    ).status_code == 403
    assert (
        await client.get("/api/v1/realtime/poll?channels=unknown:channel&after_cursor=0")
    ).status_code == 403

    # Demo Sandbox MUST get 403 on Operator A's sim:session and real:session channels
    await _enter_demo(client)
    assert (
        await client.get(
            f"/api/v1/realtime/poll?channels=sim:session:{sim_sess_a}&after_cursor=0"
        )
    ).status_code == 403
    assert (
        await client.get(
            f"/api/v1/realtime/poll?channels=real:session:{real_sess_a}&after_cursor=0"
        )
    ).status_code == 403


@pytest.mark.asyncio
async def test_m63_f03_post_commit_publication_rollback_and_publish_failure(
    client: httpx.AsyncClient,
) -> None:
    """Rolled-back transactions emit zero events; publish errors never fail DB writes."""
    await _login(client, OP_A_EMAIL)
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sess_id = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 31},
        )
    ).json()["session_id"]
    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})

    # 1. Explicit rollback / DB exception before commit -> zero events published
    bus = get_event_bus()
    cursor_before = bus.current_cursor
    factory = get_session_factory()
    async with factory() as db_sess:
        intel = IntelligenceService(db_sess, bus)
        mon = await db_sess.get(MonitoringSession, UUID(sess_id))
        assert mon is not None
        await intel._correlate_and_persist_incident(mon_session=mon, lookback=20)
        # Before commit: cursor MUST NOT advance
        assert bus.current_cursor == cursor_before
        await db_sess.rollback()
        intel.discard_pending_events()
        assert bus.current_cursor == cursor_before

    # 2. Post-commit event publish failure -> DB commit still succeeds and API returns 200
    with patch.object(bus, "publish", side_effect=RuntimeError("simulated bus outage")):
        res = await client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_id, "run_detection_first": True},
        )
    assert res.status_code == 200, res.text
    inc_id = res.json()["incident"]["id"]
    # Verify incident was actually persisted in PostgreSQL despite publish failure
    fetched = await client.get(f"/api/v1/diagnostics/incidents/{inc_id}")
    assert fetched.status_code == 200


@pytest.mark.asyncio
async def test_m63_f04_concurrent_analyze_creates_single_active_incident(
    client: httpx.AsyncClient,
) -> None:
    """Simultaneous POST /analyze requests on one session must serialize and create 1 incident."""
    await _login(client, OP_A_EMAIL)
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sess_id = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 37},
        )
    ).json()["session_id"]
    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})

    results = await asyncio.gather(
        client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_id, "run_detection_first": True},
        ),
        client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_id, "run_detection_first": True},
        ),
        client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_id, "run_detection_first": True},
        ),
    )
    assert all(r.status_code == 200 for r in results)
    inc_ids = {r.json()["incident"]["id"] for r in results}
    assert len(inc_ids) == 1

    listed = await client.get(f"/api/v1/diagnostics/incidents?session_id={sess_id}")
    assert listed.status_code == 200
    assert listed.json()["total"] == 1


@pytest.mark.asyncio
async def test_m63_f05_explanation_cache_mode_upgrade_awareness(
    client: httpx.AsyncClient,
) -> None:
    """Cached DETERMINISTIC_FALLBACK must never block a GEMINI_GROUNDED cache lookup."""
    await _login(client, OP_A_EMAIL)
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sess_id = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 41},
        )
    ).json()["session_id"]
    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})
    inc = (
        await client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_id, "run_detection_first": True},
        )
    ).json()["incident"]
    exp = (
        await client.post(
            f"/api/v1/diagnostics/incidents/{inc['id']}/explain",
            json={"explanation_type": "ROOT_CAUSE_SUMMARY"},
        )
    ).json()
    assert exp["generation_mode"] == "DETERMINISTIC_FALLBACK"

    factory = get_session_factory()
    async with factory() as db_sess:
        repo = DiagnosticRepository(db_sess)
        hit_det = await repo.get_cached_explanation(
            incident_id=UUID(inc["id"]),
            explanation_type=AIExplanationType.ROOT_CAUSE_SUMMARY,
            evidence_bundle_hash=exp["evidence_bundle_hash"],
            required_mode=AIGenerationMode.DETERMINISTIC_FALLBACK,
        )
        miss_gem = await repo.get_cached_explanation(
            incident_id=UUID(inc["id"]),
            explanation_type=AIExplanationType.ROOT_CAUSE_SUMMARY,
            evidence_bundle_hash=exp["evidence_bundle_hash"],
            required_mode=AIGenerationMode.GEMINI_GROUNDED,
        )
        assert hit_det is not None
        assert miss_gem is None


@pytest.mark.asyncio
async def test_m63_f07_incident_state_transition_policy(
    client: httpx.AsyncClient,
) -> None:
    """Verify every permitted transition succeeds (200) and invalid transitions fail (409)."""
    await _login(client, OP_A_EMAIL)
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sess_id = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 43},
        )
    ).json()["session_id"]
    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})
    inc1_id = (
        await client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_id, "run_detection_first": True},
        )
    ).json()["incident"]["id"]

    # OPEN -> OPEN rejected (409)
    assert (
        await client.patch(
            f"/api/v1/diagnostics/incidents/{inc1_id}/status", json={"status": "OPEN"}
        )
    ).status_code == 409
    # OPEN -> INVESTIGATING allowed (200)
    assert (
        await client.patch(
            f"/api/v1/diagnostics/incidents/{inc1_id}/status", json={"status": "INVESTIGATING"}
        )
    ).status_code == 200
    # INVESTIGATING -> OPEN rejected (409)
    assert (
        await client.patch(
            f"/api/v1/diagnostics/incidents/{inc1_id}/status", json={"status": "OPEN"}
        )
    ).status_code == 409
    # INVESTIGATING -> RESOLVED allowed (200)
    assert (
        await client.patch(
            f"/api/v1/diagnostics/incidents/{inc1_id}/status", json={"status": "RESOLVED"}
        )
    ).status_code == 200
    # Terminal RESOLVED -> any state rejected (409)
    for target in ("OPEN", "INVESTIGATING", "RESOLVED", "DISMISSED"):
        assert (
            await client.patch(
                f"/api/v1/diagnostics/incidents/{inc1_id}/status", json={"status": target}
            )
        ).status_code == 409

    # Open a second incident and verify OPEN -> DISMISSED (200) and DISMISSED terminal (409)
    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})
    inc2_id = (
        await client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": sess_id, "run_detection_first": True},
        )
    ).json()["incident"]["id"]
    assert (
        await client.patch(
            f"/api/v1/diagnostics/incidents/{inc2_id}/status", json={"status": "DISMISSED"}
        )
    ).status_code == 200
    for target in ("OPEN", "INVESTIGATING", "RESOLVED"):
        assert (
            await client.patch(
                f"/api/v1/diagnostics/incidents/{inc2_id}/status", json={"status": target}
            )
        ).status_code == 409


@pytest.mark.asyncio
async def test_m63_f04_concurrent_ingestion_and_analyze_no_dupes_or_deadlocks(
    client: httpx.AsyncClient,
) -> None:
    """Concurrent REAL_AGENT ingestions + explicit /analyze must serialize with zero dupes."""
    await _login(client, OP_A_EMAIL)
    enroll = (
        await client.post("/api/v1/agents/enroll", json={"agent_name": "m631-conc-host"})
    ).json()
    agent_id = enroll["agent_id"]
    token = enroll["one_time_token"]
    now_iso = datetime.now(UTC).isoformat()

    def _batch_payload() -> dict[str, Any]:
        return {
            "batch_id": str(uuid4()),
            "records": [
                {
                    "sequence_no": seq,
                    "recorded_at": now_iso,
                    "packet_loss_pct": 100.0,
                    "gateway_loss_pct": 100.0,
                    "dns_rcode": "TIMEOUT",
                    "internet_reachable": False,
                }
                for seq in range(1, 6)
            ],
        }

    # Establish the REAL_AGENT MonitoringSession first
    seed_res = await client.post(
        f"/api/v1/agents/{agent_id}/telemetry",
        headers={"Authorization": f"Bearer {token}"},
        json=_batch_payload(),
    )
    assert seed_res.status_code == 202, seed_res.text
    real_sess_id = seed_res.json()["session_id"]

    # Fire 2 simultaneous telemetry ingestions + 1 explicit /analyze on the same session
    ing1, ing2, ana = await asyncio.gather(
        client.post(
            f"/api/v1/agents/{agent_id}/telemetry",
            headers={"Authorization": f"Bearer {token}"},
            json=_batch_payload(),
        ),
        client.post(
            f"/api/v1/agents/{agent_id}/telemetry",
            headers={"Authorization": f"Bearer {token}"},
            json=_batch_payload(),
        ),
        client.post(
            "/api/v1/diagnostics/analyze",
            json={"session_id": real_sess_id, "run_detection_first": True},
        ),
    )
    assert ing1.status_code == 202, ing1.text
    assert ing2.status_code == 202, ing2.text
    assert ana.status_code == 200, ana.text

    listed = await client.get(
        f"/api/v1/diagnostics/incidents?source_type=REAL_AGENT&session_id={real_sess_id}"
    )
    assert listed.status_code == 200
    assert listed.json()["total"] == 1


@pytest.mark.asyncio
async def test_m63_f03_failed_commit_discards_buffered_events(
    client: httpx.AsyncClient,
) -> None:
    """A failed commit must never publish events or leave stale buffered events behind."""
    await _login(client, OP_A_EMAIL)
    nets = (await client.get("/api/v1/simulations/networks")).json()["items"]
    preset_id = [n for n in nets if n["is_preset"]][0]["id"]
    sess_id = (
        await client.post(
            "/api/v1/simulations/sessions",
            json={"network_id": preset_id, "prng_seed": 53},
        )
    ).json()["session_id"]
    await client.post(f"/api/v1/simulations/sessions/{sess_id}/control", json={"action": "STEP"})

    bus = get_event_bus()
    cursor_before = bus.current_cursor
    factory = get_session_factory()
    async with factory() as db_sess:
        intel = IntelligenceService(db_sess, bus)
        mon = await db_sess.get(MonitoringSession, UUID(sess_id))
        assert mon is not None
        await intel._correlate_and_persist_incident(mon_session=mon, lookback=20)
        assert len(intel._pending_events) >= 1

        with (
            patch.object(db_sess, "commit", side_effect=RuntimeError("simulated commit error")),
            pytest.raises(RuntimeError, match="simulated commit error"),
        ):
            await intel._commit_and_flush_events()

        assert bus.current_cursor == cursor_before
        assert len(intel._pending_events) == 0
        await db_sess.rollback()


def test_m63_f02_websocket_session_channel_authorization() -> None:
    """WebSocket /ws/v1/stream must enforce identical session-channel ownership as HTTP polling."""
    login_rate_limiter._buckets.clear()
    demo_rate_limiter._buckets.clear()
    reset_diagnostic_rate_limiters()
    reset_simulation_rate_limiter()
    asyncio.run(_ensure_test_users())
    asyncio.run(dispose_engine())

    ws_settings = get_settings().model_copy(update={"realtime_transport_mode": "websocket"})
    ws_app = create_app(ws_settings)

    try:
        with TestClient(ws_app) as tc:
            # 1. Operator A creates a simulated session & a real agent session
            assert (
                tc.post(
                    "/api/v1/auth/login", json={"email": OP_A_EMAIL, "password": TEST_PASS}
                ).status_code
                == 200
            )
            nets = tc.get("/api/v1/simulations/networks").json()["items"]
            preset_id = [n for n in nets if n["is_preset"]][0]["id"]
            sim_sess_a = tc.post(
                "/api/v1/simulations/sessions",
                json={"network_id": preset_id, "prng_seed": 61},
            ).json()["session_id"]

            enroll = tc.post("/api/v1/agents/enroll", json={"agent_name": "m631-ws"}).json()
            ing = tc.post(
                f"/api/v1/agents/{enroll['agent_id']}/telemetry",
                headers={"Authorization": f"Bearer {enroll['one_time_token']}"},
                json={
                    "batch_id": str(uuid4()),
                    "records": [
                        {
                            "sequence_no": 1,
                            "recorded_at": datetime.now(UTC).isoformat(),
                            "packet_loss_pct": 0.0,
                            "latency_avg_ms": 12.0,
                        }
                    ],
                },
            ).json()
            real_sess_a = ing["session_id"]

            # Operator A allowed on own sim:session and real:session
            with tc.websocket_connect("/ws/v1/stream") as ws:
                assert ws.receive_json()["type"] == "auth_ok"
                ws.send_json(
                    {
                        "type": "subscribe",
                        "channels": [
                            f"sim:session:{sim_sess_a}",
                            f"real:session:{real_sess_a}",
                        ],
                    }
                )
                sub = ws.receive_json()
                assert sub["type"] == "subscribed"
                assert set(sub["channels"]) == {
                    f"sim:session:{sim_sess_a}",
                    f"real:session:{real_sess_a}",
                }

            # 2. Op B denied on Op A's sim:session, real:session, malformed UUIDs & unknown prefix
            tc.cookies.clear()
            assert (
                tc.post(
                    "/api/v1/auth/login", json={"email": OP_B_EMAIL, "password": TEST_PASS}
                ).status_code
                == 200
            )
            with tc.websocket_connect("/ws/v1/stream") as ws:
                assert ws.receive_json()["type"] == "auth_ok"
                for forbidden_ch in (
                    f"sim:session:{sim_sess_a}",
                    f"real:session:{real_sess_a}",
                    "sim:session:not-a-uuid",
                    "real:session:not-a-uuid",
                    "unknown:channel",
                ):
                    ws.send_json({"type": "subscribe", "channels": [forbidden_ch]})
                    resp = ws.receive_json()
                    assert resp["type"] == "subscription_denied", (forbidden_ch, resp)

            # 3. Demo Sandbox denied on Op A's real:session and sim:session
            tc.cookies.clear()
            assert tc.post("/api/v1/auth/demo-session").status_code == 200
            with tc.websocket_connect("/ws/v1/stream") as ws:
                assert ws.receive_json()["type"] == "auth_ok"
                for forbidden_ch in (f"real:session:{real_sess_a}", f"sim:session:{sim_sess_a}"):
                    ws.send_json({"type": "subscribe", "channels": [forbidden_ch]})
                    resp = ws.receive_json()
                    assert resp["type"] == "subscription_denied", (forbidden_ch, resp)
    finally:
        asyncio.run(dispose_engine())
        asyncio.run(_cleanup_test_data())
        asyncio.run(dispose_engine())


def test_m63_f02_real_overview_actor_isolation_http_and_websocket() -> None:
    """Two-operator + Admin + Demo Sandbox isolation for real:overview:<user_id> (HTTP + WS)."""
    admin_email = "m631_admin_rt@netphantom.local"
    login_rate_limiter._buckets.clear()
    demo_rate_limiter._buckets.clear()
    reset_diagnostic_rate_limiters()
    reset_simulation_rate_limiter()

    async def _seed_admin() -> None:
        await _ensure_test_users()
        factory = get_session_factory()
        async with factory() as s:
            if (
                await s.execute(select(User).where(User.email == admin_email))
            ).scalar_one_or_none() is None:
                s.add(
                    User(
                        email=admin_email,
                        password_hash=hash_password(TEST_PASS),
                        display_name="M631 Admin",
                        role=UserRole.ADMIN,
                        is_active=True,
                    )
                )
            await s.commit()

    async def _cleanup_admin() -> None:
        await _cleanup_test_data()
        factory = get_session_factory()
        async with factory() as s:
            await s.execute(delete(User).where(User.email == admin_email))
            await s.commit()

    asyncio.run(_seed_admin())
    asyncio.run(dispose_engine())

    ws_settings = get_settings().model_copy(update={"realtime_transport_mode": "websocket"})
    ws_app = create_app(ws_settings)

    try:
        with TestClient(ws_app) as tc:
            # 1. Operator A enrolls agent-A and ingests telemetry
            login_a = tc.post(
                "/api/v1/auth/login", json={"email": OP_A_EMAIL, "password": TEST_PASS}
            )
            assert login_a.status_code == 200
            op_a_uid = login_a.json()["user_id"]
            enroll_a = tc.post("/api/v1/agents/enroll", json={"agent_name": "m631-ov-a"}).json()
            assert (
                tc.post(
                    f"/api/v1/agents/{enroll_a['agent_id']}/telemetry",
                    headers={"Authorization": f"Bearer {enroll_a['one_time_token']}"},
                    json={
                        "batch_id": str(uuid4()),
                        "records": [
                            {
                                "sequence_no": 1,
                                "recorded_at": datetime.now(UTC).isoformat(),
                                "packet_loss_pct": 0.0,
                                "latency_avg_ms": 11.0,
                            }
                        ],
                    },
                ).status_code
                == 202
            )

            # 2. Operator B enrolls agent-B and ingests telemetry
            tc.cookies.clear()
            login_b = tc.post(
                "/api/v1/auth/login", json={"email": OP_B_EMAIL, "password": TEST_PASS}
            )
            assert login_b.status_code == 200
            op_b_uid = login_b.json()["user_id"]
            enroll_b = tc.post("/api/v1/agents/enroll", json={"agent_name": "m631-ov-b"}).json()
            assert (
                tc.post(
                    f"/api/v1/agents/{enroll_b['agent_id']}/telemetry",
                    headers={"Authorization": f"Bearer {enroll_b['one_time_token']}"},
                    json={
                        "batch_id": str(uuid4()),
                        "records": [
                            {
                                "sequence_no": 1,
                                "recorded_at": datetime.now(UTC).isoformat(),
                                "packet_loss_pct": 0.0,
                                "latency_avg_ms": 15.0,
                            }
                        ],
                    },
                ).status_code
                == 202
            )

            # 3. Operator B HTTP poll + WS checks
            poll_b_own = tc.get(
                f"/api/v1/realtime/poll?channels=real:overview:{op_b_uid}&after_cursor=0"
            )
            assert poll_b_own.status_code == 200
            b_agent_ids = {e["payload"].get("agent_id") for e in poll_b_own.json()["events"]}
            assert enroll_b["agent_id"] in b_agent_ids
            assert enroll_a["agent_id"] not in b_agent_ids
            assert (
                tc.get(
                    f"/api/v1/realtime/poll?channels=real:overview:{op_a_uid}&after_cursor=0"
                ).status_code
                == 403
            )
            assert (
                tc.get("/api/v1/realtime/poll?channels=real:overview&after_cursor=0").status_code
                == 403
            )
            assert (
                tc.get(
                    "/api/v1/realtime/poll?channels=real:overview:not-a-uuid&after_cursor=0"
                ).status_code
                == 403
            )
            with tc.websocket_connect("/ws/v1/stream") as ws:
                assert ws.receive_json()["type"] == "auth_ok"
                ws.send_json({"type": "subscribe", "channels": [f"real:overview:{op_b_uid}"]})
                assert ws.receive_json()["type"] == "subscribed"
                for denied in (f"real:overview:{op_a_uid}", "real:overview", "real:overview:bad"):
                    ws.send_json({"type": "subscribe", "channels": [denied]})
                    assert ws.receive_json()["type"] == "subscription_denied"

            # 4. Operator A HTTP poll + WS checks
            tc.cookies.clear()
            assert (
                tc.post(
                    "/api/v1/auth/login", json={"email": OP_A_EMAIL, "password": TEST_PASS}
                ).status_code
                == 200
            )
            poll_a_own = tc.get(
                f"/api/v1/realtime/poll?channels=real:overview:{op_a_uid}&after_cursor=0"
            )
            assert poll_a_own.status_code == 200
            a_agent_ids = {e["payload"].get("agent_id") for e in poll_a_own.json()["events"]}
            assert enroll_a["agent_id"] in a_agent_ids
            assert enroll_b["agent_id"] not in a_agent_ids
            assert (
                tc.get(
                    f"/api/v1/realtime/poll?channels=real:overview:{op_b_uid}&after_cursor=0"
                ).status_code
                == 403
            )
            assert (
                tc.get("/api/v1/realtime/poll?channels=real:overview&after_cursor=0").status_code
                == 403
            )
            with tc.websocket_connect("/ws/v1/stream") as ws:
                assert ws.receive_json()["type"] == "auth_ok"
                ws.send_json({"type": "subscribe", "channels": [f"real:overview:{op_a_uid}"]})
                assert ws.receive_json()["type"] == "subscribed"
                for denied in (f"real:overview:{op_b_uid}", "real:overview"):
                    ws.send_json({"type": "subscribe", "channels": [denied]})
                    assert ws.receive_json()["type"] == "subscription_denied"

            # 5. Demo Sandbox blocked on both global & actor-scoped real:overview (HTTP + WS)
            tc.cookies.clear()
            assert tc.post("/api/v1/auth/demo-session").status_code == 200
            assert (
                tc.get("/api/v1/realtime/poll?channels=real:overview&after_cursor=0").status_code
                == 403
            )
            assert (
                tc.get(
                    f"/api/v1/realtime/poll?channels=real:overview:{op_a_uid}&after_cursor=0"
                ).status_code
                == 403
            )
            with tc.websocket_connect("/ws/v1/stream") as ws:
                assert ws.receive_json()["type"] == "auth_ok"
                for denied in ("real:overview", f"real:overview:{op_a_uid}"):
                    ws.send_json({"type": "subscribe", "channels": [denied]})
                    assert ws.receive_json()["type"] == "subscription_denied"

            # 6. Admin retains authorized access to global real:overview (HTTP + WS)
            tc.cookies.clear()
            assert (
                tc.post(
                    "/api/v1/auth/login", json={"email": admin_email, "password": TEST_PASS}
                ).status_code
                == 200
            )
            poll_adm = tc.get(
                "/api/v1/realtime/poll?channels=real:overview&after_cursor=0&limit=100"
            )
            assert poll_adm.status_code == 200
            adm_agent_ids = {e["payload"].get("agent_id") for e in poll_adm.json()["events"]}
            assert enroll_a["agent_id"] in adm_agent_ids
            assert enroll_b["agent_id"] in adm_agent_ids
            with tc.websocket_connect("/ws/v1/stream") as ws:
                assert ws.receive_json()["type"] == "auth_ok"
                ws.send_json({"type": "subscribe", "channels": ["real:overview"]})
                assert ws.receive_json()["type"] == "subscribed"
    finally:
        asyncio.run(dispose_engine())
        asyncio.run(_cleanup_admin())
        asyncio.run(dispose_engine())
