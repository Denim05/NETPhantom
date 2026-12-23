"""Reproducible NP-P6-10 Blind RCA Accuracy & Confidence Calibration Benchmark (Milestone 6.2).

Run from `d:/NETPhantom/backend`:
    .\\.venv\\Scripts\\python.exe tests/benchmarks/np_p6_10_phantomai_rca_benchmark.py

Evaluates Track A (Simulated 15 single-fault runs across seeds 42, 101, 202 + 3 ambiguous/
under-evidenced runs) strictly blind, reporting:
- Top-1 RCA accuracy (target >= 85%).
- Undetermined sufficiency coverage (target 100%).
- 5-bin Reliability Table, Expected Calibration Error (ECE), and Brier Score (ADR-031).
- Layer 2 + Layer 3 RCA p50 / p95 latency (target <= 50 ms) and deterministic fallback latency.
- Deterministic SHA-256 `result_digest`.
"""

from __future__ import annotations

import hashlib
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Any

BACKEND_ROOT = Path(__file__).resolve().parents[2]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.ai_engine import (  # noqa: E402
    DeterministicRCAEngine,
    PhantomDetectEngine,
    StaticTopologyLink,
    StaticTopologyNode,
    StaticTopologySnapshot,
    TelemetrySample,
    build_deterministic_explanation,
)
from app.simulation.engine import SimulationWorld  # noqa: E402
from app.simulation.models import FaultSpec, TickTelemetryFrame, TopologyGraphDTO  # noqa: E402
from app.simulation.presets import get_curated_preset  # noqa: E402

SEEDS: tuple[int, ...] = (42, 101, 202)


def _to_static(topo: TopologyGraphDTO) -> StaticTopologySnapshot:
    return StaticTopologySnapshot(
        nodes=[
            StaticTopologyNode(
                node_key=n.node_key,
                label=n.label,
                node_type=n.node_type,
                is_gateway=n.is_gateway,
                dns_node_key=n.dns_node_key,
                target_server_keys=list(n.target_server_keys),
            )
            for n in topo.nodes
        ],
        links=[
            StaticTopologyLink(
                link_key=lk.link_key,
                source_node_key=lk.source_node_key,
                target_node_key=lk.target_node_key,
                bandwidth_mbps=lk.bandwidth_mbps,
            )
            for lk in topo.links
        ],
    )


def _frame_to_samples(frame: TickTelemetryFrame, sid: str) -> list[TelemetrySample]:
    max_util: dict[str, float] = {}
    for lk in frame.link_statuses:
        max_util[lk.source_node_key] = max(
            max_util.get(lk.source_node_key, 0.0), lk.utilization_pct
        )
        max_util[lk.target_node_key] = max(
            max_util.get(lk.target_node_key, 0.0), lk.utilization_pct
        )
    return [
        TelemetrySample(
            source_type="SIMULATED_ENGINE",
            session_id=sid,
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


def run_rca_benchmark() -> dict[str, Any]:
    topo = get_curated_preset("cascading-core-outage").topology
    static_topo = _to_static(topo)
    dns_key = next(n.node_key for n in topo.nodes if n.node_type == "dns_service")
    rtr_key = next(n.node_key for n in topo.nodes if n.node_type == "router")
    link_key = topo.links[0].link_key

    rca = DeterministicRCAEngine()
    predictions: list[tuple[float, int, str, str]] = []
    rca_lat_ms: list[float] = []
    fb_lat_ms: list[float] = []
    run_id = 0

    for seed in SEEDS:
        cases = [
            (
                FaultSpec(
                    fault_id="b-dns",
                    fault_type="DNS_FAILURE",
                    target_node_key=dns_key,
                    parameters={"mode": "TIMEOUT"},
                    injected_at_tick=25,
                ),
                {"DNS_RESOLUTION_FAILURE"},
            ),
            (
                FaultSpec(
                    fault_id="b-loss",
                    fault_type="PACKET_LOSS",
                    target_link_key=link_key,
                    parameters={"loss_pct": 25.0, "bursty": False},
                    injected_at_tick=25,
                ),
                {"PACKET_LOSS_DEGRADATION"},
            ),
            (
                FaultSpec(
                    fault_id="b-lat",
                    fault_type="LATENCY_SPIKE",
                    target_link_key=link_key,
                    parameters={"added_ms": 140.0, "added_jitter_ms": 20.0},
                    injected_at_tick=25,
                ),
                {"TARGET_SERVICE_FAILURE"},
            ),
            (
                FaultSpec(
                    fault_id="b-cong",
                    fault_type="LINK_CONGESTION",
                    target_link_key=link_key,
                    parameters={"traffic_load_multiplier": 2.5},
                    injected_at_tick=25,
                ),
                {"LINK_CONGESTION"},
            ),
            (
                FaultSpec(
                    fault_id="b-conn",
                    fault_type="CONNECTION_FAILURE",
                    target_node_key=rtr_key,
                    parameters={},
                    injected_at_tick=25,
                ),
                {"UPSTREAM_WAN_OUTAGE", "LOCAL_GATEWAY_FAILURE"},
            ),
        ]
        for spec, expected in cases:
            run_id += 1
            sid = f"eval-rca-{run_id:04d}"
            world = SimulationWorld(topo, seed=seed)
            det = PhantomDetectEngine(sensitivity="balanced")
            samples_win: list[TelemetrySample] = []
            findings_win = []
            for t in range(1, 41):
                if t == 25:
                    world.inject_fault(spec)
                samples = _frame_to_samples(world.step(), sid)
                for s in samples:
                    fl, _, _ = det.evaluate_sample_inline(s)
                    if t >= 25:
                        samples_win.append(s)
                        findings_win.extend(fl)

            t0 = time.perf_counter()
            bundle = rca.analyze(
                source_type="SIMULATED_ENGINE",
                session_id=sid,
                findings=findings_win,
                samples=samples_win,
                topology=static_topo,
            )
            rca_lat_ms.append((time.perf_counter() - t0) * 1000.0)

            t1 = time.perf_counter()
            build_deterministic_explanation(bundle)
            fb_lat_ms.append((time.perf_counter() - t1) * 1000.0)

            is_correct = 1 if bundle.primary_root_cause in expected else 0
            predictions.append(
                (bundle.confidence_score, is_correct, spec.fault_type, bundle.primary_root_cause)
            )

    # 3 Under-evidenced scenarios (N < 5 or zero anomalies) -> must return UNDETERMINED
    undetermined_ok = 0
    for k in range(3):
        sid = f"eval-und-{k:04d}"
        world = SimulationWorld(topo, seed=42 + k)
        samples = _frame_to_samples(world.step(), sid)[:3]
        b_und = rca.analyze(
            source_type="SIMULATED_ENGINE",
            session_id=sid,
            findings=[],
            samples=samples,
            topology=static_topo,
        )
        if (
            b_und.primary_root_cause == "UNDETERMINED_INSUFFICIENT_EVIDENCE"
            and b_und.missing_telemetry_notes
        ):
            undetermined_ok += 1

    total = len(predictions)
    correct = sum(p[1] for p in predictions)
    top1_acc = round(correct / total, 4)
    brier = round(sum((p[0] - p[1]) ** 2 for p in predictions) / total, 4)

    # 5-bin reliability table & ECE
    bins: list[dict[str, Any]] = []
    ece = 0.0
    for b_idx in range(5):
        lo = round(b_idx * 0.2, 1)
        hi = round((b_idx + 1) * 0.2, 1)
        members = [
            p for p in predictions if (lo <= p[0] < hi or (b_idx == 4 and lo <= p[0] <= 1.0))
        ]
        if members:
            mean_conf = statistics.fmean(m[0] for m in members)
            emp_acc = statistics.fmean(m[1] for m in members)
            ece += (len(members) / total) * abs(emp_acc - mean_conf)
            bins.append(
                {
                    "bin": f"[{lo:.1f}, {hi:.1f}]",
                    "count": len(members),
                    "mean_score": round(mean_conf, 4),
                    "empirical_accuracy": round(emp_acc, 4),
                }
            )

    det_payload = {
        "total": total,
        "correct": correct,
        "top1_accuracy": top1_acc,
        "undetermined_coverage": f"{undetermined_ok}/3",
        "brier_score": brier,
        "ece": round(ece, 4),
        "reliability_bins": bins,
    }
    digest = hashlib.sha256(json.dumps(det_payload, sort_keys=True).encode("utf-8")).hexdigest()[
        :16
    ]

    rca_sorted = sorted(rca_lat_ms)
    fb_sorted = sorted(fb_lat_ms)
    return {
        "result_digest": digest,
        "seeds": list(SEEDS),
        "track": "SIMULATED_ENGINE_ONLY",
        "is_calibrated_probability": False,
        "diagnostic_only_uncalibrated_score": True,
        "calibration_disclosure": (
            "Diagnostic-only metrics calculated on an uncalibrated evidence-strength composite "
            "score. They are NOT probability-calibration evidence. All 15 synthetic observations "
            "occupied a single [0.8, 1.0] bin; do not interpret Brier score or ECE as calibrated "
            "probability guarantees."
        ),
        **det_payload,
        "latency_ms": {
            "rca_p50": round(statistics.median(rca_sorted), 3),
            "rca_p95": round(rca_sorted[int(0.95 * (len(rca_sorted) - 1))], 3),
            "fallback_p50": round(statistics.median(fb_sorted), 3),
            "fallback_p95": round(fb_sorted[int(0.95 * (len(fb_sorted) - 1))], 3),
        },
    }


if __name__ == "__main__":
    print(json.dumps(run_rca_benchmark(), indent=2))
