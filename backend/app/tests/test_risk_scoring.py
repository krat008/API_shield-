from app.services.risk_scoring import calculate_unified_risk, compute_rule_component_score


def test_risk_score_bounds_and_severity_mapping():
    low = calculate_unified_risk(
        classifier_result={"available": True, "attack_probability": 0.02},
        anomaly_result={"available": True, "anomaly_score": 0.1},
        rule_hits=[],
    )
    assert 0.0 <= low["risk_score"] <= 24.0
    assert low["severity"] == "LOW"
    assert low["decision"] == "NORMAL"

    critical = calculate_unified_risk(
        classifier_result={"available": True, "attack_probability": 0.98},
        anomaly_result={"available": True, "anomaly_score": 0.92},
        rule_hits=[{"category": "SQL Injection", "score_contribution": 45.0}],
    )
    assert 75.0 <= critical["risk_score"] <= 100.0
    assert critical["severity"] == "CRITICAL"


def test_rule_component_avoids_naive_double_counting():
    same_cat = [
        {"category": "SQL Injection", "score_contribution": 40.0},
        {"category": "SQL Injection", "score_contribution": 40.0},
    ]
    score = compute_rule_component_score(same_cat)
    assert score == 54.0  # 40 + 0.35*40, not 80


def test_missing_models_fallback_to_rules():
    res = calculate_unified_risk(
        classifier_result={"available": False, "attack_probability": 0.0},
        anomaly_result={"available": False, "anomaly_score": 0.0},
        rule_hits=[{"category": "XSS", "score_contribution": 60.0}],
    )
    assert res["risk_score"] == 60.0
    assert res["severity"] == "HIGH"
