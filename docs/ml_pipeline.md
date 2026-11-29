# APIShield Machine Learning Pipeline

## 1. Feature Extraction (`v1.0`, 20 Features)
Implemented in `backend/app/services/feature_extraction.py`. All inspection is purely lexical and statistical; inputs are never executed.
- Structural & Size: `method_encoded`, `endpoint_length`, `endpoint_depth`, `query_length`, `query_param_count`, `body_length`, `header_count`, `request_size`, `user_agent_length`
- Behavioral Telemetry: `requests_per_minute`, `failed_auth_count`, `endpoint_diversity`
- Pattern Indicators: `sql_indicator_count`, `xss_indicator_count`, `path_traversal_indicator_count`, `cmd_indicator_count`, `auth_endpoint_indicator`
- Statistical Payload Signals: `special_char_ratio`, `encoding_indicator_count`, `payload_entropy` (Shannon entropy)

## 2. Supervised Classification
- Models: `RandomForestClassifier` (default, `class_weight="balanced"`) and `LogisticRegression` baseline.
- Classes: `Normal`, `SQL Injection`, `XSS`, `Path Traversal`, `Command Injection`, `Suspicious Authentication`, `Other Suspicious Activity`.
- Pipeline: Stratified `train_test_split` → `StandardScaler` fit on train split only → 3-fold `StratifiedKFold` CV (`Pipeline`) → held-out evaluation (`accuracy`, `precision_weighted`, `recall_weighted`, `f1_weighted`, `f1_macro`, `roc_auc`, `confusion_matrix`).

## 3. Unsupervised Behavioral Anomaly Detection
- Model: `IsolationForest` fit strictly on `Normal` baseline samples when labels are available.
- Score Convention: Raw `decision_function` values are calibrated using baseline 1st–99th percentile bounds into `[0.0, 1.0]` where `0.0` = baseline normal and `1.0` = strong anomaly.

## 4. Feature Drift Monitoring
- Method: 8-bin **Population Stability Index (PSI)** comparing recent `RequestEvent` feature vectors against baseline reference samples saved in the active classifier bundle.
- Thresholds: `PSI < 0.10` (STABLE), `0.10 <= PSI < 0.25` (MODERATE_SHIFT), `PSI >= 0.25` (DRIFT_DETECTED).
