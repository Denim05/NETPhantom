"""PhantomAI Layer 2 — NetworkX Dependency & Blast-Radius Correlator (Milestone 6.2).

Implements `NP-P6-04` §2 & `ADR-026`:
- Strictly pure-Python + NetworkX (zero FastAPI, SQLAlchemy, Pandas, or FaultScenario).
- `SIMULATED_ENGINE`: Computes shortest paths over static `StaticTopologySnapshot` and ranks
  candidate nodes/links by Upstream Shared Centrality to isolate the suspected root entity
  and downstream blast radius without ever reading `fault_scenarios` (ADR-012).
- `REAL_AGENT`: Evaluates the canonical 4-hop local host diagnostic chain
  (`local_nic -> default_gateway -> {dns_resolver, upstream_wan} -> external_target`).
"""

from __future__ import annotations

from collections.abc import Sequence

import networkx as nx

from app.ai_engine.schemas import (
    BlastRadiusGraph,
    DetectionFinding,
    StaticTopologySnapshot,
    TelemetrySample,
)

DNS_ERROR_RCODES = frozenset({"TIMEOUT", "SERVFAIL", "NXDOMAIN", "REFUSED", "ERROR"})


def correlate_simulated_topology(
    *,
    topology: StaticTopologySnapshot,
    findings: Sequence[DetectionFinding],
    samples: Sequence[TelemetrySample],
) -> BlastRadiusGraph:
    """Compute upstream shared choke point & blast radius over a static simulated topology."""
    if not topology.nodes:
        return BlastRadiusGraph(
            suspected_root_entity="unknown",
            suspected_root_type="unknown",
            topology_consistency=0.0,
        )

    g: nx.Graph[str] = nx.Graph()
    nodes_by_key = {n.node_key: n for n in sorted(topology.nodes, key=lambda x: x.node_key)}
    for nk in sorted(nodes_by_key.keys()):
        g.add_node(nk)

    pair_to_link: dict[tuple[str, str], str] = {}
    for lk in sorted(topology.links, key=lambda x: x.link_key):
        if lk.source_node_key in nodes_by_key and lk.target_node_key in nodes_by_key:
            g.add_edge(lk.source_node_key, lk.target_node_key, link_key=lk.link_key)
            pair_to_link[
                (
                    min(lk.source_node_key, lk.target_node_key),
                    max(lk.source_node_key, lk.target_node_key),
                )
            ] = lk.link_key

    anomalous_nodes = {f.device_id for f in findings if f.device_id in nodes_by_key}
    # Also include nodes observed DOWN or with hard DNS errors in recent samples
    dns_failed_nodes: set[str] = set()
    down_nodes: set[str] = set()
    high_util_nodes: set[str] = set()
    for s in samples:
        if s.device_id not in nodes_by_key:
            continue
        if s.operational_state == "DOWN":
            down_nodes.add(s.device_id)
            anomalous_nodes.add(s.device_id)
        if s.dns_rcode is not None and s.dns_rcode.upper() in DNS_ERROR_RCODES:
            dns_failed_nodes.add(s.device_id)
            anomalous_nodes.add(s.device_id)
        if s.link_utilization_pct is not None and s.link_utilization_pct >= 85.0:
            high_util_nodes.add(s.device_id)

    if not anomalous_nodes:
        return BlastRadiusGraph(
            suspected_root_entity="none",
            suspected_root_type="unknown",
            topology_consistency=0.0,
        )

    all_dns = [k for k, n in nodes_by_key.items() if n.node_type == "dns_service"]
    all_srvs = [k for k, n in nodes_by_key.items() if n.node_type == "server"]

    # Direct infrastructure fault check: if a non-endpoint (router/dns/server) is explicitly DOWN
    # or has the highest direct anomaly severity, track its centrality alongside endpoint flows.
    anom_flows: list[list[str]] = []
    healthy_flows: list[list[str]] = []
    for nk, node in sorted(nodes_by_key.items()):
        if node.node_type != "endpoint":
            continue
        targets: list[str] = []
        dns_target = node.dns_node_key or (all_dns[0] if all_dns else None)
        if dns_target and dns_target in nodes_by_key:
            targets.append(dns_target)
        srv_targets = node.target_server_keys if node.target_server_keys else all_srvs
        for st in srv_targets:
            if st in nodes_by_key and st not in targets:
                targets.append(st)

        is_anom_ep = nk in anomalous_nodes
        for tgt in targets:
            try:
                path = nx.shortest_path(g, source=nk, target=tgt)
            except nx.NetworkXNoPath:
                continue
            if is_anom_ep:
                anom_flows.append(path)
            else:
                healthy_flows.append(path)

    # Compute Upstream Shared Centrality for nodes and links (NP-P6-04 §2)
    node_scores: dict[str, float] = {}
    link_scores: dict[str, float] = {}
    n_anom = max(1, len(anom_flows))
    n_healthy = max(1, len(healthy_flows))

    for nk, node in sorted(nodes_by_key.items()):
        anom_hits = sum(1 for p in anom_flows if nk in p)
        healthy_hits = sum(1 for p in healthy_flows if nk in p)
        base_score = (anom_hits / n_anom) - 0.5 * (healthy_hits / n_healthy)
        # Boost infrastructure nodes showing direct observable symptoms
        if nk in down_nodes and node.node_type != "endpoint":
            base_score += 0.65
        elif node.node_type == "dns_service" and dns_failed_nodes:
            base_score += 0.55
        elif nk in high_util_nodes and node.node_type == "router":
            base_score += 0.30
        elif nk in anomalous_nodes and node.node_type != "endpoint":
            base_score += 0.25
        elif nk in anomalous_nodes and len(anomalous_nodes) == 1:
            base_score += 0.20
        node_scores[nk] = round(base_score, 4)

    for (u, v), lk_key in sorted(pair_to_link.items()):
        anom_hits = sum(
            1
            for p in anom_flows
            if any((min(p[i], p[i + 1]), max(p[i], p[i + 1])) == (u, v) for i in range(len(p) - 1))
        )
        healthy_hits = sum(
            1
            for p in healthy_flows
            if any((min(p[i], p[i + 1]), max(p[i], p[i + 1])) == (u, v) for i in range(len(p) - 1))
        )
        lscore = (anom_hits / n_anom) - 0.5 * (healthy_hits / n_healthy)
        if u in high_util_nodes and v in high_util_nodes:
            lscore += 0.35
        link_scores[lk_key] = round(lscore, 4)

    best_node = max(node_scores, key=lambda k: (node_scores[k], k))
    best_node_score = node_scores[best_node]
    best_link = max(link_scores, key=lambda k: (link_scores[k], k)) if link_scores else None
    best_link_score = link_scores[best_link] if best_link is not None else -1.0

    # Prefer link root only when link score strictly exceeds node score and no node is DOWN
    if (
        best_link is not None
        and best_link_score > best_node_score + 0.05
        and not down_nodes
        and not dns_failed_nodes
    ):
        root_entity = best_link
        root_type: str = "link"
        affected_links = [best_link]
        explained = {
            p[0]
            for p in anom_flows
            if any(
                pair_to_link.get((min(p[i], p[i + 1]), max(p[i], p[i + 1]))) == best_link
                for i in range(len(p) - 1)
            )
        }
    else:
        root_entity = best_node
        root_type = "node"
        affected_links = sorted(
            {lk_key for (u, v), lk_key in pair_to_link.items() if root_entity in (u, v)}
        )
        explained = {p[0] for p in anom_flows if root_entity in p}
        if root_entity in anomalous_nodes:
            explained.add(root_entity)

    affected_nodes = sorted(anomalous_nodes | explained)
    anomalous_endpoints = {k for k in anomalous_nodes if nodes_by_key[k].node_type == "endpoint"}
    denom = max(1, len(anomalous_endpoints) if anomalous_endpoints else len(anomalous_nodes))
    consistency = round(min(1.0, len(explained) / denom), 3)

    path_summary = [" -> ".join(p) for p in sorted(anom_flows, key=lambda x: (len(x), x))[:6]]
    return BlastRadiusGraph(
        suspected_root_entity=root_entity,
        suspected_root_type="link" if root_type == "link" else "node",
        affected_node_keys=affected_nodes,
        affected_link_ids=affected_links,
        path_summary=path_summary,
        topology_consistency=consistency,
    )


def correlate_real_host_chain(
    *,
    findings: Sequence[DetectionFinding],
    samples: Sequence[TelemetrySample],
) -> BlastRadiusGraph:
    """Evaluate canonical 4-hop REAL_AGENT dependency chain in NetworkX (NP-P6-04 §2B)."""
    chain: nx.DiGraph[str] = nx.DiGraph()
    chain.add_edges_from(
        [
            ("local_nic", "default_gateway"),
            ("default_gateway", "dns_resolver"),
            ("default_gateway", "upstream_wan"),
            ("upstream_wan", "external_target"),
        ]
    )

    device_ids = sorted({s.device_id for s in samples} | {f.device_id for f in findings})
    if not samples and not findings:
        return BlastRadiusGraph(
            suspected_root_entity="unknown",
            suspected_root_type="unknown",
            topology_consistency=0.0,
        )

    gw_bad = any(
        (s.gateway_loss_pct is not None and s.gateway_loss_pct >= 10.0)
        or (s.gateway_rtt_ms is not None and s.gateway_rtt_ms >= 50.0)
        for s in samples
    ) or any(f.anomaly_type in {"GATEWAY_UNREACHABLE", "GATEWAY_LOSS_ANOMALY"} for f in findings)

    dns_bad = any(
        (s.dns_rcode is not None and s.dns_rcode.upper() in DNS_ERROR_RCODES)
        or (s.dns_rtt_ms is not None and s.dns_rtt_ms >= 300.0)
        for s in samples
    ) or any(f.anomaly_type in {"DNS_FAILURE_SIGNAL", "DNS_LATENCY_ANOMALY"} for f in findings)

    wan_down = any(s.internet_reachable is False for s in samples) or any(
        f.anomaly_type == "TOTAL_CONNECTIVITY_LOSS" for f in findings
    )

    host_exhausted = any(f.anomaly_type == "HOST_RESOURCE_EXHAUSTION" for f in findings)

    if host_exhausted and not gw_bad and not wan_down:
        root_hop = "local_nic"
        consistency = 0.85
    elif gw_bad:
        root_hop = "default_gateway"
        consistency = 0.92
    elif dns_bad and not wan_down:
        root_hop = "dns_resolver"
        consistency = 0.90
    elif wan_down:
        root_hop = "upstream_wan"
        consistency = 0.88
    else:
        root_hop = "external_target"
        consistency = 0.72 if findings else 0.0

    downstream = sorted(nx.descendants(chain, root_hop) | {root_hop})
    path_summary = [f"{' -> '.join(downstream)}"]
    return BlastRadiusGraph(
        suspected_root_entity=root_hop,
        suspected_root_type="hop",
        affected_node_keys=device_ids,
        affected_link_ids=[],
        path_summary=path_summary,
        topology_consistency=consistency,
    )
