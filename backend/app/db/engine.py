"""Async SQLAlchemy 2 PostgreSQL engine factory (never silently substitutes SQLite)."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import Settings, get_settings

_engine: AsyncEngine | None = None
_engine_url: str | None = None


def _validate_postgresql_url(url: str) -> None:
    if not url.startswith("postgresql"):
        raise ValueError(
            "NetPhantom requires PostgreSQL (DEC-001). Non-PostgreSQL DATABASE_URL rejected."
        )


def get_engine(settings: Settings | None = None) -> AsyncEngine:
    """Return process-scoped async PostgreSQL engine with Embarko-friendly bounded pooling."""
    global _engine, _engine_url
    cfg = settings or get_settings()
    url = cfg.database_url.get_secret_value()
    _validate_postgresql_url(url)

    if _engine is None or _engine_url != url:
        if cfg.app_env == "test":
            _engine = create_async_engine(url, poolclass=NullPool, echo=False)
        else:
            _engine = create_async_engine(
                url,
                pool_size=5,
                max_overflow=5,
                pool_pre_ping=True,
                echo=False,
            )
        _engine_url = url
    return _engine


def get_session_factory(settings: Settings | None = None) -> async_sessionmaker[AsyncSession]:
    """Build async session factory bound to the active PostgreSQL engine."""
    return async_sessionmaker(
        bind=get_engine(settings),
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


async def dispose_engine() -> None:
    """Cleanly dispose async connection pool on shutdown or test teardown."""
    global _engine, _engine_url
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _engine_url = None
