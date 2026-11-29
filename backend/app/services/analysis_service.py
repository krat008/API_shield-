import time
from typing import Any, Dict
from sqlalchemy.orm import Session

from app.models.database_models import RequestEvent
from app.models.schemas import AnalyzeRequestInput
from app.services.alert_service import maybe_create_alert
from app.services.anomaly_service import detect_anomaly
from app.services.classification_service import classify_request
from app.services.explanation_service import build_explanation
from app.services.feature_extraction import extract_features
from app.services.risk_scoring import calculate_unified_risk
from app.services.rules_engine import evaluate_rules
from app.services.settings_service import get_all_settings
from app.utils.security import redact_headers, safe_preview
from app.websocket.manager import ws_manager


def analyze_and_persist(db: Session, payload: AnalyzeRequestInput) -> Dict[str, Any]:
    """
    Execute the complete defensive API request analysis pipeline:
    1. Feature extraction (safe, non-executing)
    2. Supervised classification
    3. Unsupervised behavioral anomaly detection
    4. Defensive rule engine
    5. Unified risk scoring
    6. Explanation & recommendation
    7. Database persistence (RequestEvent + conditional Alert)
    8. WebSocket event notification
    """
    t0 = time.perf_counter()
    app_settings = get_all_settings(db)

    redacted_headers = redact_headers(payload.headers)
    ua = payload.user_agent or redacted_headers.get("User-Agent") or redacted_headers.get("user-agent") or ""

    features = extract_features(
        method=payload.method,
        endpoint=payload.endpoint,
        query_string=payload.query_string,
        headers=redacted_headers,
        body=payload.body,
        user_agent=ua,
        request_size=payload.request_size,
        requests_per_minute=payload.requests_per_minute,
        failed_auth_count=payload.failed_auth_count,
        endpoint_diversity=payload.endpoint_diversity,
    )

    clf_result = classify_request(features)

    sensitivity = float(app_settings.get("anomaly_settings", {}).get("sensitivity_threshold", 0.62))
    anom_result = detect_anomaly(features, sensitivity_threshold=sensitivity)

    rule_hits = evaluate_rules(db, features, payload.method, payload.endpoint)

    risk_result = calculate_unified_risk(
        classifier_result=clf_result,
        anomaly_result=anom_result,
        rule_hits=rule_hits,
        weights=app_settings.get("risk_weights"),
        thresholds=app_settings.get("risk_thresholds"),
    )

    explanation_bundle = build_explanation(
        classification=clf_result["classification"],
        confidence=clf_result["confidence"],
        attack_probability=clf_result["attack_probability"],
        anomaly_score=anom_result["anomaly_score"],
        anomaly_detected=anom_result["anomaly_detected"],
        rule_hits=rule_hits,
        risk_score=risk_result["risk_score"],
        severity=risk_result["severity"],
        decision=risk_result["decision"],
        features=features,
    )

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    max_preview = int(app_settings.get("app_preferences", {}).get("max_body_preview_chars", 1000))
    model_version = f"{clf_result['model_version']}+{anom_result['model_version']}"

    event = RequestEvent(
        source_ip=payload.source_ip,
        method=payload.method,
        endpoint=payload.endpoint,
        query_string=safe_preview(payload.query_string, 2000),
        request_headers_json=redacted_headers,
        request_body_preview=safe_preview(payload.body, max_preview),
        user_agent=safe_preview(ua, 512),
        status_code=payload.status_code,
        request_size=int(features["request_size"]),
        requests_per_minute=float(payload.requests_per_minute),
        failed_auth_count=int(payload.failed_auth_count),
        endpoint_diversity=int(payload.endpoint_diversity),
        feature_vector_json=features,
        classifier_label=clf_result["classification"],
        classifier_confidence=clf_result["confidence"],
        attack_probability=clf_result["attack_probability"],
        anomaly_score=anom_result["anomaly_score"],
        anomaly_detected=anom_result["anomaly_detected"],
        rule_hits_json=rule_hits,
        risk_score=risk_result["risk_score"],
        severity=risk_result["severity"],
        decision=risk_result["decision"],
        explanation=explanation_bundle["explanation"],
        recommended_action=explanation_bundle["recommended_action"],
        analysis_latency_ms=latency_ms,
        model_version=model_version,
        simulation_flag=payload.simulation_flag,
    )
    db.add(event)
    db.flush()

    alert = maybe_create_alert(
        db=db,
        event=event,
        alert_thresholds=app_settings.get("alert_thresholds", {}),
    )
    db.commit()
    db.refresh(event)
    if alert:
        db.refresh(alert)

    ws_manager.broadcast_sync(
        "request_event",
        {
            "id": event.id,
            "event_uuid": event.event_uuid,
            "timestamp": event.timestamp.isoformat(),
            "source_ip": event.source_ip,
            "method": event.method,
            "endpoint": event.endpoint,
            "classification": event.classifier_label,
            "risk_score": event.risk_score,
            "severity": event.severity,
            "decision": event.decision,
            "simulation_flag": event.simulation_flag,
        },
    )
    if alert:
        ws_manager.broadcast_sync(
            "alert_created",
            {
                "id": alert.id,
                "alert_uuid": alert.alert_uuid,
                "severity": alert.severity,
                "attack_category": alert.attack_category,
                "risk_score": alert.risk_score,
                "endpoint": alert.endpoint,
                "status": alert.status,
            },
        )

    return {
        "request_id": event.id,
        "event_uuid": event.event_uuid,
        "timestamp": event.timestamp,
        "classification": event.classifier_label,
        "confidence": event.classifier_confidence,
        "attack_probability": event.attack_probability,
        "class_probabilities": clf_result["class_probabilities"],
        "anomaly_score": event.anomaly_score,
        "anomaly_detected": event.anomaly_detected,
        "rule_hits": rule_hits,
        "risk_score": event.risk_score,
        "severity": event.severity,
        "decision": event.decision,
        "explanation": event.explanation,
        "recommended_action": event.recommended_action,
        "feature_values": features,
        "analysis_latency_ms": event.analysis_latency_ms,
        "model_version": event.model_version,
        "alert_created": alert is not None,
        "alert_id": alert.id if alert else None,
        "simulation_flag": event.simulation_flag,
    }
