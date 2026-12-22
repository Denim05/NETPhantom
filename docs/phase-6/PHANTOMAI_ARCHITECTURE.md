# NetPhantom — PhantomAI Architecture
## Layers 2–4: Topology Correlation, Deterministic RCA & Grounded Gemini Synthesis

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-04` |
| **Packages** | `correlator.py`, `rca_engine.py`, `gemini_adapter.py`, `fallback.py` (`backend/app/ai_engine/`) |
| **Schema Tables Used** | `incidents`, `diagnostic_evidence`, `ai_explanations`, `chat_messages` |
| **Date** | 2026-12-22 |

---

## 1. Core Design Principle: Deterministic Truth, AI Explanation

PhantomAI enforces a strict four-layer epistemic hierarchy (matching `NP-ARCH-09` and `ADR-018`):
- **Layer 2 (NetworkX Correlator)** determines **where** the failure originates in the topology and its **blast radius**.
- **Layer 3 (Deterministic RCA Engine)** determines **what** the root cause is (from 7 canonical `RootCauseCategory` classes), **how confident** the system is (`0.000–1.000` with 4 itemized sub-factors), and **which evidence rows** prove it.
- **Layer 4 (Gemini Flash Adapter / Deterministic Fallback)** translates the locked `DiagnosticEvidenceBundle` into clear, human-readable explanations and read-only troubleshooting steps. **Gemini can never override Layer 3's root cause, alter confidence scores, or invent metrics.**

---

## 2. Layer 2 — NetworkX Dependency & Blast-Radius Correlator (`correlator.py`)

### A. Simulated Topologies (`SIMULATED_ENGINE`)
1. Builds an undirected `networkx.Graph` strictly from static `simulation_nodes` and `simulation_links` (**zero access to `fault_scenarios`** — ADR-012).
2. Identifies the set of anomalous devices $A$ and healthy devices $H$ in the correlation window.
3. For each anomalous endpoint $e \in A$, computes shortest paths to its configured `dns_node_key` and `target_server_keys`.
4. Computes **Upstream Shared Centrality** for every candidate node $v$ and link $\ell$:
   $$\text{Score}(v) = \frac{|\{\text{anomalous flows traversing } v\}|}{\max(1, |F_{\text{anom}}|)} - 0.5 \cdot \frac{|\{\text{healthy flows traversing } v\}|}{\max(1, |F_{\text{healthy}}|)}$$
5. Selects the highest-scoring shared choke point as `suspected_root_entity` and computes `blast_radius`:
   - `suspected_root_entity`: node key or link key.
   - `affected_node_keys`: sorted list of downstream/impacted node keys.
   - `affected_link_ids`: sorted list of impacted link keys.
   - `path_summary`: concise hop chains (e.g., `ws-01 -> sw-access -> rtr-core -> srv-app`).
   - `topology_consistency`: fraction of anomalous devices explained by `suspected_root_entity` (`[0.0, 1.0]`).

### B. Real Local Host (`REAL_AGENT`)
Builds a deterministic 4-hop diagnostic dependency chain per host:
`Local NIC -> Default Gateway -> [System DNS Resolver | Upstream WAN] -> External Target`
- Gateway down/high loss → isolates `Default Gateway` (affects both DNS & WAN).
- Gateway healthy + direct external IP reachable + DNS failing/slow → isolates `System DNS Resolver`.
- Gateway healthy + all external targets failing → isolates `Upstream WAN`.
- Gateway healthy + DNS healthy + single target failing → isolates `External Target`.

---

## 3. Layer 3 — Deterministic Root-Cause Engine (`rca_engine.py`)

### 7 Canonical Root-Cause Categories (`RootCauseCategory` Enum)
Every correlated incident is scored across all 7 categories, producing a ranked `hypotheses` list (top 3 stored in `incidents.hypotheses`):

1. **`DNS_RESOLUTION_FAILURE`** — Non-`NOERROR` RCODE (`TIMEOUT`/`SERVFAIL`/`NXDOMAIN`) or `dns_rtt_ms` spike (`>3σ` / `>300 ms`) while gateway RTT/loss remain healthy.
2. **`LOCAL_GATEWAY_FAILURE`** — `gateway_loss_pct >= 10%` or `gateway_rtt_ms` spike (`>3σ` / `>50 ms`) affecting both DNS and WAN downstream hops simultaneously.
3. **`UPSTREAM_WAN_OUTAGE`** — `internet_reachable == False` or `100%` loss across multiple external targets / shared core WAN node down while local gateway remains healthy (`<5%` loss).
4. **`LINK_CONGESTION`** — High `link_utilization_pct >= 85%` (or sustained throughput saturation) co-occurring with elevated queueing latency, jitter, and tail packet loss.
5. **`PACKET_LOSS_DEGRADATION`** — Sustained `packet_loss_pct >= 5%` with `link_utilization_pct < 75%` and healthy gateway/DNS (distinguishes non-congested link loss from congestion).
6. **`TARGET_SERVICE_FAILURE`** — Single destination server unreachable / high RTT while gateway, DNS, and peer targets remain healthy.
7. **`UNDETERMINED_INSUFFICIENT_EVIDENCE`** — Selected automatically whenever the top hypothesis score `< 0.45`, runner-up margin `< 0.08` (ambiguous competing causes), or baseline samples `N < 5`. Populates `missing_telemetry_notes` explicitly telling the operator what additional measurement is needed.

### Itemized Evidence-Confidence Score (`incidents.confidence_score` & `confidence_breakdown`, `ADR-031`)
> **Important Epistemic Disclosure (`ADR-031`):** This composite `[0.000, 1.000]` value is an **evidence-strength composite score**, **NOT** a calibrated statistical probability of correctness, until empirical reliability calibration (ECE / Brier score) is completed and verified in Milestones 6.2 and 6.5. Both API documentation and UI tooltips must present it strictly as an evidence-strength score.

$$\text{EvidenceConfidence} = \text{clip}\!\Big(0.35 \cdot S_{\text{signal}} + 0.30 \cdot S_{\text{corrob}} + 0.20 \cdot S_{\text{topo}} + 0.15 \cdot S_{\text{samples}},\; 0.0,\; 1.0\Big)$$
- `signal_strength` (`0.35`): Normalized margin of primary hypothesis score over noise floor and runner-up hypothesis.
- `corroborating_checks` (`0.30`): Fraction of expected corroborating signals confirmed (e.g., gateway healthy + DNS failing).
- `topology_consistency` (`0.20`): Layer 2 NetworkX blast-radius alignment score.
- `sample_sufficiency` (`0.15`): $\min(1.0, N_{\text{baseline}} / 20) \times \min(1.0, N_{\text{anomalous}} / 3)$.

### Evidence Aggregation (`diagnostic_evidence`)
Every signal contributing to the top hypotheses is emitted as a typed `EvidenceItem` with `metric_id`, `evidence_type`, `metric_name`, `observed_value`, `baseline_value`, `deviation_sigma`, `weight`, `summary_text`, and `recorded_at`, then sealed into a SHA-256 `evidence_bundle_hash` for Layer 4 caching and tamper detection.

---

## 4. Layer 4 — Grounded Gemini Flash Adapter & Deterministic Fallback

### Optional Gemini Flash Integration (`gemini_adapter.py`)
- Uses existing `LazyGeminiClientProvider` (`backend/app/ai_engine/runtime.py`) — `google-genai` SDK is never imported when `GEMINI_API_KEY` is unset.
- **Caching:** Before calling Gemini, checks `ai_explanations` for an existing record with the same `(incident_id, explanation_type, evidence_bundle_hash)`. Identical evidence bundles return cached results in `< 5 ms`.
- **Timeout & Retry:** Hard `15.0s` timeout via `execute_bounded()` (`max_concurrent=2`), max `1` retry on transient HTTP `503`/`429` with 1s jittered backoff.
- **Structured Output & Hallucination Guard:**
  - Requests JSON matching `GeminiExplanationOutput` (`executive_summary`, `technical_explanation`, `cited_evidence_ids`, `troubleshooting_steps`, `limitations_and_caveats`).
  - Validates strictly with Pydantic v2 (`extra="forbid"`).
  - Verifies every UUID in `cited_evidence_ids` exists inside `DiagnosticEvidenceBundle.evidence`.
  - Verifies output does not contradict Layer 3's `primary_root_cause` or claim autonomous remediation.
  - On **any** validation failure, timeout, or SDK error → transparently falls back to `fallback.py` (`generation_mode = DETERMINISTIC_FALLBACK`).

### Deterministic Offline Fallback (`fallback.py`)
- 100% self-contained pure-Python formatter using curated templates per `RootCauseCategory`.
- Renders exact observed vs. baseline metrics, blast-radius summary, itemized confidence breakdown, evidence citations (`cited_evidence_ids`), and read-only OS/network troubleshooting commands (e.g., `nslookup`, `tracert`, `ping -n 10 <gateway>`).
- Powers both `POST /diagnostics/incidents/{id}/explain` and `POST /diagnostics/chat` (keyword + evidence retrieval Q&A) with zero external network calls.
