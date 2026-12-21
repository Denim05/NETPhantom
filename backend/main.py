"""Embarko & Uvicorn entrypoint for NetPhantom Backend.

Reads PORT dynamically from environment and binds 0.0.0.0 per Embarko deploy spec.
"""

from __future__ import annotations

import os

import uvicorn

from app.factory import create_app

app = create_app()

if __name__ == "__main__":
    uvicorn.run(
        app,
        host=os.environ.get("HOST", "0.0.0.0"),  # noqa: S104  # Required by Embarko & Docker
        port=int(os.environ.get("PORT", "8000")),
        log_level=os.environ.get("LOG_LEVEL", "info").lower(),
    )
