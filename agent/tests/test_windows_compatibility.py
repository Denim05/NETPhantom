"""Windows-specific compatibility tests executed on live Windows 10/11 hosts (Milestone 4.1)."""

from __future__ import annotations

import io
import sys
from pathlib import Path

import pytest
from pydantic import SecretStr

from netphantom_agent.config import AgentConfig
from netphantom_agent.lifecycle import AgentLifecycleManager, AgentState
from netphantom_agent.logging import configure_agent_logging
from netphantom_agent.platform import WindowsPlatformAdapter, create_platform_adapter
from netphantom_agent.platform.windows import is_windows_admin

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="Windows-only compatibility tests")

VALID_UUID = "2c8d3e41-72b0-42a2-99e1-3b27e91f1a01"
SAMPLE_WIN_CRED = "np_agt_win11_compat_token_0123456789ab"


def test_windows_platform_adapter_factory_and_host_detection(tmp_path: Path) -> None:
    adapter = create_platform_adapter()
    assert isinstance(adapter, WindowsPlatformAdapter)
    assert adapter.platform_name == "windows"

    admin_flag = is_windows_admin()
    assert isinstance(admin_flag, bool)

    default_dir = adapter.resolve_default_data_dir()
    assert default_dir.parts[-2:] == ("NetPhantom", "agent")

    ping_exe = adapter.locate_ping_executable()
    assert ping_exe is not None
    assert ping_exe.lower().endswith(r"\system32\ping.exe")
    assert Path(ping_exe).is_file()

    env_info = adapter.detect_environment(data_dir=tmp_path, packet_opted_in=False)
    assert env_info.os_name == "Windows"
    assert env_info.data_dir_writable is True
    assert env_info.psutil_available is True
    assert env_info.dnspython_available is True
    assert env_info.packet_capture.opted_in is False
    assert env_info.packet_capture.available is False


async def test_windows_signal_handler_installation_and_graceful_shutdown(tmp_path: Path) -> None:
    cfg = AgentConfig(
        server_url="http://127.0.0.1:8000",
        agent_id=VALID_UUID,
        agent_token=SecretStr(SAMPLE_WIN_CRED),
        allow_insecure_localhost=True,
        data_dir=tmp_path,
        log_format="text",
    )
    stream = io.StringIO()
    logger = configure_agent_logging(
        level="INFO",
        log_format="text",
        secrets=(SAMPLE_WIN_CRED,),
        stream=stream,
    )
    manager = AgentLifecycleManager(cfg, logger=logger)
    manager.initialize()
    await manager.run(max_runtime_seconds=0.05, install_signals=True)
    assert manager.state == AgentState.STOPPED
    assert SAMPLE_WIN_CRED not in stream.getvalue()


async def test_windows_future_milestone_probes_raise_not_implemented() -> None:
    adapter = WindowsPlatformAdapter()
    with pytest.raises(NotImplementedError, match="Milestone 4.3"):
        await adapter.get_default_gateway()
    with pytest.raises(NotImplementedError, match="Milestone 4.3"):
        await adapter.get_system_dns_resolvers()
    with pytest.raises(NotImplementedError, match="Milestone 4.3"):
        await adapter.ping_host("1.1.1.1")
