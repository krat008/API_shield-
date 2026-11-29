import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient, getErrorMessage } from '@/api/client';
import { TrainingRunItem } from '@/types/api';
import { Badge, Drawer, ErrorBanner, LoadingGrid, PageHeader, Panel } from '@/components/ui/Primitives';
import { formatPct, formatTimestamp, statusBadgeClass } from '@/utils/format';

interface ExperimentsResponse {
  experiments: Array<{
    id: number;
    experiment_uuid: string;
    name: string;
    description: string;
    run_count: number;
    created_at: string;
  }>;
  runs: TrainingRunItem[];
}

export const ExperimentsPage: React.FC = () => {
  const [selectedExp, setSelectedExp] = useState<string>('');
  const [selectedRun, setSelectedRun] = useState<TrainingRunItem | null>(null);
  const [compareIds, setCompareIds] = useState<number[]>([]);

  const expQ = useQuery<ExperimentsResponse>({
    queryKey: ['experiments'],
    queryFn: async () => (await apiClient.get('/api/experiments')).data,
    refetchInterval: (q) => (q.state.data?.runs?.some((r) => r.status === 'TRAINING') ? 3000 : false),
  });

  if (expQ.isLoading) return <LoadingGrid rows={5} />;
  if (expQ.isError) return <ErrorBanner message={getErrorMessage(expQ.error)} onRetry={() => expQ.refetch()} />;

  const { experiments, runs } = expQ.data!;
  const filteredRuns = selectedExp ? runs.filter((r) => r.experiment_name === selectedExp) : runs;
  const comparedRuns = compareIds
    .map((id) => runs.find((r) => r.id === id))
    .filter((r): r is TrainingRunItem => Boolean(r));
  const compareMetricKeys = Array.from(
    new Set(comparedRuns.flatMap((r) => Object.keys(r.metrics || {})))
  ).filter((k) => typeof comparedRuns[0]?.metrics?.[k] === 'number' || typeof comparedRuns[1]?.metrics?.[k] === 'number');

  const toggleCompare = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const formatMetric = (value: unknown) => {
    if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(4);
    if (value === null || value === undefined) return 'N/A';
    return String(value);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        code="06 // MLOPS TRACKING"
        title="Experiments & Training History"
        subtitle="Persisted experiment runs, hyperparameters, metrics, and artifact lineage with MLflow / local SQLite fallback."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {experiments.map((exp) => (
          <button
            key={exp.id}
            type="button"
            onClick={() => setSelectedExp((prev) => (prev === exp.name ? '' : exp.name))}
            className={`text-left p-4 border border-[#111111] transition-colors ${
              selectedExp === exp.name ? 'bg-[#111111] text-[#FFFFFF]' : 'bg-[#F2F3F5] hover:bg-[#FFFFFF]'
            }`}
          >
            <div className="flex justify-between items-center">
              <span className="font-mono text-xs font-bold">{exp.name}</span>
              <Badge className="bg-[#FF4D00] text-[#111111] border-[#111111]">{exp.run_count} RUNS</Badge>
            </div>
            <p className={`text-[11px] mt-1.5 ${selectedExp === exp.name ? 'text-[#D1D3D6]' : 'text-[#6B6B6B]'}`}>
              {exp.description || 'Tracked experiment group'}
            </p>
          </button>
        ))}
      </div>

      {comparedRuns.length === 2 && (
        <Panel
          title="RUN COMPARISON"
          rightSlot={
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-[11px] font-mono underline text-[#0047AB]"
            >
              Clear Comparison
            </button>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                  <th className="p-2.5">METRIC</th>
                  {comparedRuns.map((r) => (
                    <th key={r.id} className="p-2.5 text-right">
                      RUN #{r.id} // {r.model_version}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#D1D3D6]">
                  <td className="p-2.5 font-mono">MODEL TYPE</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="p-2.5 text-right font-mono">
                      {r.model_type}
                    </td>
                  ))}
                </tr>
                <tr className="border-b border-[#D1D3D6]">
                  <td className="p-2.5 font-mono">DATASET</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="p-2.5 text-right font-mono">
                      {r.dataset_id ? `#${r.dataset_id}` : 'N/A'}
                    </td>
                  ))}
                </tr>
                <tr className="border-b border-[#D1D3D6]">
                  <td className="p-2.5 font-mono">DURATION</td>
                  {comparedRuns.map((r) => (
                    <td key={r.id} className="p-2.5 text-right font-mono">
                      {r.duration_seconds !== null ? `${r.duration_seconds.toFixed(2)}s` : '—'}
                    </td>
                  ))}
                </tr>
                {compareMetricKeys.map((key) => (
                  <tr key={key} className="border-b border-[#D1D3D6]">
                    <td className="p-2.5 font-mono">{key}</td>
                    {comparedRuns.map((r) => (
                      <td key={r.id} className="p-2.5 text-right font-mono font-semibold">
                        {formatMetric(r.metrics?.[key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <Panel
        title={`TRAINING RUNS (${filteredRuns.length})`}
        rightSlot={
          <div className="flex items-center gap-3">
            <span className="text-[10px] font-mono text-[#6B6B6B]">
              SELECT 2 RUNS TO COMPARE ({compareIds.length}/2)
            </span>
            {selectedExp && (
              <button
                type="button"
                onClick={() => setSelectedExp('')}
                className="text-[11px] font-mono underline text-[#0047AB]"
              >
                Show All Experiments
              </button>
            )}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                <th className="p-2.5">CMP</th>
                <th className="p-2.5">RUN ID</th>
                <th className="p-2.5">EXPERIMENT</th>
                <th className="p-2.5">MODEL TYPE</th>
                <th className="p-2.5">DATASET</th>
                <th className="p-2.5">VERSION</th>
                <th className="p-2.5">STATUS</th>
                <th className="p-2.5 text-right">DURATION</th>
                <th className="p-2.5 text-right">PRIMARY METRIC</th>
                <th className="p-2.5">STARTED</th>
              </tr>
            </thead>
            <tbody>
              {filteredRuns.map((run) => {
                const primaryMetric =
                  run.metrics?.f1_weighted !== undefined
                    ? `F1: ${formatPct(run.metrics.f1_weighted)}`
                    : run.metrics?.flagged_anomaly_rate !== undefined
                    ? `Outlier Rate: ${formatPct(run.metrics.flagged_anomaly_rate)}`
                    : 'N/A';
                return (
                  <tr
                    key={run.id}
                    onClick={() => setSelectedRun(run)}
                    className="border-b border-[#D1D3D6] hover:bg-[#FFFFFF] cursor-pointer"
                  >
                    <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={compareIds.includes(run.id)}
                        onChange={() => toggleCompare(run.id)}
                        aria-label={`Compare run ${run.id}`}
                        className="w-3.5 h-3.5 accent-[#FF4D00]"
                      />
                    </td>
                    <td className="p-2.5 font-mono">#{run.id}</td>
                    <td className="p-2.5 font-mono">{run.experiment_name}</td>
                    <td className="p-2.5 font-mono">{run.model_type}</td>
                    <td className="p-2.5 font-mono text-[11px]">
                      {run.dataset_id ? `#${run.dataset_id}` : 'N/A'}
                    </td>
                    <td className="p-2.5 font-mono font-semibold">{run.model_version}</td>
                    <td className="p-2.5">
                      <Badge className={statusBadgeClass(run.status)}>{run.status}</Badge>
                    </td>
                    <td className="p-2.5 font-mono text-right">
                      {run.duration_seconds !== null ? `${run.duration_seconds.toFixed(2)}s` : '—'}
                    </td>
                    <td className="p-2.5 font-mono text-right">{primaryMetric}</td>
                    <td className="p-2.5 font-mono text-[11px]">{formatTimestamp(run.training_start)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Drawer
        open={selectedRun !== null}
        onClose={() => setSelectedRun(null)}
        title={selectedRun ? `Training Run #${selectedRun.id} // ${selectedRun.model_version}` : 'Run Detail'}
        subtitle={selectedRun ? `UUID: ${selectedRun.run_uuid} // Experiment: ${selectedRun.experiment_name}` : ''}
      >
        {selectedRun && (
          <div className="space-y-4 text-xs">
            <div className="bg-[#FFFFFF] border border-[#111111] p-3">
              <div className="micro-label mb-1">PARAMETERS</div>
              <pre className="font-mono text-[11px] bg-[#E4E5E7] p-2 overflow-x-auto">
                {JSON.stringify(selectedRun.parameters, null, 2)}
              </pre>
            </div>
            <div className="bg-[#FFFFFF] border border-[#111111] p-3">
              <div className="micro-label mb-1">EVALUATION METRICS</div>
              <pre className="font-mono text-[11px] bg-[#E4E5E7] p-2 overflow-x-auto max-h-60">
                {JSON.stringify(selectedRun.metrics, null, 2)}
              </pre>
            </div>
            <div className="bg-[#FFFFFF] border border-[#111111] p-3">
              <div className="micro-label mb-1">EXECUTION LOGS</div>
              <pre className="font-mono text-[11px] bg-[#E4E5E7] p-2 overflow-x-auto whitespace-pre-wrap">
                {selectedRun.logs || 'No logs recorded.'}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
