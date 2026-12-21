# NetPhantom — Milestone 4.6 Windows Real-Agent End-to-End Acceptance Report

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-TEST-M46-02` |
| **Milestone** | Phase 4, Milestone 4.6 — Agent Security, Soak Testing & Final Phase 4 Acceptance |
| **Execution Date** | `2026-12-21` (`23:12:19Z` – `23:18:38Z`) |
| **Host Environment** | Real Windows 11 (`10.0.26300`), 14 physical / 20 logical cores, `16.78 GB` RAM, `Intel(R) Wi-Fi 6E AX211 160MHz` |
| **Transport & Storage** | Real FastAPI over **verified HTTPS TLS (`https://127.0.0.1:8443`)** with strict RFC 5280 ephemeral CA (`allow_insecure_localhost=False`) → real **PostgreSQL 16.16** (`netphantom-postgres:5433`) → React 19 UI (`http://localhost:5173`) |
| **Acceptance Status** | **`PASS`** *(with 1 genuine defect discovered, root-caused, fixed, unit-tested, and re-verified live)* |

---

## 1. End-to-End Path Verified

```text
Real Windows 11 Host (non-admin)
  └─> netphantom_agent CLI (psutil + Win32 GetBestRoute + dnspython + System32 ping.exe)
        └─> SQLite WAL Offline Buffer (agent_buffer.db)
              └─> Verified HTTPS TLS (SSL_CERT_FILE=ca.crt, allow_insecure_localhost=False)
                    └─> FastAPI /api/v1/agents/{id}/heartbeat & /telemetry (SHA-256 Bearer auth)
                          └─> PostgreSQL 16 (network_metrics, source_type='REAL_AGENT')
                                └─> GET /api/v1/telemetry/series?source_type=REAL_AGENT
                                      └─> React 19 Local Monitor & Device Center (Live Browser Verified)
```

---

## 2. Operator Auth, Enrollment, Ownership & Isolation Matrix (B1 & B5)

All HTTP responses observed empirically against real FastAPI + PostgreSQL 16:

| Check | Actor / Credential | Endpoint | Expected | Observed | Result |
| :--- | :--- | :--- | :---: | :---: | :---: |
| Unauthenticated agent list | None | `GET /api/v1/agents` | `401` | **`401`** | **PASS** |
| Unauthenticated telemetry series | None | `GET /api/v1/telemetry/series?source_type=REAL_AGENT` | `401` | **`401`** | **PASS** |
| Demo Sandbox session creation | Anonymous | `POST /api/v1/auth/demo-session` | `200` | **`200`** | **PASS** |
| Demo Sandbox list real agents | `demo_viewer` | `GET /api/v1/agents` | `403` | **`403`** | **PASS** |
| Demo Sandbox enroll agent | `demo_viewer` | `POST /api/v1/agents/enroll` | `403` | **`403`** | **PASS** |
| Demo Sandbox real telemetry | `demo_viewer` | `GET /api/v1/telemetry/series?source_type=REAL_AGENT` | `403` | **`403`** | **PASS** |
| Demo Sandbox simulated telemetry | `demo_viewer` | `GET /api/v1/telemetry/series?source_type=SIMULATED_ENGINE` | `200` | **`200`** | **PASS** |
| Operator 1 & 2 Argon2id login | Disposable test operators | `POST /api/v1/auth/login` | `200` | **`200`** | **PASS** |
| Operator 1 enroll agent | `op1` | `POST /api/v1/agents/enroll` | `201` | **`201`** | **PASS** |
| Raw token omitted from list | `op1` | `GET /api/v1/agents` | Not present | **`true` (only `np_agt_94f9275` prefix)** | **PASS** |
| Cross-operator list isolation | `op2` | `GET /api/v1/agents` | `0` of `op1` agents | **`false` (`op1` invisible)** | **PASS** |
| Cross-operator config mutation | `op2` | `PATCH /api/v1/agents/{op1_agent}/config` | `403` | **`403`** | **PASS** |
| Cross-operator revocation | `op2` | `POST /api/v1/agents/{op1_agent}/revoke` | `403` | **`403`** | **PASS** |
| Cross-operator telemetry series | `op2` | `GET /api/v1/telemetry/series?source_type=REAL_AGENT&agent_id={op1_agent}` | `403` | **`403`** | **PASS** |
| Invalid agent Bearer token | Forged `np_agt_...` | `GET /api/v1/agents/{id}/identity` | `401` | **`401`** | **PASS** |
| Cross-agent scoped token | Agent 2 token → Agent 1 | `POST /api/v1/agents/{agent1}/heartbeat` | `403` | **`403`** | **PASS** |
| Valid scoped agent identity | Agent 1 token | `GET /api/v1/agents/{agent1}/identity` | `200` | **`200`** | **PASS** |
| Operator 1 valid config update | `op1` | `PATCH /api/v1/agents/{agent1}/config` | `200` | **`200`** | **PASS** |
| Untrusted TLS certificate | No `ca.crt` | `GET https://127.0.0.1:8443/health/ready` | Rejected | **Strictly rejected (`SSLCertVerificationError`)** | **PASS** |
| Post-revocation identity & heartbeat | Revoked Agent 1 token | `/identity` & `/heartbeat` | `401` | **`401` / `401`** | **PASS** |
| Post-revocation CLI auto-halt | Revoked Agent 1 CLI (`20s` window) | `netphantom_agent` | Immediate halt | **Halted in `0.68s`, `rc=0`, `0` secret leaks** | **PASS** |

---

## 3. Genuine Windows Telemetry & PostgreSQL Persistence Evidence (B2 & B3)

Collected from the actual Windows 11 host (`Win11-Hotspot-M46-Live`, `agent_id=f7ae55ce-15fb-47f3-a9c8-cbfa5d2fb861`, `token_prefix=np_agt_94f9275`) over verified HTTPS and persisted into PostgreSQL `network_metrics`:

- **Total Persisted Records (`REAL_AGENT`)**: **`22`** (`18` from initial online + outage/replay phases, `+4` from post-fix `Wi-Fi` retest).
- **Provenance Enforcement**: `all_source_types = ["REAL_AGENT"]`; `GET /api/v1/telemetry/series?source_type=SIMULATED_ENGINE` returned **`0`** records (zero cross-contamination).
- **Missing-Value Honesty**: Every `system_metrics` row stored `latency_avg_ms = NULL` (verified `latency_avg_ms_is_null: true` — zero fabricated RTTs).
- **Measured Host System Metrics (`psutil`)**:
  - CPU: `15.6%` – `16.4%` (`14` physical / `20` logical cores)
  - Memory: `86.9%` – `88.0%` (`16,780,263,424 bytes` total)
  - Fixed Disks: `2` accessible partitions
  - Active Interface *(post-fix retest)*: **`Wi-Fi`** (`720 Mbps`), RX `76.09 kbps`, TX `2,288.16 kbps`, interface errors `0`
- **Measured Network Diagnostic Probes (`windows_route_table`, `dnspython`, `System32\ping.exe`)**:
  - Default Gateway: `172.18.200.129` (`OK`, `3.33 ms`–`8.33 ms` avg RTT, `0.0%` loss)
  - DNS Resolution: `example.com` (`15.01 ms`, `NOERROR`), `cloudflare.com` (`11.71 ms`, `NOERROR`), live batch avg `24.42 ms`–`37.2 ms` via `172.18.200.129`
  - Edge ICMP (`1.1.1.1`, `8.8.8.8`): `49.0 ms` / `46.75 ms` avg RTT (`34–61 ms`), jitter `11.67–36.2 ms`, `0.0%` loss
  - Deterministic Classification: **`CONNECTIVITY_OK`**
- **Secret Hygiene**: `secret_leaked_in_output: false` across all CLI invocations (`--check-env`, `--run-probes`, online run, offline outage run, replay run, post-revocation run).

---

## 4. Defect Found & Fixed During Live Windows Acceptance

- **Defect (`M46-BUG-01`)**: Initial live run reported `"active_interface": "Loopback Pseudo-Interface 1"` (`link_speed_mbps: 1073`) because `map_system_snapshot_to_record()` in [payload.py](file:///d:/NETPhantom/agent/netphantom_agent/payload.py) selected the first alphabetically sorted `is_up=True` interface without filtering loopback or virtual adapters.
- **Root Cause**: Windows exposes `Loopback Pseudo-Interface 1` and virtual adapters (`VMware VMnet1/8`, `vEthernet (WSL)`) ahead of `Wi-Fi` alphabetically.
- **Fix Applied**: Added `_select_primary_interface()` in [payload.py](file:///d:/NETPhantom/agent/netphantom_agent/payload.py) excluding loopback interfaces from throughput aggregation and primary NIC selection, preferring physical uplinks (`Wi-Fi`/`Ethernet`) with active traffic.
- **Regression Test Added**: `test_payload_primary_interface_excludes_loopback_and_virtual_adapters()` in [test_m46_security_hardening.py](file:///d:/NETPhantom/agent/tests/test_m46_security_hardening.py).
- **Live Retest Evidence**: Re-ran real Windows agent over verified HTTPS → confirmed `latest_active_interface = "Wi-Fi"`, `latest_link_speed_mbps = 720`, `76.09 kbps` RX / `2,288.16 kbps` TX.

---

## 5. Live Frontend Browser Acceptance (B4)

Verified live in Chromium at `http://localhost:5173` (backed by real PostgreSQL 16):

1. **Authenticated Operator View (`/local-monitor`, `1440×900`)**:
   - Displayed `Win11-Hotspot-M46-Live` (`ONLINE`), `Interface: Wi-Fi`, `CLASS CONNECTIVITY_OK`, 3D NP-1U Gateway glowing emerald.
   - Displayed `HOP-01` (`4.0 ms`, `Loss 0.0%`), `HOP-02` (`37.2 ms`, `NOERROR`, `Ref 172.18.200.129`), `HOP-03` (`63.0 ms`, `Loss 0.0% · Jit 36.2 ms`, `CONNECTIVITY_OK`).
   - Displayed Orbit `RadialHealthGauge` live deterministic score **`93 (OPTIMAL)`**, real `Host CPU 16.4%`, `Host Memory 86.9%`, `NIC RX 76.1 kbps`, `NIC TX 2288.2 kbps`, and Recharts chart populated with **`22 sample(s)`** from PostgreSQL.
2. **Mobile Responsive Check (`390×844`)**: `0` WebGL `<canvas>` elements (static schematic active), **`0 px` horizontal overflow**.
3. **Device Center Separation (`/devices`)**: `Win11-Hotspot-M46-Live` appeared strictly in `Real Local Agents` (`REAL AGENT`); `Virtual Simulation Nodes` displayed `0` items.
4. **Live UI Revocation**: Clicked `Revoke Token` → confirmed modal → status flipped immediately to **`REVOKED`**, 3D LED turned crimson, Readiness gauge transitioned to **`UNMEASURED`**, permanent revocation notice appeared, and subsequent CLI test halted in `0.68s` on `HTTP 401`.
5. **Demo Sandbox Isolation**: Signed out and entered Demo Sandbox → `/local-monitor` showed `No Local Agent Connected — Demo Sandbox Isolation` with zero real agent names, token prefixes, or `172.18.200.129` telemetry visible.
6. **Cleanup**: All disposable test operators (`2`), agents (`6`), sessions (`1`), metrics (`22`), audit rows, and ephemeral TLS private keys were permanently deleted after verification.
