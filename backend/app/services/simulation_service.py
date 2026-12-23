"""PhantomSim persistence, lifecycle, bounded catch-up stepping, and blind-fault service.

Implements Milestone 5.2 (Workstreams B, C, D, F):
- Reuses existing PostgreSQL schema (0001_initial_schema.py) with zero migrations.
- Enforces ADR-012 blind ground-truth isolation: imports `FaultTruthRepository` exclusively
  for internal fault injection/clearing/replay; NEVER leaks `fault_id` or `fault_type` into
  observable API responses, `network_metrics`, realtime events, or logs.
- Enforces ADR-014 bounded `step_to_now()` (<= 10 ticks/call) + 15-minute idle auto-pause +
  deterministic restart recovery from PostgreSQL when the bounded in-memory world cache misses.
"""

from __future__ import annotations

import logging
import math
import time
from collections import OrderedDict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AuthorizationError, ConflictError, NetPhantomError, NotFoundError
from app.core.rbac import ActorPrincipal
from app.models.enums import AuditActorType, DataSourceType, SessionStatus
from app.models.simulation import SimulatedNetwork, SimulationLink, SimulationNode
from app.models.telemetry import MonitoringSession
from app.realtime.event_bus import RealtimeEventBus
from app.repositories.audit_repo import AuditRepository
from app.repositories.fault_truth_repo import FaultTruthRepository
from app.repositories.simulation_repo import SimulationRepository
from app.schemas.simulation import (
    FaultClearReceiptResponse,
    FaultInjectionReceiptResponse,
    FaultInjectRequest,
    NetworkCloneRequest,
    NetworkCreateRequest,
    NetworkDetailResponse,
    NetworkListResponse,
    NetworkSummaryResponse,
    NetworkUpdateRequest,
    ObservableTelemetryItem,
    ObservableTelemetryListResponse,
    SessionControlRequest,
    SessionCreateRequest,
    SessionListResponse,
    SessionStateResponse,
    SessionSummaryResponse,
    SimulationLinkResponse,
    SimulationNodeResponse,
)
from app.simulation import (
    FaultSpec,
    SimulationValidationError,
    SimulationWorld,
    TickTelemetryFrame,
    TopologyGraphDTO,
    resolve_hardware_profile,
    validate_topology,
)

logger = logging.getLogger("netphantom.simulation")

MAX_CATCHUP_TICKS = 10
IDLE_AUTO_PAUSE_SECONDS = 900.0  # 15 minutes (SIM-009, ADR-014)
MAX_CACHED_WORLDS = 32
CHECKPOINT_INTERVAL_TICKS = 50
MAX_CHECKPOINTS_PER_NETWORK = 16
_CHECKPOINTS_KEY = "_session_checkpoints"


@dataclass
class _CachedWorld:
    world: SimulationWorld
    last_tick_monotonic: float
    last_pre_step_checkpoint: dict[str, Any] | None = None


_world_cache: OrderedDict[UUID, _CachedWorld] = OrderedDict()


def clear_simulation_world_cache() -> None:
    """Clear in-memory world cache (simulates process restart in tests)."""
    _world_cache.clear()


def _cache_put(session_id: UUID, entry: _CachedWorld) -> None:
    _world_cache[session_id] = entry
    _world_cache.move_to_end(session_id)
    while len(_world_cache) > MAX_CACHED_WORLDS:
        _world_cache.popitem(last=False)


def _cache_evict(session_id: UUID) -> None:
    _world_cache.pop(session_id, None)


def _sanitize_viewport(raw: dict[str, Any] | None) -> dict[str, Any]:
    """Strip internal demo-ownership tag before returning viewport to clients."""
    return {k: v for k, v in (raw or {}).items() if not str(k).startswith("_")}


class SimulationService:
    """Orchestrates persistent topologies, deterministic sessions, and isolated faults."""

    def __init__(self, session: AsyncSession, event_bus: RealtimeEventBus) -> None:
        self._session = session
        self._repo = SimulationRepository(session)
        self._fault_truth = FaultTruthRepository(session)
        self._audit = AuditRepository(session)
        self._bus = event_bus
        self._pending_intel_services: list[Any] = []

    def _discard_pending_intel_events(self) -> None:
        pending = list(self._pending_intel_services)
        self._pending_intel_services.clear()
        for intel in pending:
            intel.discard_pending_events()

    def _flush_pending_intel_events(self) -> None:
        pending = list(self._pending_intel_services)
        self._pending_intel_services.clear()
        for intel in pending:
            intel.flush_pending_events()

    # ------------------------------------------------------------------
    # Authorization & Ownership Helpers
    # ------------------------------------------------------------------

    def _assert_network_read(self, principal: ActorPrincipal, net: SimulatedNetwork) -> None:
        if net.is_preset or principal.is_admin:
            return
        if principal.is_demo:
            if (net.canvas_viewport or {}).get("_demo_owner") != principal.subject_id:
                raise AuthorizationError("You do not have permission to view this topology.")
            return
        if principal.user_id is None or net.owner_user_id != principal.user_id:
            raise AuthorizationError("You do not have permission to view this topology.")

    def _assert_network_write(self, principal: ActorPrincipal, net: SimulatedNetwork) -> None:
        if net.is_preset:
            raise AuthorizationError(
                "Curated benchmark presets are read-only. Clone the preset to customize it."
            )
        self._assert_network_read(principal, net)

    def _assert_session_access(
        self, principal: ActorPrincipal, sim_session: MonitoringSession
    ) -> None:
        if principal.is_admin:
            return
        if principal.is_demo:
            if not sim_session.is_demo_sandbox:
                raise AuthorizationError(
                    "Demo Sandbox cannot access operator-owned simulation sessions."
                )
            return
        if sim_session.is_demo_sandbox or sim_session.created_by_user_id != principal.user_id:
            raise AuthorizationError("You do not have permission to access this simulation.")

    def _audit_actor_type(self, principal: ActorPrincipal) -> AuditActorType:
        return AuditActorType.DEMO_SANDBOX if principal.is_demo else AuditActorType.USER

    # ------------------------------------------------------------------
    # Network CRUD & Cloning
    # ------------------------------------------------------------------

    async def _build_network_detail(
        self,
        net: SimulatedNetwork,
        topo: TopologyGraphDTO,
        nodes: list[SimulationNode],
        links: list[SimulationLink],
    ) -> NetworkDetailResponse:
        validation = validate_topology(topo)
        dev_by_key = await self._repo.get_device_ids_by_node_key(net.id)
        node_by_key = {n.node_key: n for n in nodes}
        id_to_key = {n.id: n.node_key for n in nodes}

        node_responses: list[SimulationNodeResponse] = []
        for dto in sorted(topo.nodes, key=lambda x: x.node_key):
            row = node_by_key[dto.node_key]
            node_responses.append(
                SimulationNodeResponse(
                    id=row.id,
                    device_id=dev_by_key.get(dto.node_key),
                    node_key=dto.node_key,
                    label=dto.label,
                    node_type=dto.node_type,
                    ip_label=dto.ip_label,
                    pos_x=dto.pos_x,
                    pos_y=dto.pos_y,
                    base_latency_ms=dto.base_latency_ms,
                    capacity_mbps=dto.capacity_mbps,
                    hardware_profile=resolve_hardware_profile(dto.node_type, dto.config),
                    dns_node_key=dto.dns_node_key,
                    target_server_keys=list(dto.target_server_keys),
                    traffic_demand_mbps=dto.traffic_demand_mbps,
                    is_gateway=dto.is_gateway,
                    default_rcode=dto.default_rcode,
                    config=dto.config,
                )
            )

        link_responses = [
            SimulationLinkResponse(
                id=lk.id,
                link_key=f"lk-{id_to_key[lk.source_node_id]}-{id_to_key[lk.target_node_id]}"[:64],
                source_node_id=lk.source_node_id,
                target_node_id=lk.target_node_id,
                source_node_key=id_to_key[lk.source_node_id],
                target_node_key=id_to_key[lk.target_node_id],
                bandwidth_mbps=lk.bandwidth_mbps,
                base_latency_ms=lk.base_latency_ms,
                base_jitter_ms=lk.base_jitter_ms,
                base_packet_loss_pct=lk.base_packet_loss_pct,
                initial_state=lk.initial_state,
            )
            for lk in links
        ]

        return NetworkDetailResponse(
            id=net.id,
            name=net.name,
            description=net.description,
            is_preset=net.is_preset,
            preset_key=net.preset_key,
            schema_version=net.schema_version,
            default_seed=net.default_seed,
            canvas_viewport=_sanitize_viewport(net.canvas_viewport),
            nodes=node_responses,
            links=link_responses,
            warnings=list(validation.warnings),
            created_at=net.created_at,
            updated_at=net.updated_at,
        )

    async def list_networks(
        self, *, principal: ActorPrincipal, limit: int = 50, offset: int = 0
    ) -> NetworkListResponse:
        seeded = await self._repo.ensure_presets_seeded()
        if seeded > 0:
            await self._session.commit()

        rows, total = await self._repo.list_networks(
            owner_user_id=principal.user_id,
            is_admin=principal.is_admin,
            demo_subject_id=principal.subject_id if principal.is_demo else None,
            limit=limit,
            offset=offset,
        )
        return NetworkListResponse(
            items=[
                NetworkSummaryResponse(
                    id=net.id,
                    name=net.name,
                    description=net.description,
                    is_preset=net.is_preset,
                    preset_key=net.preset_key,
                    schema_version=net.schema_version,
                    default_seed=net.default_seed,
                    node_count=nc,
                    link_count=lc,
                    created_at=net.created_at,
                    updated_at=net.updated_at,
                )
                for net, nc, lc in rows
            ],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def create_network(
        self,
        *,
        principal: ActorPrincipal,
        request: NetworkCreateRequest,
        client_ip: str | None,
    ) -> NetworkDetailResponse:
        topo = TopologyGraphDTO(
            name=request.name,
            description=request.description,
            default_seed=request.default_seed,
            nodes=tuple(request.nodes),
            links=tuple(request.links),
        )
        validation = validate_topology(topo)
        if not validation.is_valid:
            raise NetPhantomError(
                code="TOPOLOGY_VALIDATION_FAILED",
                message="Topology validation failed.",
                status_code=422,
                details={"errors": [e.model_dump() for e in validation.errors]},
            )

        viewport = dict(request.canvas_viewport)
        if principal.is_demo:
            viewport["_demo_owner"] = principal.subject_id

        net, nodes, links = await self._repo.create_network(
            owner_user_id=None if principal.is_demo else principal.user_id,
            topology=topo,
            is_preset=False,
            preset_key=None,
            canvas_viewport=viewport,
        )
        await self._audit.record(
            actor_type=self._audit_actor_type(principal),
            actor_id=principal.subject_id,
            action="SIMULATION_NETWORK_CREATED",
            resource_type="simulated_networks",
            resource_id=str(net.id),
            ip_address=client_ip,
            metadata={"node_count": len(nodes), "link_count": len(links)},
        )
        await self._session.commit()
        return await self._build_network_detail(net, topo, nodes, links)

    async def get_network(
        self, *, principal: ActorPrincipal, network_id: UUID
    ) -> NetworkDetailResponse:
        net = await self._repo.get_network(network_id)
        if net is None:
            raise NotFoundError("Simulated network not found.")
        self._assert_network_read(principal, net)
        topo, nodes, links = await self._repo.load_topology_dto(net)
        return await self._build_network_detail(net, topo, nodes, links)

    async def update_network(
        self,
        *,
        principal: ActorPrincipal,
        network_id: UUID,
        request: NetworkUpdateRequest,
        client_ip: str | None,
    ) -> NetworkDetailResponse:
        net = await self._repo.get_network(network_id)
        if net is None:
            raise NotFoundError("Simulated network not found.")
        self._assert_network_write(principal, net)

        topo = TopologyGraphDTO(
            name=request.name,
            description=request.description,
            default_seed=request.default_seed,
            nodes=tuple(request.nodes),
            links=tuple(request.links),
        )
        validation = validate_topology(topo)
        if not validation.is_valid:
            raise NetPhantomError(
                code="TOPOLOGY_VALIDATION_FAILED",
                message="Topology validation failed.",
                status_code=422,
                details={"errors": [e.model_dump() for e in validation.errors]},
            )

        updated, nodes, links = await self._repo.update_network(
            net, topology=topo, canvas_viewport=request.canvas_viewport
        )
        await self._audit.record(
            actor_type=self._audit_actor_type(principal),
            actor_id=principal.subject_id,
            action="SIMULATION_NETWORK_UPDATED",
            resource_type="simulated_networks",
            resource_id=str(updated.id),
            ip_address=client_ip,
            metadata={"node_count": len(nodes), "link_count": len(links)},
        )
        await self._session.commit()
        await self._session.refresh(updated, attribute_names=["updated_at"])
        return await self._build_network_detail(updated, topo, nodes, links)

    async def delete_network(
        self, *, principal: ActorPrincipal, network_id: UUID, client_ip: str | None
    ) -> None:
        net = await self._repo.get_network(network_id)
        if net is None:
            raise NotFoundError("Simulated network not found.")
        self._assert_network_write(principal, net)
        await self._repo.delete_network(net)
        await self._audit.record(
            actor_type=self._audit_actor_type(principal),
            actor_id=principal.subject_id,
            action="SIMULATION_NETWORK_DELETED",
            resource_type="simulated_networks",
            resource_id=str(network_id),
            ip_address=client_ip,
            metadata={},
        )
        await self._session.commit()

    async def clone_network(
        self,
        *,
        principal: ActorPrincipal,
        network_id: UUID,
        request: NetworkCloneRequest,
        client_ip: str | None,
    ) -> NetworkDetailResponse:
        source_net = await self._repo.get_network(network_id)
        if source_net is None:
            raise NotFoundError("Source simulated network not found.")
        self._assert_network_read(principal, source_net)

        topo, _src_nodes, _src_links = await self._repo.load_topology_dto(source_net)
        clone_name = (request.name or f"{source_net.name} (Copy)")[:140]
        cloned_topo = topo.model_copy(update={"name": clone_name})
        viewport = _sanitize_viewport(source_net.canvas_viewport)
        if principal.is_demo:
            viewport["_demo_owner"] = principal.subject_id

        new_net, nodes, links = await self._repo.create_network(
            owner_user_id=None if principal.is_demo else principal.user_id,
            topology=cloned_topo,
            is_preset=False,
            preset_key=None,
            canvas_viewport=viewport,
        )
        await self._audit.record(
            actor_type=self._audit_actor_type(principal),
            actor_id=principal.subject_id,
            action="SIMULATION_NETWORK_CLONED",
            resource_type="simulated_networks",
            resource_id=str(new_net.id),
            ip_address=client_ip,
            metadata={"source_network_id": str(source_net.id)},
        )
        await self._session.commit()
        return await self._build_network_detail(new_net, cloned_topo, nodes, links)

    # ------------------------------------------------------------------
    # Deterministic World Cache & Restart Reconstruction (ADR-014)
    # ------------------------------------------------------------------

    def _save_session_checkpoint(
        self,
        net: SimulatedNetwork,
        session_id: UUID,
        checkpoint: dict[str, Any] | None,
    ) -> None:
        """Persist a bounded, strictly blind PRNG checkpoint in canvas_viewport (zero migration)."""
        if checkpoint is None:
            return
        cp_tick = checkpoint.get("tick")
        if not isinstance(cp_tick, int) or isinstance(cp_tick, bool) or cp_tick <= 0:
            return
        vp = dict(net.canvas_viewport or {})
        raw_cps = vp.get(_CHECKPOINTS_KEY)
        checkpoints: dict[str, Any] = dict(raw_cps) if isinstance(raw_cps, dict) else {}
        key = str(session_id)
        checkpoints.pop(key, None)
        checkpoints[key] = checkpoint
        while len(checkpoints) > MAX_CHECKPOINTS_PER_NETWORK:
            oldest_key = next(iter(checkpoints))
            checkpoints.pop(oldest_key, None)
        vp[_CHECKPOINTS_KEY] = checkpoints
        net.canvas_viewport = vp

    def _clear_session_checkpoint(self, net: SimulatedNetwork, session_id: UUID) -> None:
        """Remove any persisted checkpoint for a session (called on RESET)."""
        vp = dict(net.canvas_viewport or {})
        raw_cps = vp.get(_CHECKPOINTS_KEY)
        if not isinstance(raw_cps, dict):
            return
        checkpoints = dict(raw_cps)
        if checkpoints.pop(str(session_id), None) is not None:
            vp[_CHECKPOINTS_KEY] = checkpoints
            net.canvas_viewport = vp

    async def _get_or_reconstruct_world(
        self, sim_session: MonitoringSession
    ) -> tuple[_CachedWorld, dict[UUID, str], dict[UUID, str]]:
        assert sim_session.simulated_network_id is not None
        net = await self._repo.get_network(sim_session.simulated_network_id)
        if net is None:
            raise NotFoundError("Backing simulated network no longer exists.")

        topo, nodes, links = await self._repo.load_topology_dto(net)
        node_id_to_key = {n.id: n.node_key for n in nodes}
        link_id_to_key = {
            lk.id: f"lk-{node_id_to_key[lk.source_node_id]}-{node_id_to_key[lk.target_node_id]}"[
                :64
            ]
            for lk in links
        }

        cached = _world_cache.get(sim_session.id)
        if cached is not None and cached.world.tick == sim_session.current_tick:
            _world_cache.move_to_end(sim_session.id)
            return cached, node_id_to_key, link_id_to_key

        # Deterministic restart reconstruction from PostgreSQL seed + tick + fault timeline
        world = SimulationWorld(
            topo,
            seed=sim_session.prng_seed if sim_session.prng_seed is not None else net.default_seed,
            tick_interval_ms=sim_session.tick_interval_ms,
            started_at_utc=sim_session.started_at,
        )
        all_faults = await self._fault_truth.list_all_faults(sim_session.id)
        faults_by_inject_tick: dict[int, list[FaultSpec]] = {}
        clears_by_tick: dict[int, list[str]] = {}
        fault_records: list[tuple[Any, FaultSpec]] = []
        for row in all_faults:
            spec = FaultSpec(
                fault_id=str(row.id),
                fault_type=row.fault_type.value,
                target_node_key=node_id_to_key.get(row.target_node_id)
                if row.target_node_id is not None
                else None,
                target_link_key=link_id_to_key.get(row.target_link_id)
                if row.target_link_id is not None
                else None,
                parameters=dict(row.parameters or {}),
                injected_at_tick=row.injected_at_tick,
            )
            fault_records.append((row, spec))
            faults_by_inject_tick.setdefault(row.injected_at_tick, []).append(spec)
            if not row.is_active and row.cleared_at_tick is not None:
                clears_by_tick.setdefault(row.cleared_at_tick, []).append(spec.fault_id)

        # Attempt O(1) blind PRNG checkpoint restoration (bounded tail replay <= 50 ticks).
        # Falls back cleanly to full deterministic replay from tick 0 if missing/corrupted/stale.
        start_tick = 1
        restored_from_checkpoint = False
        raw_cps = (net.canvas_viewport or {}).get(_CHECKPOINTS_KEY)
        if isinstance(raw_cps, dict) and sim_session.current_tick > 0:
            candidate_cp = raw_cps.get(str(sim_session.id))
            if isinstance(candidate_cp, dict):
                cp_tick = candidate_cp.get("tick")
                if (
                    isinstance(cp_tick, int)
                    and not isinstance(cp_tick, bool)
                    and 0 < cp_tick < sim_session.current_tick
                    and world.restore_checkpoint(candidate_cp)
                ):
                    for row, spec in fault_records:
                        if row.injected_at_tick <= cp_tick and (
                            row.is_active
                            or row.cleared_at_tick is None
                            or row.cleared_at_tick > cp_tick
                        ):
                            world.inject_fault(spec)
                    start_tick = cp_tick + 1
                    restored_from_checkpoint = True

        if not restored_from_checkpoint:
            for spec in faults_by_inject_tick.get(0, []):
                world.inject_fault(spec)
            for fid in clears_by_tick.get(0, []):
                world.clear_fault(fid)

        last_pre_step_cp: dict[str, Any] | None = None
        for t in range(start_tick, sim_session.current_tick + 1):
            if t == sim_session.current_tick and world.tick > 0:
                last_pre_step_cp = world.export_checkpoint()
            world.step()
            for spec in faults_by_inject_tick.get(t, []):
                world.inject_fault(spec)
            for fid in clears_by_tick.get(t, []):
                world.clear_fault(fid)

        entry = _CachedWorld(
            world=world,
            last_tick_monotonic=time.monotonic(),
            last_pre_step_checkpoint=last_pre_step_cp,
        )
        _cache_put(sim_session.id, entry)
        return entry, node_id_to_key, link_id_to_key

    def _publish_blind_tick_event(
        self, sim_session: MonitoringSession, frame: TickTelemetryFrame
    ) -> None:
        """Emit strictly blind observable tick summary to RealtimeEventBus (zero fault truth)."""
        degraded_nodes = sum(1 for n in frame.node_metrics if n.operational_state != "UP")
        degraded_links = sum(1 for lk in frame.link_statuses if lk.effective_state != "UP")
        self._bus.publish(
            event_type="sim.tick",
            source_type=DataSourceType.SIMULATED_ENGINE,
            channel=f"sim:session:{sim_session.id}",
            payload={
                "session_id": str(sim_session.id),
                "network_id": str(sim_session.simulated_network_id),
                "tick": frame.tick,
                "status": sim_session.status.value,
                "recorded_at": frame.recorded_at.isoformat(),
                "degraded_nodes": degraded_nodes,
                "degraded_links": degraded_links,
            },
        )

    async def _advance_ticks(
        self,
        *,
        sim_session: MonitoringSession,
        entry: _CachedWorld,
        count: int,
    ) -> tuple[int, TickTelemetryFrame | None]:
        assert sim_session.simulated_network_id is not None
        bounded = max(0, min(MAX_CATCHUP_TICKS, count))
        if bounded == 0:
            return 0, entry.world.last_frame

        dev_by_key = await self._repo.get_device_ids_by_node_key(sim_session.simulated_network_id)
        last_frame: TickTelemetryFrame | None = entry.world.last_frame
        checkpoint_to_persist: dict[str, Any] | None = None
        for _ in range(bounded):
            pre_step_cp = entry.world.export_checkpoint() if entry.world.tick > 0 else None
            last_frame = entry.world.step()
            entry.last_pre_step_checkpoint = pre_step_cp
            if pre_step_cp is not None and last_frame.tick % CHECKPOINT_INTERVAL_TICKS == 0:
                checkpoint_to_persist = pre_step_cp
            await self._repo.persist_tick_frame(
                sim_session=sim_session,
                device_id_by_node_key=dev_by_key,
                frame=last_frame,
            )
            self._publish_blind_tick_event(sim_session, last_frame)

        if checkpoint_to_persist is not None:
            net = await self._repo.get_network(sim_session.simulated_network_id)
            if net is not None:
                self._save_session_checkpoint(net, sim_session.id, checkpoint_to_persist)

        # Blind observable intelligence hook (zero FaultSpec / FaultTruthRepository passed)
        if last_frame is not None and dev_by_key:
            has_degradation = any(
                n.operational_state != "UP" for n in last_frame.node_metrics
            ) or any(lk.effective_state != "UP" for lk in last_frame.link_statuses)
            if has_degradation or last_frame.tick % 5 == 0:
                from app.repositories.diagnostic_repo import DiagnosticRepository
                from app.services.intelligence_service import IntelligenceService

                diag_repo = DiagnosticRepository(self._session)
                recent_rows = await diag_repo.fetch_recent_metrics(
                    sim_session.id, limit=max(len(dev_by_key), 1)
                )
                if recent_rows:
                    intel = IntelligenceService(self._session, self._bus)
                    await intel.process_ingested_metrics(
                        mon_session=sim_session,
                        metrics=recent_rows,
                        enable_ml=False,
                        auto_correlate=True,
                    )
                    self._pending_intel_services.append(intel)

        entry.last_tick_monotonic = time.monotonic()
        return bounded, last_frame

    async def step_to_now(
        self,
        *,
        sim_session: MonitoringSession,
        entry: _CachedWorld,
        now_utc: datetime | None = None,
    ) -> tuple[int, bool, TickTelemetryFrame | None]:
        """Deterministically advance a RUNNING session up to MAX_CATCHUP_TICKS or auto-pause."""
        if sim_session.status != SessionStatus.RUNNING:
            return 0, False, entry.world.last_frame

        now = now_utc or datetime.now(UTC)
        last_act = sim_session.last_activity_at
        if last_act.tzinfo is None:
            last_act = last_act.replace(tzinfo=UTC)

        idle_seconds = max(0.0, (now - last_act).total_seconds())
        if idle_seconds >= IDLE_AUTO_PAUSE_SECONDS:
            sim_session.status = SessionStatus.PAUSED
            entry.world.set_status("PAUSED")
            if (
                sim_session.simulated_network_id is not None
                and entry.last_pre_step_checkpoint is not None
            ):
                net = await self._repo.get_network(sim_session.simulated_network_id)
                if net is not None:
                    self._save_session_checkpoint(
                        net, sim_session.id, entry.last_pre_step_checkpoint
                    )
            await self._session.flush()
            logger.info(
                "Simulation auto-paused after idle window",
                extra={
                    "context": {
                        "session_id": str(sim_session.id),
                        "idle_seconds": round(idle_seconds, 1),
                    }
                },
            )
            return 0, True, entry.world.last_frame

        # Use wall-clock elapsed since persisted last_activity_at so restart gaps are bounded
        elapsed_ms = idle_seconds * 1000.0 * sim_session.speed_multiplier
        missed = min(MAX_CATCHUP_TICKS, math.floor(elapsed_ms / sim_session.tick_interval_ms))
        if missed <= 0:
            return 0, False, entry.world.last_frame

        advanced, frame = await self._advance_ticks(
            sim_session=sim_session, entry=entry, count=missed
        )
        return advanced, False, frame

    # ------------------------------------------------------------------
    # Session Lifecycle & State
    # ------------------------------------------------------------------

    async def _build_session_state(
        self,
        sim_session: MonitoringSession,
        *,
        frame: TickTelemetryFrame | None,
        auto_paused: bool = False,
        ticks_advanced: int = 0,
    ) -> SessionStateResponse:
        assert sim_session.simulated_network_id is not None
        active_fault_count = await self._fault_truth.count_active_faults(sim_session.id)
        return SessionStateResponse(
            session_id=sim_session.id,
            network_id=sim_session.simulated_network_id,
            status=sim_session.status,
            current_tick=sim_session.current_tick,
            prng_seed=sim_session.prng_seed or 42,
            tick_interval_ms=sim_session.tick_interval_ms,
            speed_multiplier=sim_session.speed_multiplier,
            auto_paused=auto_paused,
            ticks_advanced=ticks_advanced,
            active_fault_count=active_fault_count,
            started_at=sim_session.started_at,
            last_activity_at=sim_session.last_activity_at,
            ended_at=sim_session.ended_at,
            node_metrics=list(frame.node_metrics) if frame is not None else [],
            link_statuses=list(frame.link_statuses) if frame is not None else [],
        )

    async def create_session(
        self,
        *,
        principal: ActorPrincipal,
        request: SessionCreateRequest,
        client_ip: str | None,
    ) -> SessionStateResponse:
        net = await self._repo.get_network(request.network_id)
        if net is None:
            raise NotFoundError("Simulated network not found.")
        self._assert_network_read(principal, net)

        seed = request.prng_seed if request.prng_seed is not None else net.default_seed
        sim_session = await self._repo.create_session(
            network_id=net.id,
            created_by_user_id=None if principal.is_demo else principal.user_id,
            is_demo_sandbox=principal.is_demo,
            prng_seed=seed,
            tick_interval_ms=request.tick_interval_ms,
            speed_multiplier=request.speed_multiplier,
            initial_status=SessionStatus.RUNNING if request.auto_start else SessionStatus.PAUSED,
        )
        entry, _, _ = await self._get_or_reconstruct_world(sim_session)

        ticks_advanced = 0
        frame: TickTelemetryFrame | None = None
        if request.auto_start:
            ticks_advanced, frame = await self._advance_ticks(
                sim_session=sim_session, entry=entry, count=1
            )

        await self._audit.record(
            actor_type=self._audit_actor_type(principal),
            actor_id=principal.subject_id,
            action="SIMULATION_SESSION_CREATED",
            resource_type="monitoring_sessions",
            resource_id=str(sim_session.id),
            ip_address=client_ip,
            metadata={"network_id": str(net.id), "seed": seed},
        )
        await self._session.commit()
        return await self._build_session_state(
            sim_session, frame=frame, ticks_advanced=ticks_advanced
        )

    async def list_sessions(
        self, *, principal: ActorPrincipal, limit: int = 50, offset: int = 0
    ) -> SessionListResponse:
        rows, total = await self._repo.list_sessions(
            owner_user_id=principal.user_id,
            is_admin=principal.is_admin,
            is_demo=principal.is_demo,
            limit=limit,
            offset=offset,
        )
        return SessionListResponse(
            items=[
                SessionSummaryResponse(
                    session_id=s.id,
                    network_id=s.simulated_network_id,  # type: ignore[arg-type]
                    status=s.status,
                    current_tick=s.current_tick,
                    prng_seed=s.prng_seed or 42,
                    tick_interval_ms=s.tick_interval_ms,
                    speed_multiplier=s.speed_multiplier,
                    is_demo_sandbox=s.is_demo_sandbox,
                    started_at=s.started_at,
                    last_activity_at=s.last_activity_at,
                    ended_at=s.ended_at,
                )
                for s in rows
            ],
            total=total,
            limit=limit,
            offset=offset,
        )

    async def get_session_state(
        self, *, principal: ActorPrincipal, session_id: UUID
    ) -> SessionStateResponse:
        sim_session = await self._repo.get_session(session_id)
        if sim_session is None:
            raise NotFoundError("Simulation session not found.")
        self._assert_session_access(principal, sim_session)

        entry, _, _ = await self._get_or_reconstruct_world(sim_session)
        ticks_advanced, auto_paused, frame = await self.step_to_now(
            sim_session=sim_session, entry=entry
        )
        if ticks_advanced > 0 or auto_paused:
            try:
                await self._session.commit()
            except Exception:
                self._discard_pending_intel_events()
                raise
            self._flush_pending_intel_events()
        return await self._build_session_state(
            sim_session,
            frame=frame,
            auto_paused=auto_paused,
            ticks_advanced=ticks_advanced,
        )

    async def control_session(
        self,
        *,
        principal: ActorPrincipal,
        session_id: UUID,
        request: SessionControlRequest,
    ) -> SessionStateResponse:
        sim_session = await self._repo.get_session(session_id)
        if sim_session is None:
            raise NotFoundError("Simulation session not found.")
        self._assert_session_access(principal, sim_session)

        entry, _, _ = await self._get_or_reconstruct_world(sim_session)
        ticks_advanced = 0
        frame = entry.world.last_frame

        if request.speed_multiplier is not None:
            sim_session.speed_multiplier = request.speed_multiplier

        action = request.action
        if action in {"START", "RESUME"}:
            if sim_session.status in {
                SessionStatus.STOPPED,
                SessionStatus.COMPLETED,
                SessionStatus.EXPIRED,
            }:
                raise ConflictError(
                    f"Cannot {action} a simulation in terminal status '{sim_session.status.value}'."
                )
            sim_session.status = SessionStatus.RUNNING
            sim_session.last_activity_at = datetime.now(UTC)
            entry.world.set_status("RUNNING")
            entry.last_tick_monotonic = time.monotonic()
        elif action == "PAUSE":
            if sim_session.status in {
                SessionStatus.STOPPED,
                SessionStatus.COMPLETED,
                SessionStatus.EXPIRED,
            }:
                raise ConflictError(
                    f"Cannot PAUSE a simulation in terminal status '{sim_session.status.value}'."
                )
            sim_session.status = SessionStatus.PAUSED
            sim_session.last_activity_at = datetime.now(UTC)
            entry.world.set_status("PAUSED")
            if (
                sim_session.simulated_network_id is not None
                and entry.last_pre_step_checkpoint is not None
            ):
                net = await self._repo.get_network(sim_session.simulated_network_id)
                if net is not None:
                    self._save_session_checkpoint(
                        net, sim_session.id, entry.last_pre_step_checkpoint
                    )
        elif action == "STEP":
            if sim_session.status in {
                SessionStatus.STOPPED,
                SessionStatus.COMPLETED,
                SessionStatus.EXPIRED,
            }:
                raise ConflictError("Cannot STEP a stopped simulation session.")
            ticks_advanced, frame = await self._advance_ticks(
                sim_session=sim_session, entry=entry, count=1
            )
        elif action == "STOP":
            if sim_session.status != SessionStatus.STOPPED:
                sim_session.status = SessionStatus.STOPPED
                sim_session.ended_at = datetime.now(UTC)
                sim_session.last_activity_at = sim_session.ended_at
                entry.world.set_status("STOPPED")
                if (
                    sim_session.simulated_network_id is not None
                    and entry.last_pre_step_checkpoint is not None
                ):
                    net = await self._repo.get_network(sim_session.simulated_network_id)
                    if net is not None:
                        self._save_session_checkpoint(
                            net, sim_session.id, entry.last_pre_step_checkpoint
                        )
                _cache_evict(sim_session.id)
                from app.services.intelligence_service import evict_session_detector

                evict_session_detector(sim_session.id)
        elif action == "RESET":
            from app.services.intelligence_service import evict_session_detector

            evict_session_detector(sim_session.id)
            await self._fault_truth.deactivate_all_for_session(
                sim_session.id, cleared_at_tick=sim_session.current_tick
            )
            await self._repo.clear_session_metrics(sim_session.id)
            if sim_session.simulated_network_id is not None:
                net = await self._repo.get_network(sim_session.simulated_network_id)
                if net is not None:
                    self._clear_session_checkpoint(net, sim_session.id)
            now = datetime.now(UTC)
            sim_session.current_tick = 0
            sim_session.status = SessionStatus.PAUSED
            sim_session.started_at = now
            sim_session.last_activity_at = now
            sim_session.ended_at = None
            entry.world.reset(seed=sim_session.prng_seed, started_at_utc=now)
            entry.world.set_status("PAUSED")
            entry.last_pre_step_checkpoint = None
            frame = None

        try:
            await self._session.commit()
        except Exception:
            self._discard_pending_intel_events()
            raise
        self._flush_pending_intel_events()
        return await self._build_session_state(
            sim_session, frame=frame, ticks_advanced=ticks_advanced
        )

    # ------------------------------------------------------------------
    # Isolated Fault Injection & Clearing (ADR-012)
    # ------------------------------------------------------------------

    async def inject_fault(
        self,
        *,
        principal: ActorPrincipal,
        session_id: UUID,
        request: FaultInjectRequest,
        client_ip: str | None,
    ) -> FaultInjectionReceiptResponse:
        sim_session = await self._repo.get_session(session_id)
        if sim_session is None:
            raise NotFoundError("Simulation session not found.")
        self._assert_session_access(principal, sim_session)
        if sim_session.status in {
            SessionStatus.STOPPED,
            SessionStatus.COMPLETED,
            SessionStatus.EXPIRED,
        }:
            raise ConflictError("Cannot inject a fault into a stopped simulation session.")

        entry, node_id_to_key, link_id_to_key = await self._get_or_reconstruct_world(sim_session)

        target_node_key: str | None = None
        target_link_key: str | None = None
        if request.target_node_id is not None:
            target_node_key = node_id_to_key.get(request.target_node_id)
            if target_node_key is None:
                raise NotFoundError("target_node_id does not belong to this simulation network.")
        if request.target_link_id is not None:
            target_link_key = link_id_to_key.get(request.target_link_id)
            if target_link_key is None:
                raise NotFoundError("target_link_id does not belong to this simulation network.")

        # Validate fault spec & target compatibility BEFORE writing to fault_scenarios
        try:
            probe_spec = FaultSpec(
                fault_id="pending-validation",
                fault_type=request.fault_type.value,
                target_node_key=target_node_key,
                target_link_key=target_link_key,
                parameters=request.parameters,
                injected_at_tick=sim_session.current_tick,
            )
            entry.world.inject_fault(probe_spec)
            entry.world.clear_fault("pending-validation")
        except (ValidationError, SimulationValidationError) as exc:
            raise NetPhantomError(
                code="INVALID_FAULT_SPEC",
                message=str(exc),
                status_code=422,
            ) from exc

        row = await self._fault_truth.create_fault(
            session_id=sim_session.id,
            fault_type=request.fault_type,
            parameters=request.parameters,
            injected_at_tick=sim_session.current_tick,
            target_node_id=request.target_node_id,
            target_link_id=request.target_link_id,
        )
        real_spec = probe_spec.model_copy(update={"fault_id": str(row.id)})
        entry.world.inject_fault(real_spec)
        sim_session.last_activity_at = datetime.now(UTC)

        # Audit strictly non-leaking mutation metadata (no hidden fault_type in observable logs)
        await self._audit.record(
            actor_type=self._audit_actor_type(principal),
            actor_id=principal.subject_id,
            action="SIMULATION_FAULT_INJECTED",
            resource_type="monitoring_sessions",
            resource_id=str(sim_session.id),
            ip_address=client_ip,
            metadata={"tick": sim_session.current_tick},
        )
        await self._session.commit()
        return FaultInjectionReceiptResponse(
            fault_handle_id=row.id,
            session_id=sim_session.id,
            injected_at_tick=row.injected_at_tick,
            is_active=row.is_active,
        )

    async def clear_fault(
        self,
        *,
        principal: ActorPrincipal,
        session_id: UUID,
        fault_id: UUID,
        client_ip: str | None,
    ) -> FaultClearReceiptResponse:
        sim_session = await self._repo.get_session(session_id)
        if sim_session is None:
            raise NotFoundError("Simulation session not found.")
        self._assert_session_access(principal, sim_session)

        row = await self._fault_truth.get_fault(session_id=sim_session.id, fault_id=fault_id)
        if row is None:
            raise NotFoundError("Fault handle not found for this simulation session.")

        entry, _, _ = await self._get_or_reconstruct_world(sim_session)
        await self._fault_truth.clear_fault(row, cleared_at_tick=sim_session.current_tick)
        entry.world.clear_fault(str(row.id))
        sim_session.last_activity_at = datetime.now(UTC)

        await self._audit.record(
            actor_type=self._audit_actor_type(principal),
            actor_id=principal.subject_id,
            action="SIMULATION_FAULT_CLEARED",
            resource_type="monitoring_sessions",
            resource_id=str(sim_session.id),
            ip_address=client_ip,
            metadata={"tick": sim_session.current_tick},
        )
        await self._session.commit()
        return FaultClearReceiptResponse(
            fault_handle_id=row.id,
            session_id=sim_session.id,
            cleared_at_tick=row.cleared_at_tick,
            is_active=row.is_active,
        )

    # ------------------------------------------------------------------
    # Observable Telemetry Retrieval (Strictly Blind)
    # ------------------------------------------------------------------

    async def list_session_telemetry(
        self,
        *,
        principal: ActorPrincipal,
        session_id: UUID,
        device_id: UUID | None = None,
        limit: int = 120,
        offset: int = 0,
    ) -> ObservableTelemetryListResponse:
        sim_session = await self._repo.get_session(session_id)
        if sim_session is None:
            raise NotFoundError("Simulation session not found.")
        self._assert_session_access(principal, sim_session)

        rows, total = await self._repo.list_session_metrics(
            session_id=sim_session.id,
            device_id=device_id,
            limit=limit,
            offset=offset,
        )
        items = [
            ObservableTelemetryItem(
                id=m.id,
                session_id=m.session_id,
                device_id=m.device_id,
                node_key=node_key,
                tick=m.sequence_no,
                recorded_at=m.recorded_at,
                latency_avg_ms=m.latency_avg_ms,
                latency_p95_ms=m.latency_p95_ms,
                jitter_ms=m.jitter_ms,
                packet_loss_pct=m.packet_loss_pct,
                gateway_rtt_ms=m.gateway_rtt_ms,
                gateway_loss_pct=m.gateway_loss_pct,
                dns_rtt_ms=m.dns_rtt_ms,
                dns_rcode=m.dns_rcode,
                dns_resolver=m.dns_resolver,
                internet_reachable=m.internet_reachable,
                throughput_rx_kbps=m.throughput_rx_kbps,
                throughput_tx_kbps=m.throughput_tx_kbps,
                interface_errors=m.interface_errors,
                link_utilization_pct=m.link_utilization_pct,
                connection_failures=m.connection_failures,
                probe_details=dict(m.probe_details or {}),
            )
            for m, node_key in rows
        ]
        return ObservableTelemetryListResponse(
            session_id=sim_session.id,
            items=items,
            total=total,
            limit=limit,
            offset=offset,
        )
