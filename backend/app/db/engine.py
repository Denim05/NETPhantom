"""Async SQLAlchemy 2 PostgreSQL engine factory (DEC-001, OPT-DEC-01).

Never silently substitutes SQLite. Normalizes libpq SSL URL parameters (?sslmode=...) into
strict TLSv1.2+ SSLContext objects for asyncpg, enforces connect/command timeouts, bounds
connection pooling for 256 MB runtimes, and supports PgBouncer transaction pooling.
"""

from __future__ import annotations

import ssl
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import Settings, get_settings

_engine: AsyncEngine | None = None
_engine_key: tuple[object, ...] | None = None

_STRIPPED_ASYNCPG_QUERY_KEYS = frozenset(
    {"sslmode", "ssl", "sslrootcert", "channel_binding", "pgbouncer"}
)
_SUPPORTED_SSL_MODES = frozenset({"verify-full", "verify-ca", "require", "disable"})


def _validate_postgresql_url(url: str) -> None:
    if not url.startswith(("postgresql+asyncpg://", "postgresql://", "postgres://")):
        raise ValueError(
            "NetPhantom requires PostgreSQL (DEC-001). Non-PostgreSQL DATABASE_URL rejected."
        )


def _build_strict_ssl_context(*, verify_hostname: bool, cafile: str | None) -> ssl.SSLContext:
    ctx = ssl.create_default_context(cafile=cafile if cafile else None)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.verify_mode = ssl.CERT_REQUIRED
    ctx.check_hostname = verify_hostname
    return ctx


def normalize_postgresql_connection(
    raw_url: str,
    *,
    app_env: str,
    db_ssl_mode: str = "auto",
    db_ssl_root_cert: str = "",
    connect_timeout: float = 5.0,
    command_timeout: float = 15.0,
    pgbouncer_compat: bool = False,
) -> tuple[str, dict[str, Any]]:
    """Normalize PostgreSQL URL & libpq TLS params into asyncpg-safe URL and connect_args.

    Security invariants:
    - Rejects non-PostgreSQL URLs (never silently falls back to SQLite).
    - Never weakens TLS certificate verification; `require` upgrades to verified TLSv1.2+.
    - Rejects `disable` / plaintext SSL mode in `production` and `staging`.
    - Rejects unsupported or ambiguous SSL modes (`allow`, `prefer`, etc.).
    """
    _validate_postgresql_url(raw_url)
    parts = urlsplit(raw_url)
    scheme = "postgresql+asyncpg" if parts.scheme in ("postgresql", "postgres") else parts.scheme

    query_items = parse_qsl(parts.query, keep_blank_values=True)
    extracted: dict[str, str] = {}
    remaining: list[tuple[str, str]] = []
    for k, v in query_items:
        kl = k.lower()
        if kl in _STRIPPED_ASYNCPG_QUERY_KEYS:
            extracted[kl] = v.strip()
        else:
            remaining.append((k, v))

    normalized_url = urlunsplit(
        (scheme, parts.netloc, parts.path, urlencode(remaining), parts.fragment)
    )

    url_ssl_raw = extracted.get("sslmode") or extracted.get("ssl") or ""
    url_ssl_norm = url_ssl_raw.lower()
    if url_ssl_norm == "true":
        url_ssl_norm = "verify-full"
    elif url_ssl_norm == "false":
        url_ssl_norm = "disable"

    cfg_ssl_norm = db_ssl_mode.strip().lower()
    effective_ssl_mode: str | None
    if cfg_ssl_norm != "auto":
        effective_ssl_mode = cfg_ssl_norm
    elif url_ssl_norm:
        effective_ssl_mode = url_ssl_norm
    elif app_env in ("production", "staging"):
        effective_ssl_mode = "verify-full"
    else:
        effective_ssl_mode = None

    connect_args: dict[str, Any] = {
        "timeout": connect_timeout,
        "command_timeout": command_timeout,
    }

    cafile = db_ssl_root_cert.strip() or extracted.get("sslrootcert", "").strip() or None

    if effective_ssl_mode is not None:
        if effective_ssl_mode not in _SUPPORTED_SSL_MODES:
            raise ValueError(
                f"Unsupported PostgreSQL SSL mode '{effective_ssl_mode}'. "
                "Use verify-full, verify-ca, require, or (dev/test only) disable."
            )
        if effective_ssl_mode == "disable":
            if app_env in ("production", "staging"):
                raise ValueError(
                    "Disabling PostgreSQL TLS is prohibited in staging/production environments."
                )
            connect_args["ssl"] = False
        elif effective_ssl_mode in ("verify-full", "require"):
            # Upgrade `require` to verified TLSv1.2+ with CA + hostname checks (never weaken TLS)
            connect_args["ssl"] = _build_strict_ssl_context(verify_hostname=True, cafile=cafile)
        elif effective_ssl_mode == "verify-ca":
            connect_args["ssl"] = _build_strict_ssl_context(verify_hostname=False, cafile=cafile)

    url_pgbouncer = extracted.get("pgbouncer", "").lower() in ("true", "1", "yes")
    if pgbouncer_compat or url_pgbouncer:
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_cache_size"] = 0

    return normalized_url, connect_args


def get_engine(settings: Settings | None = None) -> AsyncEngine:
    """Return process-scoped async PostgreSQL engine with Embarko-hardened pooling & TLS."""
    global _engine, _engine_key
    cfg = settings or get_settings()
    raw_url = cfg.database_url.get_secret_value()
    normalized_url, connect_args = normalize_postgresql_connection(
        raw_url,
        app_env=cfg.app_env,
        db_ssl_mode=cfg.db_ssl_mode,
        db_ssl_root_cert=cfg.db_ssl_root_cert,
        connect_timeout=cfg.db_connect_timeout_seconds,
        command_timeout=cfg.db_command_timeout_seconds,
        pgbouncer_compat=cfg.db_pgbouncer_compat,
    )

    cache_key: tuple[object, ...] = (
        cfg.app_env,
        normalized_url,
        cfg.db_pool_size,
        cfg.db_max_overflow,
        cfg.db_pool_recycle_seconds,
        cfg.db_pool_timeout_seconds,
        cfg.db_connect_timeout_seconds,
        cfg.db_command_timeout_seconds,
        cfg.db_ssl_mode,
        cfg.db_ssl_root_cert,
        cfg.db_pgbouncer_compat,
    )

    if _engine is None or _engine_key != cache_key:
        if cfg.app_env == "test":
            _engine = create_async_engine(
                normalized_url,
                poolclass=NullPool,
                connect_args=connect_args,
                echo=False,
            )
        else:
            _engine = create_async_engine(
                normalized_url,
                pool_size=cfg.db_pool_size,
                max_overflow=cfg.db_max_overflow,
                pool_recycle=cfg.db_pool_recycle_seconds,
                pool_timeout=cfg.db_pool_timeout_seconds,
                pool_pre_ping=True,
                connect_args=connect_args,
                echo=False,
            )
        _engine_key = cache_key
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
    global _engine, _engine_key
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _engine_key = None
