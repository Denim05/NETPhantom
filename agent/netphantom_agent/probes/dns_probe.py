"""Read-only bounded DNS resolution probe using dnspython (Milestone 4.3, LM-005).

Resolves only explicitly configured, RFC-validated hostnames. Never inspects browser
history, OS DNS cache, or arbitrary unvalidated user strings.
"""

from __future__ import annotations

import time
from datetime import UTC, datetime

import dns.asyncresolver
import dns.exception
import dns.resolver

from netphantom_agent.probes.models import DnsProbeResult, DnsRecordType
from netphantom_agent.probes.validation import validate_hostname, validate_ip_address


class DnsProbe:
    """Asynchronous, bounded DNS resolution probe backed by dnspython."""

    def __init__(
        self,
        *,
        timeout_seconds: float = 3.0,
        max_retries: int = 1,
    ) -> None:
        if not (0.5 <= timeout_seconds <= 10.0):
            raise ValueError("timeout_seconds must be between 0.5 and 10.0.")
        if not (0 <= max_retries <= 3):
            raise ValueError("max_retries must be between 0 and 3.")
        self._timeout_seconds = timeout_seconds
        self._max_retries = max_retries

    async def resolve(
        self,
        hostname: str,
        *,
        record_type: DnsRecordType = "A",
        resolver_ip: str | None = None,
        resolver: dns.asyncresolver.Resolver | None = None,
    ) -> DnsProbeResult:
        """Resolve a single validated hostname with bounded timeout and retry count."""
        validated_host = validate_hostname(hostname)
        validated_resolver_ip = validate_ip_address(resolver_ip) if resolver_ip else None
        probed_at = datetime.now(UTC)

        active_resolver = resolver or dns.asyncresolver.Resolver(configure=True)
        if validated_resolver_ip is not None:
            active_resolver.nameservers = [validated_resolver_ip]
        active_resolver.timeout = self._timeout_seconds
        active_resolver.lifetime = self._timeout_seconds

        total_attempts = 1 + self._max_retries
        last_error: str | None = None
        last_rcode: str | None = None
        last_status: str = "FAILED"
        attempts_used = 0
        start_mono = time.monotonic()

        for attempt in range(1, total_attempts + 1):
            attempts_used = attempt
            try:
                answer = await active_resolver.resolve(
                    validated_host,
                    record_type,
                    lifetime=self._timeout_seconds,
                )
                duration_ms = round((time.monotonic() - start_mono) * 1000.0, 2)
                resolved_ips = [rdata.to_text() for rdata in answer]
                return DnsProbeResult(
                    hostname=validated_host,
                    record_type=record_type,
                    resolver_ip=validated_resolver_ip,
                    status="OK",
                    rcode="NOERROR",
                    duration_ms=duration_ms,
                    resolved_ips=resolved_ips,
                    answer_count=len(resolved_ips),
                    attempts=attempts_used,
                    error=None,
                    probed_at_utc=probed_at,
                )
            except (dns.resolver.LifetimeTimeout, dns.exception.Timeout) as exc:
                last_status = "TIMEOUT"
                last_rcode = "TIMEOUT"
                last_error = f"DNS query timed out after {self._timeout_seconds}s: {exc}"
            except dns.resolver.NXDOMAIN:
                duration_ms = round((time.monotonic() - start_mono) * 1000.0, 2)
                return DnsProbeResult(
                    hostname=validated_host,
                    record_type=record_type,
                    resolver_ip=validated_resolver_ip,
                    status="FAILED",
                    rcode="NXDOMAIN",
                    duration_ms=duration_ms,
                    resolved_ips=[],
                    answer_count=0,
                    attempts=attempts_used,
                    error=f"Domain does not exist (NXDOMAIN): {validated_host}",
                    probed_at_utc=probed_at,
                )
            except dns.resolver.NoAnswer:
                duration_ms = round((time.monotonic() - start_mono) * 1000.0, 2)
                return DnsProbeResult(
                    hostname=validated_host,
                    record_type=record_type,
                    resolver_ip=validated_resolver_ip,
                    status="FAILED",
                    rcode="NOANSWER",
                    duration_ms=duration_ms,
                    resolved_ips=[],
                    answer_count=0,
                    attempts=attempts_used,
                    error=f"No {record_type} records returned for {validated_host}",
                    probed_at_utc=probed_at,
                )
            except dns.resolver.NoNameservers as exc:
                last_status = "FAILED"
                last_rcode = "SERVFAIL"
                last_error = f"All DNS nameservers failed to answer: {exc}"
            except dns.exception.DNSException as exc:
                last_status = "FAILED"
                last_rcode = "DNS_ERROR"
                last_error = f"DNS resolution error: {exc}"

        duration_ms = round((time.monotonic() - start_mono) * 1000.0, 2)
        return DnsProbeResult(
            hostname=validated_host,
            record_type=record_type,
            resolver_ip=validated_resolver_ip,
            status="TIMEOUT" if last_status == "TIMEOUT" else "FAILED",
            rcode=last_rcode,
            duration_ms=duration_ms,
            resolved_ips=[],
            answer_count=0,
            attempts=attempts_used,
            error=last_error,
            probed_at_utc=probed_at,
        )
