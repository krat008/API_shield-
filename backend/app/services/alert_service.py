from datetime import datetime, timezone
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from app.models.database_models import Alert, RequestEvent


def maybe_create_alert(
    db: Session,
    event: RequestEvent,
    alert_thresholds: Dict[str, Any],
) -> Optional[Alert]:
    """
    Create a security alert only when configured risk/severity thresholds are met.
    Never creates alerts for normal low-risk requests.
    """
    min_risk = float(alert_thresholds.get("min_risk_score", 50.0))
    anom_risk_min = float(alert_thresholds.get("create_on_anomaly_if_risk_above", 45.0))

    should_alert = (
        event.risk_score >= min_risk
        or (event.anomaly_detected and event.risk_score >= anom_risk_min)
        or event.severity in {"HIGH", "CRITICAL"}
    )
    if not should_alert:
        return None

    rule_names = [h.get("name", "") for h in (event.rule_hits_json or [])]
    reason_parts = [f"Classification={event.classifier_label} ({event.classifier_confidence * 100:.0f}%)"]
    if event.anomaly_detected:
        reason_parts.append(f"Anomaly={event.anomaly_score:.2f}")
    if rule_names:
        reason_parts.append(f"Rules={', '.join(rule_names[:3])}")

    category = (
        event.classifier_label
        if event.classifier_label != "Normal"
        else ("Behavioral Anomaly" if event.anomaly_detected else "Rule Violation")
    )

    alert = Alert(
        request_event_id=event.id,
        severity=event.severity,
        attack_category=category,
        risk_score=event.risk_score,
        source_ip=event.source_ip,
        endpoint=event.endpoint,
        title=f"{event.severity}: {category} on {event.method} {event.endpoint[:80]}",
        description=event.explanation,
        detection_reason=" | ".join(reason_parts),
        status="OPEN",
        notes="",
    )
    db.add(alert)
    db.flush()
    return alert


def update_alert_record(
    db: Session,
    alert: Alert,
    status: Optional[str] = None,
    assigned_to: Optional[str] = None,
    notes: Optional[str] = None,
) -> Alert:
    if status is not None:
        alert.status = status
        if status in {"RESOLVED", "FALSE_POSITIVE"}:
            alert.resolved_at = datetime.now(timezone.utc)
        elif status in {"OPEN", "INVESTIGATING"}:
            alert.resolved_at = None
    if assigned_to is not None:
        alert.assigned_to = assigned_to.strip() or None
    if notes is not None:
        alert.notes = notes
    db.commit()
    db.refresh(alert)
    return alert
