"""ISOLATED Ground-Truth Fault Repository (SIM-008, ADR-012).

ARCHITECTURAL BOUNDARY:
This module MAY ONLY be imported by `SimulationService` and offline CI benchmark harnesses.
`app.ai_engine`, `DiagnosticService`, `TelemetryService`, and observable API serializers
MUST NEVER import this module or `FaultScenario` during telemetry/RCA serving.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import FaultType
from app.models.simulation import FaultScenario


class FaultTruthRepository:
    """Read/write persistence strictly for hidden simulation ground-truth faults."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create_fault(
        self,
        *,
        session_id: UUID,
        fault_type: FaultType,
        parameters: dict[str, Any],
        injected_at_tick: int,
        target_node_id: UUID | None = None,
        target_link_id: UUID | None = None,
    ) -> FaultScenario:
        row = FaultScenario(
            session_id=session_id,
            target_node_id=target_node_id,
            target_link_id=target_link_id,
            fault_type=fault_type,
            parameters=dict(parameters),
            injected_at_tick=injected_at_tick,
            cleared_at_tick=None,
            is_active=True,
        )
        self._session.add(row)
        await self._session.flush()
        return row

    async def get_fault(self, *, session_id: UUID, fault_id: UUID) -> FaultScenario | None:
        stmt = select(FaultScenario).where(
            FaultScenario.id == fault_id,
            FaultScenario.session_id == session_id,
        )
        res = await self._session.execute(stmt)
        return res.scalar_one_or_none()

    async def list_active_faults(self, session_id: UUID) -> list[FaultScenario]:
        stmt = (
            select(FaultScenario)
            .where(FaultScenario.session_id == session_id, FaultScenario.is_active.is_(True))
            .order_by(FaultScenario.injected_at_tick.asc(), FaultScenario.created_at.asc())
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def list_all_faults(self, session_id: UUID) -> list[FaultScenario]:
        """Return complete ordered fault schedule strictly for deterministic restart replay."""
        stmt = (
            select(FaultScenario)
            .where(FaultScenario.session_id == session_id)
            .order_by(FaultScenario.injected_at_tick.asc(), FaultScenario.created_at.asc())
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().all())

    async def count_active_faults(self, session_id: UUID) -> int:
        stmt = select(func.count(FaultScenario.id)).where(
            FaultScenario.session_id == session_id,
            FaultScenario.is_active.is_(True),
        )
        res = await self._session.execute(stmt)
        return int(res.scalar_one())

    async def clear_fault(self, fault: FaultScenario, *, cleared_at_tick: int) -> FaultScenario:
        """Idempotently mark an active fault inactive at cleared_at_tick."""
        if fault.is_active:
            fault.is_active = False
            fault.cleared_at_tick = cleared_at_tick
            await self._session.flush()
        return fault

    async def deactivate_all_for_session(self, session_id: UUID, *, cleared_at_tick: int) -> int:
        active = await self.list_active_faults(session_id)
        for row in active:
            row.is_active = False
            row.cleared_at_tick = cleared_at_tick
        if active:
            await self._session.flush()
        return len(active)
