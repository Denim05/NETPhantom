"""Strict RFC hostname/IP and SSRF probe-target validation (SEC-007, SEC-008)."""

from __future__ import annotations

import ipaddress
import re

_HOSTNAME_LABEL_RE = re.compile(r"^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$")
_FORBIDDEN_CHARS_RE = re.compile(r"[\s;&|`$<>\\/'\"()\x00-\x1f]")

_BLOCKED_NETWORKS = (
    ipaddress.ip_network("169.254.0.0/16"),  # AWS/GCP/Azure link-local metadata SSRF
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fe80::/10"),
)


def validate_probe_target(target: str, *, allow_private_lan: bool = False) -> str:
    """Validate a ping/DNS probe target against injection and cloud-metadata SSRF.

    Accepts strictly bare IPv4/IPv6 addresses or valid RFC hostnames (no schemes, ports,
    whitespace, or OS shell metacharacters).
    """
    cleaned = target.strip()
    if not cleaned or len(cleaned) > 253:
        raise ValueError("Probe target must be between 1 and 253 characters.")
    if "://" in cleaned or _FORBIDDEN_CHARS_RE.search(cleaned):
        raise ValueError("Probe target contains disallowed characters or URL scheme.")

    # Check if IP address
    try:
        ip = ipaddress.ip_address(cleaned)
    except ValueError:
        ip = None

    if ip is not None:
        if any(ip in net for net in _BLOCKED_NETWORKS):
            raise ValueError("Probe target IP falls within a blocked metadata or loopback range.")
        if ip.is_multicast or ip.is_unspecified:
            raise ValueError("Multicast and unspecified IP addresses are not allowed.")
        if ip.is_private and not allow_private_lan:
            raise ValueError("Private RFC1918 targets are disallowed for external probe configs.")
        return str(ip)

    # Validate RFC 1035/1123 hostname
    hostname = cleaned.rstrip(".")
    labels = hostname.split(".")
    if len(labels) < 2:
        raise ValueError("Hostname must be a valid fully qualified domain name.")
    if not all(_HOSTNAME_LABEL_RE.match(label) for label in labels):
        raise ValueError("Hostname contains invalid DNS label syntax.")
    if labels[-1].isdigit():
        raise ValueError("Top-level domain label cannot be purely numeric.")
    return hostname.lower()
