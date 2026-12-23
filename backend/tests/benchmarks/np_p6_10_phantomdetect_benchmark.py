"""Reproducible NP-P6-10 Blind Detection Benchmark for PhantomDetect (Milestone 6.1.1).

Run from `d:/NETPhantom/backend`:
    .\\.venv\\Scripts\\python.exe tests/benchmarks/np_p6_10_phantomdetect_benchmark.py

Strictly enforces ADR-012 blind separation:
- Ground-truth `FaultSpec` labels exist ONLY in this evaluator harness.
- Detector inputs receive opaque `session_id` values (`run-0001`, ...) and ONLY observable
  `TickTelemetryFrame` fields converted into `TelemetrySample` DTOs.
- Evaluates `RULE_ONLY`, `ZSCORE_ONLY`, and `HYBRID_A_B` (Profile A Core-Only) across:
  1. 5 curated healthy presets x 120 ticks (`seed=42`, 600 healthy ticks).
  2. 15 hard single-fault scenarios (5 fault modes x 3 seeds `42, 101, 202`, 30 warmup + 30 fault).
  3. 5 cold-start scenarios (fault injected at tick 3, `N < 20`).
  4. 2 subtle degradation scenarios (6% packet loss, +25 ms latency drift).
"""

from __future__ import annotations

import ctypes
import hashlib
import json
import statistics
import sys
import time
from ctypes import wintypes
from pathlib import Path
from typing import Any

# Ensure `backend/` is importable when executed directly as a script
BACKEND_ROOT = Path(__file__).resolve().parents[2]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.ai_engine.detector import (  # noqa: E402
    PhantomDetectEngine,
    _compute_baseline,
    _compute_feature_zscores,
    extract_feature_dict,
)
from app.ai_engine.schemas import TelemetrySample  # noqa: E402
from app.simulation.engine import SimulationWorld  # noqa: E402
from app.simulation.models import FaultSpec, TickTelemetryFrame  # noqa: E402
from app.simulation.presets import get_curated_preset, list_curated_presets  # noqa: E402

SEEDS: tuple[int, ...] = (42, 101, 202)
CONGESTION_MULTIPLIER = 2.5  # Valid within FaultSpec [1.1, 3.0] (M61-F01)


class _ProcessMemoryCounters(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD),
        ("PageFaultCount", wintypes.DWORD),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def _rss_mib() -> float | None:
    """Measure current process RSS in MiB (Windows PSAPI or Linux /proc/self/status)."""
    if sys.platform == "win32":
        try:
            k32 = ctypes.windll.kernel32
            k32.GetCurrentProcess.restype = wintypes.HANDLE
            psapi = ctypes.windll.psapi
            psapi.GetProcessMemoryInfo.argtypes = [
                wintypes.HANDLE,
                ctypes.POINTER(_ProcessMemoryCounters),
                wintypes.DWORD,
            ]
            psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
            pmc = _ProcessMemoryCounters()
            pmc.cb = ctypes.sizeof(pmc)
            if psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(pmc), pmc.cb):
                return round(pmc.WorkingSetSize / (1024.0 * 1024.0), 2)
        except Exception:
            return None
        return None
    status_path = Path("/proc/self/status")
    if status_path.exists():
        for line in status_path.read_text(encoding="utf-8").splitlines():
            if line.startswith("VmRSS:"):
                kib = int(line.split(":", 1)[1].strip().split()[0])
                return round(kib / 1024.0, 2)
    return None


def _frame_to_opaque_samples(
    frame: TickTelemetryFrame, *, opaque_session_id: str
) -> list[TelemetrySample]:
    max_util: dict[str, float] = {}
    for lk in frame.link_statuses:
        src_u = max_util.get(lk.source_node_key, 0.0)
        tgt_u = max_util.get(lk.target_node_key, 0.0)
        max_util[lk.source_node_key] = max(src_u, lk.utilization_pct)
        max_util[lk.target_node_key] = max(tgt_u, lk.utilization_pct)
    return [
        TelemetrySample(
            source_type="SIMULATED_ENGINE",
            session_id=opaque_session_id,
            device_id=nm.node_key,
            recorded_at=frame.recorded_at,
            latency_avg_ms=nm.latency_avg_ms,
            jitter_ms=nm.jitter_ms,
            packet_loss_pct=nm.packet_loss_pct,
            gateway_rtt_ms=nm.gateway_rtt_ms,
            dns_rtt_ms=nm.dns_rtt_ms,
            dns_rcode=nm.dns_rcode,
            link_utilization_pct=max_util.get(nm.node_key, 0.0),
            internet_reachable=(nm.operational_state != "DOWN"),
            operational_state=nm.operational_state,
        )
        for nm in frame.node_metrics
    ]


def _make_hard_faults(
    dns_key: str, rtr_key: str, link_key: str, inject_tick: int
) -> list[FaultSpec]:
    return [
        FaultSpec(
            fault_id="eval-dns",
            fault_type="DNS_FAILURE",
            target_node_key=dns_key,
            parameters={"mode": "TIMEOUT"},
            injected_at_tick=inject_tick,
        ),
        FaultSpec(
            fault_id="eval-loss",
            fault_type="PACKET_LOSS",
            target_link_key=link_key,
            parameters={"loss_pct": 25.0, "bursty": False},
            injected_at_tick=inject_tick,
        ),
        FaultSpec(
            fault_id="eval-lat",
            fault_type="LATENCY_SPIKE",
            target_link_key=link_key,
            parameters={"added_ms": 140.0, "added_jitter_ms": 20.0},
            injected_at_tick=inject_tick,
        ),
        FaultSpec(
            fault_id="eval-cong",
            fault_type="LINK_CONGESTION",
            target_link_key=link_key,
            parameters={"traffic_load_multiplier": CONGESTION_MULTIPLIER},
            injected_at_tick=inject_tick,
        ),
        FaultSpec(
            fault_id="eval-conn",
            fault_type="CONNECTION_FAILURE",
            target_node_key=rtr_key,
            parameters={},
            injected_at_tick=inject_tick,
        ),
    ]


def _detect_one(mode: str, eng: PhantomDetectEngine, sample: TelemetrySample) -> bool:
    if mode == "HYBRID_A_B":
        findings, _, _ = eng.evaluate_sample_inline(sample)
        return len(findings) > 0
    st = eng._get_or_create_entity((sample.source_type, sample.session_id, sample.device_id))
    feat = extract_feature_dict(sample)
    bl = _compute_baseline(st.healthy_vectors)
    if mode == "RULE_ONLY":
        hit = len(eng._evaluate_rules(sample, st, bl)) > 0
    else:
        hit = eng._evaluate_zscore(_compute_feature_zscores(feat, bl), bl) is not None
    if not hit:
        st.healthy_vectors.append(feat)
    return hit


def run_benchmark() -> dict[str, Any]:
    rss_start = _rss_mib()
    topo = get_curated_preset("cascading-core-outage").topology
    dns_key = next(n.node_key for n in topo.nodes if n.node_type == "dns_service")
    rtr_key = next(n.node_key for n in topo.nodes if n.node_type == "router")
    link_key = topo.links[0].link_key

    hard_summary: dict[str, dict[str, Any]] = {}
    subtle_summary: dict[str, dict[str, Any]] = {}
    perf_summary: dict[str, dict[str, Any]] = {}
    run_counter = 0

    for mode in ("RULE_ONLY", "ZSCORE_ONLY", "HYBRID_A_B"):
        tp = fp = fn = tn = 0
        delays: list[int] = []
        lat_ms: list[float] = []
        det_cpu_s = 0.0

        def score_tick(
            eng: PhantomDetectEngine,
            frame: TickTelemetryFrame,
            sid: str,
            *,
            _mode: str = mode,
            _lat_ms: list[float] = lat_ms,
        ) -> bool:
            nonlocal det_cpu_s
            flagged = False
            for sample in _frame_to_opaque_samples(frame, opaque_session_id=sid):
                c0 = time.process_time()
                t0 = time.perf_counter()
                hit = _detect_one(_mode, eng, sample)
                _lat_ms.append((time.perf_counter() - t0) * 1000.0)
                det_cpu_s += time.process_time() - c0
                flagged = flagged or hit
            return flagged

        # 1. 5 Healthy presets x 120 ticks
        eng_clean = PhantomDetectEngine(sensitivity="balanced")
        for preset in list_curated_presets():
            run_counter += 1
            sid = f"run-{run_counter:04d}"
            w = SimulationWorld(preset.topology, seed=42)
            for _ in range(120):
                if score_tick(eng_clean, w.step(), sid):
                    fp += 1
                else:
                    tn += 1

        # 2. 15 Hard single-fault scenarios (5 faults x 3 seeds)
        for seed in SEEDS:
            for spec in _make_hard_faults(dns_key, rtr_key, link_key, inject_tick=31):
                run_counter += 1
                sid = f"run-{run_counter:04d}"
                w = SimulationWorld(topo, seed=seed)
                eng = PhantomDetectEngine(sensitivity="balanced")
                first_hit: int | None = None
                for t in range(1, 61):
                    if t == 31:
                        w.inject_fault(spec)
                    flagged = score_tick(eng, w.step(), sid)
                    if t < 31:
                        fp += int(flagged)
                        tn += int(not flagged)
                    else:
                        if flagged:
                            tp += 1
                            if first_hit is None:
                                first_hit = t
                        else:
                            fn += 1
                if first_hit is not None:
                    delays.append(first_hit - 31)

        # 3. 5 Cold-start scenarios (fault injected at tick 3, N < 20)
        cold_detected = 0
        for spec in _make_hard_faults(dns_key, rtr_key, link_key, inject_tick=3):
            run_counter += 1
            sid = f"run-{run_counter:04d}"
            w = SimulationWorld(topo, seed=42)
            eng = PhantomDetectEngine(sensitivity="balanced")
            found = False
            for t in range(1, 10):
                if t == 3:
                    w.inject_fault(spec)
                if score_tick(eng, w.step(), sid) and t >= 3:
                    found = True
            cold_detected += int(found)

        prec = tp / (tp + fp) if (tp + fp) else 0.0
        rec = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = 2 * prec * rec / (prec + rec) if (prec + rec) else 0.0
        fpr = fp / (fp + tn) if (fp + tn) else 0.0
        lat_sorted = sorted(lat_ms)

        hard_summary[mode] = {
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "tn": tn,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
            "fpr": round(fpr, 4),
            "delay_median": statistics.median(delays) if delays else None,
            "delay_max": max(delays) if delays else None,
            "cold_start_detected": cold_detected,
        }
        perf_summary[mode] = {
            "samples": len(lat_sorted),
            "p50_ms": round(statistics.median(lat_sorted), 3),
            "p95_ms": round(lat_sorted[int(0.95 * len(lat_sorted))], 3),
            "detector_cpu_ms": round(det_cpu_s * 1000.0, 1),
        }

        # 4. Subtle degradation suite (below hard-rule thresholds: 6% loss, +25 ms latency)
        s_tp = s_fp = s_fn = s_tn = 0
        subtle_specs = [
            FaultSpec(
                fault_id="eval-sub-loss",
                fault_type="PACKET_LOSS",
                target_link_key=link_key,
                parameters={"loss_pct": 6.0, "bursty": False},
                injected_at_tick=31,
            ),
            FaultSpec(
                fault_id="eval-sub-lat",
                fault_type="LATENCY_SPIKE",
                target_link_key=link_key,
                parameters={"added_ms": 25.0, "added_jitter_ms": 4.0},
                injected_at_tick=31,
            ),
        ]
        for spec in subtle_specs:
            run_counter += 1
            sid = f"run-{run_counter:04d}"
            w = SimulationWorld(topo, seed=42)
            eng = PhantomDetectEngine(sensitivity="balanced")
            for t in range(1, 61):
                if t == 31:
                    w.inject_fault(spec)
                flagged = False
                for sample in _frame_to_opaque_samples(w.step(), opaque_session_id=sid):
                    if _detect_one(mode, eng, sample):
                        flagged = True
                if t < 31:
                    s_fp += int(flagged)
                    s_tn += int(not flagged)
                else:
                    s_tp += int(flagged)
                    s_fn += int(not flagged)

        s_prec = s_tp / (s_tp + s_fp) if (s_tp + s_fp) else 0.0
        s_rec = s_tp / (s_tp + s_fn) if (s_tp + s_fn) else 0.0
        s_f1 = 2 * s_prec * s_rec / (s_prec + s_rec) if (s_prec + s_rec) else 0.0
        subtle_summary[mode] = {
            "tp": s_tp,
            "fp": s_fp,
            "fn": s_fn,
            "tn": s_tn,
            "precision": round(s_prec, 4),
            "recall": round(s_rec, 4),
            "f1": round(s_f1, 4),
        }

    deterministic_payload = {"hard": hard_summary, "subtle": subtle_summary}
    digest = hashlib.sha256(
        json.dumps(deterministic_payload, sort_keys=True).encode("utf-8")
    ).hexdigest()[:16]
    rss_end = _rss_mib()
    return {
        "result_digest": digest,
        "seeds": list(SEEDS),
        "congestion_multiplier": CONGESTION_MULTIPLIER,
        "hard": hard_summary,
        "subtle": subtle_summary,
        "performance": perf_summary,
        "rss_mib": {
            "start": rss_start,
            "end": rss_end,
            "delta": (
                round(rss_end - rss_start, 2)
                if rss_start is not None and rss_end is not None
                else None
            ),
        },
    }


if __name__ == "__main__":
    output = run_benchmark()
    print(json.dumps(output, indent=2))
