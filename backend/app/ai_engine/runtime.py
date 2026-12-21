"""Decoupled runtime memory-safety & lazy-SDK primitives for PhantomAI (OPT-DEC-03/04).

Strictly stdlib-only (zero FastAPI, SQLAlchemy, Pandas, Scikit-learn, or google-genai imports
at module load time) to keep cold-start RSS minimal and honor NFR-018 modular boundaries.
"""

from __future__ import annotations

import asyncio
import ctypes
import gc
import importlib
import sys
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from typing import Any
from weakref import WeakKeyDictionary

_ml_training_semaphores: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore] = (
    WeakKeyDictionary()
)
# Dedicated single-worker executor keeps ML training serialized on one OS thread, preventing
# glibc per-thread arena multiplication inside 256 MB containers.
_ml_single_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="np-ml")


def _trim_linux_heap() -> None:
    gc.collect()
    if sys.platform == "linux":
        try:
            ctypes.CDLL("libc.so.6").malloc_trim(0)
        except (OSError, AttributeError):
            pass


def get_ml_training_semaphore() -> asyncio.Semaphore:
    """Return event-loop-scoped Semaphore(1) serializing memory-heavy IsolationForest fits."""
    loop = asyncio.get_running_loop()
    sem = _ml_training_semaphores.get(loop)
    if sem is None:
        sem = asyncio.Semaphore(1)
        _ml_training_semaphores[loop] = sem
    return sem


async def run_serialized_ml_training[T](
    func: Callable[..., T],
    *args: Any,
    **kwargs: Any,
) -> T:
    """Run CPU/memory-intensive ML training serialized via Semaphore(1) on a dedicated thread."""
    def _wrapped() -> T:
        try:
            return func(*args, **kwargs)
        finally:
            _trim_linux_heap()

    async with get_ml_training_semaphore():
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(_ml_single_executor, partial(_wrapped))


class LazyGeminiClientProvider:
    """Lazy, bounded, optional official `google-genai` SDK wrapper (DEC-004, OPT-DEC-04).

    Guarantees:
    - Never imports `google.genai` during ordinary application startup.
    - Never exposes `api_key` in repr/logs.
    - Returns `None` cleanly when unconfigured so deterministic offline fallback operates.
    - Enforces bounded concurrency (`asyncio.Semaphore`) and hard request timeouts.
    """

    def __init__(
        self,
        *,
        api_key: str,
        model: str = "gemini-2.5-flash",
        timeout_seconds: float = 15.0,
        max_concurrent: int = 2,
    ) -> None:
        self._api_key = api_key.strip()
        self.model = model
        self.timeout_seconds = max(3.0, min(60.0, float(timeout_seconds)))
        self.max_concurrent = max(1, min(8, int(max_concurrent)))
        self._client: Any | None = None
        self._semaphores: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore] = (
            WeakKeyDictionary()
        )

    def __repr__(self) -> str:
        return (
            f"LazyGeminiClientProvider(model={self.model!r}, configured={self.is_configured}, "
            f"timeout_seconds={self.timeout_seconds}, max_concurrent={self.max_concurrent})"
        )

    @property
    def is_configured(self) -> bool:
        return bool(self._api_key)

    @property
    def is_sdk_loaded(self) -> bool:
        return "google.genai" in sys.modules

    def _get_semaphore(self) -> asyncio.Semaphore:
        loop = asyncio.get_running_loop()
        sem = self._semaphores.get(loop)
        if sem is None:
            sem = asyncio.Semaphore(self.max_concurrent)
            self._semaphores[loop] = sem
        return sem

    def get_client(self) -> Any | None:
        """Lazily import `google.genai` and instantiate client only when API key is configured."""
        if not self.is_configured:
            return None
        if self._client is None:
            genai_mod = importlib.import_module("google.genai")
            self._client = genai_mod.Client(api_key=self._api_key)
        return self._client

    async def execute_bounded[T](
        self,
        fn: Callable[[Any], T],
    ) -> T | None:
        """Execute a Gemini SDK call under bounded concurrency and hard timeout.

        Returns `None` immediately when Gemini is unconfigured (deterministic fallback path).
        """
        client = self.get_client()
        if client is None:
            return None
        async with self._get_semaphore():
            return await asyncio.wait_for(
                asyncio.to_thread(fn, client),
                timeout=self.timeout_seconds,
            )
