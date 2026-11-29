import os
from pathlib import Path
from typing import Any, Dict, List, Optional
import pandas as pd
from sqlalchemy.orm import Session

from app.config import settings
from app.ml.preprocessing import build_feature_matrix_from_df, load_csv_dataframe
from app.ml.synthetic_data import generate_synthetic_dataset
from app.models.database_models import Dataset
from app.utils.security import sanitize_filename


def inspect_csv_file(file_path: Path, label_column: Optional[str] = None) -> Dict[str, Any]:
    df = load_csv_dataframe(file_path)
    row_count = int(len(df))
    col_count = int(len(df.columns))
    columns = [str(c) for c in df.columns]

    missing_values = {str(col): int(df[col].isna().sum()) for col in df.columns}

    detected_label_col = label_column
    if not detected_label_col:
        for candidate in ("label", "class", "category", "attack_type", "classification", "target"):
            for col in columns:
                if col.lower() == candidate:
                    detected_label_col = col
                    break
            if detected_label_col:
                break

    label_distribution: Dict[str, int] = {}
    if detected_label_col and detected_label_col in df.columns:
        vc = df[detected_label_col].astype(str).value_counts()
        label_distribution = {str(k): int(v) for k, v in vc.items()}

    numeric_cols = [str(c) for c in df.select_dtypes(include=["number"]).columns if c != detected_label_col and c != "synthetic"]

    return {
        "row_count": row_count,
        "column_count": col_count,
        "columns": columns,
        "label_column": detected_label_col,
        "feature_columns": numeric_cols,
        "label_distribution": label_distribution,
        "missing_values": missing_values,
    }


def save_uploaded_dataset(
    db: Session,
    filename: str,
    file_bytes: bytes,
    name: str,
    description: str = "",
    label_column: Optional[str] = None,
) -> Dataset:
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if len(file_bytes) == 0:
        raise ValueError("Uploaded CSV file is empty.")
    if len(file_bytes) > max_bytes:
        raise ValueError(f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.")

    safe_name = sanitize_filename(filename)
    if not safe_name.lower().endswith(".csv"):
        raise ValueError("Only .csv files are supported.")

    settings.uploads_path.mkdir(parents=True, exist_ok=True)
    # Write safely with unique prefix
    import uuid
    stored_filename = f"{uuid.uuid4().hex[:12]}_{safe_name}"
    dest_path = (settings.uploads_path / stored_filename).resolve()
    if not str(dest_path).startswith(str(settings.uploads_path.resolve())):
        raise ValueError("Invalid destination path.")

    dest_path.write_bytes(file_bytes)

    try:
        meta = inspect_csv_file(dest_path, label_column=label_column)
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise ValueError(f"Failed to parse CSV safely: {exc}") from exc

    dataset = Dataset(
        name=name.strip() or safe_name,
        description=description.strip(),
        file_path=str(dest_path),
        original_filename=safe_name,
        row_count=meta["row_count"],
        column_count=meta["column_count"],
        columns_json=meta["columns"],
        label_column=meta["label_column"],
        feature_columns_json=meta["feature_columns"],
        label_distribution_json=meta["label_distribution"],
        missing_values_json=meta["missing_values"],
        status="UPLOADED",
        source="upload",
        synthetic_flag=False,
    )
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    return dataset


def create_synthetic_dataset_record(
    db: Session,
    name: str = "Synthetic API Traffic Demo v1",
    n_samples: int = 1800,
    seed: int = 42,
) -> Dataset:
    settings.demo_path.mkdir(parents=True, exist_ok=True)
    filename = f"synthetic_api_traffic_{n_samples}_s{seed}.csv"
    dest_path = settings.demo_path / filename
    generate_synthetic_dataset(dest_path, n_samples=n_samples, seed=seed)
    meta = inspect_csv_file(dest_path, label_column="label")

    dataset = Dataset(
        name=name,
        description=(
            "Reproducible synthetic API request feature dataset generated locally for "
            "demonstration and academic experimentation. Not real production traffic."
        ),
        file_path=str(dest_path),
        original_filename=filename,
        row_count=meta["row_count"],
        column_count=meta["column_count"],
        columns_json=meta["columns"],
        label_column=meta["label_column"],
        feature_columns_json=meta["feature_columns"],
        label_distribution_json=meta["label_distribution"],
        missing_values_json=meta["missing_values"],
        status="READY",
        source="synthetic_generator",
        synthetic_flag=True,
    )
    db.add(dataset)
    db.commit()
    db.refresh(dataset)
    return dataset


def preview_dataset_rows(dataset: Dataset, limit: int = 100) -> Dict[str, Any]:
    path = Path(dataset.file_path)
    if not path.exists():
        raise FileNotFoundError("Dataset file not found on disk.")
    df = load_csv_dataframe(path, max_rows=min(limit, 100))
    # Replace NaN/inf with None safely across all dtypes (including float64 in pandas 3)
    raw_records = df.to_dict(orient="records")
    records = [
        {
            str(k): (None if pd.isna(v) else (v.item() if hasattr(v, "item") else v))
            for k, v in row.items()
        }
        for row in raw_records
    ]
    return {
        "columns": [str(c) for c in df.columns],
        "rows": records,
        "preview_count": len(records),
        "total_rows": dataset.row_count,
    }


def prepare_dataset_record(
    db: Session,
    dataset: Dataset,
    label_column: Optional[str] = None,
    feature_columns: Optional[List[str]] = None,
    label_mapping: Optional[Dict[str, str]] = None,
    drop_duplicates: bool = True,
    missing_strategy: str = "zero",
) -> Dataset:
    path = Path(dataset.file_path)
    if not path.exists():
        raise FileNotFoundError("Dataset CSV missing from disk.")

    df = load_csv_dataframe(path)
    target_label = label_column or dataset.label_column
    X, y, selected_cols = build_feature_matrix_from_df(
        df=df,
        feature_columns=feature_columns,
        label_column=target_label,
        label_mapping=label_mapping,
        missing_strategy=missing_strategy,
        drop_duplicates=drop_duplicates,
    )

    # Save cleaned processed copy
    settings.processed_path.mkdir(parents=True, exist_ok=True)
    proc_path = settings.processed_path / f"prepared_{dataset.dataset_uuid[:8]}.csv"
    out_df = pd.DataFrame(X, columns=selected_cols)
    if y is not None:
        out_df[target_label or "label"] = y
        label_col_name = target_label or "label"
    else:
        label_col_name = None
    out_df.to_csv(proc_path, index=False)

    meta = inspect_csv_file(proc_path, label_column=label_col_name)
    dataset.file_path = str(proc_path)
    dataset.row_count = meta["row_count"]
    dataset.column_count = meta["column_count"]
    dataset.columns_json = meta["columns"]
    dataset.label_column = meta["label_column"]
    dataset.feature_columns_json = meta["feature_columns"]
    dataset.label_distribution_json = meta["label_distribution"]
    dataset.missing_values_json = meta["missing_values"]
    dataset.status = "READY"
    db.commit()
    db.refresh(dataset)
    return dataset


def delete_dataset_record(db: Session, dataset: Dataset) -> None:
    path = Path(dataset.file_path)
    if path.exists():
        try:
            os.remove(path)
        except OSError:
            pass
    db.delete(dataset)
    db.commit()
