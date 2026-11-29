import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, RefreshCw } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/api/client';
import { PaginatedResponse, RequestEventDetail, RequestEventSummary } from '@/types/api';
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  ErrorBanner,
  LoadingGrid,
  PageHeader,
  Panel,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { formatTimestamp, severityBadgeClass } from '@/utils/format';

export const TrafficPage: React.FC = () => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState('timestamp');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [severity, setSeverity] = useState('');
  const [classification, setClassification] = useState('');
  const [sourceIp, setSourceIp] = useState('');
  const [minRisk, setMinRisk] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
    sort_by: sortBy,
    sort_order: sortOrder,
  });
  if (search) params.set('search', search);
  if (method) params.set('method', method);
  if (severity) params.set('severity', severity);
  if (classification) params.set('classification', classification);
  if (sourceIp) params.set('source_ip', sourceIp);
  if (minRisk) params.set('min_risk', minRisk);

  const listQ = useQuery<PaginatedResponse<RequestEventSummary>>({
    queryKey: ['requests', page, pageSize, sortBy, sortOrder, search, method, severity, classification, sourceIp, minRisk],
    queryFn: async () => (await apiClient.get(`/api/requests?${params.toString()}`)).data,
    refetchInterval: 6000,
  });

  const detailQ = useQuery<RequestEventDetail>({
    queryKey: ['request-detail', selectedId],
    queryFn: async () => (await apiClient.get(`/api/requests/${selectedId}`)).data,
    enabled: selectedId !== null,
  });

  const feedbackMutation = useMutation({
    mutationFn: async ({ reqId, type }: { reqId: number; type: string }) =>
      (
        await apiClient.post('/api/feedback', {
          request_event_id: reqId,
          feedback_type: type,
          analyst_comment: `Submitted via Traffic Monitor drawer (${type})`,
        })
      ).data,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['monitoring'] });
      pushToast({
        title: 'Analyst Feedback Recorded',
        description: `Event #${data.request_event_id} marked as ${data.feedback_type}.`,
        variant: 'success',
      });
    },
  });

  const handleSort = (col: string) => {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
  };

  const handleExportCsv = () => {
    const exportParams = new URLSearchParams();
    if (search) exportParams.set('search', search);
    if (method) exportParams.set('method', method);
    if (severity) exportParams.set('severity', severity);
    if (classification) exportParams.set('classification', classification);
    if (sourceIp) exportParams.set('source_ip', sourceIp);
    if (minRisk) exportParams.set('min_risk', minRisk);
    const base = import.meta.env.VITE_API_BASE_URL || '';
    window.open(`${base}/api/requests/export?${exportParams.toString()}`, '_blank');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        code="02 // TELEMETRY LOGS"
        title="API Traffic Monitor"
        subtitle="Filterable, sortable audit stream of all analyzed and simulated API requests with redacted payload inspection."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => listQ.refetch()}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </Button>
            <Button variant="blue" size="sm" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" /> Export CSV
            </Button>
          </div>
        }
      />

      {/* Filter Bar */}
      <Panel title="FILTERS & QUERY PARAMETERS">
        <div className="p-3 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
          <input
            type="text"
            placeholder="Search endpoint, IP, label..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="col-span-2 md:col-span-1 xl:col-span-2 min-w-0 h-8 px-2.5 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
          />
          <select
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setPage(1);
            }}
            className="min-w-0 h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
          >
            <option value="">All Methods</option>
            <option value="GET">GET</option>
            <option value="POST">POST</option>
            <option value="PUT">PUT</option>
            <option value="PATCH">PATCH</option>
            <option value="DELETE">DELETE</option>
          </select>
          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
            className="min-w-0 h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
          >
            <option value="">All Severities</option>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
          <select
            value={classification}
            onChange={(e) => {
              setClassification(e.target.value);
              setPage(1);
            }}
            className="min-w-0 h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
          >
            <option value="">All Classifications</option>
            <option value="Normal">Normal</option>
            <option value="SQL Injection">SQL Injection</option>
            <option value="XSS">XSS</option>
            <option value="Path Traversal">Path Traversal</option>
            <option value="Command Injection">Command Injection</option>
            <option value="Suspicious Authentication">Suspicious Authentication</option>
            <option value="Other Suspicious Activity">Other Suspicious Activity</option>
          </select>
          <div className="col-span-2 md:col-span-1 flex gap-1.5 min-w-0">
            <input
              type="number"
              min="0"
              max="100"
              placeholder="Min Risk"
              value={minRisk}
              onChange={(e) => {
                setMinRisk(e.target.value);
                setPage(1);
              }}
              className="min-w-0 w-1/2 h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            />
            <input
              type="text"
              placeholder="IP filter"
              value={sourceIp}
              onChange={(e) => {
                setSourceIp(e.target.value);
                setPage(1);
              }}
              className="min-w-0 w-1/2 h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            />
          </div>
        </div>
      </Panel>

      {listQ.isLoading ? (
        <LoadingGrid rows={6} />
      ) : listQ.isError ? (
        <ErrorBanner message={getErrorMessage(listQ.error)} onRetry={() => listQ.refetch()} />
      ) : listQ.data && listQ.data.items.length === 0 ? (
        <EmptyState
          title="No Matching Request Events"
          description="Try clearing filters or generate simulated traffic on the Overview page."
        />
      ) : (
        <Panel>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                  <th className="p-2.5 cursor-pointer" onClick={() => handleSort('timestamp')}>
                    TIMESTAMP {sortBy === 'timestamp' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="p-2.5 cursor-pointer" onClick={() => handleSort('source_ip')}>
                    SOURCE IP
                  </th>
                  <th className="p-2.5 cursor-pointer" onClick={() => handleSort('method')}>
                    METHOD
                  </th>
                  <th className="p-2.5 cursor-pointer" onClick={() => handleSort('endpoint')}>
                    ENDPOINT
                  </th>
                  <th className="p-2.5">STATUS</th>
                  <th className="p-2.5 text-right cursor-pointer" onClick={() => handleSort('request_size')}>
                    BYTES
                  </th>
                  <th className="p-2.5">CLASSIFICATION</th>
                  <th className="p-2.5 text-right cursor-pointer" onClick={() => handleSort('risk_score')}>
                    RISK {sortBy === 'risk_score' ? (sortOrder === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="p-2.5">SEVERITY</th>
                  <th className="p-2.5">DETECTION REASON</th>
                  <th className="p-2.5 text-right cursor-pointer" onClick={() => handleSort('analysis_latency_ms')}>
                    LATENCY
                  </th>
                </tr>
              </thead>
              <tbody>
                {listQ.data!.items.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedId(row.id)}
                    className={`border-b border-[#D1D3D6] cursor-pointer hover:bg-[#FFFFFF] ${
                      selectedId === row.id ? 'bg-[#FFFFFF] outline outline-1 outline-[#0047AB]' : ''
                    }`}
                  >
                    <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{formatTimestamp(row.timestamp)}</td>
                    <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{row.source_ip}</td>
                    <td className="p-2.5 font-mono font-semibold">{row.method}</td>
                    <td className="p-2.5 font-mono text-[11px] max-w-[200px] truncate" title={row.endpoint}>
                      {row.endpoint}
                    </td>
                    <td className="p-2.5 font-mono">{row.status_code}</td>
                    <td className="p-2.5 font-mono text-right">{row.request_size}</td>
                    <td className="p-2.5 whitespace-nowrap">
                      <span>{row.classifier_label}</span>
                      {row.simulation_flag && (
                        <span className="ml-1.5 text-[9px] font-mono px-1 border border-[#6B6B6B] text-[#6B6B6B]">
                          SIM
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-right font-bold">{row.risk_score.toFixed(1)}</td>
                    <td className="p-2.5">
                      <Badge className={severityBadgeClass(row.severity)}>{row.severity}</Badge>
                    </td>
                    <td className="p-2.5 text-[11px] max-w-[200px] truncate" title={row.detection_reason}>
                      {row.detection_reason}
                    </td>
                    <td className="p-2.5 font-mono text-right text-[11px]">{row.analysis_latency_ms.toFixed(1)}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-[#111111] bg-[#E4E5E7] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div>
              TOTAL: {listQ.data!.total} // PAGE {listQ.data!.page} OF {listQ.data!.total_pages}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="h-7 px-2 bg-[#FFFFFF] border border-[#111111]"
              >
                {[10, 25, 50, 100].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} / page
                  </option>
                ))}
              </select>
              <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Prev
              </Button>
              <Button size="sm" disabled={page >= listQ.data!.total_pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {/* Request Detail Drawer */}
      <Drawer
        open={selectedId !== null}
        onClose={() => setSelectedId(null)}
        title={detailQ.data ? `${detailQ.data.method} ${detailQ.data.endpoint}` : 'Request Telemetry'}
        subtitle={detailQ.data ? `UUID: ${detailQ.data.event_uuid} // Model: ${detailQ.data.model_version}` : ''}
      >
        {detailQ.isLoading && <LoadingGrid rows={4} />}
        {detailQ.data && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 border border-[#111111] bg-[#111111] gap-[1px]">
              <div className="bg-[#FFFFFF] p-3">
                <div className="micro-label">RISK SCORE</div>
                <div className="font-mono text-xl font-bold text-[#FF4D00] mt-1">
                  {detailQ.data.risk_score.toFixed(1)} / 100
                </div>
              </div>
              <div className="bg-[#FFFFFF] p-3">
                <div className="micro-label">CLASSIFICATION</div>
                <div className="font-semibold mt-1">{detailQ.data.classifier_label}</div>
                <div className="font-mono text-[10px] text-[#6B6B6B]">
                  Conf: {(detailQ.data.classifier_confidence * 100).toFixed(1)}%
                </div>
              </div>
              <div className="bg-[#FFFFFF] p-3">
                <div className="micro-label">ANOMALY SCORE</div>
                <div className="font-mono text-base font-semibold mt-1">
                  {detailQ.data.anomaly_score.toFixed(3)} ({detailQ.data.anomaly_detected ? 'FLAGGED' : 'NORMAL'})
                </div>
              </div>
            </div>

            <div className="bg-[#FFFFFF] border border-[#111111] p-3 space-y-1.5">
              <div className="micro-label">DETECTION EXPLANATION</div>
              <p className="leading-relaxed">{detailQ.data.explanation}</p>
              <div className="micro-label pt-2">RECOMMENDED ACTION</div>
              <p className="font-mono text-[#0047AB]">{detailQ.data.recommended_action}</p>
            </div>

            <div className="bg-[#FFFFFF] border border-[#111111] p-3 space-y-2">
              <div className="micro-label">ANALYST FEEDBACK</div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => feedbackMutation.mutate({ reqId: detailQ.data!.id, type: 'CONFIRMED_THREAT' })}
                >
                  Confirm Threat
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => feedbackMutation.mutate({ reqId: detailQ.data!.id, type: 'FALSE_POSITIVE' })}
                >
                  Mark False Positive
                </Button>
              </div>
            </div>

            <div className="bg-[#FFFFFF] border border-[#111111] p-3">
              <div className="micro-label mb-2">HEADERS (SENSITIVE VALUES REDACTED)</div>
              <pre className="font-mono text-[11px] bg-[#E4E5E7] p-2 overflow-x-auto border border-[#D1D3D6]">
                {JSON.stringify(detailQ.data.request_headers_json, null, 2)}
              </pre>
              {detailQ.data.query_string && (
                <>
                  <div className="micro-label mt-3 mb-1">QUERY STRING</div>
                  <pre className="font-mono text-[11px] bg-[#E4E5E7] p-2 overflow-x-auto border border-[#D1D3D6]">
                    {detailQ.data.query_string}
                  </pre>
                </>
              )}
              {detailQ.data.request_body_preview && (
                <>
                  <div className="micro-label mt-3 mb-1">BODY PREVIEW (NON-EXECUTED)</div>
                  <pre className="font-mono text-[11px] bg-[#E4E5E7] p-2 overflow-x-auto border border-[#D1D3D6]">
                    {detailQ.data.request_body_preview}
                  </pre>
                </>
              )}
            </div>

            <div className="bg-[#FFFFFF] border border-[#111111] p-3">
              <div className="micro-label mb-2">EXTRACTED FEATURE VECTOR</div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                {Object.entries(detailQ.data.feature_vector_json).map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b border-[#D1D3D6] py-0.5">
                    <span className="text-[#6B6B6B]">{k}</span>
                    <span className="font-semibold">{typeof v === 'number' ? v.toFixed(3).replace(/\.000$/, '') : v}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
