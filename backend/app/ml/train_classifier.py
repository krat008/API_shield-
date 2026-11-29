from datetime import datetime, timezone
import json
from pathlib import Path
import time
from typing import Any, Dict, List, Optional
import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.ml.evaluate import evaluate_classifier
from app.ml.preprocessing import build_feature_matrix_from_df, load_csv_dataframe, split_and_scale


def train_supervised_model(
    dataset_path: Path,
    artifact_dir: Path,
    model_type: str = "random_forest",
    version: str = "rf-v1.0.0",
    label_column: str = "label",
    feature_columns: Optional[List[str]] = None,
    parameters: Optional[Dict[str, Any]] = None,
    synthetic_trained: bool = True,
) -> Dict[str, Any]:
    """
    Train a supervised classifier (RandomForest or LogisticRegression baseline),
    evaluate on held-out test split, compute cross-validation F1, and persist artifact.
    """
    t0 = time.perf_counter()
    params = dict(parameters or {})
    seed = int(params.get("random_state", 42))
    test_size = float(params.get("test_size", 0.2))

    df = load_csv_dataframe(dataset_path)
    X, y, selected_features = build_feature_matrix_from_df(
        df=df,
        feature_columns=feature_columns,
        label_column=label_column,
    )
    if y is None:
        raise ValueError(f"Dataset must contain label column '{label_column}' for supervised training.")

    X_train_scaled, X_test_scaled, y_train, y_test, scaler = split_and_scale(
        X, y, test_size=test_size, seed=seed
    )

    def _parse_class_weight(raw: Any, default: str | None) -> str | None:
        if raw is None:
            return default
        text_value = str(raw).strip().lower()
        if text_value in {"", "none", "null", "false"}:
            return None
        return str(raw)

    if model_type == "logistic_regression":
        c_val = float(params.get("C", 1.0))
        max_iter = int(params.get("max_iter", 600))
        class_weight = _parse_class_weight(params.get("class_weight"), "balanced")
        estimator = LogisticRegression(
            C=c_val,
            max_iter=max_iter,
            class_weight=class_weight,
            random_state=seed,
        )
        effective_params = {
            "C": c_val,
            "max_iter": max_iter,
            "class_weight": class_weight,
            "test_size": test_size,
            "random_state": seed,
        }
    else:
        n_estimators = int(params.get("n_estimators", 140))
        max_depth = params.get("max_depth", 14)
        if max_depth is not None:
            max_depth = int(max_depth)
        min_samples_split = int(params.get("min_samples_split", 4))
        # Default to the natural class prior: balanced weighting inflates attack-class
        # probabilities for benign traffic and produces avoidable false positives.
        class_weight = _parse_class_weight(params.get("class_weight"), None)
        estimator = RandomForestClassifier(
            n_estimators=n_estimators,
            max_depth=max_depth,
            min_samples_split=min_samples_split,
            class_weight=class_weight,
            random_state=seed,
            n_jobs=-1,
        )
        effective_params = {
            "n_estimators": n_estimators,
            "max_depth": max_depth,
            "min_samples_split": min_samples_split,
            "class_weight": class_weight,
            "test_size": test_size,
            "random_state": seed,
        }

    # Cross-validation using Pipeline to avoid scaling leakage inside CV folds
    cv_scores: Optional[List[float]] = None
    try:
        unique_classes, counts = np.unique(y_train, return_counts=True)
        if len(unique_classes) >= 2 and np.min(counts) >= 3:
            cv_pipe = Pipeline([("scaler", StandardScaler()), ("clf", estimator)])
            skf = StratifiedKFold(n_splits=3, shuffle=True, random_state=seed)
            raw_cv = cross_val_score(cv_pipe, X_train_scaled, y_train, cv=skf, scoring="f1_weighted")
            cv_scores = [float(s) for s in raw_cv]
    except Exception:
        cv_scores = None

    estimator.fit(X_train_scaled, y_train)
    y_pred = estimator.predict(X_test_scaled)
    y_proba = estimator.predict_proba(X_test_scaled) if hasattr(estimator, "predict_proba") else None
    classes = [str(c) for c in estimator.classes_]

    metrics = evaluate_classifier(
        y_true=y_test,
        y_pred=y_pred,
        y_proba=y_proba,
        classes=classes,
        cv_scores=cv_scores,
    )
    metrics["dataset_size"] = int(len(X))
    metrics["train_sample_size"] = int(len(X_train_scaled))

    # Store feature reference statistics (mean/std/quantiles) for drift monitoring
    reference_stats: Dict[str, Dict[str, Any]] = {}
    for idx, fname in enumerate(selected_features):
        col_vals = X[:, idx]
        quantiles = np.quantile(col_vals, [0.0, 0.25, 0.5, 0.75, 0.9, 1.0]).tolist()
        reference_stats[fname] = {
            "mean": float(np.mean(col_vals)),
            "std": float(np.std(col_vals)),
            "quantiles": [float(q) for q in quantiles],
            "sample_values": [float(v) for v in col_vals[:400]],
        }

    feature_importances: Dict[str, float] = {}
    if hasattr(estimator, "feature_importances_"):
        for fname, imp in zip(selected_features, estimator.feature_importances_):
            feature_importances[fname] = round(float(imp), 4)
        metrics["top_features"] = dict(
            sorted(feature_importances.items(), key=lambda x: x[1], reverse=True)[:8]
        )

    duration = round(time.perf_counter() - t0, 3)
    metrics["training_time_seconds"] = duration

    artifact_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = artifact_dir / f"{model_type}_{version}.joblib"
    metadata_path = artifact_dir / f"{model_type}_{version}.metadata.json"

    bundle = {
        "model_type": model_type,
        "version": version,
        "estimator": estimator,
        "scaler": scaler,
        "feature_names": selected_features,
        "classes": classes,
        "synthetic_trained": synthetic_trained,
        "reference_stats": reference_stats,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    joblib.dump(bundle, artifact_path)

    metadata = {
        "model_type": model_type,
        "version": version,
        "feature_names": selected_features,
        "classes": classes,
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
        "classes": classes,
        "feature_names": selected_features,
    }
