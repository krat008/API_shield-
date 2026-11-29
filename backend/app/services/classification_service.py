from typing import Any, Dict
import numpy as np

from app.ml.model_loader import model_loader
from app.services.feature_extraction import FEATURE_NAMES


def classify_request(features: Dict[str, float]) -> Dict[str, Any]:
    """Run supervised ML classification on extracted request features."""
    bundle = model_loader.get_classifier()
    if bundle is None:
        return {
            "available": False,
            "classification": "Normal",
            "confidence": 0.0,
            "attack_probability": 0.0,
            "class_probabilities": {"Normal": 1.0},
            "model_version": "unloaded",
        }

    estimator = bundle["estimator"]
    scaler = bundle["scaler"]
    model_features = bundle.get("feature_names") or FEATURE_NAMES
    classes = [str(c) for c in bundle.get("classes", estimator.classes_)]

    vector = np.array([[float(features.get(f, 0.0)) for f in model_features]], dtype=np.float64)
    scaled = scaler.transform(vector)

    if hasattr(estimator, "predict_proba"):
        probs = estimator.predict_proba(scaled)[0]
    else:
        pred = str(estimator.predict(scaled)[0])
        probs = np.array([1.0 if c == pred else 0.0 for c in classes], dtype=np.float64)

    prob_map = {cls: round(float(p), 4) for cls, p in zip(classes, probs)}
    best_idx = int(np.argmax(probs))
    predicted_label = classes[best_idx]
    confidence = round(float(probs[best_idx]), 4)

    normal_prob = prob_map.get("Normal", 0.0)
    attack_probability = round(float(max(0.0, min(1.0, 1.0 - normal_prob))), 4)

    return {
        "available": True,
        "classification": predicted_label,
        "confidence": confidence,
        "attack_probability": attack_probability,
        "class_probabilities": prob_map,
        "model_version": str(bundle.get("version", "unknown")),
    }
