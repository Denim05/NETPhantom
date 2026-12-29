import * as React from "react";
import { cn } from "@/lib/cn";
import type { HardwareAssetId } from "./hardware-registry";
import type { HardwareVisualState } from "./materials";
import {
  CONTEXT_RESTORE_TIMEOUT_MS,
  MANUAL_RETRY_COOLDOWN_MS,
  MAX_AUTO_RECOVERY_ATTEMPTS,
  SpatialContextManager,
  TEARDOWN_CONFIRMATION_TIMEOUT_MS,
  type ManagedWebGLRendererLike,
} from "./SpatialContextManager";
import {
  Css3DSpatialFallback,
  type SpatialFallbackReason,
} from "./Css3DSpatialFallback";
import {
  SpatialBottomSheet,
  type BottomSheetSnap,
} from "./SpatialBottomSheet";

export type SpatialLodTier = "desktop" | "tablet" | "mobile";
export type HardwareDetailLevel = "high" | "mobile-lod";

export interface SpatialSceneRenderProps {
  ownerId: string;
  lodTier: SpatialLodTier;
  detailLevel: HardwareDetailLevel;
  dpr: [number, number];
  reducedMotion: boolean;
  /** True when tab is hidden, viewport is scrolled offscreen, or mobile bottom sheet is expanded */
  isPaused: boolean;
  /** Effective R3F frameloop: "always" | "demand" | "never" */
  frameloop: "always" | "demand" | "never";
  /** Optional callback to prove no WebGL context was allocated if init failed before getContext */
  confirmNoContextAllocated: () => void;
  /** Must be called from R3F Canvas onCreated to register the renderer with SpatialContextManager */
  registerRenderer: (params: {
    gl: ManagedWebGLRendererLike;
    scene?: import("three").Object3D | null;
    stopRendering?: () => void;
    disposeResources?: () => void;
  }) => void;
}

export interface SpatialEnvironmentShellProps {
  /** Stable identifier for the module/route (e.g. "local-monitor", "phantom-sim") */
  environmentId: string;
  /** Human-readable title for accessibility and fallback header */
  environmentTitle: string;
  /** Preferred frameloop when active & visible (defaults to "demand" per ADR-037) */
  desiredFrameloop?: "always" | "demand";
  /** Explicit user-selected static mode toggle (never coupled to prefers-reduced-motion) */
  staticMode?: boolean;
  /** Override WebGL capability probe (useful in tests) */
  webglSupportedOverride?: boolean;
  /** Teardown timeout override (defaults to canonical 500 ms) */
  teardownTimeoutMs?: number;
  /** Recovery timeout override (defaults to canonical 3,000 ms) */
  restoreTimeoutMs?: number;
  /** Fallback hardware asset for CSS 3D stage */
  fallbackAssetId?: HardwareAssetId;
  /** Fallback hardware status for CSS 3D stage */
  fallbackStatus?: HardwareVisualState;
  /** Optional fallback entity label */
  fallbackLabel?: string | null;
  /** Custom CSS 3D fallback content */
  fallbackContent?: React.ReactNode;
  /** Optional safe viewport inset classes for custom fallback content (e.g. HUD clearance) */
  fallbackViewportClassName?: string;
  /** Optional max-width override for custom fallback card container */
  fallbackMaxWidthClassName?: string;
  /** Render prop for the 3D scene (only invoked once global WebGL ownership is granted) */
  renderScene: (props: SpatialSceneRenderProps) => React.ReactNode;
  /** Floating Plane 2 / Plane 3 HUD overlay positioned above the 3D stage */
  overlay?: React.ReactNode;
  /** Optional mobile Spatial Glass Bottom Sheet configuration */
  mobileSheet?: {
    title: string;
    subtitle?: string;
    defaultSnap?: BottomSheetSnap;
    headerRight?: React.ReactNode;
    content: React.ReactNode;
  };
  /** Optional callback whenever active render mode changes */
  onModeChange?: (mode: "webgl" | "restoring" | "css3d-fallback") => void;
  className?: string;
}

/**
 * Non-allocating WebGL capability check (P0-01).
 *
 * STRICT INVARIANT: Never creates a <canvas> or calls getContext("webgl" | "webgl2")
 * outside SpatialContextManager ownership. Checks only browser API surface availability;
 * actual renderer creation happens exclusively after global ownership is granted, and
 * runtime initialization failures are handled via ErrorBoundary + CSS 3D fallback.
 */
export function detectWebGLCapability(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  return (
    typeof window.WebGL2RenderingContext === "function" ||
    typeof window.WebGLRenderingContext === "function"
  );
}

let verifiedWebGLContextSupported: boolean | null = null;

export function resetWebGLProbeCacheForTests(): void {
  verifiedWebGLContextSupported = null;
}

interface OwnedWebGLProbeResult {
  status: "supported" | "unsupported" | "unconfirmed-probe-loss";
  unconfirmedHandle?: ManagedWebGLRendererLike;
}

/**
 * Owned WebGL context-creation verification (E643-F03).
 *
 * STRICT INVARIANTS:
 *  - Invoked EXCLUSIVELY inside `SpatialContextManager.requestOwnership()`'s `onGranted`
 *    callback, AFTER exclusive global WebGL ownership has been granted (NEVER called from
 *    `detectWebGLCapability()`, preserving Milestone 6.4.1 P0-01).
 *  - Detects policy/flag-disabled WebGL (e.g., Chrome `--disable-webgl --disable-webgl2`
 *    where `window.WebGL2RenderingContext` is exposed as a constructor but `getContext()`
 *    returns `null`) before committing to an active renderer.
 *  - If no context is allocated (`getContext()` returns `null` or throws), caches `false`
 *    so provisional ownership releases immediately (`0 ms`, `never-mounted-canvas`) with
 *    `fallbackReason="webgl-unsupported"` and zero misleading `release-failed` errors.
 *  - If a context IS allocated, immediately forces context loss and REQUIRES confirmed
 *    `isContextLost() === true` before returning `"supported"` (strictly enforcing
 *    global `peakActive <= 1`). Unconfirmed probe contexts hand off to the fail-closed
 *    500 ms `SpatialContextManager` teardown barrier.
 *  - Caches `"supported"` for the session so subsequent route transitions allocate zero
 *    extra probe contexts.
 */
function probeOwnedWebGLContextSupport(): OwnedWebGLProbeResult {
  if (verifiedWebGLContextSupported === true) {
    return { status: "supported" };
  }
  if (verifiedWebGLContextSupported === false) {
    return { status: "unsupported" };
  }
  if (typeof document === "undefined") {
    return { status: "unsupported" };
  }

  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = 1;
  probeCanvas.height = 1;

  let ctx: (WebGLRenderingContext | WebGL2RenderingContext) | null = null;
  try {
    ctx = (probeCanvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ??
      probeCanvas.getContext("webgl", { failIfMajorPerformanceCaveat: false })) as
      | WebGLRenderingContext
      | WebGL2RenderingContext
      | null;
  } catch {
    ctx = null;
  }

  if (!ctx) {
    verifiedWebGLContextSupported = false;
    return { status: "unsupported" };
  }

  const loseExt =
    typeof ctx.getExtension === "function"
      ? (ctx.getExtension("WEBGL_lose_context") as { loseContext?: () => void } | null)
      : null;

  try {
    loseExt?.loseContext?.();
  } catch {
    // Fall through to strict `isContextLost()` confirmation below
  }

  const confirmedLost =
    typeof ctx.isContextLost === "function" && ctx.isContextLost() === true;

  if (confirmedLost) {
    verifiedWebGLContextSupported = true;
    return { status: "supported" };
  }

  // Fail-closed: a browser context was allocated but did not confirm loss synchronously.
  // Hand off to SpatialContextManager's canonical 500 ms confirmation barrier so a second
  // WebGL context can never be created concurrently.
  const probeAdapter: ManagedWebGLRendererLike = {
    dispose: () => {},
    forceContextLoss: () => {
      try {
        loseExt?.loseContext?.();
      } catch {
        // SpatialContextManager enforces fail-closed confirmation
      }
    },
    getContext: () => ctx,
    domElement: probeCanvas,
  };
  return {
    status: "unconfirmed-probe-loss",
    unconfirmedHandle: probeAdapter,
  };
}

function resolveViewportTier(width: number): {
  lodTier: SpatialLodTier;
  detailLevel: HardwareDetailLevel;
  dpr: [number, number];
} {
  if (width < 768) {
    return { lodTier: "mobile", detailLevel: "mobile-lod", dpr: [1, 1.25] };
  }
  if (width < 1024) {
    return { lodTier: "tablet", detailLevel: "high", dpr: [1, 1.5] };
  }
  if (width < 1280) {
    return { lodTier: "desktop", detailLevel: "high", dpr: [1, 1.75] };
  }
  return { lodTier: "desktop", detailLevel: "high", dpr: [1, 2] };
}

interface ShellErrorBoundaryProps {
  ownerId: string;
  onErrorCaught: (error: Error) => void;
  children: React.ReactNode;
}

interface ShellErrorBoundaryState {
  hasError: boolean;
}

/**
 * Mandatory Fail-Closed ErrorBoundary (NP-P64-04 §3.1).
 *
 * Zero bypass: on componentDidCatch, triggers the exact same 7-step fail-closed
 * SpatialContextManager teardown barrier before the shell activates CSS 3D fallback.
 */
class SpatialSceneErrorBoundary extends React.Component<
  ShellErrorBoundaryProps,
  ShellErrorBoundaryState
> {
  constructor(props: ShellErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ShellErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    this.props.onErrorCaught(error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

/**
 * Explicit Canvas-creation lifecycle marker (P0-02).
 * Transitions SpatialContextManager from "ownership-granted" -> "canvas-creating"
 * synchronously during layout mount, before child Canvas/WebGLRenderer initialization.
 */
function CanvasCreationBoundary({
  ownerId,
  children,
}: {
  ownerId: string;
  children: React.ReactNode;
}) {
  React.useLayoutEffect(() => {
    SpatialContextManager.markCanvasCreationStarted(ownerId);
  }, [ownerId]);

  return <>{children}</>;
}

/**
 * Shared Full-3D Spatial Environment Shell (ADR-033, ADR-036, ADR-037, ADR-038).
 *
 * Enforces:
 *  - Global single-WebGL-context ownership via SpatialContextManager.
 *  - Mandatory 7-step fail-closed teardown barrier (500 ms confirmation timeout)
 *    across route changes, React StrictMode, ErrorBoundary replacement, and failed recovery.
 *  - 7-step unexpected webglcontextlost bounded recovery (3,000 ms timeout, max 2 auto attempts).
 *  - prefers-reduced-motion keeps WebGL 3D mounted and static (never forces CSS fallback).
 *  - Visibility, IntersectionObserver, and expanded mobile bottom-sheet render pausing.
 *  - 5-plane Z-depth spatial layering (Plane 0 stage + Plane 1 vignette + Plane 2/3 HUD + Plane 4 sheet).
 */
export function SpatialEnvironmentShell({
  environmentId,
  environmentTitle,
  desiredFrameloop = "demand",
  staticMode = false,
  webglSupportedOverride,
  teardownTimeoutMs = TEARDOWN_CONFIRMATION_TIMEOUT_MS,
  restoreTimeoutMs = CONTEXT_RESTORE_TIMEOUT_MS,
  fallbackAssetId,
  fallbackStatus,
  fallbackLabel,
  fallbackContent,
  fallbackViewportClassName,
  fallbackMaxWidthClassName,
  renderScene,
  overlay,
  mobileSheet,
  onModeChange,
  className,
}: SpatialEnvironmentShellProps) {
  const instanceId = React.useId();
  const ownerId = `${environmentId}:${instanceId}`;

  const containerRef = React.useRef<HTMLDivElement>(null);
  const domElementRef = React.useRef<EventTarget | null>(null);
  const cleanupListenersRef = React.useRef<(() => void) | null>(null);
  const restoreTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryAttemptsRef = React.useRef<number>(0);

  const [probeUnsupported, setProbeUnsupported] = React.useState<boolean>(
    () => webglSupportedOverride === undefined && verifiedWebGLContextSupported === false,
  );

  const webglSupported =
    webglSupportedOverride !== undefined
      ? webglSupportedOverride
      : detectWebGLCapability() && !probeUnsupported && verifiedWebGLContextSupported !== false;

  const [viewport, setViewport] = React.useState(() =>
    resolveViewportTier(typeof window !== "undefined" ? window.innerWidth : 1280),
  );
  const [reducedMotion, setReducedMotion] = React.useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  const [tabHidden, setTabHidden] = React.useState<boolean>(() =>
    typeof document !== "undefined" ? document.visibilityState === "hidden" : false,
  );
  const [inViewport, setInViewport] = React.useState<boolean>(true);
  const [sheetSnap, setSheetSnap] = React.useState<BottomSheetSnap>(
    mobileSheet?.defaultSnap ?? "half",
  );

  // Ownership & lifecycle state
  const [hasOwnership, setHasOwnership] = React.useState<boolean>(false);
  const [restoring, setRestoring] = React.useState<boolean>(false);
  const [fallbackReason, setFallbackReason] = React.useState<SpatialFallbackReason | null>(() => {
    if (staticMode) return "user-static-mode";
    if (!webglSupported) return "webgl-unsupported";
    return null;
  });
  const [retryEpoch, setRetryEpoch] = React.useState<number>(0);
  const [cooldownUntil, setCooldownUntil] = React.useState<number>(0);
  const [cooldownSeconds, setCooldownSeconds] = React.useState<number>(0);

  // Sync staticMode / webglSupported changes
  React.useEffect(() => {
    if (staticMode) {
      setFallbackReason("user-static-mode");
      setHasOwnership(false);
      void SpatialContextManager.beginTeardown(ownerId, "static-mode", teardownTimeoutMs);
    } else if (!webglSupported) {
      setFallbackReason("webgl-unsupported");
      setHasOwnership(false);
    } else if (fallbackReason === "user-static-mode" || fallbackReason === "webgl-unsupported") {
      setFallbackReason(null);
    }
  }, [staticMode, webglSupported, ownerId, teardownTimeoutMs, fallbackReason]);

  // Explicit P0-02 lifecycle marker: once ownership is granted and the scene branch is about to mount,
  // mark Canvas creation as started BEFORE child Canvas creation executes.
  const confirmNoContextAllocated = React.useCallback(() => {
    SpatialContextManager.confirmNoContextAllocated(ownerId);
  }, [ownerId]);

  // Viewport & reduced-motion media listeners
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => setViewport(resolveViewportTier(window.innerWidth));
    window.addEventListener("resize", onResize);

    let mq: MediaQueryList | null = null;
    const onMotionChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    if (typeof window.matchMedia === "function") {
      mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      setReducedMotion(mq.matches);
      mq.addEventListener("change", onMotionChange);
    }

    return () => {
      window.removeEventListener("resize", onResize);
      mq?.removeEventListener("change", onMotionChange);
    };
  }, []);

  // Tab visibility pause
  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const onVis = () => setTabHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // IntersectionObserver viewport pause
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInViewport(entry.isIntersecting);
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Manual retry cooldown countdown timer
  React.useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setCooldownSeconds(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setCooldownSeconds(remaining);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  // Acquire global single-WebGL ownership & enforce mandatory 7-step teardown on unmount
  React.useEffect(() => {
    if (staticMode || !webglSupported || fallbackReason !== null) {
      return;
    }

    let cancelled = false;

    const { mountToken } = SpatialContextManager.requestOwnership(ownerId, {
      onGranted: () => {
        if (cancelled) return;

        // E643-F03: When not overridden in tests, verify actual WebGL context creation
        // strictly while holding exclusive global ownership, BEFORE mounting <Canvas>.
        if (webglSupportedOverride === undefined) {
          const probe = probeOwnedWebGLContextSupport();
          if (probe.status === "unsupported") {
            setHasOwnership(false);
            setProbeUnsupported(true);
            setFallbackReason("webgl-unsupported");
            // Provisional ownership had zero Canvas/context allocated -> immediate 0 ms release
            void SpatialContextManager.beginTeardown(ownerId, "unmount", teardownTimeoutMs);
            return;
          }
          if (probe.status === "unconfirmed-probe-loss" && probe.unconfirmedHandle) {
            SpatialContextManager.markCanvasCreationStarted(ownerId);
            SpatialContextManager.registerContextHandle(ownerId, {
              gl: probe.unconfirmedHandle,
            });
            setHasOwnership(false);
            void SpatialContextManager.beginTeardown(
              ownerId,
              "error-boundary",
              teardownTimeoutMs,
            ).then((res) => {
              if (cancelled) return;
              if (res.released) {
                verifiedWebGLContextSupported = true;
                setRetryEpoch((prev) => prev + 1);
              } else {
                setFallbackReason("release-failed");
              }
            });
            return;
          }
        }

        setHasOwnership(true);
      },
      onBlocked: (reason) => {
        if (cancelled) return;
        if (reason === "release-failed") {
          setHasOwnership(false);
          setFallbackReason("release-failed");
        }
      },
    });

    // P0: Subscribe to global ownership/cleanup transitions so that:
    //  - When stale-cleanup-pending begins, rendering permission is IMMEDIATELY revoked
    //    (zero concurrent rendering during the 500 ms confirmation window).
    //  - When release-failed occurs, rendering remains disabled and CSS 3D fallback activates.
    //  - If ownership was revoked, this previous owner cannot resume rendering accidentally.
    const unsubscribeGate = SpatialContextManager.subscribe((snap) => {
      if (cancelled) return;
      if (snap.gateState === "stale-cleanup-pending" || snap.staleCleanupInProgress) {
        setHasOwnership(false);
        return;
      }
      if (snap.gateState === "release-failed") {
        setHasOwnership(false);
        setFallbackReason("release-failed");
        return;
      }
      if (snap.activeWebGLOwnerId !== ownerId) {
        setHasOwnership(false);
      }
    });

    return () => {
      cancelled = true;
      unsubscribeGate();
      if (restoreTimerRef.current) {
        clearTimeout(restoreTimerRef.current);
        restoreTimerRef.current = null;
      }
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
      SpatialContextManager.cancelWaiter(ownerId, mountToken);
      setHasOwnership(false);
      void SpatialContextManager.beginTeardown(ownerId, "unmount", teardownTimeoutMs);
    };
  }, [
    ownerId,
    staticMode,
    webglSupported,
    webglSupportedOverride,
    fallbackReason,
    retryEpoch,
    teardownTimeoutMs,
  ]);

  // Register live renderer + bind 7-step unexpected webglcontextlost recovery lifecycle
  const registerRenderer = React.useCallback(
    ({
      gl,
      scene,
      stopRendering,
      disposeResources,
    }: {
      gl: ManagedWebGLRendererLike;
      scene?: import("three").Object3D | null;
      stopRendering?: () => void;
      disposeResources?: () => void;
    }) => {
      SpatialContextManager.registerContextHandle(ownerId, {
        gl,
        scene,
        stopRendering,
        disposeResources,
      });

      cleanupListenersRef.current?.();
      const domEl = gl.domElement ?? null;
      domElementRef.current = domEl;

      if (!domEl || typeof domEl.addEventListener !== "function") return;

      const onContextLost = (evt: Event) => {
        // Step 4/5 of intentional teardown: do NOT call preventDefault() or enter "restoring"
        if (SpatialContextManager.isIntentionalTeardown(ownerId)) {
          return;
        }

        // Step 1 of unexpected recovery: call preventDefault() per WebGL spec & enter restoring
        if (typeof evt.preventDefault === "function") {
          evt.preventDefault();
        }
        recoveryAttemptsRef.current += 1;

        // Step 4: Enforce bounded recovery policy (max 2 automatic attempts)
        if (recoveryAttemptsRef.current > MAX_AUTO_RECOVERY_ATTEMPTS) {
          setRestoring(false);
          setHasOwnership(false);
          void SpatialContextManager.beginTeardown(
            ownerId,
            "context-loss-failed",
            teardownTimeoutMs,
          ).then((res) => {
            setFallbackReason(res.released ? "context-lost" : "release-failed");
          });
          return;
        }

        // Step 2 & 3: Pause scene rendering & wait for webglcontextrestored
        setRestoring(true);
        if (restoreTimerRef.current) clearTimeout(restoreTimerRef.current);
        restoreTimerRef.current = setTimeout(() => {
          restoreTimerRef.current = null;
          setRestoring(false);
          setHasOwnership(false);
          // Step 5: Execute fail-closed teardown barrier before CSS 3D fallback
          void SpatialContextManager.beginTeardown(
            ownerId,
            "context-loss-failed",
            teardownTimeoutMs,
          ).then((res) => {
            setFallbackReason(res.released ? "context-lost" : "release-failed");
          });
        }, restoreTimeoutMs);
      };

      const onContextRestored = () => {
        if (restoreTimerRef.current) {
          clearTimeout(restoreTimerRef.current);
          restoreTimerRef.current = null;
        }
        setRestoring(false);
      };

      domEl.addEventListener("webglcontextlost", onContextLost);
      domEl.addEventListener("webglcontextrestored", onContextRestored);

      cleanupListenersRef.current = () => {
        domEl.removeEventListener("webglcontextlost", onContextLost);
        domEl.removeEventListener("webglcontextrestored", onContextRestored);
      };
    },
    [ownerId, restoreTimeoutMs, teardownTimeoutMs],
  );

  // Mandatory fail-closed ErrorBoundary handler (zero bypass)
  const handleErrorBoundaryCatch = React.useCallback(() => {
    setRestoring(false);
    setHasOwnership(false);
    void SpatialContextManager.beginTeardown(
      ownerId,
      "error-boundary",
      teardownTimeoutMs,
    ).then((res) => {
      setFallbackReason(res.released ? "error-boundary" : "release-failed");
    });
  }, [ownerId, teardownTimeoutMs]);

  // Safe user-triggered "Retry 3D Renderer" (5s cooldown + re-verify gate)
  const handleManualRetry = React.useCallback(async () => {
    if (Date.now() < cooldownUntil) return;
    setCooldownUntil(Date.now() + MANUAL_RETRY_COOLDOWN_MS);
    recoveryAttemptsRef.current = 0;

    const unlocked = await SpatialContextManager.attemptManualRecoveryRelease(teardownTimeoutMs);
    if (!unlocked) {
      setFallbackReason("release-failed");
      return;
    }
    setFallbackReason(null);
    setRetryEpoch((prev) => prev + 1);
  }, [cooldownUntil, teardownTimeoutMs]);

  const isMobile = viewport.lodTier === "mobile";
  const mobileSheetExpanded = Boolean(mobileSheet) && isMobile && sheetSnap === "expanded";
  const isPaused = tabHidden || !inViewport || restoring || mobileSheetExpanded;

  // Under prefers-reduced-motion, keep WebGL 3D mounted & static (frameloop="demand", NEVER CSS fallback)
  const effectiveFrameloop: "always" | "demand" | "never" = isPaused
    ? "never"
    : reducedMotion
      ? "demand"
      : desiredFrameloop;

  const activeMode: "webgl" | "restoring" | "css3d-fallback" =
    fallbackReason !== null
      ? "css3d-fallback"
      : restoring
        ? "restoring"
        : "webgl";

  React.useEffect(() => {
    onModeChange?.(activeMode);
  }, [activeMode, onModeChange]);

  return (
    <div
      ref={containerRef}
      data-testid="spatial-environment-shell"
      data-environment-id={environmentId}
      data-render-mode={activeMode}
      data-lod-tier={viewport.lodTier}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      className={cn(
        "relative flex h-full w-full flex-col overflow-hidden bg-[#060911]",
        className,
      )}
    >
      {/* Plane 0: Full-Viewport 3D Spatial Stage (or CSS 3D Non-WebGL Fallback) */}
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0 z-0" aria-hidden={activeMode === "webgl" ? "true" : undefined}>
          {fallbackReason !== null ? (
            <Css3DSpatialFallback
              environmentTitle={environmentTitle}
              reason={fallbackReason}
              assetId={fallbackAssetId}
              status={fallbackStatus}
              label={fallbackLabel}
              contentViewportClassName={fallbackViewportClassName}
              contentMaxWidthClassName={fallbackMaxWidthClassName}
              onRetry3D={fallbackReason !== "webgl-unsupported" ? () => void handleManualRetry() : undefined}
              retryDisabled={cooldownSeconds > 0}
              retryCooldownSeconds={cooldownSeconds}
              reducedMotion={reducedMotion}
            >
              {fallbackContent}
            </Css3DSpatialFallback>
          ) : hasOwnership ? (
            <SpatialSceneErrorBoundary
              key={retryEpoch}
              ownerId={ownerId}
              onErrorCaught={handleErrorBoundaryCatch}
            >
              <CanvasCreationBoundary ownerId={ownerId}>
                {renderScene({
                  ownerId,
                  lodTier: viewport.lodTier,
                  detailLevel: viewport.detailLevel,
                  dpr: viewport.dpr,
                  reducedMotion,
                  isPaused,
                  frameloop: effectiveFrameloop,
                  confirmNoContextAllocated,
                  registerRenderer,
                })}
              </CanvasCreationBoundary>
            </SpatialSceneErrorBoundary>
          ) : (
            <div
              role="status"
              aria-live="polite"
              className="flex h-full w-full items-center justify-center bg-[#060911] font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#7c8fa9]"
            >
              Initializing spatial context…
            </div>
          )}

          {/* Restoring overlay during bounded 3,000 ms webglcontextlost recovery */}
          {restoring && fallbackReason === null && (
            <div
              role="status"
              aria-live="polite"
              data-testid="webgl-restoring-banner"
              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#060911]/72 backdrop-blur-sm"
            >
              <div className="rounded-full border border-[#60a5fa]/35 bg-[#0e1525] px-4 py-2 font-mono-tech text-[11.5px] text-[#93c5fd] shadow-lg">
                Restoring 3D hardware context…
              </div>
            </div>
          )}
        </div>

        {/* Plane 1: Ambient Radial Edge Vignette for Floating HUD Legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 48%, rgba(6,9,17,0.72) 100%)",
          }}
        />

        {/* Plane 2 / Plane 3: Floating Spatial Chrome & Solid Analytical Wells */}
        {overlay && (
          <div className="pointer-events-none relative z-20 h-full w-full [&>*]:pointer-events-auto">
            {overlay}
          </div>
        )}
      </div>

      {/* Plane 4: Mobile Spatial Glass Bottom Sheet (<768px) */}
      {mobileSheet && isMobile && (
        <SpatialBottomSheet
          title={mobileSheet.title}
          subtitle={mobileSheet.subtitle}
          snap={sheetSnap}
          onSnapChange={setSheetSnap}
          headerRight={mobileSheet.headerRight}
        >
          {mobileSheet.content}
        </SpatialBottomSheet>
      )}
    </div>
  );
}
