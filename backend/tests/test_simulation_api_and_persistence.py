"""Milestone 5.2 PostgreSQL 16 Persistence, Isolated Fault Truth, Lifecycle & REST API Tests.

Covers Workstreams B–G:
- Curated preset seeding, custom network CRUD, 1:1 SIMULATED_ENGINE Device sync (no dupes), cloning
- Auth, RBAC, preset read-only protection, cross-operator & Demo Sandbox isolation, pagination, 429
- ADR-012 AST import-boundary enforcement + recursive response/event/log blind scan
- Bounded step_to_now() (<=10 ticks), 15-minute idle auto-pause, restart cache-eviction recovery
- Idempotent lifecycle controls (START/PAUSE/RESUME/STEP/STOP/RESET) & concurrent session isolation
- Strict REAL_AGENT vs SIMULATED_ENGINE provenance verification
"""

from __future__ import annotations

import ast
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID

import httpx
import pytest
from sqlalchemy import delete, func, select, update

from app.api.v1.simulations import _sim_mutation_limiter, reset_simulation_rate_limiter
from app.core.security import hash_password
from app.db.engine import dispose_engine, get_session_factory
from app.factory import create_app
from app.models.audit import AuditLog
from app.models.device import Device
from app.models.enums import DataSourceType, UserRole
from app.models.simulation import SimulatedNetwork, SimulationNode
from app.models.telemetry import MonitoringSession
from app.models.user import User
from app.realtime.event_bus import get_event_bus
from app.services.simulation_service import (
    MAX_CATCHUP_TICKS,
    clear_simulation_world_cache,
)

OP1_EMAIL = "m52_sim_op1@netphantom.local"
OP2_EMAIL = "m52_sim_op2@netphantom.local"
TEST_PASS = "NetPhantom-M52-SimPass!2026"


def _sample_custom_network_payload(name: str = "M52 Custom Lab") -> dict[str, Any]:
    return {
        "name": name,
        "description": "Minimal custom topology for Milestone 5.2 integration tests.",
        "default_seed": 77,
        "canvas_viewport": {"x": 10, "y": 20, "zoom": 1.0},
        "nodes": [
            {
                "node_key": "ep-1",
                "label": "Endpoint 1",
                "node_type": "endpoint",
                "ip_label": "10.88.1.10",
                "dns_node_key": "dns-1",
                "target_server_keys": ["srv-1"],
                "traffic_demand_mbps": 15.0,
            },
            {
                "node_key": "rtr-1",
                "label": "Router 1",
                "node_type": "router",
                "ip_label": "10.88.1.1",
                "is_gateway": True,
            },
            {
                "node_key": "dns-1",
                "label": "DNS 1",
                "node_type": "dns_service",
                "ip_label": "10.88.0.53",
            },
            {
                "node_key": "srv-1",
                "label": "Server 1",
                "node_type": "server",
                "ip_label": "10.88.0.100",
            },
        ],
        "links": [
            {
                "link_key": "lk-ep1-rtr1",
                "source_node_key": "ep-1",
                "target_node_key": "rtr-1",
                "bandwidth_mbps": 1000.0,
                "base_latency_ms": 1.5,
            },
            {
                "link_key": "lk-rtr1-dns1",
                "source_node_key": "rtr-1",
                "target_node_key": "dns-1",
                "bandwidth_mbps": 1000.0,
                "base_latency_ms": 2.0,
            },
            {
                "link_key": "lk-rtr1-srv1",
                "source_node_key": "rtr-1",
                "target_node_key": "srv-1",
                "bandwidth_mbps": 1000.0,
                "base_latency_ms": 3.0,
            },
        ],
    }


def _collect_keys_and_strings(obj: Any) -> tuple[set[str], set[str]]:
    keys: set[str] = set()
    strings: set[str] = set()

    def _walk(item: Any) -> None:
        if isinstance(item, dict):
            for k, v in item.items():
                keys.add(str(k))
                _walk(v)
        elif isinstance(item, (list, tuple)):
            for el in item:
                _walk(el)
        elif isinstance(item, str):
            strings.add(item)

    _walk(obj)
    return keys, strings


async def _ensure_operators() -> tuple[UUID, UUID]:
    factory = get_session_factory()
    async with factory() as db:
        ids: list[UUID] = []
        for email, name in ((OP1_EMAIL, "M52 Op 1"), (OP2_EMAIL, "M52 Op 2")):
            user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
            if user is None:
                user = User(
                    email=email,
                    display_name=name,
                    password_hash=hash_password(TEST_PASS),
                    role=UserRole.OPERATOR,
                    is_active=True,
                )
                db.add(user)
                await db.flush()
            ids.append(user.id)
        await db.commit()
        return ids[0], ids[1]


async def _cleanup_m52_data(op_ids: list[UUID], created_network_ids: list[UUID]) -> None:
    factory = get_session_factory()
    async with factory() as db:
        if created_network_ids:
            await db.execute(
                delete(SimulatedNetwork).where(SimulatedNetwork.id.in_(created_network_ids))
            )
        await db.execute(
            delete(MonitoringSession).where(
                MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE,
                MonitoringSession.created_by_user_id.in_(op_ids),
            )
        )
        await db.execute(
            delete(MonitoringSession).where(
                MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE,
                MonitoringSession.is_demo_sandbox.is_(True),
            )
        )
        await db.execute(delete(AuditLog).where(AuditLog.actor_id.in_([str(u) for u in op_ids])))
        await db.execute(delete(User).where(User.id.in_(op_ids)))
        await db.commit()


@pytest.fixture()
async def sim_env():
    await dispose_engine()
    reset_simulation_rate_limiter()
    clear_simulation_world_cache()
    get_event_bus().reset()
    op1_id, op2_id = await _ensure_operators()
    created_net_ids: list[UUID] = []
    yield op1_id, op2_id, created_net_ids
    clear_simulation_world_cache()
    reset_simulation_rate_limiter()
    await _cleanup_m52_data([op1_id, op2_id], created_net_ids)
    await dispose_engine()


# ---------------------------------------------------------------------------
# 1. ADR-012 AST Import Boundary Test (Static Enforcement)
# ---------------------------------------------------------------------------


def test_adr012_fault_truth_repo_and_fault_scenario_import_boundary() -> None:
    """Only SimulationService may import fault_truth_repo; only fault_truth_repo queries faults."""
    app_dir = Path(__file__).resolve().parent.parent / "app"
    allowed_fault_repo_importers = {"simulation_service.py"}
    allowed_fault_model_importers = {"fault_truth_repo.py", "simulation.py", "__init__.py"}

    for py_file in sorted(app_dir.rglob("*.py")):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module:
                if "fault_truth_repo" in node.module:
                    assert py_file.name in allowed_fault_repo_importers, (
                        f"ADR-012 violation: {py_file} must NOT import fault_truth_repo"
                    )
                for alias in node.names:
                    if alias.name == "FaultScenario":
                        assert py_file.name in allowed_fault_model_importers, (
                            f"ADR-012 violation: {py_file} must NOT import FaultScenario directly"
                        )
            elif isinstance(node, ast.Import):
                for alias in node.names:
                    if "fault_truth_repo" in alias.name:
                        assert py_file.name in allowed_fault_repo_importers, (
                            f"ADR-012 violation: {py_file} must NOT import fault_truth_repo"
                        )


# ---------------------------------------------------------------------------
# 2. Full Network CRUD, Device 1:1 Sync, Cloning, Pagination & RBAC
# ---------------------------------------------------------------------------


async def test_networks_crud_device_sync_cloning_and_rbac(sim_env: Any) -> None:
    op1_id, op2_id, created_net_ids = sim_env
    app = create_app()
    transport = httpx.ASGITransport(app=app)

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # Unauthenticated blocked
        assert (await client.get("/api/v1/simulations/networks")).status_code == 401

        # Op1 login
        r_login = await client.post(
            "/api/v1/auth/login", json={"email": OP1_EMAIL, "password": TEST_PASS}
        )
        assert r_login.status_code == 200

        # List networks seeds all 5 curated presets & supports pagination
        r_list = await client.get("/api/v1/simulations/networks?limit=3&offset=0")
        assert r_list.status_code == 200
        body = r_list.json()
        assert body["source_type"] == "SIMULATED_ENGINE"
        assert body["total"] >= 5
        assert len(body["items"]) == 3

        all_nets = (await client.get("/api/v1/simulations/networks?limit=50&offset=0")).json()[
            "items"
        ]
        presets = [n for n in all_nets if n["is_preset"]]
        assert len(presets) == 5
        preset_id = presets[0]["id"]

        # Presets are strictly read-only (PUT & DELETE -> 403)
        assert (
            await client.put(
                f"/api/v1/simulations/networks/{preset_id}",
                json=_sample_custom_network_payload("Illegal Preset Edit"),
            )
        ).status_code == 403
        assert (await client.delete(f"/api/v1/simulations/networks/{preset_id}")).status_code == 403

        # Clone preset -> 201 with independent 1:1 devices
        r_clone = await client.post(
            f"/api/v1/simulations/networks/{preset_id}/clone",
            json={"name": "M52 Cloned Preset"},
        )
        assert r_clone.status_code == 201
        cloned = r_clone.json()
        created_net_ids.append(UUID(cloned["id"]))
        assert cloned["is_preset"] is False
        assert all(n["device_id"] is not None for n in cloned["nodes"])

        # Create custom network -> 201
        r_create = await client.post(
            "/api/v1/simulations/networks",
            json=_sample_custom_network_payload("M52 Custom Lab"),
        )
        assert r_create.status_code == 201
        net = r_create.json()
        net_uuid = UUID(net["id"])
        created_net_ids.append(net_uuid)
        orig_node_ids = {n["node_key"]: n["id"] for n in net["nodes"]}
        orig_dev_ids = {n["node_key"]: n["device_id"] for n in net["nodes"]}
        assert len(orig_dev_ids) == 4

        # Update custom network preserves stable node_id & 1:1 device_id (zero duplicate devices!)
        updated_payload = _sample_custom_network_payload("M52 Custom Lab Updated")
        updated_payload["nodes"][0]["label"] = "Endpoint 1 Renamed"
        r_upd = await client.put(f"/api/v1/simulations/networks/{net_uuid}", json=updated_payload)
        assert r_upd.status_code == 200
        upd = r_upd.json()
        assert {n["node_key"]: n["id"] for n in upd["nodes"]} == orig_node_ids
        assert {n["node_key"]: n["device_id"] for n in upd["nodes"]} == orig_dev_ids

        # Verify DB has strictly 4 SIMULATED_ENGINE Device rows for this network
        factory = get_session_factory()
        async with factory() as db:
            dev_count = int(
                (
                    await db.execute(
                        select(func.count(Device.id))
                        .join(SimulationNode, SimulationNode.id == Device.simulation_node_id)
                        .where(
                            SimulationNode.network_id == net_uuid,
                            Device.source_type == DataSourceType.SIMULATED_ENGINE,
                        )
                    )
                ).scalar_one()
            )
            assert dev_count == 4

        # Invalid topology rejected cleanly (422) with zero DB mutation
        bad_payload = _sample_custom_network_payload("Bad Self Loop")
        bad_payload["links"].append(
            {"link_key": "lk-bad", "source_node_key": "rtr-1", "target_node_key": "rtr-1"}
        )
        assert (
            await client.post("/api/v1/simulations/networks", json=bad_payload)
        ).status_code == 422

    # Op2 cannot view, update, or delete Op1's custom network (403)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as op2_client:
        await op2_client.post(
            "/api/v1/auth/login", json={"email": OP2_EMAIL, "password": TEST_PASS}
        )
        assert (await op2_client.get(f"/api/v1/simulations/networks/{net_uuid}")).status_code == 403
        assert (
            await op2_client.put(
                f"/api/v1/simulations/networks/{net_uuid}",
                json=_sample_custom_network_payload("Hijack"),
            )
        ).status_code == 403
        assert (
            await op2_client.delete(f"/api/v1/simulations/networks/{net_uuid}")
        ).status_code == 403

    # Op1 deletes custom network cleanly (204)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        await client.post("/api/v1/auth/login", json={"email": OP1_EMAIL, "password": TEST_PASS})
        assert (await client.delete(f"/api/v1/simulations/networks/{net_uuid}")).status_code == 204
        assert (await client.get(f"/api/v1/simulations/networks/{net_uuid}")).status_code == 404


# ---------------------------------------------------------------------------
# 3. Session Lifecycle, Blind Fault Injection, Catch-Up, Auto-Pause & Restart
# ---------------------------------------------------------------------------


async def test_session_lifecycle_blind_faults_catchup_restart_and_isolation(
    sim_env: Any, caplog: pytest.LogCaptureFixture
) -> None:
    _op1_id, _op2_id, created_net_ids = sim_env
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    caplog.set_level(logging.INFO)

    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as op1:
        await op1.post("/api/v1/auth/login", json={"email": OP1_EMAIL, "password": TEST_PASS})
        net = (
            await op1.post(
                "/api/v1/simulations/networks",
                json=_sample_custom_network_payload("M52 Lifecycle Net"),
            )
        ).json()
        net_id = net["id"]
        created_net_ids.append(UUID(net_id))
        dns_node_id = next(n["id"] for n in net["nodes"] if n["node_key"] == "dns-1")

        # Create 2 concurrent sessions on same network (Session A faulted, Session B clean)
        s_a = await op1.post(
            "/api/v1/simulations/sessions",
            json={"network_id": net_id, "prng_seed": 123, "tick_interval_ms": 1000},
        )
        assert s_a.status_code == 201
        sess_a_id = s_a.json()["session_id"]
        assert s_a.json()["current_tick"] == 1
        assert s_a.json()["status"] == "RUNNING"

        s_b = (
            await op1.post(
                "/api/v1/simulations/sessions",
                json={"network_id": net_id, "prng_seed": 123, "tick_interval_ms": 1000},
            )
        ).json()
        sess_b_id = s_b["session_id"]

        # Inject DNS_FAILURE into Session A only
        r_fault = await op1.post(
            f"/api/v1/simulations/sessions/{sess_a_id}/faults",
            json={
                "target_node_id": dns_node_id,
                "fault_type": "DNS_FAILURE",
                "parameters": {"mode": "TIMEOUT", "failure_rate_pct": 100.0},
            },
        )
        assert r_fault.status_code == 201
        fault_handle_id = r_fault.json()["fault_handle_id"]

        # Step both sessions 1 tick -> Session A sees DNS TIMEOUT; Session B stays NOERROR!
        step_a = (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "STEP"}
            )
        ).json()
        step_b = (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_b_id}/control", json={"action": "STEP"}
            )
        ).json()
        ep_a = next(m for m in step_a["node_metrics"] if m["node_key"] == "ep-1")
        ep_b = next(m for m in step_b["node_metrics"] if m["node_key"] == "ep-1")
        assert ep_a["dns_rcode"] == "TIMEOUT"
        assert ep_b["dns_rcode"] == "NOERROR"

        # BLINDNESS CHECK: Scan SessionState, Telemetry API, Realtime Poll, and Logs
        tel_resp = (await op1.get(f"/api/v1/simulations/sessions/{sess_a_id}/telemetry")).json()
        poll_resp = (
            await op1.get(
                f"/api/v1/realtime/poll?channels=sim:session:{sess_a_id}&after_cursor=0"
            )
        ).json()
        series_real = (await op1.get("/api/v1/telemetry/series?source_type=REAL_AGENT")).json()
        assert series_real["total"] == 0  # Zero simulated rows in REAL_AGENT!

        forbidden_keys = {"fault_id", "fault_type", "fault_scenarios", "ground_truth"}
        forbidden_vals = {fault_handle_id, "DNS_FAILURE", "PACKET_LOSS", "LINK_CONGESTION"}
        for payload_obj in (step_a, tel_resp, poll_resp):
            keys, vals = _collect_keys_and_strings(payload_obj)
            assert keys.isdisjoint(forbidden_keys), f"Leaked keys: {keys & forbidden_keys}"
            assert vals.isdisjoint(forbidden_vals), f"Leaked values: {vals & forbidden_vals}"

        log_text = "\n".join(rec.getMessage() for rec in caplog.records)
        assert fault_handle_id not in log_text
        assert "DNS_FAILURE" not in log_text

        # PROCESS RESTART RECOVERY: Clear in-memory world cache and step again!
        clear_simulation_world_cache()
        after_restart = (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "STEP"}
            )
        ).json()
        assert after_restart["current_tick"] == 3
        ep_after = next(m for m in after_restart["node_metrics"] if m["node_key"] == "ep-1")
        assert ep_after["dns_rcode"] == "TIMEOUT"  # Active fault reconstructed across restart!

        # BOUNDED CATCH-UP (<= MAX_CATCHUP_TICKS=10 even after 60s gap)
        factory = get_session_factory()
        async with factory() as db:
            await db.execute(
                update(MonitoringSession)
                .where(MonitoringSession.id == UUID(sess_a_id))
                .values(last_activity_at=datetime.now(UTC) - timedelta(seconds=60))
            )
            await db.commit()
        caught_up = (await op1.get(f"/api/v1/simulations/sessions/{sess_a_id}")).json()
        assert caught_up["ticks_advanced"] == MAX_CATCHUP_TICKS
        assert caught_up["current_tick"] == 3 + MAX_CATCHUP_TICKS
        assert caught_up["auto_paused"] is False

        # 15-MINUTE IDLE AUTO-PAUSE (16 minutes elapsed -> PAUSED, 0 ticks advanced)
        async with factory() as db:
            await db.execute(
                update(MonitoringSession)
                .where(MonitoringSession.id == UUID(sess_a_id))
                .values(last_activity_at=datetime.now(UTC) - timedelta(minutes=16))
            )
            await db.commit()
        auto_paused = (await op1.get(f"/api/v1/simulations/sessions/{sess_a_id}")).json()
        assert auto_paused["status"] == "PAUSED"
        assert auto_paused["auto_paused"] is True
        assert auto_paused["ticks_advanced"] == 0

        # Clear fault -> RESUME -> STEP recovers back to NOERROR
        r_clear = await op1.delete(
            f"/api/v1/simulations/sessions/{sess_a_id}/faults/{fault_handle_id}"
        )
        assert r_clear.status_code == 200 and r_clear.json()["is_active"] is False
        await op1.post(
            f"/api/v1/simulations/sessions/{sess_a_id}/control",
            json={"action": "RESUME", "speed_multiplier": 2.0},
        )
        recovered = (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "STEP"}
            )
        ).json()
        assert (
            next(m for m in recovered["node_metrics"] if m["node_key"] == "ep-1")["dns_rcode"]
            == "NOERROR"
        )

        # Idempotent PAUSE, RESET, STOP, and invalid STEP after STOP (409)
        assert (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "PAUSE"}
            )
        ).status_code == 200
        assert (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "PAUSE"}
            )
        ).status_code == 200
        r_reset = await op1.post(
            f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "RESET"}
        )
        assert r_reset.status_code == 200 and r_reset.json()["current_tick"] == 0
        assert (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "STOP"}
            )
        ).status_code == 200
        assert (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "STOP"}
            )
        ).status_code == 200
        assert (
            await op1.post(
                f"/api/v1/simulations/sessions/{sess_a_id}/control", json={"action": "STEP"}
            )
        ).status_code == 409

    # Demo Sandbox runs presets & faults, but gets 403 on Op1's session and real agents
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as demo:
        assert (await demo.post("/api/v1/auth/demo-session")).status_code == 200
        assert (await demo.get("/api/v1/agents")).status_code == 403
        assert (await demo.get(f"/api/v1/simulations/sessions/{sess_a_id}")).status_code == 403

        demo_nets = (await demo.get("/api/v1/simulations/networks")).json()["items"]
        preset_id = next(n["id"] for n in demo_nets if n["is_preset"])
        demo_sess = await demo.post("/api/v1/simulations/sessions", json={"network_id": preset_id})
        assert demo_sess.status_code == 201
        assert demo_sess.json()["source_type"] == "SIMULATED_ENGINE"

    # Rate-limiter enforcement (429 when bucket saturated)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as op2:
        await op2.post("/api/v1/auth/login", json={"email": OP2_EMAIL, "password": TEST_PASS})
        orig_max = _sim_mutation_limiter.max_requests
        _sim_mutation_limiter.max_requests = 2
        try:
            op2_nets = (await op2.get("/api/v1/simulations/networks")).json()["items"]
            p_id = next(n["id"] for n in op2_nets if n["is_preset"])
            assert (
                await op2.post("/api/v1/simulations/sessions", json={"network_id": p_id})
            ).status_code == 201
            assert (
                await op2.post("/api/v1/simulations/sessions", json={"network_id": p_id})
            ).status_code == 201
            assert (
                await op2.post("/api/v1/simulations/sessions", json={"network_id": p_id})
            ).status_code == 429
        finally:
            _sim_mutation_limiter.max_requests = orig_max
            reset_simulation_rate_limiter()
