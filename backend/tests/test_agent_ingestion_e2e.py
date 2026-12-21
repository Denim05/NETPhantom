"""End-to-end PostgreSQL 16 + FastAPI + Local Agent (SQLite WAL & httpx) tests (Milestone 4.4)."""

from __future__ import annotations

import importlib.util
import sys
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import delete, func, select

from app.core.config import Settings
from app.core.security import hash_password
from app.db.engine import dispose_engine, get_session_factory
from app.factory import create_app
from app.models.agent import AgentRegistration
from app.models.audit import AuditLog
from app.models.device import Device
from app.models.enums import AgentStatus, DataSourceType, UserRole
from app.models.telemetry import MonitoringSession, NetworkMetric
from app.models.user import User
from app.realtime.event_bus import get_event_bus
from app.services.auth_service import demo_rate_limiter, login_rate_limiter


def _load_offline_ring_buffer_cls() -> Any:
    """Load the agent's stdlib-only OfflineRingBuffer module without pulling agent-only deps."""
    buf_path = Path(__file__).resolve().parents[2] / "agent" / "netphantom_agent" / "buffer.py"
    spec = importlib.util.spec_from_file_location("netphantom_agent_buffer_e2e", buf_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module.OfflineRingBuffer


OfflineRingBuffer = _load_offline_ring_buffer_cls()


def _e2e_settings() -> Settings:
    return Settings(
        app_env="test",
        jwt_secret_key="milestone-44-e2e-jwt-secret-key-32-plus-bytes",
        cron_secret="milestone-44-e2e-cron-secret",
        realtime_transport_mode="http_polling",
    )


@pytest.fixture
async def e2e_env() -> AsyncIterator[dict[str, str]]:
    login_rate_limiter._buckets.clear()
    demo_rate_limiter._buckets.clear()
    get_event_bus().reset()

    settings = _e2e_settings()
    factory = get_session_factory(settings)
    tag = uuid4().hex[:8]
    email = f"op-m44-{tag}@netphantom.test"
    password = "StrongM44Password!2026"

    async with factory() as session:
        user = User(
            email=email,
            display_name="M44 Operator",
            password_hash=hash_password(password),
            role=UserRole.OPERATOR,
            is_active=True,
        )
        session.add(user)
        await session.commit()
        user_id = user.id

    yield {"email": email, "password": password, "user_id": str(user_id)}

    async with factory() as session:
        agent_ids = (
            await session.execute(
                select(AgentRegistration.id).where(AgentRegistration.owner_user_id == user_id)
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
        await session.execute(delete(AuditLog).where(AuditLog.actor_id == str(user_id)))
        await session.execute(delete(User).where(User.id == user_id))
        await session.commit()
    await dispose_engine()


async def test_e2e_agent_heartbeat_telemetry_idempotency_recovery_and_revocation(
    e2e_env: dict[str, str],
    tmp_path: Path,
) -> None:
    app = create_app(_e2e_settings())
    asgi_transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(
        transport=asgi_transport, base_url="https://netphantom.test"
    ) as op_client:
        # 1. Operator logs in and enrolls two agents (A and B)
        login_resp = await op_client.post(
            "/api/v1/auth/login",
            json={"email": e2e_env["email"], "password": e2e_env["password"]},
        )
        assert login_resp.status_code == 200

        enroll_a = await op_client.post(
            "/api/v1/agents/enroll",
            json={"agent_name": "Win11-M44-Primary"},
        )
        assert enroll_a.status_code == 201
        agent_a_id = enroll_a.json()["agent_id"]
        agent_a_token = enroll_a.json()["one_time_token"]

        enroll_b = await op_client.post(
            "/api/v1/agents/enroll",
            json={"agent_name": "Win11-M44-Secondary"},
        )
        assert enroll_b.status_code == 201
        agent_b_token = enroll_b.json()["one_time_token"]

        # 2. Open real local agent SQLite WAL ring buffer
        db_path = tmp_path / "agent_buffer.db"
        ring_buffer = OfflineRingBuffer(db_path)
        ring_buffer.open()
        agent_headers = {"Authorization": f"Bearer {agent_a_token}"}

        # 3. Heartbeat transitions PENDING -> ONLINE in PostgreSQL 16
        hb_resp = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/heartbeat",
            headers=agent_headers,
            json={
                "agent_version": "0.4.0-m4.4",
                "os_name": "Windows",
                "os_version": "10.0.26300",
                "capabilities": {"psutil_available": True, "dnspython_available": True},
                "packet_inspection_opted_in": False,
                "uptime_seconds": 120.5,
                "buffer_pending_count": 0,
                "dropped_buffer_count": 0,
            },
        )
        assert hb_resp.status_code == 200
        assert hb_resp.json()["status"] == "ONLINE"

        factory = get_session_factory(_e2e_settings())
        async with factory() as session:
            reg = (
                await session.execute(
                    select(AgentRegistration).where(AgentRegistration.id == UUID(agent_a_id))
                )
            ).scalar_one()
            assert reg.status == AgentStatus.ONLINE
            assert reg.last_heartbeat_at is not None
            assert reg.os_name == "Windows"

        # 4. Enqueue 2 real telemetry records -> flush -> 202 Accepted
        now_iso = datetime.now(UTC).isoformat()
        ring_buffer.enqueue(
            {
                "recorded_at": now_iso,
                "latency_avg_ms": 14.2,
                "packet_loss_pct": 0.0,
                "gateway_rtt_ms": 1.8,
                "dns_rtt_ms": 11.5,
                "dns_rcode": "NOERROR",
                "internet_reachable": True,
                "connection_failures": 0,
                "probe_details": {"collector": "network_probes", "source_type": "REAL_AGENT"},
            },
            dedupe_key="e2e-1",
        )
        ring_buffer.enqueue(
            {
                "recorded_at": now_iso,
                "throughput_rx_kbps": 420.5,
                "throughput_tx_kbps": 88.1,
                "interface_errors": 0,
                "connection_failures": 0,
                "probe_details": {"collector": "system_metrics", "source_type": "REAL_AGENT"},
            },
            dedupe_key="e2e-2",
        )

        # Peek stable batch_id from SQLite WAL and push to PostgreSQL 16 backend
        first_batch = ring_buffer.peek_batch(max_records=50)
        assert first_batch is not None
        assert len(first_batch.records) == 2

        push_resp = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/telemetry",
            headers=agent_headers,
            json={
                "batch_id": str(first_batch.batch_id),
                "source_type": "REAL_AGENT",
                "records": first_batch.records,
            },
        )
        assert push_resp.status_code == 202
        assert push_resp.json()["accepted_count"] == 2
        assert push_resp.json()["deduplicated_count"] == 0
        ring_buffer.acknowledge_batch(first_batch.batch_id)
        assert ring_buffer.pending_count() == 0

        # 5. Replay exact same batch_id + sequence_no (lost-response recovery) -> zero duplicates!
        replay_resp = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/telemetry",
            headers=agent_headers,
            json={
                "batch_id": str(first_batch.batch_id),
                "source_type": "REAL_AGENT",
                "records": first_batch.records,
            },
        )
        assert replay_resp.status_code == 202
        assert replay_resp.json()["accepted_count"] == 0
        assert replay_resp.json()["deduplicated_count"] == 2

        async with factory() as session:
            count_rows = (
                await session.execute(
                    select(func.count(NetworkMetric.id)).where(
                        NetworkMetric.batch_id == first_batch.batch_id
                    )
                )
            ).scalar_one()
            assert count_rows == 2
            source_types = (
                await session.execute(
                    select(NetworkMetric.source_type).where(
                        NetworkMetric.batch_id == first_batch.batch_id
                    )
                )
            ).scalars().all()
            assert all(st == DataSourceType.REAL_AGENT for st in source_types)

        # 6. Offline outage + restart persistence + recovery
        ring_buffer.enqueue(
            {
                "recorded_at": datetime.now(UTC).isoformat(),
                "latency_avg_ms": 19.7,
                "packet_loss_pct": 0.0,
                "connection_failures": 0,
                "probe_details": {"offline_buffered": True},
            },
            dedupe_key="e2e-offline-1",
        )
        ring_buffer.close()  # Simulate host/agent restart while offline

        reopened = OfflineRingBuffer(db_path)
        reopened.open()
        assert reopened.pending_count() == 1
        offline_batch = reopened.peek_batch(max_records=50)
        assert offline_batch is not None
        recovery_resp = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/telemetry",
            headers=agent_headers,
            json={
                "batch_id": str(offline_batch.batch_id),
                "source_type": "REAL_AGENT",
                "records": offline_batch.records,
            },
        )
        assert recovery_resp.status_code == 202
        assert recovery_resp.json()["accepted_count"] == 1
        reopened.acknowledge_batch(offline_batch.batch_id)
        assert reopened.pending_count() == 0
        reopened.close()

        # 7. Provenance enforcement: SIMULATED_ENGINE rejected with 422
        bad_prov = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/telemetry",
            headers={"Authorization": f"Bearer {agent_a_token}"},
            json={
                "batch_id": str(uuid4()),
                "source_type": "SIMULATED_ENGINE",
                "records": [{"sequence_no": 1, "recorded_at": now_iso}],
            },
        )
        assert bad_prov.status_code == 422

        # 8. Invalid payload (empty records, negative latency) rejected with 422
        bad_payload = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/telemetry",
            headers={"Authorization": f"Bearer {agent_a_token}"},
            json={
                "batch_id": str(uuid4()),
                "source_type": "REAL_AGENT",
                "records": [
                    {"sequence_no": 1, "recorded_at": now_iso, "latency_avg_ms": -5.0}
                ],
            },
        )
        assert bad_payload.status_code == 422

        # 9. Cross-agent scoped token (agent B token on agent A endpoint) -> 403
        cross_agent = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/heartbeat",
            headers={"Authorization": f"Bearer {agent_b_token}"},
            json={"agent_version": "0.4.0-m4.4"},
        )
        assert cross_agent.status_code == 403

        # 10. Invalid token -> 401
        bad_tok = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/heartbeat",
            headers={"Authorization": "Bearer np_agt_invalid_token_000000000000"},
            json={"agent_version": "0.4.0-m4.4"},
        )
        assert bad_tok.status_code == 401

        # 11. Revoke agent A -> subsequent heartbeat and telemetry pushes return 401
        revoke_resp = await op_client.post(f"/api/v1/agents/{agent_a_id}/revoke")
        assert revoke_resp.status_code == 200

        post_revoke_hb = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/heartbeat",
            headers=agent_headers,
            json={"agent_version": "0.4.0-m4.4"},
        )
        assert post_revoke_hb.status_code == 401

        post_revoke_tel = await op_client.post(
            f"/api/v1/agents/{agent_a_id}/telemetry",
            headers=agent_headers,
            json={
                "batch_id": str(uuid4()),
                "source_type": "REAL_AGENT",
                "records": [{"sequence_no": 1, "recorded_at": now_iso}],
            },
        )
        assert post_revoke_tel.status_code == 401
