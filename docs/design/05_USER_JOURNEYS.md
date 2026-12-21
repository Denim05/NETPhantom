# NetPhantom — Core User Journeys & Competition Demo Flow

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-05` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Version** | `1.0.0` |
| **Workflow Stage** | Step 2 — User Journeys & Section 8 Demo Sandbox Experience |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `UC-001`–`UC-010`, `DEC-003`, `DEC-006`, `FR-013`–`FR-029` |

---

## 1. Journey 1 — Embarko Judge One-Click Demo Sandbox Journey (Zero Friction)

**Goal**: Enable any competition reviewer on desktop or mobile to verify NetPhantom's originality, visual craft, genuine ML/simulation engine, and grounded AI diagnostics in **under 90 seconds with zero registration or agent installation**.

```mermaid
flowchart LR
    S1["1. Open NetPhantom\n(/login Entry Screen)"] -->|"1 Click: 'Launch Demo Sandbox'"| S2["2. Demo Session Issued\n(POST /auth/demo-session)\nAmber Demo Bar Active"]
    S2 -->|"Auto-guided Overview or\n1-Click 'Open PhantomSim'"| S3["3. Load Prepared Preset\n('WAN Gateway Congestion'\nor 'DNS Resolver Outage')"]
    S3 -->|"Click 'Start' -> Warm ticks\nClick 'Inject Fault'"| S4["4. Live Multi-Hop Impact\nLinks turn Amber/Red\nSIMULATED KPIs spike"]
    S4 -->|"Live Banner / Badge:\n'Anomaly Detected'"| S5["5. Inspect PhantomDetect\nIsolation Forest Score +\nObserved vs Baseline sigma"]
    S5 -->|"1 Click:\n'Investigate in PhantomAI'"| S6["6. Evidence-First RCA\nNetworkX Blast Radius +\n91% Confidence Breakdown"]
    S6 -->|"Ask follow-up question\nor Export Report"| S7["7. Grounded Gemini Narrative\n(or Deterministic Fallback) +\nMarkdown/JSON Report"]
```

### Friction-Elimination Design Details (Section 8)
- **Entry Screen (`/login`)**: Split clean two-column layout on desktop (stacked on mobile):
  - **Left/Primary Card**: `Operator Sign In` (email/password for enrolled real monitoring).
  - **Right/Highlighted Utility Panel**: **`Explore Demo Sandbox`** — clear 3-bullet summary (*"No account needed · Preloaded virtual topologies · Live ML anomaly detection & PhantomAI root-cause analysis · Clearly labeled SIMULATED; real agent controls locked"*) + single prominent button **`Enter Demo Sandbox`**.
- **Guided First-Run Banner (Dismissible)**: Inside Overview Dashboard for fresh Demo sessions, a calm inline banner offers **3 quick launch shortcuts**:
  1. `Run DNS Outage Scenario` (jumps directly into PhantomSim preloaded with `dns-resolver-outage` ready to start),
  2. `Run WAN Congestion Scenario` (preloaded with `wan-gateway-congestion`),
  3. `View Archived Simulated Report` (opens Diagnostic History sample).
- **Honesty Guarantee**: If the judge clicks `Local Monitor` during Demo Sandbox, they see a dignified read-only explanation (`Real Agent Controls Locked in Demo Sandbox · No Simulated Metrics Displayed Here`) with a copyable preview of how the standalone Windows Python agent works—proving zero fake live telemetry (`DEC-006`).

---

## 2. Journey 2 — Operator Real Local Agent Enrollment & Live Diagnostics (`UC-001`, `UC-002`)

```mermaid
flowchart TD
    A["Operator Signs In\n(/login -> Operator JWT)"] --> B["Opens Local Monitor\n(Sees clean 'No Agent Connected' setup state)"]
    B --> C["Clicks 'Enroll Windows Agent'\n(Opens Device Center Enrollment Dialog)"]
    C --> D["Enters Name + Probe Targets\nReceives ONE-TIME Bearer Token\n+ Copyable PowerShell Setup Command"]
    D --> E["Starts Standalone Python Agent\non Windows 10/11 Host"]
    E --> F{"Host Privileges\n& Network State"}
    F -->|"Standard Non-Admin"| G["Fallback to unprivileged ping.exe / TCP RTT\nUI shows 'REAL AGENT · ONLINE'\n+ neutral capability chip"]
    F -->|"Wi-Fi Drops Later"| H["3 missed heartbeats -> UI freezes last value\nShows 'OFFLINE · Last seen 35s ago'\nAgent buffers real outage in local SQLite"]
    H -->|"Wi-Fi Recovers"| I["Agent replays buffered batches idempotently\nOutage window appears in Local Monitor\nZero duplicate rows"]
```

### Key UX Checkpoints
- **One-Time Token Security**: Enrollment dialog forces the user to check *"I have copied this token securely"* before closing, reminding them it is hashed in PostgreSQL and never displayed again (`SEC-002`).
- **Real DNS Outage Diagnosis**: When the host's default DNS begins timing out while `1.1.1.1` reference DNS and `192.168.1.1` gateway remain healthy, the operator follows a 3-click trail: `Local Monitor` (sees `DNS TIMEOUT` red chip + healthy `1.9 ms` gateway) → `PhantomTrace` (confirms hop breakdown) → `PhantomAI` (`DNS_RESOLUTION_FAILURE`, `92%` deterministic confidence, grounded read-only verification steps).

---

## 3. Journey 3 — Interactive Topology Design & Cascading Fault Lab (`UC-003`, `UC-004`)

1. **Build or Clone**: User opens `PhantomSim`, loads `cascading-core-outage` or drags `endpoint`, `router`, `server`, and `dns_service` nodes onto the React Flow canvas and connects edges.
2. **Establish Baseline**: User clicks `Start` (seed `42`, `1x` or `2x` speed). Status bar shows `Baseline: 20/20 ticks (Ready for ML Detection)` so the user understands why a 20-tick healthy baseline matters.
3. **Inject Fault**: User selects `Core Router` (or `Edge -> WAN` link), opens the Fault Injection tab in the right inspector (or mobile bottom sheet), picks `LINK_CONGESTION` (`1.45x` load), and clicks `Inject Fault`.
4. **Observe Cascading Impact**: Affected edge turns amber/red with utilization `98.4%`, downstream workstation nodes display degraded RTT/loss badges, and the bottom/side Event Timeline logs `Tick 26 · Fault Injected: LINK_CONGESTION`.
5. **Blind RCA Verification**: User clicks `Investigate in PhantomAI`. PhantomAI (without accessing `fault_scenarios`) correlates both degraded endpoints via NetworkX to the shared core link and renders the 5-tier evidence workbench.

---

## 4. Journey 4 — Historical Incident Comparison & Report Export (`UC-007`, `UC-008`)

1. Operator navigates to `Diagnostic History`, filters by `Source: REAL AGENT` (or `SIMULATED`) and `Cause: LINK_CONGESTION`.
2. Checks selection boxes on two incidents from different timestamps and clicks `Compare Selected (2)` in the contextual table toolbar.
3. Side-by-side comparison panel highlights delta in peak latency, packet loss, duration, confidence score, and affected devices.
4. Clicks `Export Report` → previews structured report containing provenance header, executive summary, cited metric table, NetworkX impact summary, and remediation checklist → downloads `.md`, `.json`, or triggers clean print-to-PDF layout.

---

## 5. Journey 5 — Mobile Evaluator & On-the-Go Operator (`UC-010`, `360px` / `390px`)

1. Opens live `netphantom-web.embarko.app` on smartphone (`390×844`).
2. Taps **`Enter Demo Sandbox`** (full-width `48px` primary button).
3. Uses the `56px` Bottom Navigation bar to jump directly to **`PhantomSim`**.
4. Instead of pinching a cramped node graph, PhantomSim defaults on `< 768px` to the **Mobile Topology List View** (collapsible node/link status cards grouped by type, with an optional *"View Graph"* read-only zoom modal).
5. Taps a router/link row → **Bottom Sheet** slides up showing live metrics and 1-tap **Inject Fault** controls (`>= 44×44px` touch buttons).
6. Taps the floating/inline **`Anomaly Detected · Investigate`** banner → **`PhantomAI`** renders cleanly in single-column stacked evidence cards with a slide-up **Ask PhantomAI** conversational sheet.
