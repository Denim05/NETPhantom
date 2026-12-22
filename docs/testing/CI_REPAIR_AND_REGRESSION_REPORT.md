# NETPHANTOM — CI ROOT-CAUSE REPAIR & REGRESSION REPORT

**Date:** 2026-12-22  
**Audited Baseline Commit:** `4aa01b8` (`main` — Milestone 5.3 3D PhantomSim Spatial Network Workbench)  
**Prior Audited Run:** `51001592473` (`8227688` — Milestone 5.2) and `51006135118` (`4aa01b8` — Milestone 5.3)  
**Scope:** Strictly CI root-cause repair only. Zero Milestone 5.3 files modified; zero PostgreSQL schema/migration changes; zero Milestone 5.4/5.5 work started.

---

## 1. GitHub Actions Baseline Audit (`4aa01b8` & `8227688`)

Inspection of GitHub Actions workflow `.github/workflows/ci.yml` on both `8227688` (Run `51001592473`) and `4aa01b8` (Run `51006135118`) confirmed identical job outcomes:

| GitHub Actions Job | Runner | Run `51001592473` (`8227688`) | Run `51006135118` (`4aa01b8`) |
| :--- | :--- | :---: | :---: |
| `Security & Repository Hygiene Gate` | `ubuntu-latest` | **PASS** | **PASS** |
| `Backend Lint, Typecheck, Alembic & PostgreSQL Tests` | `ubuntu-latest` (PG16) | **PASS** | **PASS** |
| `Frontend Typecheck, Unit Tests & Production Build` | `ubuntu-latest` (Node 22) | **PASS** | **PASS** |
| `Local Agent Lint & Tests` (`Ruff lint`) | `ubuntu-latest` (Python 3.13) | **PASS** | **PASS** |
| `Local Agent Lint & Tests` (`Pytest suite`) | `ubuntu-latest` (Python 3.13) | **FAIL** | **FAIL** |

---

## 2. Root-Cause Reproduction & Analysis

Reproducing `Local Agent Lint & Tests` inside a clean Linux `python:3.13-slim` container surfaced the exact 3 failing tests (`3 failed, 45 passed, 6 skipped`):

1. **`tests/test_system_metrics.py::test_invalid_collection_intervals_rejected`**
   - **Failure:** `assert 3 == ExitCode.CONFIG_ERROR (2)`
   - **Root Cause:** In `agent/netphantom_agent/cli.py`, validation of `--collect-samples` (`1..20`) and `--sample-delay-seconds` (`0..60`) executed *after* `create_platform_adapter()`. On `ubuntu-latest` (`sys.platform == "linux"`), `create_platform_adapter()` raised `AgentEnvironmentError` (ExitCode `3`) before CLI argument validation ran.
   - **Fix:** Moved pure CLI range checks for `--collect-samples` and `--sample-delay-seconds` immediately after `load_agent_config()` so invalid CLI arguments fail fast with `ExitCode.CONFIG_ERROR (2)` on all operating systems without weakening platform enforcement.

2. **`tests/test_m46_security_hardening.py::test_cli_scrubs_secrets_on_unexpected_runtime_exception`**
   - **Failure:** `assert '[REDACTED]' in "ERROR [ENVIRONMENT_ERROR]: Unsupported host platform 'linux'..."`
   - **Root Cause:** The unit test mocked `AgentLifecycleManager.initialize` to raise a secret-bearing `RuntimeError`, but called `cli.main()` without injecting a stub `adapter`, causing `create_platform_adapter()` to abort on Linux before reaching the mocked `initialize()`.
   - **Fix:** Injected `adapter=MagicMock(spec=PlatformNetworkAdapter)` via `cli.main(..., adapter=...)` (the existing dependency-injection parameter) so secret scrubbing on uncaught exceptions is verified identically on both Linux and Windows.

3. **`tests/test_transport_and_buffer.py::test_lifecycle_halts_cleanly_on_revoked_token_and_redacts_logs`**
   - **Failure:** `AgentEnvironmentError: Unsupported host platform 'linux'` inside `manager.initialize()`.
   - **Root Cause:** The OS-independent HTTP 401 revoked-token lifecycle test instantiated `AgentLifecycleManager` without passing a stub `PlatformNetworkAdapter`.
   - **Fix:** Passed an inline `_StubLifecycleAdapter(PlatformNetworkAdapter)` implementing the exact abstract adapter interface (`HostEnvironmentInfo` + `PacketCaptureCapability`) so revoked-token lifecycle halt and log redaction execute deterministically on both Linux and Windows.

**Security & Architecture Preserved:**
- `create_platform_adapter()` still strictly raises `AgentEnvironmentError` on unsupported non-Windows hosts in production.
- All 6 Windows-live compatibility tests remain properly guarded with `@pytest.mark.skipif(sys.platform != "win32", ...)`.

---

## 3. Milestone 5.3 Preservation & Regression Evidence

- **Files Modified:** Only 3 Local Agent files (`agent/netphantom_agent/cli.py`, `agent/tests/test_m46_security_hardening.py`, `agent/tests/test_transport_and_buffer.py`) plus this report. **Zero** Milestone 5.3 frontend files or backend files were altered.
- **Frontend Regression (Milestone 5.3 preserved):**
  - `npm run typecheck` (`tsc --noEmit`): **PASS (0 errors)**
  - `npm test` (`vitest run`): **36/36 PASSED** across 10 test files (including all 6 Milestone 5.3 spatial layout, camera preset, fault confirmation, ADR-012 handle clearing, and mobile `<768px` zero-WebGL tests)
  - `npm run build` (`vite build`): **PASS** — `PhantomSimScene` lazy chunk remains `9.30 kB` (`3.67 kB` gzip) and `three-vendor` remains isolated in its lazy-loaded chunk (never downloaded on mobile `<768px`).
- **Local Agent Regression:**
  - Windows `ruff check netphantom_agent tests`: **PASS (0 errors)**
  - Windows `pytest -q`: **54/54 PASSED** (`11.49s`)
- **Backend Regression:**
  - `ruff check app tests main.py alembic`: **PASS (0 errors)**
  - `mypy app main.py`: **PASS (0 issues across 71 source files)**
  - Live PostgreSQL 16 (`61/61`) verified on GitHub Actions `ubuntu-latest` PG16 service (and previously verified locally on `8227688`/`4aa01b8`).
- **Security & Repository Hygiene Gate:**
  - Tracked `.env`/key/cert/db files: **0**
  - Tracked hardcoded credential patterns: **0**
  - Prohibited `shell=True` usage in `backend/` or `agent/`: **0**
  - Non-root `USER` in `backend/Dockerfile` & `frontend/Dockerfile`: **PASS**
  - Valid JSON in `backend/embarko.json` & `frontend/embarko.json`: **PASS**

---

## 4. Approval Boundary

This repair strictly resolves the `Local Agent Lint & Tests` CI failure on `ubuntu-latest` while preserving commit `4aa01b8` and all Milestone 5.3 functionality. **Execution stops here pending explicit approval before Milestone 5.4.**
