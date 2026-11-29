# APIShield REST & WebSocket API Reference

Interactive OpenAPI documentation is available at `http://localhost:8000/docs` when the backend is running.

## Health
- `GET /api/health` — Full system, database, model, and simulation status
- `GET /api/health/ready` — Readiness probe
- `GET /api/health/live` — Liveness probe

## Threat Analysis & Traffic
- `POST /api/analyze` — Analyze an API request payload + behavioral telemetry, persist `RequestEvent`, and conditionally create `Alert`
- `GET /api/requests` — Paginated, sortable, filterable list (`method`, `classification`, `severity`, `endpoint`, `source_ip`, `min_risk`, `search`)
- `GET /api/requests/stats` — Aggregate counts and averages
- `GET /api/requests/export` — Streaming CSV download of filtered request events
- `GET /api/requests/{request_id}` — Full request detail including redacted headers and 20-feature vector

## Alerts & Feedback
- `GET /api/alerts` — Paginated alerts with severity/status/category/search filters
- `GET /api/alerts/stats` — Alert status breakdown
- `GET /api/alerts/{alert_id}` — Single alert detail
- `PATCH /api/alerts/{alert_id}` — Update `status` (`OPEN`, `INVESTIGATING`, `RESOLVED`, `FALSE_POSITIVE`), `assigned_to`, `notes`
- `POST /api/feedback` / `GET /api/feedback` — Record and list analyst feedback

## Dashboard & Simulation
- `GET /api/dashboard/overview?window=24h` — KPI metrics, recent events, latest alerts, model/sim status
- `GET /api/dashboard/traffic-series` — Time-bucketed normal vs suspicious volume
- `GET /api/dashboard/threat-series` — Threat count, anomaly count, avg risk trend
- `GET /api/dashboard/category-distribution` — Counts by predicted class
- `GET /api/dashboard/risk-distribution` — Counts across LOW/MEDIUM/HIGH/CRITICAL bins
- `POST /api/simulation/start` / `POST /api/simulation/stop` / `GET /api/simulation/status`
- `POST /api/simulation/generate` — Synchronous batch generation (or `one_per_category`)
- `DELETE /api/simulation/events` — Deletes only `simulation_flag=true` events and linked alerts

## Datasets, Models, Experiments & Monitoring
- `POST /api/datasets/upload` — Multipart CSV upload (max 10 MB)
- `POST /api/datasets/synthetic` — Generate reproducible synthetic dataset
- `GET /api/datasets`, `GET /api/datasets/{id}`, `GET /api/datasets/{id}/preview`, `POST /api/datasets/{id}/prepare`, `DELETE /api/datasets/{id}`
- `GET /api/models`, `GET /api/models/active`, `GET /api/models/compare`
- `POST /api/models/train` (`?sync=true` optional), `GET /api/models/train/{run_id}`, `GET /api/models/train/{run_id}/metrics`
- `POST /api/models/{model_id}/activate`, `POST /api/models/{model_id}/archive`
- `GET /api/experiments`, `GET /api/experiments/{id}`, `GET /api/experiments/{id}/runs`, `GET /api/experiments/runs/{run_id}`
- `GET /api/monitoring/overview`, `GET /api/monitoring/latency`, `GET /api/monitoring/traffic`, `GET /api/monitoring/model-health`, `GET /api/monitoring/drift`, `GET /api/monitoring/metrics` (Prometheus)
- `GET /api/settings`, `PATCH /api/settings`, `POST /api/settings/reset`
- `GET /api/rules`, `POST /api/rules`, `PATCH /api/rules/{id}`, `DELETE /api/rules/{id}`
- `WS /ws/events` — Real-time event broadcast stream
