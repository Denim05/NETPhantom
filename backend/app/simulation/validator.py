"""Deterministic topology graph validation guardrails (SIM-010, NFR-007).

Enforces hard computational bounds (<= 50 nodes, <= 100 links), rejects structural defects
(duplicate keys, self-loops, dangling endpoint/DNS/server references), and emits non-blocking
advisories for isolated nodes or endpoints lacking a reachable DNS resolver or server.
"""

from __future__ import annotations

import networkx as nx

from app.simulation.models import (
    MAX_TOPOLOGY_LINKS,
    MAX_TOPOLOGY_NODES,
    TopologyGraphDTO,
    TopologyValidationIssue,
    TopologyValidationResult,
)


def validate_topology(topology: TopologyGraphDTO) -> TopologyValidationResult:
    """Validate structural integrity, hard bounds, and reachability advisories."""
    errors: list[TopologyValidationIssue] = []
    warnings: list[TopologyValidationIssue] = []

    node_count = len(topology.nodes)
    link_count = len(topology.links)

    if node_count == 0:
        errors.append(
            TopologyValidationIssue(
                code="TOPOLOGY_EMPTY",
                message="Topology must contain at least 1 virtual node.",
            )
        )
    if node_count > MAX_TOPOLOGY_NODES:
        errors.append(
            TopologyValidationIssue(
                code="NODE_LIMIT_EXCEEDED",
                message=(
                    f"Topology has {node_count} nodes, exceeding the hard cap of "
                    f"{MAX_TOPOLOGY_NODES} nodes."
                ),
            )
        )
    if link_count > MAX_TOPOLOGY_LINKS:
        errors.append(
            TopologyValidationIssue(
                code="LINK_LIMIT_EXCEEDED",
                message=(
                    f"Topology has {link_count} links, exceeding the hard cap of "
                    f"{MAX_TOPOLOGY_LINKS} links."
                ),
            )
        )

    node_map = {}
    for node in topology.nodes:
        if node.node_key in node_map:
            errors.append(
                TopologyValidationIssue(
                    code="DUPLICATE_NODE_KEY",
                    message=f"Duplicate node_key '{node.node_key}'.",
                    entity_key=node.node_key,
                )
            )
        else:
            node_map[node.node_key] = node

    seen_link_keys: set[str] = set()
    seen_pairs: set[tuple[str, str]] = set()
    graph: nx.Graph[str] = nx.Graph()
    for node_key in sorted(node_map.keys()):
        graph.add_node(node_key)

    for link in topology.links:
        if link.link_key in seen_link_keys:
            errors.append(
                TopologyValidationIssue(
                    code="DUPLICATE_LINK_KEY",
                    message=f"Duplicate link_key '{link.link_key}'.",
                    entity_key=link.link_key,
                )
            )
        seen_link_keys.add(link.link_key)

        if link.source_node_key == link.target_node_key:
            errors.append(
                TopologyValidationIssue(
                    code="SELF_LOOP_FORBIDDEN",
                    message=(
                        f"Link '{link.link_key}' cannot connect node "
                        f"'{link.source_node_key}' to itself."
                    ),
                    entity_key=link.link_key,
                )
            )
            continue

        missing_src = link.source_node_key not in node_map
        missing_dst = link.target_node_key not in node_map
        if missing_src:
            errors.append(
                TopologyValidationIssue(
                    code="INVALID_LINK_ENDPOINT",
                    message=(
                        f"Link '{link.link_key}' references unknown source_node_key "
                        f"'{link.source_node_key}'."
                    ),
                    entity_key=link.link_key,
                )
            )
        if missing_dst:
            errors.append(
                TopologyValidationIssue(
                    code="INVALID_LINK_ENDPOINT",
                    message=(
                        f"Link '{link.link_key}' references unknown target_node_key "
                        f"'{link.target_node_key}'."
                    ),
                    entity_key=link.link_key,
                )
            )
        if missing_src or missing_dst:
            continue

        pair = (
            min(link.source_node_key, link.target_node_key),
            max(link.source_node_key, link.target_node_key),
        )
        if pair in seen_pairs:
            errors.append(
                TopologyValidationIssue(
                    code="DUPLICATE_LINK_PAIR",
                    message=(
                        f"Duplicate link between '{pair[0]}' and '{pair[1]}' "
                        f"(link '{link.link_key}')."
                    ),
                    entity_key=link.link_key,
                )
            )
            continue
        seen_pairs.add(pair)
        graph.add_edge(link.source_node_key, link.target_node_key, link_key=link.link_key)

    # Validate endpoint DNS and target server references
    for node_key in sorted(node_map.keys()):
        node = node_map[node_key]
        if node.dns_node_key is not None:
            dns_target = node_map.get(node.dns_node_key)
            if dns_target is None:
                errors.append(
                    TopologyValidationIssue(
                        code="INVALID_DNS_REFERENCE",
                        message=(
                            f"Node '{node.node_key}' references unknown dns_node_key "
                            f"'{node.dns_node_key}'."
                        ),
                        entity_key=node.node_key,
                    )
                )
            elif dns_target.node_type != "dns_service":
                errors.append(
                    TopologyValidationIssue(
                        code="INVALID_DNS_NODE_TYPE",
                        message=(
                            f"Node '{node.node_key}' dns_node_key '{node.dns_node_key}' must "
                            f"have node_type='dns_service' (got '{dns_target.node_type}')."
                        ),
                        entity_key=node.node_key,
                    )
                )

        for srv_key in node.target_server_keys:
            srv_target = node_map.get(srv_key)
            if srv_target is None:
                errors.append(
                    TopologyValidationIssue(
                        code="INVALID_SERVER_REFERENCE",
                        message=(
                            f"Node '{node.node_key}' references unknown target_server_key "
                            f"'{srv_key}'."
                        ),
                        entity_key=node.node_key,
                    )
                )
            elif srv_target.node_type != "server":
                errors.append(
                    TopologyValidationIssue(
                        code="INVALID_SERVER_NODE_TYPE",
                        message=(
                            f"Node '{node.node_key}' target_server_key '{srv_key}' must "
                            f"have node_type='server' (got '{srv_target.node_type}')."
                        ),
                        entity_key=node.node_key,
                    )
                )

    # Non-blocking reachability advisories (only when graph structure has no hard errors)
    if not errors:
        dns_keys = [k for k, n in node_map.items() if n.node_type == "dns_service"]
        for node_key in sorted(node_map.keys()):
            node = node_map[node_key]
            if graph.degree(node_key) == 0:
                warnings.append(
                    TopologyValidationIssue(
                        code="ISOLATED_NODE",
                        message=f"Node '{node_key}' has no connected links.",
                        entity_key=node_key,
                    )
                )
            if node.node_type == "endpoint":
                effective_dns = node.dns_node_key or (sorted(dns_keys)[0] if dns_keys else None)
                if effective_dns is None:
                    warnings.append(
                        TopologyValidationIssue(
                            code="NO_DNS_SERVICE",
                            message=(
                                f"Endpoint '{node_key}' has no configured or available dns_service."
                            ),
                            entity_key=node_key,
                        )
                    )
                elif not nx.has_path(graph, node_key, effective_dns):
                    warnings.append(
                        TopologyValidationIssue(
                            code="DNS_UNREACHABLE",
                            message=(
                                f"Endpoint '{node_key}' has no path to DNS service "
                                f"'{effective_dns}'."
                            ),
                            entity_key=node_key,
                        )
                    )

    return TopologyValidationResult(
        is_valid=len(errors) == 0,
        node_count=node_count,
        link_count=link_count,
        errors=tuple(errors),
        warnings=tuple(warnings),
    )
