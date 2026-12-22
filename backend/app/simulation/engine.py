"""Deterministic 5-phase discrete-time network simulation engine (NP-ARCH-08 §3, Milestone 5.1).

Pure-Python + NetworkX core with zero FastAPI, SQLAlchemy, PostgreSQL, or NumPy imports.
Guarantees:
- Isolated `random.Random(seed)` per SimulationWorld instance (no global RNG mutation).
- Immutable base TopologyGraphDTO (faults apply strictly to per-tick overlays).
- Exact 5-phase deterministic execution order (`sorted()` across all entities).
- Blind observable TickTelemetryFrame output (ZERO fault_id, fault_type, or ground-truth labels).
"""

from __future__ import annotations

import math
import random
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import networkx as nx

from app.simulation.models import (
    FaultSpec,
    SimLinkState,
    SimWorldStatus,
    TickLinkStatus,
    TickNodeMetric,
    TickTelemetryFrame,
    TopologyGraphDTO,
    TopologyLinkDTO,
    TopologyNodeDTO,
)
from app.simulation.validator import validate_topology

CHECKPOINT_VERSION = 1


class SimulationValidationError(ValueError):
    """Raised when a topology or fault target/parameter fails deterministic validation."""


@dataclass
class _EffectiveNode:
    base: TopologyNodeDTO
    state: SimLinkState
    effective_latency_ms: float
    effective_jitter_ms: float
    effective_loss_pct: float
    # Strictly internal per-tick DNS behavior (never serialized to TickTelemetryFrame)
    dns_mode_override: str | None = None
    dns_added_delay_ms: float = 0.0
    dns_failure_rate_pct: float = 0.0
    congestion_multiplier: float = 1.0
    queue_buffer_ms: float = 250.0


@dataclass
class _EffectiveLink:
    base: TopologyLinkDTO
    state: SimLinkState
    effective_latency_ms: float
    effective_jitter_ms: float
    effective_loss_pct: float
    load_multiplier: float = 1.0
    queue_buffer_ms: float = 250.0
    active_load_mbps: float = 0.0
    utilization_pct: float = 0.0
    queue_delay_ms: float = 0.0


def _combine_loss_pct(loss_a: float, loss_b: float) -> float:
    """Combine two independent packet-loss percentages via multiplicative survival."""
    surv = (1.0 - max(0.0, min(100.0, loss_a)) / 100.0) * (
        1.0 - max(0.0, min(100.0, loss_b)) / 100.0
    )
    return round(max(0.0, min(100.0, (1.0 - surv) * 100.0)), 2)


class SimulationWorld:
    """Standalone, deterministic discrete-time network simulation runtime."""

    def __init__(
        self,
        topology: TopologyGraphDTO,
        *,
        seed: int | None = None,
        tick_interval_ms: int = 1000,
        started_at_utc: datetime | None = None,
    ) -> None:
        validation = validate_topology(topology)
        if not validation.is_valid:
            msg = "; ".join(f"{e.code}: {e.message}" for e in validation.errors)
            raise SimulationValidationError(f"Invalid topology: {msg}")
        if not (200 <= tick_interval_ms <= 60_000):
            raise SimulationValidationError("tick_interval_ms must be between 200 and 60000.")

        # Deep-copy immutable topology snapshot so caller mutations never affect world state
        self._topology: TopologyGraphDTO = topology.model_copy(deep=True)
        self._seed: int = topology.default_seed if seed is None else int(seed)
        self._tick_interval_ms: int = tick_interval_ms
        self._started_at_utc: datetime = started_at_utc or datetime(2026, 1, 1, 0, 0, 0, tzinfo=UTC)

        self._nodes_by_key: dict[str, TopologyNodeDTO] = {
            n.node_key: n for n in sorted(self._topology.nodes, key=lambda x: x.node_key)
        }
        self._links_by_key: dict[str, TopologyLinkDTO] = {
            ln.link_key: ln for ln in sorted(self._topology.links, key=lambda x: x.link_key)
        }
        self._pair_to_link_key: dict[tuple[str, str], str] = {
            (
                min(ln.source_node_key, ln.target_node_key),
                max(ln.source_node_key, ln.target_node_key),
            ): ln.link_key
            for ln in self._links_by_key.values()
        }

        self._rng: random.Random = random.Random(self._seed)  # noqa: S311 - deterministic sim PRNG
        self._tick: int = 0
        self._status: SimWorldStatus = "IDLE"
        self._active_faults: dict[str, FaultSpec] = {}
        self._last_frame: TickTelemetryFrame | None = None

    @property
    def topology(self) -> TopologyGraphDTO:
        return self._topology

    @property
    def seed(self) -> int:
        return self._seed

    @property
    def tick(self) -> int:
        return self._tick

    @property
    def status(self) -> SimWorldStatus:
        return self._status

    @property
    def tick_interval_ms(self) -> int:
        return self._tick_interval_ms

    @property
    def active_fault_count(self) -> int:
        return len(self._active_faults)

    @property
    def last_frame(self) -> TickTelemetryFrame | None:
        return self._last_frame

    def set_status(self, status: SimWorldStatus) -> None:
        self._status = status

    def reset(self, *, seed: int | None = None, started_at_utc: datetime | None = None) -> None:
        """Reset tick counter, isolated PRNG state, and active faults deterministically."""
        if seed is not None:
            self._seed = int(seed)
        if started_at_utc is not None:
            self._started_at_utc = started_at_utc
        self._rng = random.Random(self._seed)  # noqa: S311 - deterministic sim PRNG
        self._tick = 0
        self._status = "IDLE"
        self._active_faults.clear()
        self._last_frame = None

    def export_checkpoint(self) -> dict[str, Any]:
        """Export a strictly blind, JSON-serializable PRNG checkpoint (ADR-012 safe).

        Contains ONLY checkpoint version, tick, seed, and Mersenne Twister PRNG state.
        NEVER includes active fault IDs, fault types, or fault parameters.
        """
        state_version, mt_state, gauss_next = self._rng.getstate()
        return {
            "version": CHECKPOINT_VERSION,
            "tick": self._tick,
            "seed": self._seed,
            "rng_state": [int(state_version), [int(x) for x in mt_state], gauss_next],
        }

    def restore_checkpoint(self, checkpoint: Mapping[str, Any]) -> bool:
        """Validate and atomically restore a blind PRNG checkpoint.

        Returns True on success, or False without mutating world state if the
        checkpoint is malformed, incompatible, or corrupted (caller falls back to
        full deterministic replay from tick 0).
        """
        if not isinstance(checkpoint, Mapping):
            return False
        if checkpoint.get("version") != CHECKPOINT_VERSION:
            return False

        cp_tick = checkpoint.get("tick")
        cp_seed = checkpoint.get("seed")
        if (
            not isinstance(cp_tick, int)
            or isinstance(cp_tick, bool)
            or cp_tick < 0
            or not isinstance(cp_seed, int)
            or isinstance(cp_seed, bool)
            or cp_seed != self._seed
        ):
            return False

        rng_state = checkpoint.get("rng_state")
        if not isinstance(rng_state, (list, tuple)) or len(rng_state) != 3:
            return False

        state_version, mt_words, gauss_next = rng_state
        if (
            not isinstance(state_version, int)
            or isinstance(state_version, bool)
            or state_version != 3
        ):
            return False
        if not isinstance(mt_words, (list, tuple)) or len(mt_words) != 625:
            return False
        for idx, word in enumerate(mt_words):
            if not isinstance(word, int) or isinstance(word, bool):
                return False
            if idx < 624 and not (0 <= word <= 0xFFFFFFFF):
                return False
            if idx == 624 and not (0 <= word <= 624):
                return False
        if gauss_next is not None:
            if (
                not isinstance(gauss_next, (int, float))
                or isinstance(gauss_next, bool)
                or not math.isfinite(float(gauss_next))
            ):
                return False
            gauss_next = float(gauss_next)

        candidate_rng = random.Random(self._seed)  # noqa: S311 - deterministic sim PRNG
        try:
            candidate_rng.setstate((state_version, tuple(mt_words), gauss_next))
        except (TypeError, ValueError):
            return False

        self._rng = candidate_rng
        self._tick = cp_tick
        self._last_frame = None
        return True

    def inject_fault(self, fault: FaultSpec) -> None:
        """Validate target compatibility against topology and activate a deterministic fault."""
        if fault.target_node_key is not None:
            node = self._nodes_by_key.get(fault.target_node_key)
            if node is None:
                raise SimulationValidationError(
                    f"Fault target_node_key '{fault.target_node_key}' does not exist in topology."
                )
            if fault.fault_type == "DNS_FAILURE" and node.node_type != "dns_service":
                raise SimulationValidationError(
                    f"DNS_FAILURE requires a dns_service node (got '{node.node_type}')."
                )
            if fault.fault_type == "PACKET_LOSS" and node.node_type != "router":
                raise SimulationValidationError(
                    f"Node-targeted PACKET_LOSS requires a router node (got '{node.node_type}')."
                )
            if fault.fault_type == "LATENCY_SPIKE" and node.node_type not in {"router", "server"}:
                raise SimulationValidationError(
                    "Node-targeted LATENCY_SPIKE requires a router or server node "
                    f"(got '{node.node_type}')."
                )
            if fault.fault_type == "LINK_CONGESTION" and node.node_type != "router":
                raise SimulationValidationError(
                    "Node-targeted LINK_CONGESTION requires a router node "
                    f"(got '{node.node_type}')."
                )
        elif fault.target_link_key is not None:
            if fault.target_link_key not in self._links_by_key:
                raise SimulationValidationError(
                    f"Fault target_link_key '{fault.target_link_key}' does not exist in topology."
                )

        self._active_faults[fault.fault_id] = fault.model_copy(deep=True)

    def clear_fault(self, fault_id: str) -> bool:
        """Clear an active fault by ID so subsequent ticks recover toward baseline."""
        return self._active_faults.pop(fault_id, None) is not None

    def _edge_link_key(self, u: str, v: str) -> str:
        return self._pair_to_link_key[(min(u, v), max(u, v))]

    # ------------------------------------------------------------------
    # 5-Phase Deterministic Simulation Tick (NP-ARCH-08 §3)
    # ------------------------------------------------------------------

    def step(self) -> TickTelemetryFrame:
        """Advance simulation by one discrete tick and emit blind observable telemetry."""
        self._tick += 1
        if self._status == "IDLE":
            self._status = "RUNNING"

        recorded_at = self._started_at_utc + timedelta(
            milliseconds=self._tick * self._tick_interval_ms
        )

        # Phase 1: Apply active fault modifiers to fresh per-tick overlays
        eff_nodes, eff_links = self._phase1_apply_faults()

        # Phase 2: Compute shortest active paths in NetworkX G_up
        g_up, endpoint_routes = self._phase2_compute_routes(eff_nodes, eff_links)

        # Phase 3: Aggregate traversing link load and M/M/1 queueing congestion
        self._phase3_aggregate_load_and_congestion(eff_nodes, eff_links, endpoint_routes)

        # Phase 4: Multi-hop propagation and observable metric rollup
        node_metrics = self._phase4_rollup_metrics(
            recorded_at, g_up, eff_nodes, eff_links, endpoint_routes
        )

        # Phase 5: Emit strictly blind provenance-tagged TickTelemetryFrame
        link_statuses = tuple(
            TickLinkStatus(
                link_key=lk.base.link_key,
                source_node_key=lk.base.source_node_key,
                target_node_key=lk.base.target_node_key,
                effective_state=lk.state,
                bandwidth_mbps=lk.base.bandwidth_mbps,
                active_load_mbps=round(lk.active_load_mbps, 3),
                utilization_pct=round(lk.utilization_pct, 2),
                effective_latency_ms=(
                    None if lk.state == "DOWN" else round(lk.effective_latency_ms, 2)
                ),
                effective_jitter_ms=(
                    None if lk.state == "DOWN" else round(lk.effective_jitter_ms, 2)
                ),
                effective_loss_pct=round(lk.effective_loss_pct, 2),
                queue_delay_ms=round(lk.queue_delay_ms, 2),
            )
            for lk in (eff_links[k] for k in sorted(eff_links.keys()))
        )

        frame = TickTelemetryFrame(
            source_type="SIMULATED_ENGINE",
            tick=self._tick,
            recorded_at=recorded_at,
            node_metrics=tuple(node_metrics),
            link_statuses=link_statuses,
        )
        self._last_frame = frame
        return frame

    def _phase1_apply_faults(
        self,
    ) -> tuple[dict[str, _EffectiveNode], dict[str, _EffectiveLink]]:
        eff_nodes: dict[str, _EffectiveNode] = {
            k: _EffectiveNode(
                base=node,
                state="UP",
                effective_latency_ms=node.base_latency_ms,
                effective_jitter_ms=0.2,
                effective_loss_pct=0.0,
            )
            for k, node in self._nodes_by_key.items()
        }
        eff_links: dict[str, _EffectiveLink] = {
            k: _EffectiveLink(
                base=ln,
                state=ln.initial_state,
                effective_latency_ms=ln.base_latency_ms,
                effective_jitter_ms=ln.base_jitter_ms,
                effective_loss_pct=ln.base_packet_loss_pct,
            )
            for k, ln in self._links_by_key.items()
        }

        for fault_id in sorted(self._active_faults.keys()):
            fault = self._active_faults[fault_id]
            params = fault.parameters
            if fault.fault_type == "CONNECTION_FAILURE":
                if fault.target_node_key is not None:
                    eff_nodes[fault.target_node_key].state = "DOWN"
                elif fault.target_link_key is not None:
                    eff_links[fault.target_link_key].state = "DOWN"
                    eff_links[fault.target_link_key].effective_loss_pct = 100.0
            elif fault.fault_type == "LATENCY_SPIKE":
                added_ms = float(params.get("added_ms", 120.0))
                added_jitter = float(params.get("added_jitter_ms", 20.0))
                if fault.target_link_key is not None:
                    lk = eff_links[fault.target_link_key]
                    lk.effective_latency_ms += added_ms
                    lk.effective_jitter_ms += added_jitter
                    if lk.state == "UP":
                        lk.state = "DEGRADED"
                elif fault.target_node_key is not None:
                    nd = eff_nodes[fault.target_node_key]
                    nd.effective_latency_ms += added_ms
                    nd.effective_jitter_ms += added_jitter
                    if nd.state == "UP":
                        nd.state = "DEGRADED"
            elif fault.fault_type == "PACKET_LOSS":
                raw_loss = float(params.get("loss_pct", 25.0))
                bursty = bool(params.get("bursty", False))
                applied_loss = (
                    min(100.0, raw_loss * self._rng.uniform(0.65, 1.35)) if bursty else raw_loss
                )
                if fault.target_link_key is not None:
                    lk = eff_links[fault.target_link_key]
                    lk.effective_loss_pct = _combine_loss_pct(lk.effective_loss_pct, applied_loss)
                    if lk.state == "UP" and applied_loss >= 5.0:
                        lk.state = "DEGRADED"
                elif fault.target_node_key is not None:
                    nd = eff_nodes[fault.target_node_key]
                    nd.effective_loss_pct = _combine_loss_pct(nd.effective_loss_pct, applied_loss)
                    if nd.state == "UP" and applied_loss >= 5.0:
                        nd.state = "DEGRADED"
            elif fault.fault_type == "LINK_CONGESTION":
                mult = float(params.get("traffic_load_multiplier", 1.45))
                q_buf = float(params.get("queue_buffer_ms", 250.0))
                if fault.target_link_key is not None:
                    lk = eff_links[fault.target_link_key]
                    lk.load_multiplier = max(lk.load_multiplier, mult)
                    lk.queue_buffer_ms = q_buf
                elif fault.target_node_key is not None:
                    nd = eff_nodes[fault.target_node_key]
                    nd.congestion_multiplier = max(nd.congestion_multiplier, mult)
                    nd.queue_buffer_ms = q_buf
                    for lk in eff_links.values():
                        if fault.target_node_key in (
                            lk.base.source_node_key,
                            lk.base.target_node_key,
                        ):
                            lk.load_multiplier = max(lk.load_multiplier, mult)
                            lk.queue_buffer_ms = q_buf
            elif fault.fault_type == "DNS_FAILURE" and fault.target_node_key is not None:
                nd = eff_nodes[fault.target_node_key]
                nd.dns_mode_override = str(params.get("mode", "TIMEOUT"))
                nd.dns_added_delay_ms = float(params.get("added_delay_ms", 0.0))
                nd.dns_failure_rate_pct = float(params.get("failure_rate_pct", 100.0))
                if nd.state == "UP":
                    nd.state = "DEGRADED"

        return eff_nodes, eff_links

    def _phase2_compute_routes(
        self,
        eff_nodes: dict[str, _EffectiveNode],
        eff_links: dict[str, _EffectiveLink],
    ) -> tuple[nx.Graph[str], dict[str, dict[str, Any]]]:
        g_up: nx.Graph[str] = nx.Graph()
        for key in sorted(eff_nodes.keys()):
            if eff_nodes[key].state != "DOWN":
                g_up.add_node(key)

        for lk_key in sorted(eff_links.keys()):
            lk = eff_links[lk_key]
            if (
                lk.state != "DOWN"
                and lk.base.source_node_key in g_up
                and lk.base.target_node_key in g_up
            ):
                g_up.add_edge(
                    lk.base.source_node_key,
                    lk.base.target_node_key,
                    link_key=lk_key,
                    weight=max(0.01, lk.effective_latency_ms),
                )

        all_dns_keys = [
            k for k in sorted(eff_nodes.keys()) if eff_nodes[k].base.node_type == "dns_service"
        ]
        all_srv_keys = [
            k for k in sorted(eff_nodes.keys()) if eff_nodes[k].base.node_type == "server"
        ]

        # Precompute single-source Dijkstra trees once per unique destination (undirected G_up)
        # Reduces O(E_endpoints * K_targets) Dijkstra calls to O(K_unique_destinations).
        needed_targets: set[str] = set()
        endpoint_specs: list[tuple[str, str | None, list[str]]] = []
        for key in sorted(eff_nodes.keys()):
            node = eff_nodes[key].base
            if node.node_type != "endpoint":
                continue
            dns_key = node.dns_node_key or (all_dns_keys[0] if all_dns_keys else None)
            srv_keys = (
                list(node.target_server_keys) if node.target_server_keys else list(all_srv_keys)
            )
            if dns_key is not None:
                needed_targets.add(dns_key)
            needed_targets.update(srv_keys)
            endpoint_specs.append((key, dns_key, srv_keys))

        paths_from_target: dict[str, dict[str, list[str]]] = {}
        for target_key in sorted(needed_targets):
            if target_key in g_up:
                paths_from_target[target_key] = nx.single_source_dijkstra_path(
                    g_up, source=target_key, weight="weight"
                )
            else:
                paths_from_target[target_key] = {}

        endpoint_routes: dict[str, dict[str, Any]] = {}
        for key, dns_key, srv_keys in endpoint_specs:
            dns_path: list[str] | None = None
            if dns_key is not None and key in paths_from_target.get(dns_key, {}):
                dns_path = list(reversed(paths_from_target[dns_key][key]))

            srv_paths: dict[str, list[str] | None] = {}
            for sk in sorted(srv_keys):
                if key in paths_from_target.get(sk, {}):
                    srv_paths[sk] = list(reversed(paths_from_target[sk][key]))
                else:
                    srv_paths[sk] = None

            # Identify first-hop gateway from active routes or static neighbor
            local_gateway: str | None = None
            for p in srv_paths.values():
                if p and len(p) >= 2:
                    local_gateway = p[1]
                    break
            if local_gateway is None and dns_path and len(dns_path) >= 2:
                local_gateway = dns_path[1]
            if local_gateway is None:
                for lk_key in sorted(eff_links.keys()):
                    lk = eff_links[lk_key]
                    if lk.base.source_node_key == key:
                        local_gateway = lk.base.target_node_key
                        break
                    if lk.base.target_node_key == key:
                        local_gateway = lk.base.source_node_key
                        break

            endpoint_routes[key] = {
                "dns_key": dns_key,
                "dns_path": dns_path,
                "srv_paths": srv_paths,
                "local_gateway": local_gateway,
            }

        return g_up, endpoint_routes

    def _phase3_aggregate_load_and_congestion(
        self,
        eff_nodes: dict[str, _EffectiveNode],
        eff_links: dict[str, _EffectiveLink],
        endpoint_routes: dict[str, dict[str, Any]],
    ) -> None:
        # Sum traversing endpoint traffic demand along active server paths
        for ep_key in sorted(endpoint_routes.keys()):
            ep_node = eff_nodes[ep_key].base
            if eff_nodes[ep_key].state == "DOWN":
                continue
            route_info = endpoint_routes[ep_key]
            active_paths = [p for p in route_info["srv_paths"].values() if p and len(p) >= 2]
            if not active_paths:
                continue
            per_flow_demand = (ep_node.traffic_demand_mbps / len(active_paths)) * (
                1.0 + self._rng.uniform(-0.05, 0.05)
            )
            for path in active_paths:
                for u, v in zip(path, path[1:], strict=False):
                    lk_key = self._edge_link_key(u, v)
                    eff_links[lk_key].active_load_mbps += max(0.0, per_flow_demand)

        # Apply congestion multiplier & M/M/1-inspired queueing delay + tail-drop loss
        for lk_key in sorted(eff_links.keys()):
            lk = eff_links[lk_key]
            if lk.state == "DOWN":
                lk.active_load_mbps = 0.0
                lk.utilization_pct = 0.0
                lk.queue_delay_ms = 0.0
                continue

            if lk.load_multiplier > 1.0:
                # Ensure synthetic congestion pushes baseline load past saturation threshold
                base_load = max(lk.active_load_mbps, lk.base.bandwidth_mbps * 0.72)
                lk.active_load_mbps = base_load * lk.load_multiplier

            rho = lk.active_load_mbps / lk.base.bandwidth_mbps
            lk.utilization_pct = min(100.0, rho * 100.0)

            if rho <= 0.70:
                lk.queue_delay_ms = 0.0
                congestion_loss = 0.0
            elif rho < 0.98:
                raw_q = 28.0 * ((rho - 0.70) / max(0.02, 1.0 - rho))
                lk.queue_delay_ms = min(lk.queue_buffer_ms, raw_q)
                lk.effective_jitter_ms += 0.25 * lk.queue_delay_ms
                congestion_loss = 0.0
                if rho >= 0.85 and lk.state == "UP":
                    lk.state = "DEGRADED"
            else:
                lk.queue_delay_ms = lk.queue_buffer_ms
                lk.effective_jitter_ms += 0.25 * lk.queue_delay_ms
                congestion_loss = min(65.0, (rho - 0.95) * 80.0)
                lk.state = "DEGRADED"

            lk.effective_latency_ms += lk.queue_delay_ms
            if congestion_loss > 0.0:
                lk.effective_loss_pct = _combine_loss_pct(lk.effective_loss_pct, congestion_loss)

    def _phase4_rollup_metrics(
        self,
        recorded_at: datetime,
        g_up: nx.Graph[str],
        eff_nodes: dict[str, _EffectiveNode],
        eff_links: dict[str, _EffectiveLink],
        endpoint_routes: dict[str, dict[str, Any]],
    ) -> list[TickNodeMetric]:
        metrics: list[TickNodeMetric] = []

        for key in sorted(eff_nodes.keys()):
            nd = eff_nodes[key]
            node = nd.base

            if node.node_type == "endpoint":
                metrics.append(
                    self._rollup_endpoint(
                        recorded_at, key, nd, eff_nodes, eff_links, endpoint_routes[key]
                    )
                )
            else:
                metrics.append(
                    self._rollup_infrastructure_node(recorded_at, key, nd, g_up, eff_links)
                )

        return metrics

    def _rollup_endpoint(
        self,
        recorded_at: datetime,
        ep_key: str,
        nd: _EffectiveNode,
        eff_nodes: dict[str, _EffectiveNode],
        eff_links: dict[str, _EffectiveLink],
        route_info: dict[str, Any],
    ) -> TickNodeMetric:
        if nd.state == "DOWN":
            return TickNodeMetric(
                node_key=ep_key,
                node_type="endpoint",
                recorded_at=recorded_at,
                operational_state="DOWN",
                packet_loss_pct=100.0,
                internet_reachable=False,
                connection_failures=3,
                probe_details={"resolved_path_hops": [], "local_gateway_key": None},
            )

        gw_key: str | None = route_info["local_gateway"]
        gw_rtt: float | None = None
        gw_loss: float | None = None
        if gw_key is not None:
            pair = (min(ep_key, gw_key), max(ep_key, gw_key))
            lk_key = self._pair_to_link_key.get(pair)
            if lk_key is not None:
                gw_link = eff_links[lk_key]
                gw_node = eff_nodes[gw_key]
                if gw_link.state != "DOWN" and gw_node.state != "DOWN":
                    noise = self._rng.uniform(-0.15, 0.15)
                    gw_rtt = round(
                        max(
                            0.2, gw_link.effective_latency_ms + gw_node.effective_latency_ms + noise
                        ),
                        2,
                    )
                    gw_loss = round(
                        _combine_loss_pct(gw_link.effective_loss_pct, gw_node.effective_loss_pct),
                        2,
                    )
                else:
                    gw_rtt = None
                    gw_loss = 100.0

        # DNS Resolution Rollup
        dns_key: str | None = route_info["dns_key"]
        dns_path: list[str] | None = route_info["dns_path"]
        dns_rtt: float | None = None
        dns_rcode: str | None = None
        dns_resolver_ip: str | None = (
            eff_nodes[dns_key].base.ip_label if dns_key is not None else None
        )

        if dns_key is not None:
            dns_nd = eff_nodes[dns_key]
            if dns_path is None or dns_nd.state == "DOWN":
                dns_rcode = "TIMEOUT"
                dns_rtt = None
            else:
                path_lat = sum(
                    eff_links[self._edge_link_key(u, v)].effective_latency_ms
                    for u, v in zip(dns_path, dns_path[1:], strict=False)
                )
                path_loss = 0.0
                for u, v in zip(dns_path, dns_path[1:], strict=False):
                    path_loss = _combine_loss_pct(
                        path_loss, eff_links[self._edge_link_key(u, v)].effective_loss_pct
                    )
                base_dns_rtt = max(
                    0.5, path_lat + dns_nd.effective_latency_ms + self._rng.uniform(-0.3, 0.5)
                )

                if dns_nd.dns_mode_override is not None:
                    trigger = (self._rng.uniform(0.0, 100.0)) < dns_nd.dns_failure_rate_pct
                    if trigger:
                        if dns_nd.dns_mode_override == "TIMEOUT":
                            dns_rcode = "TIMEOUT"
                            dns_rtt = None
                        elif dns_nd.dns_mode_override == "SLOW":
                            dns_rcode = "NOERROR"
                            dns_rtt = round(base_dns_rtt + max(150.0, dns_nd.dns_added_delay_ms), 2)
                        else:
                            dns_rcode = dns_nd.dns_mode_override  # SERVFAIL or NXDOMAIN
                            dns_rtt = round(base_dns_rtt + dns_nd.dns_added_delay_ms, 2)
                    else:
                        dns_rcode = dns_nd.base.default_rcode
                        dns_rtt = round(base_dns_rtt, 2)
                elif path_loss >= 80.0:
                    dns_rcode = "TIMEOUT"
                    dns_rtt = None
                else:
                    dns_rcode = dns_nd.base.default_rcode
                    dns_rtt = round(base_dns_rtt, 2)

        # End-to-End Server Path Rollup (Multiplicative Survival)
        srv_paths: dict[str, list[str] | None] = route_info["srv_paths"]
        reachable_paths = [p for p in srv_paths.values() if p is not None and len(p) >= 2]

        if not reachable_paths:
            return TickNodeMetric(
                node_key=ep_key,
                node_type="endpoint",
                recorded_at=recorded_at,
                operational_state="DEGRADED" if gw_rtt is not None else "DOWN",
                latency_avg_ms=None,
                latency_p95_ms=None,
                jitter_ms=None,
                packet_loss_pct=100.0,
                gateway_rtt_ms=gw_rtt,
                gateway_loss_pct=gw_loss,
                dns_rtt_ms=dns_rtt,
                dns_rcode=dns_rcode,
                dns_resolver=dns_resolver_ip,
                internet_reachable=False,
                throughput_rx_kbps=0.0,
                throughput_tx_kbps=0.0,
                link_utilization_pct=0.0,
                connection_failures=4,
                probe_details={
                    "resolved_path_hops": [],
                    "local_gateway_key": gw_key,
                    "dns_node_key": dns_key,
                },
            )

        path_latencies: list[float] = []
        path_jitters: list[float] = []
        path_losses: list[float] = []
        max_link_util = 0.0
        primary_hops = reachable_paths[0]

        for path in reachable_paths:
            total_lat = 0.0
            jitter_sq = 0.0
            total_loss = 0.0
            for hop in path[1:]:
                h_nd = eff_nodes[hop]
                total_lat += h_nd.effective_latency_ms
                jitter_sq += h_nd.effective_jitter_ms**2
                total_loss = _combine_loss_pct(total_loss, h_nd.effective_loss_pct)
            for u, v in zip(path, path[1:], strict=False):
                lk = eff_links[self._edge_link_key(u, v)]
                total_lat += lk.effective_latency_ms
                jitter_sq += lk.effective_jitter_ms**2
                total_loss = _combine_loss_pct(total_loss, lk.effective_loss_pct)
                max_link_util = max(max_link_util, lk.utilization_pct)

            noise = self._rng.uniform(-0.4, 0.4)
            path_latencies.append(max(0.5, total_lat + noise))
            path_jitters.append(math.sqrt(jitter_sq))
            path_losses.append(total_loss)

        avg_lat = round(sum(path_latencies) / len(path_latencies), 2)
        avg_jit = round(sum(path_jitters) / len(path_jitters), 2)
        avg_loss = round(sum(path_losses) / len(path_losses), 2)
        p95_lat = round(avg_lat + 1.645 * avg_jit, 2)

        # DNS-to-Connection Coupling (NP-ARCH-08 §3 Phase 4)
        conn_failures = 0
        if dns_rcode is not None and dns_rcode != "NOERROR":
            conn_failures += 3
        if avg_loss >= 20.0:
            conn_failures += max(1, int(round(avg_loss / 20.0)))

        # Effective throughput scales inversely with packet loss and DNS outage
        survival = max(0.0, 1.0 - avg_loss / 100.0)
        dns_factor = 0.15 if (dns_rcode is not None and dns_rcode != "NOERROR") else 1.0
        tx_kbps = round(nd.base.traffic_demand_mbps * 1000.0 * survival * dns_factor * 0.25, 2)
        rx_kbps = round(nd.base.traffic_demand_mbps * 1000.0 * survival * dns_factor * 0.75, 2)

        internet_ok = avg_loss < 100.0 and (dns_rcode in {None, "NOERROR"})
        op_state: SimLinkState = (
            "DEGRADED"
            if (avg_loss >= 5.0 or max_link_util >= 85.0 or not internet_ok or avg_lat >= 120.0)
            else "UP"
        )

        return TickNodeMetric(
            node_key=ep_key,
            node_type="endpoint",
            recorded_at=recorded_at,
            operational_state=op_state,
            latency_avg_ms=avg_lat,
            latency_p95_ms=p95_lat,
            jitter_ms=avg_jit,
            packet_loss_pct=avg_loss,
            gateway_rtt_ms=gw_rtt,
            gateway_loss_pct=gw_loss,
            dns_rtt_ms=dns_rtt,
            dns_rcode=dns_rcode,
            dns_resolver=dns_resolver_ip,
            internet_reachable=internet_ok,
            throughput_rx_kbps=rx_kbps,
            throughput_tx_kbps=tx_kbps,
            link_utilization_pct=round(max_link_util, 2),
            connection_failures=conn_failures,
            probe_details={
                "resolved_path_hops": primary_hops,
                "local_gateway_key": gw_key,
                "dns_node_key": dns_key,
            },
        )

    def _rollup_infrastructure_node(
        self,
        recorded_at: datetime,
        node_key: str,
        nd: _EffectiveNode,
        g_up: nx.Graph[str],
        eff_links: dict[str, _EffectiveLink],
    ) -> TickNodeMetric:
        if nd.state == "DOWN":
            return TickNodeMetric(
                node_key=node_key,
                node_type=nd.base.node_type,
                recorded_at=recorded_at,
                operational_state="DOWN",
                packet_loss_pct=100.0,
                internet_reachable=False,
                connection_failures=1,
                probe_details={"incident_links_up": 0},
            )

        incident = [
            lk
            for lk in eff_links.values()
            if node_key in (lk.base.source_node_key, lk.base.target_node_key)
        ]
        up_links = [lk for lk in incident if lk.state != "DOWN"]
        max_util = max((lk.utilization_pct for lk in up_links), default=0.0)
        total_load_mbps = sum(lk.active_load_mbps for lk in up_links)
        max_loss = max(
            [nd.effective_loss_pct] + [lk.effective_loss_pct for lk in up_links],
            default=nd.effective_loss_pct,
        )

        dns_rcode: str | None = None
        dns_rtt: float | None = None
        if nd.base.node_type == "dns_service":
            if nd.dns_mode_override is not None:
                if nd.dns_mode_override == "TIMEOUT":
                    dns_rcode = "TIMEOUT"
                    dns_rtt = None
                elif nd.dns_mode_override == "SLOW":
                    dns_rcode = "NOERROR"
                    dns_rtt = round(nd.effective_latency_ms + max(150.0, nd.dns_added_delay_ms), 2)
                else:
                    dns_rcode = nd.dns_mode_override
                    dns_rtt = round(nd.effective_latency_ms + nd.dns_added_delay_ms, 2)
            else:
                dns_rcode = nd.base.default_rcode
                dns_rtt = round(nd.effective_latency_ms, 2)

        op_state: SimLinkState = nd.state
        if max_util >= 85.0 or max_loss >= 5.0:
            op_state = "DEGRADED"

        return TickNodeMetric(
            node_key=node_key,
            node_type=nd.base.node_type,
            recorded_at=recorded_at,
            operational_state=op_state,
            latency_avg_ms=round(nd.effective_latency_ms, 2),
            latency_p95_ms=round(nd.effective_latency_ms + 1.645 * nd.effective_jitter_ms, 2),
            jitter_ms=round(nd.effective_jitter_ms, 2),
            packet_loss_pct=round(max_loss, 2),
            dns_rtt_ms=dns_rtt,
            dns_rcode=dns_rcode,
            dns_resolver=nd.base.ip_label if nd.base.node_type == "dns_service" else None,
            internet_reachable=node_key in g_up and len(up_links) > 0,
            throughput_rx_kbps=round(total_load_mbps * 500.0, 2),
            throughput_tx_kbps=round(total_load_mbps * 500.0, 2),
            link_utilization_pct=round(max_util, 2),
            connection_failures=1 if (dns_rcode not in {None, "NOERROR"}) else 0,
            probe_details={"incident_links_up": len(up_links)},
        )
