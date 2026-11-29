from typing import Any, Dict, List


DEFAULT_WEIGHTS = {
    "classifier": 0.45,
    "anomaly": 0.35,
    "rules": 0.20,
}

DEFAULT_THRESHOLDS = {
    "low_max": 24.0,
    "medium_max": 49.0,
    "high_max": 74.0,
    "monitor_min": 25.0,
    "suspicious_min": 45.0,
    "high_risk_min": 65.0,
    "critical_min": 80.0,
}


def compute_rule_component_score(rule_hits: List[Dict[str, Any]]) -> float:
    """
    Aggregate rule hits to a [0, 100] component score without double-counting
    multiple hits in the exact same category (take max per category + 35% of secondary hits).
    """
    if not rule_hits:
        return 0.0

    by_category: Dict[str, List[float]] = {}
    for hit in rule_hits:
        cat = str(hit.get("category", "general"))
        by_category.setdefault(cat, []).append(float(hit.get("score_contribution", 0.0)))

    total = 0.0
    for scores in by_category.values():
        sorted_scores = sorted(scores, reverse=True)
        total += sorted_scores[0] + 0.35 * sum(sorted_scores[1:])

    return round(min(100.0, max(0.0, total)), 2)


def calculate_unified_risk(
    classifier_result: Dict[str, Any],
    anomaly_result: Dict[str, Any],
    rule_hits: List[Dict[str, Any]],
    weights: Dict[str, float] | None = None,
    thresholds: Dict[str, float] | None = None,
) -> Dict[str, Any]:
    """
    Combine supervised classification probability, behavioral anomaly score, and rule hits
    into a unified [0, 100] risk score, severity, and decision label.

    Formula:
      raw_score = w_clf * (attack_probability * 100)
                + w_anom * (anomaly_score * 100)
                + w_rule * rule_component_score
    Weights are normalized across available components so missing models do not collapse scoring.
    """
    w = dict(DEFAULT_WEIGHTS)
    if weights:
        w.update({k: float(v) for k, v in weights.items() if k in w})

    t = dict(DEFAULT_THRESHOLDS)
    if thresholds:
        t.update({k: float(v) for k, v in thresholds.items()})

    clf_available = bool(classifier_result.get("available", False))
    anom_available = bool(anomaly_result.get("available", False))

    active_weights = {
        "classifier": w["classifier"] if clf_available else 0.0,
        "anomaly": w["anomaly"] if anom_available else 0.0,
        "rules": w["rules"],
    }
    weight_sum = sum(active_weights.values())
    if weight_sum <= 0:
        active_weights = {"classifier": 0.0, "anomaly": 0.0, "rules": 1.0}
        weight_sum = 1.0

    norm_w = {k: v / weight_sum for k, v in active_weights.items()}

    clf_component = float(classifier_result.get("attack_probability", 0.0)) * 100.0
    anom_component = float(anomaly_result.get("anomaly_score", 0.0)) * 100.0
    rule_component = compute_rule_component_score(rule_hits)

    base_score = (
        norm_w["classifier"] * clf_component
        + norm_w["anomaly"] * anom_component
        + norm_w["rules"] * rule_component
    )

    # Strong consensus boost only when >=2 independent signals agree strongly, capped safely at 100
    strong_signals = sum(
        [
            1 if clf_component >= 75.0 else 0,
            1 if anom_component >= 70.0 else 0,
            1 if rule_component >= 50.0 else 0,
        ]
    )
    if strong_signals >= 2:
        base_score = max(base_score, min(100.0, base_score + 10.0 * (strong_signals - 1)))

    # Ensure single isolated medium rule doesn't inflate benign traffic to critical
    risk_score = round(min(100.0, max(0.0, base_score)), 2)

    if risk_score <= t["low_max"]:
        severity = "LOW"
    elif risk_score <= t["medium_max"]:
        severity = "MEDIUM"
    elif risk_score <= t["high_max"]:
        severity = "HIGH"
    else:
        severity = "CRITICAL"

    if risk_score >= t["critical_min"]:
        decision = "CRITICAL"
    elif risk_score >= t["high_risk_min"]:
        decision = "HIGH_RISK"
    elif risk_score >= t["suspicious_min"]:
        decision = "SUSPICIOUS"
    elif risk_score >= t["monitor_min"]:
        decision = "MONITOR"
    else:
        decision = "NORMAL"

    return {
        "risk_score": risk_score,
        "severity": severity,
        "decision": decision,
        "components": {
            "classifier_score": round(clf_component, 2),
            "anomaly_score": round(anom_component, 2),
            "rule_score": round(rule_component, 2),
            "effective_weights": {k: round(v, 3) for k, v in norm_w.items()},
        },
    }
