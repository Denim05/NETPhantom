"""ASGI middleware: request ID, structured logs, security headers, payload caps, rate limit."""

from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.errors import build_error_payload
from app.core.logging import set_request_id

logger = logging.getLogger("netphantom.http")

STANDARD_MAX_BODY_BYTES = 1 * 1024 * 1024  # 1 MB (SEC-010)
AGENT_TELEMETRY_MAX_BODY_BYTES = 5 * 1024 * 1024  # 5 MB offline flush (SEC-010)


class RequestContextAndSecurityMiddleware(BaseHTTPMiddleware):
    """Attaches X-Request-ID, logs latency cleanly, enforces body caps & defensive headers."""

    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        incoming_rid = request.headers.get("X-Request-ID")
        request_id = set_request_id(
            incoming_rid if incoming_rid and len(incoming_rid) <= 64 else None
        )
        start = time.perf_counter()

        # Body size cap check via Content-Length header before reading payload
        content_length_raw = request.headers.get("content-length")
        if content_length_raw is not None:
            try:
                content_length = int(content_length_raw)
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content=build_error_payload(
                        code="INVALID_CONTENT_LENGTH",
                        message="Malformed Content-Length header.",
                        request_id=request_id,
                    ),
                )
            is_agent_batch = request.url.path.startswith(
                "/api/v1/agents/"
            ) and request.url.path.endswith("/telemetry")
            max_bytes = (
                AGENT_TELEMETRY_MAX_BODY_BYTES if is_agent_batch else STANDARD_MAX_BODY_BYTES
            )
            if content_length > max_bytes:
                return JSONResponse(
                    status_code=413,
                    content=build_error_payload(
                        code="PAYLOAD_TOO_LARGE",
                        message=f"Request payload exceeds the maximum limit of {max_bytes} bytes.",
                        details={"max_bytes": max_bytes},
                        request_id=request_id,
                    ),
                )

        response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)

        # Defensive security headers (SEC-012)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; frame-ancestors 'none'; object-src 'none'"
        )

        logger.info(
            "http_request",
            extra={
                "context": {
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "elapsed_ms": elapsed_ms,
                }
            },
        )
        return response


class SlidingWindowRateLimiter:
    """Lightweight single-process sliding-window rate limiter (SEC-010)."""

    def __init__(self, *, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - self.window_seconds
        bucket = self._buckets[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            retry_after = max(1, int(self.window_seconds - (now - bucket[0])) + 1)
            return False, retry_after
        bucket.append(now)
        return True, 0
