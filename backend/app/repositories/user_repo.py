"""Operator user persistence repository."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_by_email(self, email: str) -> User | None:
        normalized = email.strip().lower()
        res = await self._session.execute(select(User).where(User.email == normalized))
        return res.scalar_one_or_none()

    async def get_by_id(self, user_id: UUID) -> User | None:
        res = await self._session.execute(select(User).where(User.id == user_id))
        return res.scalar_one_or_none()

    async def update_preferences(self, user: User, updates: dict[str, Any]) -> User:
        merged = dict(user.preferences or {})
        merged.update(updates)
        user.preferences = merged
        await self._session.flush()
        return user
