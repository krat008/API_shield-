import logging
from pathlib import Path
import threading
from typing import Any, Dict, Optional
import joblib

logger = logging.getLogger(__name__)


class ModelLoader:
    """Thread-safe holder for active supervised and anomaly detection models."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.classifier_bundle: Optional[Dict[str, Any]] = None
        self.anomaly_bundle: Optional[Dict[str, Any]] = None

    def load_classifier(self, artifact_path: str | Path) -> bool:
        path = Path(artifact_path)
        if not path.exists():
            logger.warning("Classifier artifact not found at %s", path)
            return False
        bundle = joblib.load(path)
        with self._lock:
            self.classifier_bundle = bundle
        logger.info("Loaded active classifier %s (%s)", bundle.get("model_type"), bundle.get("version"))
        return True

    def load_anomaly_model(self, artifact_path: str | Path) -> bool:
        path = Path(artifact_path)
        if not path.exists():
            logger.warning("Anomaly artifact not found at %s", path)
            return False
        bundle = joblib.load(path)
        with self._lock:
            self.anomaly_bundle = bundle
        logger.info("Loaded active anomaly model (%s)", bundle.get("version"))
        return True

    def get_classifier(self) -> Optional[Dict[str, Any]]:
        with self._lock:
            return self.classifier_bundle

    def get_anomaly_model(self) -> Optional[Dict[str, Any]]:
        with self._lock:
            return self.anomaly_bundle

    def status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "classifier_loaded": self.classifier_bundle is not None,
                "classifier_version": (
                    self.classifier_bundle.get("version") if self.classifier_bundle else None
                ),
                "classifier_type": (
                    self.classifier_bundle.get("model_type") if self.classifier_bundle else None
                ),
                "classifier_synthetic": (
                    bool(self.classifier_bundle.get("synthetic_trained", True))
                    if self.classifier_bundle
                    else True
                ),
                "anomaly_loaded": self.anomaly_bundle is not None,
                "anomaly_version": (
                    self.anomaly_bundle.get("version") if self.anomaly_bundle else None
                ),
            }


model_loader = ModelLoader()
