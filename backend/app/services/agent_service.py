"""Local agent enrollment, ownership-enforced management, revocation, and config service."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AuthorizationError, ConflictError, NotFoundError
from app.core.rbac import ActorPrincipal
from app.core.security import generate_agent_token
from app.models.agent import AgentRegistration
from app.models.device import Device
from app.models.enums import AgentStatus, AuditActorType, DataSourceType, SessionStatus
from app.models.telemetry import MonitoringSession, NetworkMetric
from app.realtime.event_bus import RealtimeEventBus
from app.repositories.agent_repo import AgentRepository
from app.repositories.audit_repo import AuditRepository
from app.schemas.agent import (
    AgentConfigUpdateRequest,
    AgentEnrollRequest,
    AgentEnrollResponse,
    AgentHeartbeatRequest,
    AgentHeartbeatResponse,
    AgentListResponse,
    AgentRevokeResponse,
    AgentSummaryResponse,
    AgentTelemetryBatchRequest,
    AgentTelemetryBatchResponse,
)


class AgentService:
    def __init__(self, session: AsyncSession, event_bus: RealtimeEventBus) -> None:
        self._session = session
        self._agents = AgentRepository(session)
        self._audit = AuditRepository(session)
        self._bus = event_bus

    def _assert_access(self, principal: ActorPrincipal, reg: AgentRegistration) -> None:
        if principal.is_admin:
            return
        if principal.user_id is None or reg.owner_user_id != principal.user_id:
            raise AuthorizationError("You do not have permission to manage this local agent.")

    async def enroll(
        self,
        *,
        principal: ActorPrincipal,
        request: AgentEnrollRequest,
        client_ip: str | None,
    ) -> AgentEnrollResponse:
        if principal.user_id is None or principal.is_demo:
            raise AuthorizationError("Operator authentication is required to enroll local agents.")

        raw_token, token_hash, token_prefix = generate_agent_token()
        probe_config = request.probe_config.model_dump()

        reg, device = await self._agents.create_with_device(
            owner_user_id=principal.user_id,
            agent_name=request.agent_name.strip(),
            token_hash=token_hash,
            token_prefix=token_prefix,
            probe_config=probe_config,
        )
        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=str(principal.user_id),
            action="AGENT_ENROLLED",
            resource_type="agent_registrations",
            resource_id=str(reg.id),
            ip_address=client_ip,
            metadata={"agent_name": reg.agent_name, "token_prefix": token_prefix},
        )
        await self._session.commit()

        enroll_payload = {
            "agent_id": str(reg.id),
            "device_id": str(device.id),
            "status": reg.status.value,
            "agent_name": reg.agent_name,
        }
        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel=f"real:overview:{reg.owner_user_id}",
            payload=enroll_payload,
        )
        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel="real:overview",
            payload=enroll_payload,
        )

        return AgentEnrollResponse(
            agent_id=reg.id,
            device_id=device.id,
            agent_name=reg.agent_name,
            status=reg.status,
            token_prefix=token_prefix,
            one_time_token=raw_token,
            probe_config=reg.probe_config,
        )

    async def list_agents(self, *, principal: ActorPrincipal) -> AgentListResponse:
        owner_filter = None if principal.is_admin else principal.user_id
        rows = await self._agents.list_registrations(owner_user_id=owner_filter)
        items = [
            AgentSummaryResponse(
                agent_id=reg.id,
                device_id=device_id,
                owner_user_id=reg.owner_user_id,
                agent_name=reg.agent_name,
                token_prefix=reg.token_prefix,
                status=reg.status,
                agent_version=reg.agent_version,
                os_name=reg.os_name,
                os_version=reg.os_version,
                capabilities=reg.capabilities,
                packet_inspection_opted_in=reg.packet_inspection_opted_in,
                probe_config=reg.probe_config,
                last_heartbeat_at=reg.last_heartbeat_at,
                revoked_at=reg.revoked_at,
                created_at=reg.created_at,
            )
            for reg, device_id in rows
        ]
        return AgentListResponse(items=items, total=len(items))

    async def revoke(
        self,
        *,
        principal: ActorPrincipal,
        agent_id: UUID,
        client_ip: str | None,
    ) -> AgentRevokeResponse:
        reg = await self._agents.get_by_id(agent_id)
        if reg is None:
            raise NotFoundError("Local agent registration not found.")
        self._assert_access(principal, reg)

        if reg.status == AgentStatus.REVOKED or reg.revoked_at is not None:
            raise ConflictError("Agent token has already been revoked.")

        previous_status = reg.status.value
        revoked = await self._agents.revoke(reg)
        assert revoked.revoked_at is not None

        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=principal.subject_id,
            action="AGENT_TOKEN_REVOKED",
            resource_type="agent_registrations",
            resource_id=str(reg.id),
            ip_address=client_ip,
            metadata={"previous_status": previous_status, "token_prefix": reg.token_prefix},
        )
        await self._session.commit()

        payload = {
            "agent_id": str(reg.id),
            "previous_status": previous_status,
            "status": AgentStatus.REVOKED.value,
            "reason": "Revoked by operator",
        }
        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel=f"real:overview:{reg.owner_user_id}",
            payload=payload,
        )
        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel="real:overview",
            payload=payload,
        )
        self._bus.publish(
            event_type="agent.status",
            source_type=DataSourceType.REAL_AGENT,
            channel=f"real:agent:{reg.id}",
            payload=payload,
        )

        return AgentRevokeResponse(
            agent_id=revoked.id,
            status=revoked.status,
            revoked_at=revoked.revoked_at,
        )

    async def update_config(
        self,
        *,
        principal: ActorPrincipal,
        agent_id: UUID,
        request: AgentConfigUpdateRequest,
        client_ip: str | None,
    ) -> AgentSummaryResponse:
        reg = await self._agents.get_by_id(agent_id)
        if reg is None:
            raise NotFoundError("Local agent registration not found.")
        self._assert_access(principal, reg)

        if reg.status == AgentStatus.REVOKED or reg.revoked_at is not None:
            raise ConflictError("Cannot update probe config on a revoked agent.")

        updated = await self._agents.update_probe_config(reg, request.probe_config.model_dump())
        await self._audit.record(
            actor_type=AuditActorType.USER,
            actor_id=principal.subject_id,
            action="AGENT_CONFIG_UPDATED",
            resource_type="agent_registrations",
            resource_id=str(reg.id),
            ip_address=client_ip,
            metadata={"interval_seconds": request.probe_config.interval_seconds},
        )
        await self._session.commit()

        return AgentSummaryResponse(
            agent_id=updated.id,
            owner_user_id=updated.owner_user_id,
            agent_name=updated.agent_name,
            token_prefix=updated.token_prefix,
            status=updated.status,
            agent_version=updated.agent_version,
            os_name=updated.os_name,
            os_version=updated.os_version,
            capabilities=updated.capabilities,
            packet_inspection_opted_in=updated.packet_inspection_opted_in,
            probe_config=updated.probe_config,
            last_heartbeat_at=updated.last_heartbeat_at,
            revoked_at=updated.revoked_at,
            created_at=updated.created_at,
        )

    async def heartbeat(
        self,
        *,
        agent: AgentRegistration,
        request: AgentHeartbeatRequest,
    ) -> AgentHeartbeatResponse:
        """Process an authenticated local agent heartbeat and transition to ONLINE."""
        now = datetime.now(UTC)
        previous_status = agent.status

        agent.status = AgentStatus.ONLINE
        agent.last_heartbeat_at = now
        agent.agent_version = request.agent_version
        if request.os_name is not None:
            agent.os_name = request.os_name
        if request.os_version is not None:
            agent.os_version = request.os_version
        agent.capabilities = {
            **request.capabilities,
            "buffer_pending_count": request.buffer_pending_count,
            "dropped_buffer_count": request.dropped_buffer_count,
            "uptime_seconds": request.uptime_seconds,
        }
        agent.packet_inspection_opted_in = request.packet_inspection_opted_in

        dev_res = await self._session.execute(
            select(Device).where(
                Device.agent_registration_id == agent.id,
                Device.source_type == DataSourceType.REAL_AGENT,
            )
        )
        device = dev_res.scalar_one_or_none()
        if device is not None:
            device.status = "ONLINE"
            device.last_seen_at = now
            if request.os_name is not None:
                device.os_platform = request.os_name

        await self._session.commit()

        if previous_status != AgentStatus.ONLINE:
            payload = {
                "agent_id": str(agent.id),
                "device_id": str(device.id) if device is not None else None,
                "previous_status": previous_status.value,
                "status": AgentStatus.ONLINE.value,
                "agent_name": agent.agent_name,
            }
            self._bus.publish(
                event_type="agent.status",
                source_type=DataSourceType.REAL_AGENT,
                channel=f"real:overview:{agent.owner_user_id}",
                payload=payload,
            )
            self._bus.publish(
                event_type="agent.status",
                source_type=DataSourceType.REAL_AGENT,
                channel="real:overview",
                payload=payload,
            )
            self._bus.publish(
                event_type="agent.status",
                source_type=DataSourceType.REAL_AGENT,
                channel=f"real:agent:{agent.id}",
                payload=payload,
            )

        return AgentHeartbeatResponse(
            agent_id=agent.id,
            status=agent.status,
            server_time_utc=now,
            probe_config=agent.probe_config,
            pending_commands=[],
        )

    async def ingest_telemetry(
        self,
        *,
        agent: AgentRegistration,
        request: AgentTelemetryBatchRequest,
    ) -> AgentTelemetryBatchResponse:
        """Idempotently ingest a REAL_AGENT telemetry batch into PostgreSQL network_metrics."""
        now = datetime.now(UTC)

        dev_res = await self._session.execute(
            select(Device).where(
                Device.agent_registration_id == agent.id,
                Device.source_type == DataSourceType.REAL_AGENT,
            )
        )
        device = dev_res.scalar_one_or_none()
        if device is None:
            raise NotFoundError("Registered device record for local agent was not found.")

        # Canonical lock order (M63-F04): acquire the parent MonitoringSession FOR UPDATE
        # row lock BEFORE inserting into network_metrics. Inserting metrics first takes an
        # implicit FK FOR KEY SHARE lock on monitoring_sessions, which causes a classic
        # PostgreSQL FOR KEY SHARE -> FOR UPDATE lock-upgrade deadlock when concurrent
        # ingest_telemetry() requests subsequently enter IntelligenceService.
        sess_res = await self._session.execute(
            select(MonitoringSession)
            .where(
                MonitoringSession.agent_registration_id == agent.id,
                MonitoringSession.source_type == DataSourceType.REAL_AGENT,
                MonitoringSession.status == SessionStatus.RUNNING,
            )
            .order_by(MonitoringSession.started_at.desc())
            .limit(1)
            .with_for_update()
        )
        monitoring_session = sess_res.scalar_one_or_none()
        if monitoring_session is None:
            monitoring_session = MonitoringSession(
                source_type=DataSourceType.REAL_AGENT,
                agent_registration_id=agent.id,
                simulated_network_id=None,
                created_by_user_id=agent.owner_user_id,
                is_demo_sandbox=False,
                tick_interval_ms=int(agent.probe_config.get("interval_seconds", 5)) * 1000,
                speed_multiplier=1.0,
                status=SessionStatus.RUNNING,
            )
            self._session.add(monitoring_session)
            await self._session.flush()

        rows = [
            {
                "source_type": DataSourceType.REAL_AGENT,
                "session_id": monitoring_session.id,
                "device_id": device.id,
                "batch_id": request.batch_id,
                "sequence_no": rec.sequence_no,
                "recorded_at": rec.recorded_at,
                "latency_avg_ms": rec.latency_avg_ms,
                "latency_p95_ms": rec.latency_p95_ms,
                "jitter_ms": rec.jitter_ms,
                "packet_loss_pct": rec.packet_loss_pct,
                "gateway_rtt_ms": rec.gateway_rtt_ms,
                "gateway_loss_pct": rec.gateway_loss_pct,
                "dns_rtt_ms": rec.dns_rtt_ms,
                "dns_rcode": rec.dns_rcode,
                "dns_resolver": rec.dns_resolver,
                "internet_reachable": rec.internet_reachable,
                "throughput_rx_kbps": rec.throughput_rx_kbps,
                "throughput_tx_kbps": rec.throughput_tx_kbps,
                "interface_errors": rec.interface_errors,
                "link_utilization_pct": rec.link_utilization_pct,
                "connection_failures": rec.connection_failures,
                "probe_details": rec.probe_details,
            }
            for rec in request.records
        ]

        insert_stmt = (
            pg_insert(NetworkMetric)
            .values(rows)
            .on_conflict_do_nothing(
                index_elements=["session_id", "batch_id", "sequence_no"],
                index_where=text("batch_id IS NOT NULL"),
            )
            .returning(NetworkMetric.id)
        )
        inserted_ids = (await self._session.execute(insert_stmt)).scalars().all()
        accepted_count = len(inserted_ids)
        deduplicated_count = len(request.records) - accepted_count

        monitoring_session.last_activity_at = now
        agent.status = AgentStatus.ONLINE
        agent.last_heartbeat_at = now
        device.status = "ONLINE"
        device.last_seen_at = now

        anomalies_triggered = 0
        intel: Any | None = None
        if inserted_ids:
            inserted_metrics = list(
                (
                    await self._session.execute(
                        select(NetworkMetric)
                        .where(NetworkMetric.id.in_(inserted_ids))
                        .order_by(NetworkMetric.recorded_at.asc(), NetworkMetric.id.asc())
                    )
                )
                .scalars()
                .all()
            )
            from app.services.intelligence_service import IntelligenceService

            intel = IntelligenceService(self._session, self._bus)
            anomalies_triggered = await intel.process_ingested_metrics(
                mon_session=monitoring_session,
                metrics=inserted_metrics,
                enable_ml=False,
                auto_correlate=True,
            )

        try:
            await self._session.commit()
        except Exception:
            if intel is not None:
                intel.discard_pending_events()
            raise
        if intel is not None:
            intel.flush_pending_events()

        if accepted_count > 0:
            latest = request.records[-1]
            event_payload = {
                "agent_id": str(agent.id),
                "device_id": str(device.id),
                "session_id": str(monitoring_session.id),
                "batch_id": str(request.batch_id),
                "accepted_count": accepted_count,
                "recorded_at": latest.recorded_at.isoformat(),
                "latency_avg_ms": latest.latency_avg_ms,
                "packet_loss_pct": latest.packet_loss_pct,
                "gateway_rtt_ms": latest.gateway_rtt_ms,
                "dns_rtt_ms": latest.dns_rtt_ms,
                "internet_reachable": latest.internet_reachable,
                "throughput_rx_kbps": latest.throughput_rx_kbps,
                "throughput_tx_kbps": latest.throughput_tx_kbps,
            }
            self._bus.publish(
                event_type="telemetry.sample",
                source_type=DataSourceType.REAL_AGENT,
                channel=f"real:agent:{agent.id}",
                payload=event_payload,
            )
            self._bus.publish(
                event_type="telemetry.sample",
                source_type=DataSourceType.REAL_AGENT,
                channel=f"real:overview:{agent.owner_user_id}",
                payload=event_payload,
            )
            self._bus.publish(
                event_type="telemetry.sample",
                source_type=DataSourceType.REAL_AGENT,
                channel="real:overview",
                payload=event_payload,
            )

        return AgentTelemetryBatchResponse(
            batch_id=request.batch_id,
            source_type="REAL_AGENT",
            session_id=monitoring_session.id,
            accepted_count=accepted_count,
            deduplicated_count=deduplicated_count,
            anomalies_triggered=anomalies_triggered,
        )
