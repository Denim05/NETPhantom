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
