import { describe, expect, it } from "vitest";
import { createAppConfig } from "./config";

describe("PublicAppConfig", () => {
  it("defaults strictly to http_polling for Embarko compatibility (ADR-019)", () => {
    const cfg = createAppConfig({});
    expect(cfg.realtimeTransport).toBe("http_polling");
    expect(cfg.apiBaseUrl).toBe("https://netphantom-api.embarko.app");
  });

  it("allows explicit websocket opt-in for local development only", () => {
    const cfg = createAppConfig({
      VITE_API_BASE_URL: "http://localhost:8000/",
      VITE_REALTIME_TRANSPORT: "websocket",
    });
    expect(cfg.apiBaseUrl).toBe("http://localhost:8000");
    expect(cfg.realtimeTransport).toBe("websocket");
  });

  it("contains zero secret or credential properties", () => {
    const cfg = createAppConfig({});
    const keys = Object.keys(cfg).join(",").toLowerCase();
    expect(keys).not.toMatch(/secret|password|token|api_key|gemini/);
  });
});
