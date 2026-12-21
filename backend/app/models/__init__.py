"""Normalized PostgreSQL 16+ ORM models registry (all 16 tables per 02_DATABASE_DESIGN.md)."""

from app.models.agent import AgentCommand, AgentRegistration
from app.models.audit import AuditLog
from app.models.device import Device
from app.models.diagnostic import (
    AIExplanation,
    Anomaly,
    ChatMessage,
    DiagnosticEvidence,
    Incident,
)
from app.models.simulation import (
    FaultScenario,
    SimulatedNetwork,
    SimulationLink,
    SimulationNode,
)
from app.models.telemetry import MonitoringSession, NetworkMetric
from app.models.user import User

__all__ = [
    "AIExplanation",
    "AgentCommand",
    "AgentRegistration",
    "Anomaly",
    "AuditLog",
    "ChatMessage",
    "Device",
    "DiagnosticEvidence",
    "FaultScenario",
    "Incident",
    "MonitoringSession",
    "NetworkMetric",
    "SimulatedNetwork",
    "SimulationLink",
    "SimulationNode",
    "User",
]
