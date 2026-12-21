# NetPhantom — Milestone 4.6 Android Mobile Hotspot Network Resilience Report

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-TEST-M46-03` |
| **Milestone** | Phase 4, Milestone 4.6 — Agent Security, Soak Testing & Final Phase 4 Acceptance |
| **Scope** | Windows 11 local monitoring agent connected through a real Android phone's mobile hotspot *(NOT Android-agent development)* |
| **Execution Date** | `2026-12-21` (`23:12:19Z` – `23:15:06Z`) |
| **Observed Android Hotspot** | **SSID**: `realme GT NEO 3` · **NIC**: `Intel(R) Wi-Fi 6E AX211 160MHz` (`802.11ax`, `88%` signal, `720–865 Mbps` link) · **Gateway / Tethering DNS**: `172.18.200.129` |
| **Acceptance Status** | **`ACCEPTED WITH KNOWN LIMITATIONS`** *(Live Android hotspot telemetry, live backend outage buffering & verified-HTTPS replay **PASS**; dynamic gateway/DNS/outage transition code verified via deterministic adapter tests; physical RF Wi-Fi ↔ Hotspot SSID switching and physical phone cellular toggle were not triggered by hand during this automated session)* |

---

## 1. Live Android Mobile Hotspot Telemetry Observed (C1)

Empirical measurements collected directly by `netphantom_agent` on Windows 11 while actively tethered to the **`realme GT NEO 3`** Android mobile hotspot:

| Probe / Subsystem | Measured Live Value over `realme GT NEO 3` Hotspot | Evidence Source |
| :--- | :--- | :--- |
| **Active OS Interface** | `Wi-Fi` (`Intel(R) Wi-Fi 6E AX211 160MHz`, `720 Mbps` link speed) | `netsh wlan show interfaces` + PostgreSQL `network_metrics` |
| **Default Gateway Discovery** | `172.18.200.129` via `windows_route_table` (Win32 `iphlpapi!GetBestRoute`) | `netphantom_agent --run-probes` (`23:12:22.130Z`) |
| **Gateway Reachability & RTT** | Reachable (`OK`), `min 2.0 ms / avg 3.33–8.33 ms / max 4.0 ms`, `0.0%` loss | Live CLI + PostgreSQL `gateway_rtt_ms` |
| **System DNS Resolvers** | `["172.18.200.129", "10.206.226.203", "10.24.238.210"]` (Android tether forwarder + carrier resolvers) | `dnspython` fresh `Resolver(configure=True)` |
| **DNS Resolution Probes** | `example.com` `15.01 ms` (`NOERROR`), `cloudflare.com` `11.71 ms` (`NOERROR`); live cycle avg `24.42–37.2 ms` | Live PostgreSQL `dns_rtt_ms` / `dns_rcode` |
| **Cellular Edge ICMP (`1.1.1.1`, `8.8.8.8`)** | `1.1.1.1`: `avg 49.0 ms` (`35–61 ms`, jitter `11.67 ms`, `0%` loss); `8.8.8.8`: `avg 46.75 ms` (`34–61 ms`, jitter `14.0 ms`, `0%` loss); live peak jitter `36.2 ms` | `System32\ping.exe` (`shell=False`) |
| **Connectivity Classification** | **`CONNECTIVITY_OK`** (`internet_reachable = true`) | Deterministic `classify_connectivity()` |

---

## 2. Live Outage Accumulation & Verified-HTTPS Replay Timeline (C2)

Executed live with the real Windows agent tethered to the `realme GT NEO 3` Android mobile hotspot and communicating with FastAPI over strict verified HTTPS (`https://127.0.0.1:8443`, `allow_insecure_localhost=False`):

| UTC Timestamp | Event / Transition | SQLite Queue (`pending`) | PostgreSQL `REAL_AGENT` Rows | Security & Data Integrity Check |
| :--- | :--- | ---: | ---: | :--- |
| `23:12:27.326Z` | **Phase 1 (Normal Hotspot Online)**: Real agent runs `27.26s` streaming heartbeats, `psutil` metrics & hotspot probes over verified HTTPS | `0` | `9` | TLS verified (`ca.crt`), `0` secret leaks, `0` simulated leakage |
| `23:12:54.705Z` | **Phase 2 (Transport Outage Injected)**: HTTPS backend stopped while agent runs `19.52s` on live Android hotspot | **`5`** *(accumulated offline)* | `9` | Exponential backoff engaged, `dropped = 0`, `quarantined = 0`, `0` crashes |
| `23:13:14.235Z` | **Phase 3 (Backend Restored)**: HTTPS backend restarted on `https://127.0.0.1:8443` | `5` | `9` | Strict TLS verification preserved |
| `23:13:17.728Z` | **Phase 4 (Reconnect & Ordered Replay)**: Real agent runs `14.87s` using same `--data-dir`; drains offline WAL + streams new live hotspot samples | **`0`** *(fully drained)* | **`18`** (`+9` net new: `5` replayed + `4` live) | `timestamps_ordered = true`, `0` duplicates, `0` unexplained loss |
| `23:14:49Z` | **Phase 5 (Post-Fix `Wi-Fi` Retest)**: Real agent runs `10s` after `payload.py` primary NIC fix | `0` | **`22`** (`+4` live) | Confirmed `active_interface = "Wi-Fi"` (`720 Mbps`) |

---

## 3. Dynamic Transition Scenario Matrix (Live vs. Automated Adapter Verification)

| Scenario (C1) | Verification Method | Observed Behavior | Status |
| :--- | :--- | :--- | :---: |
| **1. Android mobile hotspot steady state (`realme GT NEO 3`)** | **Live Windows Host + Verified HTTPS + PG16 + UI** | Discovered `172.18.200.129` gateway & DNS, cellular ICMP `46–63 ms`, `CONNECTIVITY_OK`, `22` rows persisted & rendered | **PASS** |
| **2. Backend/transport interruption & offline buffering** | **Live Windows Host + Real SQLite WAL** | Buffered `5` real samples during `19.5s` outage with `0` drops and replayed all `5` in exact timestamp order on reconnect | **PASS** |
| **3. Gateway change (`192.168.1.1 → 172.18.200.129`)** | **Code Inspection + Automated Transition Test** (`test_network_transition_gateway_dns_recovery`) | `WindowsPlatformAdapter.get_default_gateway()` queries Win32 `iphlpapi!GetBestRoute` fresh on every probe cycle (no stale cache) | **PASS (Automated)** |
| **4. DNS resolver change** | **Code Inspection + Automated Transition Test** | `DnsProbe.resolve()` instantiates fresh `dns.asyncresolver.Resolver(configure=True)` per cycle, reading updated Windows DHCP DNS immediately | **PASS (Automated)** |
| **5. Temporary mobile internet interruption (gateway up, upstream down)** | **Automated Transition Test** | Gateway remains `reachable=True` while DNS/ICMP time out → reclassified to `DNS_RESOLUTION_FAILURE` with `rtt_avg_ms = None` (zero fabricated `0.0 ms`) | **PASS (Automated)** |
| **6. Hotspot disconnection (no default gateway)** | **Automated Transition Test** | `get_default_gateway()` returns `None` → reclassified cleanly to `NO_DEFAULT_GATEWAY`, recovers to `CONNECTIVITY_OK` upon reconnect | **PASS (Automated)** |
| **7. Physical Wi-Fi SSID ↔ Android Hotspot RF switch & physical phone airplane-mode toggle** | **Not Physically Triggered** | Agent read-only posture forbids programmatic Wi-Fi SSID switching; physical RF handoff requires manual operator toggle on the Windows taskbar / Android phone | **NOT TESTED (Physical RF Toggle)** |

---

## 4. Security Verification Under Mobile Hotspot Conditions (C3)

- **TLS Certificate & Hostname Verification**: Strictly enforced throughout (`allow_insecure_localhost=False`; untrusted cert test confirmed immediate `SSLCertVerificationError`).
- **HTTPS-Only Outbound Transport**: Confirmed zero inbound listening sockets opened by the agent.
- **Authentication & Ownership**: Scoped SHA-256 Bearer token enforced on every heartbeat and replay batch; post-revocation CLI halted in `0.68s` on `HTTP 401`.
- **Read-Only Host Posture**: Zero OS network settings, routes, DNS configs, or adapter states were modified at any point.
