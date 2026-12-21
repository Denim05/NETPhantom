"""Automated tests for Milestone 3.4 Deployment Optimizations (OPT-DEC-01 through OPT-DEC-04)."""

from __future__ import annotations

import ast
import asyncio
import ssl
import sys
import time
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from sqlalchemy.pool import QueuePool

from app.ai_engine.runtime import LazyGeminiClientProvider, run_serialized_ml_training
from app.core.config import Settings
from app.core.memory_monitor import capture_memory_snapshot
from app.core.security import (
    ARGON2_MEMORY_COST_KIB,
    ARGON2_PARALLELISM,
    ARGON2_TIME_COST,
    TIMING_EQUALIZER_ARGON2ID_HASH,
    hash_password,
    verify_password,
    verify_password_bounded,
)
from app.db.engine import dispose_engine, get_engine, normalize_postgresql_connection
from app.factory import create_app

BACKEND_ROOT = Path(__file__).resolve().parents[1]


# --- OPT-DEC-01: PostgreSQL Connection, TLS, Timeout, Pooling & PgBouncer Hardening ---


def test_normalize_postgresql_url_strips_sslmode_and_builds_strict_tls() -> None:
    url, connect_args = normalize_postgresql_connection(
        "postgres://user:pass@ep-demo.neon.tech:5432/neondb?sslmode=require&channel_binding=require",
        app_env="production",
    )
    assert url == "postgresql+asyncpg://user:pass@ep-demo.neon.tech:5432/neondb"
    assert "sslmode" not in url
    assert "channel_binding" not in url
    assert connect_args["timeout"] == 5.0
    assert connect_args["command_timeout"] == 15.0

    ssl_ctx = connect_args["ssl"]
    assert isinstance(ssl_ctx, ssl.SSLContext)
    assert ssl_ctx.verify_mode == ssl.CERT_REQUIRED
    assert ssl_ctx.check_hostname is True
    assert ssl_ctx.minimum_version == ssl.TLSVersion.TLSv1_2


def test_normalize_postgresql_verify_ca_and_pgbouncer_compat() -> None:
    url, connect_args = normalize_postgresql_connection(
        "postgresql://user:pass@pooler.supabase.com:6543/postgres?sslmode=verify-ca&pgbouncer=true&application_name=netphantom",
        app_env="production",
        connect_timeout=4.0,
        command_timeout=12.0,
    )
    assert url == "postgresql+asyncpg://user:pass@pooler.supabase.com:6543/postgres?application_name=netphantom"
    ssl_ctx = connect_args["ssl"]
    assert isinstance(ssl_ctx, ssl.SSLContext)
    assert ssl_ctx.verify_mode == ssl.CERT_REQUIRED
    assert ssl_ctx.check_hostname is False
    assert connect_args["statement_cache_size"] == 0
    assert connect_args["prepared_statement_cache_size"] == 0
    assert connect_args["timeout"] == 4.0
    assert connect_args["command_timeout"] == 12.0


def test_normalize_postgresql_enforces_tls_in_production_and_rejects_weak_modes() -> None:
    # Bare production URL defaults strictly to verify-full TLS
    _, prod_args = normalize_postgresql_connection(
        "postgresql+asyncpg://user:pass@db.example.com:5432/app",
        app_env="production",
    )
    assert isinstance(prod_args["ssl"], ssl.SSLContext)
    assert prod_args["ssl"].check_hostname is True

    # Disabling TLS in staging/production is strictly rejected
    with pytest.raises(ValueError, match="prohibited"):
        normalize_postgresql_connection(
            "postgresql+asyncpg://user:pass@db.example.com:5432/app?sslmode=disable",
            app_env="production",
        )

    # Weak or ambiguous modes are rejected
    for weak in ("allow", "prefer", "no-verify"):
        with pytest.raises(ValueError, match="Unsupported PostgreSQL SSL mode"):
            normalize_postgresql_connection(
                f"postgresql+asyncpg://user:pass@db.example.com:5432/app?sslmode={weak}",
                app_env="development",
            )

    # Non-PostgreSQL URLs are always rejected (DEC-001)
    with pytest.raises(ValueError, match="PostgreSQL"):
        normalize_postgresql_connection("sqlite+aiosqlite:///./forbidden.db", app_env="development")


async def test_engine_uses_approved_bounded_pool_defaults() -> None:
    cfg = Settings(app_env="development")
    assert cfg.db_pool_size == 2
    assert cfg.db_max_overflow == 3
    assert cfg.db_pool_recycle_seconds == 300
    assert cfg.db_pool_timeout_seconds == 10.0
    assert cfg.db_connect_timeout_seconds == 5.0
    assert cfg.db_command_timeout_seconds == 15.0

    engine = get_engine(cfg)
    try:
        pool = engine.sync_engine.pool
        assert isinstance(pool, QueuePool)
        assert pool.size() == 2
        assert pool._max_overflow == 3
        assert pool._recycle == 300
        assert pool._timeout == 10.0
        assert pool._pre_ping is True
    finally:
        await dispose_engine()


# --- OPT-DEC-02: Argon2id m=19456, Precomputed Equalizer & Bounded Concurrency ---


def test_argon2id_owasp_parameters_and_legacy_64mb_regression() -> None:
    assert ARGON2_MEMORY_COST_KIB == 19456
    assert ARGON2_TIME_COST == 2
    assert ARGON2_PARALLELISM == 1

    new_hash = hash_password("OperatorPass!2026")
    assert new_hash.startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    assert verify_password("OperatorPass!2026", new_hash) is True
    assert verify_password("WrongPass!2026", new_hash) is False

    # Static equalizer hash must match OWASP Argon2id params and reject arbitrary passwords
    assert TIMING_EQUALIZER_ARGON2ID_HASH.startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    assert verify_password("AnyAttemptedPassword!2026", TIMING_EQUALIZER_ARGON2ID_HASH) is False

    # Existing legacy 64 MiB hashes must continue verifying seamlessly
    legacy_hasher = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=1)
    legacy_hash = legacy_hasher.hash("LegacyOperator!2026")
    assert legacy_hash.startswith("$argon2id$v=19$m=65536,t=2,p=1$")
    assert verify_password("LegacyOperator!2026", legacy_hash) is True
    assert verify_password("WrongLegacy!2026", legacy_hash) is False


async def test_bounded_password_verification_enforces_concurrency_cap() -> None:
    pw_hash = hash_password("ConcurrentAuth!2026")
    active = 0
    peak_active = 0

    def tracked_verify(plain: str, stored: str) -> bool:
        nonlocal active, peak_active
        active += 1
        peak_active = max(peak_active, active)
        time.sleep(0.03)
        try:
            return verify_password(plain, stored)
        finally:
            active -= 1

    with patch("app.core.security.verify_password", side_effect=tracked_verify):
        results = await asyncio.gather(
            *(
                verify_password_bounded("ConcurrentAuth!2026", pw_hash, max_concurrent=1)
                for _ in range(4)
            )
        )

    assert results == [True] * 4
    assert peak_active == 1

    # Also confirm configurable cap > 1 bounds cleanly when raised for larger hosts
    active = 0
    peak_active = 0
    with patch("app.core.security.verify_password", side_effect=tracked_verify):
        results2 = await asyncio.gather(
            *(
                verify_password_bounded("ConcurrentAuth!2026", pw_hash, max_concurrent=2)
                for _ in range(6)
            )
        )
    assert results2 == [True] * 6
    assert peak_active <= 2


# --- OPT-DEC-03 & OPT-DEC-04: Zero Pandas, Lazy ML/SDK, Serialized Training & Memory Monitor ---


def test_no_pandas_or_eager_ml_sdk_imports_in_backend_app() -> None:
    """Enforce OPT-DEC-03 (no pandas) and OPT-DEC-04 (no top-level google-genai/sklearn)."""
    forbidden_anywhere = {"pandas"}
    forbidden_top_level = {"sklearn", "google"}

    for py_file in (BACKEND_ROOT / "app").rglob("*.py"):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert alias.name.split(".")[0] not in forbidden_anywhere, (
                        f"pandas in {py_file}"
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert node.module.split(".")[0] not in forbidden_anywhere, (
                    f"pandas in {py_file}"
                )

        # Top-level module body must never eagerly import sklearn or google-genai
        for stmt in tree.body:
            if isinstance(stmt, ast.Import):
                for alias in stmt.names:
                    assert alias.name.split(".")[0] not in forbidden_top_level, (
                        f"Eager {alias.name} import in {py_file}"
                    )
            elif isinstance(stmt, ast.ImportFrom) and stmt.module:
                assert stmt.module.split(".")[0] not in forbidden_top_level, (
                    f"Eager {stmt.module} import in {py_file}"
                )


def test_startup_does_not_load_pandas_sklearn_or_genai_sdk() -> None:
    cfg = Settings(app_env="test", gemini_api_key="")
    client = TestClient(create_app(cfg))
    assert client.get("/health/live").status_code == 200
    assert "pandas" not in sys.modules
    assert "sklearn" not in sys.modules
    assert "google.genai" not in sys.modules


async def test_lazy_gemini_provider_optional_fallback_redaction_and_timeout() -> None:
    unconfigured = LazyGeminiClientProvider(api_key="", timeout_seconds=5.0, max_concurrent=2)
    assert unconfigured.is_configured is False
    assert unconfigured.get_client() is None
    assert await unconfigured.execute_bounded(lambda _c: "never-called") is None
    assert unconfigured.is_sdk_loaded is False

    secret_val = "AIzaSyDoNotLeakInRepr1234567890"
    configured = LazyGeminiClientProvider(
        api_key=secret_val,
        model="gemini-2.5-flash",
        timeout_seconds=3.0,
        max_concurrent=1,
    )
    assert secret_val not in repr(configured)
    assert configured.is_configured is True

    # Inject mock client to verify concurrency bound and timeout without requiring live API key
    configured._client = object()
    active = 0
    peak_active = 0

    def slow_call(_client: Any) -> str:
        nonlocal active, peak_active
        active += 1
        peak_active = max(peak_active, active)
        time.sleep(0.03)
        try:
            return "ok"
        finally:
            active -= 1

    outs = await asyncio.gather(*(configured.execute_bounded(slow_call) for _ in range(3)))
    assert outs == ["ok", "ok", "ok"]
    assert peak_active == 1

    # Verify hard request timeout is enforced
    configured.timeout_seconds = 0.05
    with pytest.raises(TimeoutError):
        await configured.execute_bounded(lambda _c: time.sleep(0.25))


async def test_ml_training_serialized_by_semaphore_one() -> None:
    active = 0
    peak_active = 0

    def fake_isolation_forest_fit(idx: int) -> int:
        nonlocal active, peak_active
        active += 1
        peak_active = max(peak_active, active)
        time.sleep(0.03)
        try:
            return idx * 2
        finally:
            active -= 1

    results = await asyncio.gather(
        *(run_serialized_ml_training(fake_isolation_forest_fit, i) for i in range(4))
    )
    assert results == [0, 2, 4, 6]
    assert peak_active == 1


def test_memory_monitor_and_authenticated_maintenance_snapshot() -> None:
    snap = capture_memory_snapshot()
    expected_keys = {
        "vm_rss_mib",
        "vm_hwm_mib",
        "rss_anon_mib",
        "rss_file_mib",
        "cgroup_current_mib",
        "cgroup_peak_mib",
        "cgroup_limit_mib",
        "cgroup_utilization_pct",
    }
    assert set(snap.keys()) == expected_keys

    cfg = Settings(app_env="test", cron_secret="opt-test-cron-secret")
    client = TestClient(create_app(cfg))

    # Public /health/live must NOT expose internal memory details
    live = client.get("/health/live")
    assert live.status_code == 200
    assert "memory_snapshot" not in live.json()

    # CRON_SECRET-authenticated maintenance endpoint includes memory_snapshot
    maint = client.get(
        "/api/v1/internal/tasks/maintenance",
        headers={"Authorization": "Bearer opt-test-cron-secret"},
    )
    assert maint.status_code == 200
    assert "memory_snapshot" in maint.json()
    assert set(maint.json()["memory_snapshot"].keys()) == expected_keys
