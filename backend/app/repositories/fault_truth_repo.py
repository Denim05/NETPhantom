"""ISOLATED Ground-Truth Fault Repository (SIM-008, ADR-012).

ARCHITECTURAL BOUNDARY:
This module MAY ONLY be imported by `SimulationService` and offline CI benchmark harnesses.
`app.ai_engine` and `DiagnosticService` MUST NEVER import this module during RCA inference.
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.simulation import FaultScenario


class FaultTruthRepository:
    """Read/write persistence strictly for hidden simulation ground-truth faults."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_active_faults(self, session_id: UUID) -> list[FaultScenario]:
        stmt = (
            select(FaultScenario)
            .where(FaultScenario.session_id == session_id, FaultScenario.is_active.is_(True))
            .order_by(FaultScenario.injected_at_tick.asc())
        )
        result = await self._session.execute(stmt)
        return list(result.scalars().all())
