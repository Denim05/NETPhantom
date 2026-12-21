"""PostgreSQL 16 integration tests for read-only GET /api/v1/telemetry/series (Milestone 4.5.3)."""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import delete, select

from app.core.config import Settings
from app.core.security import hash_password
from app.db.engine import dispose_engine, get_session_factory
from app.factory import create_app
from app.models.agent import AgentRegistration
from app.models.audit import AuditLog
from app.models.device import Device
from app.models.enums import UserRole
from app.models.telemetry import MonitoringSession
from app.models.user import User
from app.realtime.event_bus import get_event_bus
from app.services.auth_service import demo_rate_limiter, login_rate_limiter


def _settings() -> Settings:
    return Settings(
        app_env="test",
        jwt_secret_key="milestone-453-series-jwt-secret-key-32-plus-bytes",
        cron_secret="milestone-453-series-cron-secret",
        realtime_transport_mode="http_polling",
    )


@pytest.fixture
async def two_operators() -> AsyncIterator[dict[str, str]]:
    login_rate_limiter._buckets.clear()
    demo_rate_limiter._buckets.clear()
    get_event_bus().reset()

    factory = get_session_factory(_settings())
    tag = uuid4().hex[:8]
    op_a_email = f"op-a-453-{tag}@netphantom.test"
    op_b_email = f"op-b-453-{tag}@netphantom.test"
    password = "Strong453Password!2026"

    async with factory() as session:
        op_a = User(
            email=op_a_email,
            display_name="Operator A",
            password_hash=hash_password(password),
            role=UserRole.OPERATOR,
            is_active=True,
        )
        op_b = User(
            email=op_b_email,
            display_name="Operator B",
            password_hash=hash_password(password),
            role=UserRole.OPERATOR,
            is_active=True,
        )
        session.add_all([op_a, op_b])
        await session.commit()
        uid_a, uid_b = op_a.id, op_b.id

    yield {
        "op_a_email": op_a_email,
        "op_b_email": op_b_email,
        "password": password,
    }

    async with factory() as session:
        agent_ids = (
            await session.execute(
                select(AgentRegistration.id).where(
                    AgentRegistration.owner_user_id.in_([uid_a, uid_b])
                )
            )
        ).scalars().all()
        if agent_ids:
            await session.execute(
                delete(MonitoringSession).where(
                    MonitoringSession.agent_registration_id.in_(agent_ids)
                )
            )
            await session.execute(
                delete(Device).where(Device.agent_registration_id.in_(agent_ids))
            )
            await session.execute(
                delete(AgentRegistration).where(AgentRegistration.id.in_(agent_ids))
            )
        await session.execute(
            delete(AuditLog).where(AuditLog.actor_id.in_([str(uid_a), str(uid_b)]))
        )
        await session.execute(delete(User).where(User.id.in_([uid_a, uid_b])))
        await session.commit()
    await dispose_engine()


async def test_telemetry_series_permissions_provenance_ordering_and_bounds(
    two_operators: dict[str, str],
) -> None:
    app = create_app(_settings())
    transport = httpx.ASGITransport(app=app)

    async with (
        httpx.AsyncClient(transport=transport, base_url="https://netphantom.test") as client_a,
        httpx.AsyncClient(transport=transport, base_url="https://netphantom.test") as client_b,
        httpx.AsyncClient(transport=transport, base_url="https://netphantom.test") as demo_client,
        httpx.AsyncClient(transport=transport, base_url="https://netphantom.test") as anon_client,
    ):
        # Unauthenticated rejected with 401
        unauth = await anon_client.get("/api/v1/telemetry/series?source_type=REAL_AGENT")
        assert unauth.status_code == 401

        # Demo Sandbox rejected with 403 for REAL_AGENT, honest empty for SIMULATED_ENGINE
        assert (await demo_client.post("/api/v1/auth/demo-session")).status_code == 200
        demo_real = await demo_client.get("/api/v1/telemetry/series?source_type=REAL_AGENT")
        assert demo_real.status_code == 403
        demo_sim = await demo_client.get("/api/v1/telemetry/series?source_type=SIMULATED_ENGINE")
        assert demo_sim.status_code == 200
        assert demo_sim.json()["source_type"] == "SIMULATED_ENGINE"

        # Operator A logs in & enrolls agent
        assert (
            await client_a.post(
                "/api/v1/auth/login",
                json={"email": two_operators["op_a_email"], "password": two_operators["password"]},
            )
        ).status_code == 200

        enroll = await client_a.post(
            "/api/v1/agents/enroll",
            json={"agent_name": "SeriesTest-Win11"},
        )
        assert enroll.status_code == 201
        agent_id = enroll.json()["agent_id"]
        device_id = enroll.json()["device_id"]
        token = enroll.json()["one_time_token"]

        # Honest empty results before any metrics arrive
        empty_res = await client_a.get(
            f"/api/v1/telemetry/series?source_type=REAL_AGENT&agent_id={agent_id}&window=1h"
        )
        assert empty_res.status_code == 200
        assert empty_res.json()["items"] == []
        assert empty_res.json()["total"] == 0

        # Ingest 3 genuine REAL_AGENT records (including null latency on system snapshot)
        now = datetime.now(UTC)
        t1 = (now - timedelta(minutes=10)).isoformat()
        t2 = (now - timedelta(minutes=5)).isoformat()
        t3 = (now - timedelta(minutes=1)).isoformat()
        push = await anon_client.post(
            f"/api/v1/agents/{agent_id}/telemetry",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "batch_id": str(uuid4()),
                "source_type": "REAL_AGENT",
                "records": [
                    {
                        "sequence_no": 1,
                        "recorded_at": t1,
                        "latency_avg_ms": 18.5,
                        "gateway_rtt_ms": 2.1,
                        "dns_rtt_ms": 12.0,
                        "dns_rcode": "NOERROR",
                        "internet_reachable": True,
                        "probe_details": {
                            "collector": "network_probes",
                            "connectivity_state": "CONNECTIVITY_OK",
                        },
                    },
                    {
                        "sequence_no": 2,
                        "recorded_at": t2,
                        "latency_avg_ms": None,
                        "throughput_rx_kbps": 320.4,
                        "throughput_tx_kbps": 95.1,
                        "probe_details": {
                            "collector": "system_metrics",
                            "cpu_overall_percent": 31.4,
                            "memory_utilization_pct": 68.2,
                        },
                    },
                    {
                        "sequence_no": 3,
                        "recorded_at": t3,
                        "latency_avg_ms": 22.0,
                        "packet_loss_pct": 0.0,
                        "jitter_ms": 1.8,
                        "gateway_rtt_ms": 2.4,
                        "internet_reachable": True,
                        "probe_details": {
                            "collector": "network_probes",
                            "connectivity_state": "CONNECTIVITY_OK",
                        },
                    },
                ],
            },
        )
        assert push.status_code == 202

        # Verify ascending order, null preservation (no fake 0.0), and provenance
        series = await client_a.get(
            f"/api/v1/telemetry/series?source_type=REAL_AGENT&device_id={device_id}&window=1h"
        )
        assert series.status_code == 200
        body = series.json()
        assert body["total"] == 3
        assert [p["recorded_at"] for p in body["items"]] == sorted(
            p["recorded_at"] for p in body["items"]
        )
        assert body["items"][1]["latency_avg_ms"] is None  # No fake replacement zero
        assert body["items"][1]["probe_details"]["cpu_overall_percent"] == 31.4
        assert all(p["source_type"] == "REAL_AGENT" for p in body["items"])

        # Bounded limit returns latest N in ascending order
        limited = await client_a.get(
            f"/api/v1/telemetry/series?source_type=REAL_AGENT&agent_id={agent_id}&limit=2"
        )
        assert limited.status_code == 200
        assert limited.json()["total"] == 2
        assert limited.json()["items"][-1]["latency_avg_ms"] == 22.0

        # Invalid window / out-of-bounds limit rejected with 422
        assert (
            await client_a.get("/api/v1/telemetry/series?source_type=REAL_AGENT&window=99d")
        ).status_code == 422
        assert (
            await client_a.get("/api/v1/telemetry/series?source_type=REAL_AGENT&limit=5000")
        ).status_code == 422

        # Operator B cannot read Operator A's real agent telemetry -> 403
        assert (
            await client_b.post(
                "/api/v1/auth/login",
                json={"email": two_operators["op_b_email"], "password": two_operators["password"]},
            )
        ).status_code == 200
        forbidden = await client_b.get(
            f"/api/v1/telemetry/series?source_type=REAL_AGENT&agent_id={agent_id}"
        )
        assert forbidden.status_code == 403
