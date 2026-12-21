# NetPhantom — Local Monitor Design Specification (Module 2)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-08` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Module / Route** | Module 2 — Local Monitor (`/local-monitor`) |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-002`, `FR-007`–`FR-009`, `LM-001`–`LM-014`, `DEC-005`, `DEC-006`, `SEC-004`, `SEC-005` |

---

## 1. User Objective

Give operators an authentic, transparent, real-time diagnostic console for their enrolled local Windows workstation(s), exposing verified OS interface statistics, gateway reachability, DNS resolver health, latency, jitter, packet loss, and capability/permission transparency—while making it impossible to confuse real data with simulated metrics.

---

## 2. Page Hierarchy & Low-Fidelity Wireframe

```text
+------------------------------------------------------------------------------------+
| PAGE HEADER (Locked Provenance: [REAL AGENT] Emerald Badge)                        |
| H1: Local Monitor   [Agent Select: DevLaptop-Win11 (ONLINE) v]                     |
| Subtitle: Windows 11 · v1.0.0 · Last heartbeat 4s ago   [Run Check] [Probe Config] |
+------------------------------------------------------------------------------------+
| [CONDITIONAL PERMISSION / CAPABILITY BANNER — Calm Info / Amber Notice]            |
| • "Non-Admin Mode: Using unprivileged ping.exe / TCP RTT. Packet metadata disabled."|
| • "Read-Only Host Posture: NetPhantom never modifies OS network settings."         |
+------------------------------------------------------------------------------------+
| STAGE-BY-STAGE CONNECTIVITY HEALTH BAR (3 Equal Operational Segments)              |
| [1. Local Gateway: 192.168.1.1]  |  [2. DNS Resolver: 192.168.1.1] | [3. Internet] |
|  ONLINE · 1.9 ms · 0.0% loss     |   NOERROR · 14.2 ms (Ref 11.8)  |  REACHABLE    |
+------------------------------------------------------------------------------------+
| LIVE METRIC READOUT STRIP (4 Columns, 1px Dividers, JetBrains Mono tabular-nums)   |
| Avg Latency: 18.4 ms (p95 24.1) | Packet Loss: 0.0% | Jitter: 2.3 ms | Fail: 0     |
+------------------------------------------------------------------------------------+
| TELEMETRY CHARTS ROW (6 + 6 Columns, Window Selector: 15m | 1h | 6h | 24h)         |
| +--------------------------------------+ +---------------------------------------+ |
| | Latency, Gateway RTT & Jitter (ms)   | | Packet Loss (%) & Interface RX/TX     | |
| | [Recharts Line — REAL AGENT]         | | [Recharts Area/Bar — REAL AGENT]      | |
| +--------------------------------------+ +---------------------------------------+ |
+------------------------------------------------------------------------------------+
| LOWER DETAIL ROW (7 + 5 Columns)                                                   |
| +-------------------------------------------+ +----------------------------------+ |
| | NETWORK INTERFACES (psutil Live Table)    | | DNS DIAGNOSTICS (dnspython)      | |
| | Name | State | IP | Speed | RX | TX | Err | | Domain | Resolver | RCODE | RTT  | |
| | Wi-Fi | UP | 192.168.1.42 | 866M | ...    | | example.com | Default | NOERR 14 | |
| | Eth0  | DOWN | — | — | 0 | 0 | 0          | | example.com | 1.1.1.1 | NOERR 12 | |
| +-------------------------------------------+ +----------------------------------+ |
+------------------------------------------------------------------------------------+
| DEVICE METADATA FOOTER STRIP                                                       |
| Host OS · Agent Version · Probe Method · Offline Buffer Backlog (0 queued)         |
| [Inspect Full Path in PhantomTrace ->]   [Enroll Another Agent]                    |
+------------------------------------------------------------------------------------+
```

---

## 3. High-Fidelity Layout & Visual Specification

- **Locked Provenance Chrome**: Subtle `2px` Emerald (`#10B981`) top border on page container; Environment Switcher displays locked `REAL AGENT` pill (simulated data can NEVER appear on this route).
- **Stage-by-Stage Connectivity Bar**: Immediately answers the #1 troubleshooting question (*Gateway vs. DNS vs. Internet*) in a single horizontal glance using 3 crisp flat panels (`--bg-surface`, `1px solid --border-subtle`) with explicit status icon + label + monospace RTT.
- **Permission & Capability Transparency (`LM-014`, `DEC-005`, `SEC-004`)**:
  - When running non-admin or ICMP-blocked: shows a dismissible/collapsible calm `info` notice (`#112240`) listing exact active probe method (`windows_ping_fallback` or `tcp_443_rtt_fallback`) and noting `Packet Inspection: Disabled (Local Opt-In Required)`.
  - Never shows a toggle to remotely enable packet capture (`SEC-004`).
- **On-Demand Check Drawer (`FR-009`, `LM-013`)**: Clicking `Run Diagnostic Check` opens a compact popover allowing the operator to trigger one of the 3 strictly allowlisted read-only commands (`PING_BURST`, `DNS_CHECK`, `GATEWAY_CHECK`), streaming command status (`PENDING` → `DISPATCHED` → `COMPLETED`) and rendering timestamped results inline.
- **Probe Configuration Drawer (`FR-008`, `SEC-008`)**: Right slide-over drawer (`420px`) editing `interval_seconds` (`2–60s`), `ping_targets` (validated RFC IPs/hostnames), `dns_domains`, `reference_dns`, and `probes_per_cycle` (`1–10`) with inline validation errors.

---

## 4. Component Inventory

- Agent Selector Combobox (with live green/slate status dot & OS badge)
- Stage-by-Stage 3-Segment Connectivity Strip
- 4-Metric Monospace Readout Strip
- 2 Synchronized Recharts Panels (`240px` height, `connectNulls={false}`)
- `psutil` Network Interface Table (`JetBrains Mono` IP, speed, RX/TX throughput, error/drop counts)
- `dnspython` Default vs. Reference Resolver Comparison Table
- Probe Target Config Slide-Over Drawer & On-Demand Diagnostic Popover
- Guided Agent Enrollment Empty/Setup Experience (reusing Device Center enrollment modal)

---

## 5. Primary & Secondary Actions

- **Primary Actions**: `Run Diagnostic Check` (when agent `ONLINE`), OR `Enroll Windows Agent` (when no agent exists).
- **Secondary Actions**: `Probe Config`, `Inspect in PhantomTrace`, `Investigate in PhantomAI` (appears prominently when active real anomaly exists), `Switch Agent`.

---

## 6. Interaction Behavior

- **Heartbeat Age Ticker**: Client increments `"Last heartbeat 4s ago"` smoothly every second in `JetBrains Mono` without re-fetching; resets on every incoming `telemetry.real` or `heartbeat` event.
- **Offline Buffer Recovery Notice**: When a reconnected agent flushes queued outage batches (`LM-009`), a calm informational toast (`Synced 14 buffered outage records from local buffer`) informs the operator and charts seamlessly backfill the real outage window.

---

## 7. Required UI States

| State | Exact Behavior |
| :--- | :--- |
| **Loading State** | Matches 3-segment bar, 4-metric strip, two `240px` chart wells, and 3-row interface skeleton. |
| **Empty State (No Agent Enrolled — Operator)** | Structured 3-step **Local Agent Setup Guide** panel: (1) `Generate Scoped Agent Token` CTA button opening Enrollment Dialog, (2) Copyable Windows PowerShell startup command (with placeholder `<YOUR_ONE_TIME_TOKEN>`, never hardcoded secrets), (3) Verification indicator listening live for the agent's first heartbeat (`Waiting for initial heartbeat...`). Includes link `"Want to test without installing? Launch PhantomSim →"`. |
| **Demo Sandbox State (`DEC-003`, `DEC-006`)** | Displays clean, dignified read-only explanation: `Local Monitor — Real Agent Controls Locked in Demo Sandbox`. Explains NetPhantom's strict non-fabrication policy, shows a static architectural schematic of the read-only Windows agent workflow (clearly labeled `Documentation Preview — Not Live Telemetry`), and offers `Launch PhantomSim` and `Operator Login`. |
| **Offline State (Agent Disconnected > 30s)** | Top alert strip (neutral slate/amber, never fake numbers): `Agent Offline · Last heartbeat 6m ago (15:19:42 UTC) · Monitoring frozen; local agent will buffer real outage data until reconnection.` Charts show hard stop at `15:19:42`; `Run Check` button disabled with tooltip `"Agent must be online"`. |
| **Error State** | Inline error card with `request_id` and `Retry`; individual probe failures (e.g., DNS timeout while ping succeeds) show `TIMEOUT` red badge inside the DNS panel without breaking healthy panels. |

---

## 8. Responsive Behavior

- **`1280px–1920px`**: 3-segment connectivity bar, `6 + 6` charts, `7 + 5` interface/DNS tables.
- **`768px–1023px`**: Charts stack `12 + 12`; lower tables stack `12 + 12`.
- **`360px–767px` (Mobile)**:
  - 3-segment connectivity bar stacks into 3 compact full-width rows (`Gateway`, `DNS`, `Internet`).
  - 4-metric strip becomes a `2×2` grid.
  - Interface table adapts to mobile interface cards (`Wi-Fi · UP · 866 Mbps` header, `IP`, `RX/TX`, `Errors` 2-col metadata).
  - Probe Config drawer transforms into a mobile bottom sheet (`44px` input heights).
