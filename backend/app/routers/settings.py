from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.database.connection import get_db
from app.models.database_models import DetectionRule, RequestEvent, Alert, Dataset, ModelRegistry
from app.models.schemas import RuleCreateInput, RuleUpdateInput, SettingsUpdateInput
from app.services.settings_service import (
    get_all_settings,
    reset_settings_to_defaults,
    update_settings,
)

router = APIRouter(prefix="/api", tags=["Settings & Detection Rules"])


def _serialize_rule(r: DetectionRule) -> dict:
    return {
        "id": r.id,
        "rule_uuid": r.rule_uuid,
        "name": r.name,
        "category": r.category,
        "description": r.description,
        "severity": r.severity,
        "enabled": r.enabled,
        "score_contribution": r.score_contribution,
        "configuration": r.configuration_json or {},
        "created_at": r.created_at.isoformat(),
        "updated_at": r.updated_at.isoformat(),
    }


@router.get("/settings")
def read_settings(db: Session = Depends(get_db)):
    cfg = get_all_settings(db)
    cfg["system_info"] = {
        "app_name": settings.APP_NAME,
        "app_version": settings.APP_VERSION,
        "environment": settings.APP_ENV,
        "database_engine": "SQLite + SQLAlchemy 2.x",
        "total_events": db.query(RequestEvent).count(),
        "total_alerts": db.query(Alert).count(),
        "total_datasets": db.query(Dataset).count(),
        "total_models": db.query(ModelRegistry).count(),
    }
    return cfg


@router.patch("/settings")
def patch_settings(payload: SettingsUpdateInput, db: Session = Depends(get_db)):
    try:
        return update_settings(db, payload.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/settings/reset")
def reset_settings(db: Session = Depends(get_db)):
    return reset_settings_to_defaults(db)


@router.get("/rules")
def list_rules(db: Session = Depends(get_db)):
    rules = db.query(DetectionRule).order_by(DetectionRule.id.asc()).all()
    return [_serialize_rule(r) for r in rules]


@router.post("/rules")
def create_rule(payload: RuleCreateInput, db: Session = Depends(get_db)):
    existing = db.query(DetectionRule).filter(DetectionRule.name == payload.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="A rule with this name already exists.")
    rule = DetectionRule(
        name=payload.name,
        category=payload.category,
        description=payload.description,
        severity=payload.severity,
        enabled=payload.enabled,
        score_contribution=payload.score_contribution,
        configuration_json=payload.configuration_json,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return _serialize_rule(rule)


@router.patch("/rules/{rule_id}")
def update_rule(rule_id: int, payload: RuleUpdateInput, db: Session = Depends(get_db)):
    rule = db.query(DetectionRule).filter(DetectionRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found.")
    if payload.description is not None:
        rule.description = payload.description
    if payload.severity is not None:
        rule.severity = payload.severity
    if payload.enabled is not None:
        rule.enabled = payload.enabled
    if payload.score_contribution is not None:
        rule.score_contribution = payload.score_contribution
    if payload.configuration_json is not None:
        rule.configuration_json = payload.configuration_json
    db.commit()
    db.refresh(rule)
    return _serialize_rule(rule)


@router.delete("/rules/{rule_id}")
def delete_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = db.query(DetectionRule).filter(DetectionRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found.")
    db.delete(rule)
    db.commit()
    return {"status": "deleted", "rule_id": rule_id}
