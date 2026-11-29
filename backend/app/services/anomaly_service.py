from typing import Any, Dict
import numpy as np

from app.ml.model_loader import model_loader
from app.ml.train_anomaly_model import normalize_isolation_scores
from app.services.feature_extraction import FEATURE_NAMES


def detect_anomaly(
    features: Dict[str, float],
    sensitivity_threshold: float = 0.62,
) -> Dict[str, Any]:
    """
    Run IsolationForest behavioral anomaly detection.
    Score convention: 0.0 (normal baseline) -> 1.0 (highly anomalous).
    """
    bundle = model_loader.get_anomaly_model()
    if bundle is None:
        return {
            "available": False,
            "anomaly_score": 0.0,
            "anomaly_detected": False,
            "model_version": "unloaded",
        }

    iso = bundle["estimator"]
    scaler = bundle["scaler"]
    model_features = bundle.get("feature_names") or FEATURE_NAMES
    ref_low = float(bundle.get("ref_low", -0.25))
    ref_high = float(bundle.get("ref_high", 0.25))

    vector = np.array([[float(features.get(f, 0.0)) for f in model_features]], dtype=np.float64)
    scaled = scaler.transform(vector)

    raw_score = iso.decision_function(scaled)
    norm_score = float(normalize_isolation_scores(raw_score, ref_low, ref_high)[0])
    iso_pred = int(iso.predict(scaled)[0])

    # Trigger anomaly if either normalized score exceeds user sensitivity or IsolationForest marks -1 at moderate score
    detected = (norm_score >= sensitivity_threshold) or (iso_pred == -1 and norm_score >= 0.45)

    return {
        "available": True,
        "anomaly_score": round(norm_score, 4),
        "anomaly_detected": bool(detected),
        "model_version": str(bundle.get("version", "unknown")),
    }
