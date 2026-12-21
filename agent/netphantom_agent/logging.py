"""Structured JSON/text logging with automatic secret & bearer-token redaction (SEC-001/002)."""

from __future__ import annotations

import json
import logging
import re
import sys
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any, TextIO

from netphantom_agent.config import LogFormat, LogLevel

REDACTED_PLACEHOLDER = "[REDACTED]"
_TOKEN_PATTERN = re.compile(r"np_agt_[A-Za-z0-9_\-]{6,}")
_BEARER_PATTERN = re.compile(r"(Bearer\s+)[A-Za-z0-9._\-~+/]+=*", re.IGNORECASE)

_RESERVED_RECORD_KEYS = frozenset(
    {
        "args",
        "asctime",
        "created",
        "exc_info",
        "exc_text",
        "filename",
        "funcName",
        "levelname",
        "levelno",
        "lineno",
        "module",
        "msecs",
        "message",
        "msg",
        "name",
        "pathname",
        "process",
        "processName",
        "relativeCreated",
        "stack_info",
        "thread",
        "threadName",
        "taskName",
    }
)


def scrub_secrets(text: str, extra_secrets: Iterable[str] = ()) -> str:
    """Scrub known raw secrets, NetPhantom agent tokens, and Bearer headers from arbitrary text."""
    result = text
    for secret in extra_secrets:
        if secret and len(secret) >= 6:
            result = result.replace(secret, REDACTED_PLACEHOLDER)
    result = _TOKEN_PATTERN.sub(REDACTED_PLACEHOLDER, result)
    result = _BEARER_PATTERN.sub(rf"\1{REDACTED_PLACEHOLDER}", result)
    return result


def _scrub_value(value: Any, extra_secrets: tuple[str, ...]) -> Any:
    if isinstance(value, str):
        return scrub_secrets(value, extra_secrets)
    if isinstance(value, dict):
        return {k: _scrub_value(v, extra_secrets) for k, v in value.items()}
    if isinstance(value, list):
        return [_scrub_value(v, extra_secrets) for v in value]
    if isinstance(value, tuple):
        return tuple(_scrub_value(v, extra_secrets) for v in value)
    return value


class SecretRedactionFilter(logging.Filter):
    """Logging filter that redacts raw agent tokens and Bearer credentials before output."""

    def __init__(self, secrets: Iterable[str] = ()) -> None:
        super().__init__()
        self._secrets: tuple[str, ...] = tuple(s for s in secrets if s and len(s) >= 6)

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = scrub_secrets(record.msg, self._secrets)
        if record.args:
            record.args = _scrub_value(record.args, self._secrets)
        for key in list(record.__dict__.keys()):
            if key not in _RESERVED_RECORD_KEYS:
                record.__dict__[key] = _scrub_value(record.__dict__[key], self._secrets)
        return True


class JsonLogFormatter(logging.Formatter):
    """Single-line UTC JSON formatter for structured operational diagnostics."""

    def __init__(self, secrets: Iterable[str] = ()) -> None:
        super().__init__()
        self._secrets: tuple[str, ...] = tuple(s for s in secrets if s and len(s) >= 6)

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": scrub_secrets(record.getMessage(), self._secrets),
        }
        extras = {
            k: _scrub_value(v, self._secrets)
            for k, v in record.__dict__.items()
            if k not in _RESERVED_RECORD_KEYS
        }
        if extras:
            payload["context"] = extras
        if record.exc_info:
            payload["exception"] = scrub_secrets(
                self.formatException(record.exc_info), self._secrets
            )
        return json.dumps(payload, default=str, separators=(",", ":"))


class TextLogFormatter(logging.Formatter):
    """Compact human-readable UTC formatter for local Windows terminal runs."""

    def __init__(self, secrets: Iterable[str] = ()) -> None:
        super().__init__()
        self._secrets: tuple[str, ...] = tuple(s for s in secrets if s and len(s) >= 6)

    def format(self, record: logging.LogRecord) -> str:
        ts = datetime.fromtimestamp(record.created, tz=UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        msg = scrub_secrets(record.getMessage(), self._secrets)
        extras = {
            k: _scrub_value(v, self._secrets)
            for k, v in record.__dict__.items()
            if k not in _RESERVED_RECORD_KEYS
        }
        suffix = f" | {json.dumps(extras, default=str)}" if extras else ""
        base = f"{ts} [{record.levelname:<7}] {record.name}: {msg}{suffix}"
        if record.exc_info:
            exc_text = scrub_secrets(self.formatException(record.exc_info), self._secrets)
            return f"{base}\n{exc_text}"
        return base


def configure_agent_logging(
    *,
    level: LogLevel = "INFO",
    log_format: LogFormat = "json",
    secrets: Iterable[str] = (),
    stream: TextIO | None = None,
) -> logging.Logger:
    """Configure the `netphantom_agent` root logger with mandatory secret redaction."""
    logger = logging.getLogger("netphantom_agent")
    logger.setLevel(getattr(logging, level))
    logger.propagate = False

    # Clear existing handlers cleanly so repeated init calls never duplicate log lines
    for existing in list(logger.handlers):
        logger.removeHandler(existing)

    secret_tuple = tuple(s for s in secrets if s)
    handler = logging.StreamHandler(stream or sys.stderr)
    handler.setLevel(getattr(logging, level))
    handler.addFilter(SecretRedactionFilter(secret_tuple))
    handler.setFormatter(
        JsonLogFormatter(secret_tuple) if log_format == "json" else TextLogFormatter(secret_tuple)
    )
    logger.addHandler(handler)
    return logger
