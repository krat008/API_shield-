import logging
from sqlalchemy.orm import Session

from app.models.database_models import Dataset, DetectionRule, ModelRegistry
from app.services.dataset_service import create_synthetic_dataset_record
from app.services.experiment_service import ensure_default_experiment
from app.services.model_registry import load_active_models_into_memory
from app.services.settings_service import ensure_default_settings
from app.services.training_service import create_training_run, execute_training_run

logger = logging.getLogger(__name__)

DEFAULT_RULES = [
    {
        "name": "SQL Injection Pattern Indicator",
        "category": "SQL Injection",
        "description": "Detects SQL query manipulation tokens (e.g., UNION SELECT, boolean tautologies, comment terminators) in request URI or body.",
        "severity": "HIGH",
        "enabled": True,
        "score_contribution": 45.0,
        "configuration_json": {"type": "feature_threshold", "field": "sql_indicator_count", "operator": ">=", "threshold": 1},
    },
    {
        "name": "Cross-Site Scripting (XSS) Pattern Indicator",
        "category": "XSS",
        "description": "Detects script tags, inline event handlers, and javascript: URI indicators in request input.",
        "severity": "HIGH",
        "enabled": True,
        "score_contribution": 42.0,
        "configuration_json": {"type": "feature_threshold", "field": "xss_indicator_count", "operator": ">=", "threshold": 1},
    },
    {
        "name": "Path Traversal Sequence Indicator",
        "category": "Path Traversal",
        "description": "Detects parent-directory traversal segments (../, %2e%2e) or sensitive OS file targets.",
        "severity": "HIGH",
        "enabled": True,
        "score_contribution": 44.0,
        "configuration_json": {"type": "feature_threshold", "field": "path_traversal_indicator_count", "operator": ">=", "threshold": 1},
    },
    {
        "name": "Command Injection Token Indicator",
        "category": "Command Injection",
        "description": "Detects shell separator operators and command-substitution indicators in request payloads.",
        "severity": "CRITICAL",
        "enabled": True,
        "score_contribution": 50.0,
        "configuration_json": {"type": "feature_threshold", "field": "cmd_indicator_count", "operator": ">=", "threshold": 1},
    },
    {
        "name": "Authentication Brute-Force / Credential Stuffing",
        "category": "Suspicious Authentication",
        "description": "Flags repeated authentication failures combined with elevated request rate.",
        "severity": "HIGH",
        "enabled": True,
        "score_contribution": 40.0,
        "configuration_json": {"type": "auth_abuse", "min_failed_auth": 5, "min_rpm": 30, "require_auth_endpoint": False},
    },
    {
        "name": "Excessive Request Rate Spike",
        "category": "Rate Anomaly",
        "description": "Flags sustained high requests-per-minute bursts indicative of scraping or automated abuse.",
        "severity": "MEDIUM",
        "enabled": True,
        "score_contribution": 30.0,
        "configuration_json": {"type": "feature_threshold", "field": "requests_per_minute", "operator": ">=", "threshold": 120},
    },
    {
        "name": "Abnormal Endpoint Enumeration Diversity",
        "category": "Endpoint Anomaly",
        "description": "Flags clients probing an unusually high number of distinct API endpoints.",
        "severity": "MEDIUM",
        "enabled": True,
        "score_contribution": 28.0,
        "configuration_json": {"type": "feature_threshold", "field": "endpoint_diversity", "operator": ">=", "threshold": 15},
    },
    {
        "name": "Oversized Payload / Query Parameter Flood",
        "category": "Payload Anomaly",
        "description": "Flags abnormally large request sizes or excessive query parameter counts.",
        "severity": "MEDIUM",
        "enabled": True,
        "score_contribution": 24.0,
        "configuration_json": {"type": "feature_threshold", "field": "request_size", "operator": ">=", "threshold": 4096},
    },
    {
        "name": "High Obfuscation / Encoding Density",
        "category": "Obfuscation",
        "description": "Flags excessive URL/hex/unicode encoding sequences that may indicate evasion attempts.",
        "severity": "MEDIUM",
        "enabled": True,
        "score_contribution": 25.0,
        "configuration_json": {"type": "feature_threshold", "field": "encoding_indicator_count", "operator": ">=", "threshold": 6},
    },
    {
        "name": "Destructive Method on Sensitive Endpoint",
        "category": "Access Control Anomaly",
        "description": "Flags DELETE or TRACE requests targeting administrative or internal endpoints.",
        "severity": "HIGH",
        "enabled": True,
        "score_contribution": 38.0,
        "configuration_json": {"type": "unexpected_method", "methods": ["DELETE", "TRACE"], "endpoint_prefixes": ["/api/v1/admin", "/api/v1/internal", "/api/v1/keys"]},
    },
]


def ensure_default_rules(db: Session) -> None:
    existing_names = {r.name for r in db.query(DetectionRule).all()}
    for rule_data in DEFAULT_RULES:
        if rule_data["name"] not in existing_names:
            db.add(DetectionRule(**rule_data))
    db.commit()


def initialize_system(db: Session) -> None:
    """
    First-run initialization:
    - Ensure default settings, detection rules, and default experiment exist.
    - If no dataset or active models exist, generate reproducible synthetic training data
      and train + activate initial RandomForest and IsolationForest models.
    - Never seeds fake historical request events automatically (keeps dashboard clean until user acts).
    """
    ensure_default_settings(db)
    ensure_default_rules(db)
    ensure_default_experiment(db)

    dataset = db.query(Dataset).first()
    if not dataset:
        logger.info("No dataset found on startup; generating reproducible synthetic demo dataset...")
        dataset = create_synthetic_dataset_record(db, name="Synthetic API Traffic Demo v1", n_samples=1800, seed=42)

    active_clf = (
        db.query(ModelRegistry)
        .filter(ModelRegistry.model_type.in_(["random_forest", "logistic_regression"]), ModelRegistry.is_active.is_(True))
        .first()
    )
    if not active_clf:
        logger.info("No active classifier found; training initial synthetic RandomForest model...")
        rf_run = create_training_run(
            db=db,
            model_type="random_forest",
            dataset_id=dataset.id,
            experiment_name="apishield-default",
            parameters={"n_estimators": 140, "max_depth": 14, "min_samples_split": 4, "test_size": 0.2, "random_state": 42},
            notes="Initial startup training on reproducible synthetic demonstration data.",
        )
        execute_training_run(rf_run.id, auto_activate=True)

    active_anom = (
        db.query(ModelRegistry)
        .filter(ModelRegistry.model_type == "isolation_forest", ModelRegistry.is_active.is_(True))
        .first()
    )
    if not active_anom:
        logger.info("No active IsolationForest found; training initial synthetic anomaly detector...")
        if_run = create_training_run(
            db=db,
            model_type="isolation_forest",
            dataset_id=dataset.id,
            experiment_name="apishield-default",
            parameters={"n_estimators": 120, "contamination": 0.08, "random_state": 42},
            notes="Initial startup baseline training on reproducible synthetic demonstration data.",
        )
        execute_training_run(if_run.id, auto_activate=True)

    load_active_models_into_memory(db)
