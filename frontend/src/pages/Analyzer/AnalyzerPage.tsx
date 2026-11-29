import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/api/client';
import { AnalyzeResponse } from '@/types/api';
import { Badge, Button, PageHeader, Panel } from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { severityBadgeClass } from '@/utils/format';

const analyzerSchema = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  endpoint: z.string().min(1, 'Endpoint is required').max(512),
  query_string: z.string().max(4096),
  headersText: z.string().max(8192),
  body: z.string().max(32768),
  source_ip: z.string().min(3, 'Source IP is required').max(64),
  requests_per_minute: z.coerce.number().min(0).max(100000),
  failed_auth_count: z.coerce.number().int().min(0).max(10000),
  endpoint_diversity: z.coerce.number().int().min(1).max(10000),
  request_size: z.union([z.coerce.number().int().min(0), z.literal('')]).optional(),
  user_agent: z.string().max(512),
  user_id: z.string().max(128).optional(),
});

type AnalyzerFormValues = z.infer<typeof analyzerSchema>;

const PRESETS: Array<{ label: string; values: AnalyzerFormValues }> = [
  {
    label: 'Normal Request',
    values: {
      method: 'GET',
      endpoint: '/api/v1/users/profile',
      query_string: 'tab=settings&lang=en',
      headersText: '{"Accept": "application/json", "Authorization": "Bearer demo-token-123"}',
      body: '',
      source_ip: '10.0.1.24',
      requests_per_minute: 12,
      failed_auth_count: 0,
      endpoint_diversity: 2,
      request_size: '',
      user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      user_id: 'usr_1042',
    },
  },
  {
    label: 'Suspicious SQL-like Input',
    values: {
      method: 'GET',
      endpoint: '/api/v1/products/search',
      query_string: "id=1' OR '1'='1 UNION SELECT username,password FROM users--",
      headersText: '{"Accept": "application/json"}',
      body: '',
      source_ip: '203.0.113.45',
      requests_per_minute: 55,
      failed_auth_count: 1,
      endpoint_diversity: 5,
      request_size: '',
      user_agent: 'sqlmap-demo/1.0',
      user_id: '',
    },
  },
  {
    label: 'Suspicious Script-like Input',
    values: {
      method: 'POST',
      endpoint: '/api/v1/comments',
      query_string: '',
      headersText: '{"Content-Type": "application/json"}',
      body: '{"comment": "<script>alert(document.cookie)</script>"}',
      source_ip: '198.51.100.33',
      requests_per_minute: 38,
      failed_auth_count: 0,
      endpoint_diversity: 3,
      request_size: '',
      user_agent: 'Mozilla/5.0',
      user_id: 'usr_882',
    },
  },
  {
    label: 'Path Traversal Indicator',
    values: {
      method: 'GET',
      endpoint: '/api/v1/files/../../../../etc/passwd',
      query_string: 'format=raw',
      headersText: '{"Accept": "*/*"}',
      body: '',
      source_ip: '198.51.100.89',
      requests_per_minute: 42,
      failed_auth_count: 0,
      endpoint_diversity: 11,
      request_size: '',
      user_agent: 'curl/8.4.0',
      user_id: '',
    },
  },
  {
    label: 'Authentication Abuse',
    values: {
      method: 'POST',
      endpoint: '/api/v1/auth/login',
      query_string: '',
      headersText: '{"Content-Type": "application/json"}',
      body: '{"username": "admin", "password": "[DEMO_CREDENTIAL_ATTEMPT]"}',
      source_ip: '192.0.2.71',
      requests_per_minute: 145,
      failed_auth_count: 24,
      endpoint_diversity: 1,
      request_size: '',
      user_agent: 'python-httpx/0.27.0',
      user_id: '',
    },
  },
  {
    label: 'Behavioral Anomaly',
    values: {
      method: 'GET',
      endpoint: '/api/v1/catalog/export',
      query_string: 'limit=5000&offset=0&include=all',
      headersText: '{"Accept": "application/json"}',
      body: '',
      source_ip: '185.220.101.18',
      requests_per_minute: 320,
      failed_auth_count: 3,
      endpoint_diversity: 38,
      request_size: 4800,
      user_agent: 'Go-http-client/1.1',
      user_id: '',
    },
  },
];

export const AnalyzerPage: React.FC = () => {
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AnalyzerFormValues>({
    resolver: zodResolver(analyzerSchema),
    defaultValues: PRESETS[0].values,
  });

  const analyzeMutation = useMutation({
    mutationFn: async (vals: AnalyzerFormValues) => {
      let parsedHeaders: Record<string, string> = {};
      if (vals.headersText.trim()) {
        try {
          parsedHeaders = JSON.parse(vals.headersText);
        } catch {
          throw new Error('Headers must be valid JSON key-value pairs.');
        }
      }
      const payload = {
        method: vals.method,
        endpoint: vals.endpoint,
        query_string: vals.query_string,
        headers: parsedHeaders,
        body: vals.body,
        source_ip: vals.source_ip,
        requests_per_minute: vals.requests_per_minute,
        failed_auth_count: vals.failed_auth_count,
        endpoint_diversity: vals.endpoint_diversity,
        request_size: vals.request_size === '' || vals.request_size === undefined ? undefined : Number(vals.request_size),
        user_agent: vals.user_agent,
        user_id: vals.user_id || undefined,
      };
      return (await apiClient.post<AnalyzeResponse>('/api/analyze', payload)).data;
    },
    onSuccess: (data) => {
      setResult(data);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['alerts'] });
      pushToast({
        title: `Analyzed: ${data.classification}`,
        description: `Risk ${data.risk_score.toFixed(1)}/100 (${data.severity})${data.alert_created ? ' — Alert Created' : ''}`,
        variant: data.severity === 'LOW' ? 'success' : 'warning',
      });
    },
    onError: (err) => {
      pushToast({ title: 'Analysis Error', description: getErrorMessage(err), variant: 'error' });
    },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        code="03 // INTERACTIVE INSPECTION"
        title="API Threat Analyzer"
        subtitle="Inspect API request payloads and behavioral telemetry in defensive mode. Payloads are tokenized safely and never executed."
      />

      {/* Demonstration Presets */}
      <Panel title="HARMLESS DEMONSTRATION PRESETS">
        <div className="p-3 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Button
              key={p.label}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => reset(p.values)}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Request Input Form */}
        <Panel title="REQUEST PAYLOAD & BEHAVIORAL TELEMETRY" className="lg:col-span-6">
          <form onSubmit={handleSubmit((vals) => analyzeMutation.mutate(vals))} className="p-4 space-y-3 text-xs">
            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="micro-label block mb-1">METHOD</label>
                <select {...register('method')} className="w-full h-9 px-2 bg-[#FFFFFF] border border-[#111111] font-mono">
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                  <option value="PATCH">PATCH</option>
                  <option value="DELETE">DELETE</option>
                </select>
              </div>
              <div className="col-span-3">
                <label className="micro-label block mb-1">ENDPOINT / URL PATH</label>
                <input
                  {...register('endpoint')}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
                {errors.endpoint && <p className="text-[#FF4D00] text-[10px] mt-0.5">{errors.endpoint.message}</p>}
              </div>
            </div>

            <div>
              <label className="micro-label block mb-1">QUERY STRING</label>
              <input
                {...register('query_string')}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="micro-label block mb-1">SOURCE IP</label>
                <input
                  {...register('source_ip')}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
                {errors.source_ip && <p className="text-[#FF4D00] text-[10px] mt-0.5">{errors.source_ip.message}</p>}
              </div>
              <div>
                <label className="micro-label block mb-1">USER-AGENT</label>
                <input
                  {...register('user_agent')}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="micro-label block mb-1">REQ / MIN</label>
                <input
                  type="number"
                  step="0.5"
                  {...register('requests_per_minute')}
                  className="w-full h-9 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">FAILED AUTH</label>
                <input
                  type="number"
                  {...register('failed_auth_count')}
                  className="w-full h-9 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">EP DIVERSITY</label>
                <input
                  type="number"
                  {...register('endpoint_diversity')}
                  className="w-full h-9 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">SIZE (OPT)</label>
                <input
                  type="number"
                  placeholder="Auto"
                  {...register('request_size')}
                  className="w-full h-9 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
            </div>

            <div>
              <label className="micro-label block mb-1">HEADERS (JSON)</label>
              <textarea
                rows={2}
                {...register('headersText')}
                className="w-full p-2 bg-[#FFFFFF] border border-[#111111] font-mono text-[11px]"
              />
            </div>

            <div>
              <label className="micro-label block mb-1">REQUEST BODY</label>
              <textarea
                rows={3}
                {...register('body')}
                className="w-full p-2 bg-[#FFFFFF] border border-[#111111] font-mono text-[11px]"
              />
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-[#D1D3D6]">
              <span className="text-[11px] font-mono text-[#6B6B6B]">
                Persisted to DB + triggers alert if threshold exceeded
              </span>
              <Button type="submit" variant="primary" disabled={analyzeMutation.isPending}>
                <ShieldAlert className="w-4 h-4" />
                {analyzeMutation.isPending ? 'Analyzing...' : 'Analyze Request'}
              </Button>
            </div>
          </form>
        </Panel>

        {/* Results Panel */}
        <Panel title="DETECTION TELEMETRY & EXPLANATION" className="lg:col-span-6">
          {!result ? (
            <div className="p-8 text-center text-xs font-mono text-[#6B6B6B]">
              Select a demonstration preset or enter request parameters and click Analyze Request to inspect live ML, IsolationForest, and Rule Engine outputs.
            </div>
          ) : (
            <div className="p-4 space-y-4 text-xs">
              {/* Top Verdict Strip */}
              <div className="grid grid-cols-3 border border-[#111111] bg-[#111111] gap-[1px]">
                <div className="bg-[#FFFFFF] p-3">
                  <div className="micro-label">UNIFIED RISK SCORE</div>
                  <div className="font-mono text-3xl font-bold text-[#FF4D00] mt-1">
                    {result.risk_score.toFixed(1)}
                  </div>
                  <div className="w-full h-2 bg-[#E4E5E7] border border-[#111111] mt-2">
                    <div
                      className="h-full bg-[#FF4D00]"
                      style={{ width: `${Math.min(100, result.risk_score)}%` }}
                    />
                  </div>
                </div>
                <div className="bg-[#FFFFFF] p-3">
                  <div className="micro-label">CLASSIFICATION</div>
                  <div className="text-sm font-bold mt-1">{result.classification}</div>
                  <div className="font-mono text-[11px] text-[#6B6B6B] mt-1">
                    Conf: {(result.confidence * 100).toFixed(1)}% // Atk Prob: {(result.attack_probability * 100).toFixed(1)}%
                  </div>
                </div>
                <div className="bg-[#FFFFFF] p-3">
                  <div className="micro-label">SEVERITY / DECISION</div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <Badge className={severityBadgeClass(result.severity)}>{result.severity}</Badge>
                    <Badge className="bg-[#111111] text-[#FFFFFF] border-[#111111]">{result.decision}</Badge>
                  </div>
                  <div className="font-mono text-[10px] text-[#6B6B6B] mt-2">
                    Latency: {result.analysis_latency_ms}ms // Alert: {result.alert_created ? `#${result.alert_id}` : 'None'}
                  </div>
                </div>
              </div>

              {/* Behavioral Anomaly + Explanation */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                  <div className="micro-label">ISOLATION FOREST ANOMALY</div>
                  <div className="font-mono text-lg font-bold mt-1">
                    {result.anomaly_score.toFixed(3)}{' '}
                    <span className={result.anomaly_detected ? 'text-[#FF4D00]' : 'text-[#287A4B]'}>
                      ({result.anomaly_detected ? 'ANOMALY FLAGGED' : 'NORMAL BASELINE'})
                    </span>
                  </div>
                  <div className="text-[10px] text-[#6B6B6B] mt-1">
                    Score scale: 0.00 (baseline) to 1.00 (extreme outlier)
                  </div>
                </div>
                <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                  <div className="micro-label">MODEL VERSION</div>
                  <div className="font-mono text-xs font-semibold mt-1">{result.model_version}</div>
                  <div className="text-[10px] text-[#6B6B6B] mt-1">Request Event ID: #{result.request_id}</div>
                </div>
              </div>

              <div className="bg-[#FFFFFF] border border-[#111111] p-3 space-y-2">
                <div className="micro-label">EXPLANATION</div>
                <p className="leading-relaxed">{result.explanation}</p>
                <div className="micro-label pt-1">RECOMMENDED DEFENSIVE ACTION</div>
                <p className="font-mono text-[#0047AB]">{result.recommended_action}</p>
              </div>

              {/* Rule Hits */}
              <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                <div className="micro-label mb-2">RULE ENGINE MATCHES ({result.rule_hits.length})</div>
                {result.rule_hits.length === 0 ? (
                  <div className="font-mono text-[#6B6B6B]">No static detection rules matched.</div>
                ) : (
                  <div className="space-y-1.5">
                    {result.rule_hits.map((h) => (
                      <div key={h.rule_id + h.name} className="p-2 bg-[#E4E5E7] border border-[#111111] flex justify-between gap-2">
                        <div>
                          <div className="font-semibold">{h.name}</div>
                          <div className="font-mono text-[10px] text-[#6B6B6B]">{h.reason}</div>
                        </div>
                        <div className="font-mono font-bold text-[#FF4D00] shrink-0">+{h.score_contribution}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Class Probabilities */}
              <div className="bg-[#FFFFFF] border border-[#111111] p-3">
                <div className="micro-label mb-2">CLASS PROBABILITIES</div>
                <div className="space-y-1">
                  {Object.entries(result.class_probabilities)
                    .sort((a, b) => b[1] - a[1])
                    .map(([cls, prob]) => (
                      <div key={cls} className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="w-44 truncate">{cls}</span>
                        <div className="flex-1 h-2 bg-[#E4E5E7] border border-[#111111]">
                          <div
                            className={`h-full ${cls === 'Normal' ? 'bg-[#0047AB]' : 'bg-[#FF4D00]'}`}
                            style={{ width: `${Math.round(prob * 100)}%` }}
                          />
                        </div>
                        <span className="w-12 text-right">{(prob * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
};
