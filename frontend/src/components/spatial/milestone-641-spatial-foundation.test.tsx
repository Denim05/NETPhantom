import * as React from "react";
import * as THREE from "three";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import {
  SpatialContextManager,
  TEARDOWN_CONFIRMATION_TIMEOUT_MS,
  type ManagedWebGLRendererLike,
} from "./SpatialContextManager";
import {
  SpatialEnvironmentShell,
  detectWebGLCapability,
  resetWebGLProbeCacheForTests,
} from "./SpatialEnvironmentShell";
import { Css3DSpatialFallback } from "./Css3DSpatialFallback";
import { SpatialBottomSheet } from "./SpatialBottomSheet";
import {
  disposeObject3DResources,
  estimateGeometryBufferBytes,
  estimateTextureAndTargetBytes,
} from "./gpu-metrics";
import {
  HARDWARE_ASSET_LIST,
  HARDWARE_ASSET_REGISTRY,
} from "./hardware-registry";
import { HardwareSchematicFallback } from "./HardwareSchematicFallback";
import { assertBlindDiagnosticSignal } from "./DiagnosticSignalOverlay";
import { HardwareCameraControls } from "./primitives";
import { findNavItem } from "@/components/layout/navigation";
import { NETPHANTOM_ICON_REGISTRY } from "@/components/icons/netphantom-icons";

function createMockRenderer(opts?: {
  loseSync?: boolean;
  neverLose?: boolean;
  throwOnDispose?: boolean;
}): {
  gl: ManagedWebGLRendererLike;
  canvas: EventTarget;
  disposeSpy: ReturnType<typeof vi.fn>;
  forceLossSpy: ReturnType<typeof vi.fn>;
  setLost: (lost: boolean) => void;
} {
  let lost = false;
  const canvas = new EventTarget();
  const disposeSpy = vi.fn(() => {
    if (opts?.throwOnDispose) {
      throw new Error("Simulated renderer dispose failure");
    }
  });
  const forceLossSpy = vi.fn(() => {
    if (opts?.neverLose) return;
    if (opts?.loseSync !== false) {
      lost = true;
      canvas.dispatchEvent(new Event("webglcontextlost"));
    }
  });

  const gl: ManagedWebGLRendererLike = {
    dispose: disposeSpy,
    forceContextLoss: forceLossSpy,
    getContext: () => ({ isContextLost: () => lost }),
    domElement: canvas,
  };

  return {
    gl,
    canvas,
    disposeSpy,
    forceLossSpy,
    setLost: (v: boolean) => {
      lost = v;
    },
  };
}

function mockMatchMedia(reducedMotion: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reducedMotion : false,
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

describe("Milestone 6.4.1 — Spatial Foundation & Shared Environment Shell", () => {
  beforeEach(() => {
    SpatialContextManager.resetForTests();
    resetWebGLProbeCacheForTests();
    mockMatchMedia(false);
    Object.defineProperty(window, "innerWidth", { writable: true, value: 1440 });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("1. SpatialContextManager — Global Single-WebGL-Context & 7-Step Teardown Barrier", () => {
    it("enforces exclusive global ownership and blocks concurrent second owner until confirmed context loss", async () => {
      const aGranted = vi.fn();
      const bGranted = vi.fn();
      const bBlocked = vi.fn();

      SpatialContextManager.requestOwnership("route-a", {
        onGranted: aGranted,
        onBlocked: vi.fn(),
      });
      expect(aGranted).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-a");

      const mockA = createMockRenderer({ loseSync: false });
      const stopSpy = vi.fn();
      const disposeResSpy = vi.fn();
      SpatialContextManager.registerContextHandle("route-a", {
        gl: mockA.gl,
        stopRendering: stopSpy,
        disposeResources: disposeResSpy,
      });

      // Route B requests ownership while A still holds the context
      SpatialContextManager.requestOwnership("route-b", {
        onGranted: bGranted,
        onBlocked: bBlocked,
      });
      expect(bGranted).not.toHaveBeenCalled();
      expect(SpatialContextManager.getSnapshot().waitingCount).toBe(1);

      // Begin teardown on A; isContextLost() is still false until event fires
      const teardownPromise = SpatialContextManager.beginTeardown("route-a", "unmount", 500);
      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(disposeResSpy).toHaveBeenCalledTimes(1);
      expect(mockA.disposeSpy).toHaveBeenCalledTimes(1);
      expect(mockA.forceLossSpy).toHaveBeenCalledTimes(1);
      // Gate MUST still be locked before isContextLost() === true
      expect(bGranted).not.toHaveBeenCalled();
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-a");

      // Now browser confirms context loss
      mockA.setLost(true);
      mockA.canvas.dispatchEvent(new Event("webglcontextlost"));

      const result = await teardownPromise;
      expect(result.released).toBe(true);
      expect(result.confirmedBy).toBe("event-and-isContextLost");
      expect(bGranted).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-b");
    });

    it("handles rapid A -> B -> C route transitions cleanly without double-mounting B", async () => {
      const aGranted = vi.fn();
      const bGranted = vi.fn();
      const cGranted = vi.fn();

      SpatialContextManager.requestOwnership("route-a", {
        onGranted: aGranted,
        onBlocked: vi.fn(),
      });
      const mockA = createMockRenderer({ loseSync: false });
      SpatialContextManager.registerContextHandle("route-a", { gl: mockA.gl });

      const { mountToken: bToken } = SpatialContextManager.requestOwnership("route-b", {
        onGranted: bGranted,
        onBlocked: vi.fn(),
      });
      // Route B unmounts before A finishes tearing down
      SpatialContextManager.cancelWaiter("route-b", bToken);

      SpatialContextManager.requestOwnership("route-c", {
        onGranted: cGranted,
        onBlocked: vi.fn(),
      });

      const teardownPromise = SpatialContextManager.beginTeardown("route-a", "unmount", 500);
      mockA.setLost(true);
      mockA.canvas.dispatchEvent(new Event("webglcontextlost"));
      await teardownPromise;

      expect(bGranted).not.toHaveBeenCalled();
      expect(cGranted).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-c");
    });

    it("fails closed on 500 ms confirmation timeout without silently clearing activeWebGLOwnerId", async () => {
      vi.useFakeTimers();
      expect(TEARDOWN_CONFIRMATION_TIMEOUT_MS).toBe(500);

      SpatialContextManager.requestOwnership("route-stuck", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      const stuckMock = createMockRenderer({ neverLose: true });
      SpatialContextManager.registerContextHandle("route-stuck", { gl: stuckMock.gl });

      const waiterBlocked = vi.fn();
      SpatialContextManager.requestOwnership("route-next", {
        onGranted: vi.fn(),
        onBlocked: waiterBlocked,
      });

      const teardownPromise = SpatialContextManager.beginTeardown("route-stuck", "unmount");
      await vi.advanceTimersByTimeAsync(520);
      const res = await teardownPromise;

      expect(res.released).toBe(false);
      expect(res.confirmedBy).toBe("timeout");
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      // Active owner MUST remain preserved (fail-closed)
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-stuck");
      expect(waiterBlocked).toHaveBeenCalledWith("release-failed");

      // Safe manual retry unlocks ONLY once orphaned context confirms lost
      stuckMock.setLost(true);
      const unlocked = await SpatialContextManager.attemptManualRecoveryRelease(500);
      expect(unlocked).toBe(true);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();
    });

    it("P0-01: detectWebGLCapability performs strictly non-allocating check with zero getContext() calls", () => {
      const createElementSpy = vi.spyOn(document, "createElement");
      const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext");

      const originalWebGL2 = (window as unknown as Record<string, unknown>).WebGL2RenderingContext;
      const originalWebGL = (window as unknown as Record<string, unknown>).WebGLRenderingContext;
      try {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext = function MockWebGL2() {};
        expect(detectWebGLCapability()).toBe(true);
        expect(createElementSpy).not.toHaveBeenCalledWith("canvas");
        expect(getContextSpy).not.toHaveBeenCalled();

        (window as unknown as Record<string, unknown>).WebGL2RenderingContext = undefined;
        (window as unknown as Record<string, unknown>).WebGLRenderingContext = undefined;
        expect(detectWebGLCapability()).toBe(false);
        expect(createElementSpy).not.toHaveBeenCalledWith("canvas");
        expect(getContextSpy).not.toHaveBeenCalled();
      } finally {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext = originalWebGL2;
        (window as unknown as Record<string, unknown>).WebGLRenderingContext = originalWebGL;
      }
    });

    it("P0-02 (1): unmount before Canvas creation begins releases cleanly as never-mounted-canvas", async () => {
      SpatialContextManager.requestOwnership("route-pre-canvas", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      expect(SpatialContextManager.getSnapshot().lifecycleStage).toBe("ownership-granted");

      const res = await SpatialContextManager.beginTeardown("route-pre-canvas", "unmount", 500);
      expect(res.released).toBe(true);
      expect(res.confirmedBy).toBe("never-mounted-canvas");
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();
    });

    it("P0-02 (2): unmount during pending renderer initialization fails closed after 500 ms without proof", async () => {
      vi.useFakeTimers();

      SpatialContextManager.requestOwnership("route-init", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      expect(SpatialContextManager.markCanvasCreationStarted("route-init")).toBe(true);
      expect(SpatialContextManager.getSnapshot().lifecycleStage).toBe("canvas-creating");

      const waiterBlocked = vi.fn();
      SpatialContextManager.requestOwnership("route-waiter", {
        onGranted: vi.fn(),
        onBlocked: waiterBlocked,
      });

      const teardownPromise = SpatialContextManager.beginTeardown("route-init", "unmount", 500);
      expect(SpatialContextManager.getSnapshot().lifecycleStage).toBe("teardown-started");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-init");

      await vi.advanceTimersByTimeAsync(520);
      const res = await teardownPromise;

      expect(res.released).toBe(false);
      expect(res.confirmedBy).toBe("pending-canvas-timeout");
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-init");
      expect(waiterBlocked).toHaveBeenCalledWith("release-failed");
    });

    it("P0-02 (3 & 4): late onCreated callback after cancellation & rapid A -> B -> C during initialization", async () => {
      const bGranted = vi.fn();
      const cGranted = vi.fn();

      SpatialContextManager.requestOwnership("route-a", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      SpatialContextManager.markCanvasCreationStarted("route-a");

      // Rapid B mounts & cancels while A is still initializing
      const { mountToken: bToken } = SpatialContextManager.requestOwnership("route-b", {
        onGranted: bGranted,
        onBlocked: vi.fn(),
      });
      SpatialContextManager.cancelWaiter("route-b", bToken);

      // Route C queues behind A
      SpatialContextManager.requestOwnership("route-c", {
        onGranted: cGranted,
        onBlocked: vi.fn(),
      });

      // A begins teardown while Canvas creation is still pending
      const teardownPromise = SpatialContextManager.beginTeardown("route-a", "unmount", 500);
      expect(cGranted).not.toHaveBeenCalled();

      // Late onCreated arrives for A -> manager immediately disposes & confirms context loss
      const lateMock = createMockRenderer({ loseSync: true });
      const registered = SpatialContextManager.registerContextHandle("route-a", { gl: lateMock.gl });
      expect(registered).toBe(false);

      const res = await teardownPromise;
      expect(res.released).toBe(true);
      expect(lateMock.disposeSpy).toHaveBeenCalledTimes(1);
      expect(lateMock.forceLossSpy).toHaveBeenCalledTimes(1);
      expect(bGranted).not.toHaveBeenCalled();
      expect(cGranted).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-c");

      // Stray late callback from non-owner is defensively destroyed
      const strayMock = createMockRenderer({ loseSync: true });
      expect(SpatialContextManager.registerContextHandle("route-b", { gl: strayMock.gl })).toBe(false);
      expect(strayMock.disposeSpy).toHaveBeenCalledTimes(1);
      expect(strayMock.forceLossSpy).toHaveBeenCalledTimes(1);
    });

    it("P0-02 (5): failed renderer initialization with explicit no-context proof releases gate cleanly", async () => {
      SpatialContextManager.requestOwnership("route-fail-init", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      SpatialContextManager.markCanvasCreationStarted("route-fail-init");

      const teardownPromise = SpatialContextManager.beginTeardown("route-fail-init", "error-boundary", 500);
      expect(SpatialContextManager.confirmNoContextAllocated("route-fail-init")).toBe(true);

      const res = await teardownPromise;
      expect(res.released).toBe(true);
      expect(res.confirmedBy).toBe("no-context-allocated-proof");
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
    });

    it("P0 (concurrent safety — failed confirmation): immediately revokes Route B rendering on stale callback, blocks Route C, and fails closed after 500 ms", async () => {
      vi.useFakeTimers();
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const activeMock = createMockRenderer({ loseSync: true });
      const activeStopSpy = vi.fn();
      render(
        <SpatialEnvironmentShell
          environmentId="route-b"
          environmentTitle="Active Route B"
          webglSupportedOverride={true}
          renderScene={({ registerRenderer }) => {
            registerRenderer({ gl: activeMock.gl, stopRendering: activeStopSpy });
            return <div data-testid="active-route-b-3d">Route B 3D</div>;
          }}
        />,
      );
      expect(screen.getByTestId("active-route-b-3d")).toBeInTheDocument();
      expect(SpatialContextManager.getSnapshot().gateState).toBe("owned");
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(true);

      // Stale renderer from prior owner "route-a" arrives during Route B's active rendering
      const stuckStale = createMockRenderer({ neverLose: true });
      act(() => {
        expect(SpatialContextManager.registerContextHandle("route-a", { gl: stuckStale.gl })).toBe(
          false,
        );
      });

      // IMMEDIATELY (before 500 ms and before release-failed):
      //  - Route B's stopRendering was called synchronously
      //  - Gate is "stale-cleanup-pending" and renderingPermitted === false
      //  - Route B's 3D scene is already unmounted
      expect(activeStopSpy).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("stale-cleanup-pending");
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(false);
      expect(screen.queryByTestId("active-route-b-3d")).not.toBeInTheDocument();

      // Route C cannot acquire ownership while stale cleanup is pending
      const cGranted = vi.fn();
      const cBlocked = vi.fn();
      SpatialContextManager.requestOwnership("route-c", {
        onGranted: cGranted,
        onBlocked: cBlocked,
      });
      expect(cGranted).not.toHaveBeenCalled();
      expect(SpatialContextManager.getSnapshot().waitingCount).toBe(1);

      const pendingCleanup = SpatialContextManager.getPendingStaleCleanupPromise();
      expect(pendingCleanup).not.toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(520);
        await pendingCleanup;
      });

      // After 500 ms timeout: gate is "release-failed", all WebGL rendering disabled, CSS 3D fallback shown
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(false);
      expect(cGranted).not.toHaveBeenCalled();
      expect(cBlocked).toHaveBeenCalledWith("release-failed");
      expect(screen.getByTestId("css3d-spatial-fallback")).toHaveAttribute(
        "data-fallback-reason",
        "release-failed",
      );

      // Manual recovery MUST NOT bypass unconfirmed context loss
      const failedRetry = SpatialContextManager.attemptManualRecoveryRelease(500);
      await vi.advanceTimersByTimeAsync(520);
      expect(await failedRetry).toBe(false);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");

      // Unlocks ONLY once the stale context confirms isContextLost() === true
      stuckStale.setLost(true);
      const unlocked = await SpatialContextManager.attemptManualRecoveryRelease(500);
      expect(unlocked).toBe(true);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
    });

    it("P0 (Test A — stopRendering throws): revokes rendering first, attempts remaining cleanup, fails closed, and blocks every waiting route", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const activeMock = createMockRenderer({ loseSync: false });
      const activeDisposeResSpy = vi.fn();
      const activeStopSpy = vi.fn(() => {
        throw new Error("renderer stop callback failed");
      });

      let routeBOwnerId: string | null = null;
      render(
        <SpatialEnvironmentShell
          environmentId="route-b-stop-throws"
          environmentTitle="Active Route B"
          webglSupportedOverride={true}
          renderScene={({ ownerId, registerRenderer }) => {
            routeBOwnerId = ownerId;
            registerRenderer({
              gl: activeMock.gl,
              stopRendering: activeStopSpy,
              disposeResources: activeDisposeResSpy,
            });
            return <div data-testid="active-route-b-stop-throws-3d">Route B 3D</div>;
          }}
        />,
      );

      expect(screen.getByTestId("active-route-b-stop-throws-3d")).toBeInTheDocument();
      expect(routeBOwnerId).toMatch(/^route-b-stop-throws:/);
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(true);

      const staleMock = createMockRenderer({ neverLose: true });
      act(() => {
        expect(
          SpatialContextManager.registerContextHandle("previous-route", { gl: staleMock.gl }),
        ).toBe(false);
      });

      // Permission revoked before stopRendering throws, AND remaining cleanup steps STILL executed!
      expect(activeStopSpy).toHaveBeenCalledTimes(1);
      expect(activeDisposeResSpy).toHaveBeenCalledTimes(1);
      expect(activeMock.disposeSpy).toHaveBeenCalledTimes(1);
      expect(activeMock.forceLossSpy).toHaveBeenCalledTimes(1);

      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(false);
      expect(screen.queryByTestId("active-route-b-stop-throws-3d")).not.toBeInTheDocument();
      expect(screen.getByTestId("css3d-spatial-fallback")).toHaveAttribute(
        "data-fallback-reason",
        "release-failed",
      );

      const cGranted = vi.fn();
      const cBlocked = vi.fn();
      SpatialContextManager.requestOwnership("route-c-after-stop-throws", {
        onGranted: cGranted,
        onBlocked: cBlocked,
      });
      expect(cGranted).not.toHaveBeenCalled();
      expect(cBlocked).toHaveBeenCalledWith("release-failed");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe(routeBOwnerId);

      // Manual recovery must still confirm both handles; the stale context is not lost.
      expect(await SpatialContextManager.attemptManualRecoveryRelease(10)).toBe(false);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
    });

    it("P0 (Tests B & D — retryable manual recovery after stopRendering throws): retries disposal & forceContextLoss, stays locked until confirmed, then unlocks for Route C without Route B resuming", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      // Active renderer whose stopRendering ALWAYS throws and whose gl.dispose fails once then succeeds
      let failDisposeOnce = true;
      let activeLost = false;
      const activeCanvas = new EventTarget();
      const activeDisposeSpy = vi.fn(() => {
        if (failDisposeOnce) {
          failDisposeOnce = false;
          throw new Error("transient gl.dispose failure");
        }
      });
      const activeForceLossSpy = vi.fn();
      const activeGl: ManagedWebGLRendererLike = {
        dispose: activeDisposeSpy,
        forceContextLoss: activeForceLossSpy,
        getContext: () => ({ isContextLost: () => activeLost }),
        domElement: activeCanvas,
      };
      const activeStopSpy = vi.fn(() => {
        throw new Error("persistent stopRendering failure");
      });

      render(
        <SpatialEnvironmentShell
          environmentId="route-b-retry"
          environmentTitle="Active Route B"
          webglSupportedOverride={true}
          renderScene={({ registerRenderer }) => {
            registerRenderer({ gl: activeGl, stopRendering: activeStopSpy });
            return <div data-testid="route-b-retry-3d">Route B 3D</div>;
          }}
        />,
      );
      expect(screen.getByTestId("route-b-retry-3d")).toBeInTheDocument();

      const staleMock = createMockRenderer({ neverLose: true });
      act(() => {
        SpatialContextManager.registerContextHandle("route-a-stale", { gl: staleMock.gl });
      });

      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(activeStopSpy).toHaveBeenCalledTimes(1);
      expect(activeDisposeSpy).toHaveBeenCalledTimes(1);
      expect(activeForceLossSpy).toHaveBeenCalledTimes(1);

      // Test B: Stale handle is confirmed lost, but active handle is STILL unconfirmed;
      // manual recovery runs -> stopRendering throws again, gl.dispose retries & succeeds,
      // forceContextLoss is retried, yet gate stays locked because activeLost is still false!
      staleMock.setLost(true);
      expect(await SpatialContextManager.attemptManualRecoveryRelease(20)).toBe(false);
      expect(activeStopSpy).toHaveBeenCalledTimes(2);
      expect(activeDisposeSpy).toHaveBeenCalledTimes(2); // Retried after transient failure!
      expect(activeForceLossSpy).toHaveBeenCalledTimes(2);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(false);

      // Test D: Active handle now reports isContextLost() === true -> manual recovery succeeds
      // without double-disposing the already-disposed renderer (idempotent)!
      activeLost = true;
      await act(async () => {
        expect(await SpatialContextManager.attemptManualRecoveryRelease(20)).toBe(true);
      });
      expect(activeDisposeSpy).toHaveBeenCalledTimes(2); // Idempotent — NOT called a 3rd time!
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();
      // Previous owner Route B must NEVER resume rendering
      expect(screen.queryByTestId("route-b-retry-3d")).not.toBeInTheDocument();

      // Route C now safely acquires ownership
      const cGranted = vi.fn();
      SpatialContextManager.requestOwnership("route-c-after-recovery", {
        onGranted: cGranted,
        onBlocked: vi.fn(),
      });
      expect(cGranted).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-c-after-recovery");
    });

    it("P0 (Test C — partial cleanup failures): each isolated step failure still executes later steps and never releases gate without confirmation", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const scenarios: Array<{
        name: string;
        failStep: "disposeResources" | "disposeScene" | "disposeRenderer" | "forceContextLoss";
      }> = [
        { name: "disposeResources throws", failStep: "disposeResources" },
        { name: "scene disposal throws", failStep: "disposeScene" },
        { name: "gl.dispose throws", failStep: "disposeRenderer" },
        { name: "forceContextLoss throws", failStep: "forceContextLoss" },
      ];

      for (const scenario of scenarios) {
        SpatialContextManager.resetForTests();

        const disposeResSpy = vi.fn(() => {
          if (scenario.failStep === "disposeResources") throw new Error("disposeResources boom");
        });
        const sceneTraverseSpy = vi.fn(() => {
          if (scenario.failStep === "disposeScene") throw new Error("scene traverse boom");
        });
        const fakeScene = { traverse: sceneTraverseSpy } as unknown as THREE.Object3D;
        const glDisposeSpy = vi.fn(() => {
          if (scenario.failStep === "disposeRenderer") throw new Error("gl.dispose boom");
        });
        const forceLossSpy = vi.fn(() => {
          if (scenario.failStep === "forceContextLoss") throw new Error("forceContextLoss boom");
        });

        const gl: ManagedWebGLRendererLike = {
          dispose: glDisposeSpy,
          forceContextLoss: forceLossSpy,
          getContext: () => ({ isContextLost: () => false }),
          domElement: new EventTarget(),
        };

        SpatialContextManager.requestOwnership(`route-${scenario.failStep}`, {
          onGranted: vi.fn(),
          onBlocked: vi.fn(),
        });
        SpatialContextManager.registerContextHandle(`route-${scenario.failStep}`, {
          gl,
          scene: fakeScene,
          disposeResources: disposeResSpy,
        });

        const res = await SpatialContextManager.beginTeardown(`route-${scenario.failStep}`, "unmount", 20);
        // Every single step MUST have been attempted despite the earlier throw
        expect(disposeResSpy).toHaveBeenCalledTimes(1);
        expect(sceneTraverseSpy).toHaveBeenCalledTimes(1);
        expect(glDisposeSpy).toHaveBeenCalledTimes(1);
        expect(forceLossSpy).toHaveBeenCalledTimes(1);

        // Gate MUST remain fail-closed because isContextLost() is false
        expect(res.released).toBe(false);
        expect(res.cleanupErrors?.some((e) => e.step === scenario.failStep)).toBe(true);
        expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      }
    });

    it("P0 (Test E — concurrent manual recovery): serializes simultaneous recovery calls without duplicate disposal or premature release", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const stuckMock = createMockRenderer({ neverLose: true });
      SpatialContextManager.requestOwnership("route-concurrent-recovery", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      SpatialContextManager.registerContextHandle("route-concurrent-recovery", {
        gl: stuckMock.gl,
      });

      await SpatialContextManager.beginTeardown("route-concurrent-recovery", "unmount", 20);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      const forceCallsBefore = stuckMock.forceLossSpy.mock.calls.length;

      // Launch TWO simultaneous manual recovery attempts
      const p1 = SpatialContextManager.attemptManualRecoveryRelease(80);
      const p2 = SpatialContextManager.attemptManualRecoveryRelease(80);

      // Must be serialized: forceContextLoss called only ONCE for the pair, not twice
      expect(stuckMock.forceLossSpy).toHaveBeenCalledTimes(forceCallsBefore + 1);
      // Gate still locked while unconfirmed
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");

      // Confirm context loss asynchronously while both callers await
      stuckMock.setLost(true);
      stuckMock.canvas.dispatchEvent(new Event("webglcontextlost"));

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).toBe(true);
      expect(r2).toBe(true);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();
    });

    it("P1 (Idempotent stopRendering — Tests 1, 4 & 5): successful stopRendering executes exactly once across initial teardown, repeated/concurrent manual recovery, and fail-closed ownership", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const stuckMock = createMockRenderer({ neverLose: true });
      const stopSpy = vi.fn(); // Succeeds on initial teardown

      SpatialContextManager.requestOwnership("route-idempotent-stop", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      SpatialContextManager.registerContextHandle("route-idempotent-stop", {
        gl: stuckMock.gl,
        stopRendering: stopSpy,
      });

      // Initial teardown: stopRendering succeeds, context-loss times out -> release-failed
      const res = await SpatialContextManager.beginTeardown("route-idempotent-stop", "unmount", 20);
      expect(res.released).toBe(false);
      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(stuckMock.forceLossSpy).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");

      // Test 5: Ownership remains locked despite successful stopRendering; Route C cannot acquire
      const cGranted = vi.fn();
      const cBlocked = vi.fn();
      SpatialContextManager.requestOwnership("route-c-blocked", {
        onGranted: cGranted,
        onBlocked: cBlocked,
      });
      expect(cGranted).not.toHaveBeenCalled();
      expect(cBlocked).toHaveBeenCalledWith("release-failed");

      // Test 1: Repeated manual recovery attempts do NOT re-invoke stopRendering(), while forceContextLoss IS retried
      expect(await SpatialContextManager.attemptManualRecoveryRelease(20)).toBe(false);
      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(stuckMock.forceLossSpy).toHaveBeenCalledTimes(2);

      // Test 4: Concurrent manual recovery calls are serialized and still never duplicate stopRendering()
      const p1 = SpatialContextManager.attemptManualRecoveryRelease(50);
      const p2 = SpatialContextManager.attemptManualRecoveryRelease(50);
      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(stuckMock.forceLossSpy).toHaveBeenCalledTimes(3);

      stuckMock.setLost(true);
      stuckMock.canvas.dispatchEvent(new Event("webglcontextlost"));
      expect(await Promise.all([p1, p2])).toEqual([true, true]);
      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
    });

    it("P1 (Idempotent stopRendering — Test 2): failed stopRendering remains retryable until it succeeds, then never runs again", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const stuckMock = createMockRenderer({ neverLose: true });
      let failCount = 1;
      const stopSpy = vi.fn(() => {
        if (failCount > 0) {
          failCount -= 1;
          throw new Error("transient stopRendering error");
        }
      });

      SpatialContextManager.requestOwnership("route-retry-stop", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      SpatialContextManager.registerContextHandle("route-retry-stop", {
        gl: stuckMock.gl,
        stopRendering: stopSpy,
      });

      // Attempt 1 (initial teardown): stopRendering throws, gl.dispose & forceContextLoss still run
      await SpatialContextManager.beginTeardown("route-retry-stop", "unmount", 20);
      expect(stopSpy).toHaveBeenCalledTimes(1);
      expect(stuckMock.disposeSpy).toHaveBeenCalledTimes(1);
      expect(stuckMock.forceLossSpy).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");

      // Attempt 2 (manual recovery): stopRendering retried & succeeds; context still unconfirmed
      expect(await SpatialContextManager.attemptManualRecoveryRelease(20)).toBe(false);
      expect(stopSpy).toHaveBeenCalledTimes(2);
      expect(stuckMock.forceLossSpy).toHaveBeenCalledTimes(2);

      // Attempt 3 (manual recovery): stopRendering ALREADY succeeded -> NOT called again!
      stuckMock.setLost(true);
      expect(await SpatialContextManager.attemptManualRecoveryRelease(20)).toBe(true);
      expect(stopSpy).toHaveBeenCalledTimes(2);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
    });

    it("P1 (Idempotent stopRendering — Test 3): completion tracking is strictly per-handle across active and stale handles", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const activeMock = createMockRenderer({ neverLose: true });
      const activeStopSpy = vi.fn(); // Succeeds immediately

      const staleMock = createMockRenderer({ neverLose: true });
      let staleFailsOnce = true;
      const staleStopSpy = vi.fn(() => {
        if (staleFailsOnce) {
          staleFailsOnce = false;
          throw new Error("stale stopRendering error");
        }
      });

      SpatialContextManager.requestOwnership("route-active-per-handle", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      SpatialContextManager.registerContextHandle("route-active-per-handle", {
        gl: activeMock.gl,
        stopRendering: activeStopSpy,
      });

      // Stale handle arrives: staleStopSpy throws once, activeStopSpy succeeds
      SpatialContextManager.registerContextHandle("route-stale-per-handle", {
        gl: staleMock.gl,
        stopRendering: staleStopSpy,
      });

      // Wait for stale-cleanup-pending to time out into release-failed (using short wait? no, 500ms default)
      // Use fake timers? No, just confirm via manual check after stale cleanup settles:
      const pending = SpatialContextManager.getPendingStaleCleanupPromise();
      expect(pending).not.toBeNull();
      await pending;

      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(activeStopSpy).toHaveBeenCalledTimes(1);
      expect(staleStopSpy).toHaveBeenCalledTimes(1);

      // Manual recovery retry 1: staleStopSpy retries & succeeds; activeStopSpy must NOT run again!
      staleMock.setLost(true);
      expect(await SpatialContextManager.attemptManualRecoveryRelease(20)).toBe(false);
      expect(staleStopSpy).toHaveBeenCalledTimes(2);
      expect(activeStopSpy).toHaveBeenCalledTimes(1);

      // Manual recovery retry 2: active confirms lost -> neither stopRendering runs again!
      activeMock.setLost(true);
      expect(await SpatialContextManager.attemptManualRecoveryRelease(20)).toBe(true);
      expect(staleStopSpy).toHaveBeenCalledTimes(2);
      expect(activeStopSpy).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
    });

    it("P0 (concurrent safety — successful recovery): revokes Route B immediately, blocks Route C until confirmed loss, then transfers ownership to Route C without Route B resuming", async () => {
      const activeMock = createMockRenderer({ loseSync: true });
      const activeStopSpy = vi.fn();
      render(
        <SpatialEnvironmentShell
          environmentId="route-b-recover"
          environmentTitle="Active Route B"
          webglSupportedOverride={true}
          renderScene={({ registerRenderer }) => {
            registerRenderer({ gl: activeMock.gl, stopRendering: activeStopSpy });
            return <div data-testid="active-route-b-recover-3d">Route B 3D</div>;
          }}
        />,
      );
      expect(screen.getByTestId("active-route-b-recover-3d")).toBeInTheDocument();

      // Async stale renderer arrives during Route B's active rendering
      const asyncStale = createMockRenderer({ loseSync: false });
      act(() => {
        expect(SpatialContextManager.registerContextHandle("route-a-old", { gl: asyncStale.gl })).toBe(
          false,
        );
      });

      // Route B immediately loses rendering permission
      expect(activeStopSpy).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("stale-cleanup-pending");
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(false);
      expect(screen.queryByTestId("active-route-b-recover-3d")).not.toBeInTheDocument();

      // Route C requests ownership during pending cleanup -> MUST wait
      const cGranted = vi.fn();
      SpatialContextManager.requestOwnership("route-c-next", {
        onGranted: cGranted,
        onBlocked: vi.fn(),
      });
      expect(cGranted).not.toHaveBeenCalled();

      // Stale context confirms isContextLost() === true -> Route C acquires ownership safely
      await act(async () => {
        asyncStale.setLost(true);
        asyncStale.canvas.dispatchEvent(new Event("webglcontextlost"));
        await SpatialContextManager.getPendingStaleCleanupPromise();
      });

      expect(cGranted).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-c-next");
      expect(SpatialContextManager.getSnapshot().gateState).toBe("owned");
      expect(SpatialContextManager.getSnapshot().renderingPermitted).toBe(true);
      // Previous owner Route B must NOT resume rendering accidentally
      expect(screen.queryByTestId("active-route-b-recover-3d")).not.toBeInTheDocument();
    });

    it("P0 (stale cleanup): holds new owner while async stale renderer after teardown awaits isContextLost()", async () => {
      // Simulate stale renderer arriving on an idle gate after a previous teardown
      const asyncStale = createMockRenderer({ loseSync: false });
      expect(SpatialContextManager.registerContextHandle("route-old", { gl: asyncStale.gl })).toBe(false);

      // New owner requests ownership while stale context is NOT yet confirmed lost -> MUST wait!
      const nextGranted = vi.fn();
      SpatialContextManager.requestOwnership("route-next", {
        onGranted: nextGranted,
        onBlocked: vi.fn(),
      });
      expect(nextGranted).not.toHaveBeenCalled();

      // Now stale context confirms isContextLost() === true -> next owner is granted
      asyncStale.setLost(true);
      asyncStale.canvas.dispatchEvent(new Event("webglcontextlost"));
      await SpatialContextManager.getPendingStaleCleanupPromise();

      expect(nextGranted).toHaveBeenCalledTimes(1);
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-next");
    });

    it("P0 (null context — confirmContextLost): treats getContext() === null as unconfirmed, fails closed, blocks waiters & manual recovery until actual isContextLost() === true", async () => {
      vi.useFakeTimers();
      vi.spyOn(console, "warn").mockImplementation(() => {});

      let currentCtx: { isContextLost: () => boolean } | null = null;
      const nullCtxGl: ManagedWebGLRendererLike = {
        dispose: vi.fn(),
        forceContextLoss: vi.fn(),
        getContext: () => currentCtx,
        domElement: new EventTarget(),
      };

      SpatialContextManager.requestOwnership("route-null-teardown", {
        onGranted: vi.fn(),
        onBlocked: vi.fn(),
      });
      SpatialContextManager.registerContextHandle("route-null-teardown", { gl: nullCtxGl });

      const waiterGranted = vi.fn();
      const waiterBlocked = vi.fn();
      SpatialContextManager.requestOwnership("route-waiting", {
        onGranted: waiterGranted,
        onBlocked: waiterBlocked,
      });

      const teardownPromise = SpatialContextManager.beginTeardown("route-null-teardown", "unmount", 500);
      await vi.advanceTimersByTimeAsync(520);
      const res = await teardownPromise;

      expect(res.released).toBe(false);
      expect(res.confirmedBy).toBe("timeout");
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBe("route-null-teardown");
      expect(waiterGranted).not.toHaveBeenCalled();
      expect(waiterBlocked).toHaveBeenCalledWith("release-failed");

      // Manual recovery MUST NOT unlock while getContext() still returns null
      const retryWhileNullPromise = SpatialContextManager.attemptManualRecoveryRelease(500);
      await vi.advanceTimersByTimeAsync(520);
      expect(await retryWhileNullPromise).toBe(false);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");

      // Ownership becomes available ONLY once an actual context reference reports isContextLost() === true
      currentCtx = { isContextLost: () => true };
      expect(await SpatialContextManager.attemptManualRecoveryRelease(500)).toBe(true);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();
    });

    it("P0 (null context — stale callback): treats stale renderer with getContext() === null as unconfirmed and fails closed", async () => {
      vi.useFakeTimers();
      vi.spyOn(console, "warn").mockImplementation(() => {});

      let staleCtx: { isContextLost: () => boolean } | null = null;
      const staleNullGl: ManagedWebGLRendererLike = {
        dispose: vi.fn(),
        forceContextLoss: vi.fn(),
        getContext: () => staleCtx,
        domElement: new EventTarget(),
      };

      // Stale renderer arrives on idle gate with getContext() === null
      expect(SpatialContextManager.registerContextHandle("route-stale-null", { gl: staleNullGl })).toBe(false);

      // Waiting route MUST NOT acquire ownership while null-context stale cleanup is unconfirmed
      const waiterGranted = vi.fn();
      const waiterBlocked = vi.fn();
      SpatialContextManager.requestOwnership("route-after-stale", {
        onGranted: waiterGranted,
        onBlocked: waiterBlocked,
      });
      expect(waiterGranted).not.toHaveBeenCalled();

      const pending = SpatialContextManager.getPendingStaleCleanupPromise();
      expect(pending).not.toBeNull();
      await vi.advanceTimersByTimeAsync(520);
      const res = await pending;

      expect(res?.released).toBe(false);
      expect(res?.confirmedBy).toBe("timeout");
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(waiterGranted).not.toHaveBeenCalled();
      expect(waiterBlocked).toHaveBeenCalledWith("release-failed");

      // Manual recovery MUST fail while stale getContext() still returns null
      const retryWhileNull = SpatialContextManager.attemptManualRecoveryRelease(500);
      await vi.advanceTimersByTimeAsync(520);
      expect(await retryWhileNull).toBe(false);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");

      // Unlocks ONLY once an actual context reference reports isContextLost() === true
      staleCtx = { isContextLost: () => true };
      expect(await SpatialContextManager.attemptManualRecoveryRelease(500)).toBe(true);
      expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
    });
  });

  describe("2. SpatialEnvironmentShell — StrictMode, ErrorBoundary, Context Loss, Reduced Motion & Fallback", () => {
    it("survives React.StrictMode double mount/unmount cycles with clean single-owner teardown", async () => {
      const renderSpy = vi.fn();
      const { unmount } = render(
        <React.StrictMode>
          <SpatialEnvironmentShell
            environmentId="strict-test"
            environmentTitle="Strict Test Chamber"
            webglSupportedOverride={true}
            renderScene={({ registerRenderer, ownerId }) => {
              renderSpy(ownerId);
              const mock = createMockRenderer({ loseSync: true });
              registerRenderer({ gl: mock.gl });
              return <div data-testid="mock-canvas-3d">3D Active</div>;
            }}
          />
        </React.StrictMode>,
      );

      expect(screen.getByTestId("mock-canvas-3d")).toBeInTheDocument();
      expect(SpatialContextManager.getSnapshot().gateState).toBe("owned");

      unmount();
      await waitFor(() => {
        expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).toBeNull();
        expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
      });
    });

    it("enforces mandatory fail-closed teardown on ErrorBoundary replacement (zero bypass)", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const stuckRenderer = createMockRenderer({ neverLose: true });

      function CrashingScene({
        registerRenderer,
      }: {
        registerRenderer: (p: { gl: ManagedWebGLRendererLike }) => void;
      }): React.ReactNode {
        registerRenderer({ gl: stuckRenderer.gl });
        throw new Error("Simulated WebGL scene crash");
      }

      render(
        <SpatialEnvironmentShell
          environmentId="crash-env"
          environmentTitle="Crash Chamber"
          webglSupportedOverride={true}
          teardownTimeoutMs={40}
          renderScene={({ registerRenderer }) => (
            <CrashingScene registerRenderer={registerRenderer} />
          )}
        />,
      );

      await waitFor(() => {
        const fb = screen.getByTestId("css3d-spatial-fallback");
        expect(fb).toHaveAttribute("data-fallback-reason", "release-failed");
      });
      // Gate remains fail-closed because context release was never confirmed
      expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
      expect(SpatialContextManager.getSnapshot().activeWebGLOwnerId).not.toBeNull();
    });

    it("executes 7-step unexpected webglcontextlost recovery and falls back to CSS 3D on timeout", async () => {
      const mock = createMockRenderer({ loseSync: true });

      render(
        <SpatialEnvironmentShell
          environmentId="loss-env"
          environmentTitle="Recovery Lab"
          webglSupportedOverride={true}
          restoreTimeoutMs={50}
          renderScene={({ registerRenderer }) => {
            registerRenderer({ gl: mock.gl });
            return <div data-testid="live-3d">Live 3D</div>;
          }}
        />,
      );

      expect(screen.getByTestId("live-3d")).toBeInTheDocument();

      // Dispatch unexpected webglcontextlost
      const lostEvt = new Event("webglcontextlost", { cancelable: true });
      act(() => {
        mock.canvas.dispatchEvent(lostEvt);
      });
      expect(lostEvt.defaultPrevented).toBe(true);
      expect(screen.getByTestId("webgl-restoring-banner")).toBeInTheDocument();

      // Wait for bounded restore timeout -> CSS 3D fallback with Retry button
      await waitFor(() => {
        const fb = screen.getByTestId("css3d-spatial-fallback");
        expect(fb).toHaveAttribute("data-fallback-reason", "context-lost");
      });
      expect(screen.getByRole("button", { name: /Retry 3D Renderer/i })).toBeInTheDocument();
    });

    it("keeps WebGL 3D mounted and static (frameloop='demand') under prefers-reduced-motion: reduce", () => {
      mockMatchMedia(true);
      let capturedFrameloop: string | null = null;
      let capturedReduced: boolean | null = null;

      render(
        <SpatialEnvironmentShell
          environmentId="rm-env"
          environmentTitle="Reduced Motion Lab"
          desiredFrameloop="always"
          webglSupportedOverride={true}
          renderScene={({ frameloop, reducedMotion }) => {
            capturedFrameloop = frameloop;
            capturedReduced = reducedMotion;
            return <div data-testid="rm-3d-canvas">Static 3D</div>;
          }}
        />,
      );

      expect(screen.getByTestId("rm-3d-canvas")).toBeInTheDocument();
      expect(screen.queryByTestId("css3d-spatial-fallback")).not.toBeInTheDocument();
      expect(capturedReduced).toBe(true);
      expect(capturedFrameloop).toBe("demand");
    });

    it("renders CSS 3D fallback cleanly when WebGL is unsupported and hides Retry button", () => {
      render(
        <Css3DSpatialFallback
          environmentTitle="Offline Studio"
          reason="webgl-unsupported"
          assetId="NP-3D-CGW-01"
          status="ONLINE"
        />,
      );
      expect(screen.getByTestId("css3d-spatial-fallback")).toHaveAttribute(
        "data-fallback-reason",
        "webgl-unsupported",
      );
      expect(screen.queryByRole("button", { name: /Retry 3D/i })).not.toBeInTheDocument();
    });

    it("E643-F03: detects policy-disabled WebGL (constructor exposed, getContext()=null), releases provisional ownership immediately (0 ms), and activates webgl-unsupported fallback", async () => {
      const originalWebGL2 = (window as unknown as Record<string, unknown>).WebGL2RenderingContext;
      const getContextSpy = vi
        .spyOn(HTMLCanvasElement.prototype, "getContext")
        .mockReturnValue(null);
      const renderSceneSpy = vi.fn(() => <div data-testid="never-mounted-3d">3D</div>);

      try {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext =
          function MockPolicyDisabledWebGL2() {};

        // P0-01 preserved: detectWebGLCapability() still allocates zero canvases/contexts
        expect(detectWebGLCapability()).toBe(true);
        expect(getContextSpy).not.toHaveBeenCalled();

        render(
          <SpatialEnvironmentShell
            environmentId="policy-disabled-env"
            environmentTitle="Signal Telemetry Chamber"
            renderScene={renderSceneSpy}
          />,
        );

        await waitFor(() => {
          expect(screen.getByTestId("css3d-spatial-fallback")).toHaveAttribute(
            "data-fallback-reason",
            "webgl-unsupported",
          );
        });

        // Never committed to an active renderer, never stalled 500 ms, never emitted release-failed
        expect(renderSceneSpy).not.toHaveBeenCalled();
        const snap = SpatialContextManager.getSnapshot();
        expect(snap.gateState).toBe("idle");
        expect(snap.activeWebGLOwnerId).toBeNull();
        expect(snap.lastTeardownResult?.released).toBe(true);
        expect(snap.lastTeardownResult?.confirmedBy).toBe("never-mounted-canvas");
        expect(screen.queryByRole("button", { name: /Retry 3D/i })).not.toBeInTheDocument();
      } finally {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext = originalWebGL2;
      }
    });

    it("E643-F03: confirms owned probe context loss before granting WebGL2 renderScene and caches support across mounts (peakActive <= 1)", async () => {
      const originalWebGL2 = (window as unknown as Record<string, unknown>).WebGL2RenderingContext;
      let activeProbeContexts = 0;
      let peakProbeContexts = 0;
      let loseCalls = 0;

      const getContextSpy = vi
        .spyOn(HTMLCanvasElement.prototype, "getContext")
        .mockImplementation(((type: string) => {
          if (type === "webgl2") {
            let lost = false;
            activeProbeContexts += 1;
            peakProbeContexts = Math.max(peakProbeContexts, activeProbeContexts);
            return {
              isContextLost: () => lost,
              getExtension: (ext: string) =>
                ext === "WEBGL_lose_context"
                  ? {
                      loseContext: () => {
                        loseCalls += 1;
                        if (!lost) {
                          lost = true;
                          activeProbeContexts -= 1;
                        }
                      },
                    }
                  : null,
            } as unknown as WebGL2RenderingContext;
          }
          return null;
        }) as typeof HTMLCanvasElement.prototype.getContext);

      try {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext =
          function MockSupportedWebGL2() {};

        const mockA = createMockRenderer({ loseSync: true });
        let probeActiveWhenSceneMounted = -1;

        const first = render(
          <SpatialEnvironmentShell
            environmentId="supported-route-a"
            environmentTitle="Route A"
            renderScene={({ registerRenderer }) => {
              probeActiveWhenSceneMounted = activeProbeContexts;
              registerRenderer({ gl: mockA.gl });
              return <div data-testid="supported-scene-a">Scene A</div>;
            }}
          />,
        );

        expect(screen.getByTestId("supported-scene-a")).toBeInTheDocument();
        expect(peakProbeContexts).toBe(1);
        expect(loseCalls).toBe(1);
        expect(probeActiveWhenSceneMounted).toBe(0); // Probe lost BEFORE scene renders

        first.unmount();
        await waitFor(() => {
          expect(SpatialContextManager.getSnapshot().gateState).toBe("idle");
        });

        // Second mount reuses cached session capability -> 0 extra probe getContext() calls
        const callsAfterFirst = getContextSpy.mock.calls.length;
        const mockB = createMockRenderer({ loseSync: true });
        render(
          <SpatialEnvironmentShell
            environmentId="supported-route-b"
            environmentTitle="Route B"
            renderScene={({ registerRenderer }) => {
              registerRenderer({ gl: mockB.gl });
              return <div data-testid="supported-scene-b">Scene B</div>;
            }}
          />,
        );
        expect(screen.getByTestId("supported-scene-b")).toBeInTheDocument();
        expect(getContextSpy.mock.calls.length).toBe(callsAfterFirst);
      } finally {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext = originalWebGL2;
      }
    });

    it("E643-F03: fails closed if an owned probe WebGL context cannot be confirmed lost within 500 ms", async () => {
      vi.useFakeTimers();
      const originalWebGL2 = (window as unknown as Record<string, unknown>).WebGL2RenderingContext;
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((type: string) => {
        if (type === "webgl2") {
          return {
            isContextLost: () => false, // Stuck probe context — refuses to confirm loss
            getExtension: () => ({ loseContext: () => {} }),
          } as unknown as WebGL2RenderingContext;
        }
        return null;
      }) as typeof HTMLCanvasElement.prototype.getContext);

      try {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext =
          function MockStuckProbeWebGL2() {};

        const renderSceneSpy = vi.fn(() => <div data-testid="must-not-mount">Blocked</div>);
        render(
          <SpatialEnvironmentShell
            environmentId="stuck-probe-env"
            environmentTitle="Stuck Probe Chamber"
            teardownTimeoutMs={100}
            renderScene={renderSceneSpy}
          />,
        );

        await act(async () => {
          await vi.advanceTimersByTimeAsync(150);
        });

        expect(renderSceneSpy).not.toHaveBeenCalled();
        expect(SpatialContextManager.getSnapshot().gateState).toBe("release-failed");
        expect(screen.getByTestId("css3d-spatial-fallback")).toHaveAttribute(
          "data-fallback-reason",
          "release-failed",
        );
      } finally {
        (window as unknown as Record<string, unknown>).WebGL2RenderingContext = originalWebGL2;
      }
    });
  });

  describe("3. Mobile Spatial Glass Bottom Sheet & Pause Integration", () => {
    it("supports Peek / Half / Expanded accessible snap buttons, Escape collapse, and pauses 3D when expanded", () => {
      Object.defineProperty(window, "innerWidth", { writable: true, value: 390 });
      let capturedFrameloop = "";
      let capturedDetail = "";

      render(
        <SpatialEnvironmentShell
          environmentId="mobile-env"
          environmentTitle="Mobile Spatial Arena"
          desiredFrameloop="always"
          webglSupportedOverride={true}
          renderScene={({ frameloop, detailLevel }) => {
            capturedFrameloop = frameloop;
            capturedDetail = detailLevel;
            return <div data-testid="mobile-3d-canvas">Mobile 3D</div>;
          }}
          mobileSheet={{
            title: "Diagnostics Sheet",
            subtitle: "16 focus nodes",
            defaultSnap: "half",
            content: <div>Sheet Content</div>,
          }}
        />,
      );

      expect(capturedDetail).toBe("mobile-lod");
      expect(capturedFrameloop).toBe("always");

      const sheet = screen.getByTestId("spatial-bottom-sheet");
      expect(sheet).toHaveAttribute("role", "region");
      expect(sheet).toHaveAttribute("data-snap", "half");

      // Expand sheet -> role becomes dialog, 3D frameloop pauses to "never"
      fireEvent.click(screen.getByRole("button", { name: /Set Diagnostics Sheet to Expanded/i }));
      expect(sheet).toHaveAttribute("role", "dialog");
      expect(sheet).toHaveAttribute("aria-expanded", "true");
      expect(capturedFrameloop).toBe("never");

      // Escape collapses expanded sheet back to half -> 3D resumes
      fireEvent.keyDown(window, { key: "Escape" });
      expect(sheet).toHaveAttribute("data-snap", "half");
      expect(capturedFrameloop).toBe("always");
    });

    it("exposes >= 44x44px accessible snap controls directly on SpatialBottomSheet", () => {
      render(
        <SpatialBottomSheet title="Fleet Roster" defaultSnap="peek">
          <p>Nodes</p>
        </SpatialBottomSheet>,
      );
      const peekBtn = screen.getByRole("button", { name: /Set Fleet Roster to Peek/i });
      expect(peekBtn.className).toContain("min-h-[44px]");
      expect(peekBtn.className).toContain("min-w-[44px]");
    });

    it("P1-01: enforces modal inert/aria-hidden isolation, background focus containment, focus trap, Escape, backdrop, and focus restoration", () => {
      function Harness() {
        const [snap, setSnap] = React.useState<"peek" | "half" | "expanded">("half");
        return (
          <div>
            <main data-testid="background-app-shell">
              <button type="button" onClick={() => setSnap("expanded")}>
                Open Expanded Sheet
              </button>
              <button type="button">Background Action</button>
            </main>
            <SpatialBottomSheet
              title="Diagnostic Evidence"
              snap={snap}
              onSnapChange={setSnap}
            >
              <button type="button">First Action</button>
              <button type="button">Last Action</button>
            </SpatialBottomSheet>
          </div>
        );
      }

      render(<Harness />);
      const bgShell = screen.getByTestId("background-app-shell");
      const trigger = screen.getByRole("button", { name: "Open Expanded Sheet" });
      const bgBtn = screen.getByRole("button", { name: "Background Action" });
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      // Expand into modal dialog -> background subtree becomes inert + aria-hidden="true"
      fireEvent.click(trigger);
      const dialog = screen.getByRole("dialog", { name: "Diagnostic Evidence" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(screen.getByTestId("spatial-bottom-sheet-backdrop")).toBeInTheDocument();
      expect(bgShell.inert).toBe(true);
      expect(bgShell).toHaveAttribute("aria-hidden", "true");
      // Assistive-technology queries must not see background controls while modal is expanded
      expect(screen.queryByRole("button", { name: "Background Action" })).not.toBeInTheDocument();

      // Initial focus placed inside modal dialog (first focusable control)
      const firstFocusable = screen.getByRole("button", { name: "Set Diagnostic Evidence to Peek" });
      const lastFocusable = screen.getByRole("button", { name: "Last Action" });
      expect(document.activeElement).toBe(firstFocusable);

      // Background focus attempt is redirected back into the modal dialog
      fireEvent.focusIn(bgBtn);
      expect(dialog.contains(document.activeElement)).toBe(true);

      // Shift+Tab from first focusable wraps to last focusable (focus trap)
      fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(lastFocusable);

      // Tab from last focusable wraps back to first focusable (focus trap)
      fireEvent.keyDown(window, { key: "Tab" });
      expect(document.activeElement).toBe(firstFocusable);

      // Escape collapses modal -> half, restores background inert/aria-hidden, and restores focus to trigger
      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByTestId("spatial-bottom-sheet-backdrop")).not.toBeInTheDocument();
      expect(screen.getByTestId("spatial-bottom-sheet")).toHaveAttribute("role", "region");
      expect(bgShell.inert).toBe(false);
      expect(bgShell).not.toHaveAttribute("aria-hidden");
      expect(document.activeElement).toBe(trigger);

      // Re-open and verify clicking backdrop collapses back to half and restores focus
      fireEvent.click(trigger);
      expect(bgShell.inert).toBe(true);
      const backdrop = screen.getByTestId("spatial-bottom-sheet-backdrop");
      fireEvent.click(backdrop);
      expect(screen.queryByTestId("spatial-bottom-sheet-backdrop")).not.toBeInTheDocument();
      expect(bgShell.inert).toBe(false);
      expect(document.activeElement).toBe(trigger);
    });
  });

  describe("4. Separated GPU Metrics & Resource Disposal (P64-MAJ-06 / P1-02)", () => {
    it("deduplicates shared ArrayBuffers and overlapping typed-array views by byte range", () => {
      const scene = new THREE.Scene();
      // Shared 256-byte ArrayBuffer with overlapping Float32Array views:
      // View A: bytes [0, 120), View B: bytes [60, 180) -> merged union is [0, 180) = 180 bytes!
      const sharedAb = new ArrayBuffer(256);
      const viewA = new Float32Array(sharedAb, 0, 30); // [0, 120)
      const viewB = new Float32Array(sharedAb, 60, 30); // [60, 180)
      const idxView = new Uint16Array(sharedAb, 200, 6); // [200, 212) -> disjoint 12 bytes

      const geo1 = new THREE.BufferGeometry();
      geo1.setAttribute("position", new THREE.BufferAttribute(viewA, 3));
      geo1.setIndex(new THREE.BufferAttribute(idxView, 1));

      const geo2 = new THREE.BufferGeometry();
      geo2.setAttribute("position", new THREE.BufferAttribute(viewB, 3));

      const m1 = new THREE.Mesh(geo1, new THREE.MeshBasicMaterial());
      const m2 = new THREE.Mesh(geo1, new THREE.MeshBasicMaterial()); // Same geo1 — counted once
      const m3 = new THREE.Mesh(geo2, new THREE.MeshBasicMaterial());
      const inst = new THREE.InstancedMesh(geo1, new THREE.MeshBasicMaterial(), 4); // Separate buffer: 4 * 16 * 4 = 256 bytes

      scene.add(m1, m2, m3, inst);

      const est = estimateGeometryBufferBytes(scene);
      expect(est.uniqueGeometries).toBe(2);
      expect(est.uniqueBackingBuffers).toBe(2);
      // 180 (merged [0,180)) + 12 ([200,212)) + 256 (instanceMatrix) = 448 bytes
      expect(est.estimatedBytes).toBe(180 + 12 + 256);

      const disposed = disposeObject3DResources(scene);
      expect(disposed.geometriesDisposed).toBe(2);
      expect(disposed.materialsDisposed).toBe(4);
    });

    it("accounts for internalFormat, compressed formats, CubeTexture, DataArrayTexture, depth attachments, MSAA, and unsupported formats", () => {
      const scene = new THREE.Scene();

      // 1. internalFormat RGBA16F (8 bpp): 4x4 no mipmaps = 128 bytes
      const hdrTex = new THREE.DataTexture(new Uint16Array(4 * 4 * 4), 4, 4, THREE.RGBAFormat, THREE.HalfFloatType);
      hdrTex.internalFormat = "RGBA16F";
      hdrTex.generateMipmaps = false;

      // 2. Compressed DXT5 (16 bytes per 4x4 block): 8x8 no mipmaps = 2x2 blocks * 16 = 64 bytes
      const compTex = new THREE.Texture({ width: 8, height: 8 } as unknown as HTMLImageElement);
      compTex.format = THREE.RGBA_S3TC_DXT5_Format;
      compTex.generateMipmaps = false;

      // 3. CubeTexture (6 faces of 4x4 RGBA8, no mipmaps): 6 * 4 * 4 * 4 = 384 bytes
      const faces = Array.from({ length: 6 }, () => ({ width: 4, height: 4 }));
      const cubeTex = new THREE.CubeTexture(faces as unknown as HTMLImageElement[]);
      cubeTex.format = THREE.RGBAFormat;
      cubeTex.type = THREE.UnsignedByteType;
      cubeTex.generateMipmaps = false;
      scene.environment = cubeTex;

      // 4. DataArrayTexture (4x4x3 layers, R8 / RedFormat UnsignedByte, no mipmaps): 4 * 4 * 3 * 1 = 48 bytes
      const arrTex = new THREE.DataArrayTexture(new Uint8Array(4 * 4 * 3), 4, 4, 3);
      arrTex.format = THREE.RedFormat;
      arrTex.type = THREE.UnsignedByteType;
      arrTex.generateMipmaps = false;

      // 5. Unsupported format (must report in unsupportedDetails and NOT silently assume RGBA)
      const unknownTex = new THREE.Texture({ width: 4, height: 4 } as unknown as HTMLImageElement);
      unknownTex.format = 999999 as unknown as THREE.PixelFormat;
      unknownTex.generateMipmaps = false;

      const mat1 = new THREE.MeshStandardMaterial({ map: hdrTex, roughnessMap: compTex });
      const mat2 = new THREE.MeshStandardMaterial({ map: arrTex, alphaMap: unknownTex });
      scene.add(
        new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat1),
        new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat2),
      );

      // 6. Multisampled WebGLRenderTarget (8x8, samples=4, RGBA8 color + DepthTexture DEPTH_COMPONENT24):
      //    - Resolved texture storage (1x, NEVER multiplied by samples):
      //      color: 8*8*4 = 256 B; depthTexture: 8*8*3 = 192 B -> 448 B
      //    - MSAA renderbuffer storage (4x, single mip level):
      //      color MSAA RB: 256*4 = 1024 B; depth MSAA RB: 192*4 = 768 B -> 1792 B
      const depthTex = new THREE.DepthTexture(8, 8);
      depthTex.internalFormat = "DEPTH_COMPONENT24";
      const rt = new THREE.WebGLRenderTarget(8, 8, {
        samples: 4,
        depthBuffer: true,
        depthTexture: depthTex,
      });
      rt.texture.generateMipmaps = false;

      const est = estimateTextureAndTargetBytes(scene, [rt]);
      // 5 standalone textures + 2 render-target attachments (color + depthTexture) = 7 uniqueTextures
      expect(est.uniqueTextures).toBe(7);
      expect(est.uniqueRenderTargets).toBe(1);
      expect(est.renderTargetAttachments).toBe(2);
      expect(est.hasUnsupportedFormats).toBe(true);
      expect(est.unsupportedDetails.some((d) => d.includes("999999"))).toBe(true);
      expect(est.resolvedTextureBytes).toBe(128 + 64 + 384 + 48 + 0 + 256 + 192);
      expect(est.multisampleRenderbufferBytes).toBe(1024 + 768);
      expect(est.depthStencilRenderbufferBytes).toBe(0);
      expect(est.estimatedBytes).toBe(
        est.resolvedTextureBytes + est.multisampleRenderbufferBytes + est.depthStencilRenderbufferBytes,
      );

      rt.dispose();
      depthTex.dispose();
      disposeObject3DResources(scene);
    });

    it("P1-02 (MSAA vs resolved): separates single-sample and multisample render targets with and without depth textures", () => {
      // Case A: Single-sample RT (4x4 RGBA8 with mipmaps) + unexposed depth24 renderbuffer (no depthTexture)
      // Resolved color with mips: 4x4(64) + 2x2(16) + 1x1(4) = 84 B
      // Depth24 renderbuffer (1x): 4x4*3 = 48 B; MSAA RB = 0 B
      const rtSingleNoDepthTex = new THREE.WebGLRenderTarget(4, 4, {
        samples: 0,
        depthBuffer: true,
        stencilBuffer: false,
      });
      rtSingleNoDepthTex.texture.generateMipmaps = true;

      const estA = estimateTextureAndTargetBytes(null, [rtSingleNoDepthTex]);
      expect(estA.uniqueTextures).toBe(1);
      expect(estA.resolvedTextureBytes).toBe(84);
      expect(estA.multisampleRenderbufferBytes).toBe(0);
      expect(estA.depthStencilRenderbufferBytes).toBe(48);
      expect(estA.estimatedBytes).toBe(132);
      expect(estA.estimatedAllocations.length).toBeGreaterThan(0);

      // Case B: Single-sample RT (4x4 RGBA8, no mips) + explicit DepthTexture (DEPTH_COMPONENT16 = 2 bpp)
      // Resolved color: 64 B; resolved depthTexture: 32 B; MSAA RB = 0 B; unexposed depth RB = 0 B
      const depth16 = new THREE.DepthTexture(4, 4);
      depth16.internalFormat = "DEPTH_COMPONENT16";
      const rtSingleWithDepthTex = new THREE.WebGLRenderTarget(4, 4, {
        samples: 0,
        depthBuffer: true,
        depthTexture: depth16,
      });
      rtSingleWithDepthTex.texture.generateMipmaps = false;

      const estB = estimateTextureAndTargetBytes(null, [rtSingleWithDepthTex]);
      expect(estB.uniqueTextures).toBe(2);
      expect(estB.resolvedTextureBytes).toBe(64 + 32);
      expect(estB.multisampleRenderbufferBytes).toBe(0);
      expect(estB.depthStencilRenderbufferBytes).toBe(0);
      expect(estB.estimatedBytes).toBe(96);

      // Case C: Multisample RT (4x4 RGBA8 WITH mipmaps, samples=4) + depth24_stencil8 renderbuffer (no depthTexture)
      // Resolved texture (1x WITH mipmaps — NOT multiplied by 4!): 84 B
      // MSAA color RB (4x base level ONLY, no mipmaps): 64 * 4 = 256 B
      // MSAA depth24_stencil8 RB (4x): 4*4*4 * 4 = 256 B
      const rtMsaaNoDepthTex = new THREE.WebGLRenderTarget(4, 4, {
        samples: 4,
        depthBuffer: true,
        stencilBuffer: true,
      });
      rtMsaaNoDepthTex.texture.generateMipmaps = true;

      const estC = estimateTextureAndTargetBytes(null, [rtMsaaNoDepthTex]);
      expect(estC.uniqueTextures).toBe(1);
      expect(estC.resolvedTextureBytes).toBe(84);
      expect(estC.multisampleRenderbufferBytes).toBe(256 + 256);
      expect(estC.depthStencilRenderbufferBytes).toBe(0);
      expect(estC.estimatedBytes).toBe(84 + 512);

      rtSingleNoDepthTex.dispose();
      rtSingleWithDepthTex.dispose();
      depth16.dispose();
      rtMsaaNoDepthTex.dispose();
    });
  });

  describe("5. 18 Bespoke Icons, 11-Asset Dual-LOD Registry, ADR-012 Overlay & Stage 6 Polish", () => {
    it("renders all 18 bespoke NetPhantom technical SVG icons with 24x24 grid and 1.5px stroke", () => {
      const entries = Object.entries(NETPHANTOM_ICON_REGISTRY);
      expect(entries).toHaveLength(18);

      const { container } = render(
        <div>
          {entries.map(([name, Icon]) => (
            <Icon key={name} label={name} />
          ))}
        </div>,
      );

      const svgs = container.querySelectorAll("svg");
      expect(svgs).toHaveLength(18);
      for (const svg of svgs) {
        expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
        expect(svg.getAttribute("stroke-width")).toBe("1.5");
        expect(svg.getAttribute("role")).toBe("img");
      }
    });

    it("registers all 11 hardware models including NP-3D-CGW-01 with mobile-lod <= 650 tris and schematic parity", () => {
      expect(HARDWARE_ASSET_LIST).toHaveLength(11);
      const cgw = HARDWARE_ASSET_REGISTRY["NP-3D-CGW-01"];
      expect(cgw.modelCode).toBe("NP-2U-CGW");
      expect(cgw.simulatedOrVirtualOnly).toBe(true);

      for (const asset of HARDWARE_ASSET_LIST) {
        expect(asset.triangleBudget.mobileLod).toBeLessThanOrEqual(650);
      }

      render(<HardwareSchematicFallback assetId="NP-3D-CGW-01" status="ONLINE" label="WAN Edge" />);
      expect(screen.getByText(/NP-2U-CGW · VIRTUAL EDGE/i)).toBeInTheDocument();
    });

    it("enforces ADR-012 blindness on DiagnosticSignalOverlay inputs", () => {
      expect(() =>
        assertBlindDiagnosticSignal({
          entityKey: "gw-01",
          position: [0, 0, 0],
          severity: "CRITICAL",
          isSuspectedRoot: true,
        }),
      ).not.toThrow();

      for (const forbidden of [
        "fault_handle_id",
        "fault_id",
        "fault_type",
        "faultScenario",
        "groundTruth",
      ]) {
        expect(() =>
          assertBlindDiagnosticSignal({
            entityKey: "gw-01",
            [forbidden]: "SECRET_FAULT",
          }),
        ).toThrow(/ADR-012 Violation/);
      }
    });

    it("resolves Stage 6 polish: CAM-04 pill zero-wrap and Design Lab breadcrumb fallback", () => {
      render(
        <HardwareCameraControls
          value="security"
          onChange={vi.fn()}
          presets={[
            { id: "overview", code: "CAM-01", label: "Overview" },
            { id: "security", code: "CAM-04", label: "Security Module" },
          ]}
        />,
      );
      const cam4 = screen.getByRole("button", { name: /CAM-04 Security Module/i });
      expect(cam4.className).toContain("whitespace-nowrap");

      const designLabNav = findNavItem("/design-lab");
      expect(designLabNav.id).toBe("design-lab");
      expect(designLabNav.label).toBe("Design Lab");
    });
  });
});
