from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.database_models import Dataset
from app.models.schemas import DatasetPrepareInput
from app.services.dataset_service import (
    create_synthetic_dataset_record,
    delete_dataset_record,
    prepare_dataset_record,
    preview_dataset_rows,
    save_uploaded_dataset,
)

router = APIRouter(prefix="/api/datasets", tags=["Datasets"])


def _serialize_dataset(d: Dataset) -> dict:
    return {
        "id": d.id,
        "dataset_uuid": d.dataset_uuid,
        "name": d.name,
        "description": d.description,
        "original_filename": d.original_filename,
        "row_count": d.row_count,
        "column_count": d.column_count,
        "columns": d.columns_json or [],
        "label_column": d.label_column,
        "feature_columns": d.feature_columns_json or [],
        "label_distribution": d.label_distribution_json or {},
        "missing_values": d.missing_values_json or {},
        "status": d.status,
        "source": d.source,
        "synthetic_flag": d.synthetic_flag,
        "created_at": d.created_at.isoformat(),
    }


@router.post("/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    name: str = Form(default=""),
    description: str = Form(default=""),
    label_column: Optional[str] = Form(default=None),
    db: Session = Depends(get_db),
):
    file_bytes = await file.read()
    try:
        ds = save_uploaded_dataset(
            db=db,
            filename=file.filename or "dataset.csv",
            file_bytes=file_bytes,
            name=name or (file.filename or "Uploaded Dataset"),
            description=description,
            label_column=label_column,
        )
        return _serialize_dataset(ds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/synthetic")
def generate_synthetic(
    name: str = Query(default="Synthetic API Traffic Dataset"),
    n_samples: int = Query(default=1500, ge=200, le=10000),
    seed: int = Query(default=42, ge=1, le=99999),
    db: Session = Depends(get_db),
):
    ds = create_synthetic_dataset_record(db=db, name=name, n_samples=n_samples, seed=seed)
    return _serialize_dataset(ds)


@router.get("")
def list_datasets(db: Session = Depends(get_db)):
    rows = db.query(Dataset).order_by(desc(Dataset.created_at)).all()
    return [_serialize_dataset(d) for d in rows]


@router.get("/{dataset_id}")
def get_dataset(dataset_id: int, db: Session = Depends(get_db)):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return _serialize_dataset(ds)


@router.get("/{dataset_id}/preview")
def preview_dataset(dataset_id: int, limit: int = Query(default=100, ge=1, le=100), db: Session = Depends(get_db)):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    try:
        return preview_dataset_rows(ds, limit=limit)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/{dataset_id}/prepare")
def prepare_dataset(dataset_id: int, payload: DatasetPrepareInput, db: Session = Depends(get_db)):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    try:
        updated = prepare_dataset_record(
            db=db,
            dataset=ds,
            label_column=payload.label_column,
            feature_columns=payload.feature_columns,
            label_mapping=payload.label_mapping,
            drop_duplicates=payload.drop_duplicates,
            missing_strategy=payload.missing_strategy,
        )
        return _serialize_dataset(updated)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{dataset_id}")
def delete_dataset(dataset_id: int, db: Session = Depends(get_db)):
    ds = db.query(Dataset).filter(Dataset.id == dataset_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    delete_dataset_record(db, ds)
    return {"status": "deleted", "dataset_id": dataset_id}
