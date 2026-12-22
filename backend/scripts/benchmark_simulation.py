"""Performance & Memory Benchmark for PhantomSim 50-Node / 100-Link Topology (Milestone 5.1).

Verifies NFR-007 (< 150 ms per tick on max-cap 50-node / 100-link graph) and Embarko
memory discipline (zero NumPy, bounded pure-Python + NetworkX footprint).

Usage:
  python scripts/benchmark_simulation.py --iterations 200 --seed 42
"""

from __future__ import annotations

import argparse
import json
import math
import os
import platform
import statistics
import sys
import time
import tracemalloc
from typing import Any

import networkx as nx

from app.simulation import (
    FaultSpec,
    SimulationWorld,
    TopologyGraphDTO,
    TopologyLinkDTO,
    TopologyNodeDTO,
    validate_topology,
)


def build_max_capacity_topology() -> TopologyGraphDTO:
    """Construct a deterministic worst-case 50-node, 100-link enterprise topology.

    Layout:
      - 2 DNS services (`dns-01`, `dns-02`)
      - 4 Servers (`srv-01`..`srv-04`)
      - 10 Routers (`rtr-01`..`rtr-10`, forming core mesh + access layer)
      - 34 Endpoints (`ep-01`..`ep-34`, dual-homed / multi-hop across access routers)
    Total: 50 nodes, 100 unique undirected links.
    """
    nodes: list[TopologyNodeDTO] = []
    links: list[TopologyLinkDTO] = []
    seen_pairs: set[tuple[str, str]] = set()

    def add_link(u: str, v: str, *, bw: float = 1000.0, lat: float = 3.0, jit: float = 0.5) -> None:
        pair = (min(u, v), max(u, v))
        if pair in seen_pairs or u == v:
            return
        seen_pairs.add(pair)
        idx = len(links) + 1
        links.append(
            TopologyLinkDTO(
                link_key=f"lk-{idx:03d}",
                source_node_key=u,
                target_node_key=v,
                bandwidth_mbps=bw,
                base_latency_ms=lat,
                base_jitter_ms=jit,
            )
        )

    for i in range(1, 3):
        nodes.append(
            TopologyNodeDTO(
                node_key=f"dns-{i:02d}",
                label=f"DNS Service {i:02d}",
                node_type="dns_service",
                ip_label=f"10.99.0.{50 + i}",
                base_latency_ms=3.5,
            )
        )
    for i in range(1, 5):
        nodes.append(
            TopologyNodeDTO(
                node_key=f"srv-{i:02d}",
                label=f"App Server {i:02d}",
                node_type="server",
                ip_label=f"10.99.0.{100 + i}",
                base_latency_ms=4.0,
            )
        )
    for i in range(1, 11):
        nodes.append(
            TopologyNodeDTO(
                node_key=f"rtr-{i:02d}",
                label=f"Router {i:02d}",
                node_type="router",
                ip_label=f"10.99.{i}.1",
                base_latency_ms=1.5,
                is_gateway=(i >= 5),
            )
        )
    for i in range(1, 35):
        dns_key = "dns-01" if i % 2 == 1 else "dns-02"
        srv_a = f"srv-{((i - 1) % 4) + 1:02d}"
        srv_b = f"srv-{(i % 4) + 1:02d}"
        nodes.append(
            TopologyNodeDTO(
                node_key=f"ep-{i:02d}",
                label=f"Endpoint {i:02d}",
                node_type="endpoint",
                ip_label=f"10.99.{10 + (i // 10)}.{10 + (i % 10)}",
                dns_node_key=dns_key,
                target_server_keys=(srv_a, srv_b),
                traffic_demand_mbps=12.0 + (i % 6) * 2.0,
            )
        )

    # Core router full mesh (rtr-01..rtr-04 -> 6 links)
    for a in range(1, 5):
        for b in range(a + 1, 5):
            add_link(f"rtr-{a:02d}", f"rtr-{b:02d}", bw=1000.0, lat=2.5)

    # Core routers to DNS & Servers (2*2 + 4*2 = 12 links -> total 18)
    add_link("rtr-01", "dns-01", bw=1000.0, lat=2.0)
    add_link("rtr-02", "dns-01", bw=1000.0, lat=2.4)
    add_link("rtr-03", "dns-02", bw=1000.0, lat=2.0)
    add_link("rtr-04", "dns-02", bw=1000.0, lat=2.4)
    for idx in range(1, 5):
        add_link(f"rtr-{idx:02d}", f"srv-{idx:02d}", bw=1000.0, lat=3.0)
        add_link(f"rtr-{(idx % 4) + 1:02d}", f"srv-{idx:02d}", bw=1000.0, lat=3.8)

    # Access routers (rtr-05..rtr-10) dual-homed to core routers (12 links -> total 30)
    for idx, rtr_num in enumerate(range(5, 11)):
        core_a = (idx % 4) + 1
        core_b = ((idx + 1) % 4) + 1
        add_link(f"rtr-{rtr_num:02d}", f"rtr-{core_a:02d}", bw=200.0, lat=4.5)
        add_link(f"rtr-{rtr_num:02d}", f"rtr-{core_b:02d}", bw=200.0, lat=5.2)

    # Access router ring (6 links -> total 36)
    for rtr_num in range(5, 11):
        nxt = 5 if rtr_num == 10 else rtr_num + 1
        add_link(f"rtr-{rtr_num:02d}", f"rtr-{nxt:02d}", bw=500.0, lat=2.0)

    # Connect 34 endpoints primarily to access routers (34 links -> total 70)
    for i in range(1, 35):
        acc = 5 + ((i - 1) % 6)
        add_link(f"ep-{i:02d}", f"rtr-{acc:02d}", bw=1000.0, lat=1.5)

    # Dual-home first 30 endpoints to a secondary access router (30 links -> exact 100 links!)
    for i in range(1, 31):
        acc2 = 5 + (i % 6)
        add_link(f"ep-{i:02d}", f"rtr-{acc2:02d}", bw=1000.0, lat=2.2)

    topo = TopologyGraphDTO(
        name="Max Capacity 50-Node 100-Link Benchmark",
        description="Deterministic 50-node / 100-link worst-case stress topology.",
        default_seed=42,
        nodes=tuple(nodes),
        links=tuple(links),
    )
    res = validate_topology(topo)
    assert res.is_valid, f"Benchmark topology invalid: {res.errors}"
    assert res.node_count == 50 and res.link_count == 100
    return topo


def run_benchmark(*, iterations: int = 200, seed: int = 42) -> dict[str, Any]:
    topo = build_max_capacity_topology()

    # Pass 1: Pure wall-clock tick latency (without tracemalloc hook overhead)
    world = SimulationWorld(topo, seed=seed)
    faults = (
        FaultSpec(
            fault_id="bench-congestion",
            fault_type="LINK_CONGESTION",
            target_link_key="lk-019",
            parameters={"traffic_load_multiplier": 1.6, "queue_buffer_ms": 220.0},
        ),
        FaultSpec(
            fault_id="bench-loss",
            fault_type="PACKET_LOSS",
            target_link_key="lk-001",
            parameters={"loss_pct": 18.0, "bursty": True},
        ),
        FaultSpec(
            fault_id="bench-latency",
            fault_type="LATENCY_SPIKE",
            target_node_key="rtr-02",
            parameters={"added_ms": 85.0, "added_jitter_ms": 15.0},
        ),
    )
    for fault in faults:
        world.inject_fault(fault)

    # Warm-up 5 ticks (not counted in latency percentiles)
    for _ in range(5):
        world.step()

    latencies_ms: list[float] = []
    for _ in range(iterations):
        t0 = time.perf_counter()
        frame = world.step()
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        assert len(frame.node_metrics) == 50
        assert len(frame.link_statuses) == 100
        latencies_ms.append(elapsed_ms)

    # Pass 2: Separate tracemalloc heap memory profiling (20 ticks)
    tracemalloc.start()
    mem_before_current, _ = tracemalloc.get_traced_memory()
    mem_world = SimulationWorld(topo, seed=seed)
    for fault in faults:
        mem_world.inject_fault(fault)
    for _ in range(20):
        mem_world.step()
    mem_after_current, mem_peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    sorted_lats = sorted(latencies_ms)
    p95_idx = max(0, min(len(sorted_lats) - 1, math.ceil(0.95 * len(sorted_lats)) - 1))

    return {
        "python_version": sys.version.split()[0],
        "networkx_version": nx.__version__,
        "numpy_imported": "numpy" in sys.modules,
        "platform": platform.platform(),
        "cpu_count": os.cpu_count(),
        "nodes": len(topo.nodes),
        "links": len(topo.links),
        "seed": seed,
        "iterations": iterations,
        "active_faults": world.active_fault_count,
        "median_ms": round(statistics.median(sorted_lats), 3),
        "p95_ms": round(sorted_lats[p95_idx], 3),
        "max_ms": round(sorted_lats[-1], 3),
        "min_ms": round(sorted_lats[0], 3),
        "target_ms": 150.0,
        "target_met": sorted_lats[p95_idx] < 150.0 and sorted_lats[-1] < 150.0,
        "tracemalloc_current_kib": round((mem_after_current - mem_before_current) / 1024.0, 2),
        "tracemalloc_peak_kib": round(mem_peak / 1024.0, 2),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="PhantomSim 50-Node / 100-Link Benchmark")
    parser.add_argument("--iterations", type=int, default=200)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    result = run_benchmark(iterations=args.iterations, seed=args.seed)
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["target_met"] else 1)


if __name__ == "__main__":
    main()
