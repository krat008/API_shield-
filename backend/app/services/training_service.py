from datetime import datetime, timezone
import logging
from pathlib import Path
from typing import Any, Dict, Optional
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import SessionLocal
from app.ml.train_anomaly_model import train_isolation_forest_model
from app.ml.train_classifier import train_supervised_model
from app.models.database_models import Dataset, ModelRegistry, TrainingRun
from app.services.experiment_service import get_or_create_experiment, log_to_mlflow_safe
from app.services.model_registry import activate_model_version
from app.websocket.manager import ws_manager

logger = logging.getLogger(__name__)


def _next_version_tag(db: Session, model_type: str) -> str:
    prefix = {"random_forest": "rf", "isolation_forest": "if", "logistic_regression": "lr"}.get(
        model_type, "mdl"
    )
    count = db.query(ModelRegistry).filter(ModelRegistry.model_type == model_type).count()
    return f"{prefix}-v1.{count}.0"


def execute_training_run(run_id: int, auto_activate: bool = False) -> None:
    """Background-safe training runner executing in its own SQLAlchemy session."""
    db: Session = SessionLocal()
    try:
        run = db.query(TrainingRun).filter(TrainingRun.id == run_id).first()
        if not run:
            return

        logs = [f"[{datetime.now(timezone.utc).isoformat()}] Starting {run.model_type} training run {run.run_uuid[:8]}"]
        dataset: Optional[Dataset] = None
        if run.dataset_id:
            dataset = db.query(Dataset).filter(Dataset.id == run.dataset_id).first()
        if not dataset:
            dataset = db.query(Dataset).order_by(Dataset.created_at.desc()).first()

        if not dataset:
            raise ValueError("No dataset available for training.")

        dataset_path = Path(dataset.file_path)
        if not dataset_path.exists():
            raise FileNotFoundError(f"Dataset file not found: {dataset_path}")

        logs.append(f"Using dataset '{dataset.name}' ({dataset.row_count} rows, synthetic={dataset.synthetic_flag})")
        version = run.model_version or _next_version_tag(db, run.model_type)
        run.model_version = version

        if run.model_type in {"random_forest", "logistic_regression"}:
            res = train_supervised_model(
                dataset_path=dataset_path,
                artifact_dir=settings.models_path,
                model_type=run.model_type,
                version=version,
                label_column=dataset.label_column or "label",
                feature_columns=dataset.feature_columns_json or None,
                parameters=run.parameters_json,
                synthetic_trained=dataset.synthetic_flag,
            )
            model_name = (
                "APIShield RandomForest Classifier"
                if run.model_type == "random_forest"
                else "APIShield LogisticRegression Baseline"
            )
        else:
            res = train_isolation_forest_model(
                dataset_path=dataset_path,
                artifact_dir=settings.models_path,
                version=version,
                label_column=dataset.label_column,
                feature_columns=dataset.feature_columns_json or None,
                parameters=run.parameters_json,
                synthetic_trained=dataset.synthetic_flag,
            )
            model_name = "APIShield IsolationForest Detector"

        mlflow_info = log_to_mlflow_safe(
            experiment_name=run.experiment_name,
            run_name=f"{run.model_type}-{version}",
            params=res["parameters"],
            metrics=res["metrics"],
            artifact_path=res["artifact_path"],
        )
        logs.append(f"Training completed in {res['duration_seconds']}s; artifact saved to {res['artifact_path']}")
        logs.append(f"Experiment tracking: {mlflow_info}")

        run.status = "COMPLETED"
        run.training_end = datetime.now(timezone.utc)
        run.duration_seconds = res["duration_seconds"]
        run.parameters_json = res["parameters"]
        run.metrics_json = res["metrics"]
        run.artifact_path = res["artifact_path"]
        run.logs = "\n".join(logs)

        desc_prefix = (
            "Model trained using synthetic demonstration data."
            if dataset.synthetic_flag
            else f"Model trained on uploaded dataset '{dataset.name}'."
        )
        registry_entry = ModelRegistry(
            model_name=model_name,
            model_type=run.model_type,
            version=version,
            training_run_id=run.id,
            dataset_id=dataset.id,
            metrics_json=res["metrics"],
            parameters_json=res["parameters"],
            artifact_path=res["artifact_path"],
            status="READY",
            is_active=False,
            description=desc_prefix,
        )
        db.add(registry_entry)
        db.commit()
        db.refresh(registry_entry)

        if auto_activate:
            activate_model_version(db, registry_entry)

        ws_manager.broadcast_sync(
            "model_status",
            {
                "run_id": run.id,
                "status": run.status,
                "model_type": run.model_type,
                "version": version,
                "active": registry_entry.is_active,
            },
        )
    except Exception as exc:
        logger.exception("Training run %s failed", run_id)
        run = db.query(TrainingRun).filter(TrainingRun.id == run_id).first()
        if run:
            run.status = "FAILED"
            run.training_end = datetime.now(timezone.utc)
            run.logs = f"{run.logs}\nERROR: {str(exc)}"
            db.commit()
            ws_manager.broadcast_sync(
                "model_status",
                {"run_id": run.id, "status": "FAILED", "error": str(exc)[:200]},
            )
    finally:
        db.close()


def create_training_run(
    db: Session,
    model_type: str,
    dataset_id: Optional[int],
    experiment_name: str,
    parameters: Dict[str, Any],
    notes: str = "",
) -> TrainingRun:
    get_or_create_experiment(db, experiment_name)
    if not dataset_id:
        ds = db.query(Dataset).order_by(Dataset.created_at.desc()).first()
        dataset_id = ds.id if ds else None

    version = _next_version_tag(db, model_type)
    run = TrainingRun(
        experiment_name=experiment_name,
        model_type=model_type,
        dataset_id=dataset_id,
        parameters_json=parameters,
        metrics_json={},
        status="TRAINING",
        model_version=version,
        notes=notes,
        logs="Queued training job...",
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run
