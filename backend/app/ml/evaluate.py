from typing import Any, Dict, List, Optional
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)


def evaluate_classifier(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_proba: Optional[np.ndarray],
    classes: List[str],
    cv_scores: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """Compute real evaluation metrics from held-out test predictions."""
    acc = float(accuracy_score(y_true, y_pred))
    prec = float(precision_score(y_true, y_pred, average="weighted", zero_division=0))
    rec = float(recall_score(y_true, y_pred, average="weighted", zero_division=0))
    f1_w = float(f1_score(y_true, y_pred, average="weighted", zero_division=0))
    f1_m = float(f1_score(y_true, y_pred, average="macro", zero_division=0))

    roc_auc: Optional[float] = None
    roc_auc_note = "Computed via One-vs-Rest weighted AUC"
    try:
        if y_proba is not None and len(classes) >= 2 and len(np.unique(y_true)) >= 2:
            if len(classes) == 2:
                roc_auc = float(roc_auc_score(y_true == classes[1], y_proba[:, 1]))
            else:
                # Only compute if all classes in y_true are represented cleanly
                present_labels = [c for c in classes if c in set(y_true)]
                if len(present_labels) == len(classes):
                    roc_auc = float(
                        roc_auc_score(
                            y_true,
                            y_proba,
                            multi_class="ovr",
                            average="weighted",
                            labels=classes,
                        )
                    )
                else:
                    roc_auc_note = "N/A: not all model classes present in evaluation split"
        else:
            roc_auc_note = "N/A: requires at least 2 classes with probability estimates"
    except Exception as exc:
        roc_auc = None
        roc_auc_note = f"N/A: {str(exc)[:120]}"

    cm = confusion_matrix(y_true, y_pred, labels=classes).tolist()
    report_dict = classification_report(
        y_true, y_pred, labels=classes, output_dict=True, zero_division=0
    )

    per_class: Dict[str, Dict[str, float]] = {}
    for cls in classes:
        cls_stats = report_dict.get(cls, {})
        per_class[str(cls)] = {
            "precision": round(float(cls_stats.get("precision", 0.0)), 4),
            "recall": round(float(cls_stats.get("recall", 0.0)), 4),
            "f1_score": round(float(cls_stats.get("f1-score", 0.0)), 4),
            "support": int(cls_stats.get("support", 0)),
        }

    result: Dict[str, Any] = {
        "accuracy": round(acc, 4),
        "precision_weighted": round(prec, 4),
        "recall_weighted": round(rec, 4),
        "f1_weighted": round(f1_w, 4),
        "f1_macro": round(f1_m, 4),
        "roc_auc": round(roc_auc, 4) if roc_auc is not None else None,
        "roc_auc_note": roc_auc_note,
        "confusion_matrix": cm,
        "classes": [str(c) for c in classes],
        "per_class_metrics": per_class,
        "eval_sample_size": int(len(y_true)),
    }
    if cv_scores:
        result["cv_f1_mean"] = round(float(np.mean(cv_scores)), 4)
        result["cv_f1_std"] = round(float(np.std(cv_scores)), 4)
    return result


def evaluate_anomaly_model(
    scores_norm: np.ndarray,
    predictions: np.ndarray,
    y_true: Optional[np.ndarray] = None,
) -> Dict[str, Any]:
    """Evaluate IsolationForest on held-out/baseline data using actual model outputs."""
    outlier_count = int(np.sum(predictions == -1))
    total = int(len(predictions))
    metrics: Dict[str, Any] = {
        "eval_sample_size": total,
        "flagged_anomaly_count": outlier_count,
        "flagged_anomaly_rate": round(outlier_count / max(total, 1), 4),
        "mean_anomaly_score": round(float(np.mean(scores_norm)), 4) if total else 0.0,
        "p95_anomaly_score": round(float(np.percentile(scores_norm, 95)), 4) if total else 0.0,
    }

    if y_true is not None and len(y_true) == len(predictions):
        is_attack = np.array([str(lbl).lower() != "normal" for lbl in y_true])
        if np.any(is_attack) and np.any(~is_attack):
            pred_anom = predictions == -1
            metrics["attack_detection_recall"] = round(
                float(recall_score(is_attack, pred_anom, zero_division=0)), 4
            )
            metrics["anomaly_precision"] = round(
                float(precision_score(is_attack, pred_anom, zero_division=0)), 4
            )
            metrics["anomaly_f1"] = round(
                float(f1_score(is_attack, pred_anom, zero_division=0)), 4
            )
        else:
            metrics["attack_detection_recall"] = None
            metrics["note"] = "Baseline-only evaluation; supervised recall N/A without attack labels."
    else:
        metrics["attack_detection_recall"] = None
        metrics["note"] = "Unsupervised model evaluated without ground-truth attack labels."

    return metrics
