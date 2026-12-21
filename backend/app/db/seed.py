"""Idempotent initial admin operator bootstrap helper (reads exclusively from env vars)."""

from __future__ import annotations

import os

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.enums import UserRole
from app.models.user import User


async def bootstrap_admin_if_configured(session: AsyncSession) -> bool:
    """Create initial admin operator once when ADMIN_BOOTSTRAP_* env vars are supplied.

    Returns True if a new operator account was created, False if skipped or already present.
    Never uses hardcoded fallback credentials.
    """
    email = os.environ.get("ADMIN_BOOTSTRAP_EMAIL", "").strip().lower()
    password = os.environ.get("ADMIN_BOOTSTRAP_PASSWORD", "").strip()
    if not email or not password:
        return False

    existing = await session.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none() is not None:
        return False

    user = User(
        email=email,
        display_name="NetPhantom Operator",
        password_hash=hash_password(password),
        role=UserRole.ADMIN,
        is_active=True,
    )
    session.add(user)
    await session.commit()
    return True
