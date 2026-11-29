from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.database_models import Experiment, TrainingRun
from app.routers.models import _serialize_run

router = APIRouter(prefix="/api/experiments", tags=["MLOps Experiments"])


@router.get("")
def list_experiments(db: Session = Depends(get_db)):
    experiments = db.query(Experiment).order_by(desc(Experiment.created_at)).all()
    all_runs = db.query(TrainingRun).order_by(desc(TrainingRun.created_at)).all()
    result = []
    for exp in experiments:
        run_count = (
            db.query(func.count(TrainingRun.id))
            .filter(TrainingRun.experiment_name == exp.name)
            .scalar()
            or 0
        )
        result.append(
            {
                "id": exp.id,
                "experiment_uuid": exp.experiment_uuid,
                "name": exp.name,
                "description": exp.description,
                "run_count": int(run_count),
                "created_at": exp.created_at.isoformat(),
            }
        )
    return {
        "experiments": result,
        "runs": [_serialize_run(r) for r in all_runs],
    }


@router.get("/runs/{run_id}")
def get_experiment_run(run_id: int, db: Session = Depends(get_db)):
    run = db.query(TrainingRun).filter(TrainingRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Training run not found.")
    return _serialize_run(run)


@router.get("/{experiment_id}")
def get_experiment(experiment_id: int, db: Session = Depends(get_db)):
    exp = db.query(Experiment).filter(Experiment.id == experiment_id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    return {
        "id": exp.id,
        "experiment_uuid": exp.experiment_uuid,
        "name": exp.name,
        "description": exp.description,
        "created_at": exp.created_at.isoformat(),
    }


@router.get("/{experiment_id}/runs")
def get_experiment_runs(experiment_id: int, db: Session = Depends(get_db)):
    exp = db.query(Experiment).filter(Experiment.id == experiment_id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    runs = (
        db.query(TrainingRun)
        .filter(TrainingRun.experiment_name == exp.name)
        .order_by(desc(TrainingRun.created_at))
        .all()
    )
    return [_serialize_run(r) for r in runs]
