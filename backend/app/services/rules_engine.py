from typing import Any, Dict, List
from sqlalchemy.orm import Session

from app.models.database_models import DetectionRule


def evaluate_rules(
    db: Session,
    features: Dict[str, float],
    method: str,
    endpoint: str,
) -> List[Dict[str, Any]]:
    """
    Evaluate enabled defensive detection rules against extracted request features.
    Never executes payloads or dynamic code.
    """
    rules = (
        db.query(DetectionRule)
        .filter(DetectionRule.enabled.is_(True))
        .order_by(DetectionRule.id.asc())
        .all()
    )
    hits: List[Dict[str, Any]] = []

    for rule in rules:
        cfg = rule.configuration_json or {}
        rule_type = cfg.get("type", "feature_threshold")
        matched = False
        reason = ""

        if rule_type == "feature_threshold":
            field = str(cfg.get("field", ""))
            operator = str(cfg.get("operator", ">="))
            threshold = float(cfg.get("threshold", 0))
            val = float(features.get(field, 0.0))

            if operator == ">=" and val >= threshold:
                matched = True
            elif operator == ">" and val > threshold:
                matched = True
            elif operator == "==" and val == threshold:
                matched = True

            if matched:
                reason = f"{field} observed at {val:g} (threshold {operator} {threshold:g})"

        elif rule_type == "auth_abuse":
            min_failed = float(cfg.get("min_failed_auth", 5))
            min_rpm = float(cfg.get("min_rpm", 30))
            require_auth_ep = bool(cfg.get("require_auth_endpoint", False))
            failed = float(features.get("failed_auth_count", 0.0))
            rpm = float(features.get("requests_per_minute", 0.0))
            is_auth_ep = float(features.get("auth_endpoint_indicator", 0.0)) >= 1.0

            if failed >= min_failed and (not require_auth_ep or is_auth_ep or rpm >= min_rpm):
                matched = True
                reason = f"Failed auth count {int(failed)} with {rpm:.1f} req/min"

        elif rule_type == "unexpected_method":
            blocked_methods = [m.upper() for m in cfg.get("methods", ["DELETE", "TRACE"])]
            sensitive_prefixes = cfg.get("endpoint_prefixes", ["/api/v1/admin", "/api/v1/internal", "/api/v1/keys"])
            if method.upper() in blocked_methods and any(endpoint.lower().startswith(p) for p in sensitive_prefixes):
                matched = True
                reason = f"Sensitive endpoint {endpoint} accessed via {method.upper()}"

        if matched:
            hits.append(
                {
                    "rule_id": rule.rule_uuid[:8],
                    "name": rule.name,
                    "category": rule.category,
                    "severity": rule.severity,
                    "score_contribution": float(rule.score_contribution),
                    "reason": reason or rule.description,
                }
            )

    return hits
