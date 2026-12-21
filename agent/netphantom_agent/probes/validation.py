"""Strict input validation for read-only network diagnostic targets (SEC-005, LM-013).

Prevents shell metacharacter injection, command-line flag injection (leading '-'),
whitespace splitting, URL smuggling, and malformed IP/hostname inputs.
"""

from __future__ import annotations

import ipaddress
import re

_HOSTNAME_LABEL_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")
_FORBIDDEN_CHARS_RE = re.compile(r"[\s;&|`$<>\"'\\/\x00-\x1f\x7f]")


def validate_ip_address(value: str) -> str:
    """Validate and canonicalize an IPv4 or IPv6 address string."""
    cleaned = value.strip()
    if not cleaned or _FORBIDDEN_CHARS_RE.search(cleaned):
        raise ValueError(f"Invalid IP address target: {value!r}")
    try:
        return str(ipaddress.ip_address(cleaned))
    except ValueError as exc:
        raise ValueError(f"Invalid IP address target: {value!r}") from exc


def validate_hostname(value: str) -> str:
    """Validate an RFC 1035/1123 hostname suitable for DNS resolution or ping."""
    cleaned = value.strip().rstrip(".")
    if not cleaned:
        raise ValueError("Hostname must not be empty.")
    if cleaned.startswith("-"):
        raise ValueError(f"Hostname must not start with '-': {value!r}")
    if _FORBIDDEN_CHARS_RE.search(cleaned):
        raise ValueError(f"Hostname contains forbidden characters: {value!r}")
    if len(cleaned) > 253:
        raise ValueError(f"Hostname exceeds 253-character RFC limit: {value!r}")

    # Reject raw IP literals when a DNS hostname is explicitly required
    try:
        ipaddress.ip_address(cleaned)
    except ValueError:
        pass
    else:
        raise ValueError(f"Expected a DNS hostname, received IP address: {value!r}")

    labels = cleaned.split(".")
    for label in labels:
        if not label or len(label) > 63 or not _HOSTNAME_LABEL_RE.match(label):
            raise ValueError(f"Invalid hostname label {label!r} in {value!r}")

    return cleaned.lower()


def validate_probe_target(value: str) -> str:
    """Validate a network probe target (either canonical IPv4/IPv6 or RFC hostname)."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Probe target must not be empty.")
    if cleaned.startswith("-"):
        raise ValueError(f"Probe target must not start with '-': {value!r}")
    if _FORBIDDEN_CHARS_RE.search(cleaned):
        raise ValueError(f"Probe target contains forbidden characters: {value!r}")

    try:
        return str(ipaddress.ip_address(cleaned))
    except ValueError:
        return validate_hostname(cleaned)
