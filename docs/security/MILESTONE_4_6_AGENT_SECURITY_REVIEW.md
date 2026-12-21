# NetPhantom — Milestone 4.6 Local Monitoring Agent Security Review

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-SEC-M46-01` |
| **Milestone** | Phase 4, Milestone 4.6 — Agent Security, Soak Testing & Final Phase 4 Acceptance |
| **Review Date** | `2026-12-21` |
| **Scope** | Complete code-level security review of `agent/netphantom_agent/*` and backend agent auth/ingestion boundaries (`backend/app/core/rbac.py`, `backend/app/core/security.py`, `backend/app/services/agent_service.py`) |
| **Static Verification** | `ruff check .` (including Bandit `S*` rules): `0` findings; `mypy --strict`: `0` issues across `24` source files |
| **Overall Posture** | **`PASS`** *(2 Medium/Low findings identified and remediated inside Milestone 4.6 scope; 2 Low/Informational operational advisories documented without weakening security)* |

---

## 1. 15-Point Control Verification Matrix

| # | Security Area | Files Audited | Status | Evidence & Verification |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Token Storage** | `config.py`, `security.py` | **PASS** | Agent holds token in Pydantic `SecretStr` only; backend stores strictly `SHA-256` hex digest (`hash_agent_token()`) + non-secret display prefix (`np_agt_<7>`). Raw token never persisted in SQLite or PostgreSQL. |
| 2 | **Token Issuance & Revocation** | `agent_service.py`, `rbac.py`, `transport.py` | **PASS** | `256-bit` entropy (`secrets.token_hex(32)`); revealed once at enrollment (`201`), omitted from `GET /api/v1/agents`. Revocation immediately sets `revoked_at` + `REVOKED`; backend returns `HTTP 401` (`hmac.compare_digest` / hash lookup) and agent halts in `0.68s` (`_auth_halted=True`). |
| 3 | **HTTPS Certificate Verification** | `config.py`, `transport.py` | **PASS** | `server_url` enforces `https://` (`http://` forbidden unless explicit localhost dev flag). `httpx.AsyncClient(verify=True, follow_redirects=False)` enforces CA + hostname verification. Untrusted CA test confirmed strict `SSLCertVerificationError` rejection. |
| 4 | **Config File Permissions** | `config.py` (`_read_env_file`) | **ADVISORY (`LOW`)** | Loads optional `--env-file` cleanly without third-party parsers, but does not emit a warning if an `--env-file` is placed in a shared/world-readable directory (`SEC-M46-03`). |
| 5 | **Secret Redaction** | `logging.py`, `transport.py`, `cli.py` | **FIXED & PASS** | `SecretRedactionFilter`, `JsonLogFormatter`, `TextLogFormatter`, and `sanitize_error_summary()` scrub `np_agt_*`, `Bearer *`, and runtime token strings. **Defect `SEC-M46-01` fixed**: top-level CLI stderr error handler (`cli.py`) now scrubs exceptions via `scrub_secrets()`. |
| 6 | **Logging Hygiene** | `logging.py`, `lifecycle.py` | **PASS** | Structured JSON/text logs emit only `safe_summary()` (`token_prefix`), never raw credentials. Verified `secret_leaked_in_output: false` across all 6 live CLI runs. |
| 7 | **Subprocess Execution** | `platform/windows.py` | **PASS** | All subprocess calls (`ping.exe`, `ROUTE.EXE`) use `asyncio.create_subprocess_exec()` (`shell=False`, argument array), pinned to `%SystemRoot%\System32\*` (immune to PATH shadowing), with bounded wall timeouts and `proc.kill()` on timeout. |
| 8 | **Hostname & IP Validation** | `probes/validation.py`, `config.py` | **PASS** | Strict RFC 1035/1123 label regex + `_FORBIDDEN_CHARS_RE` blocks shell metacharacters, whitespace, control characters, path separators, and leading `-` flag injection. Target lists capped at `<= 10`. |
| 9 | **Packet Inspection Consent** | `config.py`, `cli.py`, `windows.py` | **PASS** | `enable_packet_inspection` defaults to `False` (`DEC-005`). Enabling fails validation unless `packet_inspection_consent_confirmed=True` (`--i-consent-header-metadata-only`) is also provided locally. Zero packet capture code active. |
| 10 | **Agent Network Permissions** | `lifecycle.py`, `transport.py` | **PASS** | Outbound-only HTTPS client; zero `socket.bind()` / `listen()` / inbound HTTP servers anywhere in `agent/netphantom_agent/`. Runs cleanly under standard non-admin Windows privileges (`is_admin=False`). |
| 11 | **SQLite Buffer Storage** | `buffer.py` | **PASS** | Defaults to per-user `%LOCALAPPDATA%\NetPhantom\agent\agent_buffer.db`. Stores non-secret telemetry payloads only; never stores bearer tokens or user credentials. |
| 12 | **WAL & SHM Handling** | `buffer.py` | **FIXED & PASS** | Bounded `journal_size_limit`, `wal_autocheckpoint=200`, `PRAGMA wal_checkpoint(TRUNCATE)`. **Defect `SEC-M46-02` fixed**: POSIX `_apply_safe_permissions()` now hardens `.db`, `-wal`, and `-shm` to `0o600`. |
| 13 | **Quarantine Storage** | `buffer.py`, `transport.py` | **PASS** | Rejected batches (`400/404/422`/ambiguous `409`) preserve records in `quarantined_batches` with `sanitize_error_summary()` scrubbing any echoed secrets from backend error bodies. |
| 14 | **Error Handling** | `transport.py`, `buffer.py`, `cli.py` | **PASS** | `401/403` halt without retry loop; `429/5xx`/timeouts use bounded exponential backoff (`2s..60s`) with jitter; `SQLITE_FULL` triggers safe quarter eviction; corrupt DB triggers `.corrupt.<ts>` backup + clean rebuild. |
| 15 | **Offline Recovery** | `buffer.py`, `lifecycle.py` | **PASS** | Atomic `BEGIN IMMEDIATE` transactions, `PRAGMA quick_check(1)` on startup, stable `batch_id`/`sequence_no` across restarts, confirmed via 50 MB soak + live outage replay tests. |

---

## 2. Findings & Remediation Register

| ID | Severity | Component | Finding Description | Status & Remediation |
| :--- | :---: | :--- | :--- | :--- |
| **`SEC-M46-01`** | **MEDIUM** | [cli.py](file:///d:/NETPhantom/agent/netphantom_agent/cli.py) | Top-level `except AgentError` and `except Exception` handlers wrote raw `str(exc)` directly to `stderr` without passing through `scrub_secrets()`. If an unexpected lower-level library error echoed a Bearer header or token, it could appear in terminal stderr. | **REMEDIATED IN M4.6**: Captured `known_secrets` after config load and applied `scrub_secrets(str(exc), known_secrets)` to both top-level CLI error handlers. Verified by `test_cli_scrubs_secrets_on_unexpected_runtime_exception`. |
| **`SEC-M46-02`** | **LOW** | [buffer.py](file:///d:/NETPhantom/agent/netphantom_agent/buffer.py) | `_apply_safe_permissions()` applied `0o600` on POSIX only to `.db`, omitting companion `-wal` and `-shm` files that temporarily hold uncommitted telemetry records. | **REMEDIATED IN M4.6**: Extended `_apply_safe_permissions()` loop across `("", "-wal", "-shm")`. Verified by `test_buffer_apply_safe_permissions_handles_wal_and_shm_safely`. |
| **`SEC-M46-03`** | **LOW** | [config.py](file:///d:/NETPhantom/agent/netphantom_agent/config.py) | `_read_env_file()` does not check POSIX mode bits (`stat.S_IRWXO`/`S_IRWXG`) or Windows shared-directory placement before reading an operator-supplied `--env-file`. | **DOCUMENTED ADVISORY**: Operators should pass `NETPHANTOM_AGENT_TOKEN` via per-user environment variables or store `.env` files strictly under `%LOCALAPPDATA%\NetPhantom\agent\` (per-user NTFS ACLs). Recommend adding an advisory warning in a future hardening pass. |
| **`SEC-M46-04`** | **INFO** | [buffer.py](file:///d:/NETPhantom/agent/netphantom_agent/buffer.py) | On Windows (`win32`), `os.chmod(0o600)` is a no-op for NTFS ACLs; security relies on Windows `%LOCALAPPDATA%` inheriting owner-only user profile permissions. | **ACCEPTED / DOCUMENTED**: Default path `%LOCALAPPDATA%\NetPhantom\agent` is user-scoped on Windows 10/11. Documented that operators overriding `--data-dir` must choose a user-private directory. |

---

## 3. Explicit Invariant Checklist

- [x] Subprocesses do not use shell interpolation (`shell=False`, `create_subprocess_exec` with System32 absolute paths).
- [x] Agent exposes zero inbound network listeners.
- [x] Packet inspection remains disabled by default (`enable_packet_inspection=False`) with zero unauthorized capture.
- [x] Raw agent tokens are not written into logs, stderr exceptions, or telemetry payloads.
- [x] TLS certificate and hostname verification remain strictly enabled (`verify=True`, `follow_redirects=False`).
- [x] Revoked credentials receive immediate `HTTP 401` and halt agent retries (`0.68s` verified live).
