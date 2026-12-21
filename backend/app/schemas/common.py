"""Shared Pydantic v2 API DTO primitives."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict

SourceTypeLiteral = Literal["REAL_AGENT", "SIMULATED_ENGINE"]


class StrictSchema(BaseModel):
    """Base schema rejecting unknown/unexpected client fields."""

    model_config = ConfigDict(extra="forbid")
