from datetime import datetime, timezone
import math
from typing import Any, Dict, List
import numpy as np
from sqlalchemy.orm import Session

from app.ml.model_loader import model_loader
from app.models.database_models import RequestEvent
from app.services.feature_extraction import FEATURE_NAMES

MONITORED_DRIFT_FEATURES = [
    "requests_per_minute",
    "failed_auth_count",
    "endpoint_diversity",
    "request_size",
    "query_length",
    "payload_entropy",
    "special_char_ratio",
    "sql_indicator_count",
]


def _compute_psi(expected: np.ndarray, actual: np.ndarray, bins: int = 8) -> float:
    """
    Compute Population Stability Index (PSI) between baseline feature distribution and recent traffic.
    PSI < 0.10: Stable | 0.10 - 0.25: Moderate Shift | >= 0.25: Significant Drift.
    """
    if len(expected) < 5 or len(actual) < 5:
        return 0.0

    min_val = float(min(np.min(expected), np.min(actual)))
    max_val = float(max(np.max(expected), np.max(actual)))
    if math.isclose(min_val, max_val):
        return 0.0

    bin_edges = np.linspace(min_val, max_val, bins + 1)
    exp_counts, _ = np.histogram(expected, bins=bin_edges)
    act_counts, _ = np.histogram(actual, bins=bin_edges)

    eps = 1e-4
    exp_pct = np.maximum(exp_counts / max(len(expected), 1), eps)
    act_pct = np.maximum(act_counts / max(len(actual), 1), eps)

    psi = float(np.sum((act_pct - exp_pct) * np.log(act_pct / exp_pct)))
    return round(max(0.0, psi), 4)


def compute_feature_drift(db: Session, window_size: int = 200) -> Dict[str, Any]:
    """
    Compare recent observed request feature vectors against baseline training reference samples
    stored inside the active classifier artifact.
    """
    bundle = model_loader.get_classifier()
    now_iso = datetime.now(timezone.utc).isoformat()

    if not bundle or not bundle.get("reference_stats"):
        return {
            "status": "INSUFFICIENT_BASELINE",
            "overall_drift_score": 0.0,
            "sample_count": 0,
            "drifted_features": [],
            "feature_details": [],
            "method": "Population Stability Index (PSI)",
            "last_calculated": now_iso,
            "explanation": "No baseline feature reference statistics available in active model artifact.",
        }

    recent_events = (
        db.query(RequestEvent)
        .order_by(RequestEvent.timestamp.desc())
        .limit(window_size)
        .all()
    )

    # PSI is unstable on very small windows; require a reasonable sample before reporting drift.
    min_samples = 30
    if len(recent_events) < min_samples:
        return {
            "status": "INSUFFICIENT_DATA",
            "overall_drift_score": 0.0,
            "sample_count": len(recent_events),
            "drifted_features": [],
            "feature_details": [],
            "method": "Population Stability Index (PSI)",
            "last_calculated": now_iso,
            "explanation": (
                f"Need at least {min_samples} analyzed requests to evaluate feature drift "
                f"(currently {len(recent_events)}). PSI is not reported on smaller windows to avoid false signals."
            ),
        }

    ref_stats: Dict[str, Dict[str, Any]] = bundle["reference_stats"]
    feature_details: List[Dict[str, Any]] = []
    drifted_features: List[str] = []
    psi_values: List[float] = []

    for fname in MONITORED_DRIFT_FEATURES:
        if fname not in ref_stats or fname not in FEATURE_NAMES:
            continue
        baseline_samples = np.array(ref_stats[fname].get("sample_values", []), dtype=np.float64)
        recent_vals = np.array(
            [float((ev.feature_vector_json or {}).get(fname, 0.0)) for ev in recent_events],
            dtype=np.float64,
        )

        psi = _compute_psi(baseline_samples, recent_vals)
        psi_values.append(psi)

        baseline_mean = float(ref_stats[fname].get("mean", 0.0))
        recent_mean = float(np.mean(recent_vals))

        if psi >= 0.25:
            feat_status = "SIGNIFICANT_DRIFT"
            drifted_features.append(fname)
        elif psi >= 0.10:
            feat_status = "MODERATE_SHIFT"
            drifted_features.append(fname)
        else:
            feat_status = "STABLE"

        feature_details.append(
            {
                "feature": fname,
                "psi": psi,
                "status": feat_status,
                "baseline_mean": round(baseline_mean, 3),
                "recent_mean": round(recent_mean, 3),
            }
        )

    overall_psi = round(float(np.mean(psi_values)) if psi_values else 0.0, 4)
    if overall_psi >= 0.25 or any(d["psi"] >= 0.35 for d in feature_details):
        overall_status = "DRIFT_DETECTED"
        explanation = (
            f"Mean PSI={overall_psi:.3f} across {len(recent_events)} recent requests. "
            f"Elevated distribution shift observed in: {', '.join(drifted_features) or 'monitored features'}."
        )
    elif overall_psi >= 0.10 or len(drifted_features) >= 2:
        overall_status = "MODERATE_SHIFT"
        explanation = (
            f"Mean PSI={overall_psi:.3f}. Moderate distribution shift in "
            f"{', '.join(drifted_features) or 'some features'} compared with training baseline."
        )
    else:
        overall_status = "STABLE"
        explanation = (
            f"Mean PSI={overall_psi:.3f} across {len(recent_events)} recent requests. "
            "Observed feature distributions align closely with baseline reference."
        )

    return {
        "status": overall_status,
        "overall_drift_score": overall_psi,
        "sample_count": len(recent_events),
        "drifted_features": drifted_features,
        "feature_details": sorted(feature_details, key=lambda x: x["psi"], reverse=True),
        "method": "Population Stability Index (PSI) — 8-bin histogram comparison against training baseline",
        "last_calculated": now_iso,
        "explanation": explanation,
    }
