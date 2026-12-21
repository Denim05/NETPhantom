"""Cryptographic primitives: Argon2id passwords, HS256 JWTs, SHA-256 agent tokens (SEC-002/006)."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.errors import AuthenticationError

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=1,
    hash_len=32,
    salt_len=16,
)

AGENT_TOKEN_PREFIX = "np_agt_"  # noqa: S105  # Non-secret public identifier prefix
JWT_ALGORITHM = "HS256"

SessionRole = Literal["admin", "operator", "demo_viewer"]


def hash_password(plain_password: str) -> str:
    """Hash an operator password using Argon2id."""
    if len(plain_password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify an operator password against its stored Argon2id hash."""
    try:
        return bool(_password_hasher.verify(password_hash, plain_password))
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def generate_agent_token() -> tuple[str, str, str]:
    """Generate a >=256-bit scoped local agent token.

    Returns:
        (raw_one_time_token, sha256_hex_hash, non_secret_display_prefix)
    """
    raw = f"{AGENT_TOKEN_PREFIX}{secrets.token_hex(32)}"
    token_hash = hash_agent_token(raw)
    prefix = raw[:14]
    return raw, token_hash, prefix


def hash_agent_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest of a raw high-entropy agent bearer token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def verify_agent_token(raw_token: str, expected_hash: str) -> bool:
    """Constant-time verification of a presented agent token against its SHA-256 hash."""
    if not raw_token.startswith(AGENT_TOKEN_PREFIX):
        return False
    computed = hash_agent_token(raw_token)
    return hmac.compare_digest(computed, expected_hash)


def verify_cron_secret(presented_secret: str, configured_secret: str) -> bool:
    """Constant-time verification of Embarko/internal CRON_SECRET bearer header."""
    if not configured_secret or not presented_secret:
        return False
    return hmac.compare_digest(presented_secret, configured_secret)


def create_access_token(
    *,
    subject: str,
    role: SessionRole,
    secret_key: str,
    ttl_minutes: int,
    session_mode: Literal["OPERATOR", "DEMO_SANDBOX"] = "OPERATOR",
) -> str:
    """Sign a short-lived HS256 JWT session token."""
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "mode": session_mode,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=ttl_minutes)).timestamp()),
    }
    return jwt.encode(payload, secret_key, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str, secret_key: str) -> dict[str, Any]:
    """Decode and validate an HS256 JWT; raises AuthenticationError on expiry or tampering."""
    try:
        decoded: dict[str, Any] = jwt.decode(
            token,
            secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "role", "mode", "exp", "iat"]},
        )
        return decoded
    except jwt.PyJWTError as exc:
        raise AuthenticationError("Invalid or expired session token.") from exc
