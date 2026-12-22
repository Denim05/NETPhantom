# NetPhantom — Phase 6 Product Requirements
## Phantom Intelligence: PhantomDetect, PhantomAI & Intelligence Integration

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-01` |
| **Phase** | Phase 6 — Phantom Intelligence |
| **Baseline Commit** | `ae8ba6e` (`main`, Phase 5 Closed) |
| **Status** | Planning & Architecture — Pending Human Approval |
| **Date** | 2026-12-22 |

---

## 1. Product Vision & Scope

Phase 6 transforms NetPhantom from a telemetry and simulation platform into an **evidence-based network intelligence and root-cause diagnostics platform** across both `REAL_AGENT` (Windows local monitoring agent) and `SIMULATED_ENGINE` (PhantomSim virtual networks).

Phase 6 delivers three tightly coordinated capabilities:
1. **PhantomDetect (Layer 1 — Anomaly Detection):** Detects abnormal network and host behavior using robust rolling statistics (`ZSCORE_FALLBACK`), deterministic hard-failure rules (`RULE_THRESHOLD`), and lazy-loaded `scikit-learn` `IsolationForest` (`ISOLATION_FOREST`) with feature attribution and false-positive controls.
2. **PhantomAI (Layers 2–4 — Explainable Root-Cause Analysis):** Correlates anomalies across NetworkX topology graphs (Layer 2), computes deterministic root causes and itemized confidence scores across 7 canonical categories (Layer 3), and produces evidence-grounded natural-language explanations via optional Google Gemini Flash with a 100% functional deterministic offline fallback (Layer 4).
3. **Intelligence Integration:** Connects telemetry ingestion, topology, PhantomDetect, PhantomAI, Overview, Device Center, and Diagnostic History under strict provenance isolation and actor scoping.

---

## 2. Core Product Principles

- **Epistemic Honesty:** Never claim a root cause when evidence is insufficient; explicitly return `UNDETERMINED_INSUFFICIENT_EVIDENCE` with listed missing telemetry.
- **Deterministic Authority:** Python rules, statistical math, and NetworkX graph topology own anomaly scores, root-cause classification, and confidence percentages. Gemini **only** explains validated `DiagnosticEvidenceBundle` facts.
- **Zero Ground-Truth Cheating (ADR-012):** Detection and diagnosis operate strictly blind on observable telemetry and static topology; hidden simulation `fault_scenarios` are never read.
- **Strict Provenance Isolation:** Simulated faults are never presented as real-world security/network incidents; real anomalies are never fabricated from simulation data.
- **Read-Only Guidance:** No autonomous network reconfiguration, firewall mutation, or unrestricted tool execution. All recommendations are human-executed verification steps.

---

## 3. Functional Requirements

### 3.1 PhantomDetect (`P6-DET-*`)
- **`P6-DET-01` Feature Extraction:** Extract bounded numeric and categorical diagnostic features from `network_metrics` (`latency_avg_ms`, `jitter_ms`, `packet_loss_pct`, `gateway_rtt_ms`, `gateway_loss_pct`, `dns_rtt_ms`, `dns_rcode`, `throughput_rx_kbps`, `throughput_tx_kbps`, `cpu_pct`, `memory_pct`, `internet_reachable`, link utilization).
- **`P6-DET-02` Isolated Per-Entity Baselines:** Maintain rolling baselines per `(source_type, session_id, device_id)` so real and simulated distributions never mix.
- **`P6-DET-03` Cold-Start Guard:** When baseline samples `N < 20`, disable `IsolationForest` fitting and rely solely on `RULE_THRESHOLD` / `ZSCORE_FALLBACK` for unambiguous failures (e.g., `packet_loss_pct >= 20%`, `dns_rcode != NOERROR`, `internet_reachable == False`).
- **`P6-DET-04` Multivariate ML Detection:** When `N >= 20` and `scikit-learn` is available, run lazy-loaded `IsolationForest` serialized via `Semaphore(1)` under the configured `sensitivity_profile` (`conservative`, `balanced`, `sensitive`).
- **`P6-DET-05` Feature Attribution:** Attach per-feature robust z-scores (`(observed - median) / (1.4826 * MAD + eps)`) and `baseline_snapshot` / `observed_snapshot` to every persisted `Anomaly`.
- **`P6-DET-06` Deduplication & Persistence Cooldown:** Suppress duplicate alerts for the same `(session_id, device_id, anomaly_type)` within a rolling cooldown window while updating severity/evidence if degradation worsens.
- **`P6-DET-07` Incident Correlation:** Group co-occurring anomalies within a session's correlation window into a single `Incident` rather than flooding operators with disconnected per-metric alerts.

### 3.2 PhantomAI (`P6-AI-*`)
- **`P6-AI-01` Topology & Blast-Radius Correlation:** Compute upstream shared choke points and downstream `blast_radius` using NetworkX over static `simulation_nodes`/`simulation_links` (for `SIMULATED_ENGINE`) or the canonical 4-hop host chain `Local NIC -> Gateway -> [DNS | WAN] -> Target` (for `REAL_AGENT`).
- **`P6-AI-02` 7-Class Deterministic RCA:** Score all 7 `RootCauseCategory` hypotheses (`DNS_RESOLUTION_FAILURE`, `LOCAL_GATEWAY_FAILURE`, `UPSTREAM_WAN_OUTAGE`, `LINK_CONGESTION`, `PACKET_LOSS_DEGRADATION`, `TARGET_SERVICE_FAILURE`, `UNDETERMINED_INSUFFICIENT_EVIDENCE`).
- **`P6-AI-03` Itemized Confidence Score:** Compute deterministic confidence `[0.000, 1.000]` from `signal_strength (0.35)`, `corroborating_checks (0.30)`, `topology_consistency (0.20)`, and `sample_sufficiency (0.15)` and persist `confidence_breakdown`.
- **`P6-AI-04` Cited Diagnostic Evidence:** Persist atomic `DiagnosticEvidence` rows referencing `metric_id`, `observed_value`, `baseline_value`, `deviation_sigma`, and `weight`.
- **`P6-AI-05` Optional Gemini Grounded Synthesis:** When `GEMINI_API_KEY` is configured, invoke `LazyGeminiClientProvider` with structured Pydantic `GeminiExplanationOutput` validation, 15s timeout, max 1 transient retry, and root-cause consistency verification.
- **`P6-AI-06` Deterministic Offline Fallback:** Whenever Gemini is unconfigured, rate-limited, timed out, or fails validation, seamlessly generate a complete, evidence-cited `AIExplanation` with `generation_mode = DETERMINISTIC_FALLBACK`.
- **`P6-AI-07` Evidence-Scoped Q&A:** Support incident-scoped follow-up questions persisted in `chat_messages`, bounded to `<= 12,000` chars of evidence context and last 6 turns, with deterministic offline retrieval fallback.

### 3.3 Operational Integration & Lifecycle (`P6-INT-*`)
- **`P6-INT-01` Workflow Transitions:** Support operator/admin incident lifecycle transitions (`OPEN -> INVESTIGATING -> RESOLVED | DISMISSED`) with `resolved_at` timestamps and audit logging; Demo Sandbox users may inspect and run diagnostics on demo sessions but cannot mutate operator/real incidents.
- **`P6-INT-02` Cross-Module Visibility:** Surface real vs. simulated incident counts in Overview, device anomaly badges in Device Center, active anomalies in PhantomDetect, 5-tier investigation in PhantomAI, and searchable historical incidents in Diagnostic History.
- **`P6-INT-03` Realtime Polling Events:** Emit blind `anomaly.detected`, `incident.opened`, `incident.updated`, and `diagnosis.completed` events on `RealtimeEventBus` for Embarko-compatible HTTP polling.

---

## 4. Explicit Non-Goals (Out of Scope for Phase 6)

- Autonomous remediation, SSH/SNMP writes, firewall changes, or OS network mutations.
- Deep packet inspection (`Scapy` / `tshark` — deferred P2 stretch `DEC-005`).
- Multi-incident percentile analytics / PDF report exports (Phase 7 — Analytics & Reports).
- Additional infrastructure (Redis, Kafka, Celery, vector databases, or separate ML microservices).
- PostgreSQL schema migrations unless a concrete gap is formally approved separately.
