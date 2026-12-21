# NetPhantom — Non-Functional & Security Requirements

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DOC-04` |
| **Version** | `1.0.0` (Phase 0 Baseline) |
| **Status** | Draft — Pending Stakeholder Approval |
| **Date** | `2026-12-21` |

---

## 1. Measurement Philosophy & Assumptions Notice

Every Non-Functional Requirement (`NFR-###`) and Security Requirement (`SEC-###`) below defines a **specific, measurable, and testable target**. Where exact latency, concurrency, or memory figures depend on target deployment hardware (notably the Embarko hosting runtime limits tracked in `DEC-001` / `ASM-004`), targets are explicitly tagged as `[PROPOSED]` and linked to benchmark validation during Phase 8.

---

## 2. Performance Requirements (`NFR-001` – `NFR-006`)

| ID | Status | Category | Measurable Target | Verification & Benchmark Method |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-001** | `[PROPOSED]` | Frontend Load & Bundle Size | Largest Contentful Paint (LCP) **<= 2.5s** on desktop broadband (10 Mbps) and **<= 3.5s** on simulated 4G mobile (`1.6 Mbps`, 150 ms RTT). Initial production JS bundle **<= 350 KB gzipped** via Vite route-level lazy loading (separating React Flow and Recharts chunks). | Lighthouse CI + Vite bundle analyzer in Phase 8 |
| **NFR-002** | `[PROPOSED]` | REST API Latency | Standard CRUD and telemetry window queries (up to 10,000 points) MUST complete in **<= 250 ms p95**; multi-series analytics percentile aggregations in **<= 800 ms p95** on reference server (`2 vCPU / 2 GB RAM`). | Pytest benchmark / `locust` or `k6` load script |
| **NFR-003** | `[PROPOSED]` | Live Telemetry End-to-End Delay | Time from backend ingestion (or simulation tick emission) to rendered UI chart/canvas update MUST be **<= 2.0s p95** over WebSockets, or **<= 3.5s p95** when operating in HTTP polling fallback mode (2s poll interval). | Playwright live timestamp delta measurement |
| **NFR-004** | `[PROPOSED]` | ML & Deterministic RCA Speed | Combined Layer 1–3 execution (Isolation Forest scoring + NetworkX correlation + deterministic RCA & confidence computation) MUST complete in **<= 1.5s p95** for up to 50 nodes / 100 links and a 60-minute metric window. | Pytest timing benchmark suite |
| **NFR-005** | `[PROPOSED]` | Generative AI Latency & Timeout | Gemini API narrative/chat calls MUST enforce a **15.0s hard timeout** (target Time-to-First-Token **<= 3.0s** when streaming). Any timeout or error MUST trigger deterministic fallback in **<= 200 ms**. | Mocked latency/timeout integration test |
| **NFR-006** | `[PROPOSED]` | Local Agent Resource Footprint | On a standard Windows 10/11 host (5s probe interval, packet inspection disabled), the local agent MUST consume **<= 3% average CPU** and **<= 120 MB RSS memory**. When optional packet inspection is explicitly enabled, ceiling is **<= 10% CPU** and **<= 250 MB RSS**. | 30-minute Windows soak test via `psutil` self-profiling |

---

## 3. Scalability & Capacity Requirements (`NFR-007` – `NFR-009`)

| ID | Status | Category | Measurable Target | Verification Method |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-007** | `[PROPOSED]` | Simulation Scale | PhantomSim MUST support topologies up to **50 virtual nodes and 100 virtual links** at a 1-second tick rate with **<= 150 ms compute time per tick** (`<= 15%` tick budget), enforcing hard validation caps to protect server stability. | Simulation stress benchmark in Pytest |
| **NFR-008** | `[PROPOSED]` | Concurrent Sessions & Agents | Reference deployment (`2 vCPU / 2 GB RAM` Docker/cloud) MUST handle at least **20 concurrent active local agents** (5s cadence) and **50 concurrent read/simulation browser sessions** with < 1% HTTP 5xx error rate. *(Note: Embarko free/standard single-process 256 MB limit may constrain concurrency — see `RSK-001` / `DEC-001`.)* | Load test in Phase 8 |
| **NFR-009** | `[PROPOSED]` | Storage Growth & Retention | Database storage growth MUST be bounded via configurable retention policies (default: **7 days** raw real telemetry, **72 hours** raw simulated tick telemetry, **90 days** incidents & diagnostic reports) enforced by a scheduled cleanup task. | Retention cleanup unit & integration test |

---

## 4. Reliability, Resilience & Availability Requirements (`NFR-010` – `NFR-013`)

| ID | Status | Category | Measurable Target | Verification Method |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-010** | `[CONFIRMED]` | AI Independence & Graceful Degradation | **100%** of monitoring, simulation, anomaly detection, NetworkX correlation, deterministic root cause identification, confidence scoring, and structured report exports MUST continue operating cleanly when Gemini API is unreachable, rate-limited, or unconfigured. | Automated test run with `GEMINI_API_KEY=""` and simulated HTTP 503/429 |
| **NFR-011** | `[PROPOSED]` | Agent Offline Telemetry Buffering | During internet or backend downtime, the local agent MUST buffer up to **50 MB or 24 hours** (FIFO ring eviction) of timestamped real measurements locally and replay them idempotently (`batch_id` deduplication) within 60 seconds of connectivity restoration with **0 duplicate database rows**. | Disconnect / reconnect integration test |
| **NFR-012** | `[PROPOSED]` | Real-Time Transport Resilience | The frontend client MUST attempt WebSocket connection (`/ws/v1/stream`) with exponential backoff reconnection, and automatically fall back to HTTP short-polling (default 3s interval) after 2 failed WS upgrade attempts so the platform works identically on WebSocket-restricted hosts (e.g., Embarko). | Proxy-blocked WebSocket E2E test |
| **NFR-013** | `[PROPOSED]` | Structured Error Handling | **100%** of handled and unhandled backend exceptions MUST return a consistent JSON error envelope with `code`, `message`, `request_id`, and `timestamp`. Zero raw Python tracebacks or database internal messages may leak to API clients in production mode. | Negative API fuzz & error-handler tests |

---

## 5. Usability, Responsive Design & Accessibility (`NFR-014` – `NFR-017`)

| ID | Status | Category | Measurable Target | Verification Method |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-014** | `[CONFIRMED]` | Mobile & Multi-Viewport Responsiveness | All 10 modules MUST render cleanly across mobile (`360px`–`767px`), tablet (`768px`–`1023px`), and desktop (`1024px`–`1920px+`) viewports with **0 px unwanted horizontal page scroll**, touch targets **>= 44×44 CSS px** on mobile controls, and mobile-accessible PhantomSim fault toggles and topology node inspection. | Playwright viewport matrix (`360x800`, `390x844`, `768x1024`, `1440x900`) |
| **NFR-015** | `[CONFIRMED]` | Dark-First Visual Contrast & Accessibility | Dark-first UI palette (deep midnight navy/obsidian + electric blue/violet accents) MUST meet **WCAG 2.1 Level AA** contrast ratios (**>= 4.5:1** body text, **>= 3:1** large headings and UI status icons) and never rely solely on color to communicate severity or status (always pair with icons/text labels). | `axe-core` automated audit + contrast checker |
| **NFR-016** | `[PROPOSED]` | Keyboard & Motion Accessibility | All interactive navigation, dialogs, tables, fault-injection controls, and chat inputs MUST be reachable via keyboard (`Tab`/`Enter`/`Esc`), provide visible focus rings, include ARIA live regions for critical alerts, and respect OS `prefers-reduced-motion`. | Keyboard walkthrough + `axe-core` in Playwright |
| **NFR-017** | `[CONFIRMED]` | Data Provenance Recognizability | On every data-bearing view, an evaluator MUST be able to identify whether displayed metrics are `REAL AGENT` or `SIMULATED` within **< 2 seconds** via consistent high-contrast badges, dedicated environment banners, and non-overlapping visual signifiers. | UI design review & usability check |

---

## 6. Maintainability, Portability & Engineering Quality (`NFR-018` – `NFR-024`)

| ID | Status | Category | Measurable Target | Verification Method |
| :--- | :--- | :--- | :--- | :--- |
| **NFR-018** | `[CONFIRMED]` | Modular Monolith Boundaries | Backend MUST separate domain packages (`api`, `core`, `ingestion`, `simulation`, `ai_engine`, `models`, `reports`) with unidirectional dependency rules (e.g., `simulation` and `ai_engine` have zero imports from `fastapi` or web routers). | Import-linter / architecture review |
| **NFR-019** | `[CONFIRMED]` | Local Agent OS Portability | Windows-specific implementations (gateway lookup, ICMP invocation, Npcap/tshark discovery) MUST be isolated behind a `PlatformNetworkAdapter` interface so future Linux/macOS support requires adding an adapter module without rewriting probe orchestration. | Code review & interface unit tests |
| **NFR-020** | `[PROPOSED]` | Automated Test Coverage | CI pipeline MUST enforce **>= 80% line coverage** on `simulation` and `ai_engine` deterministic modules, **>= 70% line coverage** on backend API/services, plus Vitest component tests and Playwright critical-path E2E tests. | `pytest-cov`, Vitest, Playwright CI report |
| **NFR-021** | `[CONFIRMED]` | Configuration via Environment | **100%** of environment-specific settings (DB URL, `GEMINI_API_KEY`, JWT secret, CORS origins, agent server URL) MUST be externalized via environment variables with validated Pydantic `BaseSettings` and documented `.env.example` templates. | Startup config tests + secret scanner |
| **NFR-022** | `[PROPOSED]` | Reproducible Local Setup | A developer with Docker and Python 3.12+ MUST be able to launch the full PostgreSQL + Backend + Frontend stack with a single `docker compose up` command and start the local Windows agent in **<= 5 minutes** following `README.md`. | Clean-room onboarding walkthrough |
| **NFR-023** | `[PROPOSED]` | Observability & Structured Logging | Backend and Local Agent MUST emit structured JSON logs (with `request_id` / `agent_id` / `simulation_run_id`) with automated redaction of `Authorization`, `token`, `password`, and `api_key` fields. | Log output inspection test |
| **NFR-024** | `[CONFIRMED]` | Approved Technology Compliance | **0 unapproved stack substitutions**; all dependencies align with [10_TECHNOLOGY_DECISIONS.md](file:///d:/NETPhantom/docs/10_TECHNOLOGY_DECISIONS.md) unless formally revised by stakeholder ADR approval. | Dependency audit at every phase gate |

---

## 7. Security & Privacy Requirements (`SEC-001` – `SEC-014`)

| ID | Status | Threat / Domain | Requirement | Verification Method |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-001** | `[CONFIRMED]` | Secret Exposure | Zero hardcoded API keys, passwords, JWT signing keys, or agent tokens anywhere in source code, Git history, Docker images, logs, or frontend bundles. `GEMINI_API_KEY` MUST reside strictly server-side. | `gitleaks` / regex secret scan in CI + bundle inspection |
| **SEC-002** | `[CONFIRMED]` | Agent Authentication & Scoping | Each local agent MUST authenticate using a unique, >= 256-bit random token stored only as a cryptographic hash (SHA-256 with salt or Argon2id) in PostgreSQL. Tokens MUST be scoped strictly to their single `agent_id`, never reusable for web admin endpoints, and immediately revocable. | Auth & token-revocation integration tests |
| **SEC-003** | `[CONFIRMED]` | Transport Security | All non-localhost agent-to-backend and browser-to-backend communications MUST use TLS 1.2+ (`HTTPS` / `WSS`). Agent MUST verify server TLS certificates by default (refusing insecure connections unless explicit `--allow-insecure-localhost` flag is passed for local dev). | TLS config & agent unit tests |
| **SEC-004** | `[CONFIRMED]` | Unauthorized Packet Capture Prevention | Optional `Scapy`/`tshark` packet inspection MUST be disabled by default (`ENABLE_PACKET_INSPECTION=false`), MUST NEVER be remotely activatable from the web UI alone, MUST verify explicit local user opt-in and OS privileges, and MUST extract header/flow counts only (strictly discarding packet payloads). | Security review & agent privilege tests |
| **SEC-005** | `[CONFIRMED]` | Zero Host Network Mutation | Platform and agent MUST be strictly read-only regarding network state: zero OS commands, scripts, or APIs that alter routing tables, DNS resolvers, firewall rules, interface states, or DHCP configurations. | Static code audit & allowlist check |
| **SEC-006** | `[PROPOSED]` | Web Authentication & RBAC | Operator accounts MUST hash passwords with Argon2id (or bcrypt cost >= 12), issue short-lived signed JWTs or `HttpOnly; Secure; SameSite=Lax` cookies, and enforce RBAC separating `admin`/`operator` write privileges from unauthenticated or `demo_viewer` read/simulation sandbox access. | Auth & authorization test matrix |
| **SEC-007** | `[PROPOSED]` | Injection Prevention (SQL / Command / XSS) | All database access MUST use SQLAlchemy 2 parameterized queries (no string-formatted SQL). Any local agent OS subprocess (e.g., fallback `ping.exe`) MUST invoke `asyncio.create_subprocess_exec` with explicit argument arrays (`shell=False`) and validated IP/hostname characters. Frontend avoids unsafe `dangerouslySetInnerHTML` for AI/user output (using sanitized Markdown rendering). | Static analysis (`bandit`) + injection unit tests |
| **SEC-008** | `[PROPOSED]` | SSRF & Probe Abuse Prevention | User-configured probe targets MUST pass strict RFC hostname/IP validation, reject illegal protocols/schemes, enforce probe frequency floors (>= 2s) and burst ceilings (<= 10 packets/cycle), and prevent agents or backend servers from being abused for port scanning or amplification attacks. | Negative validation tests |
| **SEC-009** | `[PROPOSED]` | AI Prompt Injection & Grounding Safety | PhantomAI chat MUST isolate system grounding instructions from user prompts and telemetry data, treat telemetry labels (hostnames, interface names) as untrusted data, prohibit Gemini from claiming telemetry not present in the evidence bundle, and expose zero host-mutating function/tool calls to the LLM. | Adversarial prompt test suite |
| **SEC-010** | `[PROPOSED]` | Rate Limiting & Payload Caps | Backend MUST enforce rate limits on login endpoints (e.g., 10/min/IP), Gemini endpoints (e.g., 20/min/session), telemetry ingestion (e.g., 60/min/agent), and simulation creation; request body sizes capped (<= 1 MB standard, <= 5 MB offline buffer batch flush). | Rate-limit & oversized-payload tests |
| **SEC-011** | `[PROPOSED]` | Privacy & Telemetry Minimization | Local agent MUST NOT collect browser history, file paths, usernames, Wi-Fi PSKs, or packet payloads. Optional MAC address anonymization toggle MUST be supported, and Settings MUST clearly disclose what telemetry fields are transmitted to the backend and (summarized) to Google Gemini. | Payload schema & privacy review |
| **SEC-012** | `[PROPOSED]` | HTTP Security Headers & CORS | Backend MUST configure explicit CORS origin allowlists (never `*` with credentials) and emit standard defensive headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, baseline CSP). | HTTP header integration test |
| **SEC-013** | `[PROPOSED]` | Supply Chain & Container Hardening | Python and Node dependencies pinned via lockfiles, checked in CI via `pip-audit` and `npm audit`; Docker containers MUST run as non-root users with minimal base images and multi-stage builds. | CI workflow & Dockerfile audit |
| **SEC-014** | `[CONFIRMED]` | Security Audit Logging | Security-relevant events (login attempts, agent token creation/revocation, probe target changes, local packet-inspection opt-in detection) MUST be written to an append-only `audit_logs` table with actor, timestamp, IP, and action metadata. | Audit log integration test |
