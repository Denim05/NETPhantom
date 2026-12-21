"""Milestone 3.1 foundation tests: liveness, config hygiene, Embarko manifest, import boundaries."""

from __future__ import annotations

import ast
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.factory import create_app

BACKEND_ROOT = Path(__file__).resolve().parents[1]


def test_health_live_returns_ok_without_exposing_secrets() -> None:
    cfg = Settings(
        app_env="test",
        gemini_api_key="test-do-not-expose-key",
        jwt_secret_key="test-do-not-expose-jwt-secret-value",
    )
    client = TestClient(create_app(cfg))
    response = client.get("/health/live")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "netphantom-backend"
    assert body["realtime_transport_mode"] == "http_polling"
    assert body["ai_mode"] == "gemini_configured"

    raw_text = response.text
    assert "test-do-not-expose-key" not in raw_text
    assert "test-do-not-expose-jwt-secret-value" not in raw_text


def test_deterministic_fallback_mode_when_gemini_unset() -> None:
    cfg = Settings(app_env="test", gemini_api_key="")
    client = TestClient(create_app(cfg))
    response = client.get("/health/live")

    assert response.status_code == 200
    assert response.json()["ai_mode"] == "deterministic_fallback"


def test_default_settings_use_postgresql_and_http_polling() -> None:
    cfg = Settings(app_env="test")
    assert cfg.database_url.get_secret_value().startswith("postgresql+asyncpg://")
    assert cfg.realtime_transport_mode == "http_polling"


def test_embarko_manifest_valid_and_secret_free() -> None:
    manifest_path = BACKEND_ROOT / "embarko.json"
    assert manifest_path.exists()
    data = json.loads(manifest_path.read_text(encoding="utf-8"))

    assert data.get("lock") is False
    assert isinstance(data.get("schedules"), list) and len(data["schedules"]) >= 1
    serialized = json.dumps(data).lower()
    for forbidden in ("api_key", "password", "secret", "token"):
        assert forbidden not in serialized


def test_modular_monolith_import_boundaries() -> None:
    """Ensure simulation/ and ai_engine/ stay decoupled and never import hidden fault truth."""
    forbidden_roots = {"fastapi", "sqlalchemy", "starlette"}
    for pkg in ("simulation", "ai_engine"):
        pkg_dir = BACKEND_ROOT / "app" / pkg
        for py_file in pkg_dir.rglob("*.py"):
            tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        assert alias.name.split(".")[0] not in forbidden_roots
                        assert "fault_truth_repo" not in alias.name
                elif isinstance(node, ast.ImportFrom) and node.module:
                    assert node.module.split(".")[0] not in forbidden_roots
                    assert "fault_truth_repo" not in node.module
