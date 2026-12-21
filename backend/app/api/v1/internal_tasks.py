"""CRON_SECRET-authenticated scheduled maintenance routes (Embarko schedules per ADR-014)."""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, cast

from fastapi import APIRouter, Depends, Header
from sqlalchemy import CursorResult, Result, delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AuthenticationError
from app.core.memory_monitor import capture_memory_snapshot
from app.core.security import verify_cron_secret
from app.db.session import get_db_session
from app.models.agent import AgentRegistration
from app.models.enums import AgentStatus, DataSourceType, SessionStatus
from app.models.telemetry import MonitoringSession, NetworkMetric

router = APIRouter(prefix="/internal/tasks", tags=["internal-tasks"])
logger = logging.getLogger("netphantom.maintenance")


def _rowcount(result: Result[Any]) -> int:
    return int(cast(CursorResult[Any], result).rowcount or 0)


@router.get("/maintenance")
async def run_maintenance(
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
) -> dict[str, object]:
    """Execute stale agent sweep, idle simulation pause, and bounded telemetry retention pruning."""
    presented = ""
    if authorization and authorization.startswith("Bearer "):
        presented = authorization.removeprefix("Bearer ").strip()

    configured = settings.cron_secret.get_secret_value().strip()
    if not verify_cron_secret(presented, configured):
        raise AuthenticationError("Valid CRON_SECRET bearer token is required.")

    now = datetime.now(UTC)

    # 1. Mark local agents missing > 30s heartbeat as OFFLINE (never fabricating telemetry)
    stale_agent_cutoff = now - timedelta(seconds=30)
    stale_agents_res = await session.execute(
        update(AgentRegistration)
        .where(
            AgentRegistration.status == AgentStatus.ONLINE,
            AgentRegistration.last_heartbeat_at < stale_agent_cutoff,
        )
        .values(status=AgentStatus.OFFLINE)
    )

    # 2. Auto-pause simulated sessions idle > 15 minutes (SIM-009, RSK-010)
    idle_sim_cutoff = now - timedelta(minutes=15)
    paused_sims_res = await session.execute(
        update(MonitoringSession)
        .where(
            MonitoringSession.source_type == DataSourceType.SIMULATED_ENGINE,
            MonitoringSession.status == SessionStatus.RUNNING,
            MonitoringSession.last_activity_at < idle_sim_cutoff,
        )
        .values(status=SessionStatus.PAUSED)
    )

    # 3. Retention pruning (NFR-009: 7d real raw metrics, 72h simulated raw metrics)
    real_cutoff = now - timedelta(days=7)
    sim_cutoff = now - timedelta(hours=72)
    pruned_real_res = await session.execute(
        delete(NetworkMetric).where(
            NetworkMetric.source_type == DataSourceType.REAL_AGENT,
            NetworkMetric.recorded_at < real_cutoff,
        )
    )
    pruned_sim_res = await session.execute(
        delete(NetworkMetric).where(
            NetworkMetric.source_type == DataSourceType.SIMULATED_ENGINE,
            NetworkMetric.recorded_at < sim_cutoff,
        )
    )
    await session.commit()

    memory_snapshot = capture_memory_snapshot()
    logger.info(
        "maintenance_completed",
        extra={
            "context": {
                "agents_marked_offline": _rowcount(stale_agents_res),
                "simulations_auto_paused": _rowcount(paused_sims_res),
                "pruned_real_metrics": _rowcount(pruned_real_res),
                "pruned_sim_metrics": _rowcount(pruned_sim_res),
                "memory_snapshot": memory_snapshot,
            }
        },
    )

    return {
        "status": "ok",
        "executed_at": now.isoformat().replace("+00:00", "Z"),
        "agents_marked_offline": _rowcount(stale_agents_res),
        "simulations_auto_paused": _rowcount(paused_sims_res),
        "pruned_real_metrics": _rowcount(pruned_real_res),
        "pruned_sim_metrics": _rowcount(pruned_sim_res),
        "memory_snapshot": memory_snapshot,
    }
