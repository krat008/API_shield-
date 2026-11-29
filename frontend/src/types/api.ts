export type SeverityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type DecisionLabel = 'NORMAL' | 'MONITOR' | 'SUSPICIOUS' | 'HIGH_RISK' | 'CRITICAL';
export type AlertStatus = 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'FALSE_POSITIVE';

export interface HealthResponse {
  status: string;
  version: string;
  environment: string;
  database_status: string;
  ml_model_status: string;
  active_model_version: string;
  classifier_type: string | null;
  synthetic_trained: boolean;
  simulation_status: string;
}

export interface RuleHit {
  rule_id: string;
  name: string;
  category: string;
  severity: string;
  score_contribution: number;
  reason: string;
}

export interface AnalyzeRequestPayload {
  method: string;
  endpoint: string;
  query_string: string;
  headers: Record<string, string>;
  body: string;
  source_ip: string;
  status_code?: number;
  requests_per_minute: number;
  failed_auth_count: number;
  endpoint_diversity: number;
  request_size?: number;
  user_agent: string;
  user_id?: string;
}

export interface AnalyzeResponse {
  request_id: number;
  event_uuid: string;
  timestamp: string;
  classification: string;
  confidence: number;
  attack_probability: number;
  class_probabilities: Record<string, number>;
  anomaly_score: number;
  anomaly_detected: boolean;
  rule_hits: RuleHit[];
  risk_score: number;
  severity: SeverityLevel;
  decision: DecisionLabel;
  explanation: string;
  recommended_action: string;
  feature_values: Record<string, number>;
  analysis_latency_ms: number;
  model_version: string;
  alert_created: boolean;
  alert_id: number | null;
  simulation_flag: boolean;
}

export interface RequestEventSummary {
  id: number;
  event_uuid: string;
  timestamp: string;
  source_ip: string;
  method: string;
  endpoint: string;
  status_code: number;
  request_size: number;
  classifier_label: string;
  classifier_confidence: number;
  attack_probability: number;
  anomaly_score: number;
  anomaly_detected: boolean;
  risk_score: number;
  severity: SeverityLevel;
  decision: DecisionLabel;
  detection_reason: string;
  analysis_latency_ms: number;
  model_version: string;
  simulation_flag: boolean;
}

export interface RequestEventDetail extends RequestEventSummary {
  query_string: string;
  request_headers_json: Record<string, string>;
  request_body_preview: string;
  user_agent: string;
  requests_per_minute: number;
  failed_auth_count: number;
  endpoint_diversity: number;
  feature_vector_json: Record<string, number>;
  rule_hits_json: RuleHit[];
  explanation: string;
  recommended_action: string;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AlertItem {
  id: number;
  alert_uuid: string;
  request_event_id: number;
  created_at: string;
  severity: SeverityLevel;
  attack_category: string;
  risk_score: number;
  source_ip: string;
  endpoint: string;
  title: string;
  description: string;
  detection_reason: string;
  status: AlertStatus;
  assigned_to: string | null;
  notes: string;
  resolved_at: string | null;
  updated_at: string;
  model_version: string | null;
}

export interface SimulationStatus {
  active: boolean;
  profile: string | null;
  rate_per_second: number;
  attack_percentage: number;
  duration_seconds: number;
  elapsed_seconds: number;
  generated_count: number;
  started_at: string | null;
}

export interface DashboardOverview {
  window: string;
  metrics: {
    total_requests: number;
    normal_requests: number;
    threats_detected: number;
    anomalous_requests: number;
    open_alerts: number;
    high_critical_alerts: number;
    detection_engine_status: string;
    average_latency_ms: number;
  };
  model_health: {
    classifier_loaded: boolean;
    classifier_version: string | null;
    classifier_type: string | null;
    classifier_synthetic: boolean;
    anomaly_loaded: boolean;
    anomaly_version: string | null;
  };
  simulation_status: SimulationStatus;
  recent_events: Array<{
    id: number;
    timestamp: string;
    source_ip: string;
    method: string;
    endpoint: string;
    classification: string;
    risk_score: number;
    severity: SeverityLevel;
    simulation_flag: boolean;
  }>;
  latest_alerts: Array<{
    id: number;
    created_at: string;
    severity: SeverityLevel;
    attack_category: string;
    risk_score: number;
    source_ip: string;
    endpoint: string;
    status: AlertStatus;
    title: string;
  }>;
}

export interface ModelRegistryItem {
  id: number;
  model_uuid: string;
  model_name: string;
  model_type: string;
  version: string;
  training_run_id: number | null;
  dataset_id: number | null;
  dataset_name: string | null;
  synthetic_trained: boolean;
  metrics: Record<string, any>;
  parameters: Record<string, any>;
  artifact_path: string;
  status: string;
  is_active: boolean;
  description: string;
  created_at: string;
  activated_at: string | null;
  archived_at: string | null;
}

export interface TrainingRunItem {
  id: number;
  run_uuid: string;
  experiment_name: string;
  model_type: string;
  dataset_id: number | null;
  parameters: Record<string, any>;
  metrics: Record<string, any>;
  status: string;
  training_start: string | null;
  training_end: string | null;
  duration_seconds: number | null;
  model_version: string;
  artifact_path: string;
  logs: string;
  notes: string;
  created_at: string;
}

export interface DatasetItem {
  id: number;
  dataset_uuid: string;
  name: string;
  description: string;
  original_filename: string;
  row_count: number;
  column_count: number;
  columns: string[];
  label_column: string | null;
  feature_columns: string[];
  label_distribution: Record<string, number>;
  missing_values: Record<string, number>;
  status: string;
  source: string;
  synthetic_flag: boolean;
  created_at: string;
}

export interface DetectionRuleItem {
  id: number;
  rule_uuid: string;
  name: string;
  category: string;
  description: string;
  severity: SeverityLevel;
  enabled: boolean;
  score_contribution: number;
  configuration: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface AppSettingsResponse {
  risk_weights: { classifier: number; anomaly: number; rules: number };
  risk_thresholds: Record<string, number>;
  alert_thresholds: {
    min_risk_score: number;
    create_on_anomaly_if_risk_above: number;
    notify_severities: string[];
  };
  anomaly_settings: {
    sensitivity_threshold: number;
    contamination: number;
    n_estimators: number;
  };
  simulator_defaults: {
    default_profile: string;
    default_rate_per_second: number;
    default_attack_percentage: number;
    default_duration_seconds: number;
  };
  app_preferences: {
    environment_label: string;
    realtime_polling_interval_ms: number;
    auto_refresh_enabled: boolean;
    max_body_preview_chars: number;
  };
  system_info?: {
    app_name: string;
    app_version: string;
    environment: string;
    database_engine: string;
    total_events: number;
    total_alerts: number;
    total_datasets: number;
    total_models: number;
  };
}
