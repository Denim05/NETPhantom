"""Overview telemetry summary service with strictly separated Real & Simulated blocks.

Never fabricates live measurements (FR-002, DEC-006).
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AuthorizationError, NotFoundError
from app.core.rbac import ActorPrincipal
from app.models.agent import AgentRegistration
from app.models.device import Device
from app.models.diagnostic import Incident
from app.models.enums import (
    AgentStatus,
    DataSourceType,
    SessionStatus,
    WorkflowStatus,
)
from app.models.simulation import SimulatedNetwork, SimulationNode
from app.models.telemetry import MonitoringSession, NetworkMetric
from app.schemas.telemetry import (
    OverviewTelemetryResponse,
    RealOverviewBlock,
    SimulatedOverviewBlock,
    TelemetrySeriesPoint,
    TelemetrySeriesResponse,
    TelemetryWindow,
)

_WINDOW_DELTAS: dict[TelemetryWindow, timedelta] = {
    "15m": timedelta(minutes=15),
    "1h": timedelta(hours=1),
    "6h": timedelta(hours=6),
    "24h": timedelta(hours=24),
    "7d": timedelta(days=7),
}


class TelemetryService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def _build_real_overview(self, principal: ActorPrincipal) -> RealOverviewBlock:
        if principal.is_demo:
            return RealOverviewBlock(
                status="LOCKED_IN_DEMO_SANDBOX",
                notice=(
                    "Real local agent controls and telemetry are locked in Demo Sandbox Mode. "
                    "Simulated metrics are never presented as real local measurements."
                ),
            )

        agent_stmt = select(AgentRegistration).where(
            AgentRegistration.status != AgentStatus.REVOKED
        )
        if not principal.is_admin and principal.user_id is not None:
            agent_stmt = agent_stmt.where(AgentRegistration.owner_user_id == principal.user_id)
        agents = list((await self._session.execute(agent_stmt)).scalars().all())

        if not agents:
            return RealOverviewBlock(
                status="NO_ACTIVE_AGENT",
                notice=(
                    "No local Windows monitoring agent enrolled. Enroll an agent in Device Center "
                    "to stream authentic telemetry."
                ),
                online_agents=0,
                total_agents=0,
                active_incidents=0,
            )

        online_agents = [a for a in agents if a.status == AgentStatus.ONLINE]
        agent_ids = [a.id for a in agents]

        real_session_ids = list(
            (
                await self._session.execute(
                    select(MonitoringSession.id).where(
                        MonitoringSession.source_type == DataSourceType.REAL_AGENT,
                        MonitoringSession.agent_registration_id.in_(agent_ids),
                    )
                )
            )
            .scalars()
            .all()
        )

        active_incidents = 0
        avg_lat: float | None = None
        avg_loss: float | None = None
        avg_jitter: float | None = None
        last_updated: datetime | None = None

        if real_session_ids:
            active_incidents = int(
                (
                    await self._session.execute(
                        select(func.count(Incident.id)).where(
                            Incident.source_type == DataSourceType.REAL_AGENT,
                            Incident.session_id.in_(real_session_ids),
                            Incident.status.in_(
                                [WorkflowStatus.OPEN, WorkflowStatus.INVESTIGATING]
                            ),
                        )
                    )
                ).scalar_one()
            )
            agg = (
                await self._session.execute(
                    select(
                        func.avg(NetworkMetric.latency_avg_ms),
                        func.avg(NetworkMetric.packet_loss_pct),
                        func.avg(NetworkMetric.jitter_ms),
                        func.max(NetworkMetric.recorded_at),
                    ).where(
                        NetworkMetric.source_type == DataSourceType.REAL_AGENT,
                        NetworkMetric.session_id.in_(real_session_ids),
                    )
                )
            ).one()
            avg_lat = round(float(agg[0]), 2) if agg[0] is not None else None
            avg_loss = round(float(agg[1]), 2) if agg[1] is not None else None
            avg_jitter = round(float(agg[2]), 2) if agg[2] is not None else None
            last_updated = agg[3]

        if not online_agents:
            return RealOverviewBlock(
                status="OFFLINE",
                notice=(
                    "No enrolled local agent is currently online. Live metrics remain frozen "
                    "with zero fabricated values until a real heartbeat resumes."
                ),
                online_agents=0,
                total_agents=len(agents),
                active_incidents=active_incidents,
                avg_latency_ms=avg_lat,
                packet_loss_pct=avg_loss,
                jitter_ms=avg_jitter,
                last_updated_at=last_updated,
            )

        return RealOverviewBlock(
            status="DEGRADED" if active_incidents > 0 else "ONLINE",
            notice=(
                f"{len(online_agents)} of {len(agents)} local agent(s) streaming authentic data."
            ),
            online_agents=len(online_agents),
            total_agents=len(agents),
            active_incidents=active_incidents,
            avg_latency_ms=avg_lat,
            packet_loss_pct=avg_loss,
            jitter_ms=avg_jitter,
            last_updated_at=last_updated,
        )

    async def _build_simulated_overview(
        self, principal: ActorPrincipal
    ) -> SimulatedOverviewBlock:
        # P55-F01: Strictly scope simulated sessions by authenticated principal (no leakage)
        sess_stmt = select(MonitoringSession).where(
            MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE,
            MonitoringSession.status.in_([SessionStatus.RUNNING, SessionStatus.PAUSED]),
        )
        if principal.is_demo:
            sess_stmt = sess_stmt.where(MonitoringSession.is_demo_sandbox.is_(True))
        elif not principal.is_admin:
            sess_stmt = sess_stmt.where(
                MonitoringSession.is_demo_sandbox.is_(False),
                MonitoringSession.created_by_user_id == principal.user_id,
            )

        running_sessions = list((await self._session.execute(sess_stmt)).scalars().all())

        # Scope virtual_nodes to networks visible to this principal (presets + actor-owned custom)
        all_nets = list((await self._session.execute(select(SimulatedNetwork))).scalars().all())
        visible_net_ids: list[UUID] = []
        for net in all_nets:
            if net.is_preset or principal.is_admin:
                visible_net_ids.append(net.id)
            elif principal.is_demo:
                if (net.canvas_viewport or {}).get("_demo_owner") == principal.subject_id:
                    visible_net_ids.append(net.id)
            elif principal.user_id is not None and net.owner_user_id == principal.user_id:
                visible_net_ids.append(net.id)

        if visible_net_ids:
            virtual_nodes = int(
                (
                    await self._session.execute(
                        select(func.count(Device.id))
                        .join(SimulationNode, SimulationNode.id == Device.simulation_node_id)
                        .where(
                            Device.source_type == DataSourceType.SIMULATED_ENGINE,
                            SimulationNode.network_id.in_(visible_net_ids),
                        )
                    )
                ).scalar_one()
            )
        else:
            virtual_nodes = 0

        all_actor_sess_stmt = select(MonitoringSession.id).where(
            MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE
        )
        if principal.is_demo:
            all_actor_sess_stmt = all_actor_sess_stmt.where(
                MonitoringSession.is_demo_sandbox.is_(True)
            )
        elif not principal.is_admin:
            all_actor_sess_stmt = all_actor_sess_stmt.where(
                MonitoringSession.is_demo_sandbox.is_(False),
                MonitoringSession.created_by_user_id == principal.user_id,
            )
        actor_session_ids = list((await self._session.execute(all_actor_sess_stmt)).scalars().all())

        if actor_session_ids:
            active_incidents = int(
                (
                    await self._session.execute(
                        select(func.count(Incident.id)).where(
                            Incident.source_type == DataSourceType.SIMULATED_ENGINE,
                            Incident.session_id.in_(actor_session_ids),
                            Incident.status.in_(
                                [WorkflowStatus.OPEN, WorkflowStatus.INVESTIGATING]
                            ),
                        )
                    )
                ).scalar_one()
            )
        else:
            active_incidents = 0

        if not running_sessions:
            return SimulatedOverviewBlock(
                status="NO_ACTIVE_SIMULATION",
                notice=(
                    "No virtual simulation currently running. Launch a curated preset in "
                    "PhantomSim to test fault propagation and PhantomAI diagnostics."
                ),
                active_sessions=0,
                virtual_nodes=virtual_nodes,
                active_incidents=active_incidents,
            )

        session_ids = [s.id for s in running_sessions]
        agg = (
            await self._session.execute(
                select(
                    func.avg(NetworkMetric.latency_avg_ms),
                    func.avg(NetworkMetric.packet_loss_pct),
                    func.avg(NetworkMetric.jitter_ms),
                    func.max(NetworkMetric.recorded_at),
                ).where(
                    NetworkMetric.source_type == DataSourceType.SIMULATED_ENGINE,
                    NetworkMetric.session_id.in_(session_ids),
                )
            )
        ).one()

        has_running = any(s.status == SessionStatus.RUNNING for s in running_sessions)
        return SimulatedOverviewBlock(
            status="RUNNING" if has_running else "PAUSED",
            notice=(
                f"{len(running_sessions)} virtual network simulation session(s) active (SIMULATED)."
            ),
            active_sessions=len(running_sessions),
            virtual_nodes=virtual_nodes,
            active_incidents=active_incidents,
            avg_latency_ms=round(float(agg[0]), 2) if agg[0] is not None else None,
            packet_loss_pct=round(float(agg[1]), 2) if agg[1] is not None else None,
            jitter_ms=round(float(agg[2]), 2) if agg[2] is not None else None,
            last_updated_at=agg[3],
        )

    async def get_overview(self, *, principal: ActorPrincipal) -> OverviewTelemetryResponse:
        real_block = await self._build_real_overview(principal)
        sim_block = await self._build_simulated_overview(principal)
        return OverviewTelemetryResponse(
            generated_at=datetime.now(UTC),
            real=real_block,
            simulated=sim_block,
        )

    async def get_series(
        self,
        *,
        principal: ActorPrincipal,
        source_type: DataSourceType,
        window: TelemetryWindow = "1h",
        device_id: UUID | None = None,
        agent_id: UUID | None = None,
        session_id: UUID | None = None,
        limit: int = 120,
    ) -> TelemetrySeriesResponse:
        """Return strictly provenance-filtered, bounded, ascending time-series from PostgreSQL."""
        now = datetime.now(UTC)
        cutoff = now - _WINDOW_DELTAS[window]

        if source_type == DataSourceType.REAL_AGENT:
            if principal.is_demo:
                raise AuthorizationError(
                    "Real local agent telemetry is locked in Demo Sandbox Mode."
                )

            resolved_device_id = device_id
            if agent_id is not None:
                reg = (
                    await self._session.execute(
                        select(AgentRegistration).where(AgentRegistration.id == agent_id)
                    )
                ).scalar_one_or_none()
                if reg is None:
                    raise NotFoundError("Local agent registration not found.")
                if not principal.is_admin and reg.owner_user_id != principal.user_id:
                    raise AuthorizationError("You do not have permission to view this agent.")
                dev = (
                    await self._session.execute(
                        select(Device).where(
                            Device.agent_registration_id == agent_id,
                            Device.source_type == DataSourceType.REAL_AGENT,
                        )
                    )
                ).scalar_one_or_none()
                if dev is None:
                    return TelemetrySeriesResponse(
                        source_type="REAL_AGENT",
                        window=window,
                        device_id=None,
                        agent_id=agent_id,
                        limit=limit,
                        total=0,
                        generated_at=now,
                        items=[],
                    )
                resolved_device_id = dev.id

            if resolved_device_id is not None:
                dev_row = (
                    await self._session.execute(
                        select(Device, AgentRegistration.owner_user_id)
                        .outerjoin(
                            AgentRegistration,
                            AgentRegistration.id == Device.agent_registration_id,
                        )
                        .where(Device.id == resolved_device_id)
                    )
                ).one_or_none()
                if dev_row is None or dev_row[0].source_type != DataSourceType.REAL_AGENT:
                    raise NotFoundError("Real agent device not found.")
                if not principal.is_admin and dev_row[1] != principal.user_id:
                    raise AuthorizationError("You do not have permission to view this device.")

            stmt = (
                select(NetworkMetric)
                .join(Device, Device.id == NetworkMetric.device_id)
                .join(AgentRegistration, AgentRegistration.id == Device.agent_registration_id)
                .where(
                    NetworkMetric.source_type == DataSourceType.REAL_AGENT,
                    NetworkMetric.recorded_at >= cutoff,
                )
            )
            if not principal.is_admin and principal.user_id is not None:
                stmt = stmt.where(AgentRegistration.owner_user_id == principal.user_id)
            if resolved_device_id is not None:
                stmt = stmt.where(NetworkMetric.device_id == resolved_device_id)
            if session_id is not None:
                stmt = stmt.where(NetworkMetric.session_id == session_id)

            stmt = stmt.order_by(NetworkMetric.recorded_at.desc(), NetworkMetric.id.desc()).limit(
                limit
            )
            rows = list((await self._session.execute(stmt)).scalars().all())
            rows.reverse()  # Ascending timestamp order for time-series rendering
        else:
            stmt = select(NetworkMetric).where(
                NetworkMetric.source_type == DataSourceType.SIMULATED_ENGINE,
                NetworkMetric.recorded_at >= cutoff,
            )
            if device_id is not None:
                stmt = stmt.where(NetworkMetric.device_id == device_id)
            if session_id is not None:
                stmt = stmt.where(NetworkMetric.session_id == session_id)

            stmt = stmt.order_by(NetworkMetric.recorded_at.desc(), NetworkMetric.id.desc()).limit(
                limit
            )
            rows = list((await self._session.execute(stmt)).scalars().all())
            rows.reverse()
            resolved_device_id = device_id

        items = [
            TelemetrySeriesPoint(
                id=row.id,
                source_type=row.source_type.value,
                session_id=row.session_id,
                device_id=row.device_id,
                recorded_at=row.recorded_at,
                latency_avg_ms=row.latency_avg_ms,
                latency_p95_ms=row.latency_p95_ms,
                jitter_ms=row.jitter_ms,
                packet_loss_pct=row.packet_loss_pct,
                gateway_rtt_ms=row.gateway_rtt_ms,
                gateway_loss_pct=row.gateway_loss_pct,
                dns_rtt_ms=row.dns_rtt_ms,
                dns_rcode=row.dns_rcode,
                dns_resolver=row.dns_resolver,
                internet_reachable=row.internet_reachable,
                throughput_rx_kbps=row.throughput_rx_kbps,
                throughput_tx_kbps=row.throughput_tx_kbps,
                interface_errors=row.interface_errors,
                link_utilization_pct=row.link_utilization_pct,
                connection_failures=row.connection_failures,
                probe_details=row.probe_details or {},
            )
            for row in rows
        ]

        return TelemetrySeriesResponse(
            source_type=source_type.value,
            window=window,
            device_id=resolved_device_id,
            agent_id=agent_id,
            limit=limit,
            total=len(items),
            generated_at=now,
            items=items,
        )
