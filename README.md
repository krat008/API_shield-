# APIShield — Machine Learning-Based API Threat Detection and Behavioral Anomaly Monitoring

**Category:** Cybersecurity | API Security | Machine Learning | Behavioral Analysis | MLOps  
**Environment Notice:** Local Academic / Demonstration Platform (Synthetic-Trained Demo Models by Default)

---

## 1. Project Description & Problem Statement

Modern APIs face diverse security risks including injection attempts (SQLi, XSS, Path Traversal, Command Injection), credential stuffing and authentication abuse, automated scraping, and abnormal endpoint enumeration. Traditional static signature rules alone struggle to detect behavioral anomalies or novel request variations.

**APIShield** is a defensive API security analysis and monitoring workbench that combines:
1. **Supervised ML Attack Classification** (`RandomForestClassifier` and optional `LogisticRegression` baseline)
2. **Unsupervised Behavioral Anomaly Detection** (`IsolationForest` calibrated on baseline traffic)
3. **Configurable Rule-Based Detection Engine** (threshold, auth-abuse, and method-path checks)
4. **Unified Risk Scoring & Explanation Engine** (0–100 score, severity bands, recommended defensive action)
5. **MLOps & Observability** (Dataset management, model training, registry/versioning, MLflow/local experiment tracking, PSI feature drift monitoring, and Prometheus-compatible metrics)

---

## 2. Core Features

- **Overview Dashboard (`/dashboard`)**: Live KPI grid, 5 data-driven Recharts visualizations, traffic simulator controls, recent events, and high-severity alerts. Starts clean with no fabricated historical traffic until you generate simulated traffic or analyze requests.
- **Traffic Monitor (`/traffic`)**: Server-side paginated, sortable, filterable request stream with redacted header inspection, extracted feature vector viewer, analyst feedback, and CSV export.
- **Threat Analyzer (`/analyzer`)**: Interactive request inspector with Zod-validated forms, 6 harmless demonstration presets, class probability bars, rule hits, and full risk explanation. Payloads are **never executed**.
- **Alerts & Incident Management (`/alerts`)**: Threshold-triggered alerts with status transitions (`OPEN`, `INVESTIGATING`, `RESOLVED`, `FALSE_POSITIVE`), analyst assignment, and investigation notes.
- **ML Models & Registry (`/models`)**: Train models on synthetic or uploaded CSV datasets, view real held-out evaluation metrics (Accuracy, Precision, Recall, F1, ROC-AUC, Confusion Matrix), compare versions, activate, or archive.
- **Experiments (`/experiments`)**: Persistent run tracking with MLflow local file store and SQLite fallback.
- **Datasets (`/datasets`)**: Safe CSV upload (10 MB limit, no execution), 100-row preview, missing-value handling, schema adapter for raw request CSVs, and reproducible synthetic dataset generation.
- **Monitoring & Drift (`/monitoring`)**: Latency trends (avg & P95), detection rate, DB/model health, Population Stability Index (PSI) feature drift, and `/api/monitoring/metrics` Prometheus endpoint.
- **Settings (`/settings`)**: Persistent risk weights, alert thresholds, IsolationForest sensitivity, and custom rule CRUD.

---

## 3. Architecture & ML Methodology

```
API Request / Telemetry
   │
   ▼
[Feature Extraction] ──► 20 non-executing numeric features (lexical + behavioral + entropy)
   │
   ├──► [Supervised Classifier]  (RandomForestClassifier)  ──► Attack Prob (45% default)
   ├──► [Anomaly Detector]       (IsolationForest)         ──► Anomaly Score (35% default)
   └──► [Rule Engine]            (10+ defensive rules)     ──► Rule Score (20% default)
          │
          ▼
[Unified Risk Scoring Engine] ──► Risk Score [0..100], Severity (LOW/MED/HIGH/CRIT), Decision
          │
          ▼
[Persistence & Alerts] ──► SQLite (SQLAlchemy 2.x) + Conditional Alert + WebSocket Broadcast
```

### Risk Scoring Formula
`raw_score = w_clf * (attack_probability * 100) + w_anom * (anomaly_score * 100) + w_rule * rule_score`  
- Weights are normalized across available models and configurable in Settings (`0.45 / 0.35 / 0.20` default).
- Severity bands: `LOW (0–24)`, `MEDIUM (25–49)`, `HIGH (50–74)`, `CRITICAL (75–100)`.
- Rule contributions use category grouping (`max + 0.35 * secondary`) to prevent naive double-counting.

---

## 4. Database Schema (SQLite + SQLAlchemy 2.x + Alembic)

10 relational tables with foreign keys and query indexes:
- `request_events` — analyzed request metadata, redacted headers, 20-feature vector, ML outputs, risk score, latency, `simulation_flag`
- `alerts` — threshold-triggered alerts linked to `request_events.id`
- `datasets` — uploaded/synthetic dataset metadata, column stats, missing counts, `synthetic_flag`
- `experiments` — experiment groupings
- `training_runs` — run parameters, metrics, duration, logs, artifact paths
- `model_registry` — versioned artifacts, active/archived states
- `detection_rules` — configurable rule definitions
- `app_settings` — persisted JSON settings
- `feedback` — analyst confirmation / false-positive labels
- `system_metrics` — metric snapshot schema

---

## 5. Setup & Run Instructions

### Prerequisites
- Python 3.11+ (tested on Python 3.14.6)
- Node.js 20+ and npm (tested on Node v24.4.1 / npm 11.21.2)

### macOS / Linux Setup

1. **Configure Environment:**
   ```bash
   cp .env.example .env
   ```

2. **Backend Setup & Start:**
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   alembic upgrade head
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
   On first startup, the backend automatically initializes default settings, 10 detection rules, generates a reproducible 1,800-row synthetic demo dataset, and trains/activates initial `RandomForestClassifier` and `IsolationForest` artifacts.

3. **Frontend Setup & Start (new terminal):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open: `http://localhost:5173`  
   Backend OpenAPI Docs: `http://localhost:8000/docs`

### Windows Setup (PowerShell)

```powershell
copy .env.example .env

cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# In a second PowerShell terminal:
cd frontend
npm install
npm run dev
```

### Docker Compose Setup

```bash
cp .env.example .env
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`

---

## 6. Testing

### Backend Tests (Pytest + HTTPX)
```bash
cd backend
.venv/bin/pytest -v
```

### Frontend Tests & Build (Vitest + TypeScript + Vite)
```bash
cd frontend
npm run lint
npm test
npm run build
```

---

## 7. Synthetic Data Disclaimer, Limitations & Future Scope

- **Synthetic Data Disclosure:** Startup models are trained on locally generated, reproducible synthetic API traffic (`seed=42`). Evaluation metrics reflect held-out splits of synthetic samples and **do not represent validated real-world production accuracy**.
- **Simulated Traffic vs Real Traffic:** All traffic generated by the Traffic Simulator is tagged `simulation_flag=true` and labeled `SIM` / `SIMULATED TRAFFIC` in the UI.
- **Defensive Posture:** Request strings and uploaded CSVs are inspected lexically and never executed.
- **Future Scope (Not Implemented):** Live reverse-proxy/API gateway inline interception, automated firewall blocking, multi-user authentication/RBAC, distributed Kafka ingestion, deep learning sequence models, and Kubernetes deployment manifests.

See detailed guides in [`docs/`](docs/):
- [`docs/architecture.md`](docs/architecture.md)
- [`docs/api.md`](docs/api.md)
- [`docs/ml_pipeline.md`](docs/ml_pipeline.md)
- [`docs/datasets.md`](docs/datasets.md)
- [`docs/demo_guide.md`](docs/demo_guide.md)
- [`docs/limitations.md`](docs/limitations.md)
