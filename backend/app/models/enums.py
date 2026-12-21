"""All 16 PostgreSQL enum definitions matching docs/architecture/02_DATABASE_DESIGN.md."""

from __future__ import annotations

from enum import StrEnum

from sqlalchemy import Enum as SAEnum


def pg_enum[E: StrEnum](enum_cls: type[E], pg_type_name: str) -> SAEnum:
    """Bind a Python StrEnum to its exact PostgreSQL ENUM type name."""
    return SAEnum(
        enum_cls,
        name=pg_type_name,
        values_callable=lambda cls: [member.value for member in cls],
        create_type=False,
        native_enum=True,
    )


class UserRole(StrEnum):
    ADMIN = "admin"
    OPERATOR = "operator"


class DataSourceType(StrEnum):
    REAL_AGENT = "REAL_AGENT"
    SIMULATED_ENGINE = "SIMULATED_ENGINE"


class AgentStatus(StrEnum):
    PENDING = "PENDING"
    ONLINE = "ONLINE"
    DEGRADED = "DEGRADED"
    OFFLINE = "OFFLINE"
    REVOKED = "REVOKED"


class DeviceType(StrEnum):
    HOST = "host"
    ENDPOINT = "endpoint"
    ROUTER = "router"
    SERVER = "server"
    DNS_SERVICE = "dns_service"


class LinkState(StrEnum):
    UP = "UP"
    DEGRADED = "DEGRADED"
    DOWN = "DOWN"


class SessionStatus(StrEnum):
    RUNNING = "RUNNING"
    PAUSED = "PAUSED"
    STOPPED = "STOPPED"
    COMPLETED = "COMPLETED"
    EXPIRED = "EXPIRED"


class FaultType(StrEnum):
    DNS_FAILURE = "DNS_FAILURE"
    PACKET_LOSS = "PACKET_LOSS"
    LATENCY_SPIKE = "LATENCY_SPIKE"
    LINK_CONGESTION = "LINK_CONGESTION"
    CONNECTION_FAILURE = "CONNECTION_FAILURE"


class Severity(StrEnum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class WorkflowStatus(StrEnum):
    OPEN = "OPEN"
    INVESTIGATING = "INVESTIGATING"
    RESOLVED = "RESOLVED"
    DISMISSED = "DISMISSED"


class DetectorMethod(StrEnum):
    ISOLATION_FOREST = "ISOLATION_FOREST"
    ZSCORE_FALLBACK = "ZSCORE_FALLBACK"
    RULE_THRESHOLD = "RULE_THRESHOLD"


class RootCauseCategory(StrEnum):
    DNS_RESOLUTION_FAILURE = "DNS_RESOLUTION_FAILURE"
    LOCAL_GATEWAY_FAILURE = "LOCAL_GATEWAY_FAILURE"
    UPSTREAM_WAN_OUTAGE = "UPSTREAM_WAN_OUTAGE"
    LINK_CONGESTION = "LINK_CONGESTION"
    PACKET_LOSS_DEGRADATION = "PACKET_LOSS_DEGRADATION"
    TARGET_SERVICE_FAILURE = "TARGET_SERVICE_FAILURE"
    UNDETERMINED_INSUFFICIENT_EVIDENCE = "UNDETERMINED_INSUFFICIENT_EVIDENCE"


class AIGenerationMode(StrEnum):
    GEMINI_GROUNDED = "GEMINI_GROUNDED"
    DETERMINISTIC_FALLBACK = "DETERMINISTIC_FALLBACK"


class AIExplanationType(StrEnum):
    ROOT_CAUSE_SUMMARY = "ROOT_CAUSE_SUMMARY"
    TROUBLESHOOTING_GUIDE = "TROUBLESHOOTING_GUIDE"
    DIAGNOSTIC_REPORT = "DIAGNOSTIC_REPORT"


class AgentCommandType(StrEnum):
    PING_BURST = "PING_BURST"
    DNS_CHECK = "DNS_CHECK"
    GATEWAY_CHECK = "GATEWAY_CHECK"


class CommandStatus(StrEnum):
    PENDING = "PENDING"
    DISPATCHED = "DISPATCHED"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"


class AuditActorType(StrEnum):
    USER = "USER"
    AGENT = "AGENT"
    DEMO_SANDBOX = "DEMO_SANDBOX"
    SYSTEM = "SYSTEM"
