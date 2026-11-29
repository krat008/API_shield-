from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import get_db
from app.ml.model_loader import model_loader
from app.services.simulation_service import simulation_manager

router = APIRouter(prefix="/api/health", tags=["Health"])


@router.get("")
def get_health(db: Session = Depends(get_db)):
    db_status = "healthy"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_status = "unhealthy"

    ml_status = model_loader.status()
    sim_status = simulation_manager.status()
    models_ready = ml_status["classifier_loaded"] and ml_status["anomaly_loaded"]

    return {
        "status": "ok" if (db_status == "healthy" and models_ready) else "degraded",
        "version": settings.APP_VERSION,
        "environment": settings.APP_ENV,
        "database_status": db_status,
        "ml_model_status": "ready" if models_ready else "degraded",
        "active_model_version": f"{ml_status['classifier_version']}+{ml_status['anomaly_version']}",
        "classifier_type": ml_status["classifier_type"],
        "synthetic_trained": ml_status["classifier_synthetic"],
        "simulation_status": "active" if sim_status["active"] else "idle",
    }


@router.get("/ready")
def readiness_check(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    ml_status = model_loader.status()
    return {
        "ready": bool(ml_status["classifier_loaded"] and ml_status["anomaly_loaded"]),
        "classifier_loaded": ml_status["classifier_loaded"],
        "anomaly_loaded": ml_status["anomaly_loaded"],
    }


@router.get("/live")
def liveness_check():
    return {"live": True, "service": settings.APP_NAME}
