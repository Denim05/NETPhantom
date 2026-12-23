/**
 * Canonical TypeScript contracts mirroring NetPhantom Backend Pydantic v2 schemas.
 */

export type DataSourceType = "REAL_AGENT" | "SIMULATED_ENGINE";
export type SessionMode = "OPERATOR" | "DEMO_SANDBOX";
export type SessionRole = "admin" | "operator" | "demo_viewer";
export type AgentStatus = "PENDING" | "ONLINE" | "DEGRADED" | "OFFLINE" | "REVOKED";
export type DeviceType = "HOST" | "ENDPOINT" | "ROUTER" | "SERVER" | "DNS_SERVICE";
export type EnvironmentScope = "split" | "real" | "simulated";
export type TimeWindow = "15m" | "1h" | "6h" | "24h" | "7d";
export type TableDensity = "comfortable" | "compact";

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    request_id?: string;
    timestamp?: string;
  };
}

export interface HealthLiveResponse {
  status: string;
  service: string;
  version: string;
  realtime_transport_mode: "http_polling" | "websocket";
  ai_mode: "gemini_configured" | "deterministic_fallback";
}

export interface SessionPermissions {
  can_access_real_agents: boolean;
  can_enroll_agents: boolean;
  can_run_simulations: boolean;
  can_use_phantom_ai: boolean;
  can_modify_settings: boolean;
  can_view_audit_logs: boolean;
}

export interface AuthSessionResponse {
  session_mode: SessionMode;
  role: SessionRole;
  user_id: string | null;
  email: string | null;
  display_name: string;
  expires_at: string;
  permissions: SessionPermissions;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RealOverviewBlock {
  source_type: "REAL_AGENT";
  status: "ONLINE" | "DEGRADED" | "OFFLINE" | "NO_ACTIVE_AGENT" | "LOCKED_IN_DEMO_SANDBOX";
  notice: string;
  online_agents: number | null;
  total_agents: number | null;
  active_incidents: number | null;
  avg_latency_ms: number | null;
  packet_loss_pct: number | null;
  jitter_ms: number | null;
  last_updated_at: string | null;
}

export interface SimulatedOverviewBlock {
  source_type: "SIMULATED_ENGINE";
  status: "RUNNING" | "PAUSED" | "NO_ACTIVE_SIMULATION";
  notice: string;
  active_sessions: number;
  virtual_nodes: number;
  active_incidents: number;
  avg_latency_ms: number | null;
  packet_loss_pct: number | null;
  jitter_ms: number | null;
  last_updated_at: string | null;
}

export interface OverviewTelemetryResponse {
  generated_at: string;
  real: RealOverviewBlock;
  simulated: SimulatedOverviewBlock;
}

export interface TelemetrySeriesPoint {
  id: number;
  source_type: DataSourceType;
  session_id: string;
  device_id: string;
  recorded_at: string;
  latency_avg_ms: number | null;
  latency_p95_ms: number | null;
  jitter_ms: number | null;
  packet_loss_pct: number | null;
  gateway_rtt_ms: number | null;
  gateway_loss_pct: number | null;
  dns_rtt_ms: number | null;
  dns_rcode: string | null;
  dns_resolver: string | null;
  internet_reachable: boolean | null;
  throughput_rx_kbps: number | null;
  throughput_tx_kbps: number | null;
  interface_errors: number | null;
  link_utilization_pct: number | null;
  connection_failures: number;
  probe_details: Record<string, unknown>;
}

export interface TelemetrySeriesResponse {
  source_type: DataSourceType;
  window: TimeWindow;
  device_id: string | null;
  agent_id: string | null;
  limit: number;
  total: number;
  generated_at: string;
  items: TelemetrySeriesPoint[];
}

export interface ProbeConfig {
  interval_seconds: number;
  ping_targets: string[];
  dns_domains: string[];
  reference_dns: string;
  probes_per_cycle: number;
}

export interface AgentEnrollRequest {
  agent_name: string;
  probe_config?: ProbeConfig;
}

export interface AgentEnrollResponse {
  agent_id: string;
  device_id: string;
  agent_name: string;
  status: AgentStatus;
  token_prefix: string;
  one_time_token: string;
  probe_config: ProbeConfig;
  warning: string;
}

export interface AgentSummaryResponse {
  agent_id: string;
  device_id: string | null;
  owner_user_id: string;
  agent_name: string;
  token_prefix: string;
  status: AgentStatus;
  agent_version: string | null;
  os_name: string | null;
  os_version: string | null;
  capabilities: Record<string, unknown>;
  packet_inspection_opted_in: boolean;
  probe_config: ProbeConfig;
  last_heartbeat_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface AgentListResponse {
  source_type: "REAL_AGENT";
  items: AgentSummaryResponse[];
  total: number;
}

export interface AgentRevokeResponse {
  agent_id: string;
  status: AgentStatus;
  revoked_at: string;
}

export interface DeviceResponse {
  id: string;
  source_type: DataSourceType;
  agent_registration_id: string | null;
  simulation_node_id: string | null;
  name: string;
  device_type: DeviceType;
  primary_ip: string | null;
  os_platform: string | null;
  status: string;
  metadata: Record<string, unknown>;
  last_seen_at: string | null;
  created_at: string;
}

export interface DeviceListResponse {
  source_type: DataSourceType;
  items: DeviceResponse[];
  total: number;
}

export interface RetentionPolicySummary {
  real_raw_metrics_days: number;
  simulated_raw_metrics_hours: number;
  incidents_and_reports_days: number;
  audit_logs_days: number;
}

export interface SystemSettingsResponse {
  app_name: string;
  version: string;
  database_status: "connected" | "degraded";
  database_engine: "postgresql";
  realtime_transport_mode: "http_polling" | "websocket";
  ai_mode: "gemini_configured" | "deterministic_fallback";
  gemini_model: string;
  gemini_timeout_seconds: number;
  demo_sandbox_enabled: boolean;
  packet_inspection_policy: string;
  read_only_network_policy: string;
  retention_policy: RetentionPolicySummary;
}

export interface UserPreferencesResponse {
  timezone: string;
  table_density: TableDensity;
  reduced_motion: boolean;
  default_sensitivity: "conservative" | "balanced" | "sensitive";
  mask_mac_addresses: boolean;
  notification_min_severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

export type UserPreferencesUpdate = Partial<UserPreferencesResponse>;

export interface AuditLogEntryResponse {
  id: number;
  actor_type: string;
  actor_id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  request_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AuditLogListResponse {
  items: AuditLogEntryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface RealtimeEventEnvelope {
  event_id: string;
  cursor: number;
  event_type: string;
  source_type: DataSourceType;
  channel: string;
  emitted_at: string;
  payload: Record<string, unknown>;
}

export interface RealtimePollResponse {
  transport: "HTTP_POLLING";
  next_cursor: number;
  suggested_poll_interval_ms: number;
  events: RealtimeEventEnvelope[];
}

// ---------------------------------------------------------------------------
// Phase 5 — PhantomSim Simulation API Contracts (Milestone 5.2 / 5.3)
// ---------------------------------------------------------------------------

export type SimNodeType = "endpoint" | "router" | "server" | "dns_service";
export type SimLinkState = "UP" | "DEGRADED" | "DOWN";
export type SimSessionStatus = "RUNNING" | "PAUSED" | "STOPPED";
export type SimControlAction = "START" | "PAUSE" | "RESUME" | "STEP" | "STOP" | "RESET";
export type SimFaultType =
  | "DNS_FAILURE"
  | "PACKET_LOSS"
  | "LATENCY_SPIKE"
  | "LINK_CONGESTION"
  | "CONNECTION_FAILURE";

export type SimHardwareProfileId =
  | "NP-3D-GW-01"
  | "NP-3D-RTR-01"
  | "NP-3D-SW-01"
  | "NP-3D-FW-01"
  | "NP-3D-RACK-01"
  | "NP-3D-SRV-01"
  | "NP-3D-AP-01"
  | "NP-3D-WS-01"
  | "NP-3D-LAP-01"
  | "NP-3D-IOT-01";

export interface SimulationNodeInput {
  node_key: string;
  label: string;
  node_type: SimNodeType;
  ip_label: string;
  pos_x?: number;
  pos_y?: number;
  base_latency_ms?: number;
  capacity_mbps?: number;
  dns_node_key?: string | null;
  target_server_keys?: string[];
  traffic_demand_mbps?: number;
  is_gateway?: boolean;
  default_rcode?: string;
  config?: Record<string, unknown>;
}

export interface SimulationLinkInput {
  link_key: string;
  source_node_key: string;
  target_node_key: string;
  bandwidth_mbps?: number;
  base_latency_ms?: number;
  base_jitter_ms?: number;
  base_packet_loss_pct?: number;
  initial_state?: SimLinkState;
}

export interface SimulationNodeResponse {
  id: string;
  device_id: string | null;
  node_key: string;
  label: string;
  node_type: SimNodeType;
  ip_label: string;
  pos_x: number;
  pos_y: number;
  base_latency_ms: number;
  capacity_mbps: number;
  hardware_profile: SimHardwareProfileId;
  dns_node_key: string | null;
  target_server_keys: string[];
  traffic_demand_mbps: number;
  is_gateway: boolean;
  default_rcode: string;
  config: Record<string, unknown>;
}

export interface SimulationLinkResponse {
  id: string;
  link_key: string;
  source_node_id: string;
  target_node_id: string;
  source_node_key: string;
  target_node_key: string;
  bandwidth_mbps: number;
  base_latency_ms: number;
  base_jitter_ms: number;
  base_packet_loss_pct: number;
  initial_state: SimLinkState;
}

export interface TopologyValidationIssue {
  code: string;
  message: string;
  entity_key: string | null;
}

export interface NetworkSummaryResponse {
  id: string;
  source_type: "SIMULATED_ENGINE";
  name: string;
  description: string;
  is_preset: boolean;
  preset_key: string | null;
  schema_version: string;
  default_seed: number;
  node_count: number;
  link_count: number;
  created_at: string;
  updated_at: string;
}

export interface NetworkListResponse {
  source_type: "SIMULATED_ENGINE";
  items: NetworkSummaryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface NetworkDetailResponse {
  id: string;
  source_type: "SIMULATED_ENGINE";
  name: string;
  description: string;
  is_preset: boolean;
  preset_key: string | null;
  schema_version: string;
  default_seed: number;
  canvas_viewport: Record<string, unknown>;
  nodes: SimulationNodeResponse[];
  links: SimulationLinkResponse[];
  warnings: TopologyValidationIssue[];
  created_at: string;
  updated_at: string;
}

export interface NetworkCreateRequest {
  name: string;
  description?: string;
  default_seed?: number;
  canvas_viewport?: Record<string, unknown>;
  nodes: SimulationNodeInput[];
  links: SimulationLinkInput[];
}

export interface NetworkUpdateRequest {
  name: string;
  description?: string;
  default_seed?: number;
  canvas_viewport?: Record<string, unknown> | null;
  nodes: SimulationNodeInput[];
  links: SimulationLinkInput[];
}

export interface NetworkCloneRequest {
  name?: string | null;
}

export interface SessionCreateRequest {
  network_id: string;
  prng_seed?: number | null;
  tick_interval_ms?: number;
  speed_multiplier?: 1 | 2 | 5;
  auto_start?: boolean;
}

export interface SessionControlRequest {
  action?: SimControlAction;
  speed_multiplier?: 1 | 2 | 5;
}

export interface SessionSummaryResponse {
  session_id: string;
  network_id: string;
  source_type: "SIMULATED_ENGINE";
  status: SimSessionStatus;
  current_tick: number;
  prng_seed: number;
  tick_interval_ms: number;
  speed_multiplier: number;
  is_demo_sandbox: boolean;
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
}

export interface SessionListResponse {
  source_type: "SIMULATED_ENGINE";
  items: SessionSummaryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface TickNodeMetric {
  node_key: string;
  node_type: SimNodeType;
  source_type: "SIMULATED_ENGINE";
  recorded_at: string;
  operational_state: SimLinkState;
  latency_avg_ms: number | null;
  latency_p95_ms: number | null;
  jitter_ms: number | null;
  packet_loss_pct: number | null;
  gateway_rtt_ms: number | null;
  gateway_loss_pct: number | null;
  dns_rtt_ms: number | null;
  dns_rcode: string | null;
  dns_resolver: string | null;
  internet_reachable: boolean | null;
  throughput_rx_kbps: number | null;
  throughput_tx_kbps: number | null;
  interface_errors: number;
  link_utilization_pct: number | null;
  connection_failures: number;
  probe_details: Record<string, unknown>;
}

export interface TickLinkStatus {
  link_key: string;
  source_node_key: string;
  target_node_key: string;
  effective_state: SimLinkState;
  bandwidth_mbps: number;
  active_load_mbps: number;
  utilization_pct: number;
  effective_latency_ms: number | null;
  effective_jitter_ms: number | null;
  effective_loss_pct: number;
  queue_delay_ms: number;
}

/** Strictly ADR-012 blind observable simulation state (zero fault_id or fault_type). */
export interface SessionStateResponse {
  session_id: string;
  network_id: string;
  source_type: "SIMULATED_ENGINE";
  status: SimSessionStatus;
  current_tick: number;
  prng_seed: number;
  tick_interval_ms: number;
  speed_multiplier: number;
  auto_paused: boolean;
  ticks_advanced: number;
  active_fault_count: number;
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
  node_metrics: TickNodeMetric[];
  link_statuses: TickLinkStatus[];
}

export interface FaultInjectRequest {
  target_node_id?: string | null;
  target_link_id?: string | null;
  fault_type: SimFaultType;
  parameters: Record<string, unknown>;
}

export interface FaultInjectionReceiptResponse {
  fault_handle_id: string;
  session_id: string;
  source_type: "SIMULATED_ENGINE";
  injected_at_tick: number;
  is_active: boolean;
}

export interface FaultClearReceiptResponse {
  fault_handle_id: string;
  session_id: string;
  source_type: "SIMULATED_ENGINE";
  cleared_at_tick: number | null;
  is_active: boolean;
}

export interface ObservableTelemetryItem {
  id: number;
  source_type: "SIMULATED_ENGINE";
  session_id: string;
  device_id: string;
  node_key: string;
  tick: number | null;
  recorded_at: string;
  latency_avg_ms: number | null;
  latency_p95_ms: number | null;
  jitter_ms: number | null;
  packet_loss_pct: number | null;
  gateway_rtt_ms: number | null;
  gateway_loss_pct: number | null;
  dns_rtt_ms: number | null;
  dns_rcode: string | null;
  dns_resolver: string | null;
  internet_reachable: boolean | null;
  throughput_rx_kbps: number | null;
  throughput_tx_kbps: number | null;
  interface_errors: number | null;
  link_utilization_pct: number | null;
  connection_failures: number;
  probe_details: Record<string, unknown>;
}

export interface ObservableTelemetryListResponse {
  source_type: "SIMULATED_ENGINE";
  session_id: string;
  items: ObservableTelemetryItem[];
  total: number;
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// Phase 6 — PhantomDetect & PhantomAI Diagnostics API (`/api/v1/diagnostics/*`)
// ---------------------------------------------------------------------------

export type SeverityLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type WorkflowStatus = "OPEN" | "INVESTIGATING" | "RESOLVED" | "DISMISSED";
export type DetectorMethod = "RULE_THRESHOLD" | "ZSCORE_FALLBACK" | "ISOLATION_FOREST";
export type RootCauseCategory =
  | "DNS_RESOLUTION_FAILURE"
  | "LOCAL_GATEWAY_FAILURE"
  | "UPSTREAM_WAN_OUTAGE"
  | "LINK_CONGESTION"
  | "PACKET_LOSS_DEGRADATION"
  | "TARGET_SERVICE_FAILURE"
  | "UNDETERMINED_INSUFFICIENT_EVIDENCE";
export type AIGenerationMode = "GEMINI_GROUNDED" | "DETERMINISTIC_FALLBACK";
export type AIExplanationType =
  | "ROOT_CAUSE_SUMMARY"
  | "TROUBLESHOOTING_GUIDE"
  | "DIAGNOSTIC_REPORT";

export interface DetectRunRequest {
  session_id: string;
  enable_ml?: boolean;
  lookback_samples?: number;
}

export interface AnomalySummaryResponse {
  id: string;
  source_type: DataSourceType;
  session_id: string;
  device_id: string;
  device_label: string | null;
  incident_id: string | null;
  anomaly_type: string;
  severity: SeverityLevel;
  status: WorkflowStatus;
  detector_method: DetectorMethod;
  anomaly_score: number;
  detected_at: string;
}

export interface AnomalyDetailResponse extends AnomalySummaryResponse {
  baseline_snapshot: Record<string, unknown>;
  observed_snapshot: Record<string, unknown>;
  feature_contributions: Record<string, unknown>;
}

export interface AnomalyListResponse {
  items: AnomalySummaryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface DetectRunResponse {
  session_id: string;
  source_type: DataSourceType;
  samples_evaluated: number;
  anomalies_created: number;
  anomalies_updated: number;
  anomalies_resolved: number;
  detector_methods_used: string[];
  sklearn_available: boolean;
  elapsed_ms: number;
  anomalies: AnomalySummaryResponse[];
}

export interface AnalyzeRunRequest {
  session_id: string;
  run_detection_first?: boolean;
  enable_ml?: boolean;
  lookback_samples?: number;
}

export interface EvidenceItemResponse {
  id: string;
  incident_id: string;
  source_type: DataSourceType;
  metric_id: number | null;
  evidence_type: string;
  metric_name: string;
  observed_value: string;
  baseline_value: string | null;
  deviation_sigma: number | null;
  weight: number;
  summary_text: string;
  recorded_at: string;
}

export interface EvidenceListResponse {
  incident_id: string;
  source_type: DataSourceType;
  items: EvidenceItemResponse[];
  total: number;
}

export interface ExplanationResponse {
  id: string;
  incident_id: string;
  source_type: DataSourceType;
  generation_mode: AIGenerationMode;
  model_name: string | null;
  explanation_type: AIExplanationType;
  evidence_bundle_hash: string;
  structured_output: {
    executive_summary?: string;
    technical_explanation?: string;
    cited_evidence_ids?: string[];
    troubleshooting_steps?: string[];
    limitations_and_caveats?: string[];
    [key: string]: unknown;
  };
  markdown_body: string;
  troubleshooting_steps: string[];
  latency_ms: number;
  cached: boolean;
  fallback_reason: string | null;
  created_at: string;
}

export interface ExplanationListResponse {
  incident_id: string;
  source_type: DataSourceType;
  items: ExplanationResponse[];
  total: number;
}

export interface IncidentSummaryResponse {
  id: string;
  source_type: DataSourceType;
  session_id: string;
  primary_device_id: string | null;
  title: string;
  severity: SeverityLevel;
  status: WorkflowStatus;
  root_cause_category: RootCauseCategory;
  confidence_score: number;
  is_calibrated_probability: false;
  confidence_breakdown: {
    signal_strength?: number;
    corroborating_checks?: number;
    topology_consistency?: number;
    sample_sufficiency?: number;
    evidence_bundle_hash?: string;
    [key: string]: unknown;
  };
  evidence_count: number;
  opened_at: string;
  resolved_at: string | null;
  updated_at: string;
}

export interface IncidentDetailResponse extends IncidentSummaryResponse {
  hypotheses: Array<{
    category: RootCauseCategory;
    score: number;
    supporting_evidence_ids: string[];
    counter_evidence_notes: string[];
  }>;
  blast_radius: {
    suspected_root_entity?: string;
    suspected_root_type?: string;
    affected_node_keys?: string[];
    affected_link_ids?: string[];
    path_summary?: string[];
    topology_consistency?: number;
    [key: string]: unknown;
  };
  evidence: EvidenceItemResponse[];
  anomalies: AnomalySummaryResponse[];
  latest_explanation: ExplanationResponse | null;
}

export interface IncidentListResponse {
  items: IncidentSummaryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface AnalyzeRunResponse {
  session_id: string;
  source_type: DataSourceType;
  anomalies_evaluated: number;
  incident: IncidentDetailResponse | null;
}

export interface ChatMessageResponse {
  id: string;
  session_id: string;
  incident_id: string;
  source_type: DataSourceType;
  role: "user" | "assistant" | string;
  content: string;
  cited_evidence_ids: string[];
  generation_mode: AIGenerationMode | null;
  created_at: string;
}

export interface ChatHistoryResponse {
  incident_id: string;
  source_type: DataSourceType;
  items: ChatMessageResponse[];
  total: number;
}

export interface ChatAskResponse {
  user_message: ChatMessageResponse;
  assistant_message: ChatMessageResponse;
  fallback_reason: string | null;
}
