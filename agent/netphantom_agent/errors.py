"""Typed exceptions and deterministic exit codes for the NetPhantom Local Monitoring Agent."""

from __future__ import annotations

from enum import IntEnum


class ExitCode(IntEnum):
    """Deterministic CLI process exit codes."""

    OK = 0
    CONFIG_ERROR = 2
    ENVIRONMENT_ERROR = 3
    RUNTIME_ERROR = 4


class AgentError(Exception):
    """Base error for all local monitoring agent failures."""

    exit_code: ExitCode = ExitCode.RUNTIME_ERROR


class AgentConfigError(AgentError):
    """Raised when configuration values or local consent flags are invalid."""

    exit_code: ExitCode = ExitCode.CONFIG_ERROR


class AgentEnvironmentError(AgentError):
    """Raised when the host OS, Python runtime, or local data directory fails validation."""

    exit_code: ExitCode = ExitCode.ENVIRONMENT_ERROR


class AgentLifecycleError(AgentError):
    """Raised on invalid agent lifecycle state transitions."""

    exit_code: ExitCode = ExitCode.RUNTIME_ERROR
