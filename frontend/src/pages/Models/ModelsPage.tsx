import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Archive, CheckCircle2, Play } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/api/client';
import { DatasetItem, ModelRegistryItem, TrainingRunItem } from '@/types/api';
import {
  Badge,
  Button,
  Drawer,
  ErrorBanner,
  LoadingGrid,
  MetricCell,
  PageHeader,
  Panel,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { formatPct, formatTimestamp, statusBadgeClass } from '@/utils/format';

export const ModelsPage: React.FC = () => {
  const [modelType, setModelType] = useState<'random_forest' | 'isolation_forest' | 'logistic_regression'>('random_forest');
  const [datasetId, setDatasetId] = useState<string>('');
  const [experimentName, setExperimentName] = useState('apishield-default');
  const [nEstimators, setNEstimators] = useState(140);
  const [maxDepth, setMaxDepth] = useState(14);
  const [contamination, setContamination] = useState(0.08);
  const [notes, setNotes] = useState('');
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [selectedModel, setSelectedModel] = useState<ModelRegistryItem | null>(null);

  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const modelsQ = useQuery<ModelRegistryItem[]>({
    queryKey: ['models'],
    queryFn: async () => (await apiClient.get('/api/models')).data,
  });

  const datasetsQ = useQuery<DatasetItem[]>({
    queryKey: ['datasets'],
    queryFn: async () => (await apiClient.get('/api/datasets')).data,
  });

  const activeRunQ = useQuery<TrainingRunItem>({
    queryKey: ['training-run', activeRunId],
    queryFn: async () => (await apiClient.get(`/api/models/train/${activeRunId}`)).data,
    enabled: activeRunId !== null,
    refetchInterval: (q) => (q.state.data?.status === 'TRAINING' ? 1000 : false),
  });

  const trainMutation = useMutation({
    mutationFn: async () => {
      const params =
        modelType === 'isolation_forest'
          ? { n_estimators: nEstimators, contamination, random_state: 42 }
          : modelType === 'random_forest'
          ? { n_estimators: nEstimators, max_depth: maxDepth, test_size: 0.2, random_state: 42 }
          : { C: 1.0, max_iter: 600, test_size: 0.2, random_state: 42 };
      return (
        await apiClient.post<TrainingRunItem>('/api/models/train', {
          model_type: modelType,
          dataset_id: datasetId ? Number(datasetId) : null,
          experiment_name: experimentName,
          parameters: params,
          notes,
        })
      ).data;
    },
    onSuccess: (run) => {
      setActiveRunId(run.id);
      queryClient.invalidateQueries({ queryKey: ['models'] });
      queryClient.invalidateQueries({ queryKey: ['experiments'] });
      pushToast({ title: 'Training Initiated', description: `Run #${run.id} (${run.model_version})`, variant: 'info' });
    },
    onError: (err) => pushToast({ title: 'Training Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const activateMutation = useMutation({
    mutationFn: async (id: number) => (await apiClient.post(`/api/models/${id}/activate`)).data,
    onSuccess: (m: ModelRegistryItem) => {
      queryClient.invalidateQueries({ queryKey: ['models'] });
      queryClient.invalidateQueries({ queryKey: ['health'] });
      pushToast({ title: 'Model Activated', description: `${m.version} is now serving live inference.`, variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Activation Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const archiveMutation = useMutation({
    mutationFn: async (id: number) => (await apiClient.post(`/api/models/${id}/archive`)).data,
    onSuccess: (m: ModelRegistryItem) => {
      queryClient.invalidateQueries({ queryKey: ['models'] });
      pushToast({ title: 'Model Archived', description: `${m.version} archived.`, variant: 'info' });
    },
    onError: (err) => pushToast({ title: 'Archive Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  useEffect(() => {
    const status = activeRunQ.data?.status;
    if (status === 'COMPLETED' || status === 'FAILED') {
      queryClient.invalidateQueries({ queryKey: ['models'] });
      queryClient.invalidateQueries({ queryKey: ['experiments'] });
      queryClient.invalidateQueries({ queryKey: ['health'] });
    }
  }, [activeRunQ.data?.status, queryClient]);

  const models = modelsQ.data || [];
  const activeClf = models.find((m) => m.is_active && m.model_type !== 'isolation_forest');
  const activeAnom = models.find((m) => m.is_active && m.model_type === 'isolation_forest');

  const compareData = models
    .filter((m) => m.model_type !== 'isolation_forest' && m.status !== 'ARCHIVED' && m.metrics?.accuracy !== undefined)
    .slice(0, 6)
    .map((m) => ({
      name: m.version,
      accuracy: Number(((m.metrics.accuracy || 0) * 100).toFixed(1)),
      f1: Number(((m.metrics.f1_weighted || 0) * 100).toFixed(1)),
      precision: Number(((m.metrics.precision_weighted || 0) * 100).toFixed(1)),
    }));

  return (
    <div className="space-y-4">
      <PageHeader
        code="05 // MODEL LIFECYCLE"
        title="ML Models & Registry"
        subtitle="Train supervised classifiers and IsolationForest anomaly detectors, inspect real evaluation metrics, and manage active versions."
      />

      {/* Active Models Summary */}
      <div className="grid grid-cols-1 md:grid-cols-4 border border-[#111111] bg-[#111111] gap-[1px]">
        <MetricCell
          label="ACTIVE CLASSIFIER"
          value={activeClf?.version || 'NONE'}
          accent="blue"
          subtext={activeClf ? (activeClf.synthetic_trained ? 'Synthetic-trained demo model' : 'Uploaded dataset trained') : ''}
        />
        <MetricCell
          label="CLASSIFIER ACCURACY / F1"
          value={
            activeClf?.metrics?.accuracy !== undefined
              ? `${formatPct(activeClf.metrics.accuracy)} / ${formatPct(activeClf.metrics.f1_weighted)}`
              : 'N/A'
          }
          subtext="Held-out evaluation split"
        />
        <MetricCell
          label="ACTIVE ANOMALY DETECTOR"
          value={activeAnom?.version || 'NONE'}
          accent="ok"
          subtext={`Contamination: ${activeAnom?.parameters?.contamination ?? 'N/A'}`}
        />
        <MetricCell
          label="REGISTERED VERSIONS"
          value={models.length}
          subtext="Artifact persistence enabled"
        />
      </div>

      {/* Synthetic Data Disclosure */}
      {activeClf?.synthetic_trained && (
        <div className="bg-[#F2F3F5] border border-[#111111] border-l-4 border-l-[#D99000] px-4 py-2.5 text-xs font-mono">
          DISCLOSURE: Model trained using synthetic demonstration data. Metrics reflect held-out splits of synthetic samples and do not represent validated real-world production performance.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Training Form */}
        <Panel title="TRAIN NEW MODEL VERSION" className="lg:col-span-5">
          <div className="p-4 space-y-3 text-xs">
            <div>
              <label className="micro-label block mb-1">MODEL ARCHITECTURE</label>
              <select
                value={modelType}
                onChange={(e) => setModelType(e.target.value as any)}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              >
                <option value="random_forest">RandomForestClassifier (Multiclass)</option>
                <option value="isolation_forest">IsolationForest (Behavioral Anomaly)</option>
                <option value="logistic_regression">LogisticRegression (Linear Baseline)</option>
              </select>
            </div>

            <div>
              <label className="micro-label block mb-1">TRAINING DATASET</label>
              <select
                value={datasetId}
                onChange={(e) => setDatasetId(e.target.value)}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              >
                <option value="">Latest Available Dataset</option>
                {(datasetsQ.data || []).map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    #{ds.id} {ds.name} ({ds.row_count} rows{ds.synthetic_flag ? ' - SYNTHETIC' : ''})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="micro-label block mb-1">EXPERIMENT NAME</label>
              <input
                type="text"
                value={experimentName}
                onChange={(e) => setExperimentName(e.target.value)}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>

            {modelType !== 'logistic_regression' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="micro-label block mb-1">N_ESTIMATORS</label>
                  <input
                    type="number"
                    min="20"
                    max="400"
                    value={nEstimators}
                    onChange={(e) => setNEstimators(Number(e.target.value))}
                    className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                  />
                </div>
                {modelType === 'random_forest' ? (
                  <div>
                    <label className="micro-label block mb-1">MAX_DEPTH</label>
                    <input
                      type="number"
                      min="3"
                      max="40"
                      value={maxDepth}
                      onChange={(e) => setMaxDepth(Number(e.target.value))}
                      className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="micro-label block mb-1">CONTAMINATION</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="0.3"
                      value={contamination}
                      onChange={(e) => setContamination(Number(e.target.value))}
                      className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="micro-label block mb-1">RUN NOTES</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional experiment notes"
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>

            <Button
              variant="primary"
              className="w-full"
              disabled={trainMutation.isPending}
              onClick={() => trainMutation.mutate()}
            >
              <Play className="w-3.5 h-3.5" />
              {trainMutation.isPending ? 'Starting Training...' : 'Start Model Training'}
            </Button>

            {activeRunQ.data && (
              <div className="p-3 bg-[#FFFFFF] border border-[#111111] space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="micro-label">RUN #{activeRunQ.data.id} ({activeRunQ.data.model_version})</span>
                  <Badge className={statusBadgeClass(activeRunQ.data.status)}>{activeRunQ.data.status}</Badge>
                </div>
                <pre className="text-[10px] font-mono bg-[#E4E5E7] p-2 overflow-x-auto max-h-28">
                  {activeRunQ.data.logs}
                </pre>
              </div>
            )}
          </div>
        </Panel>

        {/* Model Comparison Chart */}
        <Panel title="CLASSIFIER COMPARISON (% ON HELD-OUT EVALUATION SPLIT)" className="lg:col-span-7">
          <div className="p-4 h-72">
            {compareData.length === 0 ? (
              <div className="text-xs font-mono text-[#6B6B6B]">No supervised models available for comparison.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={compareData}>
                  <CartesianGrid stroke="#D1D3D6" strokeDasharray="2 2" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#111111' }} stroke="#111111" />
                  <Tooltip contentStyle={{ backgroundColor: '#F2F3F5', border: '1px solid #111111', fontSize: 11 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="accuracy" name="Accuracy %" fill="#111111" />
                  <Bar dataKey="precision" name="Precision %" fill="#0047AB" />
                  <Bar dataKey="f1" name="F1-Score %" fill="#FF4D00" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>

      {/* Registry Table */}
      <Panel title="MODEL REGISTRY">
        {modelsQ.isLoading ? (
          <div className="p-4"><LoadingGrid rows={3} /></div>
        ) : modelsQ.isError ? (
          <div className="p-4"><ErrorBanner message={getErrorMessage(modelsQ.error)} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                  <th className="p-2.5">VERSION</th>
                  <th className="p-2.5">TYPE</th>
                  <th className="p-2.5">DATASET</th>
                  <th className="p-2.5">STATUS</th>
                  <th className="p-2.5 text-right">ACCURACY</th>
                  <th className="p-2.5 text-right">F1 WEIGHTED</th>
                  <th className="p-2.5 text-right">ROC-AUC</th>
                  <th className="p-2.5">CREATED</th>
                  <th className="p-2.5 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {models.map((m) => (
                  <tr
                    key={m.id}
                    onClick={() => setSelectedModel(m)}
                    className="border-b border-[#D1D3D6] hover:bg-[#FFFFFF] cursor-pointer"
                  >
                    <td className="p-2.5 font-mono font-semibold">{m.version}</td>
                    <td className="p-2.5 font-mono">{m.model_type}</td>
                    <td className="p-2.5 text-[11px]">
                      {m.dataset_name || 'N/A'}
                      {m.synthetic_trained && (
                        <span className="ml-1.5 text-[9px] font-mono px-1 border border-[#D99000] text-[#111111]">
                          SYNTHETIC
                        </span>
                      )}
                    </td>
                    <td className="p-2.5">
                      <Badge className={statusBadgeClass(m.status)}>{m.is_active ? 'ACTIVE' : m.status}</Badge>
                    </td>
                    <td className="p-2.5 font-mono text-right">{formatPct(m.metrics?.accuracy)}</td>
                    <td className="p-2.5 font-mono text-right">{formatPct(m.metrics?.f1_weighted)}</td>
                    <td className="p-2.5 font-mono text-right">
                      {m.metrics?.roc_auc !== null && m.metrics?.roc_auc !== undefined
                        ? m.metrics.roc_auc.toFixed(3)
                        : 'N/A'}
                    </td>
                    <td className="p-2.5 font-mono text-[11px]">{formatTimestamp(m.created_at)}</td>
                    <td className="p-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1.5">
                        {!m.is_active && m.status === 'READY' && (
                          <Button size="sm" variant="blue" onClick={() => activateMutation.mutate(m.id)}>
                            <CheckCircle2 className="w-3 h-3" /> Activate
                          </Button>
                        )}
                        {!m.is_active && m.status !== 'ARCHIVED' && (
                          <Button size="sm" variant="secondary" onClick={() => archiveMutation.mutate(m.id)}>
                            <Archive className="w-3 h-3" /> Archive
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Model Detail Drawer (Confusion Matrix & Per-class report) */}
      <Drawer
        open={selectedModel !== null}
        onClose={() => setSelectedModel(null)}
        title={selectedModel ? `${selectedModel.model_name} (${selectedModel.version})` : 'Model Detail'}
        subtitle={selectedModel ? selectedModel.description : ''}
      >
        {selectedModel && (
          <div className="space-y-4 text-xs">
            <div className="bg-[#FFFFFF] border border-[#111111] p-3">
              <div className="micro-label mb-2">EVALUATION METRICS</div>
              <div className="grid grid-cols-2 gap-2 font-mono">
                <div>Dataset Size: {selectedModel.metrics?.dataset_size ?? 'N/A'}</div>
                <div>Eval Split: {selectedModel.metrics?.eval_sample_size ?? 'N/A'}</div>
                <div>Accuracy: {formatPct(selectedModel.metrics?.accuracy)}</div>
                <div>F1 Weighted: {formatPct(selectedModel.metrics?.f1_weighted)}</div>
                <div>Precision: {formatPct(selectedModel.metrics?.precision_weighted)}</div>
                <div>Recall: {formatPct(selectedModel.metrics?.recall_weighted)}</div>
                <div>CV F1 Mean: {formatPct(selectedModel.metrics?.cv_f1_mean)}</div>
                <div>Training Time: {selectedModel.metrics?.training_time_seconds ?? 'N/A'}s</div>
              </div>
              {selectedModel.metrics?.roc_auc_note && (
                <div className="text-[11px] text-[#6B6B6B] font-mono mt-2">
                  ROC-AUC Note: {selectedModel.metrics.roc_auc_note}
                </div>
              )}
              {selectedModel.metrics?.note && (
                <div className="text-[11px] text-[#6B6B6B] font-mono mt-2">{selectedModel.metrics.note}</div>
              )}
            </div>

            {selectedModel.metrics?.confusion_matrix && selectedModel.metrics?.classes && (
              <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                <div className="micro-label mb-2">CONFUSION MATRIX (ROWS=TRUE, COLS=PREDICTED)</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[10px] font-mono border-collapse">
                    <thead>
                      <tr>
                        <th className="p-1 border border-[#D1D3D6] bg-[#E4E5E7]">True \ Pred</th>
                        {(selectedModel.metrics.classes as string[]).map((c) => (
                          <th key={c} className="p-1 border border-[#D1D3D6] bg-[#E4E5E7] truncate max-w-[70px]">
                            {c.slice(0, 8)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedModel.metrics.confusion_matrix as number[][]).map((row, ri) => (
                        <tr key={ri}>
                          <td className="p-1 border border-[#D1D3D6] bg-[#E4E5E7] font-semibold">
                            {(selectedModel.metrics.classes as string[])[ri]?.slice(0, 10)}
                          </td>
                          {row.map((val, ci) => (
                            <td
                              key={ci}
                              className={`p-1 border border-[#D1D3D6] text-center ${
                                ri === ci && val > 0 ? 'bg-[#0047AB]/15 font-bold' : val > 0 ? 'bg-[#FF4D00]/15' : ''
                              }`}
                            >
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selectedModel.metrics?.per_class_metrics && (
              <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                <div className="micro-label mb-2">PER-CLASS CLASSIFICATION REPORT</div>
                <table className="w-full text-[11px] font-mono border-collapse">
                  <thead>
                    <tr className="border-b border-[#111111]">
                      <th className="py-1 text-left">CLASS</th>
                      <th className="py-1 text-right">PREC</th>
                      <th className="py-1 text-right">REC</th>
                      <th className="py-1 text-right">F1</th>
                      <th className="py-1 text-right">SUPP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(selectedModel.metrics.per_class_metrics).map(([cls, stats]: [string, any]) => (
                      <tr key={cls} className="border-b border-[#D1D3D6]">
                        <td className="py-1">{cls}</td>
                        <td className="py-1 text-right">{stats.precision.toFixed(3)}</td>
                        <td className="py-1 text-right">{stats.recall.toFixed(3)}</td>
                        <td className="py-1 text-right">{stats.f1_score.toFixed(3)}</td>
                        <td className="py-1 text-right">{stats.support}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="bg-[#FFFFFF] border border-[#111111] p-3">
              <div className="micro-label mb-1">HYPERPARAMETERS & ARTIFACT</div>
              <pre className="font-mono text-[11px] bg-[#E4E5E7] p-2 overflow-x-auto">
                {JSON.stringify(selectedModel.parameters, null, 2)}
              </pre>
              <div className="font-mono text-[10px] text-[#6B6B6B] mt-2 break-all">
                Artifact: {selectedModel.artifact_path}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
