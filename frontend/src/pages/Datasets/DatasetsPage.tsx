import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Eye, Trash2, Upload, Wrench } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/api/client';
import { DatasetItem } from '@/types/api';
import {
  Badge,
  Button,
  ConfirmDialog,
  Drawer,
  ErrorBanner,
  LoadingGrid,
  PageHeader,
  Panel,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { formatTimestamp, statusBadgeClass } from '@/utils/format';

export const DatasetsPage: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [labelCol, setLabelCol] = useState('');
  const [synthSamples, setSynthSamples] = useState(1500);
  const [previewDataset, setPreviewDataset] = useState<DatasetItem | null>(null);
  const [prepareDataset, setPrepareDataset] = useState<DatasetItem | null>(null);
  const [prepLabelCol, setPrepLabelCol] = useState('label');
  const [prepMissing, setPrepMissing] = useState<'zero' | 'median' | 'drop'>('zero');
  const [deleteTarget, setDeleteTarget] = useState<DatasetItem | null>(null);

  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const datasetsQ = useQuery<DatasetItem[]>({
    queryKey: ['datasets'],
    queryFn: async () => (await apiClient.get('/api/datasets')).data,
  });

  const previewQ = useQuery<{ columns: string[]; rows: Record<string, any>[]; preview_count: number; total_rows: number }>({
    queryKey: ['dataset-preview', previewDataset?.id],
    queryFn: async () => (await apiClient.get(`/api/datasets/${previewDataset!.id}/preview?limit=100`)).data,
    enabled: previewDataset !== null,
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Please choose a .csv file first.');
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', name || file.name);
      fd.append('description', description);
      if (labelCol.trim()) fd.append('label_column', labelCol.trim());
      return (
        await apiClient.post<DatasetItem>('/api/datasets/upload', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      ).data;
    },
    onSuccess: (ds) => {
      setFile(null);
      setName('');
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      pushToast({ title: 'Dataset Uploaded', description: `${ds.name} (${ds.row_count} rows)`, variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Upload Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const synthMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<DatasetItem>(
          `/api/datasets/synthetic?name=Synthetic+API+Dataset+${synthSamples}&n_samples=${synthSamples}&seed=${Math.floor(Math.random() * 9000 + 100)}`
        )
      ).data,
    onSuccess: (ds) => {
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      pushToast({ title: 'Synthetic Dataset Created', description: `${ds.row_count} rows generated.`, variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Generation Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const prepareMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post<DatasetItem>(`/api/datasets/${prepareDataset!.id}/prepare`, {
          label_column: prepLabelCol || null,
          missing_strategy: prepMissing,
          drop_duplicates: true,
        })
      ).data,
    onSuccess: (ds) => {
      setPrepareDataset(null);
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      pushToast({ title: 'Dataset Prepared', description: `${ds.name} is READY (${ds.row_count} rows).`, variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Preparation Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => (await apiClient.delete(`/api/datasets/${id}`)).data,
    onSuccess: () => {
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['datasets'] });
      pushToast({ title: 'Dataset Deleted', variant: 'info' });
    },
    onError: (err) => pushToast({ title: 'Delete Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        code="07 // DATA MANAGEMENT"
        title="Datasets & Schema Adapters"
        subtitle="Upload CSV datasets (up to 10 MB, parsed safely without execution), inspect label distributions, prepare features, or generate synthetic training sets."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel title="UPLOAD CSV DATASET" className="lg:col-span-7">
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="micro-label block mb-1">CSV FILE (.CSV ONLY, MAX 10MB)</label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs font-mono bg-[#FFFFFF] border border-[#111111] p-1.5"
              />
            </div>
            <div>
              <label className="micro-label block mb-1">DATASET NAME</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. CSIC 2010 Adapted"
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>
            <div>
              <label className="micro-label block mb-1">LABEL COLUMN (OPTIONAL)</label>
              <input
                type="text"
                value={labelCol}
                onChange={(e) => setLabelCol(e.target.value)}
                placeholder="Auto-detects label/class/category"
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>
            <div>
              <label className="micro-label block mb-1">DESCRIPTION</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Source & schema notes"
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>
            <div className="md:col-span-2 flex justify-between items-center pt-1">
              <span className="text-[11px] font-mono text-[#6B6B6B]">
                Supports pre-extracted APIShield features OR raw request CSVs (method, endpoint, query_string, body)
              </span>
              <Button variant="primary" size="sm" disabled={uploadMutation.isPending} onClick={() => uploadMutation.mutate()}>
                <Upload className="w-3.5 h-3.5" /> {uploadMutation.isPending ? 'Uploading...' : 'Upload CSV'}
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="SYNTHETIC DATASET GENERATOR" className="lg:col-span-5">
          <div className="p-4 space-y-3 text-xs">
            <p className="text-[#6B6B6B]">
              Generate reproducible synthetic API traffic datasets locally. External datasets (such as CSIC 2010) are not pre-bundled or automatically downloaded.
            </p>
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <label className="micro-label block mb-1">SAMPLE COUNT</label>
                <input
                  type="number"
                  min="200"
                  max="10000"
                  step="100"
                  value={synthSamples}
                  onChange={(e) => setSynthSamples(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <Button variant="blue" size="md" disabled={synthMutation.isPending} onClick={() => synthMutation.mutate()}>
                <Database className="w-3.5 h-3.5" /> Generate Synthetic
              </Button>
            </div>
          </div>
        </Panel>
      </div>

      {/* Datasets Table */}
      <Panel title="REGISTERED DATASETS">
        {datasetsQ.isLoading ? (
          <div className="p-4"><LoadingGrid rows={3} /></div>
        ) : datasetsQ.isError ? (
          <div className="p-4"><ErrorBanner message={getErrorMessage(datasetsQ.error)} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                  <th className="p-2.5">NAME</th>
                  <th className="p-2.5">ORIGIN</th>
                  <th className="p-2.5 text-right">ROWS</th>
                  <th className="p-2.5 text-right">COLS</th>
                  <th className="p-2.5">LABEL COL</th>
                  <th className="p-2.5">STATUS</th>
                  <th className="p-2.5">CREATED</th>
                  <th className="p-2.5 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {(datasetsQ.data || []).map((ds) => (
                  <tr key={ds.id} className="border-b border-[#D1D3D6] hover:bg-[#FFFFFF]">
                    <td className="p-2.5">
                      <div className="font-semibold">{ds.name}</div>
                      <div className="text-[10px] font-mono text-[#6B6B6B]">{ds.original_filename}</div>
                    </td>
                    <td className="p-2.5">
                      <Badge className={ds.synthetic_flag ? 'bg-[#D99000]/20 border-[#D99000]' : 'bg-[#0047AB]/15 border-[#0047AB]'}>
                        {ds.synthetic_flag ? 'SYNTHETIC' : 'UPLOADED'}
                      </Badge>
                    </td>
                    <td className="p-2.5 font-mono text-right">{ds.row_count}</td>
                    <td className="p-2.5 font-mono text-right">{ds.column_count}</td>
                    <td className="p-2.5 font-mono">{ds.label_column || 'None'}</td>
                    <td className="p-2.5">
                      <Badge className={statusBadgeClass(ds.status)}>{ds.status}</Badge>
                    </td>
                    <td className="p-2.5 font-mono text-[11px]">{formatTimestamp(ds.created_at)}</td>
                    <td className="p-2.5 text-right whitespace-nowrap">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          title="Preview first 100 rows"
                          aria-label={`Preview ${ds.name}`}
                          onClick={() => setPreviewDataset(ds)}
                        >
                          <Eye className="w-3 h-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="blue"
                          title="Prepare / validate dataset"
                          aria-label={`Prepare ${ds.name}`}
                          onClick={() => {
                            setPrepareDataset(ds);
                            setPrepLabelCol(ds.label_column || 'label');
                          }}
                        >
                          <Wrench className="w-3 h-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          title="Delete dataset"
                          aria-label={`Delete ${ds.name}`}
                          onClick={() => setDeleteTarget(ds)}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Preview Drawer */}
      <Drawer
        open={previewDataset !== null}
        onClose={() => setPreviewDataset(null)}
        title={previewDataset ? `Dataset Preview // ${previewDataset.name}` : 'Preview'}
        subtitle={previewDataset ? `${previewDataset.row_count} total rows, ${previewDataset.column_count} columns` : ''}
      >
        {previewDataset && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                <div className="micro-label mb-2">LABEL DISTRIBUTION</div>
                <div className="space-y-0.5 font-mono text-[11px]">
                  {Object.entries(previewDataset.label_distribution).length === 0 ? (
                    <div className="text-[#6B6B6B]">No label column detected.</div>
                  ) : (
                    Object.entries(previewDataset.label_distribution).map(([k, v]) => (
                      <div key={k} className="flex justify-between border-b border-[#D1D3D6] py-0.5">
                        <span>{k}</span>
                        <span className="font-bold">{v}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                <div className="micro-label mb-2">MISSING VALUES BY COLUMN</div>
                <div className="space-y-0.5 font-mono text-[11px] max-h-40 overflow-y-auto">
                  {Object.entries(previewDataset.missing_values || {}).length === 0 ? (
                    <div className="text-[#287A4B]">No missing values detected.</div>
                  ) : (
                    Object.entries(previewDataset.missing_values || {}).map(([k, v]) => (
                      <div key={k} className="flex justify-between border-b border-[#D1D3D6] py-0.5">
                        <span className="truncate">{k}</span>
                        <span className={v > 0 ? 'font-bold text-[#D99000]' : 'text-[#6B6B6B]'}>{v}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
            <div className="bg-[#FFFFFF] border border-[#111111] p-3 font-mono text-[11px] space-y-1">
              <div className="micro-label mb-1">DATASET METADATA</div>
              <div>SOURCE: {previewDataset.source}</div>
              <div>ORIGIN: {previewDataset.synthetic_flag ? 'SYNTHETIC GENERATED' : 'UPLOADED CSV'}</div>
              <div>LABEL COLUMN: {previewDataset.label_column || 'None'}</div>
              <div>FEATURE COLUMNS: {previewDataset.feature_columns.length}</div>
              <div>STATUS: {previewDataset.status}</div>
            </div>

            {previewQ.isLoading ? (
              <LoadingGrid rows={4} />
            ) : previewQ.data ? (
              <div className="bg-[#FFFFFF] border border-[#111111] overflow-x-auto">
                <div className="p-2 border-b border-[#111111] micro-label">
                  FIRST {previewQ.data.preview_count} ROWS
                </div>
                <table className="w-full text-[10px] font-mono border-collapse">
                  <thead>
                    <tr className="bg-[#E4E5E7] border-b border-[#111111]">
                      {previewQ.data.columns.map((c) => (
                        <th key={c} className="p-1.5 border-r border-[#D1D3D6] whitespace-nowrap">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewQ.data.rows.slice(0, 50).map((row, idx) => (
                      <tr key={idx} className="border-b border-[#D1D3D6]">
                        {previewQ.data!.columns.map((c) => (
                          <td key={c} className="p-1.5 border-r border-[#D1D3D6] max-w-[140px] truncate">
                            {row[c] !== null && row[c] !== undefined ? String(row[c]) : '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        )}
      </Drawer>

      {/* Prepare Drawer */}
      <Drawer
        open={prepareDataset !== null}
        onClose={() => setPrepareDataset(null)}
        title={prepareDataset ? `Prepare Dataset // ${prepareDataset.name}` : 'Prepare'}
      >
        {prepareDataset && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="micro-label block mb-1">TARGET LABEL COLUMN</label>
              <select
                value={prepLabelCol}
                onChange={(e) => setPrepLabelCol(e.target.value)}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              >
                {prepareDataset.columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="micro-label block mb-1">MISSING VALUE STRATEGY</label>
              <select
                value={prepMissing}
                onChange={(e) => setPrepMissing(e.target.value as any)}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              >
                <option value="zero">Fill missing values with 0</option>
                <option value="median">Impute numeric medians</option>
                <option value="drop">Drop rows with missing values</option>
              </select>
            </div>
            <Button variant="primary" disabled={prepareMutation.isPending} onClick={() => prepareMutation.mutate()}>
              {prepareMutation.isPending ? 'Preparing...' : 'Run Preparation & Validate'}
            </Button>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Dataset"
        description={`Delete dataset '${deleteTarget?.name}' and remove its CSV file from local storage?`}
        confirmLabel="Delete Dataset"
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
