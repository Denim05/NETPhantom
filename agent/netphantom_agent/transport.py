"""Outbound-only HTTPS transport with mandatory TLS verification and backoff (Milestone 4.4).

Security & Reliability Guarantees (NP-ARCH-07 §3, SEC-002, SEC-003):
- Outbound HTTPS only (HTTP permitted solely for localhost with explicit dev flag).
- Mandatory TLS certificate & hostname verification (never verify=False).
- Scoped agent Bearer authentication; raw token is never logged or persisted in diagnostics.
- Exponential backoff with jitter for transient errors (429, 5xx, network/timeout).
- Permanent halt on HTTP 401/403 (invalid/revoked credentials) while preserving queued data.
- Local quarantine (never silent deletion) on permanent client errors (400/404/422) and
  ambiguous HTTP 409 conflicts; unambiguous 409 already-committed responses are acknowledged.
"""

from __future__ import annotations

import asyncio
import logging
import random
import re
import ssl
from dataclasses import dataclass
from typing import Any, Literal

import httpx

from netphantom_agent.buffer import OfflineRingBuffer, QueuedTelemetryBatch
from netphantom_agent.config import AgentConfig

DeliveryOutcomeKind = Literal[
    "ACCEPTED",
    "TRANSIENT_ERROR",
    "AUTH_REJECTED",
    "QUARANTINED",
    "TLS_ERROR",
    "EMPTY",
]

_SECRET_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]+", re.IGNORECASE),
    re.compile(r"np_agt_[A-Za-z0-9_-]+"),
    re.compile(r"(?i)(authorization|password|passwd|secret|token)\s*[:=]\s*[^\s,;\"']+"),
)


def sanitize_error_summary(
    raw_text: str,
    *,
    secrets: tuple[str, ...] = (),
    max_length: int = 400,
) -> str:
    """Strip credentials, bearer tokens, and headers from diagnostic error summaries."""
    cleaned = raw_text.strip()
    for secret in secrets:
        if secret:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    for pattern in _SECRET_PATTERNS:
        cleaned = pattern.sub("[REDACTED]", cleaned)
    cleaned = " ".join(cleaned.split())
    if len(cleaned) > max_length:
        return cleaned[: max_length - 3] + "..."
    return cleaned or "No diagnostic message returned by server."


@dataclass(frozen=True)
class DeliveryOutcome:
    """Structured non-secret outcome of an outbound heartbeat or telemetry delivery attempt."""

    kind: DeliveryOutcomeKind
    status_code: int | None = None
    accepted_count: int = 0
    deduplicated_count: int = 0
    retry_after_seconds: float | None = None
    quarantine_reason: str | None = None
    detail: str | None = None


def compute_backoff_seconds(
    attempt: int,
    *,
    base_seconds: float = 2.0,
    max_seconds: float = 60.0,
    jitter_ratio: float = 0.2,
    rng: random.Random | None = None,
) -> float:
    """Compute bounded exponential backoff (2s, 4s, 8s, ..., max 60s) with +/- jitter."""
    exponent = max(0, attempt - 1)
    raw = min(max_seconds, base_seconds * (2.0**exponent))
    generator = rng or random.SystemRandom()
    jitter = raw * jitter_ratio
    return round(max(0.1, raw + generator.uniform(-jitter, jitter)), 3)


def _is_tls_error(exc: BaseException) -> bool:
    current: BaseException | None = exc
    visited: set[int] = set()
    while current is not None and id(current) not in visited:
        visited.add(id(current))
        if isinstance(current, ssl.SSLError):
            return True
        msg = str(current).lower()
        if "certificate verify failed" in msg or ("ssl" in msg and "cert" in msg):
            return True
        current = current.__cause__ or current.__context__
    return False


def _parse_retry_after(header_val: str | None, *, cap_seconds: float = 60.0) -> float | None:
    if not header_val:
        return None
    try:
        parsed = float(header_val.strip())
        if parsed > 0:
            return min(parsed, cap_seconds)
    except ValueError:
        return None
    return None


def _extract_response_summary(response: httpx.Response, *, secrets: tuple[str, ...]) -> str:
    raw = ""
    try:
        parsed = response.json()
        if isinstance(parsed, dict):
            err_obj = parsed.get("error")
            if isinstance(err_obj, dict) and err_obj.get("message"):
                raw = str(err_obj["message"])
            elif parsed.get("detail"):
                raw = str(parsed["detail"])
            elif parsed.get("message"):
                raw = str(parsed["message"])
            else:
                raw = str(parsed)
        else:
            raw = str(parsed)
    except ValueError:
        raw = response.text or ""
    return sanitize_error_summary(raw, secrets=secrets)


def _is_unambiguous_already_committed_409(
    response: httpx.Response,
    *,
    expected_batch_id: str | None,
) -> bool:
    """Return True ONLY if HTTP 409 JSON body explicitly confirms batch_id was already committed."""
    if expected_batch_id is None:
        return False
    try:
        data = response.json()
    except ValueError:
        return False
    if not isinstance(data, dict):
        return False

    resp_batch_id = data.get("batch_id")
    if resp_batch_id is not None and str(resp_batch_id) != expected_batch_id:
        return False

    if data.get("already_committed") is True:
        return True
    status_val = str(data.get("status", "")).upper()
    if status_val == "ALREADY_COMMITTED":
        return True
    err_obj = data.get("error")
    if isinstance(err_obj, dict):
        err_code = str(err_obj.get("code", "")).upper()
        if err_code == "BATCH_ALREADY_COMMITTED":
            return True
    code_val = str(data.get("code", "")).upper()
    return code_val == "BATCH_ALREADY_COMMITTED"


def _quarantine_reason_for_status(code: int) -> str:
    mapping = {
        400: "HTTP_400_BAD_REQUEST",
        404: "HTTP_404_NOT_FOUND",
        409: "HTTP_409_CONFLICT",
        422: "HTTP_422_VALIDATION_ERROR",
    }
    return mapping.get(code, f"HTTP_{code}_CLIENT_ERROR")


class AgentHttpsTransport:
    """Outbound-only httpx.AsyncClient transport for heartbeats and idempotent telemetry batches."""

    def __init__(
        self,
        config: AgentConfig,
        *,
        connect_timeout: float = 5.0,
        request_timeout: float = 10.0,
        max_batch_records: int = 100,
        ssl_context: ssl.SSLContext | None = None,
        http_transport: httpx.AsyncBaseTransport | None = None,
        logger: logging.Logger | None = None,
    ) -> None:
        if not (1 <= max_batch_records <= 200):
            raise ValueError("max_batch_records must be between 1 and 200.")

        self._config = config
        self._max_batch_records = max_batch_records
        self._logger = logger or logging.getLogger("netphantom_agent.transport")
        self._auth_halted: bool = False
        self._consecutive_failures: int = 0
        self._secrets: tuple[str, ...] = (config.agent_token.get_secret_value(),)

        # Always enforce TLS verification (default system CA store or explicit SSLContext).
        verify: bool | ssl.SSLContext = ssl_context if ssl_context is not None else True
        timeout = httpx.Timeout(
            connect=connect_timeout,
            read=request_timeout,
            write=request_timeout,
            pool=connect_timeout,
        )
        self._client = httpx.AsyncClient(
            base_url=config.server_url,
            verify=verify,
            timeout=timeout,
            follow_redirects=False,
            transport=http_transport,
            headers={
                "Accept": "application/json",
                "Content-Type": "application/json",
                "User-Agent": "NetPhantom-Local-Agent/0.4.0",
            },
        )

    @property
    def auth_halted(self) -> bool:
        """True once the backend returns HTTP 401/403 (revoked or invalid agent token)."""
        return self._auth_halted

    @property
    def consecutive_failures(self) -> int:
        return self._consecutive_failures

    def _auth_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._config.agent_token.get_secret_value()}"}

    async def close(self) -> None:
        await self._client.aclose()

    async def send_heartbeat(self, payload: dict[str, Any]) -> DeliveryOutcome:
        """Send an authenticated read-only heartbeat to POST /api/v1/agents/{agent_id}/heartbeat."""
        if self._auth_halted:
            return DeliveryOutcome(
                kind="AUTH_REJECTED",
                detail="Transport halted due to previously rejected or revoked agent credentials.",
            )

        path = f"/api/v1/agents/{self._config.agent_id}/heartbeat"
        return await self._post_json(path, payload, expected_statuses={200})

    async def send_telemetry_batch(self, batch: QueuedTelemetryBatch) -> DeliveryOutcome:
        """Send a stable idempotent batch to POST /api/v1/agents/{agent_id}/telemetry."""
        if self._auth_halted:
            return DeliveryOutcome(
                kind="AUTH_REJECTED",
                detail="Transport halted due to previously rejected or revoked agent credentials.",
            )

        if not (1 <= len(batch.records) <= 200):
            return DeliveryOutcome(
                kind="QUARANTINED",
                quarantine_reason="LOCAL_BATCH_SIZE_INVALID",
                detail=f"Telemetry batch size {len(batch.records)} outside allowed bounds (1-200).",
            )

        path = f"/api/v1/agents/{self._config.agent_id}/telemetry"
        batch_id_str = str(batch.batch_id)
        body = {
            "batch_id": batch_id_str,
            "source_type": "REAL_AGENT",
            "records": batch.records,
        }
        return await self._post_json(
            path,
            body,
            expected_statuses={200, 202},
            expected_batch_id=batch_id_str,
            record_count=len(batch.records),
        )

    async def flush_buffer_once(self, buffer: OfflineRingBuffer) -> DeliveryOutcome:
        """Peek one bounded batch from SQLite WAL, upload it, and acknowledge or quarantine."""
        if self._auth_halted:
            return DeliveryOutcome(
                kind="AUTH_REJECTED",
                detail="Flush skipped because agent credentials were rejected or revoked.",
            )

        batch = await asyncio.to_thread(buffer.peek_batch, max_records=self._max_batch_records)
        if batch is None:
            return DeliveryOutcome(kind="EMPTY")

        attempt_num = await asyncio.to_thread(buffer.record_batch_attempt, batch.batch_id)
        outcome = await self.send_telemetry_batch(batch)

        if outcome.kind == "ACCEPTED":
            await asyncio.to_thread(buffer.acknowledge_batch, batch.batch_id)
            self._logger.info(
                "Telemetry batch accepted and acknowledged",
                extra={
                    "batch_id": str(batch.batch_id),
                    "accepted_count": outcome.accepted_count,
                    "deduplicated_count": outcome.deduplicated_count,
                },
            )
        elif outcome.kind == "QUARANTINED":
            reason = outcome.quarantine_reason or "PERMANENT_CLIENT_ERROR"
            summary = sanitize_error_summary(
                outcome.detail or "Batch rejected by backend.",
                secrets=self._secrets,
            )
            await asyncio.to_thread(
                buffer.quarantine_batch,
                batch.batch_id,
                http_status_code=outcome.status_code,
                error_summary=summary,
                quarantine_reason=reason,
                retry_count=attempt_num,
            )
            self._logger.error(
                "Quarantined rejected telemetry batch with diagnostics (never silently dropped)",
                extra={
                    "batch_id": str(batch.batch_id),
                    "status_code": outcome.status_code,
                    "quarantine_reason": reason,
                    "retry_count": attempt_num,
                },
            )
        return outcome

    async def flush_all_available(
        self,
        buffer: OfflineRingBuffer,
        *,
        max_batches: int = 20,
    ) -> list[DeliveryOutcome]:
        """Drain up to max_batches queued batches sequentially while backend is reachable."""
        outcomes: list[DeliveryOutcome] = []
        for _ in range(max_batches):
            outcome = await self.flush_buffer_once(buffer)
            if outcome.kind == "EMPTY":
                break
            outcomes.append(outcome)
            if outcome.kind not in {"ACCEPTED", "QUARANTINED"}:
                break
        return outcomes

    async def _post_json(
        self,
        path: str,
        payload: dict[str, Any],
        *,
        expected_statuses: set[int],
        expected_batch_id: str | None = None,
        record_count: int = 0,
    ) -> DeliveryOutcome:
        try:
            response = await self._client.post(
                path,
                json=payload,
                headers=self._auth_headers(),
            )
        except httpx.TimeoutException:
            self._consecutive_failures += 1
            self._logger.warning(
                "Backend request timed out",
                extra={"path": path, "consecutive_failures": self._consecutive_failures},
            )
            return DeliveryOutcome(
                kind="TRANSIENT_ERROR",
                detail="Request to NetPhantom backend timed out.",
            )
        except httpx.HTTPError as exc:
            self._consecutive_failures += 1
            if _is_tls_error(exc):
                self._logger.error(
                    "TLS certificate verification failed; refusing insecure connection",
                    extra={"path": path},
                )
                return DeliveryOutcome(
                    kind="TLS_ERROR",
                    detail="TLS certificate verification failed.",
                )
            self._logger.warning(
                "Backend connection unavailable",
                extra={"path": path, "error_type": type(exc).__name__},
            )
            return DeliveryOutcome(
                kind="TRANSIENT_ERROR",
                detail=f"Backend unreachable ({type(exc).__name__}).",
            )

        code = response.status_code
        if code in expected_statuses:
            self._consecutive_failures = 0
            data: dict[str, Any] = {}
            try:
                parsed = response.json()
                if isinstance(parsed, dict):
                    data = parsed
            except ValueError:
                pass
            return DeliveryOutcome(
                kind="ACCEPTED",
                status_code=code,
                accepted_count=int(data.get("accepted_count", 0)),
                deduplicated_count=int(data.get("deduplicated_count", 0)),
            )

        if code in {401, 403}:
            self._auth_halted = True
            self._consecutive_failures += 1
            self._logger.error(
                "Agent authentication rejected by backend; halting retries",
                extra={"path": path, "status_code": code},
            )
            return DeliveryOutcome(
                kind="AUTH_REJECTED",
                status_code=code,
                detail="Agent credentials were rejected or revoked (HTTP 401/403).",
            )

        if code == 429:
            self._consecutive_failures += 1
            retry_after = _parse_retry_after(response.headers.get("Retry-After"))
            self._logger.warning(
                "Backend rate limit reached; backing off",
                extra={"path": path, "status_code": code, "retry_after_seconds": retry_after},
            )
            return DeliveryOutcome(
                kind="TRANSIENT_ERROR",
                status_code=code,
                retry_after_seconds=retry_after,
                detail="Backend rate limit (HTTP 429).",
            )

        if code >= 500:
            self._consecutive_failures += 1
            self._logger.warning(
                "Backend server error; will retry with exponential backoff",
                extra={"path": path, "status_code": code},
            )
            return DeliveryOutcome(
                kind="TRANSIENT_ERROR",
                status_code=code,
                detail=f"Backend server error (HTTP {code}).",
            )

        # HTTP 409: Distinguish unambiguous already-committed duplicate vs genuine conflict
        if code == 409 and _is_unambiguous_already_committed_409(
            response, expected_batch_id=expected_batch_id
        ):
            self._consecutive_failures = 0
            self._logger.info(
                "Backend HTTP 409 confirmed batch already committed; acknowledging idempotently",
                extra={"path": path, "batch_id": expected_batch_id},
            )
            return DeliveryOutcome(
                kind="ACCEPTED",
                status_code=409,
                accepted_count=0,
                deduplicated_count=record_count,
                detail="Batch already committed on backend.",
            )

        # Permanent 4xx client errors (400, 404, 422) and genuine 409 conflicts -> QUARANTINED
        sanitized = _extract_response_summary(response, secrets=self._secrets)
        reason = _quarantine_reason_for_status(code)
        self._logger.error(
            "Backend rejected batch; routing to local quarantine",
            extra={"path": path, "status_code": code, "quarantine_reason": reason},
        )
        return DeliveryOutcome(
            kind="QUARANTINED",
            status_code=code,
            quarantine_reason=reason,
            detail=sanitized,
        )
