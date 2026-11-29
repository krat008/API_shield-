import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, getErrorMessage } from '@/api/client';
import { AlertItem, AlertStatus, PaginatedResponse } from '@/types/api';
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  ErrorBanner,
  LoadingGrid,
  MetricCell,
  PageHeader,
  Panel,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { formatTimestamp, severityBadgeClass, statusBadgeClass } from '@/utils/format';

export const AlertsPage: React.FC = () => {
  const [page, setPage] = useState(1);
  const [severity, setSeverity] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [category, setCategory] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [search, setSearch] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<AlertItem | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [assignedDraft, setAssignedDraft] = useState('');

  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const statsQ = useQuery<{
    total: number;
    open: number;
    investigating: number;
    resolved: number;
    false_positive: number;
    high_critical_open: number;
  }>({
    queryKey: ['alerts', 'stats'],
    queryFn: async () => (await apiClient.get('/api/alerts/stats')).data,
  });

  const params = new URLSearchParams({ page: String(page), page_size: '25' });
  if (severity) params.set('severity', severity);
  if (statusFilter) params.set('status', statusFilter);
  if (category) params.set('category', category);
  if (startDate) params.set('start_time', `${startDate}T00:00:00`);
  if (endDate) params.set('end_time', `${endDate}T23:59:59`);
  if (search) params.set('search', search);

  const listQ = useQuery<PaginatedResponse<AlertItem>>({
    queryKey: ['alerts', page, severity, statusFilter, category, startDate, endDate, search],
    queryFn: async () => (await apiClient.get(`/api/alerts?${params.toString()}`)).data,
    refetchInterval: 6000,
  });

  const updateMutation = useMutation({
    mutationFn: async ({
      id,
      status,
      notes,
      assigned_to,
    }: {
      id: number;
      status?: AlertStatus;
      notes?: string;
      assigned_to?: string;
    }) => (await apiClient.patch<AlertItem>(`/api/alerts/${id}`, { status, notes, assigned_to })).data,
    onSuccess: (updated) => {
      setSelectedAlert(updated);
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      pushToast({ title: `Alert #${updated.id} Updated`, description: `Status: ${updated.status}`, variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Update Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const openDetail = (al: AlertItem) => {
    setSelectedAlert(al);
    setNotesDraft(al.notes || '');
    setAssignedDraft(al.assigned_to || '');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        code="04 // INCIDENT TRIAGE"
        title="Alerts & Incident Management"
        subtitle="Threshold-triggered security alerts with status transitions, analyst notes, and resolution timestamps."
      />

      {statsQ.data && (
        <div className="grid grid-cols-2 md:grid-cols-6 border border-[#111111] bg-[#111111] gap-[1px]">
          <MetricCell label="TOTAL ALERTS" value={statsQ.data.total} />
          <MetricCell label="OPEN" value={statsQ.data.open} accent={statsQ.data.open > 0 ? 'orange' : 'none'} />
          <MetricCell label="INVESTIGATING" value={statsQ.data.investigating} accent="warn" />
          <MetricCell label="RESOLVED" value={statsQ.data.resolved} accent="ok" />
          <MetricCell label="FALSE POSITIVE" value={statsQ.data.false_positive} />
          <MetricCell
            label="HIGH/CRIT ACTIVE"
            value={statsQ.data.high_critical_open}
            accent={statsQ.data.high_critical_open > 0 ? 'orange' : 'none'}
          />
        </div>
      )}

      <Panel title="ALERT FILTERS">
        <div className="p-3 flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[220px]">
            <label className="micro-label block mb-1">SEARCH</label>
            <input
              type="text"
              placeholder="Search IP, endpoint, category..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full h-8 px-2.5 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            />
          </div>
          <div>
            <label className="micro-label block mb-1">SEVERITY</label>
            <select
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value);
                setPage(1);
              }}
              className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            >
              <option value="">All</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
          </div>
          <div>
            <label className="micro-label block mb-1">STATUS</label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            >
              <option value="">All</option>
              <option value="OPEN">OPEN</option>
              <option value="INVESTIGATING">INVESTIGATING</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="FALSE_POSITIVE">FALSE_POSITIVE</option>
            </select>
          </div>
          <div>
            <label className="micro-label block mb-1">CATEGORY</label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            >
              <option value="">All</option>
              <option value="SQL Injection">SQL Injection</option>
              <option value="XSS">XSS</option>
              <option value="Path Traversal">Path Traversal</option>
              <option value="Command Injection">Command Injection</option>
              <option value="Suspicious Authentication">Suspicious Authentication</option>
              <option value="Other Suspicious Activity">Other Suspicious Activity</option>
              <option value="Rate Anomaly">Rate Anomaly</option>
              <option value="Endpoint Anomaly">Endpoint Anomaly</option>
            </select>
          </div>
          <div>
            <label className="micro-label block mb-1">FROM</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            />
          </div>
          <div>
            <label className="micro-label block mb-1">TO</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] text-xs font-mono"
            />
          </div>
        </div>
      </Panel>

      {listQ.isLoading ? (
        <LoadingGrid rows={5} />
      ) : listQ.isError ? (
        <ErrorBanner message={getErrorMessage(listQ.error)} onRetry={() => listQ.refetch()} />
      ) : listQ.data && listQ.data.items.length === 0 ? (
        <EmptyState
          title="No Alerts Recorded"
          description="Alerts are generated automatically only when a request exceeds risk or anomaly thresholds."
        />
      ) : (
        <Panel>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                  <th className="p-2.5">ID</th>
                  <th className="p-2.5">CREATED</th>
                  <th className="p-2.5">SEVERITY</th>
                  <th className="p-2.5">CATEGORY</th>
                  <th className="p-2.5">SOURCE IP</th>
                  <th className="p-2.5">ENDPOINT</th>
                  <th className="p-2.5 text-right">RISK</th>
                  <th className="p-2.5">STATUS</th>
                  <th className="p-2.5">REASON</th>
                </tr>
              </thead>
              <tbody>
                {listQ.data!.items.map((al) => (
                  <tr
                    key={al.id}
                    onClick={() => openDetail(al)}
                    className="border-b border-[#D1D3D6] cursor-pointer hover:bg-[#FFFFFF]"
                  >
                    <td className="p-2.5 font-mono">#{al.id}</td>
                    <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{formatTimestamp(al.created_at)}</td>
                    <td className="p-2.5">
                      <Badge className={severityBadgeClass(al.severity)}>{al.severity}</Badge>
                    </td>
                    <td className="p-2.5 font-medium">{al.attack_category}</td>
                    <td className="p-2.5 font-mono text-[11px]">{al.source_ip}</td>
                    <td className="p-2.5 font-mono text-[11px] max-w-[180px] truncate" title={al.endpoint}>
                      {al.endpoint}
                    </td>
                    <td className="p-2.5 font-mono text-right font-bold text-[#FF4D00]">{al.risk_score.toFixed(1)}</td>
                    <td className="p-2.5">
                      <Badge className={statusBadgeClass(al.status)}>{al.status}</Badge>
                    </td>
                    <td className="p-2.5 text-[11px] max-w-[220px] truncate" title={al.detection_reason}>
                      {al.detection_reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-[#111111] bg-[#E4E5E7] flex justify-between items-center text-xs font-mono">
            <span>
              PAGE {listQ.data!.page} / {listQ.data!.total_pages} ({listQ.data!.total} alerts)
            </span>
            <div className="flex gap-2">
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

      <Drawer
        open={selectedAlert !== null}
        onClose={() => setSelectedAlert(null)}
        title={selectedAlert ? `Alert #${selectedAlert.id} // ${selectedAlert.attack_category}` : 'Alert'}
        subtitle={selectedAlert ? `UUID: ${selectedAlert.alert_uuid} // Request #${selectedAlert.request_event_id}` : ''}
      >
        {selectedAlert && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <Badge className={severityBadgeClass(selectedAlert.severity)}>{selectedAlert.severity}</Badge>
              <Badge className={statusBadgeClass(selectedAlert.status)}>{selectedAlert.status}</Badge>
              <span className="font-mono font-bold text-[#FF4D00]">Risk: {selectedAlert.risk_score.toFixed(1)}</span>
            </div>

            <div className="bg-[#FFFFFF] border border-[#111111] p-3 space-y-2">
              <div className="micro-label">DETECTION DETAILS</div>
              <p className="font-semibold">{selectedAlert.title}</p>
              <p className="text-[#6B6B6B] font-mono">{selectedAlert.detection_reason}</p>
              <p className="leading-relaxed">{selectedAlert.description}</p>
            </div>

            <div className="bg-[#FFFFFF] border border-[#111111] p-3 space-y-2">
              <div className="micro-label">INCIDENT TIMELINE</div>
              <div className="font-mono text-[11px] space-y-1">
                <div>CREATED: {formatTimestamp(selectedAlert.created_at)}</div>
                <div>UPDATED: {formatTimestamp(selectedAlert.updated_at)}</div>
                <div>RESOLVED: {formatTimestamp(selectedAlert.resolved_at)}</div>
              </div>
            </div>

            <div className="bg-[#FFFFFF] border border-[#111111] p-3 space-y-3">
              <div className="micro-label">WORKFLOW STATUS & NOTES</div>
              <div className="flex flex-wrap gap-1.5">
                {(['OPEN', 'INVESTIGATING', 'RESOLVED', 'FALSE_POSITIVE'] as AlertStatus[]).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={selectedAlert.status === st ? 'primary' : 'secondary'}
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      updateMutation.mutate({
                        id: selectedAlert.id,
                        status: st,
                        notes: notesDraft,
                        assigned_to: assignedDraft,
                      })
                    }
                  >
                    {st}
                  </Button>
                ))}
              </div>

              <div>
                <label className="micro-label block mb-1">ASSIGNED ANALYST (OPTIONAL)</label>
                <input
                  type="text"
                  value={assignedDraft}
                  onChange={(e) => setAssignedDraft(e.target.value)}
                  placeholder="e.g. soc_analyst_1"
                  className="w-full h-8 px-2.5 bg-[#F2F3F5] border border-[#111111] font-mono"
                />
              </div>

              <div>
                <label className="micro-label block mb-1">INVESTIGATION NOTES</label>
                <textarea
                  rows={4}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  className="w-full p-2.5 bg-[#F2F3F5] border border-[#111111] font-mono"
                />
              </div>

              <Button
                variant="blue"
                size="sm"
                disabled={updateMutation.isPending}
                onClick={() =>
                  updateMutation.mutate({
                    id: selectedAlert.id,
                    notes: notesDraft,
                    assigned_to: assignedDraft,
                  })
                }
              >
                Save Notes & Assignment
              </Button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
