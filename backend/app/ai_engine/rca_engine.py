"""PhantomAI Layer 3 — 7-Class Deterministic RCA & Evidence-Strength Scorer (Milestone 6.2).

Implements `NP-P6-04` §3, `ADR-026`, and `ADR-031`:
- Pure-Python deterministic root-cause classification across all 7 canonical `RootCauseCategory`
  classes strictly from blind observable `DetectionFinding`s, `TelemetrySample`s, and Layer 2
  `BlastRadiusGraph`.
- Computes the 4-factor **Evidence-Strength Composite Score** (`0.35*signal + 0.30*corroboration +
  0.20*topology + 0.15*sample_sufficiency`), explicitly marked `is_calibrated_probability=False`
  per `ADR-031` until empirical calibration is verified.
- Emits deterministic UUIDv5 `EvidenceItem` citations and a canonical SHA-256
  `evidence_bundle_hash` for Layer 4 caching and tamper verification.
"""

from __future__ import annotations

import hashlib
import json
import statistics
from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import NAMESPACE_URL, UUID, uuid5

from app.ai_engine.correlator import correlate_real_host_chain, correlate_simulated_topology
from app.ai_engine.schemas import (
    BlastRadiusGraph,
    ConfidenceBreakdown,
    DetectionFinding,
    DiagnosticEvidenceBundle,
    EvidenceItem,
    RootCauseCategoryName,
    RootCauseHypothesis,
    SeverityLevel,
    SourceType,
    StaticTopologySnapshot,
    TelemetrySample,
)

DNS_ERROR_RCODES = frozenset({"TIMEOUT", "SERVFAIL", "NXDOMAIN", "REFUSED", "ERROR"})
MIN_SCORE_THRESHOLD = 0.45
MIN_RUNNER_UP_MARGIN = 0.08
MIN_SAMPLES_FOR_VERDICT = 5


def _deterministic_evidence_id(scope_id: str, key: str) -> UUID:
    return uuid5(NAMESPACE_URL, f"netphantom:evidence:{scope_id}:{key}")


def _deterministic_incident_id(source_type: SourceType, session_id: str, anchor: str) -> UUID:
    return uuid5(NAMESPACE_URL, f"netphantom:incident:{source_type}:{session_id}:{anchor}")


def _compute_bundle_hash(
    *,
    source_type: SourceType,
    session_id: str,
    primary_root_cause: RootCauseCategoryName,
    confidence_score: float,
    evidence: Sequence[EvidenceItem],
    blast_radius: BlastRadiusGraph,
) -> str:
    canonical = {
        "source_type": source_type,
        "session_id": session_id,
        "primary_root_cause": primary_root_cause,
        "confidence_score": round(confidence_score, 3),
        "root_entity": blast_radius.suspected_root_entity,
        "affected_nodes": sorted(blast_radius.affected_node_keys),
        "evidence": [
            {
                "id": str(e.evidence_id),
                "type": e.evidence_type,
                "metric": e.metric_name,
                "obs": e.observed_value,
                "base": e.baseline_value,
                "weight": round(e.weight, 3),
            }
            for e in evidence
        ],
    }
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _max_severity(
    findings: Sequence[DetectionFinding], primary: RootCauseCategoryName
) -> SeverityLevel:
    rank = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}
    if not findings:
        return "LOW" if primary == "UNDETERMINED_INSUFFICIENT_EVIDENCE" else "MEDIUM"
    return max(findings, key=lambda f: rank[f.severity]).severity


def _build_title(
    primary: RootCauseCategoryName,
    blast_radius: BlastRadiusGraph,
    source_type: SourceType,
) -> str:
    prefix = "[SIMULATED] " if source_type == "SIMULATED_ENGINE" else ""
    labels: dict[RootCauseCategoryName, str] = {
        "DNS_RESOLUTION_FAILURE": "Suspected DNS Resolution Failure",
        "LOCAL_GATEWAY_FAILURE": "Suspected Local Gateway Failure",
        "UPSTREAM_WAN_OUTAGE": "Suspected Upstream WAN / Core Outage",
        "LINK_CONGESTION": "Suspected Link Congestion",
        "PACKET_LOSS_DEGRADATION": "Suspected Packet Loss Degradation",
        "TARGET_SERVICE_FAILURE": "Suspected Target Service Degradation",
        "UNDETERMINED_INSUFFICIENT_EVIDENCE": (
            "Undetermined Network Anomaly (Insufficient Evidence)"
        ),
    }
    target = blast_radius.suspected_root_entity
    suffix = f" near {target}" if target not in {"unknown", "none"} else ""
    return f"{prefix}{labels[primary]}{suffix}"[:200]


class DeterministicRCAEngine:
    """Layer 3 deterministic 7-class root-cause and evidence-strength engine."""

    def analyze(
        self,
        *,
        source_type: SourceType,
        session_id: str,
        findings: Sequence[DetectionFinding],
        samples: Sequence[TelemetrySample],
        topology: StaticTopologySnapshot | None = None,
        incident_id: UUID | None = None,
        evaluated_at: datetime | None = None,
    ) -> DiagnosticEvidenceBundle:
        """Correlate findings & samples blindly into a locked DiagnosticEvidenceBundle."""
        for f in findings:
            if f.source_type != source_type or f.session_id != session_id:
                raise ValueError(
                    "All DetectionFindings must match the target source_type and session_id."
                )
        for s in samples:
            if s.source_type != source_type or s.session_id != session_id:
                raise ValueError(
                    "All TelemetrySamples must match the target source_type and session_id."
                )

        now = evaluated_at or (max((s.recorded_at for s in samples), default=datetime.now(UTC)))

        # Layer 2: NetworkX Topology & Blast-Radius Correlation
        if source_type == "SIMULATED_ENGINE" and topology is not None:
            blast_radius = correlate_simulated_topology(
                topology=topology, findings=findings, samples=samples
            )
        else:
            blast_radius = correlate_real_host_chain(findings=findings, samples=samples)

        # Aggregate observable signals across samples & findings
        evidence_items: list[EvidenceItem] = []
        ev_by_cat: dict[RootCauseCategoryName, list[UUID]] = {
            "DNS_RESOLUTION_FAILURE": [],
            "LOCAL_GATEWAY_FAILURE": [],
            "UPSTREAM_WAN_OUTAGE": [],
            "LINK_CONGESTION": [],
            "PACKET_LOSS_DEGRADATION": [],
            "TARGET_SERVICE_FAILURE": [],
            "UNDETERMINED_INSUFFICIENT_EVIDENCE": [],
        }
        counter_notes: dict[RootCauseCategoryName, list[str]] = {k: [] for k in ev_by_cat}

        dns_fail_samples = [
            s
            for s in samples
            if s.dns_rcode is not None and s.dns_rcode.upper() in DNS_ERROR_RCODES
        ]
        dns_slow_samples = [
            s for s in samples if s.dns_rtt_ms is not None and s.dns_rtt_ms >= 200.0
        ]
        gw_loss_bad = any(
            s.gateway_loss_pct is not None and s.gateway_loss_pct >= 10.0 for s in samples
        ) or any(
            f.anomaly_type in {"GATEWAY_UNREACHABLE", "GATEWAY_LOSS_ANOMALY"} for f in findings
        )
        gw_bad_samples = [
            s
            for s in samples
            if (s.gateway_loss_pct is not None and s.gateway_loss_pct >= 10.0)
            or (s.gateway_rtt_ms is not None and s.gateway_rtt_ms >= 50.0)
        ]
        gw_healthy = (
            any(s.gateway_rtt_ms is not None or s.gateway_loss_pct is not None for s in samples)
            and len(gw_bad_samples) == 0
        )
        def _is_dns_only_reachability_loss(s: TelemetrySample) -> bool:
            return (
                s.dns_rcode is not None
                and s.dns_rcode.upper() in DNS_ERROR_RCODES
                and s.packet_loss_pct is not None
                and s.packet_loss_pct < 20.0
                and s.latency_avg_ms is not None
                and s.operational_state != "DOWN"
            )

        down_samples = [
            s
            for s in samples
            if (
                s.operational_state == "DOWN"
                or (s.packet_loss_pct is not None and s.packet_loss_pct >= 95.0)
                or (s.internet_reachable is False and not _is_dns_only_reachability_loss(s))
            )
        ]
        util_vals = [s.link_utilization_pct for s in samples if s.link_utilization_pct is not None]
        max_util = max(util_vals, default=0.0)
        loss_vals = [s.packet_loss_pct for s in samples if s.packet_loss_pct is not None]
        max_loss = max(loss_vals, default=0.0)
        lat_vals = [s.latency_avg_ms for s in samples if s.latency_avg_ms is not None]
        max_lat = max(lat_vals, default=0.0)
        med_lat = statistics.median(lat_vals) if lat_vals else 0.0
        jitter_vals = [s.jitter_ms for s in samples if s.jitter_ms is not None]
        max_jitter = max(jitter_vals, default=0.0)

        evidence_scope = str(incident_id) if incident_id is not None else session_id

        def add_ev(
            *,
            key: str,
            cat: RootCauseCategoryName,
            ev_type: str,
            metric_name: str,
            observed: str,
            baseline: str | None,
            sigma: float | None,
            weight: float,
            summary: str,
            recorded_at: datetime,
            metric_id: int | None = None,
        ) -> None:
            eid = _deterministic_evidence_id(evidence_scope, key)
            evidence_items.append(
                EvidenceItem(
                    evidence_id=eid,
                    metric_id=metric_id,
                    evidence_type=ev_type,
                    metric_name=metric_name,
                    observed_value=observed,
                    baseline_value=baseline,
                    deviation_sigma=sigma,
                    weight=round(max(0.0, min(1.0, weight)), 3),
                    summary_text=summary[:500],
                    recorded_at=recorded_at,
                )
            )
            ev_by_cat[cat].append(eid)

        # Collect top finding-level evidence items (bounded to top 8 strongest findings)
        sorted_findings = sorted(
            findings, key=lambda f: (f.anomaly_score, f.device_id, f.anomaly_type), reverse=True
        )
        for idx, f in enumerate(sorted_findings[:8]):
            top_feat = max(f.feature_contributions.items(), key=lambda kv: kv[1], default=None)
            top_sigma = top_feat[1] if top_feat is not None else None
            cat_for_finding: RootCauseCategoryName = "UNDETERMINED_INSUFFICIENT_EVIDENCE"
            if f.anomaly_type in {"DNS_FAILURE_SIGNAL", "DNS_LATENCY_ANOMALY"}:
                cat_for_finding = "DNS_RESOLUTION_FAILURE"
            elif f.anomaly_type in {"GATEWAY_UNREACHABLE", "GATEWAY_LOSS_ANOMALY"}:
                cat_for_finding = "LOCAL_GATEWAY_FAILURE"
            elif f.anomaly_type == "TOTAL_CONNECTIVITY_LOSS":
                cat_for_finding = (
                    "LOCAL_GATEWAY_FAILURE" if gw_bad_samples else "UPSTREAM_WAN_OUTAGE"
                )
            elif f.anomaly_type in {"LINK_SATURATION", "THROUGHPUT_UTILIZATION_ANOMALY"}:
                cat_for_finding = "LINK_CONGESTION"
            elif f.anomaly_type in {"PACKET_LOSS_ELEVATED", "PACKET_LOSS_ANOMALY"}:
                cat_for_finding = (
                    "LINK_CONGESTION" if max_util >= 85.0 else "PACKET_LOSS_DEGRADATION"
                )
            elif f.anomaly_type in {
                "SEVERE_LATENCY_SPIKE",
                "LATENCY_ANOMALY",
                "GATEWAY_LATENCY_ANOMALY",
                "JITTER_ANOMALY",
            }:
                cat_for_finding = (
                    "LINK_CONGESTION" if max_util >= 85.0 else "TARGET_SERVICE_FAILURE"
                )

            metric_name = top_feat[0] if top_feat else f.anomaly_type.lower()
            obs_val = str(f.observed_snapshot.get(metric_name, f.anomaly_score))
            base_meds = f.baseline_snapshot.get("medians", {})
            base_val = (
                str(base_meds[metric_name])
                if isinstance(base_meds, dict) and metric_name in base_meds
                else None
            )
            add_ev(
                key=f"finding:{idx}:{f.device_id}:{f.anomaly_type}",
                cat=cat_for_finding,
                ev_type=f.detector_method,
                metric_name=metric_name[:64],
                observed=obs_val[:128],
                baseline=base_val[:128] if base_val is not None else None,
                sigma=top_sigma,
                weight=f.anomaly_score,
                summary=(
                    f"{f.detector_method} detected {f.anomaly_type} on {f.device_id} "
                    f"(score={f.anomaly_score:.2f}, severity={f.severity})."
                ),
                recorded_at=f.detected_at,
                metric_id=f.metric_id,
            )

        # Compute deterministic 7-class scores & corroboration ratios
        scores: dict[RootCauseCategoryName, float] = {k: 0.0 for k in ev_by_cat}
        corrob_ratios: dict[RootCauseCategoryName, float] = {k: 0.0 for k in ev_by_cat}

        # 1. DNS_RESOLUTION_FAILURE
        if (
            dns_fail_samples
            or dns_slow_samples
            or any(
                f.anomaly_type in {"DNS_FAILURE_SIGNAL", "DNS_LATENCY_ANOMALY"} for f in findings
            )
        ):
            s_dns = 0.72 if dns_fail_samples else 0.54
            corrob_hits = 1
            if gw_healthy:
                s_dns += 0.14
                corrob_hits += 1
            if not down_samples:
                s_dns += 0.06
                corrob_hits += 1
            else:
                s_dns = max(0.30, s_dns - 0.24)
                counter_notes["DNS_RESOLUTION_FAILURE"].append(
                    "Concurrent total connectivity loss observed; DNS may be a secondary symptom."
                )
            scores["DNS_RESOLUTION_FAILURE"] = round(min(0.98, s_dns), 3)
            corrob_ratios["DNS_RESOLUTION_FAILURE"] = round(corrob_hits / 3.0, 3)

        # 2. LOCAL_GATEWAY_FAILURE
        if gw_bad_samples or gw_loss_bad:
            s_gw = 0.74 if gw_loss_bad else 0.50
            corrob_hits = 1
            if down_samples or dns_fail_samples:
                s_gw += 0.16
                corrob_hits += 1
            if blast_radius.suspected_root_entity in {"default_gateway"} or (
                topology is not None
                and any(
                    n.is_gateway and n.node_key == blast_radius.suspected_root_entity
                    for n in topology.nodes
                )
            ):
                s_gw += 0.06
                corrob_hits += 1
            scores["LOCAL_GATEWAY_FAILURE"] = round(min(0.98, s_gw), 3)
            corrob_ratios["LOCAL_GATEWAY_FAILURE"] = round(corrob_hits / 3.0, 3)

        # 3. UPSTREAM_WAN_OUTAGE
        has_ip_outage_finding = any(
            f.anomaly_type == "TOTAL_CONNECTIVITY_LOSS" for f in findings
        ) and (bool(down_samples) or not dns_fail_samples)
        if down_samples or has_ip_outage_finding:
            s_wan = 0.70 if not gw_bad_samples else 0.42
            corrob_hits = 1
            if gw_healthy:
                s_wan += 0.14
                corrob_hits += 1
            if (
                len(blast_radius.affected_node_keys) >= 2
                or blast_radius.suspected_root_entity == "upstream_wan"
            ):
                s_wan += 0.10
                corrob_hits += 1
            if gw_bad_samples:
                counter_notes["UPSTREAM_WAN_OUTAGE"].append(
                    "Local gateway loss/latency also elevated; gateway failure is more likely."
                )
            scores["UPSTREAM_WAN_OUTAGE"] = round(min(0.98, s_wan), 3)
            corrob_ratios["UPSTREAM_WAN_OUTAGE"] = round(corrob_hits / 3.0, 3)

        # 4. LINK_CONGESTION
        if max_util >= 85.0 or any(
            f.anomaly_type in {"LINK_SATURATION", "THROUGHPUT_UTILIZATION_ANOMALY"}
            for f in findings
        ):
            s_cong = 0.68 if max_util >= 85.0 else 0.52
            corrob_hits = 1
            if max_lat >= 40.0 or max_jitter >= 5.0:
                s_cong += 0.16
                corrob_hits += 1
            if max_loss >= 1.0:
                s_cong += 0.10
                corrob_hits += 1
            scores["LINK_CONGESTION"] = round(min(0.98, s_cong), 3)
            corrob_ratios["LINK_CONGESTION"] = round(corrob_hits / 3.0, 3)

        # 5. PACKET_LOSS_DEGRADATION (non-congested loss)
        if (5.0 <= max_loss < 95.0) or any(
            f.anomaly_type in {"PACKET_LOSS_ELEVATED", "PACKET_LOSS_ANOMALY"} for f in findings
        ):
            s_loss = 0.74 if max_util < 75.0 else 0.46
            corrob_hits = 1
            if max_util < 75.0:
                s_loss += 0.12
                corrob_hits += 1
            else:
                counter_notes["PACKET_LOSS_DEGRADATION"].append(
                    f"High link utilization ({max_util:.1f}%) indicates congestion tail drop."
                )
            if gw_healthy and not dns_fail_samples:
                s_loss += 0.06
                corrob_hits += 1
            scores["PACKET_LOSS_DEGRADATION"] = round(min(0.96, s_loss), 3)
            corrob_ratios["PACKET_LOSS_DEGRADATION"] = round(corrob_hits / 3.0, 3)

        # 6. TARGET_SERVICE_FAILURE (elevated latency/RTT without congestion, DNS, or WAN outage)
        lat_anomalies = [
            f
            for f in findings
            if f.anomaly_type
            in {
                "SEVERE_LATENCY_SPIKE",
                "LATENCY_ANOMALY",
                "GATEWAY_LATENCY_ANOMALY",
                "JITTER_ANOMALY",
            }
        ]
        if lat_anomalies or (max_lat >= 100.0 and not down_samples):
            s_tgt = (
                0.66 if (max_util < 75.0 and not dns_fail_samples and not down_samples) else 0.40
            )
            corrob_hits = 1
            if max_jitter >= 4.0:
                s_tgt += 0.12
                corrob_hits += 1
            if gw_healthy and not dns_fail_samples and max_loss < 5.0:
                s_tgt += 0.10
                corrob_hits += 1
            if max_util >= 85.0:
                counter_notes["TARGET_SERVICE_FAILURE"].append(
                    "Concurrent link saturation points to LINK_CONGESTION instead."
                )
            scores["TARGET_SERVICE_FAILURE"] = round(min(0.94, s_tgt), 3)
            corrob_ratios["TARGET_SERVICE_FAILURE"] = round(corrob_hits / 3.0, 3)

        # Rank non-undetermined candidates
        candidate_cats: list[RootCauseCategoryName] = [
            "DNS_RESOLUTION_FAILURE",
            "LOCAL_GATEWAY_FAILURE",
            "UPSTREAM_WAN_OUTAGE",
            "LINK_CONGESTION",
            "PACKET_LOSS_DEGRADATION",
            "TARGET_SERVICE_FAILURE",
        ]
        ranked = sorted(candidate_cats, key=lambda c: (scores[c], c), reverse=True)
        top_cat = ranked[0]
        top_score = scores[top_cat]
        runner_up_score = scores[ranked[1]]
        margin = top_score - runner_up_score

        missing_notes: list[str] = []
        sample_count = len(samples)
        if sample_count < MIN_SAMPLES_FOR_VERDICT:
            missing_notes.append(
                f"Only {sample_count} telemetry samples available "
                f"(minimum {MIN_SAMPLES_FOR_VERDICT} recommended for root-cause separation)."
            )
        if not findings:
            missing_notes.append("No confirmed Layer 1 anomalies present in the analysis window.")
        if top_score < MIN_SCORE_THRESHOLD:
            missing_notes.append(
                f"Strongest hypothesis score ({top_score:.2f}) is below minimum threshold "
                f"({MIN_SCORE_THRESHOLD:.2f})."
            )
        elif margin < MIN_RUNNER_UP_MARGIN:
            missing_notes.append(
                f"Competing hypotheses ({top_cat} vs {ranked[1]}) are within {margin:.2f} score "
                "margin; collect additional probe samples to disambiguate."
            )

        # Apply explicit UNDETERMINED_INSUFFICIENT_EVIDENCE gate (NP-P6-04 §3, ADR-026)
        if (
            sample_count < MIN_SAMPLES_FOR_VERDICT
            or not findings
            or top_score < MIN_SCORE_THRESHOLD
            or margin < MIN_RUNNER_UP_MARGIN
        ):
            primary_cat: RootCauseCategoryName = "UNDETERMINED_INSUFFICIENT_EVIDENCE"
            signal_strength = round(min(0.40, top_score * 0.5), 3)
            corrob_score = 0.25 if findings else 0.0
        else:
            primary_cat = top_cat
            signal_strength = round(min(1.0, top_score * 0.7 + min(0.30, margin)), 3)
            corrob_score = corrob_ratios[primary_cat]
            # M62-F04: Surface explicit concurrent-fault caveat when a runner-up is also credible
            if runner_up_score >= 0.70:
                missing_notes.append(
                    f"Concurrent-fault caveat: secondary hypothesis {ranked[1]} also scored "
                    f"{runner_up_score:.2f}; multiple simultaneous network faults may be active "
                    f"alongside {primary_cat}."
                )

        sample_sufficiency = (
            round(
                min(1.0, sample_count / 20.0) * min(1.0, max(1, len(findings)) / 3.0),
                3,
            )
            if findings
            else 0.0
        )

        breakdown = ConfidenceBreakdown(
            signal_strength=signal_strength,
            corroborating_checks=corrob_score,
            topology_consistency=blast_radius.topology_consistency,
            sample_sufficiency=sample_sufficiency,
        )
        # ADR-031: Evidence-Strength Composite Score (explicitly NOT a calibrated probability)
        composite_score = round(
            max(
                0.0,
                min(
                    1.0,
                    0.35 * breakdown.signal_strength
                    + 0.30 * breakdown.corroborating_checks
                    + 0.20 * breakdown.topology_consistency
                    + 0.15 * breakdown.sample_sufficiency,
                ),
            ),
            3,
        )

        # Ensure at least one summary evidence row exists if samples were provided
        if not evidence_items and samples:
            add_ev(
                key="summary:window",
                cat="UNDETERMINED_INSUFFICIENT_EVIDENCE",
                ev_type="WINDOW_SUMMARY",
                metric_name="latency_avg_ms",
                observed=f"{med_lat:.2f} ms",
                baseline=None,
                sigma=None,
                weight=0.2,
                summary=f"Analyzed {sample_count} samples with no confirmed anomalies.",
                recorded_at=now,
            )

        hypotheses = [
            RootCauseHypothesis(
                category=cat,
                score=scores[cat],
                supporting_evidence_ids=ev_by_cat[cat],
                counter_evidence_notes=counter_notes[cat],
            )
            for cat in ranked[:3]
            if scores[cat] > 0.0
        ]
        if primary_cat == "UNDETERMINED_INSUFFICIENT_EVIDENCE":
            hypotheses.insert(
                0,
                RootCauseHypothesis(
                    category="UNDETERMINED_INSUFFICIENT_EVIDENCE",
                    score=round(max(0.1, 1.0 - top_score), 3),
                    supporting_evidence_ids=ev_by_cat["UNDETERMINED_INSUFFICIENT_EVIDENCE"],
                    counter_evidence_notes=missing_notes,
                ),
            )

        bundle_hash = _compute_bundle_hash(
            source_type=source_type,
            session_id=session_id,
            primary_root_cause=primary_cat,
            confidence_score=composite_score,
            evidence=evidence_items,
            blast_radius=blast_radius,
        )
        resolved_incident_id = incident_id or _deterministic_incident_id(
            source_type, session_id, f"{primary_cat}:{blast_radius.suspected_root_entity}"
        )

        return DiagnosticEvidenceBundle(
            incident_id=resolved_incident_id,
            source_type=source_type,
            session_id=session_id,
            severity=_max_severity(findings, primary_cat),
            title=_build_title(primary_cat, blast_radius, source_type),
            primary_root_cause=primary_cat,
            confidence_score=composite_score,
            is_calibrated_probability=False,
            confidence_breakdown=breakdown,
            hypotheses=hypotheses[:3],
            blast_radius=blast_radius,
            evidence=evidence_items,
            evidence_bundle_hash=bundle_hash,
            missing_telemetry_notes=missing_notes,
            evaluated_at=now,
        )
