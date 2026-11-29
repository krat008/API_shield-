# APIShield College & Viva Demonstration Guide

This walkthrough operates completely offline after initial installation.

1. **Overview (`/dashboard`)**: Point out the Neo-Industrial Swiss Grid layout, system health (`SYS: NOMINAL`), active model version, and clean empty state (no fabricated history).
2. **Generate Demo Traffic**: Click **Generate Demo Traffic (15)** (or **Start Simulation**). Explain that simulated events are explicitly tagged `SIM` and pass through the live ML + Rules backend pipeline.
3. **Traffic Monitor (`/traffic`)**: Show the paginated table, filter by severity (`HIGH` / `CRITICAL`), click a row to open the drawer, and point out `[REDACTED]` sensitive headers and the 20-feature vector. Export CSV to verify download.
4. **Threat Analyzer — Normal (`/analyzer`)**: Select **Normal Request** preset and click **Analyze Request**. Show low risk score (`< 25`), `Normal` classification, and `NORMAL` decision.
5. **Threat Analyzer — Suspicious**: Click **Suspicious SQL-like Input** (or **Script-like Input** / **Path Traversal**) and click **Analyze Request**. Show classification confidence, rule hit (`SQL Injection Pattern Indicator`), unified risk score, severity, explanation, and automatic Alert creation.
6. **Behavioral Anomaly**: Click **Behavioral Anomaly** preset (high RPM `320`, high endpoint diversity `38`). Explain how IsolationForest flags behavioral deviations even without SQL/XSS signatures.
7. **Unified Risk Scoring**: Explain the `45% Classifier + 35% IsolationForest + 20% Rules` formula.
8. **Alerts (`/alerts`)**: Open the generated alert, review its incident timeline, add investigation notes, and transition status from `OPEN` to `INVESTIGATING` or `RESOLVED`.
9. **Dashboard Refresh (`/dashboard`)**: Return to Overview and show updated KPI cells and all 5 live charts.
10. **ML Models (`/models`)**: Inspect active RandomForest and IsolationForest models, open the detail drawer to show real confusion matrix & per-class F1 scores, and optionally train a new model version.
11. **Experiments (`/experiments`)**: Show persisted training runs, durations, parameters, and logs.
12. **Datasets (`/datasets`)**: Show dataset metadata, label distribution, and 100-row CSV preview.
13. **Monitoring (`/monitoring`)**: Show latency trend, P95 latency, PSI feature drift table, and Prometheus `/api/monitoring/metrics` output.
