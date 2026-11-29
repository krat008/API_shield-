from datetime import datetime, timezone
from typing import Optional
from sqlalchemy.orm import Session

from app.ml.model_loader import model_loader
from app.models.database_models import ModelRegistry


def activate_model_version(db: Session, model: ModelRegistry) -> ModelRegistry:
    """
    Activate a successfully trained model (READY or ACTIVE) and deactivate
    previously active models of the same family (classifier vs anomaly).
    """
    if model.status not in {"READY", "ACTIVE"}:
        raise ValueError(f"Only READY/ACTIVE models can be activated (current status: {model.status}).")

    classifier_types = {"random_forest", "logistic_regression"}
    if model.model_type in classifier_types:
        peers = (
            db.query(ModelRegistry)
            .filter(ModelRegistry.model_type.in_(list(classifier_types)), ModelRegistry.is_active.is_(True))
            .all()
        )
        loaded = model_loader.load_classifier(model.artifact_path)
    else:
        peers = (
            db.query(ModelRegistry)
            .filter(ModelRegistry.model_type == model.model_type, ModelRegistry.is_active.is_(True))
            .all()
        )
        loaded = model_loader.load_anomaly_model(model.artifact_path)

    if not loaded:
        raise FileNotFoundError(f"Model artifact missing at {model.artifact_path}")

    for peer in peers:
        peer.is_active = False
        if peer.status == "ACTIVE":
            peer.status = "READY"

    model.is_active = True
    model.status = "ACTIVE"
    model.activated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(model)
    return model


def archive_model_version(db: Session, model: ModelRegistry) -> ModelRegistry:
    if model.is_active:
        raise ValueError("Cannot archive a currently active model. Activate another model first.")
    model.status = "ARCHIVED"
    model.archived_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(model)
    return model


def load_active_models_into_memory(db: Session) -> None:
    classifier_types = {"random_forest", "logistic_regression"}
    active_clf: Optional[ModelRegistry] = (
        db.query(ModelRegistry)
        .filter(ModelRegistry.model_type.in_(list(classifier_types)), ModelRegistry.is_active.is_(True))
        .order_by(ModelRegistry.created_at.desc())
        .first()
    )
    if active_clf:
        model_loader.load_classifier(active_clf.artifact_path)

    active_anom: Optional[ModelRegistry] = (
        db.query(ModelRegistry)
        .filter(ModelRegistry.model_type == "isolation_forest", ModelRegistry.is_active.is_(True))
        .order_by(ModelRegistry.created_at.desc())
        .first()
    )
    if active_anom:
        model_loader.load_anomaly_model(active_anom.artifact_path)
