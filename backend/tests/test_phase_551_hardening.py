"""Phase 5.5.1 Acceptance Hardening Tests (P55-F01 & P55-F02).

Covers:
- P55-F01: Actor-scoped simulated overview aggregation (Operator A vs Operator B,
  Demo Sandbox isolation, multiple networks/sessions, empty overview, REAL_AGENT regression).
- P55-F02: Deterministic blind PRNG checkpointing (bit-identical equivalence across fault
  injection & clearing, zero fault-truth leakage, viewport sanitization, corrupted/stale
  checkpoint fallback to full replay, RESET checkpoint invalidation).
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

import httpx
import pytest
from sqlalchemy import delete, select

from app.api.v1.simulations import reset_simulation_rate_limiter
from app.core.security import hash_password
from app.db.engine import dispose_engine, get_session_factory
from app.factory import create_app
from app.models.audit import AuditLog
from app.models.enums import UserRole
from app.models.simulation import SimulatedNetwork
from app.models.telemetry import MonitoringSession
from app.models.user import User
from app.services.simulation_service import (
    _CHECKPOINTS_KEY,
    CHECKPOINT_INTERVAL_TICKS,
    clear_simulation_world_cache,
)
from app.simulation.engine import SimulationWorld
from app.simulation.models import FaultSpec
from app.simulation.presets import get_curated_preset

OP_A_EMAIL = "p551_op_a@netphantom.local"
OP_B_EMAIL = "p551_op_b@netphantom.local"
OP_EMPTY_EMAIL = "p551_op_empty@netphantom.local"
TEST_PASS = "NetPhantom-P551-Pass!2026"

FORBIDDEN_TRUTH_KEYS = frozenset(
    {
        "fault_id",
        "fault_type",
        "faults",
        "active_faults",
        "target_node_key",
        "target_link_key",
        "parameters",
    }
)


def _minimal_custom_network(name: str) -> dict[str, Any]:
    return {
        "name": name,
        "description": "Actor-scoped isolation test topology.",
        "default_seed": 123,
        "canvas_viewport": {"x": 0, "y": 0, "zoom": 1.0},
        "nodes": [
            {
                "node_key": "ep-1",
                "label": "Endpoint 1",
                "node_type": "endpoint",
                "ip_label": "10.91.1.10",
                "dns_node_key": "dns-1",
                "target_server_keys": ["srv-1"],
                "traffic_demand_mbps": 12.0,
            },
            {
                "node_key": "rtr-1",
                "label": "Gateway Router",
                "node_type": "router",
                "ip_label": "10.91.1.1",
                "is_gateway": True,
            },
            {
                "node_key": "dns-1",
                "label": "DNS Resolver",
                "node_type": "dns_service",
                "ip_label": "10.91.0.53",
            },
            {
                "node_key": "srv-1",
                "label": "App Server",
                "node_type": "server",
                "ip_label": "10.91.0.100",
            },
        ],
        "links": [
            {
                "link_key": "lk-ep1-rtr1",
                "source_node_key": "ep-1",
                "target_node_key": "rtr-1",
                "bandwidth_mbps": 100.0,
                "base_latency_ms": 2.0,
            },
            {
                "link_key": "lk-rtr1-dns1",
                "source_node_key": "rtr-1",
                "target_node_key": "dns-1",
                "bandwidth_mbps": 100.0,
                "base_latency_ms": 3.0,
            },
            {
                "link_key": "lk-rtr1-srv1",
                "source_node_key": "rtr-1",
                "target_node_key": "srv-1",
                "bandwidth_mbps": 100.0,
                "base_latency_ms": 5.0,
            },
        ],
    }


async def _ensure_user(email: str, display_name: str) -> UUID:
    factory = get_session_factory()
    async with factory() as db:
        existing = (
            await db.execute(select(User).where(User.email == email))
        ).scalar_one_or_none()
        if existing is not None:
            return existing.id
        user = User(
            email=email,
            password_hash=hash_password(TEST_PASS),
            display_name=display_name,
            role=UserRole.OPERATOR,
            is_active=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.id


async def _cleanup_p551_records(user_ids: list[UUID], demo_session_ids: list[UUID]) -> None:
    factory = get_session_factory()
    async with factory() as db:
        if demo_session_ids:
            await db.execute(
                delete(MonitoringSession).where(MonitoringSession.id.in_(demo_session_ids))
            )
        for uid in user_ids:
            await db.execute(
                delete(MonitoringSession).where(MonitoringSession.created_by_user_id == uid)
            )
            await db.execute(
                delete(SimulatedNetwork).where(
                    SimulatedNetwork.owner_user_id == uid,
                    SimulatedNetwork.is_preset.is_(False),
                )
            )
            await db.execute(delete(AuditLog).where(AuditLog.actor_id == str(uid)))
        await db.commit()


async def _login_headers(client: httpx.AsyncClient, email: str) -> dict[str, str]:
    client.cookies.clear()
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": TEST_PASS},
    )
    assert resp.status_code == 200, resp.text
    cookie = resp.cookies.get("netphantom_session")
    client.cookies.clear()
    assert cookie, f"Expected netphantom_session cookie in login response, got {resp.cookies}"
    return {"Cookie": f"netphantom_session={cookie}"}


async def _demo_headers(client: httpx.AsyncClient) -> dict[str, str]:
    client.cookies.clear()
    resp = await client.post("/api/v1/auth/demo-session")
    assert resp.status_code == 200, resp.text
    cookie = resp.cookies.get("netphantom_session")
    client.cookies.clear()
    assert cookie, f"Expected netphantom_session cookie in demo response, got {resp.cookies}"
    return {"Cookie": f"netphantom_session={cookie}"}


# =========================================================================
# P55-F01 — Actor-Scoped Simulated Overview Aggregation (PG16 API Tests)
# =========================================================================


@pytest.mark.asyncio
async def test_p55_f01_actor_scoped_simulated_overview_isolation() -> None:
    """Verify Op A, Op B, Empty Op, and Demo Sandbox have strictly isolated overview state."""
    await dispose_engine()
    reset_simulation_rate_limiter()
    clear_simulation_world_cache()

    uid_a = await _ensure_user(OP_A_EMAIL, "P551 Operator A")
    uid_b = await _ensure_user(OP_B_EMAIL, "P551 Operator B")
    uid_empty = await _ensure_user(OP_EMPTY_EMAIL, "P551 Empty Operator")
    demo_session_ids: list[UUID] = []

    app = create_app()
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            hdr_a = await _login_headers(client, OP_A_EMAIL)
            hdr_b = await _login_headers(client, OP_B_EMAIL)
            hdr_empty = await _login_headers(client, OP_EMPTY_EMAIL)
            hdr_demo = await _demo_headers(client)

            # Seed presets and capture baseline overview for Empty Operator
            nets_resp = await client.get("/api/v1/simulations/networks", headers=hdr_a)
            assert nets_resp.status_code == 200
            preset_id = nets_resp.json()["items"][0]["id"]

            ov_empty_before = (
                await client.get("/api/v1/telemetry/overview", headers=hdr_empty)
            ).json()
            assert ov_empty_before["real"]["source_type"] == "REAL_AGENT"
            assert ov_empty_before["simulated"]["source_type"] == "SIMULATED_ENGINE"
            assert ov_empty_before["simulated"]["status"] == "NO_ACTIVE_SIMULATION"
            assert ov_empty_before["simulated"]["active_sessions"] == 0
            assert ov_empty_before["simulated"]["active_incidents"] == 0
            baseline_preset_nodes = ov_empty_before["simulated"]["virtual_nodes"]

            # 1. Operator A creates a private 4-node custom network and starts a RUNNING session
            create_net = await client.post(
                "/api/v1/simulations/networks",
                headers=hdr_a,
                json=_minimal_custom_network("Op A Private Lab"),
            )
            assert create_net.status_code == 201
            op_a_net_id = create_net.json()["id"]

            s_a1 = await client.post(
                "/api/v1/simulations/sessions",
                headers=hdr_a,
                json={"network_id": op_a_net_id, "auto_start": True},
            )
            assert s_a1.status_code == 201
            s_a1_id = s_a1.json()["session_id"]

            # Operator A sees RUNNING + their 4 private nodes added to visible count
            ov_a = (await client.get("/api/v1/telemetry/overview", headers=hdr_a)).json()
            assert ov_a["simulated"]["status"] == "RUNNING"
            assert ov_a["simulated"]["active_sessions"] == 1
            assert ov_a["simulated"]["virtual_nodes"] == baseline_preset_nodes + 4
            assert ov_a["real"]["source_type"] == "REAL_AGENT"

            # Operator B must NOT see Operator A's private session or private network nodes!
            ov_b = (await client.get("/api/v1/telemetry/overview", headers=hdr_b)).json()
            assert ov_b["simulated"]["status"] == "NO_ACTIVE_SIMULATION"
            assert ov_b["simulated"]["active_sessions"] == 0
            assert ov_b["simulated"]["virtual_nodes"] == baseline_preset_nodes

            # 2. Demo Sandbox starts a RUNNING session on a preset
            s_demo = await client.post(
                "/api/v1/simulations/sessions",
                headers=hdr_demo,
                json={"network_id": preset_id, "auto_start": True},
            )
            assert s_demo.status_code == 201
            demo_session_ids.append(UUID(s_demo.json()["session_id"]))

            # Demo Sandbox sees RUNNING; Operator B and Empty Operator STILL see IDLE!
            ov_demo = (await client.get("/api/v1/telemetry/overview", headers=hdr_demo)).json()
            assert ov_demo["simulated"]["status"] == "RUNNING"
            assert ov_demo["simulated"]["active_sessions"] >= 1
            assert ov_demo["simulated"]["virtual_nodes"] == baseline_preset_nodes

            ov_b_after_demo = (
                await client.get("/api/v1/telemetry/overview", headers=hdr_b)
            ).json()
            assert ov_b_after_demo["simulated"]["status"] == "NO_ACTIVE_SIMULATION"
            assert ov_b_after_demo["simulated"]["active_sessions"] == 0

            ov_empty_after_demo = (
                await client.get("/api/v1/telemetry/overview", headers=hdr_empty)
            ).json()
            assert ov_empty_after_demo["simulated"]["status"] == "NO_ACTIVE_SIMULATION"
            assert ov_empty_after_demo["real"]["source_type"] == "REAL_AGENT"

            # 3. Multiple sessions for Operator A: pause s_a1, start s_a2 -> RUNNING;
            #    stop both -> NO_ACTIVE_SIMULATION
            await client.post(
                f"/api/v1/simulations/sessions/{s_a1_id}/control",
                headers=hdr_a,
                json={"action": "PAUSE"},
            )
            ov_a_paused = (await client.get("/api/v1/telemetry/overview", headers=hdr_a)).json()
            assert ov_a_paused["simulated"]["status"] == "PAUSED"
            assert ov_a_paused["simulated"]["active_sessions"] == 1

            s_a2 = await client.post(
                "/api/v1/simulations/sessions",
                headers=hdr_a,
                json={"network_id": preset_id, "auto_start": True},
            )
            assert s_a2.status_code == 201
            s_a2_id = s_a2.json()["session_id"]

            ov_a_multi = (await client.get("/api/v1/telemetry/overview", headers=hdr_a)).json()
            assert ov_a_multi["simulated"]["status"] == "RUNNING"
            assert ov_a_multi["simulated"]["active_sessions"] == 2

            await client.post(
                f"/api/v1/simulations/sessions/{s_a1_id}/control",
                headers=hdr_a,
                json={"action": "STOP"},
            )
            await client.post(
                f"/api/v1/simulations/sessions/{s_a2_id}/control",
                headers=hdr_a,
                json={"action": "STOP"},
            )
            ov_a_stopped = (
                await client.get("/api/v1/telemetry/overview", headers=hdr_a)
            ).json()
            assert ov_a_stopped["simulated"]["status"] == "NO_ACTIVE_SIMULATION"
            assert ov_a_stopped["simulated"]["active_sessions"] == 0
    finally:
        await _cleanup_p551_records([uid_a, uid_b, uid_empty], demo_session_ids)
        await dispose_engine()


# =========================================================================
# P55-F02 — Deterministic Blind PRNG Checkpointing & Safe Fallback
# =========================================================================


def test_p55_f02_pure_engine_checkpoint_equivalence_and_corruption_rejection() -> None:
    """Verify SimulationWorld.export_checkpoint/restore_checkpoint is blind and bit-identical."""
    topo = get_curated_preset("cascading-core-outage").topology
    f_loss = FaultSpec(
        fault_id="fault-secret-1",
        fault_type="PACKET_LOSS",
        target_link_key=topo.links[0].link_key,
        parameters={"loss_pct": 22.0, "bursty": True},
        injected_at_tick=15,
    )
    f_lat = FaultSpec(
        fault_id="fault-secret-2",
        fault_type="LATENCY_SPIKE",
        target_link_key=topo.links[1].link_key,
        parameters={"added_ms": 80.0, "added_jitter_ms": 12.0},
        injected_at_tick=40,
    )

    ref = SimulationWorld(topo, seed=99)
    cp_49: dict[str, Any] | None = None
    for t in range(1, 61):
        if t == 50:
            cp_49 = ref.export_checkpoint()
        ref_frame = ref.step()
        if t == 15:
            ref.inject_fault(f_loss)
        if t == 30:
            ref.clear_fault("fault-secret-1")
        if t == 40:
            ref.inject_fault(f_lat)

    assert cp_49 is not None
    assert cp_49["version"] == 1
    assert cp_49["tick"] == 49
    assert cp_49["seed"] == 99
    # Strict ADR-012 blindness: ZERO fault keys in checkpoint
    assert FORBIDDEN_TRUTH_KEYS.isdisjoint(cp_49.keys())
    assert "fault-secret" not in str(cp_49)

    # Restore at tick 49, re-apply only active fault f_lat, step 50..60 -> bit-identical frame
    restored = SimulationWorld(topo, seed=99)
    assert restored.restore_checkpoint(cp_49) is True
    assert restored.tick == 49
    restored.inject_fault(f_lat)
    for _ in range(50, 61):
        restored_frame = restored.step()
    assert restored_frame == ref_frame

    # Malformed / corrupted / incompatible checkpoints must return False without mutating state
    probe = SimulationWorld(topo, seed=99)
    bad_cases: list[Any] = [
        {},
        {"version": 999, "tick": 49, "seed": 99, "rng_state": cp_49["rng_state"]},
        {"version": 1, "tick": -1, "seed": 99, "rng_state": cp_49["rng_state"]},
        {"version": 1, "tick": True, "seed": 99, "rng_state": cp_49["rng_state"]},
        {"version": 1, "tick": 49, "seed": 42, "rng_state": cp_49["rng_state"]},
        {"version": 1, "tick": 49, "seed": 99, "rng_state": [3, [1, 2, 3], None]},
        {"version": 1, "tick": 49, "seed": 99, "rng_state": [3, [0] * 624 + [999], None]},
        {"version": 1, "tick": 49, "seed": 99, "rng_state": [3, [0] * 625, float("nan")]},
    ]
    for bad in bad_cases:
        assert probe.restore_checkpoint(bad) is False
        assert probe.tick == 0


@pytest.mark.asyncio
async def test_p55_f02_pg16_checkpoint_persistence_sanitization_and_corrupted_fallback() -> None:
    """PG16 E2E: checkpoint saved at tick 50, stripped from API, safe fallback, cleared on RESET."""
    await dispose_engine()
    reset_simulation_rate_limiter()
    clear_simulation_world_cache()

    uid_a = await _ensure_user(OP_A_EMAIL, "P551 Operator A")
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            hdr_a = await _login_headers(client, OP_A_EMAIL)

            # Create a custom network so we don't mutate preset rows during test
            create_net = await client.post(
                "/api/v1/simulations/networks",
                headers=hdr_a,
                json=_minimal_custom_network("P551 Checkpoint Lab"),
            )
            assert create_net.status_code == 201
            net_id = create_net.json()["id"]
            link_id = create_net.json()["links"][0]["id"]

            # Create PAUSED session and step across CHECKPOINT_INTERVAL_TICKS (50) with a fault
            create_sess = await client.post(
                "/api/v1/simulations/sessions",
                headers=hdr_a,
                json={"network_id": net_id, "auto_start": False, "prng_seed": 77},
            )
            assert create_sess.status_code == 201
            session_id = create_sess.json()["session_id"]

            # Step 5 ticks, inject bursty PACKET_LOSS, step to 52 (crosses 50-tick checkpoint)
            for _ in range(5):
                r = await client.post(
                    f"/api/v1/simulations/sessions/{session_id}/control",
                    headers=hdr_a,
                    json={"action": "STEP"},
                )
                assert r.status_code == 200

            inj = await client.post(
                f"/api/v1/simulations/sessions/{session_id}/faults",
                headers=hdr_a,
                json={
                    "fault_type": "PACKET_LOSS",
                    "target_link_id": link_id,
                    "parameters": {"loss_pct": 18.0, "bursty": True},
                },
            )
            assert inj.status_code == 201

            for _ in range(CHECKPOINT_INTERVAL_TICKS - 3):
                r = await client.post(
                    f"/api/v1/simulations/sessions/{session_id}/control",
                    headers=hdr_a,
                    json={"action": "STEP"},
                )
                assert r.status_code == 200

            # Verify checkpoint persisted in canvas_viewport (zero migration) & strictly blind
            factory = get_session_factory()
            async with factory() as db:
                net_row = await db.get(SimulatedNetwork, UUID(net_id))
                assert net_row is not None
                cps = (net_row.canvas_viewport or {}).get(_CHECKPOINTS_KEY)
                assert isinstance(cps, dict)
                assert session_id in cps
                cp_data = cps[session_id]
                assert cp_data["version"] == 1
                assert cp_data["tick"] == CHECKPOINT_INTERVAL_TICKS - 1
                assert FORBIDDEN_TRUTH_KEYS.isdisjoint(cp_data.keys())

            # Verify GET /networks/{id} strips _session_checkpoints cleanly
            net_detail = (
                await client.get(f"/api/v1/simulations/networks/{net_id}", headers=hdr_a)
            ).json()
            assert _CHECKPOINTS_KEY not in net_detail["canvas_viewport"]

            # Cold restart via cache eviction -> step tick 53 using checkpoint
            clear_simulation_world_cache()
            step_checkpointed = await client.post(
                f"/api/v1/simulations/sessions/{session_id}/control",
                headers=hdr_a,
                json={"action": "STEP"},
            )
            assert step_checkpointed.status_code == 200
            checkpointed_state = step_checkpointed.json()
            assert checkpointed_state["current_tick"] == CHECKPOINT_INTERVAL_TICKS + 3
            assert len(checkpointed_state["node_metrics"]) == 4

            # Corrupt checkpoint in DB -> cold restart must safely fall back to full replay!
            async with factory() as db:
                net_row = await db.get(SimulatedNetwork, UUID(net_id))
                assert net_row is not None
                vp = dict(net_row.canvas_viewport or {})
                vp[_CHECKPOINTS_KEY] = {
                    session_id: {"version": 1, "tick": 49, "rng_state": "BROKEN"}
                }
                net_row.canvas_viewport = vp
                await db.commit()

            clear_simulation_world_cache()
            fallback_state = await client.get(
                f"/api/v1/simulations/sessions/{session_id}", headers=hdr_a
            )
            assert fallback_state.status_code == 200
            assert fallback_state.json()["current_tick"] == CHECKPOINT_INTERVAL_TICKS + 3
            assert fallback_state.json()["node_metrics"] == checkpointed_state["node_metrics"]

            # RESET must remove checkpoint for this session
            reset_resp = await client.post(
                f"/api/v1/simulations/sessions/{session_id}/control",
                headers=hdr_a,
                json={"action": "RESET"},
            )
            assert reset_resp.status_code == 200
            assert reset_resp.json()["current_tick"] == 0

            async with factory() as db:
                net_row = await db.get(SimulatedNetwork, UUID(net_id))
                assert net_row is not None
                cps_after_reset = (net_row.canvas_viewport or {}).get(_CHECKPOINTS_KEY) or {}
                assert session_id not in cps_after_reset
    finally:
        await _cleanup_p551_records([uid_a], [])
        await dispose_engine()
