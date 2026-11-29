# Limitations, Disclosures & Troubleshooting

## Known Limitations
1. **Synthetic Baseline Models:** Default models are trained on synthetic data (`seed=42`) and must not be represented as validated on real enterprise API traffic.
2. **Single-Node SQLite:** Suitable for local experimentation, academic demos, and single-host workloads; not designed for distributed high-throughput ingestion.
3. **Basic Drift Detection:** PSI compares 8 numerical features over a sliding recent window (`200` events) against training baseline samples; it does not implement multivariate concept-drift tests or automated retraining triggers.
4. **No Inline Blocking / Proxy:** APIShield analyzes submitted or simulated telemetry defensively and does not sit inline in front of production APIs.
5. **Local Auth Omitted:** Identified explicitly as a local development/demo environment (`LOCAL DEMO ENV`).

## Troubleshooting
- **Frontend shows `SYSTEM ERROR` / Network Error:** Verify the FastAPI backend is running on port `8000` (`http://localhost:8000/api/health`).
- **Port already in use:** Stop existing processes on `8000` or `5173`, or override `BACKEND_PORT` in `.env`.
- **Reset demo traffic without losing models:** Click **Clear Demo** on the Dashboard (calls `DELETE /api/simulation/events`).
- **MLflow tracking errors:** Set `ENABLE_MLFLOW=false` in `.env`; APIShield automatically persists all runs in SQLite.
