"""Comprehensive PostgreSQL-backed Milestone 3.3 API, RBAC, Demo Sandbox & Realtime tests."""

from __future__ import annotations

from collections.abc import AsyncIterator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from starlette.websockets import WebSocketDisconnect

from app.core.config import Settings
from app.core.security import hash_agent_token, hash_password
from app.db.engine import dispose_engine, get_session_factory
from app.factory import create_app
from app.models.agent import AgentRegistration
from app.models.audit import AuditLog
from app.models.device import Device
from app.models.enums import DataSourceType, DeviceType, UserRole
from app.models.simulation import SimulatedNetwork, SimulationNode
from app.models.user import User
from app.realtime.event_bus import get_event_bus
from app.services.auth_service import demo_rate_limiter, login_rate_limiter


def _test_settings(
    *, realtime_mode: str = "http_polling", gemini_key: str = "AIzaTestSecretNeverLeak"
) -> Settings:
    return Settings(
        app_env="test",
        jwt_secret_key="milestone-33-test-jwt-secret-key-32-plus-bytes",
        cron_secret="milestone-33-test-cron-secret",
        gemini_api_key=gemini_key,
        realtime_transport_mode=realtime_mode,  # type: ignore[arg-type]
    )


@pytest.fixture
async def seeded_users() -> AsyncIterator[dict[str, dict[str, str]]]:
    """Create isolated admin, operator A, operator B, inactive user, and a virtual sim node."""
    login_rate_limiter._buckets.clear()
    demo_rate_limiter._buckets.clear()
    get_event_bus().reset()

    settings = _test_settings()
    factory = get_session_factory(settings)
    tag = uuid4().hex[:8]

    admin_email = f"admin-{tag}@netphantom.test"
    op_a_email = f"op-a-{tag}@netphantom.test"
    op_b_email = f"op-b-{tag}@netphantom.test"
    inactive_email = f"inactive-{tag}@netphantom.test"
    password = "StrongTestPassword!2026"

    async with factory() as session:
        admin = User(
            email=admin_email,
            display_name="Admin User",
            password_hash=hash_password(password),
            role=UserRole.ADMIN,
            is_active=True,
        )
        op_a = User(
            email=op_a_email,
            display_name="Operator Alpha",
            password_hash=hash_password(password),
            role=UserRole.OPERATOR,
            is_active=True,
        )
        op_b = User(
            email=op_b_email,
            display_name="Operator Beta",
            password_hash=hash_password(password),
            role=UserRole.OPERATOR,
            is_active=True,
        )
        inactive = User(
            email=inactive_email,
            display_name="Inactive User",
            password_hash=hash_password(password),
            role=UserRole.OPERATOR,
            is_active=False,
        )
        sim_net = SimulatedNetwork(
            name=f"SimLab-{tag}",
            preset_key=f"preset-{tag}",
            is_preset=True,
            default_seed=42,
        )
        session.add_all([admin, op_a, op_b, inactive, sim_net])
        await session.flush()

        sim_node = SimulationNode(
            network_id=sim_net.id,
            node_key="ep-demo-1",
            label="Demo Endpoint 1",
            node_type=DeviceType.ENDPOINT,
            ip_label="10.20.0.10",
        )
        session.add(sim_node)
        await session.flush()

        sim_device = Device(
            source_type=DataSourceType.SIMULATED_ENGINE,
            simulation_node_id=sim_node.id,
            name=f"Demo Endpoint {tag}",
            device_type=DeviceType.ENDPOINT,
            primary_ip="10.20.0.10",
            os_platform="Virtual",
            status="RUNNING",
        )
        session.add(sim_device)
        await session.commit()

        user_ids = [admin.id, op_a.id, op_b.id, inactive.id]
        sim_net_id = sim_net.id
        sim_device_id = sim_device.id

    try:
        yield {
            "admin": {"email": admin_email, "password": password, "id": str(user_ids[0])},
            "op_a": {"email": op_a_email, "password": password, "id": str(user_ids[1])},
            "op_b": {"email": op_b_email, "password": password, "id": str(user_ids[2])},
            "inactive": {"email": inactive_email, "password": password, "id": str(user_ids[3])},
            "sim": {"network_id": str(sim_net_id), "device_id": str(sim_device_id), "tag": tag},
        }
    finally:
        async with factory() as session:
            # Clean up created records cleanly in FK order
            await session.execute(
                delete(AgentRegistration).where(AgentRegistration.owner_user_id.in_(user_ids))
            )
            await session.execute(delete(SimulatedNetwork).where(SimulatedNetwork.id == sim_net_id))
            await session.execute(delete(User).where(User.id.in_(user_ids)))
            await session.execute(
                delete(AuditLog).where(
                    AuditLog.actor_id.in_([str(u) for u in user_ids] + ["anonymous"])
                )
            )
            await session.commit()
        await dispose_engine()


def _login(client: TestClient, email: str, password: str) -> None:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


async def test_auth_login_logout_invalid_and_inactive_sessions(
    seeded_users: dict[str, dict[str, str]],
) -> None:
    app = create_app(_test_settings())
    client = TestClient(app)

    # Unauthenticated /me rejected
    assert client.get("/api/v1/auth/me").status_code == 401

    # Wrong password rejected + logged
    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"email": seeded_users["op_a"]["email"], "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401
    assert bad_pw.json()["error"]["code"] == "UNAUTHORIZED"

    # Nonexistent email rejected
    no_user = client.post(
        "/api/v1/auth/login",
        json={"email": "missing@netphantom.test", "password": "StrongTestPassword!2026"},
    )
    assert no_user.status_code == 401

    # Inactive account rejected
    inactive_res = client.post(
        "/api/v1/auth/login",
        json={
            "email": seeded_users["inactive"]["email"],
            "password": seeded_users["inactive"]["password"],
        },
    )
    assert inactive_res.status_code == 401

    # Valid operator login sets HttpOnly cookie and unlocks /me
    ok = client.post(
        "/api/v1/auth/login",
        json={"email": seeded_users["op_a"]["email"], "password": seeded_users["op_a"]["password"]},
    )
    assert ok.status_code == 200
    assert "httponly" in ok.headers.get("set-cookie", "").lower()
    body = ok.json()
    assert body["role"] == "operator"
    assert body["session_mode"] == "OPERATOR"
    assert body["permissions"]["can_enroll_agents"] is True
    assert body["permissions"]["can_view_audit_logs"] is False

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == seeded_users["op_a"]["email"]

    # Logout clears cookie and revokes access
    out = client.post("/api/v1/auth/logout")
    assert out.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # Tampered Bearer JWT rejected
    assert (
        client.get(
            "/api/v1/auth/me", headers={"Authorization": "Bearer tampered.jwt.val"}
        ).status_code
        == 401
    )


async def test_demo_sandbox_strict_isolation_from_real_agents_and_settings(
    seeded_users: dict[str, dict[str, str]],
) -> None:
    app = create_app(_test_settings())
    admin_client = TestClient(app)
    _login(admin_client, seeded_users["admin"]["email"], seeded_users["admin"]["password"])

    # Admin enrolls a real agent to ensure Demo Sandbox cannot discover or touch it
    enrolled = admin_client.post("/api/v1/agents/enroll", json={"agent_name": "AdminPrivateLaptop"})
    assert enrolled.status_code == 201
    real_agent_id = enrolled.json()["agent_id"]
    real_device_id = enrolled.json()["device_id"]

    # Start 1-click Demo Sandbox session
    demo_client = TestClient(app)
    demo_res = demo_client.post("/api/v1/auth/demo-session")
    assert demo_res.status_code == 200
    demo_body = demo_res.json()
    assert demo_body["role"] == "demo_viewer"
    assert demo_body["session_mode"] == "DEMO_SANDBOX"
    assert demo_body["permissions"]["can_access_real_agents"] is False
    assert demo_body["permissions"]["can_modify_settings"] is False
    assert demo_body["permissions"]["can_run_simulations"] is True

    # ALL real-agent controls, real devices, settings mutations, and audit logs MUST return 403
    assert demo_client.post("/api/v1/agents/enroll", json={"agent_name": "Hack"}).status_code == 403
    assert demo_client.get("/api/v1/agents").status_code == 403
    assert demo_client.post(f"/api/v1/agents/{real_agent_id}/revoke").status_code == 403
    assert (
        demo_client.patch(
            f"/api/v1/agents/{real_agent_id}/config",
            json={"probe_config": {"interval_seconds": 10}},
        ).status_code
        == 403
    )
    assert demo_client.get("/api/v1/devices?source_type=REAL_AGENT").status_code == 403
    assert demo_client.get(f"/api/v1/devices/{real_device_id}").status_code == 403
    assert (
        demo_client.patch(
            "/api/v1/settings/preferences", json={"table_density": "compact"}
        ).status_code
        == 403
    )
    assert demo_client.get("/api/v1/audit-logs").status_code == 403
    assert demo_client.get("/api/v1/realtime/poll?channels=real:overview").status_code == 403
    assert demo_client.get("/api/v1/realtime/poll?channels=anomalies:REAL_AGENT").status_code == 403

    # Demo Sandbox CAN view simulated inventory, honest overview, system status, and sim polling
    sim_devs = demo_client.get("/api/v1/devices?source_type=SIMULATED_ENGINE")
    assert sim_devs.status_code == 200
    assert sim_devs.json()["source_type"] == "SIMULATED_ENGINE"
    assert all(item["source_type"] == "SIMULATED_ENGINE" for item in sim_devs.json()["items"])

    overview = demo_client.get("/api/v1/telemetry/overview")
    assert overview.status_code == 200
    assert overview.json()["real"]["status"] == "LOCKED_IN_DEMO_SANDBOX"
    assert overview.json()["real"]["online_agents"] is None
    assert overview.json()["real"]["avg_latency_ms"] is None

    sys_cfg = demo_client.get("/api/v1/settings/system")
    assert sys_cfg.status_code == 200
    assert "AIzaTestSecretNeverLeak" not in sys_cfg.text
    assert sys_cfg.json()["realtime_transport_mode"] == "http_polling"

    sim_poll = demo_client.get("/api/v1/realtime/poll?channels=anomalies:SIMULATED_ENGINE")
    assert sim_poll.status_code == 200
    assert sim_poll.json()["transport"] == "HTTP_POLLING"


async def test_agent_enrollment_one_time_token_hash_ownership_and_revocation(
    seeded_users: dict[str, dict[str, str]],
) -> None:
    settings = _test_settings()
    app = create_app(settings)
    op_a = TestClient(app)
    op_b = TestClient(app)
    admin = TestClient(app)

    _login(op_a, seeded_users["op_a"]["email"], seeded_users["op_a"]["password"])
    _login(op_b, seeded_users["op_b"]["email"], seeded_users["op_b"]["password"])
    _login(admin, seeded_users["admin"]["email"], seeded_users["admin"]["password"])

    # Invalid SSRF/injection probe target rejected with 422
    bad_enroll = op_a.post(
        "/api/v1/agents/enroll",
        json={
            "agent_name": "BadProbeHost",
            "probe_config": {"ping_targets": ["169.254.169.254"]},
        },
    )
    assert bad_enroll.status_code == 422

    # Valid enrollment returns one-time raw token ONCE
    enroll_res = op_a.post(
        "/api/v1/agents/enroll",
        json={
            "agent_name": "Alpha-Win11",
            "probe_config": {
                "interval_seconds": 10,
                "ping_targets": ["1.1.1.1"],
                "dns_domains": ["example.com"],
                "reference_dns": "1.1.1.1",
                "probes_per_cycle": 5,
            },
        },
    )
    assert enroll_res.status_code == 201
    enrolled = enroll_res.json()
    raw_token = enrolled["one_time_token"]
    agent_id = enrolled["agent_id"]
    device_id = enrolled["device_id"]
    assert raw_token.startswith("np_agt_")

    # Verify PostgreSQL stores ONLY SHA-256 hash, never the raw token
    factory = get_session_factory(settings)
    async with factory() as db:
        row = (
            await db.execute(select(AgentRegistration).where(AgentRegistration.id == agent_id))
        ).scalar_one()
        assert row.token_hash == hash_agent_token(raw_token)
        assert row.token_hash != raw_token

    # Subsequent listing NEVER exposes raw token or token_hash
    list_res = op_a.get("/api/v1/agents")
    assert list_res.status_code == 200
    assert raw_token not in list_res.text
    assert hash_agent_token(raw_token) not in list_res.text
    assert list_res.json()["total"] == 1

    # Operator B CANNOT see, update, or revoke Operator A's agent or real device (ownership check)
    assert op_b.get("/api/v1/agents").json()["total"] == 0
    assert op_b.get(f"/api/v1/devices/{device_id}").status_code == 403
    assert op_b.post(f"/api/v1/agents/{agent_id}/revoke").status_code == 403
    assert (
        op_b.patch(
            f"/api/v1/agents/{agent_id}/config",
            json={"probe_config": {"interval_seconds": 15}},
        ).status_code
        == 403
    )

    # Scoped agent token authenticates for its OWN agent_id, rejected for a different agent_id
    anon = TestClient(app)
    id_ok = anon.get(
        f"/api/v1/agents/{agent_id}/identity",
        headers={"Authorization": f"Bearer {raw_token}"},
    )
    assert id_ok.status_code == 200
    assert id_ok.json()["agent_id"] == agent_id
    assert id_ok.json()["packet_inspection_opted_in"] is False

    other_id = str(uuid4())
    id_wrong_scope = anon.get(
        f"/api/v1/agents/{other_id}/identity",
        headers={"Authorization": f"Bearer {raw_token}"},
    )
    assert id_wrong_scope.status_code == 403

    # Operator A updates probe config cleanly
    cfg_ok = op_a.patch(
        f"/api/v1/agents/{agent_id}/config",
        json={"probe_config": {"interval_seconds": 15, "ping_targets": ["8.8.8.8"]}},
    )
    assert cfg_ok.status_code == 200
    assert cfg_ok.json()["probe_config"]["interval_seconds"] == 15

    # Operator A revokes token -> immediate HTTP 401 on subsequent agent authentication!
    rev = op_a.post(f"/api/v1/agents/{agent_id}/revoke")
    assert rev.status_code == 200
    assert rev.json()["status"] == "REVOKED"

    # Second revoke returns 409 Conflict
    assert op_a.post(f"/api/v1/agents/{agent_id}/revoke").status_code == 409

    # Revoked token MUST no longer authenticate
    id_revoked = anon.get(
        f"/api/v1/agents/{agent_id}/identity",
        headers={"Authorization": f"Bearer {raw_token}"},
    )
    assert id_revoked.status_code == 401

    # Admin CAN inspect audit logs and verify security events were recorded without secrets
    assert op_a.get("/api/v1/audit-logs").status_code == 403
    logs_res = admin.get("/api/v1/audit-logs?limit=50")
    assert logs_res.status_code == 200
    assert raw_token not in logs_res.text
    actions = {item["action"] for item in logs_res.json()["items"]}
    assert {"AGENT_ENROLLED", "AGENT_CONFIG_UPDATED", "AGENT_TOKEN_REVOKED"}.issubset(actions)


async def test_device_provenance_separation_overview_and_preferences(
    seeded_users: dict[str, dict[str, str]],
) -> None:
    app = create_app(_test_settings())
    op_a = TestClient(app)
    _login(op_a, seeded_users["op_a"]["email"], seeded_users["op_a"]["password"])

    # Before enrolling any agent, overview honestly shows NO_ACTIVE_AGENT with None metrics
    ov_empty = op_a.get("/api/v1/telemetry/overview")
    assert ov_empty.status_code == 200
    assert ov_empty.json()["real"]["status"] == "NO_ACTIVE_AGENT"
    assert ov_empty.json()["real"]["avg_latency_ms"] is None
    assert ov_empty.json()["simulated"]["status"] == "NO_ACTIVE_SIMULATION"

    # Enroll agent -> overview shows OFFLINE (never fake ONLINE metrics!)
    op_a.post("/api/v1/agents/enroll", json={"agent_name": "OfflineLaptop"})
    ov_off = op_a.get("/api/v1/telemetry/overview")
    assert ov_off.status_code == 200
    assert ov_off.json()["real"]["status"] == "OFFLINE"
    assert ov_off.json()["real"]["online_agents"] == 0
    assert ov_off.json()["real"]["avg_latency_ms"] is None

    # Real vs Simulated devices strictly separated
    real_devs = op_a.get("/api/v1/devices?source_type=REAL_AGENT").json()
    sim_devs = op_a.get("/api/v1/devices?source_type=SIMULATED_ENGINE").json()
    assert real_devs["source_type"] == "REAL_AGENT"
    assert real_devs["total"] == 1
    assert all(d["source_type"] == "REAL_AGENT" for d in real_devs["items"])
    assert sim_devs["source_type"] == "SIMULATED_ENGINE"
    assert sim_devs["total"] >= 1
    assert all(d["source_type"] == "SIMULATED_ENGINE" for d in sim_devs["items"])

    # Preferences persist cleanly for operator
    patch_pref = op_a.patch(
        "/api/v1/settings/preferences",
        json={"timezone": "Asia/Kolkata", "table_density": "compact", "reduced_motion": True},
    )
    assert patch_pref.status_code == 200
    assert patch_pref.json()["timezone"] == "Asia/Kolkata"
    assert patch_pref.json()["table_density"] == "compact"
    assert patch_pref.json()["reduced_motion"] is True

    get_pref = op_a.get("/api/v1/settings/preferences")
    assert get_pref.status_code == 200
    assert get_pref.json()["timezone"] == "Asia/Kolkata"


async def test_http_polling_cursor_and_optional_local_websocket_policy(
    seeded_users: dict[str, dict[str, str]],
) -> None:
    # 1. Default Embarko mode: HTTP polling works with monotonic cursors; WS explicitly closed 4403
    app_http = create_app(_test_settings(realtime_mode="http_polling"))
    op = TestClient(app_http)
    _login(op, seeded_users["op_a"]["email"], seeded_users["op_a"]["password"])

    bus = get_event_bus()
    ev1 = bus.publish(
        event_type="sim.tick",
        source_type=DataSourceType.SIMULATED_ENGINE,
        channel="anomalies:SIMULATED_ENGINE",
        payload={"tick": 1},
    )
    ev2 = bus.publish(
        event_type="sim.tick",
        source_type=DataSourceType.SIMULATED_ENGINE,
        channel="anomalies:SIMULATED_ENGINE",
        payload={"tick": 2},
    )

    poll1 = op.get("/api/v1/realtime/poll?channels=anomalies:SIMULATED_ENGINE&after_cursor=0")
    assert poll1.status_code == 200
    p1_data = poll1.json()
    assert p1_data["transport"] == "HTTP_POLLING"
    assert [e["cursor"] for e in p1_data["events"]] == [ev1.cursor, ev2.cursor]
    assert p1_data["next_cursor"] == ev2.cursor

    # Polling with after_cursor == next_cursor returns empty incremental list
    poll2 = op.get(
        f"/api/v1/realtime/poll?channels=anomalies:SIMULATED_ENGINE&after_cursor={p1_data['next_cursor']}"
    )
    assert poll2.status_code == 200
    assert poll2.json()["events"] == []

    # Publish one more event -> incremental poll receives only ev3
    ev3 = bus.publish(
        event_type="sim.tick",
        source_type=DataSourceType.SIMULATED_ENGINE,
        channel="anomalies:SIMULATED_ENGINE",
        payload={"tick": 3},
    )
    poll3 = op.get(
        f"/api/v1/realtime/poll?channels=anomalies:SIMULATED_ENGINE&after_cursor={p1_data['next_cursor']}"
    )
    assert poll3.status_code == 200
    assert [e["cursor"] for e in poll3.json()["events"]] == [ev3.cursor]

    # Verify WS explicitly rejects connections in Embarko http_polling mode (no misleading WS)
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with op.websocket_connect("/ws/v1/stream") as ws:
            ws.receive_json()
    assert exc_info.value.code == 4403

    # 2. Optional local-development WebSocket mode works using the same event contract & RBAC
    app_ws = create_app(_test_settings(realtime_mode="websocket"))
    demo_ws_client = TestClient(app_ws)
    assert demo_ws_client.post("/api/v1/auth/demo-session").status_code == 200

    with demo_ws_client.websocket_connect("/ws/v1/stream") as ws:
        auth_ok = ws.receive_json()
        assert auth_ok == {"type": "auth_ok", "role": "demo_viewer"}

        # Demo viewer blocked from real:* channel over WS too!
        ws.send_json({"type": "subscribe", "channels": ["real:overview"]})
        denied = ws.receive_json()
        assert denied["type"] == "subscription_denied"

        # Demo viewer allowed on anomalies:SIMULATED_ENGINE channel; malformed session rejected
        ws.send_json({"type": "subscribe", "channels": ["anomalies:SIMULATED_ENGINE"]})
        sub_ok = ws.receive_json()
        assert sub_ok == {"type": "subscribed", "channels": ["anomalies:SIMULATED_ENGINE"]}

        ws.send_json({"type": "subscribe", "channels": ["sim:session:demo-1"]})
        malformed = ws.receive_json()
        assert malformed["type"] == "subscription_denied"
