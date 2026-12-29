# NetPhantom — Milestone 6.4.2 Final Source Hardening & Independent Review Report
## Orbital Command Chamber (`/` Overview Spatial Environment)

**Date:** 2026-12-26  
**Repository:** `D:\NETPhantom` (`Denim05/NETPhantom`, branch `main`)  
**Git Baseline (`HEAD`):** `21599acfb27cc4e024c172916643dca3fdf8a445` (`21599ac`)  
**Commit / Push Status:** **NO commits or pushes made** (uncommitted working tree; Milestone 6.4.3 NOT started)  
**Approved Architecture:** `docs/design/milestone-6.4.2/` (9 documents) + `ADR-001` through `ADR-043`  
**Scope:** Frontend-only Milestone 6.4.2 implementation + P1/P2 & Final Source Hardening (zero backend, database schema, migration, agent, or dependency changes)

---

## 1. Final Source Hardening Findings Closure Matrix

| Finding ID | Requirement | Implemented Fix | Verification | Status |
| --- | --- | --- | --- | --- |
| **Hardening-1** | Validate `HardwareGeometryPool` capacity ([hardware-geometry-pool.ts](file:///d:/NETPhantom/frontend/src/components/spatial/hardware-geometry-pool.ts)) | Explicitly rejects non-finite `maxEntries` (`NaN`, `+Infinity`, `-Infinity`) with `RangeError`; normalizes valid finite values via `Math.max(1, Math.floor(maxEntries))`; preserves default `96`, duplicate-key reuse at capacity, and fail-closed `HardwareGeometryPoolCapacityError` for unseen keys. | Vitest Suite 7 Finding 1 test (`NaN`, `+Infinity`, `-Infinity`, `0`, `-5`, `0.5`, `3.9`, `12`, default `96`) — **PASS** (`104/104`) | **CLOSED** |
| **Hardening-2** | Retry failed responsive geometry disposal ([overview-resource-lifecycle.ts](file:///d:/NETPhantom/frontend/src/components/spatial/overview/overview-resource-lifecycle.ts), [OverviewCommandScene.tsx](file:///d:/NETPhantom/frontend/src/components/spatial/overview/OverviewCommandScene.tsx)) | Added `pendingReplacedDisposals` Set and `retryPendingReplacedDisposals()` on `OverviewSceneResourceOwner`. Replaced geometries whose `dispose()` throws are retained and retried automatically on subsequent responsive transitions (`disposeReplacedResponsiveSet` / `retryPendingReplacedDisposals`) and during `finalize()`. Already-succeeded siblings are tracked in `disposedObjects` and never repeated; active responsive geometries (`isActiveResponsiveGeometry`) are never prematurely disposed; `finalized` becomes `true` only when `errors.length === 0 && pendingReplacedDisposals.size === 0`. | Vitest Suite 7 Finding 2 throwing-geometry multi-transition & final-teardown test — **PASS** (`104/104`) | **CLOSED** |
| **P1-01** | Exception-safe resource teardown (`overview-resource-lifecycle.ts`) | Independent `try/catch` per resource + shadow target (`map` & `mapPass`), safe retry without double-disposal, `SpatialContextManager` 500 ms `isContextLost() === true` confirmation preserved. | Vitest Suite 7 P1-01 test — **PASS** (`104/104`) | **CLOSED** |
| **P1-02** | Strictly bounded `HardwareGeometryPool` (`hardware-geometry-pool.ts`) | Zero unbounded overflow array; strict `maxEntries` cap; duplicate reuse at cap; exception-safe retryable `dispose()`. | Vitest Suite 7 P1-02 test — **PASS** (`104/104`) | **CLOSED** |
| **P2** | Cold mobile draw calls `<= 50` (was `59`) | Unselected mobile rims omitted, mobile rear bridge gated to `CAM-04` (`system_core`), 1U mobile rack compacted to 4 draw calls. | Live Chrome Cold Mobile Mount: **`42` draw calls** (`<= 50` PASS); Live Resize Mobile: **`40` draw calls** (`<= 50` PASS) | **CLOSED** |

---

## 2. Exact Changed Files in This Hardening Pass

1. `frontend/src/components/spatial/hardware-geometry-pool.ts` — Added `Number.isFinite(maxEntries)` guard throwing `RangeError` for non-finite values.
2. `frontend/src/components/spatial/overview/overview-resource-lifecycle.ts` — Added `pendingReplacedDisposals`, `pendingReplacedCount`, `isActiveResponsiveGeometry()`, `retryPendingReplacedDisposals()`, and retry integration in `disposeReplacedResponsiveSet()`, `stageResponsiveGeometries()`, and `finalize()`.
3. `frontend/src/components/spatial/overview/OverviewCommandScene.tsx` — Post-commit responsive effect retries `resourceOwner.retryPendingReplacedDisposals()` when `pendingReplacedCount > 0`.
4. `frontend/src/components/spatial/overview/overview-chamber.test.tsx` — Added Finding 1 and Finding 2 regression tests (`17` tests total in file).
5. `docs/testing/MILESTONE_6_4_2_EXECUTION_REPORT.md` — Updated with final hardening verification and honest live-Chrome note.

---

## 3. Automated Regression Results (Executed After Hardening Edits)

| Scope | Command | Actual Verified Output |
| --- | --- | --- |
| Frontend TypeScript | `cd frontend; npm run typecheck` | **PASS** — `0` errors |
| Frontend Vitest | `cd frontend; npx vitest run --no-file-parallelism` | **PASS** — **`15/15` test files, `104/104` tests** (`35/35` M6.4.1 foundation + `17/17` M6.4.2 chamber & Suite 7 hardening tests + `52/52` existing) |
| Frontend Production Build | `cd frontend; $env:VITE_API_BASE_URL="http://127.0.0.1:8000"; npm run build` | **PASS** — built in `7.79s`, zero circular warnings; `index-CFcGBso3.js` = `122.50 kB` gzip (`<= 130 kB`, zero static 3D imports); `OverviewCommandScene-Ui4g8Zj4.js` = `11.89 kB` gzip (`<= 16 kB`); `hardware-library-BYLM6CsA.js` = `6.31 kB` gzip (`<= 16 kB`); `index-CR7dJRMI.css` = `38.29 kB` gzip (`<= 48 kB`); `three-core-2lozw91R.js` = `196.33 kB` gzip (`<= 205 kB`); `r3f-drei-vendor-JuWP_mYy.js` = `127.35 kB` gzip (`<= 135 kB`) |
| Backend Lint & Types | `cd backend; .\.venv\Scripts\python.exe -m ruff check app main.py` & `mypy app main.py` | **PASS** — `All checks passed!`, `Success: no issues found in 81 source files` |
| Backend Core Regression | `cd backend; .\.venv\Scripts\python.exe -m pytest -q tests/test_simulation_core.py tests/test_phantomdetect_core.py tests/test_phantomai_core.py` | **PASS** — **`33/33` passed** (`7.19s`) |
| Local Agent Regression | `cd agent; .\.venv\Scripts\python.exe -m pytest -q` | **PASS** — **`54/54` passed** (`8.93s`) |

*(Note: Under default high-concurrency Vitest worker parallelism on this Windows host, `phantomsim-spatial.test.tsx` hit a 1000 ms `waitFor` timeout; running `phantomsim-spatial.test.tsx` standalone (`6/6` passed) and running the full suite with `--no-file-parallelism` passed `15/15` files / `104/104` tests cleanly.)*

---

## 4. Live Chrome WebGL2 Benchmark Status

- **Post-Hardening Re-Run Attempted:** Attempted to re-run `m642_live_chrome_verify.py` against local staging FastAPI + Docker PostgreSQL 16 (`127.0.0.1:5434`), but Docker Desktop daemon is currently offline after host restart (`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`). Per strict engineering rules, SQLite was NOT substituted and no results were fabricated.
- **Prior Verified Live Chrome Evidence (Included in Review ZIP):** Captured at `2026-12-25T20:16:30Z` in **Google Chrome `159.0.8154.113`** (`ANGLE Intel UHD Graphics D3D11`, WebGL 2.0, `isSoftwareRasterizer: false`, `0` production requests) on the identical rendering geometry/scene layout (Finding 1 only validates constructor input for `maxEntries` with default `96`, and Finding 2 only activates on disposal exceptions):
  - Desktop `1920×1080`: `drawCalls=109` (`<=140`), `geometries=63` (`<=160`), `textures=6` (`<=12`), `geom=0.14 MiB`, `tex=11.00 MiB`, `p50=6.2 ms`, `p95=18.2 ms`.
  - Compact `1366×768`: `drawCalls=109`, `geometries=64`, `textures=6`, `p50=6.1 ms`, `p95=12.1 ms`.
  - Tablet `768×1024`: `drawCalls=97` (`<=120`), `geometries=63` (`<=140`), `textures=6` (`<=10`), `tex=5.00 MiB`, `p50=6.1 ms`, `p95=12.3 ms`.
  - Mobile `390×844` (Live Resize, `4×` CPU): `drawCalls=40` (`<=50`), `geometries=54` (`<=60`), `textures=5` (`<=6`), `tex=0.75 MiB` (`<=2 MiB`), `idle=1` (`0` expanded).
  - Mobile `390×844` (Cold Mount, `4×` CPU): `drawCalls=42` (`<=50`), `geometries=31` (`<=60`), `textures=4` (`<=6`), `tex=0.75 MiB` (`<=2 MiB`), `idle=1`.
  - Responsive transitions without unmount: `totalCreated=1, peakActive=1, currentlyActive=1, lostCount=0`.
  - 10× Managed Route Loop (`/` → `/settings` → `/devices` → `/`): `peakActive=1`, `11/11` contexts lost, `currentlyActive=0` after unmount, post-GC JS heap drift `+1.57 MB` (`<=15 MB`), `consoleErrors=[]`, `pageErrors=[]`.
  - WebGL-disabled CSS 3D fallback (`--disable-webgl --disable-webgl2`): `renderMode="css3d-fallback"`, `hasCss3dStage=true`, `hasCanvas=false`, `pageErrors=[]`.

---

## 5. Remaining Limitations & Deferred Verification

1. **Post-Hardening Live Chrome Re-Run:** Blocked on Docker Desktop daemon being offline on the host; start Docker Desktop (`netphantom-postgres` on `5434`) to re-execute `m642_live_chrome_verify.py` if a post-hardening timestamp is desired.
2. **Legacy Unmanaged WebGL Routes:** `/sim`, `/local-monitor`, `/devices` (when 3D inspector opens), and `/design-lab` remain unmanaged until Milestones 6.4.3–6.4.4. Global cross-app single-context compliance is **not claimed** yet.
3. **Deferred Live QA Items:** Authenticated Operator browser journey with live active Windows `REAL_AGENT`, Chrome Task Manager `GPU Process` memory sampling, live browser `axe-core` scan, and physical iOS/Android hardware testing remain deferred.
