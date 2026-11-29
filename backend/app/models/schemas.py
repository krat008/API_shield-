from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


HTTPMethod = Literal["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
SeverityLevel = Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
DecisionLabel = Literal["NORMAL", "MONITOR", "SUSPICIOUS", "HIGH_RISK", "CRITICAL"]
AlertStatus = Literal["OPEN", "INVESTIGATING", "RESOLVED", "FALSE_POSITIVE"]
FeedbackType = Literal["FALSE_POSITIVE", "CONFIRMED_THREAT", "NEEDS_REVIEW"]


class RuleHit(BaseModel):
    rule_id: str
    name: str
    category: str
    severity: str
    score_contribution: float
    reason: str


class AnalyzeRequestInput(BaseModel):
    method: str = Field(default="GET", max_length=16)
    endpoint: str = Field(..., min_length=1, max_length=512)
    query_string: str = Field(default="", max_length=4096)
    headers: Dict[str, Any] = Field(default_factory=dict)
    body: str = Field(default="", max_length=32768)
    source_ip: str = Field(default="192.168.1.50", min_length=3, max_length=64)
    status_code: int = Field(default=200, ge=100, le=599)
    requests_per_minute: float = Field(default=12.0, ge=0.0, le=100000.0)
    failed_auth_count: int = Field(default=0, ge=0, le=10000)
    endpoint_diversity: int = Field(default=2, ge=1, le=10000)
    request_size: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    user_agent: str = Field(default="Mozilla/5.0", max_length=512)
    user_id: Optional[str] = Field(default=None, max_length=128)
    simulation_flag: bool = Field(default=False)

    @field_validator("method")
    @classmethod
    def validate_method(cls, v: str) -> str:
        upper = v.strip().upper()
        allowed = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
        if upper not in allowed:
            raise ValueError(f"Unsupported HTTP method: {v}")
        return upper


class AnalyzeResponse(BaseModel):
    request_id: int
    event_uuid: str
    timestamp: datetime
    classification: str
    confidence: float
    attack_probability: float
    class_probabilities: Dict[str, float]
    anomaly_score: float
    anomaly_detected: bool
    rule_hits: List[RuleHit]
    risk_score: float
    severity: str
    decision: str
    explanation: str
    recommended_action: str
    feature_values: Dict[str, float]
    analysis_latency_ms: float
    model_version: str
    alert_created: bool = False
    alert_id: Optional[int] = None
    simulation_flag: bool = False


class RequestEventSummary(BaseModel):
    id: int
    event_uuid: str
    timestamp: datetime
    source_ip: str
    method: str
    endpoint: str
    status_code: int
    request_size: int
    classifier_label: str
    classifier_confidence: float
    attack_probability: float
    anomaly_score: float
    anomaly_detected: bool
    risk_score: float
    severity: str
    decision: str
    detection_reason: str
    analysis_latency_ms: float
    model_version: str
    simulation_flag: bool


class RequestEventDetail(RequestEventSummary):
    query_string: str
    request_headers_json: Dict[str, Any]
    request_body_preview: str
    user_agent: str
    requests_per_minute: float
    failed_auth_count: int
    endpoint_diversity: int
    feature_vector_json: Dict[str, float]
    rule_hits_json: List[Dict[str, Any]]
    explanation: str
    recommended_action: str
    created_at: datetime


class PaginatedRequestsResponse(BaseModel):
    items: List[RequestEventSummary]
    total: int
    page: int
    page_size: int
    total_pages: int


class AlertItem(BaseModel):
    id: int
    alert_uuid: str
    request_event_id: int
    created_at: datetime
    severity: str
    attack_category: str
    risk_score: float
    source_ip: str
    endpoint: str
    title: str
    description: str
    detection_reason: str
    status: str
    assigned_to: Optional[str]
    notes: str
    resolved_at: Optional[datetime]
    updated_at: datetime
    model_version: Optional[str] = None


class PaginatedAlertsResponse(BaseModel):
    items: List[AlertItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class AlertUpdateInput(BaseModel):
    status: Optional[AlertStatus] = None
    assigned_to: Optional[str] = Field(default=None, max_length=128)
    notes: Optional[str] = Field(default=None, max_length=4000)


class SimulationStartInput(BaseModel):
    profile: Literal[
        "normal",
        "mixed",
        "attack_demo",
        "behavioral_anomaly",
        "auth_abuse",
    ] = "mixed"
    rate_per_second: float = Field(default=1.5, ge=0.2, le=10.0)
    attack_percentage: float = Field(default=30.0, ge=0.0, le=100.0)
    duration_seconds: int = Field(default=60, ge=5, le=600)


class SimulationGenerateInput(BaseModel):
    profile: Literal[
        "normal",
        "mixed",
        "attack_demo",
        "behavioral_anomaly",
        "auth_abuse",
        "one_per_category",
    ] = "mixed"
    count: int = Field(default=15, ge=1, le=100)
    attack_percentage: float = Field(default=30.0, ge=0.0, le=100.0)


class SimulationStatusResponse(BaseModel):
    active: bool
    profile: Optional[str] = None
    rate_per_second: float = 0.0
    attack_percentage: float = 0.0
    duration_seconds: int = 0
    elapsed_seconds: float = 0.0
    generated_count: int = 0
    started_at: Optional[datetime] = None


class DatasetPrepareInput(BaseModel):
    label_column: Optional[str] = None
    feature_columns: Optional[List[str]] = None
    label_mapping: Optional[Dict[str, str]] = None
    drop_duplicates: bool = True
    missing_strategy: Literal["zero", "median", "drop"] = "zero"
    test_size: float = Field(default=0.2, ge=0.1, le=0.5)


class TrainModelInput(BaseModel):
    model_type: Literal["random_forest", "isolation_forest", "logistic_regression"] = "random_forest"
    dataset_id: Optional[int] = None
    experiment_name: str = Field(default="apishield-default", min_length=1, max_length=128)
    parameters: Dict[str, Any] = Field(default_factory=dict)
    notes: str = Field(default="", max_length=1000)


class RuleCreateInput(BaseModel):
    name: str = Field(..., min_length=2, max_length=128)
    category: str = Field(..., min_length=2, max_length=64)
    description: str = Field(default="", max_length=1000)
    severity: SeverityLevel = "MEDIUM"
    enabled: bool = True
    score_contribution: float = Field(default=20.0, ge=0.0, le=100.0)
    configuration_json: Dict[str, Any] = Field(default_factory=dict)


class RuleUpdateInput(BaseModel):
    description: Optional[str] = Field(default=None, max_length=1000)
    severity: Optional[SeverityLevel] = None
    enabled: Optional[bool] = None
    score_contribution: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    configuration_json: Optional[Dict[str, Any]] = None


class SettingsUpdateInput(BaseModel):
    risk_weights: Optional[Dict[str, float]] = None
    risk_thresholds: Optional[Dict[str, float]] = None
    alert_thresholds: Optional[Dict[str, Any]] = None
    anomaly_settings: Optional[Dict[str, Any]] = None
    simulator_defaults: Optional[Dict[str, Any]] = None
    app_preferences: Optional[Dict[str, Any]] = None


class FeedbackCreateInput(BaseModel):
    request_event_id: int
    feedback_type: FeedbackType
    analyst_comment: str = Field(default="", max_length=2000)
