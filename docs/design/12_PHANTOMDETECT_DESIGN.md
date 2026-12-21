# NetPhantom — PhantomDetect Design Specification (Module 6)

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-DES-12` |
| **Phase** | Phase 2 — UI/UX Design & Design System |
| **Module / Route** | Module 6 — PhantomDetect (`/detect`) |
| **Version** | `1.0.0` |
| **Status** | Draft — Pending Stakeholder Review |
| **Date** | `2026-12-21` |
| **Traceability** | `FR-020`–`FR-022`, `AI-002`, `AI-013`, `RSK-013` |

---

## 1. User Objective

Give operators and evaluators full visibility into automated anomaly detection powered by **Scikit-learn Isolation Forest** and rolling statistical baselines—showing *which* devices deviated, *how strongly* each metric shifted from baseline ($\sigma$), whether a detector is still warming up (`N < 20`), and providing a frictionless 1-click transition to root-cause investigation in **PhantomAI**.

---

## 2. Page Hierarchy & Low-Fidelity Wireframe

```text
+------------------------------------------------------------------------------------+
| PAGE HEADER                                                                        |
| H1: PhantomDetect   [Env: Split | Real | Sim]  [Sensitivity: Balanced v (Op/Sim)]  |
| Subtitle: Unsupervised Isolation Forest + rolling baseline anomaly queue           |
+------------------------------------------------------------------------------------+
| ANOMALY OVERVIEW KPI STRIP (4 Columns, 1px Vertical Hairlines)                     |
| Open Anomalies: 3 | Critical/High: 2 | Detector: Isolation Forest | Warmup: Ready  |
+------------------------------------------------------------------------------------+
| [CONDITIONAL COLD-START BANNER — Shown only when active entity N < 20 samples]     |
| "Baseline Warming Up (14/20 cycles) · Isolation Forest activates at 20 samples;    |
|  hard-failure safety thresholds active in the meantime."                           |
+------------------------------------------------------------------------------------+
| FILTER BAR                                                                         |
| [ Search device, anomaly type... ] [Source v] [Severity v] [Status: Open v]        |
+------------------------------------------------------------------------------------+
| MASTER-DETAIL WORKSPACE (7 + 5 Columns Desktop; Drawer/Bottom Sheet on < 1024px)   |
| +-------------------------------------------+ +----------------------------------+ |
| | ANOMALY FEED TABLE (7 cols)               | | ANOMALY EXPLAINABILITY PANEL (5c)| |
| | Sev | Src | Entity | Type | Score | Time  | | Selected: LATENCY_AND_LOSS_SURGE | |
| |-------------------------------------------| | [SIMULATED] [HIGH] Score: 0.89   | |
| | HIGH| SIM | EP-1   | Lat+L| 0.89  | 14s   | | Method: Isolation Forest         | |
| | HIGH| SIM | EP-2   | Lat+L| 0.86  | 14s   | |----------------------------------| |
| | MED | REAL| Laptop | DNS  | 0.74  | 18m   | | METRIC DEVIATION BREAKDOWN       | |
| |                                           | | Latency:   196 ms vs 14 ms (+6.4σ)| |
| |                                           | | [========|===================]   | |
| |                                           | | Pkt Loss:  12.0% vs 0.0%  (+5.1σ)| |
| |                                           | | [========|===============]       | |
| |                                           | | Link Util: 98.4% vs 41.2% (+4.8σ)| |
| |                                           | |----------------------------------| |
| |                                           | | HISTORICAL BASELINE COMPARISON   | |
| |                                           | | [Recharts 160px: Observed vs     | |
| |                                           | |  Baseline Mean ± 2σ Band]        | |
| |                                           | |----------------------------------| |
| |                                           | | Status: [Open | Inv | Res | Dis] | |
| |                                           | | [Investigate with PhantomAI ->]  | |
| +-------------------------------------------+ +----------------------------------+ |
+------------------------------------------------------------------------------------+
```

---

## 3. High-Fidelity Visual & Functional Details

- **Master-Detail Split Ergonomics**: Instead of forcing page reloads to inspect each anomaly, desktop (`>= 1024px`) renders a crisp `7 + 5` split pane (inspired by Linear/Datadog issue triage) where clicking any row immediately updates the **Explainability Panel** on the right.
- **ML Attribution Clarity (`FR-021`, `AI-002`)**:
  - Explicitly labels `Detector Method`: `ISOLATION_FOREST` (Cyan ML badge), `ZSCORE_FALLBACK`, or `RULE_THRESHOLD` — never pretending a threshold alert was ML.
  - Displays normalized **ML Anomaly Score (`0.00–1.00`)** AND **Feature Contribution Horizontal Bars**: each contributing metric shows `Observed Value` (`JetBrains Mono` bold), `Rolling Baseline Mean ± Std`, and `+N.Nσ` deviation badge.
- **Historical Baseline Band Chart (`160px` Recharts)**: Plots the last 30–60 samples of the top deviating metric against a subtle shaded normal baseline corridor (`mean ± 2σ`, `#1E2A42`) with vertical marker pinpointing exact detection time.
- **Sensitivity Profile Control (`FR-022`)**: Segmented or dropdown selector (`Conservative 3.5σ` | `Balanced 2.8σ` | `Sensitive 2.2σ`) clearly explaining its threshold effect via tooltip; read-only or session-scoped in Demo Sandbox.
- **Workflow Lifecycle Transitions**: Operators can transition anomaly status (`OPEN` → `INVESTIGATING` → `RESOLVED` / `DISMISSED`) cleanly inline; anomalies correlated into a shared parent incident show a direct `Linked Incident: INC-8421` chip.

---

## 4. Component Inventory

- Anomaly Overview 4-Metric Strip + Conditional Cold-Start Progress Banner (`N / 20`)
- Multi-Facet Filter Bar (`Source`, `Severity`, `Status`, Search)
- Selectable Anomaly Queue Table + Pagination
- Right Explainability Inspector: Feature Deviation Bar List, Supporting Evidence Mini-Table, Recharts Baseline Corridor Plot, Status Transition Control, Primary `Investigate with PhantomAI` CTA

---

## 5. Primary & Secondary Actions

- **Primary Action**: `Investigate with PhantomAI →` (triggers or opens correlated Layer 1–4 diagnosis in Module 7).
- **Secondary Actions**: Update anomaly status (`Investigating` / `Resolved` / `Dismissed`), adjust sensitivity preset, inspect affected device in `Device Center` or `PhantomTrace`.

---

## 6. Interaction Behavior

- Keyboard `J`/`K` or Up/Down arrows move selection smoothly across the anomaly queue and update the right explainability panel (Linear/GitHub ergonomics).
- New real-time `anomaly.detected` events prepend a subtle clickable pill at the top of the table (`2 new anomalies detected — Click to load`) rather than jumping rows underneath the user's cursor mid-reading.

---

## 7. Required UI States

| State | Exact Behavior |
| :--- | :--- |
| **Loading State** | KPI strip skeleton + 6-row table skeleton + right explainability bar/chart skeleton. |
| **Empty State (Healthy Zero)** | Calm Emerald `CheckCircle2` empty state: `"No anomalies detected in the selected window · All monitored metrics are tracking within rolling baselines."` with link to `PhantomSim` to test fault detection. |
| **Cold-Start State (`N < 20`, `AI-013`)** | Explicit progress bar (`Baseline Warming Up · 12 / 20 healthy cycles`) explaining that Isolation Forest automatically engages once 20 samples are collected. |
| **Offline State (Real Filter Active, Agent Offline)** | Displays historical real anomalies clearly marked `Historical · Agent currently offline` without generating new synthetic anomalies. |
| **Error State** | Error card with `request_id` and `Retry`. |

---

## 8. Responsive Behavior

- **`1280px–1920px`**: `7 + 5` Master-Detail split pane.
- **`1024px–1279px`**: `6 + 6` split pane.
- **`768px–1023px` (Tablet)**: Full-width Anomaly Table; tapping a row opens the Explainability Panel as a `480px` slide-over right drawer.
- **`360px–767px` (Mobile)**: Stacked Anomaly Cards (Row 1: `Severity + Provenance + Score`; Row 2: `Entity + Anomaly Type`; Row 3: `Top deviating metric + Time`); tapping opens an `85vh` Bottom Sheet with the deviation bars, `160px` baseline chart, and full-width `Investigate with PhantomAI` button (`44px`).
