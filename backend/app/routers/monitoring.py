from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.routers.dashboard import get_category_distribution, get_traffic_series
from app.services.drift_service import compute_feature_drift
from app.services.monitoring_service import (
    format_prometheus_metrics,
    get_latency_series,
    get_monitoring_overview,
)

router = APIRouter(prefix="/api/monitoring", tags=["Monitoring & Drift"])


@router.get("/overview")
def monitoring_overview(db: Session = Depends(get_db)):
    return get_monitoring_overview(db)


@router.get("/latency")
def monitoring_latency(limit: int = Query(default=40, ge=5, le=200), db: Session = Depends(get_db)):
    return get_latency_series(db, limit=limit)


@router.get("/traffic")
def monitoring_traffic(window: str = Query(default="24h"), db: Session = Depends(get_db)):
    return {
        "traffic_series": get_traffic_series(window=window, db=db),
        "category_distribution": get_category_distribution(window=window, db=db),
    }


@router.get("/model-health")
def monitoring_model_health(db: Session = Depends(get_db)):
    overview = get_monitoring_overview(db)
    return overview["model_health"]


@router.get("/drift")
def monitoring_drift(window_size: int = Query(default=200, ge=10, le=1000), db: Session = Depends(get_db)):
    return compute_feature_drift(db, window_size=window_size)


@router.get("/metrics", response_class=PlainTextResponse)
def prometheus_metrics(db: Session = Depends(get_db)):
    return format_prometheus_metrics(db)
