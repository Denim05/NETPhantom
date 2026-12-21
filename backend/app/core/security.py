"""Cryptographic primitives: OWASP Argon2id passwords, HS256 JWTs, SHA-256 agent tokens.

Implements OPT-DEC-02:
- OWASP-aligned Argon2id parameters: m=19456 KiB (19 MiB), t=2, p=1.
- Static precomputed timing-equalizer hash (eliminates import-time RAM/startup spike).
- Bounded concurrent async verification via event-loop-scoped Semaphore + thread offload.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from weakref import WeakKeyDictionary

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.errors import AuthenticationError
from app.core.memory_monitor import trim_process_heap

ARGON2_TIME_COST = 2
ARGON2_MEMORY_COST_KIB = 19456  # 19 MiB — OWASP Password Storage Cheat Sheet minimum for Argon2id
ARGON2_PARALLELISM = 1
ARGON2_HASH_LEN = 32
ARGON2_SALT_LEN = 16

_password_hasher = PasswordHasher(
    time_cost=ARGON2_TIME_COST,
    memory_cost=ARGON2_MEMORY_COST_KIB,
    parallelism=ARGON2_PARALLELISM,
    hash_len=ARGON2_HASH_LEN,
    salt_len=ARGON2_SALT_LEN,
)

# Precomputed non-credential Argon2id hash (of an unrecoverable random nonce) used strictly to
# equalize login timing when a queried email does not exist, avoiding startup hashing spikes.
TIMING_EQUALIZER_ARGON2ID_HASH = (  # noqa: S105
    "$argon2id$v=19$m=19456,t=2,p=1$Tru72zwa0he7wCNBsYOoGQ"
    "$vOZrnSmvFHsovgYvkhDSwz/GYvdabq+aK3ablf3UD2A"
)

AGENT_TOKEN_PREFIX = "np_agt_"  # noqa: S105  # Non-secret public identifier prefix
JWT_ALGORITHM = "HS256"

SessionRole = Literal["admin", "operator", "demo_viewer"]

_auth_semaphores: WeakKeyDictionary[
    asyncio.AbstractEventLoop, dict[int, asyncio.Semaphore]
] = WeakKeyDictionary()
# Dedicated 1-thread executor prevents glibc from creating multiple 19 MiB per-thread arenas
# when auth concurrency is capped at 1 on 256 MB containers.
_auth_single_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="np-auth")


def _get_auth_semaphore(max_concurrent: int) -> asyncio.Semaphore:
    bounded = max(1, min(8, int(max_concurrent)))
    loop = asyncio.get_running_loop()
    per_limit = _auth_semaphores.get(loop)
    if per_limit is None:
        per_limit = {}
        _auth_semaphores[loop] = per_limit
    sem = per_limit.get(bounded)
    if sem is None:
        sem = asyncio.Semaphore(bounded)
        per_limit[bounded] = sem
    return sem


def hash_password(plain_password: str) -> str:
    """Hash an operator password using OWASP-aligned Argon2id (m=19456 KiB, t=2, p=1)."""
    if len(plain_password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify an operator password against its stored Argon2id hash.

    Supports both m=19456 hashes and any existing higher-cost Argon2id hashes transparently.
    """
    try:
        return bool(_password_hasher.verify(password_hash, plain_password))
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def _hash_password_and_trim(plain_password: str) -> str:
    try:
        return hash_password(plain_password)
    finally:
        trim_process_heap()


def _verify_password_and_trim(plain_password: str, password_hash: str) -> bool:
    try:
        return verify_password(plain_password, password_hash)
    finally:
        trim_process_heap()


async def hash_password_bounded(plain_password: str, *, max_concurrent: int = 1) -> str:
    """Run Argon2id password hashing off the event loop under a concurrency cap."""
    async with _get_auth_semaphore(max_concurrent):
        loop = asyncio.get_running_loop()
        if max_concurrent <= 1:
            return await loop.run_in_executor(
                _auth_single_executor, _hash_password_and_trim, plain_password
            )
        return await asyncio.to_thread(_hash_password_and_trim, plain_password)


async def verify_password_bounded(
    plain_password: str,
    password_hash: str,
    *,
    max_concurrent: int = 1,
) -> bool:
    """Run Argon2id password verification off the event loop under a concurrency cap.

    Defaults to `max_concurrent=1` on a dedicated single thread with glibc heap trimming so
    256 MB runtimes never accumulate multiple 19 MiB per-thread Argon2id arenas.
    """
    async with _get_auth_semaphore(max_concurrent):
        loop = asyncio.get_running_loop()
        if max_concurrent <= 1:
            return await loop.run_in_executor(
                _auth_single_executor, _verify_password_and_trim, plain_password, password_hash
            )
        return await asyncio.to_thread(_verify_password_and_trim, plain_password, password_hash)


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
