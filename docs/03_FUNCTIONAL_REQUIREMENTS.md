# NetPhantom — Functional Requirements Specification

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-03` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Status** | Draft — Pending Stakeholder Approval |
| **Date** | `2026-12-21` |

---

## 1. Planned Application Modules — Responsibilities & Scope

NetPhantom's web application is structured into **10 cohesive modules**. Every module respects strict Real vs. Simulated data separation (`FR-001`).

| # | Module Name | Primary Responsibility | In-Scope Capabilities | Out-of-Scope |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Overview Dashboard** | Executive situational awareness across real and simulated environments. | Separated Real/Simulated KPI summaries, system health index, active anomaly feed, recent root cause summaries, quick navigation. | Deep topology editing or low-level probe configuration. |
| **2** | **Local Monitor** | Real-time diagnostic console for authentic telemetry from connected Windows local agents. | Live NIC throughput/errors, latency/jitter/loss charts, gateway & internet reachability, probe target config, on-demand read-only checks. | Simulated data display or host OS configuration edits. |
| **3** | **Device Center** | Lifecycle management and inventory for real agents and virtual nodes. | Registered agent list, enrollment token generation/revocation, agent health/heartbeat, OS & interface inventory, virtual node catalog. | Remote shell execution or MDM software deployment. |
| **4** | **PhantomSim** | Interactive virtual network topology builder and fault-injection lab. | React Flow canvas for endpoints/routers/servers/DNS/links, preset scenarios, 5 fault injection modes, deterministic replay, live impact observation. | Real OS packet forwarding or QEMU/GNS3 VM virtualization. |
| **5** | **PhantomTrace** | Path-level connectivity, hop correlation, and DNS diagnostics inspector. | End-to-end path visualization (Host → Gateway → DNS → Target; multi-hop simulated paths), DNS lookup diagnostics, optional opt-in packet summary stats. | Raw packet payload viewer / Wireshark replacement. |
| **6** | **PhantomDetect** | Anomaly detection center powered by Isolation Forest and statistical baselines. | Active & resolved anomaly queue, anomaly scores, baseline vs. observed feature breakdowns, sensitivity presets, incident promotion. | Signature-based antivirus or IPS automated blocking. |
| **7** | **PhantomAI** | Hybrid root cause investigation workspace and conversational network assistant. | Deterministic RCA results, NetworkX blast-radius graph, explainable confidence breakdown, grounded Gemini explanations, troubleshooting checklist, scoped Q&A chat, offline fallback mode. | Unverified LLM guessing, auto-remediation scripts execution. |
| **8** | **Diagnostic History** | Searchable historical archive of incidents, diagnostic runs, and simulation sessions. | Multi-faceted filtering (Real/Sim, severity, root cause, timeframe), incident timeline replay, side-by-side historical incident comparison. | Raw multi-year cold-storage data warehousing. |
| **9** | **Analytics and Reports** | Aggregated reliability trends and exportable evidence-backed diagnostic reports. | Latency percentiles (p50/p95/p99), packet loss & DNS failure trends, recurring root cause breakdown, structured Markdown/JSON/print-ready report export. | Custom BI SQL query builder or scheduled email marketing blasts. |
| **10** | **Settings** | Platform configuration, security credentials status, retention, and user preferences. | Agent token management, data retention rules, transport mode (WS/polling), Gemini connectivity health check, read-only mirror of agent packet-capture opt-in, UI preferences. | Exposing raw API keys to browser or editing host network adapters. |

---

## 2. Core Platform & Module Functional Requirements (`FR-001` – `FR-033`)

### 2.1 Cross-Cutting Data Integrity & Provenance

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-001** | `[CONFIRMED]` | `P0` | **Strict Real vs. Simulated Data Separation**: Every telemetry point, anomaly, diagnostic run, report, API payload, and UI view MUST carry an explicit `source_type` (`REAL_AGENT` or `SIMULATED_ENGINE`). Real and simulated records MUST NEVER be merged into a single metric series, baseline model, or unlabeled aggregate chart. | DB schema constraint test, API contract test, UI inspection |
| **FR-002** | `[CONFIRMED]` | `P0` | **Zero Fabricated Real Metrics**: When a real local agent is disconnected, unconfigured, or lacks permission for a specific probe, the UI and API MUST display explicit `OFFLINE`, `STALE`, `NO_DATA`, or `CAPABILITY_UNAVAILABLE` states and MUST NEVER substitute mock, random, or simulated values. | Unit test, E2E offline-agent test, code audit |
| **FR-003** | `[PROPOSED]` | `P0` | **Global Environment Context Filter**: The web application header MUST provide an environment switcher (`All Environments [Split View]`, `Real Local Monitor`, `Simulated Lab`) plus a persistent high-visibility banner/badge whenever viewing simulated telemetry. | Component test, Playwright E2E |

### 2.2 Module 1 — Overview Dashboard

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-004** | `[CONFIRMED]` | `P0` | **Unified Segmented Overview**: The Overview Dashboard MUST display side-by-side (or tabbed on mobile) summary sections for Real Devices and Active Simulations, showing online/offline counts, active anomalies, latest latency/packet-loss/DNS health, and recent root cause diagnoses—never blending Real and Simulated metrics into one number. | Component test, visual review |
| **FR-005** | `[PROPOSED]` | `P0` | **Actionable Alert & Incident Feed**: The Overview Dashboard MUST display the most recent active anomalies and incidents sorted by severity and recency, with one-click drill-down into PhantomDetect, PhantomAI, Local Monitor, or PhantomSim. | Playwright E2E |
| **FR-006** | `[PROPOSED]` | `P1` | **Synchronized Time-Range Selector**: Users MUST be able to select preset dashboard observation windows (`15m`, `1h`, `6h`, `24h`, `7d`) that refresh overview trend sparklines and KPIs consistently. | Integration test |

### 2.3 Module 2 — Local Monitor

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-007** | `[CONFIRMED]` | `P0` | **Live Real-Device Telemetry View**: Local Monitor MUST display authenticated real-time telemetry for a selected local agent: connection state, heartbeat age, OS/host info, active network interfaces (speed, throughput RX/TX, errors/drops), latency (min/avg/p95), jitter, packet loss %, DNS resolution latency/status, default gateway reachability, and external internet reachability. | Integration test with live Windows agent |
| **FR-008** | `[CONFIRMED]` | `P0` | **Probe Target Configuration**: Authenticated operators MUST be able to view and update monitored probe targets (e.g., DNS test domains, external ping/TCP endpoints, probe interval between 2s and 60s) with strict server-side input validation; updated configuration is synced to the agent on next heartbeat. | API validation test, agent sync test |
| **FR-009** | `[CONFIRMED]` | `P1` | **On-Demand Read-Only Diagnostic Check**: Operators MUST be able to trigger an immediate allowlisted diagnostic snapshot (gateway ping burst + DNS lookup suite + external connectivity test) on a connected local agent and view the timestamped result. | E2E integration test |

### 2.4 Module 3 — Device Center

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-010** | `[CONFIRMED]` | `P0` | **Segmented Device & Node Inventory**: Device Center MUST list all registered real local agents and virtual simulation nodes in clearly separated tabs (`Real Local Agents` vs. `Virtual Simulation Nodes`), displaying status, platform/type, IP/interface summary, last heartbeat/tick, and active incident count. | API & UI component test |
| **FR-011** | `[CONFIRMED]` | `P0` | **Agent Enrollment & Token Revocation**: Authenticated operators MUST be able to register a new local agent, generate a one-time displayable scoped API token (shown once upon creation), view Quick-Start CLI setup instructions (with no hardcoded server secrets), and immediately revoke any agent token. | Security integration test |
| **FR-012** | `[PROPOSED]` | `P1` | **Device Detail Inspector**: Selecting any device MUST open a detailed view displaying full interface table, capability flags (e.g., whether packet inspection is opted-in locally), historical uptime/connectivity timeline, and associated anomalies/incidents. | UI component test |

### 2.5 Module 4 — PhantomSim

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-013** | `[CONFIRMED]` | `P0` | **Interactive Topology Builder**: PhantomSim MUST provide an interactive React Flow canvas allowing users to add, position, connect, edit properties of, and delete virtual `endpoint`, `router`, `server`, and `dns_service` nodes and network links (configuring bandwidth, base latency, jitter, and packet loss). | Playwright E2E, unit tests |
| **FR-014** | `[CONFIRMED]` | `P0` | **Scenario Presets & Persistence**: Users MUST be able to load at least 5 pre-built benchmark topologies/scenarios, save custom topologies to PostgreSQL, clone scenarios, and reset an active simulation cleanly. | API & E2E test |
| **FR-015** | `[CONFIRMED]` | `P0` | **Controlled Fault Injection Console**: Users MUST be able to inject, adjust severity of, and clear all 5 required faults on targeted virtual nodes or links during a simulation run: (1) DNS failure, (2) Packet loss, (3) Latency/jitter spike, (4) Link congestion, (5) Node/link connection failure—with reproducible PRNG seeds. | Simulation engine & E2E test |
| **FR-016** | `[CONFIRMED]` | `P0` | **Live Fault Propagation & Impact Visualization**: During an active simulation, the topology canvas and companion telemetry panel MUST visually highlight degraded/failed links and impacted downstream nodes in real time alongside simulated KPI time-series clearly labeled `SIMULATED`. | Playwright E2E |

### 2.6 Module 5 — PhantomTrace

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-017** | `[CONFIRMED]` | `P0` | **Connectivity Path & Hop Breakdown**: PhantomTrace MUST visualize the diagnostic path from source host through intermediate hops to destination (for Real Agents: Local NIC → Default Gateway → DNS Resolver → External Target; for PhantomSim: full multi-hop NetworkX route) highlighting exact latency/loss at each stage. | Unit & UI integration test |
| **FR-018** | `[CONFIRMED]` | `P0` | **DNS Diagnostics Inspector**: PhantomTrace MUST display detailed DNS resolution telemetry including queried domain, target resolver, query latency (ms), response code (`NOERROR`, `NXDOMAIN`, `SERVFAIL`, `TIMEOUT`), resolved IPs, and comparison between default resolver and fallback reference resolver. | API & UI component test |
| **FR-019** | `[CONFIRMED]` | `P2` | **Permission-Controlled Packet Summary View**: When—and ONLY when—the local agent has explicitly opted into local packet inspection, PhantomTrace MAY display aggregate header/flow statistics (protocol distribution, TCP RST/retransmission counts, DNS error counts). Otherwise, it MUST display an informative disabled notice explaining privacy opt-in. | Security & UI test |

### 2.7 Module 6 — PhantomDetect

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-020** | `[CONFIRMED]` | `P0` | **Anomaly Detection Feed**: PhantomDetect MUST list detected anomalies with unique ID, timestamp, `source_type` badge, affected device/node, anomaly type, severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), ML anomaly score, and workflow state (`OPEN`, `INVESTIGATING`, `RESOLVED`, `DISMISSED`). | API & UI test |
| **FR-021** | `[CONFIRMED]` | `P0` | **Explainable Anomaly Attribution**: Selecting an anomaly MUST display the exact observed metric values, rolling baseline mean/std or IQR range, deviation magnitude, Isolation Forest score, and contributing signal weights, plus a one-click **"Investigate with PhantomAI"** action. | Unit & UI test |
| **FR-022** | `[PROPOSED]` | `P1` | **Detection Sensitivity Profiles**: Operators MUST be able to select detection sensitivity presets (`Conservative`, `Balanced`, `Sensitive`) per environment, adjusting anomaly thresholds transparently without hiding raw scores. | API & ML unit test |

### 2.8 Module 7 — PhantomAI

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-023** | `[CONFIRMED]` | `P0` | **Evidence-Based Root Cause Investigation Workspace**: PhantomAI MUST present a structured investigation view containing: (a) Primary & secondary root cause hypotheses from the deterministic engine, (b) Explainable confidence score with sub-factor breakdown, (c) Correlated NetworkX blast-radius graph, (d) Verbatim cited metric evidence table, (e) Gemini-generated plain-language explanation (or deterministic template), and (f) Ordered read-only troubleshooting recommendations. | End-to-end RCA test |
| **FR-024** | `[CONFIRMED]` | `P0` | **Conversational Network Assistant**: Users MUST be able to ask follow-up questions in natural language scoped to a chosen incident, device, or simulation run. Responses MUST cite retrieved evidence and explicitly decline to speculate when requested telemetry does not exist. | Grounding & prompt-injection test |
| **FR-025** | `[CONFIRMED]` | `P0` | **Deterministic Offline Continuity**: When Gemini API is unavailable, unconfigured, or errors out, PhantomAI MUST remain fully functional for root cause determination, confidence scoring, evidence presentation, blast-radius display, and template-driven remediation steps, clearly indicating `Deterministic Mode`. | Automated fault-injection test (unset API key) |

### 2.9 Module 8 — Diagnostic History

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-026** | `[CONFIRMED]` | `P0` | **Searchable Incident & Run Archive**: Diagnostic History MUST provide paginated search and filtering across past incidents and diagnostic reports by `source_type`, severity, root cause category, entity/topology name, status, and date range. | API query & UI test |
| **FR-027** | `[CONFIRMED]` | `P1` | **Incident Timeline & Comparison**: Users MUST be able to inspect a chronological timeline of an incident (baseline → anomaly onset → fault injection [if simulated] → RCA result → resolution) and compare two historical incidents side-by-side to identify recurring patterns. | Integration & UI test |

### 2.10 Module 9 — Analytics and Reports

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-028** | `[CONFIRMED]` | `P1` | **Segmented Reliability & Trend Analytics**: Analytics MUST render charts for latency percentiles (`p50`, `p95`, `p99`), packet loss rate over time, DNS failure frequency, incident volume by root cause category, and average resolution time—always strictly segmented between `REAL_AGENT` and `SIMULATED_ENGINE`. | API aggregation & chart test |
| **FR-029** | `[CONFIRMED]` | `P1` | **Intelligent Diagnostic Report Export**: Users MUST be able to generate and download structured diagnostic reports for any incident or time window in **Markdown (`.md`)** and **JSON (`.json`)** formats, plus a clean print-to-PDF browser stylesheet, containing provenance metadata, raw metric citations, confidence breakdown, and remediation steps. | Export schema & UI test |

### 2.11 Module 10 — Settings & Cross-Cutting Security Controls

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **FR-030** | `[CONFIRMED]` | `P0` | **System Configuration & Integration Health**: Settings MUST display non-sensitive system configuration status (backend version, database health, Gemini integration state `Configured / Fallback Mode`, real-time transport mode `WebSocket / Polling`, retention schedule) and manage agent tokens without ever exposing raw secrets or API keys in API responses or DOM. | Security & UI audit |
| **FR-031** | `[PROPOSED]` | `P1` | **Operator Preferences**: Users MUST be able to configure display timezone, chart refresh pause/resume, compact/comfortable table density, and reduced-motion animations persisted across sessions. | UI state test |
| **FR-032** | `[PROPOSED]` | `P0` | **Authentication & Demo-Viewer Access**: The platform MUST support authenticated operator accounts (controlling agent enrollment, probe targets, and settings) alongside an optional clearly bounded **Demo Sandbox Mode** allowing Embarko reviewers to explore PhantomSim, PhantomDetect, and PhantomAI immediately without credentials while blocking mutations to real agent registrations. | Auth RBAC integration test |
| **FR-033** | `[CONFIRMED]` | `P0` | **Read-Only Network Safety Enforcement**: Neither the web UI nor backend API may include any feature, script trigger, or agent directive capable of altering OS network configuration, firewall rules, DNS settings, or routing tables on any device. | Architecture & code review |

---

## 3. Local Monitoring Agent Requirements (`LM-001` – `LM-014`)

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **LM-001** | `[CONFIRMED]` | `P0` | **Standalone Async Agent Runtime**: The local agent MUST execute as an independent Python 3.12+ `asyncio` process on Windows 10/11 (CLI/background task) with an OS-adapter boundary structured for future Linux and macOS support. | Windows execution test + unit tests |
| **LM-002** | `[CONFIRMED]` | `P0` | **Network Interface Statistics**: Using `psutil`, the agent MUST collect per-interface state (`isup`, link speed Mbps, MTU, IPv4/IPv6 addresses) and delta counters per interval (bytes sent/received, packets sent/received, throughput Kbps/Mbps, `errin`, `errout`, `dropin`, `dropout`). | Windows agent unit & live test |
| **LM-003** | `[CONFIRMED]` | `P0` | **Real Latency & Jitter Measurement**: The agent MUST perform real network probes (ICMP echo and/or TCP handshake timing) to configured targets, recording min/avg/max/p95 RTT (ms) and computing jitter (mean absolute difference between consecutive successful RTT samples in ms). | Live probe verification against known RTT |
| **LM-004** | `[CONFIRMED]` | `P0` | **Real Packet Loss Measurement**: Within each probe cycle (default 5 probes per target), the agent MUST record exact `packets_sent`, `packets_received`, and calculated `packet_loss_pct` (`0.0` to `100.0`). Failed probes MUST be counted as real loss, never silently dropped or smoothed to zero. | Controlled disconnect/loss test |
| **LM-005** | `[CONFIRMED]` | `P0` | **DNS Resolution Diagnostics**: Using `dnspython`, the agent MUST query configured hostnames against both the host's active default DNS resolver and at least one reference public resolver (e.g., `1.1.1.1` / `8.8.8.8`), recording resolution latency (ms), RCODE (`NOERROR`, `NXDOMAIN`, `SERVFAIL`, `TIMEOUT`), and resolved address count. | Live DNS & forced-timeout test |
| **LM-006** | `[CONFIRMED]` | `P0` | **Gateway Discovery & Reachability Check**: The agent MUST detect the active default gateway IP on Windows and measure gateway RTT and packet loss each cycle so downstream LAN/router failures can be distinguished from upstream ISP failures. | Live LAN & gateway-unplug test |
| **LM-007** | `[CONFIRMED]` | `P0` | **Internet Connectivity & Connection Failure Detection**: The agent MUST probe multiple diverse external endpoints (TCP port 443 handshake and/or ICMP) and log explicit connection failure events (`TIMEOUT`, `CONNECTION_REFUSED`, `DNS_FAILURE`, `HOST_UNREACHABLE`) to distinguish single-target outages from full WAN outages. | Simulated target block / WAN disconnect test |
| **LM-008** | `[CONFIRMED]` | `P0` | **Secure Outbound Telemetry Push**: The agent MUST transmit telemetry batches exclusively via outbound HTTPS (`POST /api/v1/agents/{agent_id}/telemetry`) authenticated by a scoped Bearer token; it MUST NOT open any inbound listening port on the host. | Network socket audit (`netstat`) & API test |
| **LM-009** | `[PROPOSED]` | `P0` | **Local Offline Buffer & Idempotent Retry**: When the backend or internet is unreachable, the agent MUST persist unsent telemetry batches to a bounded local SQLite/JSONL ring buffer (max 50 MB or 24 hours) and replay them with exponential backoff and batch idempotency keys upon reconnection—preserving evidence of the actual outage. | Disconnect-and-reconnect test |
| **LM-010** | `[CONFIRMED]` | `P2` | **Optional Permission-Controlled Packet Inspection**: Using `Scapy` or `tshark`, the agent MAY optionally compute privacy-minimized aggregate traffic metadata (protocol breakdown, TCP retransmission/RST rates, DNS query/response error ratios). This capability MUST default to `DISABLED`, require explicit local user opt-in (`--enable-packet-inspection` or local config), verify Npcap/OS permissions, and NEVER capture or transmit application payloads. | Security & privilege test |
| **LM-011** | `[CONFIRMED]` | `P0` | **Strict Read-Only Host Posture**: The agent codebase MUST NOT invoke OS networking mutation commands (`netsh`, `route`, `ipconfig /release`, firewall edits, registry writes to network settings). | Static code audit |
| **LM-012** | `[PROPOSED]` | `P0` | **Agent Heartbeat & Health Telemetry**: The agent MUST send periodic heartbeats (every 10s) reporting agent version, OS build, Python version, active probe modules, capability flags, local buffer backlog size, and probe loop execution duration. | Integration test |
| **LM-013** | `[PROPOSED]` | `P1` | **Allowlisted On-Demand Diagnostics**: On heartbeat response, the agent MAY receive strictly allowlisted read-only diagnostic tasks (`PING_BURST`, `DNS_CHECK`, `GATEWAY_CHECK`) validated against target safety rules, execute them asynchronously, and upload results tied to a `command_id`. | Security & integration test |
| **LM-014** | `[CONFIRMED]` | `P0` | **Graceful Degradation on Missing Privileges**: If raw ICMP sockets or `tshark`/Npcap are unavailable due to non-admin execution on Windows, the agent MUST cleanly fall back to unprivileged probes (e.g., Windows `ping.exe` subprocess with strict arg list or async TCP connect RTT + `psutil` + `dnspython`), emit explicit capability status flags, and never crash or fabricate metrics. | Standard non-admin Windows user test |

---

## 4. Virtual Network Simulation Engine Requirements (`SIM-001` – `SIM-012`)

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **SIM-001** | `[CONFIRMED]` | `P0` | **Independently Testable Python Package**: The simulation engine MUST be structured as a pure Python package decoupled from FastAPI, SQLAlchemy, and React so it can be instantiated, stepped, and tested directly in Pytest or CLI scripts. | Standalone Pytest suite |
| **SIM-002** | `[CONFIRMED]` | `P0` | **Virtual Network Node Types**: The engine MUST model four distinct node types with realistic defaults and configurable parameters: `endpoint` (client workstation), `router` (forwarding/gateway node), `server` (application target), and `dns_service` (DNS resolver). | Unit tests |
| **SIM-003** | `[CONFIRMED]` | `P0` | **Virtual Links & Topology Graph**: Links connecting nodes MUST be represented in a NetworkX graph with configurable bandwidth capacity (Mbps), baseline propagation latency (ms), baseline jitter (ms), baseline packet loss (%), and link state (`UP`, `DEGRADED`, `DOWN`). | Unit tests |
| **SIM-004** | `[CONFIRMED]` | `P0` | **Deterministic Reproducible Simulation Ticks**: Given an identical topology, seed (`int`), and fault schedule, two independent runs of the simulation engine MUST produce byte-identical telemetry sequences across latency, jitter, packet loss, DNS timing, throughput, and connection success metrics. | Determinism regression test |
| **SIM-005** | `[CONFIRMED]` | `P0` | **Five Core Fault Injection Modes**: The engine MUST support injecting, updating, and removing: (1) **DNS Failure** (`TIMEOUT`, `SERVFAIL`, `NXDOMAIN`, high resolver delay), (2) **Packet Loss** (0%–100% drop rate on node/link), (3) **Latency/Jitter Spike** (additive ms delay + variance), (4) **Congestion** (traffic load exceeding link bandwidth causing queueing latency + tail packet drops), and (5) **Connection Failure** (node crash or link partition). | Automated fault suite |
| **SIM-006** | `[CONFIRMED]` | `P0` | **Cascading Multi-Hop Impact Propagation**: Faults on an upstream router, link, or DNS service MUST realistically propagate along computed NetworkX paths to all dependent endpoints and services (e.g., DNS outage prevents name resolution for dependent endpoints while direct IP/gateway reachability remains intact; congested shared router elevates latency/loss for all traversing flows). | Graph propagation unit tests |
| **SIM-007** | `[CONFIRMED]` | `P0` | **Curated Benchmark Scenarios**: The system MUST ship with at least 5 built-in, ready-to-run simulation scenarios: (1) Healthy Office/Home Baseline, (2) DNS Resolver Failure, (3) Gateway/WAN Link Congestion, (4) Intermittent Packet Loss on Access Link, (5) Core Router Outage with Cascading Blast Radius. | Preset smoke tests |
| **SIM-008** | `[CONFIRMED]` | `P0` | **Strict Provenance & Blind-Evaluation Ground Truth**: Every emitted simulated metric MUST include `source_type="SIMULATED_ENGINE"` and `simulation_run_id`. Active injected faults MUST be stored in a separate ground-truth audit log that the diagnostic engine CANNOT read during inference. | Code audit & isolation test |
| **SIM-009** | `[PROPOSED]` | `P0` | **Simulation Lifecycle & Resource Guardrails**: Users MUST be able to `START`, `PAUSE`, `RESUME`, `STEP`, `STOP`, and `RESET` simulations (supporting `1x`, `2x`, `5x` tick rates). Active runs MUST auto-pause after a configurable inactivity timeout (default 15 minutes) to prevent runaway server resource usage. | Backend lifecycle test |
| **SIM-010** | `[CONFIRMED]` | `P1` | **Topology Validation**: Before starting a simulation, the engine MUST validate topology integrity (unique node IDs, valid numeric bounds, max 50 nodes / 100 links per run, warning on isolated nodes or missing DNS path) and return actionable validation errors. | Validation unit tests |
| **SIM-011** | `[PROPOSED]` | `P1` | **Automated Diagnostic Accuracy Evaluation Harness**: The simulation package MUST expose a test utility comparing injected ground-truth fault causes against PhantomDetect and PhantomAI predictions to compute precision, recall, and root cause accuracy in CI. | Phase 6/8 benchmark suite |
| **SIM-012** | `[PROPOSED]` | `P2` | **Topology JSON Import/Export**: Users MAY export and re-import custom topologies using a versioned JSON schema (`netphantom.topology.v1`) validated by Pydantic v2. | Schema round-trip test |

---

## 5. PhantomAI — Hybrid AI/ML & Root Cause Requirements (`AI-001` – `AI-014`)

| ID | Status | Priority | Requirement | Verification Method |
| :--- | :--- | :---: | :--- | :--- |
| **AI-001** | `[CONFIRMED]` | `P0` | **Four-Layer Hybrid Architecture**: PhantomAI MUST enforce strict separation of responsibilities: (1) Scikit-learn Isolation Forest + NumPy/Pandas statistical anomaly detection, (2) NetworkX dependency/blast-radius correlation, (3) Deterministic custom Python root cause engine validated with Pydantic v2, (4) Google Gemini API narrative and conversational explanation layer consuming ONLY validated Layers 1–3 outputs. | Architecture & unit tests |
| **AI-002** | `[CONFIRMED]` | `P0` | **Unsupervised ML Anomaly Detection**: PhantomDetect MUST apply `sklearn.ensemble.IsolationForest` over multivariate telemetry feature vectors (latency, jitter, packet loss, DNS latency, error rate, throughput utilization) trained on rolling healthy windows per entity, augmented with statistical z-score/IQR checks during cold-start periods. | ML accuracy & cold-start tests |
| **AI-003** | `[CONFIRMED]` | `P0` | **Deterministic Multi-Cause Root Cause Engine**: The custom Python RCA engine MUST evaluate correlated evidence rules and rank hypotheses across at minimum 7 categories: `DNS_RESOLUTION_FAILURE`, `LOCAL_GATEWAY_FAILURE`, `UPSTREAM_WAN_OUTAGE`, `LINK_CONGESTION`, `PACKET_LOSS_DEGRADATION`, `TARGET_SERVICE_FAILURE`, and `UNDETERMINED_INSUFFICIENT_EVIDENCE`. | Benchmark RCA accuracy test (>= 85%) |
| **AI-004** | `[CONFIRMED]` | `P0` | **NetworkX Topology & Blast-Radius Correlation**: Using NetworkX graph traversal (shortest paths, common ancestors/cut vertices), the diagnostic engine MUST correlate simultaneous anomalies across devices to pinpoint shared upstream choke points (e.g., failing router or DNS server) and enumerate affected downstream nodes. | Graph correlation unit tests |
| **AI-005** | `[CONFIRMED]` | `P0` | **Explainable Confidence Scoring**: Every diagnosis MUST output a deterministic confidence score (`0.00`–`1.00`) accompanied by an explicit itemized breakdown (e.g., `signal_strength`, `corroborating_checks`, `topology_consistency`, `sample_sufficiency`) computed solely by Python—never invented by Gemini. | Unit test & schema validation |
| **AI-006** | `[CONFIRMED]` | `P0` | **Pydantic v2 Structured Validation**: All diagnostic evidence bundles, root cause hypotheses, confidence breakdowns, and structured AI report payloads MUST conform to strict Pydantic v2 models; invalid outputs are rejected and logged. | Pydantic contract tests |
| **AI-007** | `[CONFIRMED]` | `P0` | **Strict Gemini Grounding & Anti-Hallucination Policy**: System prompts passed to `google-genai` MUST supply the exact serialized `DiagnosticEvidenceBundle` JSON, explicitly forbid fabricating metrics or asserting unverified causes, require distinguishing `REAL_AGENT` vs. `SIMULATED_ENGINE` context, and validate structured outputs before display. | Prompt grounding evaluation tests |
| **AI-008** | `[CONFIRMED]` | `P0` | **Zero-Downtime Fallback Without Gemini**: If `GEMINI_API_KEY` is missing, quota is exceeded, network fails, or Gemini times out (> 15s), the backend MUST seamlessly generate a complete deterministic diagnosis, evidence table, confidence breakdown, and template-based troubleshooting checklist without erroring the user workflow. | Automated offline-Gemini test |
| **AI-009** | `[CONFIRMED]` | `P0` | **Safe Actionable Troubleshooting Recommendations**: Every diagnosis MUST provide prioritized, human-executable troubleshooting steps tailored to the identified root cause (e.g., verifying gateway physical link, testing alternate DNS with `nslookup`, checking saturated uplink traffic), explicitly reminding users that NetPhantom does not modify network settings automatically. | Content & rule-engine review |
| **AI-010** | `[CONFIRMED]` | `P0` | **Scoped Conversational Network Assistant**: Users MUST be able to chat with PhantomAI in the context of a specific incident, device, or simulation run. Backend MUST inject only the bounded, verified telemetry summary and deterministic RCA bundle for that scope and cite concrete evidence in responses. | Integration & adversarial prompt test |
| **AI-011** | `[CONFIRMED]` | `P1` | **Historical Incident Correlation**: The diagnostic engine MUST query prior stored incidents within the same `source_type` scope to identify recurring root causes, repeating time-of-day patterns, or previously affected entities and surface them as historical context. | Integration test |
| **AI-012** | `[CONFIRMED]` | `P1` | **Intelligent Diagnostic Report Synthesis**: Given an incident ID, PhantomAI MUST compile an executive summary, technical root cause walkthrough, cited metric timeline, topology blast radius, and remediation plan exportable via Module 9 (`FR-029`), working in both Gemini-enhanced and deterministic modes. | Report generation test |
| **AI-013** | `[PROPOSED]` | `P1` | **Cold-Start & Insufficient-Evidence Transparency**: When fewer than `N` baseline samples exist (default `N = 20` cycles) or evidence is contradictory, the engine MUST explicitly report reduced confidence or `UNDETERMINED_INSUFFICIENT_EVIDENCE` along with what additional telemetry is needed. | Cold-start unit test |
| **AI-014** | `[PROPOSED]` | `P0` | **AI Cost, Latency & Context Guardrails**: Backend MUST cap prompt context size (e.g., <= 12,000 characters of summarized structured JSON—never dumping raw unaggregated tables), enforce per-session/IP rate limits on Gemini calls, and enforce a 15-second hard timeout per request. | Load & timeout unit tests |
