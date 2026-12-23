"""Aggregate versioned /api/v1 router."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.agents import router as agents_router
from app.api.v1.auth import router as auth_router
from app.api.v1.devices import router as devices_router
from app.api.v1.diagnostics import router as diagnostics_router
from app.api.v1.internal_tasks import router as internal_tasks_router
from app.api.v1.realtime import router as realtime_router
from app.api.v1.settings import router as settings_router
from app.api.v1.simulations import router as simulations_router
from app.api.v1.telemetry import router as telemetry_router

v1_router = APIRouter(prefix="/api/v1")
v1_router.include_router(auth_router)
v1_router.include_router(agents_router)
v1_router.include_router(devices_router)
v1_router.include_router(diagnostics_router)
v1_router.include_router(telemetry_router)
v1_router.include_router(settings_router)
v1_router.include_router(simulations_router)
v1_router.include_router(realtime_router)
v1_router.include_router(internal_tasks_router)
