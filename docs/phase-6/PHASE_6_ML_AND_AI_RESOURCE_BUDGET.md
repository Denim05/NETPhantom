# NetPhantom — Phase 6 ML & AI Resource Budget
## Realistic 256 MiB Memory Model, Dependency Profiles & Zero-Swap Benchmark Matrix

| Field | Value |
| :--- | :--- |
| **Document ID** | `NP-P6-08` (Refined in Phase 6.0.1) |
| **Target Ceiling** | `256 MiB` Container Memory Limit (`--memory=256m --memory-swap=256m`, zero swap) |
| **Measured Phase 5.5 Baseline RSS** | **`91.48 MiB` peak** (FastAPI + SQLAlchemy + PG16 + 5 active PhantomSim sessions) |
| **Date** | 2026-12-22 |

---

## 1. Realistic Component-by-Component Memory Budget (Measured vs. Estimated)

> **Transparency Rule:** Every figure below explicitly distinguishes **MEASURED** values (empirically observed in Milestones 3.4 and 5.5) from **ESTIMATED** values (which must be measured empirically in Milestones 6.1–6.5 before deployment approval).

| Component | Status | Typical RSS / Peak Delta | Notes & Bound Controls |
| :--- | :---: | :---: | :--- |
| **Existing Backend Baseline** (FastAPI + Pydantic + SQLAlchemy + NetworkX + 5 active PhantomSim sessions) | **MEASURED** (M5.5) | **`91.48 MiB`** | Measured on Windows/Linux in Phase 5.5 (`84.99 MiB` idle → `91.48 MiB` peak) |
| **PostgreSQL Connection Pool** (`asyncpg`, `pool_size=2`, `max_overflow=3`, `pool_recycle=300`) | **MEASURED** (M3.4) | Included in baseline (`+4–6 MiB` at 5 conns) | Hard-capped at 5 total connections (`OPT-DEC-01`) |
| **Argon2id Authentication** (`m=19456 KiB`, `t=2`, `p=1`, bounded concurrency) | **MEASURED** (M3.4) | **`+19.0 – 38.0 MiB`** transient | Bounded by `Semaphore(2)` (`OPT-DEC-02`); memory freed immediately after verify |
| **Concurrent API Requests** (10–20 in-flight JSON/polling requests) | **MEASURED** (M3.4) | **`+6.0 – 12.0 MiB`** transient | Body-size guard + bounded query pagination (`limit <= 240`) |
| **Layer 1A + Layers 2–3** (Pure Python rules, MAD/z-score, NetworkX correlator, RCA, fallback) | **ESTIMATED** | **`+2.5 – 4.0 MiB`** | Stdlib + already-loaded NetworkX; zero Pandas |
| **NumPy Lazy Import** (`import numpy`) | **ESTIMATED** | **`+18.0 – 28.0 MiB`** persistent | Loaded only when `requirements-ml.txt` installed & `N >= 20` |
| **Scikit-learn Lazy Import** (`sklearn.ensemble.IsolationForest` + `scipy` C-extensions) | **ESTIMATED** | **`+45.0 – 65.0 MiB`** persistent | Largest single RSS jump; never imported at startup |
| **`IsolationForest` Training & Inference** (`n_estimators=64`, `<=120×10` float32, `n_jobs=1`) | **ESTIMATED** | **`+8.0 – 15.0 MiB`** transient | Serialized via `Semaphore(1)` on single thread (`np-ml`); `gc.collect()` + `malloc_trim(0)` after fit |
| **Ephemeral Model LRU Cache** (`MAX_CACHED_MODELS = 16`, 15-min TTL) | **ESTIMATED** | **`+4.0 – 8.0 MiB`** persistent | Zero pickle persistence; evicted on `STOP`/`RESET` |
| **Google GenAI SDK Lazy Import** (`google-genai` + `httpx`/`grpc` deps) | **ESTIMATED** | **`+20.0 – 30.0 MiB`** persistent | Loaded only when `requirements-ai.txt` installed AND `GEMINI_API_KEY` is set |
| **Worst-Case Coincident Peak (All Profiles + Concurrent Argon2id + ML Fit)** | **ESTIMATED** | **`~215 – 255 MiB`** | **HIGH RISK OF OOM AT 256 MiB IF ALL PROFILES + CONCURRENT ARGON2 + ML FIT COLLIDE!** |

**Critical Architectural Reality Check (Refinement from Phase 6.0):**
The initial Phase 6.0 estimate of `196 MiB` omitted simultaneous **Argon2id login bursts (`+38 MiB`)** and **concurrent API buffers (`+12 MiB`)** colliding with a lazy `scikit-learn` + `scipy` + `google-genai` peak. Under worst-case collision, the full `Core + ML + AI` profile can approach **`235–255 MiB`**, leaving dangerously thin headroom under a hard `256 MiB` zero-swap limit. Therefore:
1. **`Core-Only` (`requirements.txt`)** and **`Core + AI` (`requirements-ai.txt`)** fit comfortably inside `256 MiB` (`~145–175 MiB` worst-case peak including Argon2id).
2. **`Core + ML` (`requirements-ml.txt`)** MUST pass the controlled 256 MiB zero-swap benchmark gate below before being approved for 256 MiB Embarko deployment. If peak cgroup memory exceeds `230 MiB` under concurrent load, `requirements-ml.txt` is restricted to `>= 512 MiB` hosts (`OPT-DEC-05`), while 256 MiB Embarko deployments run `Core-Only` or `Core + AI` with full deterministic diagnostics (`RULE_THRESHOLD` + `ZSCORE_FALLBACK`).

---

## 2. Three-Profile Dependency Packaging Behavior (`ADR-029`)

| Profile | Install Command | Startup RSS | Detector Tiers Active | Layer 4 Mode | CI & Deployment Role |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **Profile A: Core Only** | `pip install -r requirements.txt` | `~91 MiB` | Tier A (`RULE_THRESHOLD`) + Tier B (`ZSCORE_FALLBACK`) | `DETERMINISTIC_FALLBACK` | Default lean CI & guaranteed-safe 256 MiB Embarko fallback |
| **Profile B: Core + AI** | `pip install -r requirements.txt -r requirements-ai.txt` | `~91 MiB` (lazy) | Tier A + Tier B | `GEMINI_GROUNDED` (if key set) or `DETERMINISTIC_FALLBACK` | Low-RAM cloud hosting with Gemini Flash enabled |
| **Profile C: Core + ML + AI** | `pip install -r requirements.txt -r requirements-ml.txt -r requirements-ai.txt` | `~91 MiB` (lazy) | Tier A + Tier B + Tier C (`ISOLATION_FOREST`) | `GEMINI_GROUNDED` or `DETERMINISTIC_FALLBACK` | Full intelligence profile (requires passing 256 MiB gate or `>= 512 MiB` host) |

---

## 3. Controlled 256 MiB Zero-Swap Benchmark Matrix (Mandatory Gate Before ML Deployment)

Executed in Linux Docker (`docker run --memory=256m --memory-swap=256m --oom-kill-disable=false`) using `capture_memory_snapshot()` (`/proc/self/status` + `/sys/fs/cgroup/memory.current` & `memory.peak`):

| Case ID | Profile | Workload Scenario | Pass Criterion |
| :--- | :--- | :--- | :--- |
| **MEM-01** | Core Only | Cold startup + 5 active PhantomSim sessions + inline Layer 1A + Layer 2–3 RCA + 2 concurrent Argon2id logins | `cgroup_peak_mib < 170 MiB`, `0` OOMKills, `sklearn`/`google.genai` not in `sys.modules` |
| **MEM-02** | Core + AI | MEM-01 + lazy `google-genai` client init + 2 concurrent `/explain` calls (mocked transport) | `cgroup_peak_mib < 200 MiB`, `0` OOMKills |
| **MEM-03** | Core + ML | MEM-01 + 16 sequential `IsolationForest` fits (`120×10` float32) filling LRU cache | `cgroup_peak_mib < 225 MiB`, `0` OOMKills, steady-state RSS stabilizes after LRU full |
| **MEM-04** | Core + ML + AI | Simultaneous 2× Argon2id logins + 1× `IsolationForest` fit (`Semaphore(1)`) + 2× `/explain` + 10 polling requests | **`cgroup_peak_mib < 230 MiB`**, `0` OOMKills, `0` HTTP `5xx` |
| **MEM-05** | Reclamation | Post-MEM-04 session `STOP` + LRU eviction + `trim_process_heap()` (`gc.collect()` + `malloc_trim(0)`) | `cgroup_current_mib` drops by `>= 10 MiB` from transient peak; no monotonic leak across 3 cycles |

**Explicit Deployment Gate:** `requirements-ml.txt` is **NOT approved for 256 MiB Embarko production** unless **MEM-03, MEM-04, and MEM-05 all PASS**. If any fail, NetPhantom deploys Profile A/B on 256 MiB Embarko and enables Profile C only on `>= 512 MiB` hybrid backend hosting (`OPT-DEC-05`).
