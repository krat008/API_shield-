import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/api/client';
import {
  Badge,
  Button,
  ErrorBanner,
  LoadingGrid,
  MetricCell,
  PageHeader,
  Panel,
} from '@/components/ui/Primitives';
import { formatTimestamp, statusBadgeClass } from '@/utils/format';

export const MonitoringPage: React.FC = () => {
  const overviewQ = useQuery<any>({
    queryKey: ['monitoring', 'overview'],
    queryFn: async () => (await apiClient.get('/api/monitoring/overview')).data,
    refetchInterval: 6000,
  });

  const latencyQ = useQuery<Array<{ id: number; timestamp: string; latency_ms: number; risk_score: number }>>({
    queryKey: ['monitoring', 'latency'],
    queryFn: async () => (await apiClient.get('/api/monitoring/latency?limit=40')).data,
    refetchInterval: 6000,
  });

  const driftQ = useQuery<any>({
    queryKey: ['monitoring', 'drift'],
    queryFn: async () => (await apiClient.get('/api/monitoring/drift')).data,
    refetchInterval: 10000,
  });

  if (overviewQ.isLoading) return <LoadingGrid rows={5} />;
  if (overviewQ.isError) return <ErrorBanner message={getErrorMessage(overviewQ.error)} onRetry={() => overviewQ.refetch()} />;

  const ov = overviewQ.data!;
  const drift = driftQ.data;
  const promUrl = `${import.meta.env.VITE_API_BASE_URL || ''}/api/monitoring/metrics`;

  return (
    <div className="space-y-4">
      <PageHeader
        code="08 // OBSERVABILITY & DRIFT"
        title="System Monitoring & Feature Drift"
        subtitle="Runtime latency, detection throughput, model health, database status, and Population Stability Index (PSI) drift tracking."
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => { overviewQ.refetch(); driftQ.refetch(); latencyQ.refetch(); }}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <a
              href={promUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-industrial bg-[#F2F3F5] px-3 py-1.5 text-[11px] inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Prometheus Metrics
            </a>
          </div>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 border border-[#111111] bg-[#111111] gap-[1px]">
        <MetricCell label="TOTAL REQUESTS" value={ov.total_requests} subtext={`${ov.requests_per_minute} req/min (last 60s)`} />
        <MetricCell
          label="AVG / P95 LATENCY"
          value={`${ov.average_latency_ms} ms`}
          subtext={ov.p95_latency_ms !== null ? `P95: ${ov.p95_latency_ms} ms` : 'P95 requires >= 5 events'}
        />
        <MetricCell
          label="DETECTION RATE"
          value={`${ov.detection_rate_pct}%`}
          accent={ov.detection_rate_pct > 40 ? 'orange' : 'blue'}
          subtext={`${ov.detections_count} flagged // ${ov.false_positive_feedback_count} FP`}
        />
        <MetricCell
          label="MODEL & DB HEALTH"
          value={ov.model_health.status}
          accent={ov.model_health.status === 'HEALTHY' && ov.database_healthy ? 'ok' : 'orange'}
          subtext={`DB: ${ov.database_healthy ? 'OK' : 'ERR'} // ${ov.model_health.classifier_version || 'unloaded'}`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel title="ANALYSIS LATENCY TREND (MS)" className="lg:col-span-6">
          <div className="p-4 h-64">
            {!latencyQ.data || latencyQ.data.length === 0 ? (
              <div className="text-xs font-mono text-[#6B6B6B]">No latency samples yet. Analyze or simulate traffic to observe latency.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={latencyQ.data}>
                  <CartesianGrid stroke="#D1D3D6" strokeDasharray="2 2" />
                  <XAxis dataKey="id" tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                  <YAxis tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                  <Tooltip contentStyle={{ backgroundColor: '#F2F3F5', border: '1px solid #111111', fontSize: 11 }} />
                  <Line type="monotone" dataKey="latency_ms" name="Latency (ms)" stroke="#0047AB" strokeWidth={2} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>

        <Panel
          title="FEATURE DRIFT MONITOR (PSI)"
          className="lg:col-span-6"
          rightSlot={drift && <Badge className={statusBadgeClass(drift.status)}>{drift.status}</Badge>}
        >
          {!drift ? (
            <div className="p-4"><LoadingGrid rows={3} /></div>
          ) : (
            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 border border-[#111111] bg-[#111111] gap-[1px]">
                <div className="bg-[#FFFFFF] p-2.5">
                  <div className="micro-label">MEAN PSI SCORE</div>
                  <div className="font-mono text-lg font-bold mt-0.5">{drift.overall_drift_score.toFixed(4)}</div>
                </div>
                <div className="bg-[#FFFFFF] p-2.5">
                  <div className="micro-label">RECENT WINDOW</div>
                  <div className="font-mono text-lg font-bold mt-0.5">{drift.sample_count} reqs</div>
                </div>
                <div className="bg-[#FFFFFF] p-2.5">
                  <div className="micro-label">DRIFTED FEATURES</div>
                  <div className="font-mono text-lg font-bold mt-0.5 text-[#FF4D00]">{drift.drifted_features.length}</div>
                </div>
              </div>

              <p className="text-[11px] font-mono bg-[#FFFFFF] border border-[#111111] p-2.5">
                {drift.explanation}
              </p>

              <div className="text-[10px] font-mono text-[#6B6B6B]">
                Method: {drift.method} // Updated: {formatTimestamp(drift.last_calculated)}
              </div>

              {drift.feature_details && drift.feature_details.length > 0 && (
                <div className="max-h-48 overflow-y-auto border border-[#111111]">
                  <table className="w-full text-[11px] font-mono border-collapse">
                    <thead>
                      <tr className="bg-[#E4E5E7] border-b border-[#111111]">
                        <th className="p-1.5 text-left">FEATURE</th>
                        <th className="p-1.5 text-right">PSI</th>
                        <th className="p-1.5 text-right">BASE MEAN</th>
                        <th className="p-1.5 text-right">RECENT MEAN</th>
                        <th className="p-1.5">STATUS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {drift.feature_details.map((f: any) => (
                        <tr key={f.feature} className="border-b border-[#D1D3D6] bg-[#FFFFFF]">
                          <td className="p-1.5">{f.feature}</td>
                          <td className="p-1.5 text-right font-bold">{f.psi.toFixed(4)}</td>
                          <td className="p-1.5 text-right">{f.baseline_mean}</td>
                          <td className="p-1.5 text-right">{f.recent_mean}</td>
                          <td className="p-1.5">
                            <Badge className={statusBadgeClass(f.status)}>{f.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
