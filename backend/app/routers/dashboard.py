from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.ml.model_loader import model_loader
from app.models.database_models import Alert, RequestEvent
from app.services.simulation_service import simulation_manager

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard Analytics"])


def _resolve_window(window: str, start_time: Optional[datetime], end_time: Optional[datetime]):
    now = end_time or datetime.now(timezone.utc)
    if start_time:
        return start_time, now
    mapping = {
        "15m": timedelta(minutes=15),
        "1h": timedelta(hours=1),
        "24h": timedelta(hours=24),
        "7d": timedelta(days=7),
        "all": timedelta(days=3650),
    }
    delta = mapping.get(window, timedelta(hours=24))
    return now - delta, now


@router.get("/overview")
def get_dashboard_overview(
    window: str = Query(default="24h"),
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    since, until = _resolve_window(window, start_time, end_time)
    base_q = db.query(RequestEvent).filter(RequestEvent.timestamp >= since, RequestEvent.timestamp <= until)

    total_requests = base_q.count()
    normal_requests = base_q.filter(
        RequestEvent.classifier_label == "Normal",
        RequestEvent.anomaly_detected.is_(False),
        RequestEvent.risk_score < 25.0,
    ).count()
    threats_detected = base_q.filter(
        (RequestEvent.classifier_label != "Normal") | (RequestEvent.risk_score >= 50.0)
    ).count()
    anomalous_requests = base_q.filter(RequestEvent.anomaly_detected.is_(True)).count()
    avg_latency = base_q.with_entities(func.avg(RequestEvent.analysis_latency_ms)).scalar() or 0.0

    open_alerts = db.query(func.count(Alert.id)).filter(Alert.status.in_(["OPEN", "INVESTIGATING"])).scalar() or 0
    high_critical_alerts = (
        db.query(func.count(Alert.id))
        .filter(Alert.status.in_(["OPEN", "INVESTIGATING"]), Alert.severity.in_(["HIGH", "CRITICAL"]))
        .scalar()
        or 0
    )

    recent_events = base_q.order_by(desc(RequestEvent.timestamp), desc(RequestEvent.id)).limit(8).all()
    latest_alerts = (
        db.query(Alert)
        .filter(Alert.severity.in_(["HIGH", "CRITICAL", "MEDIUM"]))
        .order_by(desc(Alert.created_at), desc(Alert.id))
        .limit(6)
        .all()
    )

    ml_status = model_loader.status()
    sim_status = simulation_manager.status()

    return {
        "window": window,
        "metrics": {
            "total_requests": int(total_requests),
            "normal_requests": int(normal_requests),
            "threats_detected": int(threats_detected),
            "anomalous_requests": int(anomalous_requests),
            "open_alerts": int(open_alerts),
            "high_critical_alerts": int(high_critical_alerts),
            "detection_engine_status": "ONLINE" if (ml_status["classifier_loaded"] and ml_status["anomaly_loaded"]) else "DEGRADED",
            "average_latency_ms": round(float(avg_latency), 2),
        },
        "model_health": ml_status,
        "simulation_status": sim_status,
        "recent_events": [
            {
                "id": ev.id,
                "timestamp": ev.timestamp.isoformat(),
                "source_ip": ev.source_ip,
                "method": ev.method,
                "endpoint": ev.endpoint,
                "classification": ev.classifier_label,
                "risk_score": ev.risk_score,
                "severity": ev.severity,
                "simulation_flag": ev.simulation_flag,
            }
            for ev in recent_events
        ],
        "latest_alerts": [
            {
                "id": a.id,
                "created_at": a.created_at.isoformat(),
                "severity": a.severity,
                "attack_category": a.attack_category,
                "risk_score": a.risk_score,
                "source_ip": a.source_ip,
                "endpoint": a.endpoint,
                "status": a.status,
                "title": a.title,
            }
            for a in latest_alerts
        ],
    }


@router.get("/traffic-series")
def get_traffic_series(
    window: str = Query(default="24h"),
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    since, until = _resolve_window(window, start_time, end_time)
    rows = (
        db.query(RequestEvent)
        .filter(RequestEvent.timestamp >= since, RequestEvent.timestamp <= until)
        .order_by(RequestEvent.timestamp.asc())
        .all()
    )
    if not rows:
        return []

    buckets: Dict[str, Dict[str, int]] = {}
    fmt = "%H:%M" if window in {"15m", "1h"} else "%m-%d %H:00"
    for r in rows:
        ts = r.timestamp
        if window == "15m":
            key = ts.strftime("%H:%M")
        elif window == "1h":
            minute_bucket = (ts.minute // 5) * 5
            key = ts.replace(minute=minute_bucket, second=0, microsecond=0).strftime("%H:%M")
        elif window == "7d":
            key = ts.strftime("%m-%d")
        else:
            key = ts.strftime(fmt)

        entry = buckets.setdefault(key, {"normal": 0, "suspicious": 0, "total": 0})
        entry["total"] += 1
        if r.classifier_label == "Normal" and not r.anomaly_detected and r.risk_score < 45:
            entry["normal"] += 1
        else:
            entry["suspicious"] += 1

    return [{"bucket": k, **v} for k, v in buckets.items()]


@router.get("/threat-series")
def get_threat_series(
    window: str = Query(default="24h"),
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    since, until = _resolve_window(window, start_time, end_time)
    rows = (
        db.query(RequestEvent)
        .filter(RequestEvent.timestamp >= since, RequestEvent.timestamp <= until)
        .order_by(RequestEvent.timestamp.asc())
        .all()
    )
    if not rows:
        return []

    buckets: Dict[str, Dict[str, float]] = {}
    for r in rows:
        ts = r.timestamp
        if window == "15m":
            key = ts.strftime("%H:%M")
        elif window == "1h":
            key = ts.replace(minute=(ts.minute // 5) * 5, second=0, microsecond=0).strftime("%H:%M")
        elif window == "7d":
            key = ts.strftime("%m-%d")
        else:
            key = ts.strftime("%m-%d %H:00")

        entry = buckets.setdefault(key, {"threats": 0, "anomalies": 0, "risk_sum": 0.0, "count": 0})
        entry["count"] += 1
        entry["risk_sum"] += float(r.risk_score)
        if r.classifier_label != "Normal" or r.risk_score >= 50:
            entry["threats"] += 1
        if r.anomaly_detected:
            entry["anomalies"] += 1

    return [
        {
            "bucket": k,
            "threats": int(v["threats"]),
            "anomalies": int(v["anomalies"]),
            "avg_risk": round(v["risk_sum"] / max(v["count"], 1), 1),
        }
        for k, v in buckets.items()
    ]


@router.get("/category-distribution")
def get_category_distribution(
    window: str = Query(default="24h"),
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    since, until = _resolve_window(window, start_time, end_time)
    rows = (
        db.query(RequestEvent.classifier_label, func.count(RequestEvent.id))
        .filter(RequestEvent.timestamp >= since, RequestEvent.timestamp <= until)
        .group_by(RequestEvent.classifier_label)
        .all()
    )
    return [{"category": str(label), "count": int(cnt)} for label, cnt in rows]


@router.get("/risk-distribution")
def get_risk_distribution(
    window: str = Query(default="24h"),
    start_time: Optional[datetime] = None,
    end_time: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    since, until = _resolve_window(window, start_time, end_time)
    scores = [
        float(r[0])
        for r in db.query(RequestEvent.risk_score)
        .filter(RequestEvent.timestamp >= since, RequestEvent.timestamp <= until)
        .all()
    ]
    bins: List[Dict[str, object]] = [
        {"range": "0-24 (LOW)", "min": 0, "max": 24.99, "count": 0},
        {"range": "25-49 (MED)", "min": 25, "max": 49.99, "count": 0},
        {"range": "50-74 (HIGH)", "min": 50, "max": 74.99, "count": 0},
        {"range": "75-100 (CRIT)", "min": 75, "max": 100.01, "count": 0},
    ]
    for s in scores:
        for b in bins:
            if float(b["min"]) <= s <= float(b["max"]):
                b["count"] = int(b["count"]) + 1
                break
    return [{"range": b["range"], "count": b["count"]} for b in bins]
