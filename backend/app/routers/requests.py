import csv
import io
import math
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import asc, desc, func, or_
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.database_models import RequestEvent
from app.models.schemas import (
    PaginatedRequestsResponse,
    RequestEventDetail,
    RequestEventSummary,
)

router = APIRouter(prefix="/api/requests", tags=["Traffic & Requests"])


def _build_filtered_query(
    db: Session,
    method: Optional[str] = None,
    classification: Optional[str] = None,
    severity: Optional[str] = None,
    endpoint: Optional[str] = None,
    source_ip: Optional[str] = None,
    search: Optional[str] = None,
    min_risk: Optional[float] = None,
    max_risk: Optional[float] = None,
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    simulation_only: Optional[bool] = None,
):
    q = db.query(RequestEvent)
    if method:
        q = q.filter(RequestEvent.method == method.upper())
    if classification:
        q = q.filter(RequestEvent.classifier_label == classification)
    if severity:
        q = q.filter(RequestEvent.severity == severity.upper())
    if endpoint:
        q = q.filter(RequestEvent.endpoint.ilike(f"%{endpoint}%"))
    if source_ip:
        q = q.filter(RequestEvent.source_ip.ilike(f"%{source_ip}%"))
    if min_risk is not None:
        q = q.filter(RequestEvent.risk_score >= min_risk)
    if max_risk is not None:
        q = q.filter(RequestEvent.risk_score <= max_risk)
    if start_time is not None:
        q = q.filter(RequestEvent.timestamp >= start_time)
    if end_time is not None:
        q = q.filter(RequestEvent.timestamp <= end_time)
    if simulation_only is not None:
        q = q.filter(RequestEvent.simulation_flag.is_(simulation_only))
    if search:
        term = f"%{search}%"
        q = q.filter(
            or_(
                RequestEvent.endpoint.ilike(term),
                RequestEvent.source_ip.ilike(term),
                RequestEvent.classifier_label.ilike(term),
                RequestEvent.explanation.ilike(term),
            )
        )
    return q


def _detection_reason(ev: RequestEvent) -> str:
    hits = ev.rule_hits_json or []
    if hits:
        return ", ".join(str(h.get("name", "")) for h in hits[:2])
    if ev.anomaly_detected:
        return f"Behavioral anomaly (score {ev.anomaly_score:.2f})"
    if ev.classifier_label != "Normal":
        return f"ML classification: {ev.classifier_label}"
    return "Within normal baseline"


@router.get("/stats")
def get_request_stats(db: Session = Depends(get_db)):
    total = db.query(func.count(RequestEvent.id)).scalar() or 0
    normal = db.query(func.count(RequestEvent.id)).filter(RequestEvent.classifier_label == "Normal").scalar() or 0
    threats = db.query(func.count(RequestEvent.id)).filter(RequestEvent.classifier_label != "Normal").scalar() or 0
    anomalies = db.query(func.count(RequestEvent.id)).filter(RequestEvent.anomaly_detected.is_(True)).scalar() or 0
    avg_risk = db.query(func.avg(RequestEvent.risk_score)).scalar() or 0.0
    avg_latency = db.query(func.avg(RequestEvent.analysis_latency_ms)).scalar() or 0.0
    return {
        "total": int(total),
        "normal": int(normal),
        "threats": int(threats),
        "anomalies": int(anomalies),
        "avg_risk_score": round(float(avg_risk), 2),
        "avg_latency_ms": round(float(avg_latency), 2),
    }


@router.get("/export")
def export_requests_csv(
    method: Optional[str] = None,
    classification: Optional[str] = None,
    severity: Optional[str] = None,
    endpoint: Optional[str] = None,
    source_ip: Optional[str] = None,
    search: Optional[str] = None,
    min_risk: Optional[float] = None,
    max_risk: Optional[float] = None,
    db: Session = Depends(get_db),
):
    q = _build_filtered_query(
        db,
        method=method,
        classification=classification,
        severity=severity,
        endpoint=endpoint,
        source_ip=source_ip,
        search=search,
        min_risk=min_risk,
        max_risk=max_risk,
    )
    rows = q.order_by(desc(RequestEvent.timestamp)).limit(2000).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "id",
            "event_uuid",
            "timestamp",
            "source_ip",
            "method",
            "endpoint",
            "status_code",
            "request_size",
            "classification",
            "confidence",
            "attack_probability",
            "anomaly_score",
            "anomaly_detected",
            "risk_score",
            "severity",
            "decision",
            "analysis_latency_ms",
            "model_version",
            "simulation_flag",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r.id,
                r.event_uuid,
                r.timestamp.isoformat(),
                r.source_ip,
                r.method,
                r.endpoint,
                r.status_code,
                r.request_size,
                r.classifier_label,
                r.classifier_confidence,
                r.attack_probability,
                r.anomaly_score,
                r.anomaly_detected,
                r.risk_score,
                r.severity,
                r.decision,
                r.analysis_latency_ms,
                r.model_version,
                r.simulation_flag,
            ]
        )

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=apishield_traffic_export.csv"},
    )


@router.get("", response_model=PaginatedRequestsResponse)
def list_requests(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    sort_by: str = Query(default="timestamp"),
    sort_order: str = Query(default="desc"),
    method: Optional[str] = None,
    classification: Optional[str] = None,
    severity: Optional[str] = None,
    endpoint: Optional[str] = None,
    source_ip: Optional[str] = None,
    search: Optional[str] = None,
    min_risk: Optional[float] = None,
    max_risk: Optional[float] = None,
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    simulation_only: Optional[bool] = None,
    db: Session = Depends(get_db),
):
    q = _build_filtered_query(
        db,
        method=method,
        classification=classification,
        severity=severity,
        endpoint=endpoint,
        source_ip=source_ip,
        search=search,
        min_risk=min_risk,
        max_risk=max_risk,
        start_time=start_time,
        end_time=end_time,
        simulation_only=simulation_only,
    )

    sort_map = {
        "timestamp": RequestEvent.timestamp,
        "risk_score": RequestEvent.risk_score,
        "severity": RequestEvent.severity,
        "method": RequestEvent.method,
        "endpoint": RequestEvent.endpoint,
        "source_ip": RequestEvent.source_ip,
        "analysis_latency_ms": RequestEvent.analysis_latency_ms,
        "request_size": RequestEvent.request_size,
    }
    sort_col = sort_map.get(sort_by, RequestEvent.timestamp)
    order_fn = asc if sort_order.lower() == "asc" else desc

    total = q.count()
    total_pages = max(1, math.ceil(total / page_size))
    offset = (page - 1) * page_size
    events = q.order_by(order_fn(sort_col), desc(RequestEvent.id)).offset(offset).limit(page_size).all()

    items = [
        RequestEventSummary(
            id=ev.id,
            event_uuid=ev.event_uuid,
            timestamp=ev.timestamp,
            source_ip=ev.source_ip,
            method=ev.method,
            endpoint=ev.endpoint,
            status_code=ev.status_code,
            request_size=ev.request_size,
            classifier_label=ev.classifier_label,
            classifier_confidence=ev.classifier_confidence,
            attack_probability=ev.attack_probability,
            anomaly_score=ev.anomaly_score,
            anomaly_detected=ev.anomaly_detected,
            risk_score=ev.risk_score,
            severity=ev.severity,
            decision=ev.decision,
            detection_reason=_detection_reason(ev),
            analysis_latency_ms=ev.analysis_latency_ms,
            model_version=ev.model_version,
            simulation_flag=ev.simulation_flag,
        )
        for ev in events
    ]

    return PaginatedRequestsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/{request_id}", response_model=RequestEventDetail)
def get_request_detail(request_id: int, db: Session = Depends(get_db)):
    ev = db.query(RequestEvent).filter(RequestEvent.id == request_id).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Request event not found.")
    return RequestEventDetail(
        id=ev.id,
        event_uuid=ev.event_uuid,
        timestamp=ev.timestamp,
        source_ip=ev.source_ip,
        method=ev.method,
        endpoint=ev.endpoint,
        status_code=ev.status_code,
        request_size=ev.request_size,
        classifier_label=ev.classifier_label,
        classifier_confidence=ev.classifier_confidence,
        attack_probability=ev.attack_probability,
        anomaly_score=ev.anomaly_score,
        anomaly_detected=ev.anomaly_detected,
        risk_score=ev.risk_score,
        severity=ev.severity,
        decision=ev.decision,
        detection_reason=_detection_reason(ev),
        analysis_latency_ms=ev.analysis_latency_ms,
        model_version=ev.model_version,
        simulation_flag=ev.simulation_flag,
        query_string=ev.query_string,
        request_headers_json=ev.request_headers_json or {},
        request_body_preview=ev.request_body_preview,
        user_agent=ev.user_agent,
        requests_per_minute=ev.requests_per_minute,
        failed_auth_count=ev.failed_auth_count,
        endpoint_diversity=ev.endpoint_diversity,
        feature_vector_json=ev.feature_vector_json or {},
        rule_hits_json=ev.rule_hits_json or [],
        explanation=ev.explanation,
        recommended_action=ev.recommended_action,
        created_at=ev.created_at,
    )
