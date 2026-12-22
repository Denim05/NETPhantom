# NetPhantom — PhantomDetect Architecture
## Layer 1: Multi-Method Network Anomaly & Fault Detection Engine

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-03` |
| **Package** | `backend/app/ai_engine/detector.py` |
| **Schema Tables Used** | `network_metrics` (read), `anomalies` (write), `incidents` (correlated link) |
| **Date** | 2026-12-22 |

---

## 1. Feature Extraction & Telemetry Normalization

PhantomDetect extracts a unified **10-signal feature vector** per `(source_type, session_id, device_id)` from `network_metrics` (without importing Pandas):

| # | Feature | Source Column / JSONB | Real Agent | PhantomSim | Missing-Value Handling |
| :-: | :--- | :--- | :---: | :---: | :--- |
| 1 | `latency_avg_ms` | `network_metrics.latency_avg_ms` | Yes | Yes | Impute rolling median for IF; preserve `None` for rules |
| 2 | `jitter_ms` | `network_metrics.jitter_ms` | Yes | Yes | Impute rolling median |
| 3 | `packet_loss_pct` | `network_metrics.packet_loss_pct` | Yes | Yes | Impute `0.0` only if reachable; preserve `100.0` on down |
| 4 | `gateway_rtt_ms` | `network_metrics.gateway_rtt_ms` | Yes | Yes (gateway hop) | Impute rolling median |
| 5 | `gateway_loss_pct` | `network_metrics.gateway_loss_pct` | Yes | Yes | Impute `0.0` |
| 6 | `dns_rtt_ms` | `network_metrics.dns_rtt_ms` | Yes | Yes | Impute rolling median |
| 7 | `dns_failure_flag` | `dns_rcode != 'NOERROR'` (`0.0` / `1.0`) | Yes | Yes | `0.0` if `dns_rcode is None` |
| 8 | `throughput_or_util` | `raw_payload.link_utilization_pct` or `rx+tx kbps` | Yes (kbps) | Yes (`util %`) | Normalized per-device baseline |
| 9 | `cpu_pct` | `network_metrics.cpu_pct` | Yes | Optional | Ignored if always `None` for device |
| 10 | `memory_pct` | `network_metrics.memory_pct` | Yes | Optional | Ignored if always `None` for device |

**Strict Provenance Rule:** Feature windows are partitioned strictly by `(source_type, session_id, device_id)`. A simulated device's metrics can never influence a real host's baseline or vice versa.

---

## 2. Normal Behavior Baselines & Cold-Start Guard (`RSK-013`)

- **Rolling Healthy Window:** Up to the last `W = 120` samples for each `(session_id, device_id)`, excluding samples already flagged as `HIGH`/`CRITICAL` anomalies (prevents baseline poisoning during sustained outages).
- **Robust Location & Scale (Outlier-Resistant):**
  - Baseline center: `median(x)` (pure Python `statistics.median`).
  - Baseline spread: `MAD = median(|x_i - median(x)|)`, converted to robust standard deviation $\hat{\sigma} = \max(1.4826 \cdot \text{MAD},\; \epsilon_{\text{metric}})$, where $\epsilon_{\text{metric}}$ prevents divide-by-zero on flat simulated baselines (e.g., `1.0 ms` for latency, `0.5%` for packet loss, `2.0%` for CPU/memory).
- **Cold-Start Guard (`N < 20`):**
  - `IsolationForest` is **not** fitted when `N < 20`.
  - Only `RULE_THRESHOLD` (hard network failures) and `ZSCORE_FALLBACK` (when `N >= 8`) may fire, reducing early-session false positives.

---

## 3. Three-Tier Detection Methods (`DetectorMethod` Enum)

### Tier A — Deterministic Hard-Failure Rules (`RULE_THRESHOLD`, Continuous)
Fires immediately even at `N = 1` on unambiguous operational failures:
- `DNS_FAILURE_SIGNAL`: `dns_rcode in {'TIMEOUT', 'SERVFAIL', 'NXDOMAIN', 'REFUSED'}` OR `dns_rtt_ms >= 500 ms`.
- `TOTAL_CONNECTIVITY_LOSS`: `internet_reachable == False` OR `packet_loss_pct >= 50%`.
- `GATEWAY_UNREACHABLE`: `gateway_loss_pct >= 25%` OR (`gateway_rtt_ms is None` while local NIC is up).
- `SEVERE_LATENCY_SPIKE`: `latency_avg_ms >= 250 ms` (or `>= 5×` baseline median when `N >= 5`).
- `LINK_SATURATION`: `link_utilization_pct >= 88%` paired with rising latency/jitter.
- `HOST_RESOURCE_EXHAUSTION` (`REAL_AGENT`): `cpu_pct >= 95%` or `memory_pct >= 95%` sustained for `>= 3` consecutive samples.

### Tier B — Robust Statistical Detection (`ZSCORE_FALLBACK`, Continuous when `N >= 8`)
Computes per-feature robust z-score $z_j = (x_j - \text{median}_j) / \hat{\sigma}_j$ and fires when $|z_j|$ exceeds the session's `sensitivity_profile` threshold:
- `conservative`: `z >= 3.5σ`
- `balanced` *(default)*: `z >= 2.8σ`
- `sensitive`: `z >= 2.2σ`

Also detects **temporal persistence** (sustained shift over `>= 2` consecutive ticks/samples) vs. single-sample spikes to suppress transient jitter false positives.

### Tier C — Multivariate `IsolationForest` (`ISOLATION_FOREST`, On-Demand / Periodic when `N >= 20`)
- Lazy-imported via `importlib.import_module("sklearn.ensemble")` only when `N >= 20` and `scikit-learn` is installed; gracefully falls back to `ZSCORE_FALLBACK` if `sklearn` is absent.
- Hyperparameters bounded for 256 MiB RAM: `IsolationForest(n_estimators=64, max_samples=min(120, N), contamination=profile_contamination, random_state=42, n_jobs=1)`.
- Executed exclusively through `run_serialized_ml_training()` (`Semaphore(1)` + single-worker thread + `malloc_trim(0)`).
- **Model Lifecycle (Ephemeral Bounded LRU):** Models are **not** pickled to disk or PostgreSQL (avoids pickle RCE risks and bloat). Up to `MAX_CACHED_MODELS = 16` fitted models live in an in-memory LRU cache keyed by `(session_id, device_id)`, refitted at most once every `30` new healthy samples or evicted on session `STOP`/`RESET`/TTL (15 min).
- **Feature Attribution:** Every `ISOLATION_FOREST` anomaly computes per-feature robust $z_j$ contributions (`feature_contributions` JSONB) so operators see exact driving metrics.

---

## 4. Severity, Confidence, Deduplication & Incident Correlation

### Severity Mapping (`Severity` Enum)
- `CRITICAL`: Unreachable node/gateway, `packet_loss_pct >= 30%`, `dns_rcode in {TIMEOUT, SERVFAIL}`, or `anomaly_score >= 0.85` with multi-signal corroboration.
- `HIGH`: `packet_loss_pct >= 10%`, `latency_avg_ms` > `4σ` / `+100 ms`, `link_utilization_pct >= 88%`, or `anomaly_score >= 0.70`.
- `MEDIUM`: `2.8σ <= z < 4.0σ` sustained, `packet_loss_pct 5–10%`, or `0.55 <= anomaly_score < 0.70`.
- `LOW`: Single-metric mild deviation (`2.2σ–2.8σ` in `sensitive` mode) or host CPU/memory warning.

### False-Positive Controls & Deduplication
1. **Persistence Confirmation:** Non-critical statistical anomalies require `>= 2` consecutive anomalous samples before opening an `Anomaly` row (eliminates 1-tick random noise spikes).
2. **Deduplication Key:** `(session_id, device_id, anomaly_type)` with an active `OPEN`/`INVESTIGATING` row within a `60-second` (or `10-tick` simulated) cooldown window updates the existing anomaly's `observed_snapshot`, `anomaly_score`, and `severity` (monotonic escalation) instead of inserting duplicate rows.
3. **Auto-Recovery / Resolution Signal:** When a previously anomalous `(session_id, device_id, anomaly_type)` returns to normal for `>= 3` consecutive samples, it is marked eligible for auto-resolution (or updates incident recovery state) so resolved faults do not stay permanently stuck `OPEN`.

### Incident Correlation Window
- All `OPEN`/`INVESTIGATING` anomalies within the same `(source_type, session_id)` occurring within a `30-second` (or `5-tick`) correlation window are linked to a single active `Incident` (`anomalies.incident_id`), triggering Layer 2 + Layer 3 re-evaluation so multi-device cascading faults (e.g., core router outage affecting 6 endpoints) produce **1 correlated Incident** instead of 6 fragmented alerts.
