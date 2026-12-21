"""Overview telemetry summary service with strictly separated Real & Simulated blocks.

Never fabricates live measurements (FR-002, DEC-006).
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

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
from app.models.telemetry import MonitoringSession, NetworkMetric
from app.schemas.telemetry import (
    OverviewTelemetryResponse,
    RealOverviewBlock,
    SimulatedOverviewBlock,
)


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

    async def _build_simulated_overview(self) -> SimulatedOverviewBlock:
        running_sessions = list(
            (
                await self._session.execute(
                    select(MonitoringSession).where(
                        MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE,
                        MonitoringSession.status.in_([SessionStatus.RUNNING, SessionStatus.PAUSED]),
                    )
                )
            )
            .scalars()
            .all()
        )
        virtual_nodes = int(
            (
                await self._session.execute(
                    select(func.count(Device.id)).where(
                        Device.source_type == DataSourceType.SIMULATED_ENGINE
                    )
                )
            ).scalar_one()
        )
        active_incidents = int(
            (
                await self._session.execute(
                    select(func.count(Incident.id)).where(
                        Incident.source_type == DataSourceType.SIMULATED_ENGINE,
                        Incident.status.in_([WorkflowStatus.OPEN, WorkflowStatus.INVESTIGATING]),
                    )
                )
            ).scalar_one()
        )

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
        sim_block = await self._build_simulated_overview()
        return OverviewTelemetryResponse(
            generated_at=datetime.now(UTC),
            real=real_block,
            simulated=sim_block,
        )
