# NetPhantom — *See What Your Network Hides.*

**AI-Powered Network Monitoring, Virtual Simulation, Diagnostics & Root Cause Analysis Platform**
Built for the **Embarko Student Challenge** following a strict, phase-gated Software Development Life Cycle.

---

## Architecture Overview

NetPhantom is organized into three cleanly decoupled components inside one modular repository:

1. **`backend/` — Modular Monolith API (Python 3.12+ / FastAPI / PostgreSQL 16+)**
   - Enforces strict `REAL_AGENT` vs. `SIMULATED_ENGINE` provenance separation (`FR-001`, `ADR-011`).
   - Houses decoupled pure-Python `simulation/` (NetworkX) and `ai_engine/` (Isolation Forest → NetworkX → Deterministic Python RCA + Pydantic v2 → optional Google Gemini Flash with 100% deterministic offline fallback) packages.
2. **`frontend/` — Dark-First Responsive SPA (React 19 / TypeScript / Vite / Tailwind CSS 4)**
   - Implements NetPhantom's verified design system (`Space Grotesk`, `Inter`, self-hosted `JetBrains Mono` WOFF2 fonts) across desktop and mobile (`360px`–`1920px`).
   - Uses explicit `http_polling` on Embarko (zero futile WebSocket retries) and optional WebSockets locally sharing one canonical event contract (`ADR-019`).
3. **`agent/` — Standalone Local Monitoring Agent (Windows Primary; OS-Abstracted)**
   - Independently executed, strictly read-only host process pushing authentic OS measurements outbound over HTTPS with revocable scoped tokens and local offline buffering.
   - Optional packet metadata capture (`Scapy`/`tshark`, P2 stretch) is disabled by default, requires explicit local opt-in, and never captures payloads.

---

## Local Development vs. Embarko Deployment

> **Important Separation**: Local development uses `docker-compose.yml` (with PostgreSQL 16). **Embarko cloud deployment does NOT use Dockerfiles** — `backend/` and `frontend/` are deployed as two separate Embarko apps with top-level manifests (`requirements.txt` + `main.py`, and `package.json`) and `embarko.json`. See [11_DEPLOYMENT_ARCHITECTURE.md](docs/architecture/11_DEPLOYMENT_ARCHITECTURE.md).

### Prerequisites
- Python 3.12+ (verified locally on Python 3.13)
- Node.js 20 LTS+ (verified locally on Node 22)
- Docker Desktop (for local PostgreSQL 16 & Compose stack)

### Quick Environment Setup
1. Copy `.env.example` to `.env` (never commit `.env`).
2. Fill in local development values (`DATABASE_URL`, `JWT_SECRET_KEY`; leave `GEMINI_API_KEY` empty to run in Deterministic Mode).

---

## Documentation Index

- **Phase 0 (Charter, SRS, Requirements, Roadmap, Decisions)**: `docs/01_PROJECT_CHARTER.md` – `docs/12_GLOSSARY.md`
- **Phase 1 (System Architecture, PostgreSQL ERD, API, Agent, Simulator, PhantomAI, STRIDE, Deployment)**: `docs/architecture/01_SYSTEM_ARCHITECTURE.md` – `docs/architecture/12_TECHNICAL_DECISIONS.md`
- **Phase 2 (Design Philosophy, Brand, WCAG 2.2 AA Tokens, IA, 22 Components, 10-Module Specs, Responsive Matrix)**: `docs/design/01_DESIGN_PHILOSOPHY.md` – `docs/design/17_DESIGN_ACCEPTANCE_CRITERIA.md`

---

## Security & Truthfulness Guarantees

- **Zero fake live metrics**: Offline real agents display explicit offline/unavailable states, never synthetic readings.
- **Zero hardcoded secrets**: All credentials live exclusively in environment variables / write-only host secrets.
- **Zero host network mutation**: Strictly read-only diagnostic platform.
