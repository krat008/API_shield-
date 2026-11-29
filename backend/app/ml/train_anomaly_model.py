from datetime import datetime, timezone
import json
from pathlib import Path
import time
from typing import Any, Dict, List, Optional
import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

from app.ml.evaluate import evaluate_anomaly_model
from app.ml.preprocessing import build_feature_matrix_from_df, load_csv_dataframe


def normalize_isolation_scores(raw_decision_scores: np.ndarray, ref_low: float, ref_high: float) -> np.ndarray:
    """
    Convert scikit-learn IsolationForest decision_function scores (where negative = more anomalous)
    into a normalized [0.0, 1.0] anomaly score where 1.0 = most anomalous, 0.0 = most normal.
    """
    span = max(ref_high - ref_low, 1e-6)
    norm = (ref_high - raw_decision_scores) / span
    return np.clip(norm, 0.0, 1.0)


def train_isolation_forest_model(
    dataset_path: Path,
    artifact_dir: Path,
    version: str = "if-v1.0.0",
    label_column: Optional[str] = "label",
    feature_columns: Optional[List[str]] = None,
    parameters: Optional[Dict[str, Any]] = None,
    synthetic_trained: bool = True,
) -> Dict[str, Any]:
    """
    Fit IsolationForest on baseline normal traffic (when labels exist, fit strictly on Normal
    so anomalous behavior deviates from normal baseline), then evaluate on full/held-out samples.
    """
    t0 = time.perf_counter()
    params = dict(parameters or {})
    seed = int(params.get("random_state", 42))
    contamination = float(params.get("contamination", 0.08))
    n_estimators = int(params.get("n_estimators", 120))
    max_samples = params.get("max_samples", "auto")

    df = load_csv_dataframe(dataset_path)
    X, y, selected_features = build_feature_matrix_from_df(
        df=df,
        feature_columns=feature_columns,
        label_column=label_column if (label_column and label_column in df.columns) else None,
    )

    if y is not None:
        normal_mask = np.array([str(lbl).strip().lower() == "normal" for lbl in y])
        X_baseline = X[normal_mask] if np.sum(normal_mask) >= 20 else X
    else:
        X_baseline = X

    scaler = StandardScaler()
    X_baseline_scaled = scaler.fit_transform(X_baseline)
    X_all_scaled = scaler.transform(X)

    iso = IsolationForest(
        n_estimators=n_estimators,
        contamination=contamination,
        max_samples=max_samples,
        random_state=seed,
        n_jobs=-1,
    )
    iso.fit(X_baseline_scaled)

    # Calibrate normalization bounds using baseline distribution
    baseline_raw = iso.decision_function(X_baseline_scaled)
    ref_low = float(np.percentile(baseline_raw, 1)) - 0.04
    ref_high = float(np.percentile(baseline_raw, 99))

    eval_raw = iso.decision_function(X_all_scaled)
    eval_preds = iso.predict(X_all_scaled)
    eval_scores_norm = normalize_isolation_scores(eval_raw, ref_low, ref_high)

    metrics = evaluate_anomaly_model(eval_scores_norm, eval_preds, y_true=y)
    metrics["dataset_size"] = int(len(X))
    metrics["baseline_sample_size"] = int(len(X_baseline))

    duration = round(time.perf_counter() - t0, 3)
    metrics["training_time_seconds"] = duration

    effective_params = {
        "n_estimators": n_estimators,
        "contamination": contamination,
        "max_samples": max_samples,
        "random_state": seed,
    }

    artifact_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = artifact_dir / f"isolation_forest_{version}.joblib"
    metadata_path = artifact_dir / f"isolation_forest_{version}.metadata.json"

    bundle = {
        "model_type": "isolation_forest",
        "version": version,
        "estimator": iso,
        "scaler": scaler,
        "feature_names": selected_features,
        "ref_low": ref_low,
        "ref_high": ref_high,
        "synthetic_trained": synthetic_trained,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    joblib.dump(bundle, artifact_path)

    metadata = {
        "model_type": "isolation_forest",
        "version": version,
        "feature_names": selected_features,
        "parameters": effective_params,
        "metrics": metrics,
        "synthetic_trained": synthetic_trained,
        "artifact_path": str(artifact_path),
        "created_at": bundle["created_at"],
    }
    with open(metadata_path, "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return {
        "artifact_path": str(artifact_path),
        "metadata_path": str(metadata_path),
        "parameters": effective_params,
        "metrics": metrics,
        "duration_seconds": duration,
        "feature_names": selected_features,
    }
