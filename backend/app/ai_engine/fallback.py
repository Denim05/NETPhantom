"""PhantomAI Layer 4A — Deterministic Offline Formatter & Evidence-Retrieval Q&A (Milestone 6.2).

Implements `NP-P6-04` §4 & `ADR-027`:
- 100% self-contained pure-Python explanation & Q&A engine requiring ZERO external network
  calls or optional AI SDKs.
- Always preserves exact `REAL_AGENT` / `SIMULATED_ENGINE` provenance labeling, cites only
  validated `DiagnosticEvidenceBundle` evidence IDs, recommends strictly read-only operator
  verification steps, and discloses that `confidence_score` is an uncalibrated evidence-strength
  composite score (`ADR-031`).
"""

from __future__ import annotations

import time

from app.ai_engine.schemas import (
    AIExplanationTypeName,
    DiagnosticEvidenceBundle,
    GeminiExplanationOutput,
    PhantomAIExplanationResult,
    RootCauseCategoryName,
    ScopedChatAnswer,
)

_READ_ONLY_STEPS: dict[RootCauseCategoryName, list[str]] = {
    "DNS_RESOLUTION_FAILURE": [
        "Verify DNS resolver reachability using read-only query: `nslookup example.com <dns_ip>`.",
        "Compare response latency against a secondary resolver "
        "(`nslookup example.com 1.1.1.1`) to isolate local resolver failure.",
        "Confirm default gateway ICMP reachability (`ping -n 5 <gateway_ip>`) "
        "to rule out first-hop loss.",
        "Inspect DNS service health logs and resolver timeout counters on the suspected DNS node.",
    ],
    "LOCAL_GATEWAY_FAILURE": [
        "Run a bounded ICMP check to the default gateway (`ping -n 10 <gateway_ip>`) "
        "to confirm first-hop loss or latency spikes.",
        "Inspect local NIC link state, speed/duplex, and interface errors "
        "(`netsh interface show interface`).",
        "Check whether sibling hosts on the same subnet observe identical gateway RTT degradation.",
        "Review gateway CPU, ARP table saturation, and uplink status in read-only telemetry.",
    ],
    "UPSTREAM_WAN_OUTAGE": [
        "Confirm local gateway reachability remains healthy (`ping -n 5 <gateway_ip>`) "
        "while external destinations fail.",
        "Run a read-only path trace (`tracert -d 1.1.1.1`) to identify "
        "the first unresponsive upstream hop.",
        "Verify reachability across multiple independent external IP targets "
        "to distinguish WAN outage from single-host failure.",
        "Check upstream WAN router interface state and ISP status notifications.",
    ],
    "LINK_CONGESTION": [
        "Inspect interface utilization and queue-drop counters on the suspected link or router.",
        "Correlate peak throughput windows with latency and jitter spikes in Telemetry Series.",
        "Verify whether non-congested parallel paths or sibling branches stay at normal latency.",
        "Review top bandwidth consumers on the saturated segment before planning QoS changes.",
    ],
    "PACKET_LOSS_DEGRADATION": [
        "Measure sustained packet loss across intermediate hops (`tracert` / bounded ICMP) "
        "while confirming link utilization is below saturation.",
        "Check physical link or wireless signal quality, CRC errors, "
        "and duplex mismatches on the affected segment.",
        "Compare packet loss on this path against a peer target to isolate the impaired link.",
        "Continue monitoring over 20+ cycles to distinguish transient noise from persistent loss.",
    ],
    "TARGET_SERVICE_FAILURE": [
        "Verify default gateway and DNS resolution remain healthy while querying the target.",
        "Compare latency and reachability of the affected target against a healthy peer server.",
        "Check target service health endpoints and host resource utilization in monitoring.",
        "Capture a bounded path trace to confirm whether delay occurs at the destination edge.",
    ],
    "UNDETERMINED_INSUFFICIENT_EVIDENCE": [
        "Collect additional telemetry cycles (recommended >= 20 baseline samples) "
        "before concluding a single root cause.",
        "Run bounded read-only gateway, DNS, and external reachability probes "
        "to separate local vs. upstream symptoms.",
        "Review all ranked competing hypotheses and their counter-evidence notes in Tier 3.",
        "Verify whether the observed signal reflects a transient spike or a sustained fault.",
    ],
}

_CATEGORY_DESCRIPTIONS: dict[RootCauseCategoryName, str] = {
    "DNS_RESOLUTION_FAILURE": (
        "DNS resolution errors or severe DNS latency spikes with intact local gateway connectivity"
    ),
    "LOCAL_GATEWAY_FAILURE": (
        "first-hop default gateway packet loss or RTT degradation affecting downstream flows"
    ),
    "UPSTREAM_WAN_OUTAGE": (
        "upstream WAN or core routing outage causing external unreachability beyond the gateway"
    ),
    "LINK_CONGESTION": (
        "high link utilization (>= 85%) driving queueing latency, jitter, and tail packet drops"
    ),
    "PACKET_LOSS_DEGRADATION": "sustained packet loss occurring without link bandwidth saturation",
    "TARGET_SERVICE_FAILURE": (
        "elevated latency or unreachability isolated to a destination service or path"
    ),
    "UNDETERMINED_INSUFFICIENT_EVIDENCE": (
        "insufficient or competing observable signals to isolate a single root cause"
    ),
}


def render_explanation_markdown(
    bundle: DiagnosticEvidenceBundle,
    output: GeminiExplanationOutput,
    *,
    generation_mode: str,
) -> str:
    """Render a clean, evidence-cited Markdown report from validated Layer 4 output."""
    prov_label = (
        "SIMULATED NETWORK (PhantomSim)"
        if bundle.source_type == "SIMULATED_ENGINE"
        else "REAL LOCAL AGENT"
    )
    lines = [
        f"## {bundle.title}",
        "",
        f"- **Provenance:** `{bundle.source_type}` ({prov_label})",
        f"- **Primary Root Cause (Layer 3 Deterministic):** `{bundle.primary_root_cause}`",
        f"- **Evidence-Strength Composite Score:** `{bundle.confidence_score:.3f}` "
        "*(uncalibrated composite score — not a probability of correctness)*",
        f"- **Suspected Root Entity:** `{bundle.blast_radius.suspected_root_entity}` "
        f"(affected nodes: {len(bundle.blast_radius.affected_node_keys)})",
        f"- **Explanation Mode:** `{generation_mode}`",
        "",
        "### Executive Summary",
        output.executive_summary,
        "",
        "### Technical Analysis",
        output.technical_explanation,
        "",
        "### Read-Only Verification Steps",
    ]
    for idx, step in enumerate(output.troubleshooting_steps, start=1):
        lines.append(f"{idx}. {step}")

    if output.limitations_and_caveats:
        lines.extend(["", "### Limitations & Caveats"])
        for cav in output.limitations_and_caveats:
            lines.append(f"- {cav}")

    return "\n".join(lines)


def build_deterministic_explanation(
    bundle: DiagnosticEvidenceBundle,
    *,
    explanation_type: AIExplanationTypeName = "ROOT_CAUSE_SUMMARY",
    fallback_reason: str | None = None,
) -> PhantomAIExplanationResult:
    """Generate a complete, evidence-cited deterministic explanation with zero external calls."""
    t0 = time.perf_counter()
    prov_text = (
        "simulated PhantomSim network"
        if bundle.source_type == "SIMULATED_ENGINE"
        else "real local monitoring agent"
    )
    desc = _CATEGORY_DESCRIPTIONS[bundle.primary_root_cause]
    cited_ids = [e.evidence_id for e in bundle.evidence[:6]]

    exec_summary = (
        f"[{bundle.source_type}] Deterministic Layer 3 analysis classified this {bundle.severity} "
        f"incident on the {prov_text} as {bundle.primary_root_cause} (evidence-strength score "
        f"{bundle.confidence_score:.3f}, root: {bundle.blast_radius.suspected_root_entity}). "
        f"Observable telemetry indicates {desc}."
    )[:1200]

    ev_lines = [
        f"- [{e.evidence_id}] {e.metric_name}={e.observed_value}"
        + (f" (baseline {e.baseline_value})" if e.baseline_value else "")
        + (f" [{e.deviation_sigma:+.2f}σ]" if e.deviation_sigma is not None else "")
        + f": {e.summary_text}"
        for e in bundle.evidence[:6]
    ]
    bd = bundle.confidence_breakdown
    tech_parts = [
        f"Correlation & Blast Radius: NetworkX isolated "
        f"`{bundle.blast_radius.suspected_root_entity}` "
        f"({bundle.blast_radius.suspected_root_type}) with topology consistency "
        f"{bundle.blast_radius.topology_consistency:.2f} across "
        f"{len(bundle.blast_radius.affected_node_keys)} affected node(s).",
        f"Evidence-Strength Breakdown: signal_strength={bd.signal_strength:.2f}, "
        f"corroborating_checks={bd.corroborating_checks:.2f}, "
        f"topology_consistency={bd.topology_consistency:.2f}, "
        f"sample_sufficiency={bd.sample_sufficiency:.2f}.",
    ]
    if ev_lines:
        tech_parts.append("Cited Observable Evidence:\n" + "\n".join(ev_lines))
    tech_explanation = "\n\n".join(tech_parts)[:3000]

    steps = list(_READ_ONLY_STEPS[bundle.primary_root_cause])
    caveats = [
        "Evidence-strength composite score is an uncalibrated heuristic, "
        "not a statistical probability of correctness (ADR-031).",
        "All recommended steps are read-only operator checks; "
        "NetPhantom never executes autonomous remediation.",
    ]
    if bundle.source_type == "SIMULATED_ENGINE":
        caveats.append(
            "This incident originates from SIMULATED_ENGINE telemetry and "
            "does not represent a real-world network outage."
        )
    for note in bundle.missing_telemetry_notes[:3]:
        caveats.append(note)

    structured = GeminiExplanationOutput(
        executive_summary=exec_summary,
        technical_explanation=tech_explanation,
        cited_evidence_ids=cited_ids,
        troubleshooting_steps=steps,
        limitations_and_caveats=caveats,
    )
    markdown = render_explanation_markdown(
        bundle, structured, generation_mode="DETERMINISTIC_FALLBACK"
    )
    elapsed_ms = int(round((time.perf_counter() - t0) * 1000.0))

    return PhantomAIExplanationResult(
        incident_id=bundle.incident_id,
        source_type=bundle.source_type,
        generation_mode="DETERMINISTIC_FALLBACK",
        model_name=None,
        explanation_type=explanation_type,
        evidence_bundle_hash=bundle.evidence_bundle_hash,
        structured_output=structured,
        markdown_body=markdown,
        troubleshooting_steps=steps,
        latency_ms=elapsed_ms,
        fallback_reason=fallback_reason,
    )


def answer_chat_deterministic(
    bundle: DiagnosticEvidenceBundle,
    *,
    question: str,
    fallback_reason: str | None = None,
) -> ScopedChatAnswer:
    """Answer an incident-scoped follow-up question deterministically from bundle evidence."""
    t0 = time.perf_counter()
    q_lower = question.lower()
    cited = [e.evidence_id for e in bundle.evidence[:4]]

    if any(k in q_lower for k in ("confidence", "score", "sure", "certain", "why")):
        bd = bundle.confidence_breakdown
        content = (
            f"[{bundle.source_type} · Deterministic Fallback] Primary verdict is "
            f"`{bundle.primary_root_cause}` with an uncalibrated evidence-strength composite score "
            f"of `{bundle.confidence_score:.3f}` (signal={bd.signal_strength:.2f}, "
            f"corroboration={bd.corroborating_checks:.2f}, "
            f"topology={bd.topology_consistency:.2f}, samples={bd.sample_sufficiency:.2f})."
        )
    elif any(k in q_lower for k in ("blast", "affected", "impact", "node", "path", "topology")):
        nodes = ", ".join(bundle.blast_radius.affected_node_keys[:8]) or "none"
        count = len(bundle.blast_radius.affected_node_keys)
        content = (
            f"[{bundle.source_type} · Deterministic Fallback] Suspected root entity is "
            f"`{bundle.blast_radius.suspected_root_entity}` with {count} "
            f"affected node(s): {nodes}."
        )
    elif any(
        k in q_lower for k in ("fix", "step", "troubleshoot", "check", "verify", "what should")
    ):
        steps = _READ_ONLY_STEPS[bundle.primary_root_cause][:3]
        formatted = " ".join(f"({i}) {s}" for i, s in enumerate(steps, start=1))
        content = (
            f"[{bundle.source_type} · Deterministic Fallback] Read-only verification steps for "
            f"`{bundle.primary_root_cause}`: {formatted}"
        )
    else:
        top_ev = (
            "; ".join(f"{e.metric_name}={e.observed_value}" for e in bundle.evidence[:3])
            or "no granular metric rows"
        )
        content = (
            f"[{bundle.source_type} · Deterministic Fallback] Incident `{bundle.title}` is "
            f"classified as `{bundle.primary_root_cause}` (evidence-strength score "
            f"`{bundle.confidence_score:.3f}`, suspected root "
            f"`{bundle.blast_radius.suspected_root_entity}`). Key observed evidence: {top_ev}."
        )

    elapsed_ms = int(round((time.perf_counter() - t0) * 1000.0))
    return ScopedChatAnswer(
        incident_id=bundle.incident_id,
        source_type=bundle.source_type,
        generation_mode="DETERMINISTIC_FALLBACK",
        model_name=None,
        content=content[:3000],
        cited_evidence_ids=cited,
        latency_ms=elapsed_ms,
        fallback_reason=fallback_reason,
    )
