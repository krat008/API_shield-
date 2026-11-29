import React from 'react';
import { PageHeader, Panel } from '@/components/ui/Primitives';

export const AboutPage: React.FC = () => (
  <div className="space-y-4">
    <PageHeader
      code="10 // ARCHITECTURE & DISCLOSURES"
      title="About APIShield"
      subtitle="APIShield — Machine Learning-Based API Threat Detection and Behavioral Anomaly Monitoring."
    />

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
      <Panel title="SYSTEM OVERVIEW & METHODOLOGY">
        <div className="p-4 space-y-2.5">
          <p>
            APIShield is a defensive API security monitoring and threat-analysis platform designed for academic research, technical demonstrations, and local experimentation.
          </p>
          <p>It combines three independent detection layers into a unified 0–100 risk score:</p>
          <ul className="list-disc pl-5 space-y-1 font-mono text-[11px]">
            <li>Supervised Classification (RandomForestClassifier / LogisticRegression): 45% default weight</li>
            <li>Unsupervised Behavioral Anomaly Detection (IsolationForest): 35% default weight</li>
            <li>Defensive Static & Behavioral Rules Engine: 20% default weight</li>
          </ul>
          <p>
            All inspected payloads are tokenized safely into 20 numeric features. Request bodies, queries, and uploaded CSV files are never executed.
          </p>
        </div>
      </Panel>

      <Panel title="SYNTHETIC DATA & LIMITATIONS DISCLOSURE">
        <div className="p-4 space-y-2.5">
          <div className="p-2.5 bg-[#FFFFFF] border-l-4 border-l-[#D99000] border border-[#111111] font-mono text-[11px]">
            Default startup models are trained on locally generated, reproducible synthetic demonstration data. Synthetic accuracy/F1 metrics do not represent validated real-world production performance.
          </div>
          <p className="font-semibold uppercase micro-label pt-1">Implemented Scope vs Future Scope</p>
          <ul className="list-disc pl-5 space-y-1 text-[11px]">
            <li>Local SQLite persistence, Alembic migrations, MLflow/local experiment tracking, PSI drift checks, and CSV dataset adapters are implemented.</li>
            <li>Live production API gateway proxying, automated firewall blocking, multi-user RBAC, and distributed streaming ingestion remain future scope.</li>
          </ul>
        </div>
      </Panel>

      <Panel title="TECHNOLOGY STACK" className="md:col-span-2">
        <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-[11px]">
          <div>
            <div className="micro-label mb-1.5">FRONTEND</div>
            <div>React 18 + TypeScript + Vite</div>
            <div>Tailwind CSS + Neo-Industrial Swiss Grid</div>
            <div>TanStack Query + React Hook Form + Zod</div>
            <div>Recharts + Lucide Icons</div>
          </div>
          <div>
            <div className="micro-label mb-1.5">BACKEND & STORAGE</div>
            <div>Python 3.14 + FastAPI + Uvicorn</div>
            <div>SQLAlchemy 2.x + SQLite + Alembic</div>
            <div>WebSockets + Prometheus Metrics</div>
          </div>
          <div>
            <div className="micro-label mb-1.5">ML & MLOPS</div>
            <div>Scikit-learn (RandomForest, IsolationForest)</div>
            <div>Pandas + NumPy + Joblib</div>
            <div>MLflow + Local Registry & PSI Drift</div>
          </div>
        </div>
      </Panel>
    </div>
  </div>
);
