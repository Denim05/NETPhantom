"""Structured JSON logging with request_id propagation and automatic secret scrubbing (NFR-023)."""

from __future__ import annotations

import json
import logging
import re
from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

_request_id_var: ContextVar[str] = ContextVar("request_id", default="")

SENSITIVE_KEY_SUBSTRINGS = (
    "authorization",
    "password",
    "secret",
    "token",
    "api_key",
    "apikey",
    "cookie",
    "database_url",
    "credential",
)

_BEARER_RE = re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]+")
_TOKEN_PREFIX_RE = re.compile(r"np_agt_[A-Za-z0-9]{8,}")


def set_request_id(request_id: str | None = None) -> str:
    rid = request_id or str(uuid4())
    _request_id_var.set(rid)
    return rid


def get_request_id() -> str:
    rid = _request_id_var.get()
    return rid if rid else str(uuid4())


def scrub_sensitive_string(value: str) -> str:
    masked = _BEARER_RE.sub(r"\1[REDACTED]", value)
    return _TOKEN_PREFIX_RE.sub("np_agt_[REDACTED]", masked)


def scrub_sensitive_data(obj: Any) -> Any:
    """Recursively redact sensitive keys and inline bearer/agent tokens before logging."""
    if isinstance(obj, dict):
        result: dict[str, Any] = {}
        for k, v in obj.items():
            key_lower = str(k).lower()
            if any(part in key_lower for part in SENSITIVE_KEY_SUBSTRINGS):
                result[str(k)] = "[REDACTED]"
            else:
                result[str(k)] = scrub_sensitive_data(v)
        return result
    if isinstance(obj, list):
        return [scrub_sensitive_data(item) for item in obj]
    if isinstance(obj, str):
        return scrub_sensitive_string(obj)
    return obj


class JsonLogFormatter(logging.Formatter):
    """Formats log records as single-line JSON with scrubbed fields and request_id."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "request_id": _request_id_var.get() or None,
            "message": scrub_sensitive_string(record.getMessage()),
        }
        extra_context = getattr(record, "context", None)
        if isinstance(extra_context, dict):
            payload["context"] = scrub_sensitive_data(extra_context)
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Configure root JSON logging once cleanly."""
    root = logging.getLogger()
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
    if not any(isinstance(h.formatter, JsonLogFormatter) for h in root.handlers):
        handler = logging.StreamHandler()
        handler.setFormatter(JsonLogFormatter())
        root.handlers = [handler]
