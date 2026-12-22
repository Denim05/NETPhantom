"""Comprehensive unit tests for Milestone 5.1 Pure-Python Simulation Core.

Covers:
- Topology validation (node/link caps, duplicates, self-loops, dangling refs, warnings)
- Deterministic canonical JSON serialization & ADR-022 hardware profile resolution
- Isolated random.Random(seed) reproducibility & zero global RNG mutation
- Independent SimulationWorld instance isolation & deterministic reset()
- All 5 approved fault modes + recovery after clear_fault() + invalid fault rejections
- All 5 curated benchmark presets (strict count == 5, valid, deterministic)
- ADR-012 blind ground-truth isolation (zero fault labels in telemetry + AST import check)
- 50-node / 100-link performance budget (< 150 ms/tick)
"""

from __future__ import annotations

import ast
import random
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from app.simulation import (
    MAX_TOPOLOGY_LINKS,
    MAX_TOPOLOGY_NODES,
    FaultSpec,
    SimulationValidationError,
    SimulationWorld,
    TopologyGraphDTO,
    TopologyLinkDTO,
    TopologyNodeDTO,
    get_curated_preset,
    list_curated_presets,
    resolve_hardware_profile,
    validate_topology,
)

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _metric_by_key(frame: Any, key: str) -> Any:
    return next(m for m in frame.node_metrics if m.node_key == key)


def _link_by_key(frame: Any, key: str) -> Any:
    return next(lk for lk in frame.link_statuses if lk.link_key == key)


def _collect_all_strings_and_keys(obj: Any) -> tuple[set[str], set[str]]:
    keys: set[str] = set()
    values: set[str] = set()

    def _walk(item: Any) -> None:
        if isinstance(item, dict):
            for k, v in item.items():
                keys.add(str(k))
                _walk(v)
        elif isinstance(item, (list, tuple)):
            for el in item:
                _walk(el)
        elif isinstance(item, str):
            values.add(item)

    _walk(obj)
    return keys, values


# ---------------------------------------------------------------------------
# 1. Topology Validation, Caps & Deterministic Serialization
# ---------------------------------------------------------------------------


def test_topology_validation_rejects_node_and_link_caps() -> None:
    nodes_51 = tuple(
        TopologyNodeDTO(
            node_key=f"n-{i:02d}",
            label=f"Node {i}",
            node_type="router",
            ip_label=f"10.0.0.{i}",
        )
        for i in range(1, MAX_TOPOLOGY_NODES + 2)
    )
    res_nodes = validate_topology(TopologyGraphDTO(name="Too Many Nodes", nodes=nodes_51))
    assert not res_nodes.is_valid
    assert any(e.code == "NODE_LIMIT_EXCEEDED" for e in res_nodes.errors)

    # 20 nodes with 101 unique undirected links -> exceeds MAX_TOPOLOGY_LINKS (100)
    nodes_20 = tuple(
        TopologyNodeDTO(
            node_key=f"r-{i:02d}",
            label=f"R{i}",
            node_type="router",
            ip_label=f"10.1.0.{i}",
        )
        for i in range(1, 21)
    )
    links_101: list[TopologyLinkDTO] = []
    for a in range(1, 21):
        for b in range(a + 1, 21):
            if len(links_101) >= MAX_TOPOLOGY_LINKS + 1:
                break
            links_101.append(
                TopologyLinkDTO(
                    link_key=f"lk-{len(links_101) + 1:03d}",
                    source_node_key=f"r-{a:02d}",
                    target_node_key=f"r-{b:02d}",
                )
            )
    res_links = validate_topology(
        TopologyGraphDTO(name="Too Many Links", nodes=nodes_20, links=tuple(links_101))
    )
    assert not res_links.is_valid
    assert any(e.code == "LINK_LIMIT_EXCEEDED" for e in res_links.errors)


def test_topology_validation_rejects_duplicates_self_loops_and_dangling_refs() -> None:
    topo = TopologyGraphDTO(
        name="Broken Topology",
        nodes=(
            TopologyNodeDTO(
                node_key="ep-1",
                label="EP 1",
                node_type="endpoint",
                ip_label="10.0.0.1",
                dns_node_key="missing-dns",
                target_server_keys=("rtr-1",),  # wrong type (router instead of server)
            ),
            TopologyNodeDTO(
                node_key="ep-1",  # duplicate node_key
                label="EP 1 Dup",
                node_type="endpoint",
                ip_label="10.0.0.2",
            ),
            TopologyNodeDTO(
                node_key="rtr-1",
                label="Router 1",
                node_type="router",
                ip_label="10.0.0.254",
            ),
        ),
        links=(
            TopologyLinkDTO(
                link_key="lk-self",
                source_node_key="rtr-1",
                target_node_key="rtr-1",
            ),
            TopologyLinkDTO(
                link_key="lk-dangling",
                source_node_key="ep-1",
                target_node_key="ghost-node",
            ),
            TopologyLinkDTO(
                link_key="lk-dup",
                source_node_key="ep-1",
                target_node_key="rtr-1",
            ),
            TopologyLinkDTO(
                link_key="lk-dup",
                source_node_key="rtr-1",
                target_node_key="ep-1",
            ),
        ),
    )
    res = validate_topology(topo)
    assert not res.is_valid
    codes = {e.code for e in res.errors}
    assert {
        "DUPLICATE_NODE_KEY",
        "SELF_LOOP_FORBIDDEN",
        "INVALID_LINK_ENDPOINT",
        "DUPLICATE_LINK_KEY",
        "DUPLICATE_LINK_PAIR",
        "INVALID_DNS_REFERENCE",
        "INVALID_SERVER_NODE_TYPE",
    }.issubset(codes)

    with pytest.raises(SimulationValidationError):
        SimulationWorld(topo)


def test_topology_warnings_for_isolated_node_and_missing_dns() -> None:
    topo = TopologyGraphDTO(
        name="Isolated Warning Test",
        nodes=(
            TopologyNodeDTO(
                node_key="ep-1",
                label="Lonely Endpoint",
                node_type="endpoint",
                ip_label="10.0.0.10",
            ),
        ),
        links=(),
    )
    res = validate_topology(topo)
    assert res.is_valid
    warn_codes = {w.code for w in res.warnings}
    assert "ISOLATED_NODE" in warn_codes
    assert "NO_DNS_SERVICE" in warn_codes


def test_canonical_json_determinism_and_hardware_profile_mapping() -> None:
    preset = get_curated_preset("healthy-baseline-lan")
    reversed_topo = TopologyGraphDTO(
        name=preset.topology.name,
        description=preset.topology.description,
        default_seed=preset.topology.default_seed,
        nodes=tuple(reversed(preset.topology.nodes)),
        links=tuple(reversed(preset.topology.links)),
    )
    assert preset.topology.canonical_json() == reversed_topo.canonical_json()
    assert resolve_hardware_profile("router", {"hardware_profile": "NP-3D-FW-01"}) == "NP-3D-FW-01"
    assert resolve_hardware_profile("router", {"hardware_profile": "INVALID"}) == "NP-3D-RTR-01"
    assert resolve_hardware_profile("endpoint", {}) == "NP-3D-WS-01"


# ---------------------------------------------------------------------------
# 2. Seed Reproducibility, Independent Instances & Global RNG Isolation
# ---------------------------------------------------------------------------


def test_identical_seeds_produce_identical_frames_without_mutating_global_rng() -> None:
    preset = get_curated_preset("wan-gateway-congestion")
    random.seed(99999)
    global_before = random.getstate()

    w1 = SimulationWorld(preset.topology, seed=42)
    w2 = SimulationWorld(preset.topology, seed=42)
    assert preset.default_fault is not None
    w1.inject_fault(preset.default_fault)
    w2.inject_fault(preset.default_fault)

    frames_1 = [w1.step().model_dump(mode="json") for _ in range(15)]
    frames_2 = [w2.step().model_dump(mode="json") for _ in range(15)]
    assert frames_1 == frames_2
    assert random.getstate() == global_before

    # Resetting world 1 with same seed + fault reproduces exact same sequence again
    w1.reset(seed=42)
    w1.inject_fault(preset.default_fault)
    frames_reset = [w1.step().model_dump(mode="json") for _ in range(15)]
    assert frames_reset == frames_1


def test_independent_worlds_do_not_share_mutable_state() -> None:
    preset = get_curated_preset("healthy-baseline-lan")
    w_clean = SimulationWorld(preset.topology, seed=77)
    w_faulty = SimulationWorld(preset.topology, seed=77)

    w_faulty.inject_fault(
        FaultSpec(
            fault_id="f-cut",
            fault_type="CONNECTION_FAILURE",
            target_node_key="rtr-core",
            parameters={"hard_down": True},
        )
    )

    f_clean = w_clean.step()
    f_faulty = w_faulty.step()
    assert _metric_by_key(f_clean, "ep-1").internet_reachable is True
    assert _metric_by_key(f_faulty, "ep-1").internet_reachable is False
    assert w_clean.active_fault_count == 0
    assert w_faulty.active_fault_count == 1


# ---------------------------------------------------------------------------
# 3. All Five Approved Fault Modes, Recovery & Invalid Fault Rejection
# ---------------------------------------------------------------------------


def test_fault_dns_failure_modes_and_recovery() -> None:
    preset = get_curated_preset("dns-resolver-outage")
    world = SimulationWorld(preset.topology, seed=101)
    baseline = world.step()
    ep1_base = _metric_by_key(baseline, "ep-1")
    assert ep1_base.dns_rcode == "NOERROR"
    assert ep1_base.connection_failures == 0

    # TIMEOUT mode
    assert preset.default_fault is not None
    world.inject_fault(preset.default_fault)
    f_timeout = world.step()
    ep1_to = _metric_by_key(f_timeout, "ep-1")
    assert ep1_to.dns_rcode == "TIMEOUT"
    assert ep1_to.dns_rtt_ms is None
    assert ep1_to.gateway_rtt_ms is not None  # Gateway stays healthy!
    assert ep1_to.connection_failures >= 3

    # SERVFAIL mode
    world.inject_fault(
        FaultSpec(
            fault_id="preset-dns-timeout",
            fault_type="DNS_FAILURE",
            target_node_key="dns-primary",
            parameters={"mode": "SERVFAIL", "added_delay_ms": 40.0, "failure_rate_pct": 100.0},
        )
    )
    f_sf = world.step()
    assert _metric_by_key(f_sf, "ep-1").dns_rcode == "SERVFAIL"

    # Recovery after clear_fault
    assert world.clear_fault("preset-dns-timeout") is True
    f_rec = world.step()
    ep1_rec = _metric_by_key(f_rec, "ep-1")
    assert ep1_rec.dns_rcode == "NOERROR"
    assert ep1_rec.connection_failures == 0


def test_fault_packet_loss_and_recovery() -> None:
    preset = get_curated_preset("intermittent-access-loss")
    world = SimulationWorld(preset.topology, seed=303)
    base = world.step()
    assert _metric_by_key(base, "ep-1").packet_loss_pct == 0.0

    assert preset.default_fault is not None
    world.inject_fault(preset.default_fault)
    faulted = world.step()
    ep1 = _metric_by_key(faulted, "ep-1")
    ep2 = _metric_by_key(faulted, "ep-2")
    assert ep1.packet_loss_pct is not None and ep1.packet_loss_pct >= 15.0
    assert ep1.link_utilization_pct is not None and ep1.link_utilization_pct < 30.0
    assert ep2.packet_loss_pct == 0.0  # Isolated to ep-1 access link!

    world.clear_fault(preset.default_fault.fault_id)
    recovered = world.step()
    assert _metric_by_key(recovered, "ep-1").packet_loss_pct == 0.0


def test_fault_latency_spike_and_recovery() -> None:
    preset = get_curated_preset("healthy-baseline-lan")
    world = SimulationWorld(preset.topology, seed=42)
    base_lat = _metric_by_key(world.step(), "ep-1").latency_avg_ms
    assert base_lat is not None

    world.inject_fault(
        FaultSpec(
            fault_id="f-lat",
            fault_type="LATENCY_SPIKE",
            target_link_key="lk-acc-core",
            parameters={"added_ms": 250.0, "added_jitter_ms": 35.0},
        )
    )
    spiked = world.step()
    ep1_spiked = _metric_by_key(spiked, "ep-1")
    assert ep1_spiked.latency_avg_ms is not None
    assert ep1_spiked.latency_avg_ms >= base_lat + 240.0
    assert ep1_spiked.packet_loss_pct == 0.0

    world.clear_fault("f-lat")
    rec_lat = _metric_by_key(world.step(), "ep-1").latency_avg_ms
    assert rec_lat is not None and rec_lat < base_lat + 10.0


def test_fault_link_congestion_and_recovery() -> None:
    preset = get_curated_preset("wan-gateway-congestion")
    world = SimulationWorld(preset.topology, seed=202)
    base = world.step()
    base_wan = _link_by_key(base, "lk-edge-wan")
    assert base_wan.utilization_pct < 85.0

    assert preset.default_fault is not None
    world.inject_fault(preset.default_fault)
    cong = world.step()
    wan_cong = _link_by_key(cong, "lk-edge-wan")
    ep1_cong = _metric_by_key(cong, "ep-1")
    assert wan_cong.utilization_pct >= 98.0
    assert wan_cong.queue_delay_ms >= 150.0
    assert wan_cong.effective_state == "DEGRADED"
    assert ep1_cong.packet_loss_pct is not None and ep1_cong.packet_loss_pct > 0.0

    world.clear_fault(preset.default_fault.fault_id)
    rec = world.step()
    assert _link_by_key(rec, "lk-edge-wan").queue_delay_ms == 0.0


def test_fault_connection_failure_and_recovery() -> None:
    preset = get_curated_preset("cascading-core-outage")
    world = SimulationWorld(preset.topology, seed=404)
    assert _metric_by_key(world.step(), "ep-a1").internet_reachable is True

    assert preset.default_fault is not None
    world.inject_fault(preset.default_fault)
    down = world.step()
    for ep_key in ("ep-a1", "ep-a2", "ep-b1", "ep-b2"):
        m = _metric_by_key(down, ep_key)
        assert m.internet_reachable is False
        assert m.packet_loss_pct == 100.0
        assert m.gateway_rtt_ms is not None  # Local access router still reachable!

    world.clear_fault(preset.default_fault.fault_id)
    rec = world.step()
    for ep_key in ("ep-a1", "ep-a2", "ep-b1", "ep-b2"):
        assert _metric_by_key(rec, ep_key).internet_reachable is True


def test_invalid_fault_targets_and_parameters_rejected() -> None:
    preset = get_curated_preset("healthy-baseline-lan")
    world = SimulationWorld(preset.topology, seed=42)

    # Both targets set or neither set -> ValidationError
    with pytest.raises(ValidationError):
        FaultSpec(
            fault_id="bad-1",
            fault_type="CONNECTION_FAILURE",
            target_node_key="rtr-core",
            target_link_key="lk-acc-core",
        )
    with pytest.raises(ValidationError):
        FaultSpec(
            fault_id="bad-2",
            fault_type="PACKET_LOSS",
            target_link_key="lk-acc-core",
            parameters={"loss_pct": 150.0},
        )

    # Wrong node type for DNS_FAILURE
    with pytest.raises(SimulationValidationError):
        world.inject_fault(
            FaultSpec(
                fault_id="bad-dns-target",
                fault_type="DNS_FAILURE",
                target_node_key="rtr-core",
                parameters={"mode": "TIMEOUT"},
            )
        )

    # Unknown link key
    with pytest.raises(SimulationValidationError):
        world.inject_fault(
            FaultSpec(
                fault_id="bad-link",
                fault_type="LATENCY_SPIKE",
                target_link_key="lk-does-not-exist",
                parameters={"added_ms": 100.0},
            )
        )


# ---------------------------------------------------------------------------
# 4. Five Curated Presets Verification
# ---------------------------------------------------------------------------


def test_exactly_five_curated_presets_validate_and_step_cleanly() -> None:
    presets = list_curated_presets()
    assert len(presets) == 5
    expected_keys = {
        "healthy-baseline-lan",
        "dns-resolver-outage",
        "wan-gateway-congestion",
        "intermittent-access-loss",
        "cascading-core-outage",
    }
    assert {p.preset_key for p in presets} == expected_keys

    for preset in presets:
        val = validate_topology(preset.topology)
        assert val.is_valid, f"Preset {preset.preset_key} failed validation: {val.errors}"
        assert val.node_count <= MAX_TOPOLOGY_NODES
        assert val.link_count <= MAX_TOPOLOGY_LINKS
        w = SimulationWorld(preset.topology, seed=preset.default_seed)
        if preset.default_fault is not None:
            w.inject_fault(preset.default_fault)
        frame = w.step()
        assert frame.source_type == "SIMULATED_ENGINE"
        assert len(frame.node_metrics) == val.node_count
        assert len(frame.link_statuses) == val.link_count


# ---------------------------------------------------------------------------
# 5. ADR-012 Blind Ground-Truth Isolation & Pure-Python Boundary Tests
# ---------------------------------------------------------------------------


def test_observable_telemetry_never_leaks_fault_ids_or_fault_types() -> None:
    forbidden_keys = {"fault_id", "fault_type", "fault_scenarios", "ground_truth"}
    forbidden_values = {
        "DNS_FAILURE",
        "PACKET_LOSS",
        "LATENCY_SPIKE",
        "LINK_CONGESTION",
        "CONNECTION_FAILURE",
        "secret-fault-id-12345",
    }

    for preset in list_curated_presets():
        w = SimulationWorld(preset.topology, seed=preset.default_seed)
        if preset.default_fault is not None:
            fault = preset.default_fault.model_copy(update={"fault_id": "secret-fault-id-12345"})
            w.inject_fault(fault)
        dumped = w.step().model_dump(mode="json")
        keys, values = _collect_all_strings_and_keys(dumped)
        assert keys.isdisjoint(forbidden_keys), f"Leaked forbidden keys: {keys & forbidden_keys}"
        assert values.isdisjoint(forbidden_values), (
            f"Leaked forbidden values: {values & forbidden_values}"
        )


def test_simulation_package_has_zero_web_db_or_numpy_imports() -> None:
    sim_dir = Path(__file__).resolve().parent.parent / "app" / "simulation"
    forbidden_roots = {"fastapi", "sqlalchemy", "asyncpg", "alembic", "numpy", "pandas", "sklearn"}

    for py_file in sorted(sim_dir.glob("*.py")):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root = alias.name.split(".")[0]
                    assert root not in forbidden_roots, f"Forbidden import {root} in {py_file.name}"
                    assert "fault_truth_repo" not in alias.name
            elif isinstance(node, ast.ImportFrom) and node.module:
                root = node.module.split(".")[0]
                assert root not in forbidden_roots, f"Forbidden import {root} in {py_file.name}"
                assert "fault_truth_repo" not in node.module


# ---------------------------------------------------------------------------
# 6. 50-Node / 100-Link Performance Gate (< 150 ms/tick)
# ---------------------------------------------------------------------------


def test_50_node_100_link_performance_under_150ms_budget() -> None:
    import sys

    scripts_dir = str(Path(__file__).resolve().parent.parent / "scripts")
    if scripts_dir not in sys.path:
        sys.path.insert(0, scripts_dir)
    from benchmark_simulation import run_benchmark

    result = run_benchmark(iterations=40, seed=42)
    assert result["nodes"] == 50
    assert result["links"] == 100
    assert result["numpy_imported"] is False
    assert result["p95_ms"] < 150.0
    assert result["max_ms"] < 150.0
