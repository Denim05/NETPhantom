import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  HARDWARE_ASSET_LIST,
  HARDWARE_ASSET_REGISTRY,
  resolveAssetForDeviceType,
} from "./hardware-registry";
import { LIGHTING_PRESETS, resolveLedSignal } from "./materials";
import { HardwareSchematicFallback } from "./HardwareSchematicFallback";
import {
  DeviceIdentityPlate,
  DiagnosticRail,
  FloatingDataPanel,
  GlassInspector,
  HardwareCameraControls,
  HardwareStage,
  SpatialDivider,
  SpatialPanel,
  SpatialToolbar,
  TechnicalAnnotation,
  TelemetryOverlay,
} from "./primitives";

describe("NetPhantom Spatial Design System & 10-Asset Hardware Library", () => {
  it("registers all 10 cohesive hardware models with complete licensing & device-type mapping", () => {
    expect(HARDWARE_ASSET_LIST).toHaveLength(10);
    for (const asset of HARDWARE_ASSET_LIST) {
      expect(asset.id).toMatch(/^NP-3D-/);
      expect(asset.license).toContain("MIT");
      expect(LIGHTING_PRESETS[asset.defaultLighting]).toBeDefined();
    }
    expect(resolveAssetForDeviceType("ROUTER")).toBe("NP-3D-RTR-01");
    expect(resolveAssetForDeviceType("SERVER")).toBe("NP-3D-SRV-01");
    expect(resolveAssetForDeviceType("DNS_SERVICE")).toBe("NP-3D-FW-01");
    expect(resolveAssetForDeviceType("HOST")).toBe("NP-3D-WS-01");
    expect(resolveAssetForDeviceType("ENDPOINT")).toBe("NP-3D-LAP-01");
  });

  it("renders tailored accessible static hardware schematics for every one of the 10 assets", () => {
    for (const asset of HARDWARE_ASSET_LIST) {
      const { unmount } = render(
        <HardwareSchematicFallback assetId={asset.id} status="ONLINE" label={asset.name} />,
      );
      expect(screen.getByRole("img")).toHaveAttribute(
        "aria-label",
        expect.stringContaining(asset.modelCode),
      );
      unmount();
    }
  });

  it("never pulses LEDs when OFFLINE, PENDING, REVOKED, or NO_ACTIVE_AGENT", () => {
    expect(resolveLedSignal("ONLINE").pulse).toBe(true);
    expect(resolveLedSignal("OFFLINE").pulse).toBe(false);
    expect(resolveLedSignal("PENDING").pulse).toBe(false);
    expect(resolveLedSignal("REVOKED").pulse).toBe(false);
    expect(resolveLedSignal("NO_ACTIVE_AGENT").pulse).toBe(false);
  });

  it("renders all reusable spatial composition primitives with accessible semantics", () => {
    render(
      <div className="space-y-4">
        <SpatialToolbar
          left={<TechnicalAnnotation tag="SRC" value="REAL_AGENT" />}
          right={<span data-testid="toolbar-right">Controls</span>}
        />
        <HardwareStage
          header={
            <DeviceIdentityPlate
              modelCode="NP-1U-GW"
              name="DevLaptop-Win11"
              osLabel="Windows 11"
              runtimeVersion="Agent v0.4.0-m4.4"
              status="ONLINE"
            />
          }
          overlayLeft={
            <FloatingDataPanel title="Host State">
              <span>Read-Only</span>
            </FloatingDataPanel>
          }
          footer={
            <HardwareCameraControls
              presets={[
                { id: "overview", code: "CAM-01", label: "Overview" },
                { id: "wan", code: "CAM-02", label: "WAN" },
              ]}
              value="overview"
              onChange={() => {}}
            />
          }
        >
          <div>Stage Viewport</div>
        </HardwareStage>
        <DiagnosticRail
          stages={[
            {
              code: "HOP-01",
              title: "Local Gateway",
              status: "ONLINE",
              statusLabel: "Reachable",
              primaryMetric: "2.0 ms",
              secondaryMetric: "Loss 0.0%",
            },
          ]}
        />
        <SpatialPanel provenance="real">
          <SpatialDivider />
          <GlassInspector title="Host Resource Telemetry">
            <TelemetryOverlay label="Host CPU" value="28.1%" sublabel="Windows 11" />
          </GlassInspector>
        </SpatialPanel>
      </div>,
    );

    expect(screen.getByText("DevLaptop-Win11")).toBeInTheDocument();
    expect(screen.getByText("HOP-01")).toBeInTheDocument();
    expect(screen.getByText("Host Resource Telemetry")).toBeInTheDocument();
    expect(screen.getByText("28.1%")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Overview/i })).toHaveAttribute("aria-pressed", "true");
    expect(HARDWARE_ASSET_REGISTRY["NP-3D-GW-01"].modelCode).toBe("NP-1U-GW");
  });
});
