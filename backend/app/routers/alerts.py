import math
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import asc, desc, func, or_
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.database_models import Alert
from app.models.schemas import AlertItem, AlertUpdateInput, PaginatedAlertsResponse
from app.services.alert_service import update_alert_record

router = APIRouter(prefix="/api/alerts", tags=["Alerts & Incidents"])


def _to_alert_item(alert: Alert) -> AlertItem:
    model_ver = alert.request_event.model_version if alert.request_event else None
    return AlertItem(
        id=alert.id,
        alert_uuid=alert.alert_uuid,
        request_event_id=alert.request_event_id,
        created_at=alert.created_at,
        severity=alert.severity,
        attack_category=alert.attack_category,
        risk_score=alert.risk_score,
        source_ip=alert.source_ip,
        endpoint=alert.endpoint,
        title=alert.title,
        description=alert.description,
        detection_reason=alert.detection_reason,
        status=alert.status,
        assigned_to=alert.assigned_to,
        notes=alert.notes,
        resolved_at=alert.resolved_at,
        updated_at=alert.updated_at,
        model_version=model_ver,
    )


@router.get("/stats")
def get_alert_stats(db: Session = Depends(get_db)):
    total = db.query(func.count(Alert.id)).scalar() or 0
    open_count = db.query(func.count(Alert.id)).filter(Alert.status == "OPEN").scalar() or 0
    investigating = db.query(func.count(Alert.id)).filter(Alert.status == "INVESTIGATING").scalar() or 0
    resolved = db.query(func.count(Alert.id)).filter(Alert.status == "RESOLVED").scalar() or 0
    false_pos = db.query(func.count(Alert.id)).filter(Alert.status == "FALSE_POSITIVE").scalar() or 0
    high_critical = (
        db.query(func.count(Alert.id))
        .filter(Alert.severity.in_(["HIGH", "CRITICAL"]), Alert.status.in_(["OPEN", "INVESTIGATING"]))
        .scalar()
        or 0
    )
    return {
        "total": int(total),
        "open": int(open_count),
        "investigating": int(investigating),
        "resolved": int(resolved),
        "false_positive": int(false_pos),
        "high_critical_open": int(high_critical),
    }


@router.get("", response_model=PaginatedAlertsResponse)
def list_alerts(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    sort_by: str = Query(default="created_at"),
    sort_order: str = Query(default="desc"),
    severity: Optional[str] = None,
    status: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    q = db.query(Alert)
    if severity:
        q = q.filter(Alert.severity == severity.upper())
    if status:
        q = q.filter(Alert.status == status.upper())
    if category:
        q = q.filter(Alert.attack_category == category)
    if start_time is not None:
        q = q.filter(Alert.created_at >= start_time)
    if end_time is not None:
        q = q.filter(Alert.created_at <= end_time)
    if search:
        term = f"%{search}%"
        q = q.filter(
            or_(
                Alert.title.ilike(term),
                Alert.endpoint.ilike(term),
                Alert.source_ip.ilike(term),
                Alert.attack_category.ilike(term),
                Alert.detection_reason.ilike(term),
            )
        )

    sort_map = {
        "created_at": Alert.created_at,
        "risk_score": Alert.risk_score,
        "severity": Alert.severity,
        "status": Alert.status,
    }
    sort_col = sort_map.get(sort_by, Alert.created_at)
    order_fn = asc if sort_order.lower() == "asc" else desc

    total = q.count()
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    alerts = q.order_by(order_fn(sort_col), desc(Alert.id)).offset(offset).limit(page_size).all()

    return PaginatedAlertsResponse(
        items=[_to_alert_item(a) for a in alerts],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/{alert_id}", response_model=AlertItem)
def get_alert(alert_id: int, db: Session = Depends(get_db)):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    return _to_alert_item(alert)


@router.patch("/{alert_id}", response_model=AlertItem)
def update_alert(alert_id: int, payload: AlertUpdateInput, db: Session = Depends(get_db)):
    alert = db.query(Alert).filter(Alert.id == alert_id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found.")
    updated = update_alert_record(
        db=db,
        alert=alert,
        status=payload.status,
        assigned_to=payload.assigned_to,
        notes=payload.notes,
    )
    return _to_alert_item(updated)
