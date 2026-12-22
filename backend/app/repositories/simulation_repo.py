"""PostgreSQL persistence repository for PhantomSim topologies, sessions, devices & metrics.

Enforces strict SIMULATED_ENGINE provenance across all persisted records and maintains the
1:1 `devices.simulation_node_id` invariant without duplicating devices on save or clone.
NEVER imports or queries `FaultScenario` (isolated strictly in `fault_truth_repo.py`).
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.device import Device
from app.models.enums import DataSourceType, DeviceType, LinkState, SessionStatus
from app.models.simulation import SimulatedNetwork, SimulationLink, SimulationNode
from app.models.telemetry import MonitoringSession, NetworkMetric
from app.simulation.models import (
    TickTelemetryFrame,
    TopologyGraphDTO,
    TopologyLinkDTO,
    TopologyNodeDTO,
)
from app.simulation.presets import list_curated_presets


def _node_config_payload(node: TopologyNodeDTO) -> dict[str, Any]:
    """Pack role-specific simulation parameters alongside user config inside JSONB."""
    merged = dict(node.config)
    merged["dns_node_key"] = node.dns_node_key
    merged["target_server_keys"] = list(node.target_server_keys)
    merged["traffic_demand_mbps"] = node.traffic_demand_mbps
    merged["is_gateway"] = node.is_gateway
    merged["default_rcode"] = node.default_rcode
    return merged


def _node_from_orm(row: SimulationNode) -> TopologyNodeDTO:
    raw_cfg = dict(row.config or {})
    dns_node_key = raw_cfg.pop("dns_node_key", None)
    raw_targets = raw_cfg.pop("target_server_keys", [])
    target_server_keys = tuple(str(k) for k in raw_targets) if isinstance(raw_targets, list) else ()
    traffic_demand = float(raw_cfg.pop("traffic_demand_mbps", 15.0))
    is_gateway = bool(raw_cfg.pop("is_gateway", False))
    default_rcode = str(raw_cfg.pop("default_rcode", "NOERROR"))
    return TopologyNodeDTO(
        node_key=row.node_key,
        label=row.label,
        node_type=row.node_type.value,  # type: ignore[arg-type]
        ip_label=row.ip_label,
        pos_x=row.pos_x,
        pos_y=row.pos_y,
        base_latency_ms=row.base_latency_ms,
        capacity_mbps=row.capacity_mbps,
        dns_node_key=str(dns_node_key) if dns_node_key is not None else None,
        target_server_keys=target_server_keys,
        traffic_demand_mbps=traffic_demand,
        is_gateway=is_gateway,
        default_rcode=default_rcode,
        config=raw_cfg,
    )


def _link_from_orm(row: SimulationLink, id_to_key: dict[UUID, str]) -> TopologyLinkDTO:
    src_key = id_to_key[row.source_node_id]
    dst_key = id_to_key[row.target_node_id]
    return TopologyLinkDTO(
        link_key=f"lk-{src_key}-{dst_key}"[:64],
        source_node_key=src_key,
        target_node_key=dst_key,
        bandwidth_mbps=row.bandwidth_mbps,
        base_latency_ms=row.base_latency_ms,
        base_jitter_ms=row.base_jitter_ms,
        base_packet_loss_pct=row.base_packet_loss_pct,
        initial_state=row.initial_state.value,
    )


class SimulationRepository:
    """Atomic persistence for simulated networks, nodes, links, devices, sessions, and metrics."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def ensure_presets_seeded(self) -> int:
        """Idempotently seed the 5 curated benchmark presets into PostgreSQL."""
        existing_keys = set(
            (
                await self._session.execute(
                    select(SimulatedNetwork.preset_key).where(
                        SimulatedNetwork.is_preset.is_(True),
                        SimulatedNetwork.preset_key.is_not(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        created = 0
        for preset in list_curated_presets():
            if preset.preset_key in existing_keys:
                continue
            await self.create_network(
                owner_user_id=None,
                topology=preset.topology,
                is_preset=True,
                preset_key=preset.preset_key,
                canvas_viewport={},
            )
            created += 1
        return created

    async def create_network(
        self,
        *,
        owner_user_id: UUID | None,
        topology: TopologyGraphDTO,
        is_preset: bool = False,
        preset_key: str | None = None,
        canvas_viewport: dict[str, Any] | None = None,
    ) -> tuple[SimulatedNetwork, list[SimulationNode], list[SimulationLink]]:
        net = SimulatedNetwork(
            owner_user_id=owner_user_id,
            name=topology.name.strip(),
            description=topology.description.strip(),
            is_preset=is_preset,
            preset_key=preset_key,
            schema_version=topology.schema_version,
            default_seed=topology.default_seed,
            canvas_viewport=dict(canvas_viewport or {}),
        )
        self._session.add(net)
        await self._session.flush()

        nodes, links = await self._sync_nodes_links_and_devices(net.id, topology)
        return net, nodes, links

    async def _sync_nodes_links_and_devices(
        self,
        network_id: UUID,
        topology: TopologyGraphDTO,
    ) -> tuple[list[SimulationNode], list[SimulationLink]]:
        """Atomically reconcile nodes, links, and 1:1 SIMULATED_ENGINE devices without dupes."""
        existing_nodes = list(
            (
                await self._session.execute(
                    select(SimulationNode).where(SimulationNode.network_id == network_id)
                )
            )
            .scalars()
            .all()
        )
        existing_by_key = {n.node_key: n for n in existing_nodes}
        incoming_keys = {n.node_key for n in topology.nodes}

        # Delete existing links first so node removals never violate FKs
        await self._session.execute(
            delete(SimulationLink).where(SimulationLink.network_id == network_id)
        )
        await self._session.flush()

        # Remove deleted nodes (CASCADE removes their 1:1 Device rows cleanly)
        for old_key, old_node in existing_by_key.items():
            if old_key not in incoming_keys:
                await self._session.delete(old_node)
        await self._session.flush()

        key_to_node: dict[str, SimulationNode] = {}
        for dto in sorted(topology.nodes, key=lambda x: x.node_key):
            cfg_payload = _node_config_payload(dto)
            node_row = existing_by_key.get(dto.node_key)
            if node_row is not None:
                node_row.label = dto.label
                node_row.node_type = DeviceType(dto.node_type)
                node_row.ip_label = dto.ip_label
                node_row.pos_x = dto.pos_x
                node_row.pos_y = dto.pos_y
                node_row.base_latency_ms = dto.base_latency_ms
                node_row.capacity_mbps = dto.capacity_mbps
                node_row.config = cfg_payload
            else:
                node_row = SimulationNode(
                    network_id=network_id,
                    node_key=dto.node_key,
                    label=dto.label,
                    node_type=DeviceType(dto.node_type),
                    ip_label=dto.ip_label,
                    pos_x=dto.pos_x,
                    pos_y=dto.pos_y,
                    base_latency_ms=dto.base_latency_ms,
                    capacity_mbps=dto.capacity_mbps,
                    config=cfg_payload,
                )
                self._session.add(node_row)
            key_to_node[dto.node_key] = node_row
        await self._session.flush()

        # Synchronize 1:1 SIMULATED_ENGINE Device records (never creates duplicates)
        node_ids = [n.id for n in key_to_node.values()]
        existing_devices = {
            d.simulation_node_id: d
            for d in (
                await self._session.execute(
                    select(Device).where(
                        Device.source_type == DataSourceType.SIMULATED_ENGINE,
                        Device.simulation_node_id.in_(node_ids),
                    )
                )
            )
            .scalars()
            .all()
            if d.simulation_node_id is not None
        }
        for node_row in key_to_node.values():
            dev = existing_devices.get(node_row.id)
            if dev is not None:
                dev.name = node_row.label
                dev.device_type = node_row.node_type
                dev.primary_ip = node_row.ip_label
                dev.device_metadata = {
                    "network_id": str(network_id),
                    "node_key": node_row.node_key,
                    "hardware_profile": node_row.config.get("hardware_profile"),
                }
            else:
                self._session.add(
                    Device(
                        source_type=DataSourceType.SIMULATED_ENGINE,
                        agent_registration_id=None,
                        simulation_node_id=node_row.id,
                        name=node_row.label,
                        device_type=node_row.node_type,
                        primary_ip=node_row.ip_label,
                        os_platform="PhantomSim Virtual",
                        device_metadata={
                            "network_id": str(network_id),
                            "node_key": node_row.node_key,
                            "hardware_profile": node_row.config.get("hardware_profile"),
                        },
                        status="ONLINE",
                    )
                )
        await self._session.flush()

        # Insert links using deterministic endpoint ordering
        link_rows: list[SimulationLink] = []
        for l_dto in sorted(topology.links, key=lambda x: x.link_key):
            src_node = key_to_node[l_dto.source_node_key]
            dst_node = key_to_node[l_dto.target_node_key]
            row = SimulationLink(
                network_id=network_id,
                source_node_id=src_node.id,
                target_node_id=dst_node.id,
                bandwidth_mbps=l_dto.bandwidth_mbps,
                base_latency_ms=l_dto.base_latency_ms,
                base_jitter_ms=l_dto.base_jitter_ms,
                base_packet_loss_pct=l_dto.base_packet_loss_pct,
                initial_state=LinkState(l_dto.initial_state),
            )
            self._session.add(row)
            link_rows.append(row)
        await self._session.flush()

        ordered_nodes = [key_to_node[k] for k in sorted(key_to_node.keys())]
        return ordered_nodes, link_rows

    async def get_network(self, network_id: UUID) -> SimulatedNetwork | None:
        res = await self._session.execute(
            select(SimulatedNetwork).where(SimulatedNetwork.id == network_id)
        )
        return res.scalar_one_or_none()

    async def get_network_elements(
        self, network_id: UUID
    ) -> tuple[list[SimulationNode], list[SimulationLink]]:
        nodes = list(
            (
                await self._session.execute(
                    select(SimulationNode)
                    .where(SimulationNode.network_id == network_id)
                    .order_by(SimulationNode.node_key.asc())
                )
            )
            .scalars()
            .all()
        )
        links = list(
            (
                await self._session.execute(
                    select(SimulationLink)
                    .where(SimulationLink.network_id == network_id)
                    .order_by(SimulationLink.id.asc())
                )
            )
            .scalars()
            .all()
        )
        return nodes, links

    async def load_topology_dto(
        self, network: SimulatedNetwork
    ) -> tuple[TopologyGraphDTO, list[SimulationNode], list[SimulationLink]]:
        nodes, links = await self.get_network_elements(network.id)
        id_to_key = {n.id: n.node_key for n in nodes}
        node_dtos = tuple(_node_from_orm(n) for n in nodes)
        link_dtos = tuple(_link_from_orm(lk, id_to_key) for lk in links)
        topo = TopologyGraphDTO(
            schema_version=network.schema_version,
            name=network.name,
            description=network.description,
            default_seed=network.default_seed,
            nodes=node_dtos,
            links=link_dtos,
        )
        return topo, nodes, links

    async def list_networks(
        self,
        *,
        owner_user_id: UUID | None,
        is_admin: bool,
        demo_subject_id: str | None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[SimulatedNetwork, int, int]], int]:
        all_nets = list(
            (
                await self._session.execute(
                    select(SimulatedNetwork).order_by(
                        SimulatedNetwork.is_preset.desc(),
                        SimulatedNetwork.created_at.desc(),
                    )
                )
            )
            .scalars()
            .all()
        )
        visible: list[SimulatedNetwork] = []
        for net in all_nets:
            if net.is_preset or is_admin:
                visible.append(net)
            elif demo_subject_id is not None:
                if (net.canvas_viewport or {}).get("_demo_owner") == demo_subject_id:
                    visible.append(net)
            elif owner_user_id is not None and net.owner_user_id == owner_user_id:
                visible.append(net)

        total = len(visible)
        sliced = visible[offset : offset + limit]
        if not sliced:
            return [], total

        net_ids = [n.id for n in sliced]
        node_counts = dict(
            (
                await self._session.execute(
                    select(SimulationNode.network_id, func.count(SimulationNode.id))
                    .where(SimulationNode.network_id.in_(net_ids))
                    .group_by(SimulationNode.network_id)
                )
            ).all()
        )
        link_counts = dict(
            (
                await self._session.execute(
                    select(SimulationLink.network_id, func.count(SimulationLink.id))
                    .where(SimulationLink.network_id.in_(net_ids))
                    .group_by(SimulationLink.network_id)
                )
            ).all()
        )
        return [
            (n, int(node_counts.get(n.id, 0)), int(link_counts.get(n.id, 0))) for n in sliced
        ], total

    async def update_network(
        self,
        network: SimulatedNetwork,
        *,
        topology: TopologyGraphDTO,
        canvas_viewport: dict[str, Any] | None = None,
    ) -> tuple[SimulatedNetwork, list[SimulationNode], list[SimulationLink]]:
        network.name = topology.name.strip()
        network.description = topology.description.strip()
        network.default_seed = topology.default_seed
        if canvas_viewport is not None:
            preserved_demo = (network.canvas_viewport or {}).get("_demo_owner")
            merged_vp = dict(canvas_viewport)
            if preserved_demo is not None:
                merged_vp["_demo_owner"] = preserved_demo
            network.canvas_viewport = merged_vp
        await self._session.flush()
        nodes, links = await self._sync_nodes_links_and_devices(network.id, topology)
        return network, nodes, links

    async def delete_network(self, network: SimulatedNetwork) -> None:
        await self._session.delete(network)
        await self._session.flush()

    async def get_device_ids_by_node_key(self, network_id: UUID) -> dict[str, UUID]:
        rows = (
            await self._session.execute(
                select(SimulationNode.node_key, Device.id)
                .join(Device, Device.simulation_node_id == SimulationNode.id)
                .where(
                    SimulationNode.network_id == network_id,
                    Device.source_type == DataSourceType.SIMULATED_ENGINE,
                )
            )
        ).all()
        return {str(row[0]): row[1] for row in rows}

    async def create_session(
        self,
        *,
        network_id: UUID,
        created_by_user_id: UUID | None,
        is_demo_sandbox: bool,
        prng_seed: int,
        tick_interval_ms: int,
        speed_multiplier: float,
        initial_status: SessionStatus = SessionStatus.RUNNING,
    ) -> MonitoringSession:
        now = datetime.now(UTC)
        sess = MonitoringSession(
            source_type=DataSourceType.SIMULATED_ENGINE,
            agent_registration_id=None,
            simulated_network_id=network_id,
            created_by_user_id=created_by_user_id,
            is_demo_sandbox=is_demo_sandbox,
            prng_seed=prng_seed,
            tick_interval_ms=tick_interval_ms,
            speed_multiplier=speed_multiplier,
            current_tick=0,
            status=initial_status,
            started_at=now,
            last_activity_at=now,
        )
        self._session.add(sess)
        await self._session.flush()
        return sess

    async def get_session(self, session_id: UUID) -> MonitoringSession | None:
        res = await self._session.execute(
            select(MonitoringSession).where(
                MonitoringSession.id == session_id,
                MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE,
            )
        )
        return res.scalar_one_or_none()

    async def list_sessions(
        self,
        *,
        owner_user_id: UUID | None,
        is_admin: bool,
        is_demo: bool,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[MonitoringSession], int]:
        stmt = select(MonitoringSession).where(
            MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE
        )
        if not is_admin:
            if is_demo:
                stmt = stmt.where(MonitoringSession.is_demo_sandbox.is_(True))
            else:
                stmt = stmt.where(
                    MonitoringSession.is_demo_sandbox.is_(False),
                    MonitoringSession.created_by_user_id == owner_user_id,
                )
        total = int(
            (
                await self._session.execute(select(func.count()).select_from(stmt.subquery()))
            ).scalar_one()
        )
        rows = list(
            (
                await self._session.execute(
                    stmt.order_by(MonitoringSession.started_at.desc()).offset(offset).limit(limit)
                )
            )
            .scalars()
            .all()
        )
        return rows, total

    async def persist_tick_frame(
        self,
        *,
        sim_session: MonitoringSession,
        device_id_by_node_key: dict[str, UUID],
        frame: TickTelemetryFrame,
    ) -> int:
        """Persist observable SIMULATED_ENGINE metrics for one tick (zero fault labels)."""
        now = datetime.now(UTC)
        inserted = 0
        for nm in frame.node_metrics:
            device_id = device_id_by_node_key.get(nm.node_key)
            if device_id is None:
                continue
            self._session.add(
                NetworkMetric(
                    source_type=DataSourceType.SIMULATED_ENGINE,
                    session_id=sim_session.id,
                    device_id=device_id,
                    batch_id=None,
                    sequence_no=frame.tick,
                    recorded_at=nm.recorded_at,
                    latency_avg_ms=nm.latency_avg_ms,
                    latency_p95_ms=nm.latency_p95_ms,
                    jitter_ms=nm.jitter_ms,
                    packet_loss_pct=nm.packet_loss_pct,
                    gateway_rtt_ms=nm.gateway_rtt_ms,
                    gateway_loss_pct=nm.gateway_loss_pct,
                    dns_rtt_ms=nm.dns_rtt_ms,
                    dns_rcode=nm.dns_rcode,
                    dns_resolver=nm.dns_resolver,
                    internet_reachable=nm.internet_reachable,
                    throughput_rx_kbps=nm.throughput_rx_kbps,
                    throughput_tx_kbps=nm.throughput_tx_kbps,
                    interface_errors=nm.interface_errors,
                    link_utilization_pct=nm.link_utilization_pct,
                    connection_failures=nm.connection_failures,
                    probe_details=dict(nm.probe_details),
                )
            )
            inserted += 1

        # Update virtual device status & last_seen_at
        dev_ids = list(device_id_by_node_key.values())
        if dev_ids:
            devs = list(
                (
                    await self._session.execute(
                        select(Device).where(
                            Device.id.in_(dev_ids),
                            Device.source_type == DataSourceType.SIMULATED_ENGINE,
                        )
                    )
                )
                .scalars()
                .all()
            )
            state_by_dev = {
                device_id_by_node_key[nm.node_key]: nm.operational_state
                for nm in frame.node_metrics
                if nm.node_key in device_id_by_node_key
            }
            for dev in devs:
                st = state_by_dev.get(dev.id)
                if st is not None:
                    dev.status = "ONLINE" if st == "UP" else st
                    dev.last_seen_at = now

        sim_session.current_tick = frame.tick
        sim_session.last_activity_at = now
        await self._session.flush()
        return inserted

    async def clear_session_metrics(self, session_id: UUID) -> int:
        res = await self._session.execute(
            delete(NetworkMetric).where(
                NetworkMetric.session_id == session_id,
                NetworkMetric.source_type == DataSourceType.SIMULATED_ENGINE,
            )
        )
        await self._session.flush()
        return int(getattr(res, "rowcount", 0) or 0)

    async def list_session_metrics(
        self,
        *,
        session_id: UUID,
        device_id: UUID | None = None,
        limit: int = 120,
        offset: int = 0,
    ) -> tuple[list[tuple[NetworkMetric, str]], int]:
        base_stmt = (
            select(NetworkMetric, SimulationNode.node_key)
            .join(Device, Device.id == NetworkMetric.device_id)
            .join(SimulationNode, SimulationNode.id == Device.simulation_node_id)
            .where(
                NetworkMetric.session_id == session_id,
                NetworkMetric.source_type == DataSourceType.SIMULATED_ENGINE,
            )
        )
        if device_id is not None:
            base_stmt = base_stmt.where(NetworkMetric.device_id == device_id)

        total = int(
            (
                await self._session.execute(select(func.count()).select_from(base_stmt.subquery()))
            ).scalar_one()
        )
        rows = (
            await self._session.execute(
                base_stmt.order_by(NetworkMetric.sequence_no.desc(), NetworkMetric.id.desc())
                .offset(offset)
                .limit(limit)
            )
        ).all()
        return [(row[0], str(row[1])) for row in reversed(rows)], total
