import logging
from pathlib import Path
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from app.config import settings
from app.models.database_models import Experiment

logger = logging.getLogger(__name__)


def ensure_default_experiment(db: Session) -> Experiment:
    exp = db.query(Experiment).filter(Experiment.name == "apishield-default").first()
    if not exp:
        exp = Experiment(
            name="apishield-default",
            description="Default APIShield experiment for threat classification and behavioral anomaly detection.",
        )
        db.add(exp)
        db.commit()
        db.refresh(exp)
    return exp


def get_or_create_experiment(db: Session, name: str, description: str = "") -> Experiment:
    clean_name = name.strip() or "apishield-default"
    exp = db.query(Experiment).filter(Experiment.name == clean_name).first()
    if not exp:
        exp = Experiment(name=clean_name, description=description)
        db.add(exp)
        db.commit()
        db.refresh(exp)
    return exp


def log_to_mlflow_safe(
    experiment_name: str,
    run_name: str,
    params: Dict[str, Any],
    metrics: Dict[str, Any],
    artifact_path: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Attempt to log run to local MLflow tracking store.
    Falls back cleanly if MLflow is disabled or encounters any issue.
    """
    if not settings.ENABLE_MLFLOW:
        return {"mlflow_used": False, "reason": "ENABLE_MLFLOW=false (local DB tracking active)"}

    try:
        import mlflow

        settings.mlflow_path.mkdir(parents=True, exist_ok=True)
        tracking_uri = settings.mlflow_path.as_uri()
        mlflow.set_tracking_uri(tracking_uri)
        mlflow.set_experiment(experiment_name)

        with mlflow.start_run(run_name=run_name) as run:
            safe_params = {k: str(v)[:240] for k, v in params.items()}
            mlflow.log_params(safe_params)

            numeric_metrics = {}
            for k, v in metrics.items():
                if isinstance(v, (int, float)) and v is not None:
                    numeric_metrics[k] = float(v)
            if numeric_metrics:
                mlflow.log_metrics(numeric_metrics)

            if artifact_path and Path(artifact_path).exists():
                mlflow.log_artifact(artifact_path)

            return {
                "mlflow_used": True,
                "mlflow_run_id": run.info.run_id,
                "tracking_uri": tracking_uri,
            }
    except Exception as exc:
        logger.warning("MLflow logging failed, falling back to local SQLite experiment tracking: %s", exc)
        return {"mlflow_used": False, "reason": f"Fallback to local tracker: {str(exc)[:140]}"}
