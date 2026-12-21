"""Canonical domain exceptions and RFC-style JSON error envelopes (NFR-013)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging import get_request_id


class NetPhantomError(Exception):
    """Base domain exception converted cleanly to a standardized JSON error envelope."""

    def __init__(
        self,
        *,
        code: str,
        message: str,
        status_code: int = 400,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}


class ProvenanceMismatchError(NetPhantomError):
    def __init__(self, message: str = "Real and simulated provenance cannot be mixed.") -> None:
        super().__init__(code="PROVENANCE_MISMATCH", message=message, status_code=422)


class AuthenticationError(NetPhantomError):
    def __init__(self, message: str = "Authentication required.") -> None:
        super().__init__(code="UNAUTHORIZED", message=message, status_code=401)


class AuthorizationError(NetPhantomError):
    def __init__(self, message: str = "Insufficient permissions for this resource.") -> None:
        super().__init__(code="FORBIDDEN", message=message, status_code=403)


class NotFoundError(NetPhantomError):
    def __init__(self, message: str = "Requested resource was not found.") -> None:
        super().__init__(code="NOT_FOUND", message=message, status_code=404)


class ConflictError(NetPhantomError):
    def __init__(self, message: str = "Resource conflict.") -> None:
        super().__init__(code="CONFLICT", message=message, status_code=409)


class PayloadTooLargeError(NetPhantomError):
    def __init__(self, max_bytes: int) -> None:
        super().__init__(
            code="PAYLOAD_TOO_LARGE",
            message=f"Request payload exceeds the maximum limit of {max_bytes} bytes.",
            status_code=413,
            details={"max_bytes": max_bytes},
        )


class RateLimitExceededError(NetPhantomError):
    def __init__(self, retry_after_seconds: int = 60) -> None:
        super().__init__(
            code="RATE_LIMIT_EXCEEDED",
            message="Rate limit exceeded. Please retry shortly.",
            status_code=429,
            details={"retry_after_seconds": retry_after_seconds},
        )


def build_error_payload(
    *,
    code: str,
    message: str,
    details: dict[str, Any] | None = None,
    request_id: str | None = None,
) -> dict[str, Any]:
    """Construct the canonical error JSON envelope (never leaks Python tracebacks)."""
    return {
        "error": {
            "code": code,
            "message": message,
            "details": details or {},
            "request_id": request_id or get_request_id(),
            "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        }
    }


def register_exception_handlers(app: FastAPI) -> None:
    """Attach global structured JSON exception handlers to the FastAPI app."""

    @app.exception_handler(NetPhantomError)
    async def handle_domain_error(_request: Request, exc: NetPhantomError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=build_error_payload(
                code=exc.code,
                message=exc.message,
                details=exc.details,
            ),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        safe_errors = [
            {
                "loc": list(err.get("loc", ())),
                "msg": err.get("msg", "Invalid input"),
                "type": err.get("type", "value_error"),
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=422,
            content=build_error_payload(
                code="VALIDATION_ERROR",
                message="Request payload validation failed.",
                details={"fields": safe_errors},
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=build_error_payload(
                code=f"HTTP_{exc.status_code}",
                message=str(exc.detail) if exc.detail else "HTTP request error.",
            ),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, _exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content=build_error_payload(
                code="INTERNAL_SERVER_ERROR",
                message="An unexpected internal error occurred.",
            ),
        )
