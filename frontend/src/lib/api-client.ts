import { appConfig } from "@/config";
import type {
  AgentEnrollRequest,
  AgentEnrollResponse,
  AgentListResponse,
  AgentRevokeResponse,
  AgentSummaryResponse,
  AIExplanationType,
  AnalyzeRunRequest,
  AnalyzeRunResponse,
  AnomalyDetailResponse,
  AnomalyListResponse,
  ApiErrorPayload,
  AuditLogListResponse,
  AuthSessionResponse,
  ChatAskResponse,
  ChatHistoryResponse,
  DataSourceType,
  DetectRunRequest,
  DetectRunResponse,
  DetectorMethod,
  DeviceListResponse,
  DeviceResponse,
  EvidenceListResponse,
  ExplanationListResponse,
  ExplanationResponse,
  FaultClearReceiptResponse,
  FaultInjectRequest,
  FaultInjectionReceiptResponse,
  HealthLiveResponse,
  IncidentDetailResponse,
  IncidentListResponse,
  LoginRequest,
  NetworkCloneRequest,
  NetworkCreateRequest,
  NetworkDetailResponse,
  NetworkListResponse,
  NetworkUpdateRequest,
  ObservableTelemetryListResponse,
  OverviewTelemetryResponse,
  ProbeConfig,
  RealtimePollResponse,
  RootCauseCategory,
  SessionControlRequest,
  SessionCreateRequest,
  SessionListResponse,
  SessionStateResponse,
  SeverityLevel,
  SystemSettingsResponse,
  TelemetrySeriesResponse,
  TimeWindow,
  UserPreferencesResponse,
  UserPreferencesUpdate,
  WorkflowStatus,
} from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: Record<string, unknown>;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = "ApiError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<T> {
  const url = `${appConfig.apiBaseUrl}${path}`;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      credentials: "include",
      signal: controller.signal,
    });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === "AbortError";
    throw new ApiError({
      status: 0,
      code: timedOut ? "REQUEST_TIMEOUT" : "NETWORK_UNREACHABLE",
      message: timedOut
        ? `Request to NetPhantom API timed out after ${Math.round(timeoutMs / 1000)}s.`
        : `Unable to reach NetPhantom API at ${appConfig.apiBaseUrl}. Verify the backend server is running.`,
    });
  } finally {
    window.clearTimeout(timerId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }

  if (!response.ok) {
    let parsed: ApiErrorPayload | null = null;
    try {
      parsed = (await response.json()) as ApiErrorPayload;
    } catch {
      parsed = null;
    }
    throw new ApiError({
      status: response.status,
      code: parsed?.error?.code ?? `HTTP_${response.status}`,
      message: parsed?.error?.message ?? response.statusText ?? "Request failed.",
      requestId: parsed?.error?.request_id ?? response.headers.get("X-Request-ID") ?? undefined,
      details: parsed?.error?.details,
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const api = {
  healthLive: () => apiRequest<HealthLiveResponse>("/health/live"),

  login: (payload: LoginRequest) =>
    apiRequest<AuthSessionResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  startDemoSession: () =>
    apiRequest<AuthSessionResponse>("/api/v1/auth/demo-session", {
      method: "POST",
    }),

  logout: () =>
    apiRequest<{ status: "logged_out" }>("/api/v1/auth/logout", {
      method: "POST",
    }),

  getMe: () => apiRequest<AuthSessionResponse>("/api/v1/auth/me"),

  getOverview: () => apiRequest<OverviewTelemetryResponse>("/api/v1/telemetry/overview"),

  getTelemetrySeries: (
    params: {
      source_type: DataSourceType;
      window?: TimeWindow;
      device_id?: string;
      agent_id?: string;
      limit?: number;
    },
    signal?: AbortSignal,
  ) => {
    const qs = new URLSearchParams({
      source_type: params.source_type,
      window: params.window ?? "1h",
      limit: String(params.limit ?? 120),
    });
    if (params.device_id) qs.set("device_id", params.device_id);
    if (params.agent_id) qs.set("agent_id", params.agent_id);
    return apiRequest<TelemetrySeriesResponse>(`/api/v1/telemetry/series?${qs.toString()}`, {
      signal,
    });
  },

  listAgents: () => apiRequest<AgentListResponse>("/api/v1/agents"),

  enrollAgent: (payload: AgentEnrollRequest) =>
    apiRequest<AgentEnrollResponse>("/api/v1/agents/enroll", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  revokeAgent: (agentId: string) =>
    apiRequest<AgentRevokeResponse>(`/api/v1/agents/${encodeURIComponent(agentId)}/revoke`, {
      method: "POST",
    }),

  updateAgentConfig: (agentId: string, probe_config: ProbeConfig) =>
    apiRequest<AgentSummaryResponse>(`/api/v1/agents/${encodeURIComponent(agentId)}/config`, {
      method: "PATCH",
      body: JSON.stringify({ probe_config }),
    }),

  listDevices: (params: {
    source_type: DataSourceType;
    status?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams({ source_type: params.source_type });
    if (params.status && params.status !== "ALL") qs.set("status", params.status);
    if (params.search && params.search.trim()) qs.set("search", params.search.trim());
    return apiRequest<DeviceListResponse>(`/api/v1/devices?${qs.toString()}`);
  },

  getDevice: (deviceId: string) =>
    apiRequest<DeviceResponse>(`/api/v1/devices/${encodeURIComponent(deviceId)}`),

  getSystemSettings: () => apiRequest<SystemSettingsResponse>("/api/v1/settings/system"),

  getPreferences: () => apiRequest<UserPreferencesResponse>("/api/v1/settings/preferences"),

  updatePreferences: (payload: UserPreferencesUpdate) =>
    apiRequest<UserPreferencesResponse>("/api/v1/settings/preferences", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  listAuditLogs: (params: { action?: string; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.action?.trim()) qs.set("action", params.action.trim());
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<AuditLogListResponse>(`/api/v1/audit-logs${suffix}`);
  },

  pollRealtime: (params: { channels: string[]; afterCursor: number; limit?: number }) => {
    const qs = new URLSearchParams({
      channels: params.channels.join(","),
      after_cursor: String(params.afterCursor),
      limit: String(params.limit ?? 50),
    });
    return apiRequest<RealtimePollResponse>(`/api/v1/realtime/poll?${qs.toString()}`);
  },

  // -------------------------------------------------------------------------
  // Phase 5 — PhantomSim REST API (`/api/v1/simulations/*`)
  // -------------------------------------------------------------------------

  listSimNetworks: (params: { limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<NetworkListResponse>(`/api/v1/simulations/networks${suffix}`);
  },

  getSimNetwork: (networkId: string) =>
    apiRequest<NetworkDetailResponse>(
      `/api/v1/simulations/networks/${encodeURIComponent(networkId)}`,
    ),

  createSimNetwork: (payload: NetworkCreateRequest) =>
    apiRequest<NetworkDetailResponse>("/api/v1/simulations/networks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateSimNetwork: (networkId: string, payload: NetworkUpdateRequest) =>
    apiRequest<NetworkDetailResponse>(
      `/api/v1/simulations/networks/${encodeURIComponent(networkId)}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      },
    ),

  deleteSimNetwork: (networkId: string) =>
    apiRequest<void>(`/api/v1/simulations/networks/${encodeURIComponent(networkId)}`, {
      method: "DELETE",
    }),

  cloneSimNetwork: (networkId: string, payload: NetworkCloneRequest = {}) =>
    apiRequest<NetworkDetailResponse>(
      `/api/v1/simulations/networks/${encodeURIComponent(networkId)}/clone`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  listSimSessions: (params: { limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<SessionListResponse>(`/api/v1/simulations/sessions${suffix}`);
  },

  createSimSession: (payload: SessionCreateRequest) =>
    apiRequest<SessionStateResponse>("/api/v1/simulations/sessions", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getSimSessionState: (sessionId: string) =>
    apiRequest<SessionStateResponse>(
      `/api/v1/simulations/sessions/${encodeURIComponent(sessionId)}`,
    ),

  getSimSessionTelemetry: (
    sessionId: string,
    params: { device_id?: string; limit?: number; offset?: number } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.device_id) qs.set("device_id", params.device_id);
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<ObservableTelemetryListResponse>(
      `/api/v1/simulations/sessions/${encodeURIComponent(sessionId)}/telemetry${suffix}`,
    );
  },

  controlSimSession: (sessionId: string, payload: SessionControlRequest) =>
    apiRequest<SessionStateResponse>(
      `/api/v1/simulations/sessions/${encodeURIComponent(sessionId)}/control`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  injectSimFault: (sessionId: string, payload: FaultInjectRequest) =>
    apiRequest<FaultInjectionReceiptResponse>(
      `/api/v1/simulations/sessions/${encodeURIComponent(sessionId)}/faults`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  clearSimFault: (sessionId: string, faultHandleId: string) =>
    apiRequest<FaultClearReceiptResponse>(
      `/api/v1/simulations/sessions/${encodeURIComponent(sessionId)}/faults/${encodeURIComponent(faultHandleId)}`,
      {
        method: "DELETE",
      },
    ),

  // -------------------------------------------------------------------------
  // Phase 6 — PhantomDetect & PhantomAI Diagnostics API (`/api/v1/diagnostics/*`)
  // -------------------------------------------------------------------------

  runDetection: (payload: DetectRunRequest) =>
    apiRequest<DetectRunResponse>("/api/v1/diagnostics/detect", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listAnomalies: (
    params: {
      source_type?: DataSourceType;
      session_id?: string;
      device_id?: string;
      severity?: SeverityLevel;
      status?: WorkflowStatus;
      detector_method?: DetectorMethod;
      limit?: number;
      offset?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.source_type) qs.set("source_type", params.source_type);
    if (params.session_id) qs.set("session_id", params.session_id);
    if (params.device_id) qs.set("device_id", params.device_id);
    if (params.severity) qs.set("severity", params.severity);
    if (params.status) qs.set("status", params.status);
    if (params.detector_method) qs.set("detector_method", params.detector_method);
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<AnomalyListResponse>(`/api/v1/diagnostics/anomalies${suffix}`);
  },

  getAnomalyDetail: (anomalyId: string) =>
    apiRequest<AnomalyDetailResponse>(
      `/api/v1/diagnostics/anomalies/${encodeURIComponent(anomalyId)}`,
    ),

  runAnalysis: (payload: AnalyzeRunRequest) =>
    apiRequest<AnalyzeRunResponse>("/api/v1/diagnostics/analyze", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listIncidents: (
    params: {
      source_type?: DataSourceType;
      session_id?: string;
      severity?: SeverityLevel;
      status?: WorkflowStatus;
      root_cause_category?: RootCauseCategory;
      search?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.source_type) qs.set("source_type", params.source_type);
    if (params.session_id) qs.set("session_id", params.session_id);
    if (params.severity) qs.set("severity", params.severity);
    if (params.status) qs.set("status", params.status);
    if (params.root_cause_category) qs.set("root_cause_category", params.root_cause_category);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<IncidentListResponse>(`/api/v1/diagnostics/incidents${suffix}`);
  },

  getIncidentDetail: (incidentId: string) =>
    apiRequest<IncidentDetailResponse>(
      `/api/v1/diagnostics/incidents/${encodeURIComponent(incidentId)}`,
    ),

  listIncidentEvidence: (incidentId: string) =>
    apiRequest<EvidenceListResponse>(
      `/api/v1/diagnostics/incidents/${encodeURIComponent(incidentId)}/evidence`,
    ),

  updateIncidentStatus: (incidentId: string, status: WorkflowStatus) =>
    apiRequest<IncidentDetailResponse>(
      `/api/v1/diagnostics/incidents/${encodeURIComponent(incidentId)}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      },
    ),

  explainIncident: (
    incidentId: string,
    payload: { explanation_type?: AIExplanationType; force_refresh?: boolean } = {},
  ) =>
    apiRequest<ExplanationResponse>(
      `/api/v1/diagnostics/incidents/${encodeURIComponent(incidentId)}/explain`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  listIncidentExplanations: (incidentId: string) =>
    apiRequest<ExplanationListResponse>(
      `/api/v1/diagnostics/incidents/${encodeURIComponent(incidentId)}/explanations`,
    ),

  getIncidentChat: (incidentId: string) =>
    apiRequest<ChatHistoryResponse>(
      `/api/v1/diagnostics/incidents/${encodeURIComponent(incidentId)}/chat`,
    ),

  askIncidentChat: (incidentId: string, question: string) =>
    apiRequest<ChatAskResponse>(
      `/api/v1/diagnostics/incidents/${encodeURIComponent(incidentId)}/chat`,
      {
        method: "POST",
        body: JSON.stringify({ question }),
      },
    ),
};
