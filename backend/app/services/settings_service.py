from copy import deepcopy
from typing import Any, Dict
from sqlalchemy.orm import Session

from app.models.database_models import AppSetting

DEFAULT_SETTINGS: Dict[str, Dict[str, Any]] = {
    "risk_weights": {
        "classifier": 0.45,
        "anomaly": 0.35,
        "rules": 0.20,
    },
    "risk_thresholds": {
        "low_max": 24.0,
        "medium_max": 49.0,
        "high_max": 74.0,
        "monitor_min": 25.0,
        "suspicious_min": 45.0,
        "high_risk_min": 65.0,
        "critical_min": 80.0,
    },
    "alert_thresholds": {
        "min_risk_score": 50.0,
        "create_on_anomaly_if_risk_above": 45.0,
        "notify_severities": ["HIGH", "CRITICAL"],
    },
    "anomaly_settings": {
        "sensitivity_threshold": 0.62,
        "contamination": 0.08,
        "n_estimators": 120,
    },
    "simulator_defaults": {
        "default_profile": "mixed",
        "default_rate_per_second": 1.5,
        "default_attack_percentage": 30.0,
        "default_duration_seconds": 60,
    },
    "app_preferences": {
        "environment_label": "LOCAL_DEMO",
        "realtime_polling_interval_ms": 5000,
        "auto_refresh_enabled": True,
        "max_body_preview_chars": 1000,
    },
}


def get_all_settings(db: Session) -> Dict[str, Any]:
    rows = db.query(AppSetting).all()
    merged = deepcopy(DEFAULT_SETTINGS)
    for row in rows:
        if row.setting_key in merged and isinstance(row.setting_value_json, dict):
            merged[row.setting_key].update(row.setting_value_json)
        else:
            merged[row.setting_key] = row.setting_value_json
    return merged


def ensure_default_settings(db: Session) -> None:
    existing_keys = {row.setting_key for row in db.query(AppSetting).all()}
    for key, val in DEFAULT_SETTINGS.items():
        if key not in existing_keys:
            db.add(AppSetting(setting_key=key, setting_value_json=deepcopy(val)))
    db.commit()


SIMULATOR_PROFILES = {"normal", "mixed", "attack_demo", "behavioral_anomaly", "auth_abuse"}


def _require_number(value: Any, label: str, low: float, high: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label} must be a number.") from exc
    if not (low <= number <= high):
        raise ValueError(f"{label} must be between {low} and {high}.")
    return number


def _validate_section(key: str, merged: Dict[str, Any]) -> Dict[str, Any]:
    """Validate a merged settings section and return a normalized copy."""
    if key == "risk_weights":
        weights = {}
        for name in ("classifier", "anomaly", "rules"):
            weights[name] = _require_number(merged.get(name, 0.0), f"{name} weight", 0.0, 1.0)
        total = sum(weights.values())
        if total <= 0:
            raise ValueError("Risk weights must sum to a positive value.")
        return {k: round(v / total, 4) for k, v in weights.items()}

    if key == "risk_thresholds":
        t = {}
        for name in ("low_max", "medium_max", "high_max", "monitor_min", "suspicious_min", "high_risk_min", "critical_min"):
            t[name] = _require_number(merged.get(name), name, 0.0, 100.0)
        if not (t["low_max"] < t["medium_max"] < t["high_max"]):
            raise ValueError("Severity thresholds must satisfy low_max < medium_max < high_max.")
        if not (t["monitor_min"] <= t["suspicious_min"] <= t["high_risk_min"] <= t["critical_min"]):
            raise ValueError("Decision thresholds must be non-decreasing (monitor <= suspicious <= high_risk <= critical).")
        return t

    if key == "alert_thresholds":
        out = dict(merged)
        out["min_risk_score"] = _require_number(merged.get("min_risk_score"), "Alert minimum risk score", 0.0, 100.0)
        out["create_on_anomaly_if_risk_above"] = _require_number(
            merged.get("create_on_anomaly_if_risk_above"), "Anomaly alert risk floor", 0.0, 100.0
        )
        severities = merged.get("notify_severities") or []
        if not isinstance(severities, list) or any(str(s).upper() not in {"LOW", "MEDIUM", "HIGH", "CRITICAL"} for s in severities):
            raise ValueError("notify_severities must be a list of LOW/MEDIUM/HIGH/CRITICAL values.")
        out["notify_severities"] = [str(s).upper() for s in severities]
        return out

    if key == "anomaly_settings":
        out = dict(merged)
        out["sensitivity_threshold"] = _require_number(
            merged.get("sensitivity_threshold"), "Anomaly sensitivity", 0.05, 0.99
        )
        out["contamination"] = _require_number(merged.get("contamination"), "Contamination", 0.001, 0.5)
        out["n_estimators"] = int(_require_number(merged.get("n_estimators"), "n_estimators", 10, 1000))
        return out

    if key == "simulator_defaults":
        out = dict(merged)
        profile = str(merged.get("default_profile", "mixed"))
        if profile not in SIMULATOR_PROFILES:
            raise ValueError(f"Unknown simulator profile '{profile}'.")
        out["default_profile"] = profile
        out["default_rate_per_second"] = _require_number(
            merged.get("default_rate_per_second"), "Default rate", 0.1, 20.0
        )
        out["default_attack_percentage"] = _require_number(
            merged.get("default_attack_percentage"), "Default attack percentage", 0.0, 100.0
        )
        out["default_duration_seconds"] = int(
            _require_number(merged.get("default_duration_seconds"), "Default duration", 5, 3600)
        )
        return out

    if key == "app_preferences":
        out = dict(merged)
        out["realtime_polling_interval_ms"] = int(
            _require_number(merged.get("realtime_polling_interval_ms"), "Polling interval", 1000, 60000)
        )
        out["max_body_preview_chars"] = int(
            _require_number(merged.get("max_body_preview_chars"), "Max body preview chars", 100, 10000)
        )
        out["auto_refresh_enabled"] = bool(merged.get("auto_refresh_enabled", True))
        out["environment_label"] = str(merged.get("environment_label", "LOCAL_DEMO"))[:64]
        return out

    return dict(merged)


def update_settings(db: Session, updates: Dict[str, Any]) -> Dict[str, Any]:
    for key, val in updates.items():
        if val is None or key not in DEFAULT_SETTINGS:
            continue
        if not isinstance(val, dict):
            raise ValueError(f"Settings section '{key}' must be an object.")

        row = db.query(AppSetting).filter(AppSetting.setting_key == key).first()
        if row:
            current = dict(row.setting_value_json or {})
        else:
            current = deepcopy(DEFAULT_SETTINGS[key])
        merged = {**current, **val}
        merged = _validate_section(key, merged)

        if row:
            row.setting_value_json = merged
        else:
            db.add(AppSetting(setting_key=key, setting_value_json=merged))
    db.commit()
    return get_all_settings(db)


def reset_settings_to_defaults(db: Session) -> Dict[str, Any]:
    for key, val in DEFAULT_SETTINGS.items():
        row = db.query(AppSetting).filter(AppSetting.setting_key == key).first()
        if row:
            row.setting_value_json = deepcopy(val)
        else:
            db.add(AppSetting(setting_key=key, setting_value_json=deepcopy(val)))
    db.commit()
    return get_all_settings(db)
