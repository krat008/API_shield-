from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
import numpy as np
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.ml.model_loader import model_loader
from app.models.database_models import Alert, Dataset, Feedback, ModelRegistry, RequestEvent
from app.services.simulation_service import simulation_manager


def get_monitoring_overview(db: Session) -> Dict[str, Any]:
    now = datetime.now(timezone.utc)
    one_min_ago = now - timedelta(minutes=1)
    one_hour_ago = now - timedelta(hours=1)

    total_requests = db.query(func.count(RequestEvent.id)).scalar() or 0
    recent_1m = (
        db.query(func.count(RequestEvent.id))
        .filter(RequestEvent.timestamp >= one_min_ago)
        .scalar()
        or 0
    )
    detections_count = (
        db.query(func.count(RequestEvent.id))
        .filter(
            (RequestEvent.classifier_label != "Normal")
            | (RequestEvent.anomaly_detected.is_(True))
            | (RequestEvent.risk_score >= 50.0)
        )
        .scalar()
        or 0
    )
    false_positives = (
        db.query(func.count(Feedback.id))
        .filter(Feedback.feedback_type == "FALSE_POSITIVE")
        .scalar()
        or 0
    ) + (
        db.query(func.count(Alert.id))
        .filter(Alert.status == "FALSE_POSITIVE")
        .scalar()
        or 0
    )

    latencies = [
        float(r[0])
        for r in db.query(RequestEvent.analysis_latency_ms)
        .order_by(RequestEvent.timestamp.desc())
        .limit(500)
        .all()
    ]
    avg_latency = round(float(np.mean(latencies)), 2) if latencies else 0.0
    p95_latency = round(float(np.percentile(latencies, 95)), 2) if len(latencies) >= 5 else None

    # DB health check
    db_healthy = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_healthy = False

    active_clf = (
        db.query(ModelRegistry)
        .filter(ModelRegistry.model_type.in_(["random_forest", "logistic_regression"]), ModelRegistry.is_active.is_(True))
        .first()
    )
    active_anom = (
        db.query(ModelRegistry)
        .filter(ModelRegistry.model_type == "isolation_forest", ModelRegistry.is_active.is_(True))
        .first()
    )
    datasets_count = db.query(func.count(Dataset.id)).scalar() or 0
    latest_dataset = db.query(Dataset).order_by(Dataset.created_at.desc()).first()

    # Recent hourly error/detection rate
    recent_hour_total = (
        db.query(func.count(RequestEvent.id))
        .filter(RequestEvent.timestamp >= one_hour_ago)
        .scalar()
        or 0
    )

    loader_status = model_loader.status()
    sim_status = simulation_manager.status()

    return {
        "total_requests": int(total_requests),
        "requests_per_minute": int(recent_1m),
        "requests_last_hour": int(recent_hour_total),
        "detections_count": int(detections_count),
        "detection_rate_pct": round((detections_count / total_requests) * 100.0, 2) if total_requests else 0.0,
        "average_latency_ms": avg_latency,
        "p95_latency_ms": p95_latency,
        "latency_sample_size": len(latencies),
        "errors_count": 0,
        "false_positive_feedback_count": int(false_positives),
        "database_healthy": db_healthy,
        "model_health": {
            "status": "HEALTHY" if (loader_status["classifier_loaded"] and loader_status["anomaly_loaded"]) else "DEGRADED",
            "classifier_loaded": loader_status["classifier_loaded"],
            "classifier_version": loader_status["classifier_version"],
            "classifier_type": loader_status["classifier_type"],
            "synthetic_trained": loader_status["classifier_synthetic"],
            "classifier_trained_at": active_clf.created_at.isoformat() if active_clf else None,
            "anomaly_loaded": loader_status["anomaly_loaded"],
            "anomaly_version": loader_status["anomaly_version"],
            "anomaly_trained_at": active_anom.created_at.isoformat() if active_anom else None,
        },
        "dataset_status": {
            "total_datasets": int(datasets_count),
            "latest_dataset_name": latest_dataset.name if latest_dataset else None,
            "latest_dataset_synthetic": latest_dataset.synthetic_flag if latest_dataset else None,
        },
        "simulation_status": sim_status,
    }


def get_latency_series(db: Session, limit: int = 40) -> List[Dict[str, Any]]:
    rows = (
        db.query(RequestEvent)
        .order_by(RequestEvent.timestamp.desc())
        .limit(limit)
        .all()
    )
    rows.reverse()
    return [
        {
            "id": r.id,
            "timestamp": r.timestamp.isoformat(),
            "latency_ms": round(float(r.analysis_latency_ms), 2),
            "risk_score": round(float(r.risk_score), 1),
        }
        for r in rows
    ]


def format_prometheus_metrics(db: Session) -> str:
    overview = get_monitoring_overview(db)
    lines = [
        "# HELP apishield_requests_total Total number of API requests analyzed.",
        "# TYPE apishield_requests_total counter",
        f"apishield_requests_total {overview['total_requests']}",
        "# HELP apishield_detections_total Total number of suspicious/anomalous requests detected.",
        "# TYPE apishield_detections_total counter",
        f"apishield_detections_total {overview['detections_count']}",
        "# HELP apishield_analysis_latency_avg_ms Average request analysis latency in milliseconds.",
        "# TYPE apishield_analysis_latency_avg_ms gauge",
        f"apishield_analysis_latency_avg_ms {overview['average_latency_ms']}",
        "# HELP apishield_false_positives_total Total analyst-marked false positives.",
        "# TYPE apishield_false_positives_total counter",
        f"apishield_false_positives_total {overview['false_positive_feedback_count']}",
        "# HELP apishield_model_healthy Whether active ML models are loaded (1=healthy, 0=degraded).",
        "# TYPE apishield_model_healthy gauge",
        f"apishield_model_healthy {1 if overview['model_health']['status'] == 'HEALTHY' else 0}",
        "# HELP apishield_simulation_active Whether traffic simulator is running (1=active, 0=idle).",
        "# TYPE apishield_simulation_active gauge",
        f"apishield_simulation_active {1 if overview['simulation_status']['active'] else 0}",
    ]
    return "\n".join(lines) + "\n"
