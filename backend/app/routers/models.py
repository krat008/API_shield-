from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.ml.model_loader import model_loader
from app.models.database_models import Dataset, ModelRegistry, TrainingRun
from app.models.schemas import TrainModelInput
from app.services.model_registry import activate_model_version, archive_model_version
from app.services.training_service import create_training_run, execute_training_run

router = APIRouter(prefix="/api/models", tags=["ML Models & Registry"])


def _serialize_model(m: ModelRegistry) -> dict:
    return {
        "id": m.id,
        "model_uuid": m.model_uuid,
        "model_name": m.model_name,
        "model_type": m.model_type,
        "version": m.version,
        "training_run_id": m.training_run_id,
        "dataset_id": m.dataset_id,
        "dataset_name": m.dataset.name if m.dataset else None,
        "synthetic_trained": m.dataset.synthetic_flag if m.dataset else True,
        "metrics": m.metrics_json or {},
        "parameters": m.parameters_json or {},
        "artifact_path": m.artifact_path,
        "status": m.status,
        "is_active": m.is_active,
        "description": m.description,
        "created_at": m.created_at.isoformat(),
        "activated_at": m.activated_at.isoformat() if m.activated_at else None,
        "archived_at": m.archived_at.isoformat() if m.archived_at else None,
    }


def _serialize_run(r: TrainingRun) -> dict:
    return {
        "id": r.id,
        "run_uuid": r.run_uuid,
        "experiment_name": r.experiment_name,
        "model_type": r.model_type,
        "dataset_id": r.dataset_id,
        "parameters": r.parameters_json or {},
        "metrics": r.metrics_json or {},
        "status": r.status,
        "training_start": r.training_start.isoformat() if r.training_start else None,
        "training_end": r.training_end.isoformat() if r.training_end else None,
        "duration_seconds": r.duration_seconds,
        "model_version": r.model_version,
        "artifact_path": r.artifact_path,
        "logs": r.logs,
        "notes": r.notes,
        "created_at": r.created_at.isoformat(),
    }


@router.get("")
def list_models(model_type: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(ModelRegistry)
    if model_type:
        q = q.filter(ModelRegistry.model_type == model_type)
    models = q.order_by(desc(ModelRegistry.is_active), desc(ModelRegistry.created_at)).all()
    return [_serialize_model(m) for m in models]


@router.get("/active")
def get_active_models(db: Session = Depends(get_db)):
    active_models = (
        db.query(ModelRegistry)
        .filter(ModelRegistry.is_active.is_(True))
        .order_by(ModelRegistry.model_type.asc())
        .all()
    )
    return {
        "in_memory_status": model_loader.status(),
        "models": [_serialize_model(m) for m in active_models],
    }


@router.get("/compare")
def compare_models(ids: Optional[str] = Query(default=None), db: Session = Depends(get_db)):
    q = db.query(ModelRegistry).filter(ModelRegistry.status.in_(["READY", "ACTIVE"]))
    if ids:
        id_list = [int(x.strip()) for x in ids.split(",") if x.strip().isdigit()]
        if id_list:
            q = q.filter(ModelRegistry.id.in_(id_list))
    models = q.order_by(desc(ModelRegistry.created_at)).limit(10).all()
    return [_serialize_model(m) for m in models]


@router.post("/train")
def start_training(
    payload: TrainModelInput,
    background_tasks: BackgroundTasks,
    sync: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    if payload.dataset_id:
        ds = db.query(Dataset).filter(Dataset.id == payload.dataset_id).first()
        if not ds:
            raise HTTPException(status_code=404, detail="Selected dataset not found.")

    run = create_training_run(
        db=db,
        model_type=payload.model_type,
        dataset_id=payload.dataset_id,
        experiment_name=payload.experiment_name,
        parameters=payload.parameters,
        notes=payload.notes,
    )

    if sync:
        execute_training_run(run.id, auto_activate=False)
        db.refresh(run)
    else:
        background_tasks.add_task(execute_training_run, run.id, False)

    return _serialize_run(run)


@router.get("/train/{run_id}")
def get_training_status(run_id: int, db: Session = Depends(get_db)):
    run = db.query(TrainingRun).filter(TrainingRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Training run not found.")
    return _serialize_run(run)


@router.get("/train/{run_id}/metrics")
def get_training_metrics(run_id: int, db: Session = Depends(get_db)):
    run = db.query(TrainingRun).filter(TrainingRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Training run not found.")
    return {
        "run_id": run.id,
        "status": run.status,
        "model_type": run.model_type,
        "model_version": run.model_version,
        "metrics": run.metrics_json or {},
    }


@router.get("/{model_id}")
def get_model_detail(model_id: int, db: Session = Depends(get_db)):
    model = db.query(ModelRegistry).filter(ModelRegistry.id == model_id).first()
    if not model:
        raise HTTPException(status_code=404, detail="Model not found.")
    return _serialize_model(model)


@router.post("/{model_id}/activate")
def activate_model(model_id: int, db: Session = Depends(get_db)):
    model = db.query(ModelRegistry).filter(ModelRegistry.id == model_id).first()
    if not model:
        raise HTTPException(status_code=404, detail="Model not found.")
    try:
        updated = activate_model_version(db, model)
        return _serialize_model(updated)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{model_id}/archive")
def archive_model(model_id: int, db: Session = Depends(get_db)):
    model = db.query(ModelRegistry).filter(ModelRegistry.id == model_id).first()
    if not model:
        raise HTTPException(status_code=404, detail="Model not found.")
    try:
        updated = archive_model_version(db, model)
        return _serialize_model(updated)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
