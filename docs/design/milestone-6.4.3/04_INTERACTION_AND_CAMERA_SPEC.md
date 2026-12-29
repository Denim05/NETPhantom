# NetPhantom — Milestone 6.4.3: PhantomDetect Signal Telemetry Chamber
## 04 — Interaction, Camera Control & Investigation Workflow Specification

- **Document ID:** `NP-M643-04`
- **Status:** `PLANNING APPROVED WITH FINAL CORRECTIONS APPLIED — AWAITING EXPLICIT IMPLEMENTATION AUTHORIZATION`
- **Core Principles:** Non-duplicate keyboard shortcuts, strict input/modal focus exclusion, zero camera hijacking during polling updates, 1-frame snap under `prefers-reduced-motion`, and seamless 3D ↔ DOM ↔ PhantomAI forensic continuity.

---

## 1. Camera Presets & Spatial Framing (`CAM-01` – `CAM-05`)

| Code | Preset ID | Shortcut | Desktop Position `[x, y, z]` | Target `[x, y, z]` | Mobile Override | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`CAM-01`** | `chamber` | **`1`** | `[0.0, 8.8, 12.2]` | `[0.0, 0.2, -0.4]` | Active hemisphere offset `[±2.4, 7.6, 9.4]` → `[±2.1, 0.2, 0.0]` | Default Signal Telemetry Chamber overview showing full Polar Well, Meridian divider, and rear Signal-Field Ribbon. |
| **`CAM-02`** | `critical_core` | **`2`** | `[0.0, 4.6, 5.4]` | `[0.0, 0.55, 0.0]` | `[±1.6, 4.2, 5.0]` → `[±1.1, 0.5, 0.0]` | High-urgency forensic close-up on Core (`CRITICAL`) & Inner (`HIGH`) severity horizons and anomaly pillars. |
| **`CAM-03`** | `signal_ribbon` | **`3`** | `[0.0, 5.8, -1.6]` | `[0.0, 0.7, 5.8]` | `[±2.6, 5.2, -0.6]` → `[±2.4, 0.6, 5.6]` | Oblique longitudinal sweep across the 3D Telemetry Signal-Field Waveform Ribbon and anomaly `detected_at` needles. |
| **`CAM-04`** | `tier_core` | **`4`** | `[0.0, 3.2, -1.2]` | `[0.0, 1.0, -5.4]` | `[0.0, 3.0, -1.4]` → `[0.0, 1.0, -5.4]` | Focused inspection of the North 3-Tier Detection Monument (`RULE_THRESHOLD`, `ZSCORE_FALLBACK`, `ISOLATION_FOREST`). |
| **`CAM-05`** | `entity_focus` | *(auto on explicit Focus)* | `[ex + dx, ey + 2.6, ez + 3.8]` | `[ex, ey + 0.6, ez]` | `[ex + dx*0.8, ey + 2.4, ez + 3.4]` | Dynamic close-up on a selected anomaly pillar or device node; clamps cleanly within OrbitControls bounds (`minDistance=2.8`, `maxDistance=22.0`). |

### Non-Duplicate `1`–`4` vs. `R` Reset Contract
- Keys `1`, `2`, `3`, `4` select `CAM-01` through `CAM-04` respectively and update `aria-pressed="true"` on the active preset button.
- Key **`R`** (and the explicit `Reset` button in the Top Command Bar) increments `cameraResetNonce` to re-frame the **currently active preset's** canonical camera pose without switching back to `CAM-01` (identical to Milestone 6.4.2's verified behavior: pressing `2` then `R` keeps `CAM-02` `aria-pressed="true"` while re-centering `CAM-02` after manual orbit).
- Manual user mouse/touch orbit (`OrbitControls.onStart`) immediately cancels any in-progress damped camera transition so the user always retains control.

---

## 2. Complete Keyboard Shortcut & Focus-Exclusion Table

Every single-key shortcut passes through `isEditableOrModalFocus(event)`:
- **Ignored when:** `event.ctrlKey || event.metaKey || event.altKey`, OR `event.target` is inside `<input>`, `<textarea>`, `<select>`, `[contenteditable="true"]`, OR `hasOpenModalDialog()` is true (`[role="dialog"][aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"]`).
- **Exception:** `Escape` always works to close the contextual `GlassInspector` (or collapse an `expanded` mobile `SpatialBottomSheet` back to `half`).

| Key | Action | Scope & Guard |
| :--- | :--- | :--- |
| `1` – `4` | Switch camera preset (`CAM-01`..`CAM-04`) | Suppressed in inputs, modifiers, and modal dialogs |
| `R` | Reset framing of the **currently active** camera preset | Suppressed in inputs, modifiers, and modal dialogs |
| `[` / `]` | Cycle previous / next anomaly across the loaded ledger page & focus in 3D | Suppressed in inputs, modifiers, and modal dialogs |
| `I` | Toggle contextual Forensic `GlassInspector` (opens selected or top active anomaly) | Suppressed in inputs, modifiers, and modal dialogs |
| `D` | Cycle Lower Analytical Dock height (`expanded` → `compact` → `collapsed`) | Desktop/Tablet only; suppressed in inputs/modals |
| `Escape` | Close Forensic Inspector (`selection -> none`), or collapse expanded mobile bottom sheet | Always active (standard modal/drawer dismissal) |
| `Tab` / `Shift+Tab` | Standard DOM focus traversal across Top Bar, FilterBar, Inspector, and Analytical Dock | 3D `<canvas aria-hidden="true">` never traps keyboard focus |
| `Enter` / `Space` | Activate focused Anomaly Ledger row, Device cluster item, or CSS 3D fallback pillar | Standard semantic `<button>` / interactive row activation |

---

## 3. Core Operator Investigation Workflows

```mermaid
sequenceDiagram
    actor Operator
    participant Chamber as AnomalySignalScene (3D)
    participant HUD as DetectSpatialHud (Plane 2/3)
    participant API as FastAPI /api/v1/diagnostics/*
    participant AI as PhantomAI (/ai)

    Operator->>Chamber: Clicks CRITICAL pillar (or Ledger row / presses ])
    Chamber->>HUD: onSelect({ kind: "anomaly", anomalyId, deviceId, source })
    HUD->>Chamber: Frame CAM-05 on pillar + render Correlation Arc (if incident_id != null)
    HUD->>API: GET /api/v1/diagnostics/anomalies/{anomalyId} (On-Demand Only)
    API-->>HUD: AnomalyDetailResponse (observed, baseline, feature_contributions sigma)
    HUD->>Operator: Opens Forensic GlassInspector (Tier 1 Observed vs MAD Baseline + sigma bars)
    alt Anomaly already linked to Incident (incident_id != null)
        Operator->>HUD: Clicks "Load Correlated Evidence" (Optional preview)
        HUD->>API: GET /api/v1/diagnostics/incidents/{incident_id}
        API-->>HUD: IncidentDetailResponse (evidence[], blast_radius, ADR-031 uncalibrated score)
        Operator->>HUD: Clicks "Investigate in PhantomAI"
        HUD->>AI: navigate("/ai?incident=" + incident_id)
    else Anomaly not yet correlated (incident_id == null)
        Operator->>HUD: Clicks "Correlate & Investigate"
        HUD->>API: POST /api/v1/diagnostics/analyze { session_id, run_detection_first: false }
        API-->>HUD: AnalyzeRunResponse { incident }
        HUD->>AI: Invalidate ["diagnostics"] + navigate("/ai?incident=" + incident.id)
    end
```

### 3.1 Anomaly Inspection & Evidence-to-Node Navigation
1. **3D Pillar → Inspector → Ledger Sync:** Clicking any `InstancedAnomalyPillars` instance (or `DiagnosticSignalOverlay` beacon) selects `{ kind: "anomaly", anomalyId, deviceId, source }`, highlights the matching row in the Plane 3 Anomaly Ledger (scrolling into view smoothly unless reduced motion is active), opens the Forensic `GlassInspector`, and fires a single on-demand `GET /api/v1/diagnostics/anomalies/{anomalyId}` request.
2. **Evidence-to-Node Navigation:** Inside the Forensic `GlassInspector`:
   - Clicking **"Focus Device in 3D"** transitions `cameraPreset` to `CAM-05` centered directly on the affected hardware appliance and highlights its static neighbor conduits (`SIMULATED_ENGINE`) or 4-hop local chain (`REAL_AGENT`).
   - Clicking **"Filter Ledger by This Device"** applies `device_id` server-side filtering (`GET /api/v1/diagnostics/anomalies?device_id=...`) so the operator isolates the full anomaly history of that single node.
   - Clicking any **Feature Contribution Bar** (e.g., `dns_rtt_ms: +6.4σ`) switches the Lower Dock to **Tab 2: Signal History & Baseline** (when expanded/visible) and highlights that metric's historical series alongside the anomaly's vertical `detected_at` reference marker!
   - Clicking a **Co-Incident Peer Chip** (when an incident links multiple anomalies) shifts focus directly to the peer anomaly pillar along the 3D Correlation Arc.
3. **Manual Detection Scan (`POST /api/v1/diagnostics/detect`):**
   - **Permitted for Operators, Admins, AND Demo Sandbox viewers** strictly against their own validated, accessible session matching the active provenance scope (see Document `05` §4 Session-Selection Contract).
   - **Explicit User Action Only:** Never triggered automatically on page mount, filter changes, or polling ticks.
   - Invokes `api.runDetection({ session_id, enable_ml: true, lookback_samples: 60 })` only after client-side provenance and ownership pre-validation passes (`source_type` agreement, plus `is_demo_sandbox === true` in Demo Sandbox).
   - Displays inline progress state (`isPending` spinner + button disabled to prevent double-submit), renders an honest scan receipt summarizing `{ samples_evaluated, anomalies_created, anomalies_updated, anomalies_resolved, detector_methods_used, sklearn_available, elapsed_ms }`, and invalidates `["diagnostics"]`.
   - Disabled with an explicit status tooltip when no valid accessible session exists (e.g., no active Demo simulation or no `REAL_AGENT` telemetry session); handles `401`, `403`, `404`, `429` (`30/60s` backend compute rate limit), and `5xx` errors cleanly without crashing or corrupting the chamber.

### 3.2 Filtering, Sorting & Pagination Semantics
- **Server-Side Filters (reset `page` to `1` and re-query `GET /api/v1/diagnostics/anomalies`):**
  - `source_type` (`ALL` / `REAL_AGENT` / `SIMULATED_ENGINE`; locked to `SIMULATED_ENGINE` in Demo Sandbox).
  - `severity` (`ALL` / `CRITICAL` / `HIGH` / `MEDIUM` / `LOW`).
  - `status` (`ALL` / `OPEN` / `INVESTIGATING` / `RESOLVED` / `DISMISSED`).
  - `detector_method` (`ALL` / `RULE_THRESHOLD` / `ZSCORE_FALLBACK` / `ISOLATION_FOREST`) — **newly surfaced from committed backend API!**
  - Optional chip filters: `device_id` (set via "Filter by Device") and `session_id` (deep-linkable via URL query `?session=...&device=...&anomaly=...`).
- **Server-Side Pagination:** Preserves `Pagination` (`page`, `pageSize` ∈ `{10, 20, 50}`, `totalItems` from `AnomalyListResponse.total`, `limit`, `offset`).
- **Client-Side Page Search & Sort (Honestly Scoped):**
  - `SearchInput` filters loaded page rows by `anomaly_type`, `device_label` / `device_id`, and `detector_method`.
  - Sort dropdown offers `Newest First (Server Default: detected_at DESC)`, `Highest Score (Page)`, `Highest Severity (Page)`, and `Device Label (Page)`. Non-default sort options display a subtle `"Page Scope"` badge so operators never confuse page-level sorting with global database sorting.
- **URL Deep-Linking:** Supports reading optional `?anomaly=<uuid>`, `?device=<uuid>`, `?session=<uuid>`, and `?source=REAL_AGENT|SIMULATED_ENGINE` on mount (rejecting/overriding `source=REAL_AGENT` to `SIMULATED_ENGINE` in Demo Sandbox) so Overview (`/`) and PhantomAI (`/ai`) can deep-link directly to an anomaly inside the Signal Telemetry Chamber!

### 3.3 Reduced Motion (`prefers-reduced-motion: reduce` / `uiStore.reducedMotion`)
- **NEVER disables WebGL 3D or forces CSS 3D fallback (`ADR-038`).**
- Camera transitions (`CAM-01`–`CAM-05`, `R`) snap cleanly in **1 frame** (`OrbitControls.enableDamping = false`).
- Disables `DiagnosticSignalOverlay` halo pulsing and beacon rotation; disables `HardwareModelMesh` float and LED pulsing.
- Scene remains crisp, interactive, and demand-rendered (`0` continuous animation ticks).

### 3.4 Mobile Touch Interaction (`< 768px`)
- Single-finger drag orbits the active hemisphere; pinch-zoom zooms within bounded `[3.2, 16.0]` range; `enablePan={false}` prevents accidentally losing the Polar Well off-screen.
- Tap on any anomaly pillar or hardware device selects it and displays a compact inline summary card at the top of `SpatialBottomSheet` (with `"View Snapshot"` and `"Investigate"` buttons).
- Expanding `SpatialBottomSheet` to `expanded` immediately pauses WebGL (`frameloop="never"`), activates `role="dialog"` + `aria-modal="true"`, and traps keyboard focus until collapsed back to `half` (`Escape` or drag handle).
