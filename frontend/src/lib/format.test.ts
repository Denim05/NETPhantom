import { describe, expect, it } from "vitest";
import {
  formatConfidencePct,
  formatLatencyMs,
  formatPacketLossPct,
  formatShortId,
  maskMacAddress,
} from "./format";

describe("Data presentation formatters (Phase 2 Section 11)", () => {
  it("renders absent measurements honestly as em-dash rather than zero", () => {
    expect(formatLatencyMs(null)).toBe("—");
    expect(formatLatencyMs(undefined)).toBe("—");
    expect(formatPacketLossPct(null)).toBe("—");
    expect(formatConfidencePct(null)).toBe("—");
  });

  it("formats latency, packet loss, and confidence with exact units", () => {
    expect(formatLatencyMs(18.44)).toBe("18.4 ms");
    expect(formatPacketLossPct(0)).toBe("0.0%");
    expect(formatPacketLossPct(12.34)).toBe("12.3%");
    expect(formatConfidencePct(0.91)).toBe("91%");
    expect(formatConfidencePct(88)).toBe("88%");
  });

  it("masks hardware MAC addresses cleanly per SEC-011", () => {
    expect(maskMacAddress("A4:5E:60:11:22:33", true)).toBe("A4:5E:60:**:**:**");
    expect(maskMacAddress("A4:5E:60:11:22:33", false)).toBe("A4:5E:60:11:22:33");
    expect(maskMacAddress(null)).toBe("Unavailable");
  });

  it("truncates long identifiers cleanly", () => {
    expect(formatShortId("2c8d3e41-5f2a-49c1-9a10-1234567890ab")).toBe("2c8d3e41…");
    expect(formatShortId(null)).toBe("—");
  });
});
