# NetPhantom — PhantomTrace Design Specification (Module 5)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-11` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Module / Route** | Module 5 — PhantomTrace (`/trace`) |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-017`–`FR-019`, `LM-005`, `LM-006`, `LM-010`, `LM-014`, `DEC-005`, `SEC-004` |

---

## 1. User Objective

Help engineers and learners visually pinpoint *where along the network path* latency, packet loss, or DNS resolution broke down—clearly distinguishing healthy stages, failed stages, and **unavailable/not-measured probes** without fabricating hop data or exposing raw packet payloads.

---

## 2. Page Hierarchy & Low-Fidelity Wireframe

```text
+------------------------------------------------------------------------------------+
| PAGE HEADER                                                                        |
| H1: PhantomTrace   [Provenance Badge: REAL AGENT or SIMULATED]                     |
| Controls: [Source: Real | Sim] [Target Device: DevLaptop-Win11 v] [Window: 1h v]   |
| Actions:  [Run On-Demand Trace (Op/Real)]  [Investigate in PhantomAI ->]           |
+------------------------------------------------------------------------------------+
| CONNECTIVITY PATH STRIP (Horizontal Stage Chain on Desktop / Vertical on Mobile)   |
| +---------------+    +-----------------+    +-----------------+    +-------------+ |
| | 1. LOCAL NIC  | -> | 2. GATEWAY      | -> | 3. DNS RESOLVER | -> | 4. TARGET   | |
| | Wi-Fi · UP    |    | 192.168.1.1     |    | 192.168.1.1     |    | 1.1.1.1/Web | |
| | 0 errors      |    | 1.9 ms · 0% loss|    | TIMEOUT (FAIL!) |    | 18.4 ms OK  | |
| | [HEALTHY]     |    | [HEALTHY]       |    | [FAILED - RED]  |    | [HEALTHY]   | |
| +---------------+    +-----------------+    +-----------------+    +-------------+ |
| (In SIMULATED mode: renders exact multi-hop NetworkX route nodes & link delays)    |
+------------------------------------------------------------------------------------+
| MAIN 12-COLUMN SPLIT (7 + 5 Columns)                                               |
| +-----------------------------------------+ +------------------------------------+ |
| | HOP-BY-HOP DIAGNOSTIC TABLE (7 cols)    | | DNS RESOLUTION DIAGNOSTICS (5 cols)| |
| | Hop | Node/IP | RTT | Jitter | Loss |St | | Default vs Reference Resolver Diff | |
| |  1  | 192...  | 1.9 | 0.2 ms | 0.0% |OK | | Domain: example.com                | |
| |  2  | ISP Hop |  —  |   —    |  —   |NA*| | • Default (192.168.1.1): TIMEOUT   | |
| |  3  | 1.1.1.1 |18.4 | 2.3 ms | 0.0% |OK | | • Reference (1.1.1.1): NOERROR 12ms| |
| | *NA = Intermediate hop not measured     | | [DNS Latency Mini Chart — 160px]   | |
| +-----------------------------------------+ +------------------------------------+ |
+------------------------------------------------------------------------------------+
| LOWER 12-COLUMN SPLIT (7 + 5 Columns)                                              |
| +-----------------------------------------+ +------------------------------------+ |
| | TRACE EVIDENCE & INVESTIGATION TIMELINE | | PACKET METADATA SUMMARY (P2 Opt-In)| |
| | 15:25:10 | DNS TIMEOUT on default DNS   | | Status: DISABLED BY DEFAULT        | |
| | 15:25:10 | Reference DNS 1.1.1.1 OK 12ms| | Neutral disclosure explaining local| |
| | 15:25:05 | Gateway 192.168.1.1 OK 1.9ms | | CLI opt-in & zero payload capture  | |
| +-----------------------------------------+ +------------------------------------+ |
+------------------------------------------------------------------------------------+
```

---

## 3. High-Fidelity Visual Semantics: `UNAVAILABLE` vs. `FAILED`

A core design rule on PhantomTrace is eliminating confusion between a **measured network failure** and **missing/unprivileged data**:

| Condition | Visual Treatment | Microcopy Example |
| :--- | :--- | :--- |
| **`HEALTHY`** | Emerald border/pill (`#10B981`), `CheckCircle2` icon | `1.9 ms · 0.0% loss` |
| **`DEGRADED`** | Amber border/pill (`#F59E0B`), `AlertTriangle` icon | `184 ms (+160 ms vs baseline) · 8.0% loss` |
| **`FAILED`** | Red border/pill (`#EF4444`), `XCircle` icon | `TIMEOUT · 100.0% packet loss · Unreachable` |
| **`UNAVAILABLE / NOT MEASURED`** | **Dashed slate border (`#566E96`)**, Neutral badge (`#CBD5E1` on `#1B2538`), `HelpCircle` / `Slash` icon, **`—`** numeric value | `Not Measured (Intermediate ISP hops require traceroute; using Gateway + End-to-End probe)` |

---

## 4. Component Inventory

- Source Switcher (`Real` / `Simulated`) + Target Device Combobox + Time Window Selector
- Horizontal/Vertical **Connectivity Path Stepper** (4 canonical hops for Real Agent; dynamic `N`-hop NetworkX route for Simulated endpoints)
- Hop-by-Hop Monospace Data Table (explicitly tagging `probe_method` e.g., `windows_ping_fallback` or `tcp_443_rtt`)
- DNS Diagnostics Comparison Card (`Default Resolver` vs. `Reference Resolver` RCODE, RTT, resolved IP count, `160px` Recharts DNS RTT chart)
- Chronological Trace Evidence Timeline (`HH:mm:ss` mono timestamps + factual observation rows)
- Read-Only **Packet Metadata Disclosure Card** (`DEC-005`, `SEC-004` — strictly locked when disabled locally, showing header-only aggregate counters if ever opted in locally in P2)

---

## 5. Primary & Secondary Actions

- **Primary Actions**: `Investigate Path Issue in PhantomAI` (deep-links trace evidence context), `Run On-Demand Trace` (Operator + online real agent only, triggers allowlisted `GATEWAY_CHECK` + `DNS_CHECK` + `PING_BURST`).
- **Secondary Actions**: Switch target device/endpoint, change window, copy hop diagnostic summary as Markdown.

---

## 6. Interaction Behavior

- Clicking any stage node in the **Connectivity Path Strip** highlights its corresponding row in the Hop-by-Hop Table and filters the Investigation Timeline below to events affecting that hop.
- In `SIMULATED_ENGINE` mode, clicking a simulated hop offers a quick link `"View Hop in PhantomSim"` highlighting that router/link.

---

## 7. Required UI States

| State | Exact Behavior |
| :--- | :--- |
| **Loading State** | 4-box horizontal path skeleton + 4-row table skeleton + DNS panel skeleton. |
| **Empty State (No Device Selected / No Traces)** | Clean prompt to select an active simulated endpoint or enroll a local Windows agent. |
| **Offline State (Real Agent Disconnected)** | Displays last verified trace snapshot with a neutral top strip: `Showing last verified trace from 15:19:42 UTC (Agent currently offline)`. `Run On-Demand Trace` disabled. |
| **Error State** | Per-panel error with `request_id` and `Retry`; Demo Sandbox selecting `Real` redirects/explains `Operator Login Required`. |

---

## 8. Responsive Behavior

- **`1280px–1920px`**: Horizontal path stepper (`4–6` stages), `7 + 5` tables and evidence panels.
- **`768px–1023px`**: Horizontal path wraps cleanly into a 2-row grid; lower panels stack `12 + 12`.
- **`360px–767px` (Mobile)**:
  - Connectivity Path Stepper transforms into a **vertical top-to-bottom diagnostic spine** (with crisp downward connector arrows between `NIC → Gateway → DNS → Target`), making mobile triage intuitive with zero horizontal scrolling.
  - Hop table collapses into compact stacked hop cards showing `Hop # · IP · Status` and `RTT / Loss`.
