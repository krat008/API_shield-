import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Play, Square, Trash2, Zap } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/api/client';
import { AppSettingsResponse, DashboardOverview } from '@/types/api';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingGrid,
  MetricCell,
  PageHeader,
  Panel,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { formatTimestamp, severityBadgeClass, statusBadgeClass } from '@/utils/format';

const WINDOWS = [
  { id: '15m', label: '15M' },
  { id: '1h', label: '1H' },
  { id: '24h', label: '24H' },
  { id: '7d', label: '7D' },
];

export const DashboardPage: React.FC = () => {
  const [windowRange, setWindowRange] = useState('24h');
  const [simProfile, setSimProfile] = useState('mixed');
  const [simRate, setSimRate] = useState(1.5);
  const [simAttackPct, setSimAttackPct] = useState(30);
  const [simDuration, setSimDuration] = useState(60);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const simulatorInitialized = useRef(false);

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const settingsQ = useQuery<AppSettingsResponse>({
    queryKey: ['settings'],
    queryFn: async () => (await apiClient.get('/api/settings')).data,
  });

  const pollMs =
    settingsQ.data?.app_preferences?.auto_refresh_enabled === false
      ? false
      : settingsQ.data?.app_preferences?.realtime_polling_interval_ms ?? 5000;

  useEffect(() => {
    const defaults = settingsQ.data?.simulator_defaults;
    if (!defaults || simulatorInitialized.current) return;
    simulatorInitialized.current = true;
    setSimProfile(defaults.default_profile || 'mixed');
    setSimRate(defaults.default_rate_per_second || 1.5);
    setSimAttackPct(defaults.default_attack_percentage ?? 30);
    setSimDuration(defaults.default_duration_seconds || 60);
  }, [settingsQ.data]);

  const overviewQ = useQuery<DashboardOverview>({
    queryKey: ['dashboard', 'overview', windowRange],
    queryFn: async () => (await apiClient.get(`/api/dashboard/overview?window=${windowRange}`)).data,
    refetchInterval: pollMs,
  });

  const trafficSeriesQ = useQuery<Array<{ bucket: string; normal: number; suspicious: number; total: number }>>({
    queryKey: ['dashboard', 'traffic-series', windowRange],
    queryFn: async () => (await apiClient.get(`/api/dashboard/traffic-series?window=${windowRange}`)).data,
    refetchInterval: pollMs,
  });

  const threatSeriesQ = useQuery<Array<{ bucket: string; threats: number; anomalies: number; avg_risk: number }>>({
    queryKey: ['dashboard', 'threat-series', windowRange],
    queryFn: async () => (await apiClient.get(`/api/dashboard/threat-series?window=${windowRange}`)).data,
    refetchInterval: pollMs,
  });

  const categoryDistQ = useQuery<Array<{ category: string; count: number }>>({
    queryKey: ['dashboard', 'category-dist', windowRange],
    queryFn: async () => (await apiClient.get(`/api/dashboard/category-distribution?window=${windowRange}`)).data,
    refetchInterval: pollMs,
  });

  const riskDistQ = useQuery<Array<{ range: string; count: number }>>({
    queryKey: ['dashboard', 'risk-dist', windowRange],
    queryFn: async () => (await apiClient.get(`/api/dashboard/risk-distribution?window=${windowRange}`)).data,
    refetchInterval: pollMs,
  });

  const generateDemoMutation = useMutation({
    mutationFn: async (profileOverride?: string) =>
      (
        await apiClient.post('/api/simulation/generate', {
          profile: profileOverride || simProfile,
          count: 15,
          attack_percentage: simAttackPct,
        })
      ).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      pushToast({
        title: 'Simulated Traffic Processed',
        description: `Generated ${data.generated_count} synthetic requests through ML pipeline.`,
        variant: 'success',
      });
    },
    onError: (err) => pushToast({ title: 'Simulation Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const startSimMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post('/api/simulation/start', {
          profile: simProfile,
          rate_per_second: simRate,
          attack_percentage: simAttackPct,
          duration_seconds: simDuration,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['health'] });
      pushToast({ title: 'Live Simulation Started', description: `Profile: ${simProfile} @ ${simRate} req/s`, variant: 'info' });
    },
    onError: (err) => pushToast({ title: 'Start Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const stopSimMutation = useMutation({
    mutationFn: async () => (await apiClient.post('/api/simulation/stop')).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['health'] });
      pushToast({ title: 'Simulation Stopped', variant: 'info' });
    },
  });

  const clearSimMutation = useMutation({
    mutationFn: async () => (await apiClient.delete('/api/simulation/events')).data,
    onSuccess: (data) => {
      setConfirmClearOpen(false);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      pushToast({
        title: 'Demo Traffic Cleared',
        description: `Removed ${data.deleted_events} simulated events and ${data.deleted_alerts} linked alerts.`,
        variant: 'success',
      });
    },
  });

  if (overviewQ.isLoading) return <LoadingGrid rows={6} />;
  if (overviewQ.isError) return <ErrorBanner message={getErrorMessage(overviewQ.error)} onRetry={() => overviewQ.refetch()} />;

  const overview = overviewQ.data!;
  const m = overview.metrics;
  const simActive = overview.simulation_status.active;

  const normalVsSuspicious = [
    { group: 'Normal', count: m.normal_requests },
    { group: 'Suspicious / Threat', count: Math.max(0, m.total_requests - m.normal_requests) },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        code="01 // INSTRUMENTATION OVERVIEW"
        title="Security Operations Overview"
        subtitle="Real-time API threat telemetry combining supervised classification, IsolationForest behavioral anomaly detection, and defensive rules."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex border border-[#111111] bg-[#F2F3F5]">
              {WINDOWS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWindowRange(w.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-mono border-r last:border-r-0 border-[#111111] ${
                    windowRange === w.id ? 'bg-[#111111] text-[#FFFFFF]' : 'hover:bg-[#FFFFFF]'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <Button variant="primary" size="sm" onClick={() => navigate('/analyzer')}>
              Analyze Request
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/alerts')}>
              View Alerts
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/models')}>
              Train Model
            </Button>
          </div>
        }
      />

      {/* 8-cell Structured KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 border border-[#111111] bg-[#111111] gap-[1px]">
        <MetricCell label="TOTAL REQUESTS" value={m.total_requests} subtext={`Window: ${windowRange.toUpperCase()}`} />
        <MetricCell label="NORMAL TRAFFIC" value={m.normal_requests} accent="ok" subtext="Baseline compliant" />
        <MetricCell
          label="THREATS DETECTED"
          value={m.threats_detected}
          accent={m.threats_detected > 0 ? 'orange' : 'none'}
          subtext="Classifier or risk >= 50"
        />
        <MetricCell
          label="ANOMALOUS BEHAVIOR"
          value={m.anomalous_requests}
          accent={m.anomalous_requests > 0 ? 'warn' : 'none'}
          subtext="IsolationForest flagged"
        />
        <MetricCell label="OPEN ALERTS" value={m.open_alerts} accent={m.open_alerts > 0 ? 'blue' : 'none'} subtext="Open + Investigating" />
        <MetricCell
          label="HIGH / CRITICAL ALERTS"
          value={m.high_critical_alerts}
          accent={m.high_critical_alerts > 0 ? 'orange' : 'none'}
          subtext="Priority triage queue"
        />
        <MetricCell
          label="DETECTION ENGINE"
          value={m.detection_engine_status}
          accent={m.detection_engine_status === 'ONLINE' ? 'ok' : 'orange'}
          subtext={overview.model_health.classifier_version || 'No model'}
        />
        <MetricCell
          label="AVG ANALYSIS LATENCY"
          value={`${m.average_latency_ms.toFixed(1)} ms`}
          subtext="End-to-end scoring time"
        />
      </div>

      {/* Traffic Simulator Control Strip */}
      <Panel
        title="TRAFFIC SIMULATOR & DEMO GENERATOR (SIMULATED TRAFFIC)"
        rightSlot={
          <Badge className={simActive ? 'bg-[#FF4D00] text-[#111111] border-[#111111]' : 'bg-[#E4E5E7] text-[#6B6B6B] border-[#111111]'}>
            {simActive ? `RUNNING (${overview.simulation_status.generated_count} EVENTS)` : 'IDLE'}
          </Badge>
        }
      >
        <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="micro-label block mb-1">TRAFFIC PROFILE</label>
            <select
              value={simProfile}
              onChange={(e) => setSimProfile(e.target.value)}
              className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            >
              <option value="mixed">Mixed Traffic</option>
              <option value="normal">Normal Traffic</option>
              <option value="attack_demo">Attack Demonstration</option>
              <option value="behavioral_anomaly">Behavioral Anomaly</option>
              <option value="auth_abuse">Authentication Abuse</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="micro-label block mb-1">RATE (REQ/SEC): {simRate}</label>
            <input
              type="range"
              min="0.5"
              max="5"
              step="0.5"
              value={simRate}
              onChange={(e) => setSimRate(Number(e.target.value))}
              className="w-full accent-[#FF4D00]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="micro-label block mb-1">ATTACK RATIO: {simAttackPct}%</label>
            <input
              type="range"
              min="0"
              max="100"
              step="10"
              value={simAttackPct}
              onChange={(e) => setSimAttackPct(Number(e.target.value))}
              className="w-full accent-[#FF4D00]"
            />
          </div>
          <div className="md:col-span-1">
            <label className="micro-label block mb-1">DURATION (S)</label>
            <input
              type="number"
              min="5"
              max="3600"
              step="5"
              value={simDuration}
              onChange={(e) => setSimDuration(Number(e.target.value))}
              className="w-full h-8 px-1.5 bg-[#FFFFFF] border border-[#111111] font-mono text-xs"
            />
          </div>
          <div className="md:col-span-4 flex flex-wrap gap-2 justify-end">
            <Button
              variant="blue"
              size="sm"
              disabled={generateDemoMutation.isPending}
              onClick={() => generateDemoMutation.mutate(undefined)}
            >
              <Zap className="w-3.5 h-3.5" />
              {generateDemoMutation.isPending ? 'Generating...' : 'Generate Demo Traffic (15)'}
            </Button>
            {!simActive ? (
              <Button
                variant="primary"
                size="sm"
                disabled={startSimMutation.isPending}
                onClick={() => startSimMutation.mutate()}
              >
                <Play className="w-3.5 h-3.5" /> Start Simulation
              </Button>
            ) : (
              <Button
                variant="danger"
                size="sm"
                disabled={stopSimMutation.isPending}
                onClick={() => stopSimMutation.mutate()}
              >
                <Square className="w-3.5 h-3.5" /> Stop Simulation
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setConfirmClearOpen(true)}>
              <Trash2 className="w-3.5 h-3.5" /> Clear Demo
            </Button>
          </div>
        </div>
      </Panel>

      {/* Clean Empty State vs Real Charts */}
      {m.total_requests === 0 ? (
        <EmptyState
          title="No Analyzed API Requests Recorded"
          description="The database starts clean without fabricated traffic history. Click Generate Demo Traffic to run simulated requests through the live ML pipeline, or inspect a payload in Threat Analyzer."
          action={
            <div className="flex gap-2">
              <Button variant="primary" onClick={() => generateDemoMutation.mutate('mixed')}>
                Generate Demo Traffic
              </Button>
              <Button variant="secondary" onClick={() => navigate('/analyzer')}>
                Open Threat Analyzer
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Panel title="01 // REQUEST VOLUME OVER TIME (NORMAL VS SUSPICIOUS)" className="lg:col-span-7">
              <div className="p-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trafficSeriesQ.data || []}>
                    <CartesianGrid stroke="#D1D3D6" strokeDasharray="2 2" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                    <YAxis tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" allowDecimals={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#F2F3F5', border: '1px solid #111111', fontSize: 11 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="normal" name="Normal" stackId="a" fill="#0047AB" />
                    <Bar dataKey="suspicious" name="Suspicious" stackId="a" fill="#FF4D00" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="02 // THREAT DETECTION & RISK TREND" className="lg:col-span-5">
              <div className="p-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={threatSeriesQ.data || []}>
                    <CartesianGrid stroke="#D1D3D6" strokeDasharray="2 2" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                    <YAxis tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                    <Tooltip contentStyle={{ backgroundColor: '#F2F3F5', border: '1px solid #111111', fontSize: 11 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="threats" name="Threats" stroke="#FF4D00" strokeWidth={2} dot={{ r: 2 }} />
                    <Line type="monotone" dataKey="anomalies" name="Anomalies" stroke="#0047AB" strokeWidth={2} dot={{ r: 2 }} />
                    <Line type="monotone" dataKey="avg_risk" name="Avg Risk" stroke="#111111" strokeWidth={1.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Panel title="03 // NORMAL VS SUSPICIOUS">
              <div className="p-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={normalVsSuspicious}>
                    <CartesianGrid stroke="#D1D3D6" strokeDasharray="2 2" />
                    <XAxis dataKey="group" tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                    <YAxis tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" allowDecimals={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#F2F3F5', border: '1px solid #111111', fontSize: 11 }} />
                    <Bar dataKey="count" name="Requests">
                      <Cell fill="#0047AB" />
                      <Cell fill="#FF4D00" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="04 // ATTACK CATEGORIES">
              <div className="p-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryDistQ.data || []} layout="vertical">
                    <CartesianGrid stroke="#D1D3D6" strokeDasharray="2 2" />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" allowDecimals={false} />
                    <YAxis type="category" dataKey="category" width={115} tick={{ fontSize: 9, fill: '#111111' }} stroke="#111111" />
                    <Tooltip contentStyle={{ backgroundColor: '#F2F3F5', border: '1px solid #111111', fontSize: 11 }} />
                    <Bar dataKey="count" name="Events" fill="#111111" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="05 // RISK SCORE DISTRIBUTION">
              <div className="p-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={riskDistQ.data || []}>
                    <CartesianGrid stroke="#D1D3D6" strokeDasharray="2 2" />
                    <XAxis dataKey="range" tick={{ fontSize: 9, fill: '#111111' }} stroke="#111111" />
                    <YAxis tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" allowDecimals={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#F2F3F5', border: '1px solid #111111', fontSize: 11 }} />
                    <Bar dataKey="count" name="Requests">
                      {(riskDistQ.data || []).map((entry, idx) => (
                        <Cell
                          key={entry.range}
                          fill={idx === 0 ? '#287A4B' : idx === 1 ? '#D99000' : '#FF4D00'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        </>
      )}

      {/* Recent Security Events & Latest Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel
          title="RECENT SECURITY EVENTS"
          className="lg:col-span-7"
          rightSlot={
            <Button variant="secondary" size="sm" onClick={() => navigate('/traffic')}>
              Open Traffic Monitor
            </Button>
          }
        >
          {overview.recent_events.length === 0 ? (
            <div className="p-6 text-xs font-mono text-[#6B6B6B]">No request events recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                    <th className="p-2.5">TIME</th>
                    <th className="p-2.5">SOURCE IP</th>
                    <th className="p-2.5">REQUEST</th>
                    <th className="p-2.5">CLASSIFICATION</th>
                    <th className="p-2.5 text-right">RISK</th>
                    <th className="p-2.5">SEV</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.recent_events.map((ev) => (
                    <tr key={ev.id} className="border-b border-[#D1D3D6] hover:bg-[#FFFFFF]">
                      <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{formatTimestamp(ev.timestamp)}</td>
                      <td className="p-2.5 font-mono text-[11px]">{ev.source_ip}</td>
                      <td className="p-2.5 font-mono text-[11px] max-w-[180px] truncate" title={`${ev.method} ${ev.endpoint}`}>
                        <span className="font-semibold">{ev.method}</span> {ev.endpoint}
                      </td>
                      <td className="p-2.5 text-[11px]">
                        {ev.classification}
                        {ev.simulation_flag && (
                          <span className="ml-1.5 text-[9px] font-mono px-1 border border-[#6B6B6B] text-[#6B6B6B]">
                            SIM
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 font-mono text-right font-semibold">{ev.risk_score.toFixed(1)}</td>
                      <td className="p-2.5">
                        <Badge className={severityBadgeClass(ev.severity)}>{ev.severity}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="LATEST HIGH-SEVERITY ALERTS"
          className="lg:col-span-5"
          rightSlot={
            <Button variant="secondary" size="sm" onClick={() => navigate('/alerts')}>
              Manage Alerts
            </Button>
          }
        >
          {overview.latest_alerts.length === 0 ? (
            <div className="p-6 text-xs font-mono text-[#6B6B6B]">
              No active alerts. Alerts are generated only when risk thresholds are exceeded.
            </div>
          ) : (
            <div className="divide-y divide-[#D1D3D6]">
              {overview.latest_alerts.map((al) => (
                <div key={al.id} className="p-3 hover:bg-[#FFFFFF] flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge className={severityBadgeClass(al.severity)}>{al.severity}</Badge>
                      <Badge className={statusBadgeClass(al.status)}>{al.status}</Badge>
                      <span className="font-mono text-[10px] text-[#6B6B6B]">
                        {formatTimestamp(al.created_at)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold mt-1 truncate" title={al.title}>
                      {al.title}
                    </div>
                    <div className="text-[11px] font-mono text-[#6B6B6B] mt-0.5">
                      {al.source_ip} // {al.attack_category}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-[#FF4D00] shrink-0">
                    {al.risk_score.toFixed(0)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear Simulated Demo Traffic"
        description="This removes only simulation-generated request events and their linked alerts. Uploaded datasets, trained ML models, and manual analyzer records remain intact."
        confirmLabel="Clear Demo Events"
        onConfirm={() => clearSimMutation.mutate()}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
