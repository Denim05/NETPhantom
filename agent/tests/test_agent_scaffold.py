"""Milestone 3.1 foundation tests for the standalone Local Monitoring Agent scaffold."""

from __future__ import annotations

import pytest
from pydantic import SecretStr, ValidationError

from netphantom_agent.config import AgentConfig
from netphantom_agent.platform.base import PlatformNetworkAdapter


def test_packet_inspection_defaults_disabled() -> None:
    cfg = AgentConfig(
        server_url="https://netphantom-api.embarko.app",
        agent_id="2c8d3e41-72b0-42a2-99e1-3b27e91f1a01",
        agent_token=SecretStr("np_agt_test_token_value"),
    )
    assert cfg.enable_packet_inspection is False
    assert cfg.interval_seconds == 5


def test_non_localhost_plaintext_http_rejected() -> None:
    with pytest.raises(ValidationError, match="https://"):
        AgentConfig(
            server_url="http://example.com",
            agent_id="2c8d3e41-72b0-42a2-99e1-3b27e91f1a01",
            agent_token=SecretStr("np_agt_test_token_value"),
            allow_insecure_localhost=True,
        )


def test_localhost_http_allowed_only_with_explicit_flag() -> None:
    with pytest.raises(ValidationError):
        AgentConfig(
            server_url="http://localhost:8000",
            agent_id="2c8d3e41-72b0-42a2-99e1-3b27e91f1a01",
            agent_token=SecretStr("np_agt_test_token_value"),
            allow_insecure_localhost=False,
        )

    cfg = AgentConfig(
        server_url="http://localhost:8000",
        agent_id="2c8d3e41-72b0-42a2-99e1-3b27e91f1a01",
        agent_token=SecretStr("np_agt_test_token_value"),
        allow_insecure_localhost=True,
    )
    assert cfg.server_url == "http://localhost:8000"


def test_platform_adapter_is_abstract() -> None:
    with pytest.raises(TypeError):
        PlatformNetworkAdapter()  # type: ignore[abstract]
