"""Milestone 4.1 unit tests for config, secret-redacting logging, lifecycle, and CLI."""

from __future__ import annotations

import asyncio
import io
import json
from pathlib import Path

import pytest
from pydantic import SecretStr, ValidationError

from netphantom_agent.cli import main
from netphantom_agent.config import AgentConfig, load_agent_config, mask_token_prefix
from netphantom_agent.errors import (
    AgentConfigError,
    AgentEnvironmentError,
    AgentLifecycleError,
    ExitCode,
)
from netphantom_agent.lifecycle import AgentLifecycleManager, AgentState
from netphantom_agent.logging import REDACTED_PLACEHOLDER, configure_agent_logging
from netphantom_agent.platform import (
    HostEnvironmentInfo,
    PacketCaptureCapability,
    PingProbeResult,
    PlatformNetworkAdapter,
    create_platform_adapter,
)

VALID_UUID = "2c8d3e41-72b0-42a2-99e1-3b27e91f1a01"
SAMPLE_AGENT_CRED = "np_agt_9f8e7d6c5b4a3210fedcba9876543210"


class _StubPlatformAdapter(PlatformNetworkAdapter):
    """Deterministic stub adapter for OS-independent lifecycle and error-handling tests."""

    def __init__(self, *, writable: bool = True, data_dir: Path | None = None) -> None:
        self._writable = writable
        self._data_dir = data_dir or Path("stub_data")

    @property
    def platform_name(self) -> str:
        return "windows"

    def resolve_default_data_dir(self) -> Path:
        return self._data_dir

    def detect_environment(
        self,
        *,
        data_dir: Path | None = None,
        packet_opted_in: bool = False,
    ) -> HostEnvironmentInfo:
        resolved = data_dir or self._data_dir
        return HostEnvironmentInfo(
            os_name="Windows",
            os_version="10.0.22631",
            architecture="AMD64",
            python_version="3.13.14",
            hostname="stub-workstation",
            is_admin=False,
            data_dir=str(resolved),
            data_dir_writable=self._writable,
            psutil_available=True,
            dnspython_available=True,
            ping_executable=r"C:\Windows\System32\ping.exe",
            packet_capture=self.detect_packet_capture_capability(packet_opted_in),
            warnings=("Non-admin standard mode active.",),
        )

    async def get_default_gateway(self) -> str | None:
        raise NotImplementedError

    async def get_system_dns_resolvers(self) -> list[str]:
        raise NotImplementedError

    async def ping_host(
        self, target: str, count: int = 5, timeout_ms: int = 1500
    ) -> PingProbeResult:
        raise NotImplementedError

    def detect_packet_capture_capability(self, opted_in: bool) -> PacketCaptureCapability:
        return PacketCaptureCapability(
            available=False,
            opted_in=opted_in,
            reason="Disabled by default" if not opted_in else "Npcap absent in stub",
        )


def test_config_validates_uuid_token_and_consent_gate() -> None:
    with pytest.raises(ValidationError, match="UUID"):
        AgentConfig(
            server_url="https://netphantom-api.embarko.app",
            agent_id="not-a-uuid",
            agent_token=SecretStr(SAMPLE_AGENT_CRED),
        )

    with pytest.raises(ValidationError, match="12 characters"):
        AgentConfig(
            server_url="https://netphantom-api.embarko.app",
            agent_id=VALID_UUID,
            agent_token=SecretStr("short"),
        )

    with pytest.raises(ValidationError, match="explicit local host consent"):
        AgentConfig(
            server_url="https://netphantom-api.embarko.app",
            agent_id=VALID_UUID,
            agent_token=SecretStr(SAMPLE_AGENT_CRED),
            enable_packet_inspection=True,
            packet_inspection_consent_confirmed=False,
        )

    consented = AgentConfig(
        server_url="https://netphantom-api.embarko.app/",
        agent_id=VALID_UUID.upper(),
        agent_token=SecretStr(SAMPLE_AGENT_CRED),
        enable_packet_inspection=True,
        packet_inspection_consent_confirmed=True,
    )
    assert consented.server_url == "https://netphantom-api.embarko.app"
    assert consented.agent_id == VALID_UUID
    summary = consented.safe_summary()
    assert SAMPLE_AGENT_CRED not in json.dumps(summary)
    assert summary["token_prefix"] == mask_token_prefix(SAMPLE_AGENT_CRED)


def test_load_agent_config_precedence_and_env_file(tmp_path: Path) -> None:
    env_file = tmp_path / "agent.env"
    env_file.write_text(
        "\n".join(
            [
                "# Local test agent config",
                "NETPHANTOM_SERVER_URL=https://from-file.example.com",
                f"NETPHANTOM_AGENT_ID={VALID_UUID}",
                f"NETPHANTOM_AGENT_TOKEN={SAMPLE_AGENT_CRED}",
                "NETPHANTOM_INTERVAL_SECONDS=15",
            ]
        ),
        encoding="utf-8",
    )

    cfg = load_agent_config(
        env_file=env_file,
        env={"NETPHANTOM_INTERVAL_SECONDS": "20"},
        cli_overrides={"interval_seconds": 10},
    )
    assert cfg.server_url == "https://from-file.example.com"
    assert cfg.interval_seconds == 10

    with pytest.raises(AgentConfigError, match="not found"):
        load_agent_config(env_file=tmp_path / "missing.env", env={})


def test_logging_redacts_tokens_and_bearer_headers_in_json_and_text() -> None:
    for fmt in ("json", "text"):
        stream = io.StringIO()
        logger = configure_agent_logging(
            level="DEBUG",
            log_format=fmt,
            secrets=(SAMPLE_AGENT_CRED,),
            stream=stream,
        )
        logger.info(
            "Testing auth header Authorization: Bearer %s and token %s",
            "eyJhbGciOiJIUzI1NiJ9.secret.sig",
            SAMPLE_AGENT_CRED,
            extra={
                "raw_token": SAMPLE_AGENT_CRED,
                "nested": {"hdr": f"Bearer {SAMPLE_AGENT_CRED}"},
            },
        )
        output = stream.getvalue()
        assert SAMPLE_AGENT_CRED not in output
        assert "eyJhbGciOiJIUzI1NiJ9" not in output
        assert REDACTED_PLACEHOLDER in output
        if fmt == "json":
            parsed = json.loads(output.strip())
            assert parsed["level"] == "INFO"
            assert parsed["context"]["raw_token"] == REDACTED_PLACEHOLDER


async def test_lifecycle_startup_shutdown_hooks_and_failure_states(tmp_path: Path) -> None:
    cfg = AgentConfig(
        server_url="https://netphantom-api.embarko.app",
        agent_id=VALID_UUID,
        agent_token=SecretStr(SAMPLE_AGENT_CRED),
        data_dir=tmp_path,
    )
    stream = io.StringIO()
    logger = configure_agent_logging(
        level="INFO",
        log_format="json",
        secrets=(SAMPLE_AGENT_CRED,),
        stream=stream,
    )
    manager = AgentLifecycleManager(
        cfg, adapter=_StubPlatformAdapter(data_dir=tmp_path), logger=logger
    )
    assert manager.state == AgentState.CREATED

    hook_order: list[str] = []
    manager.register_shutdown_hook(lambda: hook_order.append("first"))

    async def _async_hook() -> None:
        hook_order.append("second")

    manager.register_shutdown_hook(_async_hook)

    env_info = manager.initialize()
    assert manager.state == AgentState.READY
    assert env_info.data_dir_writable is True

    with pytest.raises(AgentLifecycleError):
        manager.initialize()

    shutdown_evt = asyncio.Event()
    run_task = asyncio.create_task(manager.run(shutdown_event=shutdown_evt, install_signals=False))
    await asyncio.sleep(0.02)
    assert manager.state == AgentState.RUNNING
    manager.request_shutdown("unit-test")
    await run_task

    assert manager.state == AgentState.STOPPED
    assert hook_order == ["second", "first"]
    assert SAMPLE_AGENT_CRED not in stream.getvalue()

    # Unwritable data directory transitions cleanly to FAILED
    failing_manager = AgentLifecycleManager(
        cfg, adapter=_StubPlatformAdapter(writable=False, data_dir=tmp_path), logger=logger
    )
    with pytest.raises(AgentEnvironmentError, match="not writable"):
        failing_manager.initialize()
    assert failing_manager.state == AgentState.FAILED


def test_cli_check_env_dry_run_and_error_exit_codes(tmp_path: Path) -> None:
    base_env = {
        "NETPHANTOM_SERVER_URL": "https://netphantom-api.embarko.app",
        "NETPHANTOM_AGENT_ID": VALID_UUID,
        "NETPHANTOM_AGENT_TOKEN": SAMPLE_AGENT_CRED,
        "NETPHANTOM_DATA_DIR": str(tmp_path),
    }

    # --check-env succeeds cleanly without leaking secrets
    out, err = io.StringIO(), io.StringIO()
    code = main(
        ["--check-env"],
        env=base_env,
        stdout=out,
        stderr=err,
        adapter=_StubPlatformAdapter(data_dir=tmp_path),
    )
    assert code == ExitCode.OK
    summary = json.loads(out.getvalue())
    assert summary["status"] == "ready"
    assert SAMPLE_AGENT_CRED not in out.getvalue()
    assert SAMPLE_AGENT_CRED not in err.getvalue()

    # --dry-run runs lifecycle startup + graceful shutdown
    out2, err2 = io.StringIO(), io.StringIO()
    code2 = main(
        ["--dry-run"],
        env=base_env,
        stdout=out2,
        stderr=err2,
        adapter=_StubPlatformAdapter(data_dir=tmp_path),
    )
    assert code2 == ExitCode.OK
    assert SAMPLE_AGENT_CRED not in err2.getvalue()

    # Missing required token -> CONFIG_ERROR (exit 2)
    out3, err3 = io.StringIO(), io.StringIO()
    code3 = main(
        ["--check-env"],
        env={"NETPHANTOM_SERVER_URL": "https://netphantom-api.embarko.app"},
        stdout=out3,
        stderr=err3,
        adapter=_StubPlatformAdapter(data_dir=tmp_path),
    )
    assert code3 == ExitCode.CONFIG_ERROR
    assert "CONFIG_ERROR" in err3.getvalue()

    # Packet inspection without explicit local consent -> CONFIG_ERROR (exit 2)
    out4, err4 = io.StringIO(), io.StringIO()
    code4 = main(
        ["--check-env", "--enable-packet-inspection"],
        env=base_env,
        stdout=out4,
        stderr=err4,
        adapter=_StubPlatformAdapter(data_dir=tmp_path),
    )
    assert code4 == ExitCode.CONFIG_ERROR

    # Unsupported platform factory raises AgentEnvironmentError
    with pytest.raises(AgentEnvironmentError, match="Unsupported host platform"):
        create_platform_adapter("darwin")
