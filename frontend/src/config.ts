/**
 * Public, non-secret runtime configuration for NetPhantom Web SPA.
 *
 * Per Embarko static-site rules (docs/architecture/11_DEPLOYMENT_ARCHITECTURE.md),
 * production public defaults live in committed TypeScript (never secrets!),
 * while local Vite development may override via VITE_* env vars.
 *
 * Per ADR-019, production/Embarko defaults strictly to `http_polling` so the client
 * NEVER repeatedly attempts unsupported WebSocket handshakes on Embarko.
 */

export type RealtimeTransportMode = "http_polling" | "websocket";

export interface PublicAppConfig {
  readonly appName: "NetPhantom";
  readonly apiBaseUrl: string;
  readonly realtimeTransport: RealtimeTransportMode;
  readonly pollIntervalActiveMs: number;
  readonly pollIntervalIdleMs: number;
}

function resolveTransport(raw: string | undefined): RealtimeTransportMode {
  return raw === "websocket" ? "websocket" : "http_polling";
}

export function createAppConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): PublicAppConfig {
  return {
    appName: "NetPhantom",
    apiBaseUrl: (env.VITE_API_BASE_URL || "https://netphantom-api.embarko.app").replace(/\/+$/, ""),
    realtimeTransport: resolveTransport(env.VITE_REALTIME_TRANSPORT),
    pollIntervalActiveMs: 2000,
    pollIntervalIdleMs: 5000,
  };
}

export const appConfig: PublicAppConfig = createAppConfig();
