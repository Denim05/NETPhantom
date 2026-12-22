"""Command-line interface for the standalone NetPhantom Local Monitoring Agent (Milestone 4.1)."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any, TextIO

from netphantom_agent import __version__
from netphantom_agent.buffer import OfflineRingBuffer
from netphantom_agent.config import load_agent_config
from netphantom_agent.errors import AgentConfigError, AgentError, ExitCode
from netphantom_agent.lifecycle import AgentLifecycleManager
from netphantom_agent.logging import configure_agent_logging, scrub_secrets
from netphantom_agent.metrics import SystemMetricsCollector
from netphantom_agent.platform import PlatformNetworkAdapter, create_platform_adapter
from netphantom_agent.probes import NetworkDiagnosticProbeCollector
from netphantom_agent.transport import AgentHttpsTransport


def build_argument_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="netphantom-agent",
        description=(
            "NetPhantom Standalone Local Monitoring Agent (Read-Only, Outbound-Only HTTPS). "
            "Milestone 4.1 Core & Windows Compatibility."
        ),
    )
    parser.add_argument("--version", action="version", version=f"netphantom-agent {__version__}")
    parser.add_argument(
        "--env-file",
        type=Path,
        default=None,
        help="Optional local .env file path (never commit agent tokens to version control).",
    )
    parser.add_argument("--server-url", default=None, help="Override NETPHANTOM_SERVER_URL.")
    parser.add_argument("--agent-id", default=None, help="Override NETPHANTOM_AGENT_ID (UUID).")
    parser.add_argument(
        "--interval",
        type=int,
        default=None,
        help="Override probe interval in seconds (2-60).",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=None,
        help="Override local writable data dir (defaults to %%LOCALAPPDATA%%\\NetPhantom\\agent).",
    )
    parser.add_argument(
        "--allow-insecure-localhost",
        action="store_true",
        default=None,
        help="Allow plaintext http:// strictly for localhost/127.0.0.1 development.",
    )
    parser.add_argument(
        "--enable-packet-inspection",
        action="store_true",
        default=None,
        help="P2 optional header-metadata-only mode (requires --i-consent-header-metadata-only).",
    )
    parser.add_argument(
        "--i-consent-header-metadata-only",
        action="store_true",
        default=None,
        help="Explicit local host consent required alongside --enable-packet-inspection (DEC-005).",
    )
    parser.add_argument(
        "--log-level",
        choices=["DEBUG", "INFO", "WARNING", "ERROR"],
        default=None,
        help="Logging verbosity level.",
    )
    parser.add_argument(
        "--log-format",
        choices=["json", "text"],
        default=None,
        help="Log output format (json or text).",
    )
    parser.add_argument(
        "--check-env",
        action="store_true",
        help="Validate configuration and host environment, print non-secret summary, and exit.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run full startup validation and immediate graceful shutdown test without looping.",
    )
    parser.add_argument(
        "--collect-samples",
        type=int,
        default=None,
        help="Collect N local OS metric snapshots (1-20), print JSON to stdout, and exit.",
    )
    parser.add_argument(
        "--sample-delay-seconds",
        type=float,
        default=1.0,
        help="Delay in seconds between snapshots when --collect-samples > 1 (default 1.0).",
    )
    parser.add_argument(
        "--run-probes",
        action="store_true",
        help="Run one read-only network diagnostic probe cycle locally, print JSON, and exit.",
    )
    parser.add_argument(
        "--max-runtime-seconds",
        type=float,
        default=None,
        help="Optional bounded runtime window (useful for automated smoke tests).",
    )
    return parser


def _build_cli_overrides(args: argparse.Namespace) -> dict[str, Any]:
    overrides: dict[str, Any] = {}
    if args.server_url is not None:
        overrides["server_url"] = args.server_url
    if args.agent_id is not None:
        overrides["agent_id"] = args.agent_id
    if args.interval is not None:
        overrides["interval_seconds"] = args.interval
    if args.data_dir is not None:
        overrides["data_dir"] = args.data_dir
    if args.allow_insecure_localhost is True:
        overrides["allow_insecure_localhost"] = True
    if args.enable_packet_inspection is True:
        overrides["enable_packet_inspection"] = True
    if args.i_consent_header_metadata_only is True:
        overrides["packet_inspection_consent_confirmed"] = True
    if args.log_level is not None:
        overrides["log_level"] = args.log_level
    if args.log_format is not None:
        overrides["log_format"] = args.log_format
    return overrides


def main(
    argv: Sequence[str] | None = None,
    *,
    env: Mapping[str, str] | None = None,
    stdout: TextIO | None = None,
    stderr: TextIO | None = None,
    adapter: PlatformNetworkAdapter | None = None,
) -> int:
    """CLI entrypoint returning deterministic ExitCode integer values."""
    out = stdout or sys.stdout
    err = stderr or sys.stderr
    parser = build_argument_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)
    known_secrets: tuple[str, ...] = ()

    try:
        config = load_agent_config(
            env=env,
            env_file=args.env_file,
            cli_overrides=_build_cli_overrides(args),
        )
        if args.collect_samples is not None:
            if not (1 <= args.collect_samples <= 20):
                raise AgentConfigError("--collect-samples must be between 1 and 20.")
            if args.sample_delay_seconds < 0.0 or args.sample_delay_seconds > 60.0:
                raise AgentConfigError("--sample-delay-seconds must be between 0 and 60.")
        known_secrets = (config.agent_token.get_secret_value(),)
        logger = configure_agent_logging(
            level=config.log_level,
            log_format=config.log_format,
            secrets=known_secrets,
            stream=err,
        )
        resolved_adapter = adapter or create_platform_adapter()
        collector = SystemMetricsCollector(agent_id=config.agent_id, logger=logger)
        probe_collector = NetworkDiagnosticProbeCollector(
            agent_id=config.agent_id,
            adapter=resolved_adapter,
            dns_targets=config.dns_targets,
            latency_targets=config.latency_targets,
            dns_timeout_seconds=config.dns_timeout_seconds,
            dns_max_retries=config.dns_max_retries,
            ping_count=config.ping_count,
            ping_timeout_ms=config.ping_timeout_ms,
            logger=logger,
        )
        manager = AgentLifecycleManager(
            config,
            adapter=resolved_adapter,
            logger=logger,
            metrics_collector=collector,
            probe_collector=probe_collector,
        )
        env_info = manager.initialize()

        if args.check_env:
            summary = {
                "status": "ready",
                "version": __version__,
                "config": config.safe_summary(),
                "environment": env_info.to_dict(),
            }
            out.write(json.dumps(summary, indent=2) + "\n")
            return int(ExitCode.OK)

        if args.collect_samples is not None:
            async def _collect_n() -> list[dict[str, Any]]:
                collected: list[dict[str, Any]] = []
                for idx in range(args.collect_samples):
                    snap = await collector.collect_async()
                    collected.append(snap.model_dump(mode="json"))
                    if idx + 1 < args.collect_samples and args.sample_delay_seconds > 0:
                        await asyncio.sleep(args.sample_delay_seconds)
                return collected

            samples = asyncio.run(_collect_n())
            out.write(json.dumps({"samples": samples}, indent=2) + "\n")
            return int(ExitCode.OK)

        if args.run_probes:
            diag = asyncio.run(probe_collector.collect_async())
            out.write(json.dumps(diag.model_dump(mode="json"), indent=2) + "\n")
            return int(ExitCode.OK)

        if args.dry_run:
            asyncio.run(manager.run(max_runtime_seconds=0.05, install_signals=False))
            return int(ExitCode.OK)

        buffer_path = Path(env_info.data_dir) / "agent_buffer.db"
        ring_buffer = OfflineRingBuffer(
            buffer_path,
            max_bytes=config.max_buffer_mb * 1024 * 1024,
            max_age_seconds=config.max_buffer_hours * 3600,
            logger=logger,
        )
        ring_buffer.open()
        transport = AgentHttpsTransport(config, logger=logger)
        live_manager = AgentLifecycleManager(
            config,
            adapter=resolved_adapter,
            logger=logger,
            metrics_collector=collector,
            probe_collector=probe_collector,
            buffer=ring_buffer,
            transport=transport,
        )
        live_manager.initialize()
        asyncio.run(
            live_manager.run(
                max_runtime_seconds=args.max_runtime_seconds,
                install_signals=True,
            )
        )
        return int(ExitCode.OK)

    except AgentError as exc:
        err.write(f"ERROR [{exc.exit_code.name}]: {scrub_secrets(str(exc), known_secrets)}\n")
        return int(exc.exit_code)
    except KeyboardInterrupt:
        return int(ExitCode.OK)
    except Exception as exc:
        err.write(
            f"ERROR [RUNTIME_ERROR]: Unexpected failure: {scrub_secrets(str(exc), known_secrets)}\n"
        )
        return int(ExitCode.RUNTIME_ERROR)
