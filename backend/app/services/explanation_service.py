from typing import Any, Dict, List


ACTION_RECOMMENDATIONS: Dict[str, str] = {
    "SQL Injection": "Validate and parameterize database queries; inspect client IP and block repeated injection probes.",
    "XSS": "Enforce output encoding and strict input sanitization; review Content-Security-Policy headers.",
    "Path Traversal": "Normalize and restrict file paths against an allowlist; reject parent-directory segments.",
    "Command Injection": "Remove shell invocation from request handling; apply strict parameter allowlisting.",
    "Suspicious Authentication": "Apply temporary rate limiting or step-up verification for source IP and inspect auth logs.",
    "Other Suspicious Activity": "Rate-limit excessive traffic from source IP and audit endpoint access patterns.",
    "Normal": "No immediate action required; continue passive telemetry monitoring.",
}


def build_explanation(
    classification: str,
    confidence: float,
    attack_probability: float,
    anomaly_score: float,
    anomaly_detected: bool,
    rule_hits: List[Dict[str, Any]],
    risk_score: float,
    severity: str,
    decision: str,
    features: Dict[str, float],
) -> Dict[str, str]:
    """Produce a concise, transparent human-readable explanation and recommended action."""
    parts: List[str] = []

    if classification == "Normal" and risk_score < 25:
        parts.append(
            f"Request classified as Normal (confidence {confidence * 100:.1f}%, "
            f"attack probability {attack_probability * 100:.1f}%)."
        )
    else:
        parts.append(
            f"Supervised classifier predicted '{classification}' "
            f"(confidence {confidence * 100:.1f}%, attack probability {attack_probability * 100:.1f}%)."
        )

    if anomaly_detected:
        parts.append(
            f"Behavioral IsolationForest flagged an anomaly (normalized score {anomaly_score:.2f}; "
            f"rate={features.get('requests_per_minute', 0):.0f} rpm, "
            f"diversity={int(features.get('endpoint_diversity', 1))} endpoints)."
        )
    else:
        parts.append(f"Behavioral profile within baseline bounds (anomaly score {anomaly_score:.2f}).")

    if rule_hits:
        rule_names = ", ".join(h["name"] for h in rule_hits[:4])
        parts.append(f"Triggered {len(rule_hits)} detection rule(s): {rule_names}.")
    else:
        parts.append("No static detection rules triggered.")

    parts.append(f"Unified risk score: {risk_score:.1f}/100 ({severity} / {decision}).")

    if anomaly_detected and classification == "Normal":
        action = "Review behavioral telemetry (request rate, failed auths, endpoint diversity) and monitor source IP."
    else:
        action = ACTION_RECOMMENDATIONS.get(classification, ACTION_RECOMMENDATIONS["Other Suspicious Activity"])
        if severity == "CRITICAL":
            action = f"URGENT: {action}"

    return {
        "explanation": " ".join(parts),
        "recommended_action": action,
    }
