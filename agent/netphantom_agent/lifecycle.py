"""Deterministic agent lifecycle state machine and Windows-safe graceful shutdown."""

from __future__ import annotations

import asyncio
import logging
import signal
import sys
import time
from collections.abc import Awaitable, Callable
from enum import StrEnum
from typing import Any

from netphantom_agent import __version__
from netphantom_agent.buffer import OfflineRingBuffer
from netphantom_agent.config import AgentConfig
from netphantom_agent.errors import AgentEnvironmentError, AgentLifecycleError
from netphantom_agent.logging import configure_agent_logging
from netphantom_agent.metrics import SystemMetricsCollector, SystemMetricsSnapshot
from netphantom_agent.payload import (
    build_heartbeat_payload,
    map_diagnostic_snapshot_to_record,
    map_system_snapshot_to_record,
)
from netphantom_agent.platform import (
    HostEnvironmentInfo,
    PlatformNetworkAdapter,
    create_platform_adapter,
)
from netphantom_agent.probes import NetworkDiagnosticProbeCollector, NetworkDiagnosticSnapshot
from netphantom_agent.transport import AgentHttpsTransport, compute_backoff_seconds

ShutdownHook = Callable[[], Awaitable[None] | None]
SnapshotCallback = Callable[[SystemMetricsSnapshot], Awaitable[None] | None]
DiagnosticCallback = Callable[[NetworkDiagnosticSnapshot], Awaitable[None] | None]


class AgentState(StrEnum):
    """Explicit finite states for the NetPhantom local monitoring agent lifecycle."""

    CREATED = "CREATED"
    INITIALIZING = "INITIALIZING"
    VALIDATING = "VALIDATING"
    READY = "READY"
    RUNNING = "RUNNING"
    STOPPING = "STOPPING"
    STOPPED = "STOPPED"
    FAILED = "FAILED"


class AgentLifecycleManager:
    """Manages startup validation, OS-safe signal handling, idle core loop, and clean shutdown.

    Milestone 4.1 scope:
    - Validates Python >= 3.12, host capabilities, and writable local data directory.
    - Runs an outbound-only, zero-inbound-listener core loop awaiting shutdown cleanly.
    - Does NOT collect live system metrics (Milestone 4.2), execute network probes (Milestone 4.3),
      or transmit live telemetry batches (Milestone 4.4).
    """

    def __init__(
        self,
        config: AgentConfig,
        *,
        adapter: PlatformNetworkAdapter | None = None,
        logger: logging.Logger | None = None,
        metrics_collector: SystemMetricsCollector | None = None,
        on_snapshot: SnapshotCallback | None = None,
        probe_collector: NetworkDiagnosticProbeCollector | None = None,
        on_diagnostic_snapshot: DiagnosticCallback | None = None,
        buffer: OfflineRingBuffer | None = None,
        transport: AgentHttpsTransport | None = None,
    ) -> None:
        self._config = config
        self._adapter = adapter
        self._logger = logger
        self._metrics_collector = metrics_collector
        self._on_snapshot = on_snapshot
        self._probe_collector = probe_collector
        self._on_diagnostic_snapshot = on_diagnostic_snapshot
        self._buffer = buffer
        self._transport = transport
        self._state: AgentState = AgentState.CREATED
        self._environment: HostEnvironmentInfo | None = None
        self._shutdown_event: asyncio.Event | None = None
        self._shutdown_hooks: list[ShutdownHook] = []
        self._samples_collected: int = 0
        self._probe_cycles_collected: int = 0
        self._started_monotonic: float = time.monotonic()

    @property
    def samples_collected(self) -> int:
        return self._samples_collected

    @property
    def probe_cycles_collected(self) -> int:
        return self._probe_cycles_collected

    @property
    def state(self) -> AgentState:
        return self._state

    @property
    def config(self) -> AgentConfig:
        return self._config

    @property
    def environment(self) -> HostEnvironmentInfo | None:
        return self._environment

    @property
    def logger(self) -> logging.Logger:
        if self._logger is None:
            self._logger = configure_agent_logging(
                level=self._config.log_level,
                log_format=self._config.log_format,
                secrets=(self._config.agent_token.get_secret_value(),),
            )
        return self._logger

    def register_shutdown_hook(self, hook: ShutdownHook) -> None:
        """Register a cleanup callback invoked in LIFO order during graceful shutdown."""
        self._shutdown_hooks.append(hook)

    def _transition(self, target: AgentState) -> None:
        previous = self._state
        self._state = target
        self.logger.debug(
            "Agent lifecycle transition",
            extra={"previous_state": previous.value, "state": target.value},
        )

    def initialize(self) -> HostEnvironmentInfo:
        """Validate host runtime, platform compatibility, and writable local data directory."""
        if self._state not in {AgentState.CREATED, AgentState.STOPPED}:
            raise AgentLifecycleError(f"Cannot initialize agent from state '{self._state.value}'.")

        self._transition(AgentState.INITIALIZING)
        try:
            min_version = (3, 12)
            if sys.version_info < min_version:
                raise AgentEnvironmentError(
                    f"Python 3.12+ is required (detected {sys.version.split()[0]})."
                )

            if self._adapter is None:
                self._adapter = create_platform_adapter()

            self._transition(AgentState.VALIDATING)
            env_info = self._adapter.detect_environment(
                data_dir=self._config.data_dir,
                packet_opted_in=self._config.enable_packet_inspection,
            )
            self._environment = env_info

            if not env_info.data_dir_writable:
                raise AgentEnvironmentError(
                    f"Local agent data directory '{env_info.data_dir}' is not writable."
                )

            self._transition(AgentState.READY)
            self.logger.info(
                "NetPhantom Local Agent initialized",
                extra={
                    "version": __version__,
                    "platform": self._adapter.platform_name,
                    "config": self._config.safe_summary(),
                    "environment": env_info.to_dict(),
                },
            )
            for warning in env_info.warnings:
                self.logger.warning("Host environment advisory", extra={"advisory": warning})

            return env_info
        except Exception:
            self._transition(AgentState.FAILED)
            raise

    def request_shutdown(self, reason: str = "requested") -> None:
        """Signal the running asyncio core loop to stop gracefully (thread-safe)."""
        self.logger.info("Shutdown requested", extra={"reason": reason})
        if self._shutdown_event is not None:
            self._shutdown_event.set()

    def _install_signal_handlers(
        self, loop: asyncio.AbstractEventLoop, event: asyncio.Event
    ) -> dict[int, Any]:
        """Install Windows-compatible signal handlers (no POSIX loop.add_signal_handler)."""
        previous: dict[int, Any] = {}
        handled_signals: list[int] = [signal.SIGINT]
        if hasattr(signal, "SIGTERM"):
            handled_signals.append(signal.SIGTERM)
        if hasattr(signal, "SIGBREAK"):
            handled_signals.append(signal.SIGBREAK)

        def _handle(signum: int, _frame: Any) -> None:
            sig_name = signal.Signals(signum).name
            loop.call_soon_threadsafe(self.request_shutdown, f"signal:{sig_name}")

        for sig in handled_signals:
            try:
                previous[sig] = signal.getsignal(sig)
                signal.signal(sig, _handle)
            except (ValueError, OSError):
                # Signal handlers can only be registered from the main interpreter thread
                continue
        return previous

    def _restore_signal_handlers(self, previous: dict[int, Any]) -> None:
        for sig, handler in previous.items():
            try:
                signal.signal(sig, handler)
            except (ValueError, OSError):
                continue

    async def _run_metrics_loop(
        self,
        event: asyncio.Event,
        *,
        max_runtime_seconds: float | None,
    ) -> None:
        assert self._metrics_collector is not None
        loop = asyncio.get_running_loop()
        deadline = (
            loop.time() + max_runtime_seconds if max_runtime_seconds is not None else None
        )

        await asyncio.to_thread(self._metrics_collector.prime)

        while not event.is_set():
            wait_seconds = float(self._config.interval_seconds)
            if deadline is not None:
                remaining = deadline - loop.time()
                if remaining <= 0.0:
                    self.logger.info(
                        "Bounded runtime window elapsed; initiating graceful shutdown",
                        extra={"max_runtime_seconds": max_runtime_seconds},
                    )
                    break
                wait_seconds = min(wait_seconds, remaining)

            try:
                await asyncio.wait_for(event.wait(), timeout=wait_seconds)
                break
            except TimeoutError:
                pass

            if deadline is not None and loop.time() >= deadline:
                # Collect final sample only if runtime did not expire before the interval tick
                if wait_seconds < float(self._config.interval_seconds):
                    self.logger.info(
                        "Bounded runtime window elapsed; initiating graceful shutdown",
                        extra={"max_runtime_seconds": max_runtime_seconds},
                    )
                    break

            snapshot = await self._metrics_collector.collect_async()
            self._samples_collected += 1
            self.logger.info(
                "System metrics snapshot collected",
                extra={
                    "source_type": snapshot.source_type,
                    "sample_no": self._samples_collected,
                    "cpu_overall_pct": snapshot.cpu.overall_percent,
                    "memory_utilization_pct": snapshot.memory.utilization_pct,
                    "disk_count": len(snapshot.disks),
                    "interface_count": len(snapshot.interfaces),
                    "warning_count": len(snapshot.warnings),
                },
            )
            if self._buffer is not None:
                record = map_system_snapshot_to_record(snapshot)
                await asyncio.to_thread(
                    self._buffer.enqueue,
                    record,
                    dedupe_key=f"sys:{snapshot.collected_at_utc.isoformat()}",
                )
            if self._on_snapshot is not None:
                cb_result = self._on_snapshot(snapshot)
                if cb_result is not None:
                    await cb_result

    async def _run_probes_loop(
        self,
        event: asyncio.Event,
        *,
        max_runtime_seconds: float | None,
    ) -> None:
        assert self._probe_collector is not None
        loop = asyncio.get_running_loop()
        deadline = (
            loop.time() + max_runtime_seconds if max_runtime_seconds is not None else None
        )

        while not event.is_set():
            wait_seconds = float(self._config.probe_interval_seconds)
            if deadline is not None:
                remaining = deadline - loop.time()
                if remaining <= 0.0:
                    break
                wait_seconds = min(wait_seconds, remaining)

            try:
                await asyncio.wait_for(event.wait(), timeout=wait_seconds)
                break
            except TimeoutError:
                pass

            if deadline is not None and loop.time() >= deadline:
                if wait_seconds < float(self._config.probe_interval_seconds):
                    break

            diag = await self._probe_collector.collect_async()
            self._probe_cycles_collected += 1
            self.logger.info(
                "Network diagnostic probes completed",
                extra={
                    "source_type": diag.source_type,
                    "cycle_no": self._probe_cycles_collected,
                    "connectivity_state": diag.classification.state.value,
                    "gateway_status": diag.gateway.status,
                    "dns_probe_count": len(diag.dns_probes),
                    "latency_probe_count": len(diag.latency_probes),
                },
            )
            if self._buffer is not None:
                diag_record = map_diagnostic_snapshot_to_record(diag)
                await asyncio.to_thread(
                    self._buffer.enqueue,
                    diag_record,
                    dedupe_key=f"probe:{diag.collected_at_utc.isoformat()}",
                )
            if self._on_diagnostic_snapshot is not None:
                cb_result = self._on_diagnostic_snapshot(diag)
                if cb_result is not None:
                    await cb_result

    async def _run_heartbeat_loop(
        self,
        event: asyncio.Event,
        *,
        max_runtime_seconds: float | None,
    ) -> None:
        assert self._transport is not None
        loop = asyncio.get_running_loop()
        deadline = (
            loop.time() + max_runtime_seconds if max_runtime_seconds is not None else None
        )

        while not event.is_set() and not self._transport.auth_halted:
            pending = (
                await asyncio.to_thread(self._buffer.pending_count)
                if self._buffer is not None
                else 0
            )
            dropped = (
                await asyncio.to_thread(self._buffer.dropped_count)
                if self._buffer is not None
                else 0
            )
            payload = build_heartbeat_payload(
                env_info=self._environment,
                packet_inspection_opted_in=self._config.enable_packet_inspection,
                uptime_seconds=round(time.monotonic() - self._started_monotonic, 2),
                buffer_pending_count=pending,
                dropped_buffer_count=dropped,
            )
            outcome = await self._transport.send_heartbeat(payload)
            if outcome.kind == "AUTH_REJECTED":
                self.request_shutdown("agent_credentials_rejected")
                break

            wait_seconds = float(self._config.heartbeat_interval_seconds)
            if outcome.retry_after_seconds is not None:
                wait_seconds = max(wait_seconds, outcome.retry_after_seconds)
            if deadline is not None:
                remaining = deadline - loop.time()
                if remaining <= 0.0:
                    break
                wait_seconds = min(wait_seconds, remaining)

            try:
                await asyncio.wait_for(event.wait(), timeout=wait_seconds)
                break
            except TimeoutError:
                pass

    async def _run_flush_loop(
        self,
        event: asyncio.Event,
        *,
        max_runtime_seconds: float | None,
    ) -> None:
        assert self._transport is not None
        assert self._buffer is not None
        loop = asyncio.get_running_loop()
        deadline = (
            loop.time() + max_runtime_seconds if max_runtime_seconds is not None else None
        )
        failure_attempt = 0

        while not event.is_set() and not self._transport.auth_halted:
            outcomes = await self._transport.flush_all_available(self._buffer)
            if any(o.kind == "AUTH_REJECTED" for o in outcomes):
                self.request_shutdown("agent_credentials_rejected")
                break

            transient = next(
                (o for o in outcomes if o.kind in {"TRANSIENT_ERROR", "TLS_ERROR"}),
                None,
            )
            if transient is not None:
                failure_attempt += 1
                wait_seconds = (
                    transient.retry_after_seconds
                    if transient.retry_after_seconds is not None
                    else compute_backoff_seconds(failure_attempt)
                )
            else:
                failure_attempt = 0
                wait_seconds = float(self._config.interval_seconds)

            if deadline is not None:
                remaining = deadline - loop.time()
                if remaining <= 0.0:
                    break
                wait_seconds = min(wait_seconds, remaining)

            try:
                await asyncio.wait_for(event.wait(), timeout=wait_seconds)
                break
            except TimeoutError:
                pass

    async def run(
        self,
        *,
        shutdown_event: asyncio.Event | None = None,
        max_runtime_seconds: float | None = None,
        install_signals: bool = True,
    ) -> None:
        """Execute the agent lifecycle loop until signaled or bounded timeout elapses."""
        if self._state == AgentState.CREATED:
            self.initialize()
        if self._state != AgentState.READY:
            raise AgentLifecycleError(
                f"Agent must be READY before running (current: {self._state.value})."
            )

        loop = asyncio.get_running_loop()
        event = shutdown_event or asyncio.Event()
        self._shutdown_event = event
        previous_handlers = (
            self._install_signal_handlers(loop, event) if install_signals else {}
        )

        self._transition(AgentState.RUNNING)
        self.logger.info(
            "Agent lifecycle running (outbound-only, zero inbound listeners)",
            extra={
                "agent_id": self._config.agent_id,
                "server_url": self._config.server_url,
                "interval_seconds": self._config.interval_seconds,
                "probe_interval_seconds": self._config.probe_interval_seconds,
                "metrics_collection_enabled": self._metrics_collector is not None,
                "network_probes_enabled": self._probe_collector is not None,
            },
        )

        try:
            loops: list[Awaitable[None]] = []
            if self._metrics_collector is not None:
                loops.append(
                    self._run_metrics_loop(event, max_runtime_seconds=max_runtime_seconds)
                )
            if self._probe_collector is not None:
                loops.append(
                    self._run_probes_loop(event, max_runtime_seconds=max_runtime_seconds)
                )
            if self._transport is not None:
                loops.append(
                    self._run_heartbeat_loop(event, max_runtime_seconds=max_runtime_seconds)
                )
                if self._buffer is not None:
                    loops.append(
                        self._run_flush_loop(event, max_runtime_seconds=max_runtime_seconds)
                    )

            if loops:
                await asyncio.gather(*loops)
            elif max_runtime_seconds is not None:
                try:
                    await asyncio.wait_for(event.wait(), timeout=max_runtime_seconds)
                except TimeoutError:
                    self.logger.info(
                        "Bounded runtime window elapsed; initiating graceful shutdown",
                        extra={"max_runtime_seconds": max_runtime_seconds},
                    )
            else:
                await event.wait()
        except asyncio.CancelledError:
            self.logger.info("Agent run task cancelled; initiating graceful shutdown")
        finally:
            self._restore_signal_handlers(previous_handlers)
            await self.shutdown()

    async def shutdown(self) -> None:
        """Idempotently execute registered cleanup hooks and finalize STOPPED state."""
        if self._state == AgentState.STOPPED:
            return
        self._transition(AgentState.STOPPING)
        if self._transport is not None and self._buffer is not None:
            if not self._transport.auth_halted:
                try:
                    await asyncio.wait_for(
                        self._transport.flush_buffer_once(self._buffer),
                        timeout=2.0,
                    )
                except Exception as exc:
                    self.logger.warning(
                        "Final shutdown telemetry flush skipped; batch remains safely buffered",
                        extra={"error_type": type(exc).__name__},
                    )
        if self._transport is not None:
            try:
                await self._transport.close()
            except Exception as exc:
                self.logger.error("Error closing HTTPS transport", extra={"error": str(exc)})
        if self._buffer is not None:
            try:
                await asyncio.to_thread(self._buffer.close)
            except Exception as exc:
                self.logger.error("Error closing offline ring buffer", extra={"error": str(exc)})
        for hook in reversed(self._shutdown_hooks):
            try:
                result = hook()
                if result is not None:
                    await result
            except Exception as exc:
                self.logger.error(
                    "Error during shutdown hook cleanup",
                    extra={"error": str(exc)},
                )
        self._transition(AgentState.STOPPED)
        self.logger.info("NetPhantom Local Agent stopped cleanly")
