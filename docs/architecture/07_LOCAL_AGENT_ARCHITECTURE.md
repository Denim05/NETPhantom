# NetPhantom — Local Monitoring Agent Architecture

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-ARCH-07` |
| **Phase** | Phase 1 — System Architecture & Technical Design |
| **Version** | `1.0.0` |
| **Primary Platform** | Windows 10 / 11 (Python 3.12+); OS-abstracted for future Linux & macOS |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `LM-001`–`LM-014`, `ADR-006`, `DEC-005`, `NFR-006`, `NFR-011`, `NFR-019`, `SEC-002`–`SEC-005` |

---

## 1. Architectural Independence & Safety Guarantees

The **NetPhantom Local Monitoring Agent** (`agent/`) is a completely standalone Python CLI/daemon installed on the user's monitored workstation. It has:
- **Zero dependency on the cloud backend to measure**: Even if the internet drops completely, probes continue running locally and write real outage metrics to disk.
- **Zero inbound ports (`LM-008`)**: Uses outbound-only HTTPS (`httpx` async client with TLS certificate verification enabled by default), functioning seamlessly behind home NAT, campus Wi-Fi, and corporate firewalls.
- **Strict Read-Only Host Posture (`LM-011`, `SEC-005`)**: Contains zero OS network-mutation calls (`netsh`, `route`, `ipconfig`, firewall/registry edits).
- **Zero Fabricated Metrics (`FR-002`, `LM-014`)**: Any failed or permission-blocked probe reports `null` plus an explicit `capability_unavailable` or error status—never synthetic zeros or fallback fake latencies.

---

## 2. Internal Component Architecture

```mermaid
flowchart TB
    CLI["CLI & Config Loader\n(cli.py / config.py)\nEnv + Local Config + Opt-In Consent Gate"]
    Runner["Asyncio Orchestrator (runner.py)\nProbe Loop (5s) · Heartbeat Loop (10s) · Flush Loop"]
    Adapter["PlatformNetworkAdapter (ABC)\nwindows.py (Primary) · linux.py / macos.py (Future)"]

    subgraph Collectors["Isolated Read-Only Collectors"]
        C1["InterfaceCollector\n(psutil counters + delta RX/TX + errors)"]
        C2["LatencyLossCollector\n(Unprivileged ping.exe / TCP RTT + Jitter + Loss)"]
        C3["DnsCollector\n(dnspython: default + reference resolver)"]
        C4["GatewayCollector\n(Active default gateway RTT + loss)"]
        C5["ConnectivityCollector\n(Multi-target external TCP 443/HTTPS reachability)"]
        C6["PacketMetaCollector (P2 Stretch)\nScapy / tshark — DISABLED BY DEFAULT\nLocal Opt-In Only · Header Counts Only"]
    end

    Buffer[("Local SQLite Ring Buffer\n(buffer.py)\nWAL Mode · Max 50 MB / 24h FIFO")]
    Transport["HTTPS Outbound Transport\n(transport.py — httpx AsyncClient)\nTLS 1.2+ · Bearer Token · Gzip · Exp Backoff"]

    CLI --> Runner
    Runner --> Collectors
    Collectors --> Adapter
    Runner --> Buffer
    Buffer --> Transport
    Transport -->|"Outbound HTTPS POST\n/api/v1/agents/{id}/*"| Cloud["NetPhantom Backend API"]
```

---

## 3. Agent Lifecycle & Secure Enrollment Flow

1. **Registration (`Device Center`)**: Authenticated operator calls `POST /api/v1/agents/enroll` and receives a one-time `agent_id` and high-entropy token (`np_agt_<48+ hex chars>`).
2. **Local Configuration**: Operator sets local environment variables (or a local user-permissioned config file never committed to Git):
   - `NETPHANTOM_SERVER_URL=https://netphantom-api.embarko.app`
   - `NETPHANTOM_AGENT_ID=<uuid>`
   - `NETPHANTOM_AGENT_TOKEN=np_agt_...`
   - `NETPHANTOM_ENABLE_PACKET_INSPECTION=false` (default)
3. **Startup Self-Check**:
   - Verifies TLS URL scheme (rejects plaintext `http://` unless explicit `--allow-insecure-localhost` is passed for `127.0.0.1`/`localhost` dev).
   - Probes OS capabilities via `PlatformNetworkAdapter.detect_capabilities()` (checks `psutil`, default gateway discovery, `ping.exe`, optional Npcap/`tshark`).
   - Prints a concise local status table to terminal (never echoing the raw token).
   - Sends initial `POST /api/v1/agents/{id}/heartbeat` to transition status from `PENDING` → `ONLINE` and pull validated `probe_config`.
4. **Steady-State Async Loops**:
   - **Probe Loop** (every `interval_seconds`, default `5s`, bounds `2s–60s`): executes collectors concurrently via `asyncio.gather(..., return_exceptions=True)` so a single collector error never halts other probes.
   - **Heartbeat & Command Loop** (every `10s`): reports uptime, probe lag, buffer count, capabilities, and pulls allowlisted read-only commands (`PING_BURST`, `DNS_CHECK`, `GATEWAY_CHECK`).
   - **Buffer Flush Loop**: immediately pushes new records; when buffered rows exist after an outage, flushes in chunks of up to 100 records with `gzip` compression and exponential backoff (`2s, 4s, 8s, 16s, max 60s` + ±20% jitter).
5. **Graceful Shutdown (`SIGINT`/`SIGTERM`)**: Cancels scheduled loops cleanly, flushes any pending single record if reachable (3s timeout) or checkpoints SQLite buffer, and exits `0`.

---

## 4. Metric Collectors & Windows Non-Admin Strategy (`LM-002`–`LM-014`)

### 4.1 Cross-Platform Abstraction (`PlatformNetworkAdapter`)
```python
class PlatformNetworkAdapter(ABC):
    @abstractmethod
    async def get_default_gateway(self) -> str | None: ...
    @abstractmethod
    async def get_system_dns_resolvers(self) -> list[str]: ...
    @abstractmethod
    async def ping_host(self, target: str, count: int, timeout_ms: int) -> PingResult: ...
    @abstractmethod
    def detect_packet_capture_capability(self) -> PacketCapability: ...
```
- **`WindowsNetworkAdapter` (Phase 4 Primary)**:
  - **Default Gateway**: Parses Windows IPv4 default route via `ctypes` (`GetBestRoute` / `iphlpapi.dll`) with safe fallback to `route print 0.0.0.0` (`create_subprocess_exec`, `shell=False`).
  - **System DNS Resolvers**: Reads via `dnspython.resolver.Resolver().nameservers` (native Windows registry inspection).
  - **Non-Admin Latency, Jitter & Packet Loss (`LM-014`)**: Windows allows standard non-admin users to invoke `C:\Windows\System32\ping.exe` via `asyncio.create_subprocess_exec` with strict validated IP/hostname arguments (`shell=False`, `-n <count>`, `-w <timeout>`). If ICMP is blocked by a local/campus firewall (100% ICMP timeout while TCP succeeds), the collector automatically records `icmp_blocked: true` and falls back to async **TCP Port 443 handshake RTT** timing via `asyncio.open_connection`, reporting exact `probe_method` in `probe_details`.
- **Future `LinuxNetworkAdapter` & `MacOSNetworkAdapter` (Post-v1)**: Drop-in subclasses reading `/proc/net/route` or `netstat -rn` and POSIX `ping -c`, requiring zero changes to collectors, buffer, or transport.

### 4.2 Exact Metric Formulas
- **Delta Throughput (`LM-002`)**: `rx_kbps = ((curr_bytes_recv - prev_bytes_recv) * 8) / (dt_sec * 1000)` (guards against counter reset/NIC flap).
- **Jitter (`LM-003`)**: Mean absolute difference across consecutive successful RTT samples `r_1..r_k` (`k >= 2`):
  `jitter_ms = sum(|r_i - r_{i-1}| for i in 2..k) / (k - 1)` (returns `0.0` if `k == 1`, `null` if `k == 0`).
- **Packet Loss (`LM-004`)**: `((sent - received) / sent) * 100.0` — exact integer ratio, zero smoothing.
- **DNS Diagnostics (`LM-005`)**: Async `dnspython` query against both system default resolver and reference resolver (`1.1.1.1`) for configured domain(s), capturing wall-clock RTT (ms), RCODE (`NOERROR`, `NXDOMAIN`, `SERVFAIL`, `TIMEOUT`), and answer count.

---

## 5. Offline Ring Buffer & Idempotency Protocol (`LM-009`, `NFR-011`)

When the user's Wi-Fi drops or backend returns `5xx`/timeout:
1. Every collected metric sample is first written into a local SQLite database (`agent_buffer.db`, WAL mode) with a locally generated `batch_id` (UUIDv4), `sequence_no`, `recorded_at` (UTC ISO-8601), and `status='PENDING'`.
2. **Bounded Capacity**: Before inserting, if DB file size exceeds `50 MB` OR oldest row exceeds `24 hours`, oldest `PENDING` rows are evicted FIFO and an internal `dropped_buffer_count` counter increments (reported in heartbeat metadata for full honesty).
3. **Idempotent Replay**: On upload, the agent sends `batch_id` and `sequence_no` per record. PostgreSQL enforces `UNIQUE (session_id, batch_id, sequence_no)`. If a network drop happens *after* server commit but *before* the agent receives `202 Accepted`, retrying the same batch succeeds idempotently with `deduplicated_count` > 0 and **zero duplicate database rows**.

---

## 6. Optional Packet Inspection Privacy Gate (`DEC-005`, `LM-010`, `SEC-004`)

Scheduled as **P2 Stretch**, with the strict security gate designed from Day 1:
- **Disabled by Default**: `ENABLE_PACKET_INSPECTION=false`.
- **No Remote Activation**: The backend API contains no endpoint capable of turning packet inspection on. `agent_registrations.packet_inspection_opted_in` is purely a read-only mirror of what the local host explicitly reports.
- **Local Consent Gate**: Launching with `--enable-packet-inspection` requires explicit `--i-consent-header-metadata-only` confirmation, checks Windows Npcap/`tshark` availability, logs an audit event (`PACKET_OPTIN_DETECTED`), and extracts **only** 5-second aggregate counters (`tcp_syn`, `tcp_rst`, `tcp_retransmissions`, `udp_packets`, `dns_errors`, protocol byte totals)—**strictly zero application payloads, URLs, or credentials**.

---

## 7. Allowlisted On-Demand Diagnostic Commands (`LM-013`)

| Command Type | Allowed Parameters (Validated Both Server & Agent) | Execution Limit |
| :--- | :--- | :--- |
| `PING_BURST` | `target` (RFC IP/hostname, no shell chars), `count` (`1–10`) | 10s timeout |
| `DNS_CHECK` | `domain` (RFC FQDN), `resolver` (optional valid IP) | 5s timeout |
| `GATEWAY_CHECK` | None (auto-discovered active default gateway only) | 5s timeout |

Any unknown `command_type` received by the agent is rejected locally, logged, and never executed.
