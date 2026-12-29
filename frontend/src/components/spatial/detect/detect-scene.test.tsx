import * as React from "react";
import * as THREE from "three";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AnomalySummaryResponse,
  DeviceResponse,
  NetworkDetailResponse,
  TelemetrySeriesResponse,
} from "@/lib/types";
import { SpatialContextManager } from "@/components/spatial/SpatialContextManager";
import {
  SpatialEnvironmentShell,
  resetWebGLProbeCacheForTests,
} from "@/components/spatial/SpatialEnvironmentShell";
import { HardwareGeometryPool } from "@/components/spatial/hardware-geometry-pool";
import { DETECT_SEVERITY_RADII, getDetectResponsiveLimits, type DetectCameraPresetId, type DetectSelection } from "./detect-presets";
import { buildDetectChamberViewModel } from "./detect-view-model";
import { computeDetectChamberLayout } from "./detect-layout";
import { releaseDetectDirectionalLightShadows } from "./detect-resource-lifecycle";
import {
  createDetectChamberMaterials,
  createDetectHorizonRingsBundle,
  createDetectRibbonGeometryBundle,
  updateRibbonBufferInPlace,
} from "./DetectArchitectureMeshes";

// ============================================================================
// Faithful R3F / Drei Test Harness (captures Canvas props, OrbitControls props,
// onCreated lifecycle, demand invalidate(), useFrame callbacks & Three objects)
// ============================================================================

interface MockCanvasCapture {
  frameloop?: string;
  shadows?: boolean;
  dpr?: [number, number];
  ariaHidden?: string;
  onPointerMissed?: () => void;
  orbitControlsProps?: Record<string, unknown>;
  environmentFrames?: number;
  invalidateSpy: ReturnType<typeof vi.fn>;
  setAnimationLoopSpy: ReturnType<typeof vi.fn>;
  glDisposeSpy: ReturnType<typeof vi.fn>;
  forceContextLossSpy: ReturnType<typeof vi.fn>;
  contextLost: boolean;
  failContextLoss: boolean;
  throwOnCreate: boolean;
  camera: THREE.PerspectiveCamera;
  controlsTarget: THREE.Vector3;
  controlsUpdateSpy: ReturnType<typeof vi.fn>;
  scene: THREE.Scene;
  gl: {
    dispose: () => void;
    forceContextLoss: () => void;
    getContext: () => { isContextLost: () => boolean };
    setAnimationLoop: (cb: unknown) => void;
    shadowMap: { enabled: boolean };
    info: {
      memory: { geometries: number; textures: number };
      render: { calls: number; triangles: number; frame: number };
    };
    domElement: HTMLDivElement;
  };
  frameCallbacks: Array<(state: { clock: { getElapsedTime: () => number } }, delta: number) => void>;
}

const r3fHarness: { current: MockCanvasCapture } = {
  current: createFreshHarness(),
};

function createFreshHarness(): MockCanvasCapture {
  const domElement = document.createElement("div");
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 70);
  const scene = new THREE.Scene();
  const invalidateSpy = vi.fn();
  const setAnimationLoopSpy = vi.fn();
  const glDisposeSpy = vi.fn();
  const controlsUpdateSpy = vi.fn();
  const controlsTarget = new THREE.Vector3();

  const capture: MockCanvasCapture = {
    invalidateSpy,
    setAnimationLoopSpy,
    glDisposeSpy,
    forceContextLossSpy: vi.fn(),
    contextLost: false,
    failContextLoss: false,
    throwOnCreate: false,
    camera,
    controlsTarget,
    controlsUpdateSpy,
    scene,
    frameCallbacks: [],
    gl: {
      dispose: () => {
        glDisposeSpy();
      },
      forceContextLoss: () => {
        capture.forceContextLossSpy();
        if (!capture.failContextLoss) {
          capture.contextLost = true;
          domElement.dispatchEvent(new Event("webglcontextlost"));
        }
      },
      getContext: () => ({
        isContextLost: () => capture.contextLost,
      }),
      setAnimationLoop: (cb: unknown) => {
        setAnimationLoopSpy(cb);
      },
      shadowMap: { enabled: true },
      info: {
        memory: { geometries: 28, textures: 3 },
        render: { calls: 42, triangles: 6400, frame: 1 },
      },
      domElement,
    },
  };
  return capture;
}

vi.mock("@react-three/fiber", () => {
  return {
    Canvas: (props: Record<string, unknown>) => {
      const h = r3fHarness.current;
      if (h.throwOnCreate) {
        throw new Error("Simulated WebGLRenderer initialization failure");
      }
      h.frameloop = props.frameloop as string | undefined;
      h.shadows = props.shadows as boolean | undefined;
      h.dpr = props.dpr as [number, number] | undefined;
      h.ariaHidden = props["aria-hidden"] as string | undefined;
      h.onPointerMissed = props.onPointerMissed as (() => void) | undefined;

      const onCreated = props.onCreated as
        | ((state: { gl: MockCanvasCapture["gl"]; scene: THREE.Scene }) => void)
        | undefined;
      const createdOnceRef = React.useRef(false);

      React.useLayoutEffect(() => {
        if (!createdOnceRef.current && onCreated) {
          createdOnceRef.current = true;
          onCreated({ gl: h.gl, scene: h.scene });
        }
      }, [onCreated, h]);

      return React.createElement(
        "div",
        {
          "data-testid": "mock-r3f-canvas",
          "data-frameloop": String(props.frameloop ?? ""),
          "data-shadows": String(Boolean(props.shadows)),
          "aria-hidden": String(props["aria-hidden"] ?? ""),
          onClick: () => {
            if (typeof props.onPointerMissed === "function") {
              (props.onPointerMissed as () => void)();
            }
          },
        },
        props.children as React.ReactNode,
      );
    },
    useThree: () => {
      const h = r3fHarness.current;
      return {
        gl: h.gl,
        scene: h.scene,
        camera: h.camera,
        invalidate: h.invalidateSpy,
        size: { width: 1280, height: 720 },
      };
    },
    useFrame: (cb: (state: { clock: { getElapsedTime: () => number } }, delta: number) => void) => {
      React.useEffect(() => {
        const h = r3fHarness.current;
        h.frameCallbacks.push(cb);
        return () => {
          const idx = h.frameCallbacks.indexOf(cb);
          if (idx >= 0) h.frameCallbacks.splice(idx, 1);
        };
      }, [cb]);
    },
  };
});

vi.mock("@react-three/drei", () => {
  return {
    Environment: (props: Record<string, unknown>) => {
      r3fHarness.current.environmentFrames = props.frames as number | undefined;
      return React.createElement("div", {
        "data-testid": "mock-drei-environment",
        "data-frames": String(props.frames ?? ""),
        "data-resolution": String(props.resolution ?? ""),
      });
    },
    Lightformer: () => null,
    OrbitControls: React.forwardRef(function MockOrbitControls(
      props: Record<string, unknown>,
      ref: React.ForwardedRef<unknown>,
    ) {
      const h = r3fHarness.current;
      h.orbitControlsProps = props;
      React.useImperativeHandle(ref, () => ({
        enabled: true,
        target: h.controlsTarget,
        update: h.controlsUpdateSpy,
      }));
      return React.createElement("div", {
        "data-testid": "mock-orbit-controls",
        "data-enable-damping": String(Boolean(props.enableDamping)),
        "data-enable-pan": String(Boolean(props.enablePan)),
      });
    }),
  };
});

// Import scene AFTER R3F/Drei mocks are registered
import AnomalySignalScene, {
  buildDetectObservableSignals,
  dispatchDetectKeyboardEvent,
  resolveDetectDeviceVisualState,
  selectHighDetailHeroDeviceKeys,
} from "./AnomalySignalScene";

// ============================================================================
// Fixtures
// ============================================================================

const UUID_SESS_REAL = "11111111-1111-4111-8111-111111111111";
const UUID_SESS_SIM = "22222222-2222-4222-8222-222222222222";
const UUID_DEV_REAL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const UUID_DEV_SIM_1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const UUID_DEV_SIM_2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const UUID_DEV_SIM_3 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const UUID_INCIDENT = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const FIXED_NOW_MS = Date.parse("2026-12-27T10:00:00Z");

function makeAnomaly(
  idx: number,
  overrides: Partial<AnomalySummaryResponse> = {},
): AnomalySummaryResponse {
  return {
    id: `99999999-9999-4999-8999-${String(idx).padStart(12, "0")}`,
    source_type: "SIMULATED_ENGINE",
    session_id: UUID_SESS_SIM,
    device_id: UUID_DEV_SIM_1,
    device_label: `sim-node-${idx}`,
    incident_id: null,
    anomaly_type: "LATENCY_ANOMALY",
    severity: "HIGH",
    status: "OPEN",
    detector_method: "ZSCORE_FALLBACK",
    anomaly_score: 0.82,
    detected_at: new Date(FIXED_NOW_MS - idx * 5000).toISOString(),
    ...overrides,
  };
}

function makeDevice(
  id: string,
  sourceType: "REAL_AGENT" | "SIMULATED_ENGINE",
  overrides: Partial<DeviceResponse> = {},
): DeviceResponse {
  return {
    id,
    source_type: sourceType,
    agent_registration_id: sourceType === "REAL_AGENT" ? "77777777-7777-4777-8777-777777777777" : null,
    simulation_node_id: sourceType === "SIMULATED_ENGINE" ? `node-${id.slice(0, 4)}` : null,
    name: sourceType === "REAL_AGENT" ? "WIN-AGENT-01" : `Sim-Router-${id.slice(0, 4)}`,
    device_type: sourceType === "REAL_AGENT" ? "HOST" : "ROUTER",
    primary_ip: sourceType === "REAL_AGENT" ? "192.168.1.10" : "10.0.0.1",
    os_platform: sourceType === "REAL_AGENT" ? "Windows" : "NetPhantomOS",
    status: "ONLINE",
    metadata: {},
    last_seen_at: "2026-12-27T09:59:50Z",
    created_at: "2026-12-27T09:00:00Z",
    ...overrides,
  };
}

function makeTelemetrySeries(
  sourceType: "REAL_AGENT" | "SIMULATED_ENGINE",
  sessionId: string,
  deviceId: string,
): TelemetrySeriesResponse {
  return {
    source_type: sourceType,
    window: "1h",
    device_id: deviceId,
    agent_id: null,
    limit: 120,
    total: 3,
    generated_at: "2026-12-27T10:00:00Z",
    items: [
      {
        id: 1,
        source_type: sourceType,
        session_id: sessionId,
        device_id: deviceId,
        recorded_at: "2026-12-27T09:56:00Z",
        latency_avg_ms: 18,
        latency_p95_ms: 24,
        jitter_ms: 1.5,
        packet_loss_pct: 0,
        gateway_rtt_ms: 2,
        gateway_loss_pct: 0,
        dns_rtt_ms: 11,
        dns_rcode: "NOERROR",
        dns_resolver: "1.1.1.1",
        internet_reachable: true,
        throughput_rx_kbps: 1200,
        throughput_tx_kbps: 600,
        interface_errors: 0,
        link_utilization_pct: 25,
        connection_failures: 0,
        probe_details: {},
      },
      {
        id: 2,
        source_type: sourceType,
        session_id: sessionId,
        device_id: deviceId,
        recorded_at: "2026-12-27T09:58:00Z",
        latency_avg_ms: 95,
        latency_p95_ms: 120,
        jitter_ms: 8.2,
        packet_loss_pct: 3.5,
        gateway_rtt_ms: 4,
        gateway_loss_pct: 0,
        dns_rtt_ms: 42,
        dns_rcode: "NOERROR",
        dns_resolver: "1.1.1.1",
        internet_reachable: true,
        throughput_rx_kbps: 900,
        throughput_tx_kbps: 450,
        interface_errors: 1,
        link_utilization_pct: 68,
        connection_failures: 1,
        probe_details: {},
      },
      {
        id: 3,
        source_type: sourceType,
        session_id: sessionId,
        device_id: deviceId,
        recorded_at: "2026-12-27T09:59:55Z",
        latency_avg_ms: 210,
        latency_p95_ms: 250,
        jitter_ms: 18.0,
        packet_loss_pct: 12.0,
        gateway_rtt_ms: 6,
        gateway_loss_pct: 2,
        dns_rtt_ms: 145,
        dns_rcode: "TIMEOUT",
        dns_resolver: "1.1.1.1",
        internet_reachable: false,
        throughput_rx_kbps: 300,
        throughput_tx_kbps: 150,
        interface_errors: 4,
        link_utilization_pct: 91,
        connection_failures: 5,
        probe_details: {},
      },
    ],
  };
}

function makeSimNetwork(): NetworkDetailResponse {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    source_type: "SIMULATED_ENGINE",
    name: "Lab Core",
    description: "Stage B test topology",
    is_preset: true,
    preset_key: "dns_outage",
    schema_version: "1.0",
    default_seed: 42,
    canvas_viewport: {},
    nodes: [
      {
        id: "n1",
        device_id: UUID_DEV_SIM_1,
        node_key: "rtr-1",
        label: "Core Router",
        node_type: "router",
        ip_label: "10.0.0.1",
        pos_x: 0,
        pos_y: 0,
        base_latency_ms: 4,
        capacity_mbps: 1000,
        hardware_profile: "NP-3D-RTR-01",
        dns_node_key: null,
        target_server_keys: [],
        traffic_demand_mbps: 20,
        is_gateway: true,
        default_rcode: "NOERROR",
        config: {},
      },
      {
        id: "n2",
        device_id: UUID_DEV_SIM_2,
        node_key: "srv-1",
        label: "DNS Server",
        node_type: "server",
        ip_label: "10.0.0.53",
        pos_x: 1,
        pos_y: 0,
        base_latency_ms: 8,
        capacity_mbps: 1000,
        hardware_profile: "NP-3D-SRV-01",
        dns_node_key: null,
        target_server_keys: [],
        traffic_demand_mbps: 15,
        is_gateway: false,
        default_rcode: "NOERROR",
        config: {},
      },
    ],
    links: [
      {
        id: "l1",
        link_key: "rtr-to-srv",
        source_node_id: "n1",
        target_node_id: "n2",
        source_node_key: "rtr-1",
        target_node_key: "srv-1",
        bandwidth_mbps: 1000,
        base_latency_ms: 3,
        base_jitter_ms: 1,
        base_packet_loss_pct: 0,
        initial_state: "UP",
      },
    ],
    warnings: [],
    created_at: "2026-12-27T09:00:00Z",
    updated_at: "2026-12-27T09:00:00Z",
  };
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
}

function setReducedMotionMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("Milestone 6.4.3 — Stage B: PhantomDetect Signal Telemetry Chamber 3D Scene", () => {
  beforeEach(() => {
    SpatialContextManager.resetForTests();
    resetWebGLProbeCacheForTests();
    r3fHarness.current = createFreshHarness();
    setViewportWidth(1440);
    setReducedMotionMedia(false);
    // Provide WebGL2 API constructor surface + controllable owned probe context for SpatialEnvironmentShell
    Object.defineProperty(window, "WebGL2RenderingContext", {
      configurable: true,
      writable: true,
      value: function MockWebGL2RenderingContext() {},
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      ((type: string) => {
        if (type === "webgl2" || type === "webgl") {
          let lost = false;
          return {
            isContextLost: () => lost,
            getExtension: (ext: string) =>
              ext === "WEBGL_lose_context"
                ? {
                    loseContext: () => {
                      lost = true;
                    },
                  }
                : null,
          } as unknown as WebGL2RenderingContext;
        }
        return null;
      }) as typeof HTMLCanvasElement.prototype.getContext,
    );
  });

  afterEach(() => {
    cleanup();
    SpatialContextManager.resetForTests();
    resetWebGLProbeCacheForTests();
    delete window.__NP_DETECT_STATS__;
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. Canonical Severity Rings & Signal-Field Ribbon Geometry / Disposal
  // =========================================================================
  describe("1. Canonical ADR-044 Severity Rings, In-Place Ribbon & Exception-Safe Disposal", () => {
    it("creates exact ADR-044 severity-ring radii (1.25u / 2.50u / 3.85u / 5.25u) and handles partial disposal failure safely", () => {
      const bundle = createDetectHorizonRingsBundle("desktop");
      const mid = (g: THREE.RingGeometry) =>
        Number(((g.parameters.innerRadius + g.parameters.outerRadius) / 2).toFixed(2));

      expect(mid(bundle.critical)).toBe(DETECT_SEVERITY_RADII.CRITICAL); // 1.25
      expect(mid(bundle.high)).toBe(DETECT_SEVERITY_RADII.HIGH); // 2.50
      expect(mid(bundle.medium)).toBe(DETECT_SEVERITY_RADII.MEDIUM); // 3.85
      expect(mid(bundle.low)).toBe(DETECT_SEVERITY_RADII.LOW); // 5.25

      // Simulate partial failure on `high` ring; verify siblings still dispose and retry never double-disposes
      let failOnce = true;
      const critSpy = vi.spyOn(bundle.critical, "dispose");
      const highSpy = vi.spyOn(bundle.high, "dispose").mockImplementation(() => {
        if (failOnce) {
          failOnce = false;
          throw new Error("simulated ring dispose error");
        }
      });
      const medSpy = vi.spyOn(bundle.medium, "dispose");
      const lowSpy = vi.spyOn(bundle.low, "dispose");

      expect(() => bundle.dispose()).toThrow(/partial disposal failure/);
      expect(critSpy).toHaveBeenCalledTimes(1);
      expect(highSpy).toHaveBeenCalledTimes(1);
      expect(medSpy).toHaveBeenCalledTimes(1);
      expect(lowSpy).toHaveBeenCalledTimes(1);

      // Retry succeeds and disposes ONLY `high` without repeating succeeded siblings
      expect(() => bundle.dispose()).not.toThrow();
      expect(highSpy).toHaveBeenCalledTimes(2);
      expect(critSpy).toHaveBeenCalledTimes(1);
      expect(medSpy).toHaveBeenCalledTimes(1);
      expect(lowSpy).toHaveBeenCalledTimes(1);
    });

    it("updates Signal-Field Waveform Ribbon strictly in-place, never fabricates waves when unmeasured, and handles partial disposal", () => {
      const ribbon = createDetectRibbonGeometryBundle("desktop");
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [makeAnomaly(1)],
        simulatedTelemetrySeries: makeTelemetrySeries("SIMULATED_ENGINE", UUID_SESS_SIM, UUID_DEV_SIM_1),
      });
      const layout = computeDetectChamberLayout(vm);

      // Unmeasured Real series -> drawRange count strictly 0 (zero fabricated telemetry)
      expect(
        updateRibbonBufferInPlace(ribbon.realRibbon, layout.realRibbonVertices, "REAL_AGENT", ribbon.maxSegments),
      ).toBe(0);
      expect(ribbon.realRibbon.drawRange.count).toBe(0);

      // Genuine Simulated series (3 points -> 2 quads -> 12 triangle indices) updated in-place
      const posAttrBefore = ribbon.simRibbon.getAttribute("position");
      expect(
        updateRibbonBufferInPlace(ribbon.simRibbon, layout.simulatedRibbonVertices, "SIMULATED_ENGINE", ribbon.maxSegments),
      ).toBe(3);
      expect(ribbon.simRibbon.getAttribute("position")).toBe(posAttrBefore); // same BufferAttribute reference
      expect(ribbon.simRibbon.drawRange.count).toBe(12);

      // Exception-safe material pool partial disposal retry
      const mats = createDetectChamberMaterials();
      let failMatOnce = true;
      const floorSpy = vi.spyOn(mats.floorDeck, "dispose").mockImplementation(() => {
        if (failMatOnce) {
          failMatOnce = false;
          throw new Error("material dispose failure");
        }
      });
      const meridianSpy = vi.spyOn(mats.meridianMetal, "dispose");

      expect(() => mats.dispose()).toThrow(/DetectChamberMaterials partial disposal failure/);
      expect(floorSpy).toHaveBeenCalledTimes(1);
      expect(meridianSpy).toHaveBeenCalledTimes(1);

      expect(() => mats.dispose()).not.toThrow();
      expect(floorSpy).toHaveBeenCalledTimes(2);
      expect(meridianSpy).toHaveBeenCalledTimes(1);

      ribbon.dispose();
    });
  });

  // =========================================================================
  // 2. Scene Initialization, SpatialEnvironmentShell & Global WebGL Ownership
  // =========================================================================
  describe("2. SpatialEnvironmentShell Integration, Teardown & Global WebGL Ownership", () => {
    it("initializes inside SpatialEnvironmentShell, registers renderer + __NP_DETECT_STATS__, and cleanly confirms teardown on unmount", async () => {
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [
          makeAnomaly(1, {
            source_type: "REAL_AGENT",
            session_id: UUID_SESS_REAL,
            device_id: UUID_DEV_REAL,
            severity: "CRITICAL",
            detector_method: "RULE_THRESHOLD",
          }),
          makeAnomaly(2, {
            source_type: "SIMULATED_ENGINE",
            session_id: UUID_SESS_SIM,
            device_id: UUID_DEV_SIM_1,
            severity: "HIGH",
            incident_id: UUID_INCIDENT,
          }),
          makeAnomaly(3, {
            source_type: "SIMULATED_ENGINE",
            session_id: UUID_SESS_SIM,
            device_id: UUID_DEV_SIM_2,
            severity: "MEDIUM",
            status: "RESOLVED",
            incident_id: UUID_INCIDENT,
          }),
        ],
        realDevices: [makeDevice(UUID_DEV_REAL, "REAL_AGENT")],
        simulatedDevices: [
          makeDevice(UUID_DEV_SIM_1, "SIMULATED_ENGINE"),
          makeDevice(UUID_DEV_SIM_2, "SIMULATED_ENGINE"),
        ],
        realTelemetrySeries: makeTelemetrySeries("REAL_AGENT", UUID_SESS_REAL, UUID_DEV_REAL),
        simulatedTelemetrySeries: makeTelemetrySeries("SIMULATED_ENGINE", UUID_SESS_SIM, UUID_DEV_SIM_1),
        simulatedNetwork: makeSimNetwork(),
      });

      const onSelect = vi.fn();
      const { unmount } = render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={onSelect}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      // Canvas mounted inside shell with demand frameloop, shadows enabled, and aria-hidden="true"
      expect(screen.getByTestId("mock-r3f-canvas")).toBeInTheDocument();
      expect(r3fHarness.current.frameloop).toBe("demand");
      expect(r3fHarness.current.shadows).toBe(true);
      expect(r3fHarness.current.ariaHidden).toBe("true");
      expect(r3fHarness.current.environmentFrames).toBe(1);

      // SpatialContextManager owns exactly this scene
      const snapActive = SpatialContextManager.getSnapshot();
      expect(snapActive.gateState).toBe("owned");
      expect(snapActive.lifecycleStage).toBe("renderer-registered");
      expect(snapActive.activeWebGLOwnerId).toContain("phantom-detect-chamber");

      // Read-only stats expose integer counts separately from estimated buffer bytes
      expect(typeof window.__NP_DETECT_STATS__).toBe("function");
      const stats = window.__NP_DETECT_STATS__!();
      expect(stats.resourceCounts.drawCalls).toBe(42);
      expect(stats.resourceCounts.geometries).toBe(28);
      expect(typeof stats.geometryEstimate.estimatedBytes).toBe("number");
      expect(typeof stats.textureEstimate.estimatedBytes).toBe("number");

      // Unmount triggers 7-step teardown barrier: stopRendering -> dispose -> forceContextLoss -> idle
      unmount();

      await waitFor(() => {
        expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      });
      expect(r3fHarness.current.setAnimationLoopSpy).toHaveBeenCalledWith(null);
      expect(r3fHarness.current.glDisposeSpy).toHaveBeenCalledTimes(1);
      expect(r3fHarness.current.forceContextLossSpy).toHaveBeenCalledTimes(1);
      expect(window.__NP_DETECT_STATS__).toBeUndefined();
    });

    it("enforces single active WebGL context across managed route handoff and falls back via shared Css3DSpatialFallback on failure", async () => {
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: true,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [makeAnomaly(1)],
      });

      // Route A holds global WebGL ownership without yet confirming context loss
      let routeAGranted = false;
      SpatialContextManager.requestOwnership("overview-command-chamber:route-a", {
        onGranted: () => {
          routeAGranted = true;
        },
        onBlocked: vi.fn(),
      });
      SpatialContextManager.markCanvasCreationStarted("overview-command-chamber:route-a");
      let routeALost = false;
      SpatialContextManager.registerContextHandle("overview-command-chamber:route-a", {
        gl: {
          dispose: vi.fn(),
          forceContextLoss: () => {
            routeALost = true;
          },
          getContext: () => ({ isContextLost: () => routeALost }),
        },
      });
      expect(routeAGranted).toBe(true);

      // Mount PhantomDetect shell while Route A still owns the singleton WebGL gate
      render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      // MUST NOT mount a competing Canvas while Route A owns the gate
      expect(screen.queryByTestId("mock-r3f-canvas")).not.toBeInTheDocument();
      expect(screen.getByText(/Initializing spatial context/i)).toBeInTheDocument();

      // Once Route A completes confirmed teardown, PhantomDetect automatically acquires ownership
      await act(async () => {
        const res = await SpatialContextManager.beginTeardown("overview-command-chamber:route-a", "unmount");
        expect(res.released).toBe(true);
      });

      await waitFor(() => {
        expect(screen.getByTestId("mock-r3f-canvas")).toBeInTheDocument();
      });
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toContain("phantom-detect-chamber");
    });

    it("activates shared Css3DSpatialFallback when WebGL is unsupported or renderer initialization throws (ErrorBoundary fail-closed)", async () => {
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [],
      });

      // Case 1: WebGL unsupported -> shared Css3DSpatialFallback without touching Canvas
      const { unmount } = render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          webglSupportedOverride={false}
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );
      expect(screen.getByTestId("css3d-spatial-fallback")).toHaveAttribute(
        "data-fallback-reason",
        "webgl-unsupported",
      );
      expect(screen.queryByTestId("mock-r3f-canvas")).not.toBeInTheDocument();
      unmount();

      // Case 2: Renderer init throws -> ErrorBoundary triggers fail-closed teardown -> shared fallback
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      r3fHarness.current.throwOnCreate = true;
      render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          teardownTimeoutMs={60}
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      await waitFor(() => {
        expect(screen.getByTestId("css3d-spatial-fallback")).toBeInTheDocument();
      });
      consoleErrorSpy.mockRestore();
    });
  });

  // =========================================================================
  // 3. Camera Presets, Keyboard Guards, Reduced Motion & Anomaly Selection
  // =========================================================================
  describe("3. Camera Presets, Keyboard Guards, Reduced Motion & Selection", () => {
    it("handles 1-4 presets, R active-preset reset, anomaly cycling, Escape dismiss, and suppresses shortcuts in inputs/modals/duplicates", () => {
      const a1 = makeAnomaly(1, { severity: "CRITICAL" });
      const a2 = makeAnomaly(2, { severity: "HIGH" });
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [a1, a2],
      });

      const onCameraPresetChange = vi.fn();
      const onCameraReset = vi.fn();
      const onSelect = vi.fn();
      const onToggleInspector = vi.fn();
      const onCycleDock = vi.fn();

      render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          overlay={
            <div>
              <input data-testid="search-input" aria-label="Search anomalies" />
            </div>
          }
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="critical_core"
              cameraResetNonce={0}
              selection={{
                kind: "anomaly",
                anomalyId: a1.id,
                deviceId: a1.device_id,
                source: a1.source_type,
              }}
              hoveredEntityKey={null}
              onSelect={onSelect}
              onHoverChange={vi.fn()}
              enableKeyboardShortcuts
              onCameraPresetChange={onCameraPresetChange}
              onCameraReset={onCameraReset}
              onToggleInspector={onToggleInspector}
              onCycleDock={onCycleDock}
            />
          )}
        />,
      );

      // Preset 4 -> tier_core; R -> resets active preset without switching to chamber
      fireEvent.keyDown(window, { key: "4" });
      expect(onCameraPresetChange).toHaveBeenCalledWith("tier_core");

      fireEvent.keyDown(window, { key: "r" });
      expect(onCameraReset).toHaveBeenCalledTimes(1);
      expect(onCameraPresetChange).toHaveBeenCalledTimes(1); // R did NOT overwrite preset!

      // Cycle next anomaly `]` -> selects a2
      fireEvent.keyDown(window, { key: "]" });
      expect(onSelect).toHaveBeenCalledWith({
        kind: "anomaly",
        anomalyId: a2.id,
        deviceId: a2.device_id,
        source: a2.source_type,
      });

      // Inspector `i`, Dock `d`, Escape -> dismiss
      fireEvent.keyDown(window, { key: "i" });
      expect(onToggleInspector).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(window, { key: "d" });
      expect(onCycleDock).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(window, { key: "Escape" });
      expect(onSelect).toHaveBeenCalledWith({ kind: "none" });

      // Input focus suppression
      const input = screen.getByTestId("search-input");
      fireEvent.keyDown(input, { key: "2" });
      expect(onCameraPresetChange).toHaveBeenCalledTimes(1);

      // Modal dialog suppression + duplicate event prevention
      const modal = document.createElement("div");
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      document.body.appendChild(modal);
      try {
        const blockedInModal = dispatchDetectKeyboardEvent(new KeyboardEvent("keydown", { key: "1" }), {
          activePreset: "chamber",
          selectedAnomalyId: null,
          anomalyIdsInOrder: [a1.id],
          isMobileViewport: false,
          lastHandledEventId: null,
        });
        expect(blockedInModal.action).toEqual({ kind: "suppressed", reason: "modal_focus" });
      } finally {
        modal.remove();
      }

      const ev = new KeyboardEvent("keydown", { key: "1" });
      const first = dispatchDetectKeyboardEvent(ev, {
        activePreset: "chamber",
        selectedAnomalyId: null,
        anomalyIdsInOrder: [],
        isMobileViewport: false,
        lastHandledEventId: null,
      });
      expect(first.action).toEqual({ kind: "select_preset", preset: "chamber" });
      const duplicate = dispatchDetectKeyboardEvent(ev, {
        activePreset: "chamber",
        selectedAnomalyId: null,
        anomalyIdsInOrder: [],
        isMobileViewport: false,
        lastHandledEventId: first.eventId,
      });
      expect(duplicate.action).toEqual({ kind: "suppressed", reason: "duplicate_event" });
    });

    it("keeps WebGL mounted under prefers-reduced-motion, snaps camera immediately, and disables OrbitControls damping", () => {
      setReducedMotionMedia(true);
      const a1 = makeAnomaly(1, { severity: "CRITICAL" });
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [a1],
      });

      const { rerender } = render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      // ADR-038: Reduced motion keeps WebGL active (never CSS fallback)
      const shellEl = screen.getByTestId("spatial-environment-shell");
      expect(shellEl).toHaveAttribute("data-render-mode", "webgl");
      expect(shellEl).toHaveAttribute("data-reduced-motion", "true");
      expect(screen.getByTestId("mock-orbit-controls")).toHaveAttribute("data-enable-damping", "false");

      // Switching to CAM-04 snaps camera position & target immediately in 1 step
      rerender(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="tier_core"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      expect(r3fHarness.current.camera.position.toArray()).toEqual([0, 3.2, -1.2]);
      expect(r3fHarness.current.controlsTarget.toArray()).toEqual([0, 1, -5.4]);
      expect(r3fHarness.current.controlsUpdateSpy).toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 4. Mobile LOD, Bottom Sheet Pausing, Bounded Pools & Shared Resource Safety
  // =========================================================================
  describe("4. Mobile LOD, Bounded Budgets, View-Model Honesty & Zero Accidental Shared Disposal", () => {
    it("enforces Mobile LOD (shadows=false, enablePan=false, 0 high-detail heroes, <=12 spatial cap) and pauses WebGL when mobile sheet expands", async () => {
      setViewportWidth(390);

      const thirtyAnomalies = Array.from({ length: 30 }, (_, i) =>
        makeAnomaly(i + 1, {
          severity: i < 6 ? "CRITICAL" : "HIGH",
          device_id: i % 2 === 0 ? UUID_DEV_SIM_1 : UUID_DEV_SIM_2,
        }),
      );
      const vm = buildDetectChamberViewModel({
        viewportTier: "mobile",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: thirtyAnomalies,
        simulatedDevices: [
          makeDevice(UUID_DEV_SIM_1, "SIMULATED_ENGINE"),
          makeDevice(UUID_DEV_SIM_2, "SIMULATED_ENGINE"),
          makeDevice(UUID_DEV_SIM_3, "SIMULATED_ENGINE"),
        ],
      });

      // Full 30 anomalies preserved outside mobile 12-item spatial cap; 0 high-detail heroes on mobile
      expect(vm.allNormalizedAnomalies).toHaveLength(30);
      expect(vm.spatialAnomalies).toHaveLength(12);
      expect(
        selectHighDetailHeroDeviceKeys(
          vm.simulatedHemisphere.devices,
          UUID_DEV_SIM_1,
          getDetectResponsiveLimits("mobile").maxHighDetailHeroes,
        ).size,
      ).toBe(0);
      expect(
        selectHighDetailHeroDeviceKeys(
          vm.simulatedHemisphere.devices,
          UUID_DEV_SIM_1,
          getDetectResponsiveLimits("desktop").maxHighDetailHeroes,
        ).size,
      ).toBe(2);

      // Observable DiagnosticSignalOverlay signals strictly bounded (<=3 mobile, <=6 desktop)
      const mobileLayout = computeDetectChamberLayout(vm, "SIMULATED_ENGINE");
      const mobileSignals = buildDetectObservableSignals(
        vm,
        mobileLayout,
        getDetectResponsiveLimits("mobile"),
        null,
      );
      expect(mobileSignals).toHaveLength(3);

      // Honest hardware visual state mapping (unknown != ONLINE; anomaly != REVOKED)
      expect(
        resolveDetectDeviceVisualState({
          ...vm.simulatedHemisphere.devices[0],
          deviceStatus: "UNKNOWN",
          openAnomalyCount: 0,
          highestSeverity: "HEALTHY",
        }),
      ).toBe("NO_ACTIVE_AGENT");
      expect(
        resolveDetectDeviceVisualState({
          ...vm.simulatedHemisphere.devices[0],
          deviceStatus: "ONLINE",
          openAnomalyCount: 2,
          highestSeverity: "CRITICAL",
        }),
      ).toBe("DEGRADED");

      render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          mobileSheet={{
            title: "Signal Forensics",
            defaultSnap: "half",
            content: <div>Accessible mobile anomaly list</div>,
          }}
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      expect(screen.getByTestId("mock-r3f-canvas")).toHaveAttribute("data-shadows", "false");
      expect(screen.getByTestId("mock-r3f-canvas")).toHaveAttribute("data-frameloop", "demand");
      expect(screen.getByTestId("mock-orbit-controls")).toHaveAttribute("data-enable-pan", "false");

      // Expanding mobile SpatialBottomSheet pauses WebGL (frameloop="never") & isolates modal
      const expandBtn = screen.getByRole("button", { name: /expand/i });
      fireEvent.click(expandBtn);

      await waitFor(() => {
        expect(screen.getByTestId("mock-r3f-canvas")).toHaveAttribute("data-frameloop", "never");
      });
    });

    it("NEVER disposes persistent materials, HardwareGeometryPool, or pillar/needle geometries during live Desktop -> Mobile LOD swaps", async () => {
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [makeAnomaly(1, { severity: "CRITICAL" })],
        simulatedDevices: [makeDevice(UUID_DEV_SIM_1, "SIMULATED_ENGINE")],
      });

      const matDisposeSpy = vi.spyOn(THREE.Material.prototype, "dispose");
      const poolDisposeSpy = vi.spyOn(HardwareGeometryPool.prototype, "dispose");
      const disposedCylinderRadii: number[] = [];
      const origCylDispose = THREE.CylinderGeometry.prototype.dispose;
      const cylDisposeSpy = vi
        .spyOn(THREE.CylinderGeometry.prototype, "dispose")
        .mockImplementation(function (this: THREE.CylinderGeometry) {
          disposedCylinderRadii.push(Number(this.parameters.radiusTop.toFixed(3)));
          return origCylDispose.call(this);
        });
      const disposedRingMidRadii: number[] = [];
      const origRingDispose = THREE.RingGeometry.prototype.dispose;
      const ringDisposeSpy = vi
        .spyOn(THREE.RingGeometry.prototype, "dispose")
        .mockImplementation(function (this: THREE.RingGeometry) {
          disposedRingMidRadii.push(
            Number(((this.parameters.innerRadius + this.parameters.outerRadius) / 2).toFixed(2)),
          );
          return origRingDispose.call(this);
        });

      const { unmount } = render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      expect(screen.getByTestId("spatial-environment-shell")).toHaveAttribute("data-lod-tier", "desktop");
      matDisposeSpy.mockClear();
      poolDisposeSpy.mockClear();
      cylDisposeSpy.mockClear();
      ringDisposeSpy.mockClear();
      disposedCylinderRadii.length = 0;
      disposedRingMidRadii.length = 0;

      // Trigger live Desktop -> Mobile resize without unmounting scene
      await act(async () => {
        setViewportWidth(390);
        window.dispatchEvent(new Event("resize"));
      });

      await waitFor(() => {
        expect(screen.getByTestId("spatial-environment-shell")).toHaveAttribute("data-lod-tier", "mobile");
      });

      // Persistent materials, HardwareGeometryPool, and scene pillar (0.11) / needle (0.016) geometries MUST NOT be disposed!
      expect(matDisposeSpy).toHaveBeenCalledTimes(0);
      expect(poolDisposeSpy).toHaveBeenCalledTimes(0);
      expect(disposedCylinderRadii).not.toContain(0.11);
      expect(disposedCylinderRadii).not.toContain(0.016);

      // Replaced desktop responsive rings (1.25 / 2.50 / 3.85 / 5.25 + deviceRim 0.59) disposed cleanly once
      expect(disposedRingMidRadii).toContain(1.25);
      expect(disposedRingMidRadii).toContain(2.5);
      expect(disposedRingMidRadii).toContain(3.85);
      expect(disposedRingMidRadii).toContain(5.25);
      expect(disposedRingMidRadii).toContain(0.59);

      // Verify directional-light shadow target release helper releases map & mapPass cleanly
      const mapDispose = vi.fn();
      const mapPassDispose = vi.fn();
      const shadowLight = {
        castShadow: true,
        shadow: {
          map: { dispose: mapDispose },
          mapPass: { dispose: mapPassDispose },
          needsUpdate: true,
          mapSize: { set: vi.fn() },
        },
      };
      const releaseRes = releaseDetectDirectionalLightShadows(shadowLight, { enableShadows: false });
      expect(releaseRes.releasedAny).toBe(true);
      expect(releaseRes.errors).toHaveLength(0);
      expect(mapDispose).toHaveBeenCalledTimes(1);
      expect(mapPassDispose).toHaveBeenCalledTimes(1);
      expect(shadowLight.castShadow).toBe(false);
      expect(shadowLight.shadow.map).toBeNull();
      expect(shadowLight.shadow.mapPass).toBeNull();

      // Final unmount disposes persistent materials, HardwareGeometryPool, and pillar/needle geometries cleanly
      unmount();
      await waitFor(() => {
        expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      });
      expect(matDisposeSpy.mock.calls.length).toBeGreaterThan(0);
      expect(poolDisposeSpy).toHaveBeenCalledTimes(1);
      expect(disposedCylinderRadii).toContain(0.11);
      expect(disposedCylinderRadii).toContain(0.016);
    });

    it("supports controlled cameraPreset + selection updates cleanly across CAM-01..CAM-05 without errors", () => {
      const a1 = makeAnomaly(1, {
        source_type: "REAL_AGENT",
        session_id: UUID_SESS_REAL,
        device_id: UUID_DEV_REAL,
        severity: "CRITICAL",
        incident_id: UUID_INCIDENT,
      });
      const a2 = makeAnomaly(2, {
        source_type: "REAL_AGENT",
        session_id: UUID_SESS_REAL,
        device_id: UUID_DEV_REAL,
        severity: "HIGH",
        incident_id: UUID_INCIDENT,
      });
      const vm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: false,
        sourceFilter: "ALL",
        anomalies: [a1, a2],
        realDevices: [makeDevice(UUID_DEV_REAL, "REAL_AGENT")],
      });

      const presets: DetectCameraPresetId[] = [
        "chamber",
        "critical_core",
        "signal_ribbon",
        "tier_core",
        "entity_focus",
      ];
      const selection: DetectSelection = {
        kind: "anomaly",
        anomalyId: a1.id,
        deviceId: a1.device_id,
        source: a1.source_type,
      };

      const { rerender } = render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={vm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={vi.fn()}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      for (const preset of presets) {
        rerender(
          <SpatialEnvironmentShell
            environmentId="phantom-detect-chamber"
            environmentTitle="PhantomDetect Signal Telemetry Chamber"
            renderScene={(shell) => (
              <AnomalySignalScene
                shell={shell}
                viewModel={vm}
                cameraPreset={preset}
                cameraResetNonce={1}
                selection={preset === "entity_focus" ? selection : { kind: "none" }}
                hoveredEntityKey={null}
                onSelect={vi.fn()}
                onHoverChange={vi.fn()}
              />
            )}
          />,
        );
      }

      // Demand renderer invalidated on visual transitions; no unhandled errors
      expect(r3fHarness.current.invalidateSpy.mock.calls.length).toBeGreaterThanOrEqual(presets.length);
    });

    it("enforces Demo Sandbox barrier & zero REAL_AGENT waves/devices, gates mobile Tier Monument to CAM-04, and clears selection on pointer miss", () => {
      // 1. Demo Sandbox with zero telemetry -> barrier shown, zero Real wave/devices, zero Sim fake wave
      const demoVm = buildDetectChamberViewModel({
        viewportTier: "desktop",
        isDemoSandbox: true,
        sourceFilter: "SIMULATED_ENGINE",
        anomalies: [
          makeAnomaly(1, { source_type: "REAL_AGENT", session_id: UUID_SESS_REAL, device_id: UUID_DEV_REAL }),
          makeAnomaly(2, { source_type: "SIMULATED_ENGINE", session_id: UUID_SESS_SIM, device_id: UUID_DEV_SIM_1 }),
        ],
        realDevices: [makeDevice(UUID_DEV_REAL, "REAL_AGENT")],
        simulatedDevices: [makeDevice(UUID_DEV_SIM_1, "SIMULATED_ENGINE")],
      });
      const onSelect = vi.fn();

      const { container, rerender } = render(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={demoVm}
              cameraPreset="chamber"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={onSelect}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );

      expect(container.querySelector('[name="np-detect-demo-sandbox-barrier"]')).not.toBeNull();
      expect(container.querySelector(`[name="np-detect-device-${UUID_DEV_REAL}"]`)).toBeNull();
      expect(container.querySelector(`[name="np-detect-device-${UUID_DEV_SIM_1}"]`)).not.toBeNull();
      expect(container.querySelector('[name="np-detect-ribbon-wave-real"]')).toBeNull();
      expect(container.querySelector('[name="np-detect-ribbon-wave-sim"]')).toBeNull();
      expect(container.querySelector('[name="np-detect-tier-monument"]')).not.toBeNull();

      // Pointer miss clears active selection
      fireEvent.click(screen.getByTestId("mock-r3f-canvas"));
      expect(onSelect).toHaveBeenCalledWith({ kind: "none" });

      // 2. Mobile LOD gates North 3-Tier Monument to CAM-04 (`tier_core`) only
      setViewportWidth(390);
      fireEvent(window, new Event("resize"));
      expect(container.querySelector('[name="np-detect-tier-monument"]')).toBeNull();

      rerender(
        <SpatialEnvironmentShell
          environmentId="phantom-detect-chamber"
          environmentTitle="PhantomDetect Signal Telemetry Chamber"
          renderScene={(shell) => (
            <AnomalySignalScene
              shell={shell}
              viewModel={demoVm}
              cameraPreset="tier_core"
              cameraResetNonce={0}
              selection={{ kind: "none" }}
              hoveredEntityKey={null}
              onSelect={onSelect}
              onHoverChange={vi.fn()}
            />
          )}
        />,
      );
      expect(container.querySelector('[name="np-detect-tier-monument"]')).not.toBeNull();
    });
  });
});
