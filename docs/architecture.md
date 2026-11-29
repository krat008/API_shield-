# APIShield Architecture

## High-Level System Architecture

APIShield uses a decoupled client-server architecture:

1. **Presentation Layer (`frontend/`)**
   - React 18 + TypeScript + Vite SPA following a Neo-Industrial / Swiss Grid design system (`#E4E5E7` aluminum background, `#F2F3F5` matte surfaces, `#111111` structural borders, `#FF4D00` safety orange & `#0047AB` cobalt blue accents).
   - State & server caching via TanStack Query; real-time event invalidation via WebSocket (`/ws/events`) with automatic polling fallback.

2. **API & Orchestration Layer (`backend/app/routers/`, `backend/app/services/`)**
   - FastAPI async/sync REST API with Pydantic v2 schema validation.
   - `analysis_service.py` orchestrates the pipeline per request: feature extraction → supervised classifier → IsolationForest → rule engine → unified risk scoring → explanation → SQLite persistence → conditional alert → WebSocket broadcast.

3. **Machine Learning & MLOps Layer (`backend/app/ml/`)**
   - `feature_extraction.py` computes 20 numerical features safely (never executing strings).
   - `train_classifier.py` trains `RandomForestClassifier` / `LogisticRegression` with `StandardScaler` fit strictly inside train splits to prevent leakage.
   - `train_anomaly_model.py` fits `IsolationForest` on baseline normal samples and calibrates `[0, 1]` quantile normalization.
   - `experiment_service.py` logs runs to local MLflow (`mlflow/`) with automatic SQLite fallback.
   - `drift_service.py` computes 8-bin Population Stability Index (PSI) between training reference samples and recent traffic.

4. **Persistence Layer (`backend/app/models/database_models.py`, `backend/alembic/`)**
   - SQLite with WAL mode and foreign key enforcement via SQLAlchemy 2.x and Alembic migrations.
