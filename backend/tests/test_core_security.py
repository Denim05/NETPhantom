"""Automated tests for Milestone 3.2 backend core security, middleware, validation, and probes."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.errors import AuthenticationError
from app.core.logging import scrub_sensitive_data
from app.core.middleware import SlidingWindowRateLimiter
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_agent_token,
    hash_password,
    verify_agent_token,
    verify_cron_secret,
    verify_password,
)
from app.core.validation import validate_probe_target
from app.db.engine import _validate_postgresql_url
from app.factory import create_app


def test_argon2id_password_hashing_and_verification() -> None:
    hashed = hash_password("StrongPass!2026")
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPass!2026", hashed) is True
    assert verify_password("WrongPass!2026", hashed) is False

    with pytest.raises(ValueError, match="at least 8"):
        hash_password("short")


def test_jwt_create_decode_and_tamper_rejection() -> None:
    secret = "unit-test-jwt-secret-key-with-32-plus-bytes!!"
    token = create_access_token(
        subject="user-123",
        role="operator",
        secret_key=secret,
        ttl_minutes=30,
        session_mode="OPERATOR",
    )
    decoded = decode_access_token(token, secret)
    assert decoded["sub"] == "user-123"
    assert decoded["role"] == "operator"
    assert decoded["mode"] == "OPERATOR"

    with pytest.raises(AuthenticationError):
        decode_access_token(token, "wrong-secret-key-with-32-plus-bytes-!!")


def test_agent_token_entropy_hash_and_constant_time_verify() -> None:
    raw, token_hash, prefix = generate_agent_token()
    assert raw.startswith("np_agt_")
    assert len(raw) >= 70
    assert len(token_hash) == 64
    assert raw.startswith(prefix)
    assert verify_agent_token(raw, token_hash) is True
    assert verify_agent_token(raw + "x", token_hash) is False
    assert verify_agent_token("invalid_prefix_token", token_hash) is False


def test_verify_cron_secret() -> None:
    assert verify_cron_secret("cron-secret-123", "cron-secret-123") is True
    assert verify_cron_secret("wrong", "cron-secret-123") is False
    assert verify_cron_secret("", "") is False


def test_probe_target_validation_blocks_ssrf_and_injection() -> None:
    assert validate_probe_target("1.1.1.1") == "1.1.1.1"
    assert validate_probe_target("Example.COM") == "example.com"
    assert validate_probe_target("192.168.1.1", allow_private_lan=True) == "192.168.1.1"

    blocked_inputs = [
        "169.254.169.254",  # Cloud metadata SSRF
        "127.0.0.1",  # Loopback
        "fe80::1",  # IPv6 link-local
        "192.168.1.1",  # Private LAN blocked by default for external probes
        "8.8.8.8 && netsh interface set",  # Command injection
        "example.com; rm -rf /",  # Command injection
        "https://example.com",  # Scheme not allowed
        "localhost",  # Non-FQDN
        "",
    ]
    for bad in blocked_inputs:
        with pytest.raises(ValueError):
            validate_probe_target(bad)


def test_non_postgresql_database_url_rejected() -> None:
    with pytest.raises(ValueError, match="PostgreSQL"):
        _validate_postgresql_url("sqlite+aiosqlite:///./local.db")


def test_log_secret_scrubbing() -> None:
    scrubbed = scrub_sensitive_data(
        {
            "authorization": "Bearer eyJhbGciOiJIUzI1NiJ9.secret",
            "gemini_api_key": "AIzaSyFakeKeyValueForScrubTest",
            "nested": {
                "password": "my-secret-password",
                "note": "Received token np_agt_1234567890abcdef from host",
            },
            "safe_field": "18.4 ms",
        }
    )
    assert scrubbed["authorization"] == "[REDACTED]"
    assert scrubbed["gemini_api_key"] == "[REDACTED]"
    assert scrubbed["nested"]["password"] == "[REDACTED]"
    assert "1234567890abcdef" not in scrubbed["nested"]["note"]
    assert scrubbed["safe_field"] == "18.4 ms"


def test_rate_limiter_enforces_window() -> None:
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
    assert limiter.check("ip-1")[0] is True
    assert limiter.check("ip-1")[0] is True
    allowed, retry_after = limiter.check("ip-1")
    assert allowed is False
    assert retry_after >= 1


def test_security_headers_and_body_size_guard() -> None:
    cfg = Settings(app_env="test", cron_secret="test-cron-secret-value")
    client = TestClient(create_app(cfg))

    live = client.get("/health/live")
    assert live.status_code == 200
    assert live.headers["X-Content-Type-Options"] == "nosniff"
    assert live.headers["X-Frame-Options"] == "DENY"
    assert "X-Request-ID" in live.headers

    # Oversized standard payload rejected with 413 JSON error envelope
    oversized = client.post(
        "/health/live",
        headers={"Content-Length": str(2 * 1024 * 1024)},
        content=b"",
    )
    assert oversized.status_code == 413
    err = oversized.json()["error"]
    assert err["code"] == "PAYLOAD_TOO_LARGE"
    assert "request_id" in err


def test_health_ready_and_maintenance_auth_against_live_postgres() -> None:
    cfg = Settings(app_env="test", cron_secret="test-cron-secret-value")
    client = TestClient(create_app(cfg))

    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"
    assert ready.json()["database"] == "postgresql"

    unauth_maint = client.get("/api/v1/internal/tasks/maintenance")
    assert unauth_maint.status_code == 401
    assert unauth_maint.json()["error"]["code"] == "UNAUTHORIZED"

    bad_maint = client.get(
        "/api/v1/internal/tasks/maintenance",
        headers={"Authorization": "Bearer wrong-secret"},
    )
    assert bad_maint.status_code == 401

    ok_maint = client.get(
        "/api/v1/internal/tasks/maintenance",
        headers={"Authorization": "Bearer test-cron-secret-value"},
    )
    assert ok_maint.status_code == 200
    assert ok_maint.json()["status"] == "ok"
