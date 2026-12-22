# NetPhantom — Phase 6 UI/UX Specification
## PhantomDetect, PhantomAI 5-Tier Workbench & Cross-Module Intelligence

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-09` |
| **Visual Identity** | `PHANTOM GLASS — ORBIT SPATIAL INTELLIGENCE` (Concept C Canonical) |
| **Existing Pages Extended** | `PhantomDetectPage.tsx`, `PhantomAIPage.tsx`, `DiagnosticHistoryPage.tsx`, `OverviewPage.tsx`, `DeviceCenterPage.tsx` |
| **Date** | 2026-12-22 |

---

## 1. Visual & Epistemic Design Guardrails

- **Preserve Approved Design System:** Retain Space Grotesk (headings), Inter (body), JetBrains Mono (metrics/telemetry), Emerald (`REAL_AGENT`), Violet (`SIMULATED_ENGINE`), Amber (`DEMO_SANDBOX` / `DETERMINISTIC_FALLBACK`), and disciplined 3-tier Phantom Glass materials.
- **Solid-Surface Readability Mandate (`UX-DEC-04`):** NEVER apply glass blur to telemetry tables, Recharts plot wells, form inputs, or **PhantomAI Tier 1 Observed Evidence tables** — keep evidence razor-sharp on solid dark surfaces.
- **No Generic AI Chat Aesthetic:** PhantomAI is an **evidence-first investigation workbench** (Linear/Datadog/Cloudflare caliber), not a full-screen chatbot. Scoped Q&A lives in a disciplined secondary panel anchored to the active incident's cited evidence.
- **Honest Data Only:** Zero fabricated anomalies, zero fake confidence percentages, and clear empty states when `N < 20` or no active anomalies exist.

---

## 2. Screen-by-Screen Architecture

### 2.1 PhantomDetect Workspace (`/detect` — `PhantomDetectPage.tsx`)
1. **Top Command & Scope Bar:** Provenance toggle (`ALL` / `REAL_AGENT` / `SIMULATED_ENGINE` — locked to `SIMULATED_ENGINE` in Demo Sandbox), session selector, sensitivity badge, and **"Run Detection Scan"** action (`POST /api/v1/diagnostics/detect`).
2. **KPI Metric Strip:** Open Anomalies, Critical/High count, Active Detector Method (`ISOLATION_FOREST` vs `ZSCORE_FALLBACK` / `RULE_THRESHOLD`), and Baseline Warm-up status (`N / 20`).
3. **Anomaly Timeline Chart (Recharts, Solid Plot Well):** Time-series scatter/bar severity timeline showing anomaly score `[0.0–1.0]` and baseline threshold band over the active session window.
4. **Filterable Anomaly Table (Solid Surface):** Columns: Provenance badge, Device, Anomaly Type, Method (`IF` / `Z-Score` / `Rule`), Severity, Score (`JetBrains Mono`), Top Feature σ Deviation, Status, and **"Investigate in PhantomAI"** action.
5. **Anomaly Detail Drawer:** Displays side-by-side `Observed vs. Baseline` snapshot table and horizontal feature-contribution σ bars explaining *why* the detector fired.

### 2.2 PhantomAI 5-Tier Investigation Workbench (`/ai` — `PhantomAIPage.tsx`)
Replaces the Phase 3 placeholder banner with live data from `GET /api/v1/diagnostics/incidents/{id}` while strictly preserving the locked **5-Tier Epistemic Separation (`ADR-018`)**:

- **Calm Mode Banner:** Shows `Gemini Flash Ready (<model>)` when configured or calm amber `Deterministic Mode · Offline Fallback Active` when `GEMINI_API_KEY` is unset.
- **Top Verdict + Confidence Grid (`8 + 4` on desktop, `glass-l2`):**
  - **Left (8 cols):** Incident title, `REAL_AGENT` / `SIMULATED_ENGINE` badge, workflow status controls (`OPEN` → `INVESTIGATING` → `RESOLVED` / `DISMISSED`), primary `RootCauseCategory` verdict, and **"Run Analysis"** / **"Generate Explanation"** actions.
  - **Right (4 cols):** Deterministic **Confidence Visualization** — overall percentage + 4 itemized progress bars (`Signal Strength 35%`, `Corroborating Checks 30%`, `Topology Consistency 20%`, `Sample Sufficiency 15%`).
- **Tier 1 — Observed Evidence Panel (Solid Surface — Zero Glass):** Tabular `diagnostic_evidence` rows (`metric_name`, `observed_value`, `baseline_value`, `deviation_sigma`, `weight`, `recorded_at`) with clickable evidence ID anchors.
- **Tier 2 — ML Anomaly & Blast-Radius Panel:** Linked `anomalies` cards + NetworkX `blast_radius` card (`suspected_root_entity`, affected node chips, hop path summary, and deep-link to highlight the root node in `PhantomSim` or `Device Center`).
- **Tier 3 — Deterministic Ranked Hypotheses:** Ranked list of top 3 `RootCauseCategory` hypotheses with scores, supporting evidence badges, counter-evidence notes, and `missing_telemetry_notes` when `UNDETERMINED_INSUFFICIENT_EVIDENCE`.
- **Tier 4 — Grounded Explanation (`GEMINI_GROUNDED` or `DETERMINISTIC_FALLBACK`):** Explicit provenance badge indicating generation mode, executive summary, technical explanation with clickable `[evidence]` citations, and caveats.
- **Tier 5 — Read-Only Troubleshooting Checklist + Scoped Q&A:** Numbered human verification commands (copyable, explicitly labeled read-only) plus a collapsible incident-scoped Q&A drawer (`POST /diagnostics/incidents/{id}/chat`) capped at 500 chars/turn.

### 2.3 Cross-Module Integration
- **Overview (`/overview`):** Live actor-scoped `active_incidents` counters in Zone A (`REAL_AGENT`) and Zone B (`SIMULATED_ENGINE`) linking directly to `/ai` with provenance pre-filtered.
- **Device Center (`/devices`):** Device rows display active anomaly severity badge (`CRITICAL`/`HIGH`/`MEDIUM`) with 1-click jump to `/detect?device_id=...`.
- **Diagnostic History (`/history`):** Searchable, paginated archive of `RESOLVED` / `DISMISSED` / historical incidents with provenance filter, root-cause category filter, confidence column, and 1-click inspection in `/ai`.

### 2.4 Responsive & Accessibility Requirements
- Full 6-viewport QA (`360×800`, `390×844`, `768×1024`, `1024×768`, `1440×900`, `1920×1080`) with `0px` horizontal overflow and `0` console errors.
- Mobile `<768px`: Stacked single-column cards + bottom-sheet detail drawer (zero WebGL canvas).
- WCAG 2.1 AA contrast, keyboard-navigable workflow buttons and evidence rows, ARIA meter semantics on confidence bars, and `prefers-reduced-motion` support.
