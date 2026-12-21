"""Authentication, session profile, and Demo Sandbox Pydantic v2 schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.common import StrictSchema


class LoginRequest(StrictSchema):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=256)


class SessionPermissions(BaseModel):
    can_access_real_agents: bool
    can_enroll_agents: bool
    can_run_simulations: bool
    can_use_phantom_ai: bool
    can_modify_settings: bool
    can_view_audit_logs: bool


class AuthSessionResponse(BaseModel):
    session_mode: Literal["OPERATOR", "DEMO_SANDBOX"]
    role: Literal["admin", "operator", "demo_viewer"]
    user_id: UUID | None = None
    email: str | None = None
    display_name: str
    expires_at: datetime
    permissions: SessionPermissions


class LogoutResponse(BaseModel):
    status: Literal["logged_out"] = "logged_out"
