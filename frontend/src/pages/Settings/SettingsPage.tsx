import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { apiClient, getErrorMessage } from '@/api/client';
import { AppSettingsResponse, DetectionRuleItem } from '@/types/api';
import {
  Badge,
  Button,
  ConfirmDialog,
  ErrorBanner,
  LoadingGrid,
  PageHeader,
  Panel,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';
import { severityBadgeClass } from '@/utils/format';

type RiskThresholds = {
  low_max: number;
  medium_max: number;
  high_max: number;
  monitor_min: number;
  suspicious_min: number;
  high_risk_min: number;
  critical_min: number;
};

const SIM_PROFILES = [
  { value: 'normal', label: 'Normal Traffic' },
  { value: 'mixed', label: 'Mixed Traffic' },
  { value: 'attack_demo', label: 'Attack Demonstration' },
  { value: 'behavioral_anomaly', label: 'Behavioral Anomaly' },
  { value: 'auth_abuse', label: 'Authentication Abuse' },
];

export const SettingsPage: React.FC = () => {
  const [clfWeight, setClfWeight] = useState(0.45);
  const [anomWeight, setAnomWeight] = useState(0.35);
  const [ruleWeight, setRuleWeight] = useState(0.2);

  const [thresholds, setThresholds] = useState<RiskThresholds>({
    low_max: 24,
    medium_max: 49,
    high_max: 74,
    monitor_min: 25,
    suspicious_min: 45,
    high_risk_min: 65,
    critical_min: 80,
  });

  const [alertMinRisk, setAlertMinRisk] = useState(50);
  const [anomalyAlertFloor, setAnomalyAlertFloor] = useState(45);
  const [anomSensitivity, setAnomSensitivity] = useState(0.62);
  const [contamination, setContamination] = useState(0.08);
  const [ifEstimators, setIfEstimators] = useState(120);

  const [simProfile, setSimProfile] = useState('mixed');
  const [simRate, setSimRate] = useState(1.5);
  const [simAttackPct, setSimAttackPct] = useState(30);
  const [simDuration, setSimDuration] = useState(60);

  const [environmentLabel, setEnvironmentLabel] = useState('LOCAL_DEMO');
  const [pollingInterval, setPollingInterval] = useState(5000);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [maxPreviewChars, setMaxPreviewChars] = useState(1000);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleCategory, setNewRuleCategory] = useState('Rate Anomaly');
  const [newRuleField, setNewRuleField] = useState('requests_per_minute');
  const [newRuleThreshold, setNewRuleThreshold] = useState(150);
  const [newRuleScore, setNewRuleScore] = useState(30);

  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const settingsQ = useQuery<AppSettingsResponse>({
    queryKey: ['settings'],
    queryFn: async () => (await apiClient.get('/api/settings')).data,
  });

  const rulesQ = useQuery<DetectionRuleItem[]>({
    queryKey: ['rules'],
    queryFn: async () => (await apiClient.get('/api/rules')).data,
  });

  useEffect(() => {
    const data = settingsQ.data;
    if (!data) return;
    if (data.risk_weights) {
      setClfWeight(data.risk_weights.classifier);
      setAnomWeight(data.risk_weights.anomaly);
      setRuleWeight(data.risk_weights.rules);
    }
    if (data.risk_thresholds) {
      setThresholds((prev) => ({ ...prev, ...(data.risk_thresholds as Partial<RiskThresholds>) }));
    }
    if (data.alert_thresholds) {
      setAlertMinRisk(data.alert_thresholds.min_risk_score);
      setAnomalyAlertFloor(data.alert_thresholds.create_on_anomaly_if_risk_above);
    }
    if (data.anomaly_settings) {
      setAnomSensitivity(data.anomaly_settings.sensitivity_threshold);
      setContamination(data.anomaly_settings.contamination);
      setIfEstimators(data.anomaly_settings.n_estimators);
    }
    if (data.simulator_defaults) {
      setSimProfile(data.simulator_defaults.default_profile);
      setSimRate(data.simulator_defaults.default_rate_per_second);
      setSimAttackPct(data.simulator_defaults.default_attack_percentage);
      setSimDuration(data.simulator_defaults.default_duration_seconds);
    }
    if (data.app_preferences) {
      setEnvironmentLabel(data.app_preferences.environment_label);
      setPollingInterval(data.app_preferences.realtime_polling_interval_ms);
      setAutoRefresh(data.app_preferences.auto_refresh_enabled);
      setMaxPreviewChars(data.app_preferences.max_body_preview_chars);
    }
  }, [settingsQ.data]);

  const validationError = useMemo(() => {
    if (clfWeight < 0 || anomWeight < 0 || ruleWeight < 0) return 'Weights cannot be negative.';
    if (clfWeight + anomWeight + ruleWeight <= 0) return 'At least one risk weight must be greater than zero.';
    if (!(thresholds.low_max < thresholds.medium_max && thresholds.medium_max < thresholds.high_max)) {
      return 'Severity thresholds must satisfy LOW < MEDIUM < HIGH.';
    }
    if (
      !(
        thresholds.monitor_min <= thresholds.suspicious_min &&
        thresholds.suspicious_min <= thresholds.high_risk_min &&
        thresholds.high_risk_min <= thresholds.critical_min
      )
    ) {
      return 'Decision thresholds must be non-decreasing (monitor ≤ suspicious ≤ high-risk ≤ critical).';
    }
    if (contamination <= 0 || contamination > 0.5) return 'IsolationForest contamination must be in (0, 0.5].';
    if (ifEstimators < 10 || ifEstimators > 1000) return 'IsolationForest n_estimators must be between 10 and 1000.';
    if (pollingInterval < 1000 || pollingInterval > 60000) return 'Polling interval must be between 1000 and 60000 ms.';
    if (maxPreviewChars < 100 || maxPreviewChars > 10000) return 'Body preview limit must be between 100 and 10000 characters.';
    return null;
  }, [clfWeight, anomWeight, ruleWeight, thresholds, contamination, ifEstimators, pollingInterval, maxPreviewChars]);

  const saveMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.patch('/api/settings', {
          risk_weights: { classifier: clfWeight, anomaly: anomWeight, rules: ruleWeight },
          risk_thresholds: thresholds,
          alert_thresholds: {
            min_risk_score: alertMinRisk,
            create_on_anomaly_if_risk_above: anomalyAlertFloor,
          },
          anomaly_settings: {
            sensitivity_threshold: anomSensitivity,
            contamination,
            n_estimators: ifEstimators,
          },
          simulator_defaults: {
            default_profile: simProfile,
            default_rate_per_second: simRate,
            default_attack_percentage: simAttackPct,
            default_duration_seconds: simDuration,
          },
          app_preferences: {
            environment_label: environmentLabel,
            realtime_polling_interval_ms: pollingInterval,
            auto_refresh_enabled: autoRefresh,
            max_body_preview_chars: maxPreviewChars,
          },
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['health'] });
      pushToast({
        title: 'Settings Saved',
        description: 'Risk, anomaly, simulator, and application preferences persisted.',
        variant: 'success',
      });
    },
    onError: (err) => pushToast({ title: 'Save Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const handleSave = () => {
    if (validationError) {
      pushToast({ title: 'Invalid Configuration', description: validationError, variant: 'error' });
      return;
    }
    saveMutation.mutate();
  };

  const resetMutation = useMutation({
    mutationFn: async () => (await apiClient.post('/api/settings/reset')).data,
    onSuccess: () => {
      setConfirmResetOpen(false);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      pushToast({ title: 'Defaults Restored', variant: 'info' });
    },
    onError: (err) => pushToast({ title: 'Reset Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const toggleRuleMutation = useMutation({
    mutationFn: async ({ id, enabled }: { id: number; enabled: boolean }) =>
      (await apiClient.patch(`/api/rules/${id}`, { enabled })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      pushToast({ title: 'Rule Updated', variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Rule Update Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const createRuleMutation = useMutation({
    mutationFn: async () =>
      (
        await apiClient.post('/api/rules', {
          name: newRuleName,
          category: newRuleCategory,
          description: `Custom threshold rule: ${newRuleField} >= ${newRuleThreshold}`,
          severity: 'MEDIUM',
          enabled: true,
          score_contribution: newRuleScore,
          configuration_json: {
            type: 'feature_threshold',
            field: newRuleField,
            operator: '>=',
            threshold: newRuleThreshold,
          },
        })
      ).data,
    onSuccess: () => {
      setNewRuleName('');
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      pushToast({ title: 'Custom Rule Created', variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Rule Creation Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  const deleteRuleMutation = useMutation({
    mutationFn: async (id: number) => (await apiClient.delete(`/api/rules/${id}`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      pushToast({ title: 'Rule Deleted', variant: 'info' });
    },
    onError: (err) => pushToast({ title: 'Delete Failed', description: getErrorMessage(err), variant: 'error' }),
  });

  if (settingsQ.isLoading) return <LoadingGrid rows={4} />;
  if (settingsQ.isError) return <ErrorBanner message={getErrorMessage(settingsQ.error)} onRetry={() => settingsQ.refetch()} />;

  const sys = settingsQ.data?.system_info;
  const thresholdField = (key: keyof RiskThresholds, label: string) => (
    <div>
      <label className="micro-label block mb-1">{label}</label>
      <input
        type="number"
        min="0"
        max="100"
        step="1"
        value={thresholds[key]}
        onChange={(e) => setThresholds((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
        className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
      />
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        code="09 // ENGINE CONFIGURATION"
        title="Settings & Detection Rules"
        subtitle="Persisted configuration for unified risk scoring, severity bands, IsolationForest sensitivity, simulator defaults, and defensive rules."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" disabled={saveMutation.isPending} onClick={handleSave}>
              <Save className="w-3.5 h-3.5" /> {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setConfirmResetOpen(true)}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
            </Button>
          </div>
        }
      />

      {validationError && (
        <div className="bg-[#F2F3F5] border border-[#FF4D00] border-l-4 px-4 py-2.5 text-xs font-mono">
          CONFIGURATION CHECK: {validationError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel title="RISK SCORING WEIGHTS" className="lg:col-span-5">
          <div className="p-4 space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="micro-label block mb-1">CLASSIFIER WEIGHT</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={clfWeight}
                  onChange={(e) => setClfWeight(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">ANOMALY WEIGHT</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={anomWeight}
                  onChange={(e) => setAnomWeight(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">RULE ENGINE WEIGHT</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={ruleWeight}
                  onChange={(e) => setRuleWeight(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
            </div>
            <div className="border border-[#D1D3D6] bg-[#E4E5E7] p-2.5 font-mono text-[11px] leading-relaxed">
              raw = w_clf × attack_probability×100 + w_anom × anomaly_score×100 + w_rule × rule_score.
              Weights are normalized to 1.00 on save.
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#D1D3D6]">
              <div>
                <label className="micro-label block mb-1">ALERT MIN RISK SCORE: {alertMinRisk}</label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={alertMinRisk}
                  onChange={(e) => setAlertMinRisk(Number(e.target.value))}
                  className="w-full accent-[#FF4D00]"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">ANOMALY ALERT RISK FLOOR: {anomalyAlertFloor}</label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={anomalyAlertFloor}
                  onChange={(e) => setAnomalyAlertFloor(Number(e.target.value))}
                  className="w-full accent-[#0047AB]"
                />
              </div>
            </div>
          </div>
        </Panel>

        <Panel title="SEVERITY & DECISION THRESHOLDS" className="lg:col-span-7">
          <div className="p-4 space-y-4 text-xs">
            <div className="micro-label text-[#6B6B6B]">SEVERITY BANDS (RISK SCORE 0–100)</div>
            <div className="grid grid-cols-3 gap-3">
              {thresholdField('low_max', 'LOW MAX')}
              {thresholdField('medium_max', 'MEDIUM MAX')}
              {thresholdField('high_max', 'HIGH MAX')}
            </div>
            <div className="text-[11px] font-mono text-[#6B6B6B]">
              CRITICAL applies above HIGH MAX. Bands: LOW 0–{thresholds.low_max} / MEDIUM {thresholds.low_max + 1}–
              {thresholds.medium_max} / HIGH {thresholds.medium_max + 1}–{thresholds.high_max} / CRITICAL {thresholds.high_max + 1}–100.
            </div>
            <div className="micro-label text-[#6B6B6B] pt-2 border-t border-[#D1D3D6]">DECISION LABEL MINIMUMS</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {thresholdField('monitor_min', 'MONITOR ≥')}
              {thresholdField('suspicious_min', 'SUSPICIOUS ≥')}
              {thresholdField('high_risk_min', 'HIGH_RISK ≥')}
              {thresholdField('critical_min', 'CRITICAL ≥')}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel title="ISOLATION FOREST & ANOMALY SENSITIVITY" className="lg:col-span-5">
          <div className="p-4 space-y-3 text-xs">
            <div>
              <label className="micro-label block mb-1">ANOMALY SENSITIVITY: {anomSensitivity}</label>
              <input
                type="range"
                min="0.35"
                max="0.9"
                step="0.02"
                value={anomSensitivity}
                onChange={(e) => setAnomSensitivity(Number(e.target.value))}
                className="w-full accent-[#0047AB]"
              />
              <div className="text-[10px] font-mono text-[#6B6B6B] mt-1">
                Normalized anomaly score above this value is flagged. 0.35 = more sensitive, 0.90 = conservative.
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="micro-label block mb-1">CONTAMINATION</label>
                <input
                  type="number"
                  min="0.01"
                  max="0.5"
                  step="0.01"
                  value={contamination}
                  onChange={(e) => setContamination(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">N_ESTIMATORS</label>
                <input
                  type="number"
                  min="10"
                  max="1000"
                  step="10"
                  value={ifEstimators}
                  onChange={(e) => setIfEstimators(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
            </div>
            <div className="border border-[#D99000] bg-[#D99000]/10 px-2.5 py-2 font-mono text-[10px]">
              IsolationForest hyperparameters are stored now and applied the next time an anomaly model is trained.
            </div>
          </div>
        </Panel>

        <Panel title="TRAFFIC SIMULATOR DEFAULTS" className="lg:col-span-4">
          <div className="p-4 space-y-3 text-xs">
            <div>
              <label className="micro-label block mb-1">DEFAULT PROFILE</label>
              <select
                value={simProfile}
                onChange={(e) => setSimProfile(e.target.value)}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              >
                {SIM_PROFILES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="micro-label block mb-1">RATE (REQ/S)</label>
                <input
                  type="number"
                  min="0.1"
                  max="20"
                  step="0.1"
                  value={simRate}
                  onChange={(e) => setSimRate(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
              <div>
                <label className="micro-label block mb-1">ATTACK %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={simAttackPct}
                  onChange={(e) => setSimAttackPct(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
                />
              </div>
            </div>
            <div>
              <label className="micro-label block mb-1">DURATION (SECONDS)</label>
              <input
                type="number"
                min="5"
                max="3600"
                step="5"
                value={simDuration}
                onChange={(e) => setSimDuration(Number(e.target.value))}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>
            <div className="text-[10px] font-mono text-[#6B6B6B]">
              Overview uses these values as its initial simulator configuration.
            </div>
          </div>
        </Panel>

        <Panel title="APPLICATION PREFERENCES" className="lg:col-span-3">
          <div className="p-4 space-y-3 text-xs">
            <div>
              <label className="micro-label block mb-1">ENVIRONMENT LABEL</label>
              <input
                type="text"
                value={environmentLabel}
                onChange={(e) => setEnvironmentLabel(e.target.value)}
                maxLength={64}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>
            <div>
              <label className="micro-label block mb-1">POLLING INTERVAL (MS)</label>
              <input
                type="number"
                min="1000"
                max="60000"
                step="500"
                value={pollingInterval}
                onChange={(e) => setPollingInterval(Number(e.target.value))}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>
            <div>
              <label className="micro-label block mb-1">MAX BODY PREVIEW CHARS</label>
              <input
                type="number"
                min="100"
                max="10000"
                step="100"
                value={maxPreviewChars}
                onChange={(e) => setMaxPreviewChars(Number(e.target.value))}
                className="w-full h-9 px-2.5 bg-[#FFFFFF] border border-[#111111] font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`w-full h-9 border border-[#111111] font-mono text-[11px] uppercase tracking-[0.08em] ${
                autoRefresh ? 'bg-[#287A4B] text-[#FFFFFF]' : 'bg-[#D1D3D6] text-[#111111]'
              }`}
            >
              AUTO REFRESH: {autoRefresh ? 'ON' : 'OFF'}
            </button>
          </div>
        </Panel>
      </div>

      <Panel title="DATABASE & RUNTIME INFO">
        <div className="p-4 font-mono text-xs grid grid-cols-2 md:grid-cols-6 gap-3">
          <div>
            <div className="micro-label">APPLICATION</div>
            <div className="mt-1">
              {sys?.app_name} v{sys?.app_version}
            </div>
          </div>
          <div>
            <div className="micro-label">ENVIRONMENT</div>
            <div className="mt-1">{sys?.environment}</div>
          </div>
          <div>
            <div className="micro-label">DATABASE</div>
            <div className="mt-1">{sys?.database_engine}</div>
          </div>
          <div>
            <div className="micro-label">EVENTS / ALERTS</div>
            <div className="mt-1">
              {sys?.total_events} / {sys?.total_alerts}
            </div>
          </div>
          <div>
            <div className="micro-label">DATASETS</div>
            <div className="mt-1">{sys?.total_datasets}</div>
          </div>
          <div>
            <div className="micro-label">MODELS</div>
            <div className="mt-1">{sys?.total_models}</div>
          </div>
        </div>
      </Panel>

      {/* Rules Management */}
      <Panel title="DEFENSIVE DETECTION RULES">
        <div className="p-3 border-b border-[#111111] bg-[#E4E5E7] grid grid-cols-1 md:grid-cols-7 gap-2 text-xs">
          <input
            type="text"
            placeholder="New rule name..."
            value={newRuleName}
            onChange={(e) => setNewRuleName(e.target.value)}
            className="md:col-span-2 h-8 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
          />
          <select
            value={newRuleCategory}
            onChange={(e) => setNewRuleCategory(e.target.value)}
            className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
          >
            <option value="Rate Anomaly">Rate Anomaly</option>
            <option value="Endpoint Anomaly">Endpoint Anomaly</option>
            <option value="Payload Anomaly">Payload Anomaly</option>
            <option value="Suspicious Authentication">Suspicious Authentication</option>
          </select>
          <select
            value={newRuleField}
            onChange={(e) => setNewRuleField(e.target.value)}
            className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
          >
            <option value="requests_per_minute">requests_per_minute</option>
            <option value="failed_auth_count">failed_auth_count</option>
            <option value="endpoint_diversity">endpoint_diversity</option>
            <option value="request_size">request_size</option>
            <option value="query_param_count">query_param_count</option>
          </select>
          <input
            type="number"
            value={newRuleThreshold}
            onChange={(e) => setNewRuleThreshold(Number(e.target.value))}
            placeholder="Threshold"
            className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
          />
          <input
            type="number"
            value={newRuleScore}
            onChange={(e) => setNewRuleScore(Number(e.target.value))}
            placeholder="Score +"
            className="h-8 px-2 bg-[#FFFFFF] border border-[#111111] font-mono"
          />
          <Button
            size="sm"
            variant="blue"
            disabled={!newRuleName.trim() || createRuleMutation.isPending}
            onClick={() => createRuleMutation.mutate()}
          >
            <Plus className="w-3.5 h-3.5" /> Add Rule
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#111111] bg-[#E4E5E7] micro-label">
                <th className="p-2.5">RULE NAME</th>
                <th className="p-2.5">CATEGORY</th>
                <th className="p-2.5">SEVERITY</th>
                <th className="p-2.5 text-right">SCORE</th>
                <th className="p-2.5">STATUS</th>
                <th className="p-2.5 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {(rulesQ.data || []).map((rule) => (
                <tr key={rule.id} className="border-b border-[#D1D3D6] hover:bg-[#FFFFFF]">
                  <td className="p-2.5">
                    <div className="font-semibold">{rule.name}</div>
                    <div className="text-[11px] text-[#6B6B6B]">{rule.description}</div>
                  </td>
                  <td className="p-2.5 font-mono">{rule.category}</td>
                  <td className="p-2.5">
                    <Badge className={severityBadgeClass(rule.severity)}>{rule.severity}</Badge>
                  </td>
                  <td className="p-2.5 font-mono text-right font-bold">+{rule.score_contribution}</td>
                  <td className="p-2.5">
                    <button
                      type="button"
                      onClick={() => toggleRuleMutation.mutate({ id: rule.id, enabled: !rule.enabled })}
                      className={`px-2 py-0.5 border border-[#111111] font-mono text-[10px] ${
                        rule.enabled ? 'bg-[#287A4B] text-[#FFFFFF]' : 'bg-[#D1D3D6] text-[#111111]'
                      }`}
                    >
                      {rule.enabled ? 'ENABLED' : 'DISABLED'}
                    </button>
                  </td>
                  <td className="p-2.5 text-right">
                    <Button size="sm" variant="secondary" onClick={() => deleteRuleMutation.mutate(rule.id)}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset Settings to Defaults"
        description="Restore default risk weights (45% Classifier / 35% Anomaly / 20% Rules), severity bands, alert thresholds, anomaly sensitivity, simulator defaults, and application preferences? Detection rules are not deleted."
        confirmLabel="Reset Settings"
        onConfirm={() => resetMutation.mutate()}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
};
