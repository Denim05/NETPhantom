import type * as THREE from "three";
import { disposeObject3DResources } from "./scene-disposal";

/**
 * Approved Global Single-WebGL-Context Manager (ADR-033 / NP-P64-04 §3.1).
 *
 * Canonical Invariant:
 * "At any instant, NetPhantom permits no more than one active application WebGL
 * context globally, across all routes, transitions, ErrorBoundary replacements,
 * and recovery operations."
 *
 * Explicit Canvas Lifecycle (P0-02):
 *   idle -> ownership-granted -> canvas-creating -> renderer-registered
 *        -> teardown-started / stale-cleanup-pending -> context-release-confirmed -> idle
 *   (or -> release-failed [fail-closed] when context release cannot be confirmed)
 */

export const TEARDOWN_CONFIRMATION_TIMEOUT_MS = 500;
export const CONTEXT_RESTORE_TIMEOUT_MS = 3000;
export const MAX_AUTO_RECOVERY_ATTEMPTS = 2;
export const MANUAL_RETRY_COOLDOWN_MS = 5000;

export type SpatialGateState =
  | "idle"
  | "owned"
  | "tearing-down"
  | "stale-cleanup-pending"
  | "release-failed";

export type OwnershipLifecycleStage =
  | "idle"
  | "ownership-granted"
  | "canvas-creating"
  | "renderer-registered"
  | "teardown-started"
  | "context-release-confirmed"
  | "release-failed";

export type TeardownReason =
  | "unmount"
  | "error-boundary"
  | "context-loss-failed"
  | "static-mode";

export type GateBlockedReason = "release-failed" | "superseded";

export type CleanupStepName =
  | "stopRendering"
  | "disposeResources"
  | "disposeScene"
  | "disposeRenderer"
  | "forceContextLoss";

export interface CleanupStepError {
  step: CleanupStepName;
  message: string;
}

export interface ManagedWebGLRendererLike {
  dispose: () => void;
  forceContextLoss: () => void;
  getContext: () => { isContextLost: () => boolean } | null;
  domElement?: EventTarget | null;
}

export interface ManagedWebGLHandle {
  ownerId: string;
  gl: ManagedWebGLRendererLike;
  scene?: THREE.Object3D | null;
  stopRendering?: () => void;
  disposeResources?: () => void;
  intentionalTeardown: boolean;
}

export interface TeardownResult {
  released: boolean;
  reason: TeardownReason;
  confirmedBy:
    | "never-mounted-canvas"
    | "no-context-allocated-proof"
    | "sync-isContextLost"
    | "event-and-isContextLost"
    | "pending-canvas-timeout"
    | "timeout"
    | "error";
  elapsedMs: number;
  errorMessage?: string;
  cleanupErrors?: CleanupStepError[];
}

export interface SpatialContextSnapshot {
  activeWebGLOwnerId: string | null;
  teardownInProgress: boolean;
  staleCleanupInProgress: boolean;
  /** True ONLY when an active owner is currently permitted to render (strictly false during teardown, stale cleanup, or release-failed) */
  renderingPermitted: boolean;
  gateState: SpatialGateState;
  lifecycleStage: OwnershipLifecycleStage;
  waitingCount: number;
  lastTeardownResult: TeardownResult | null;
}

interface WaitingRequest {
  ownerId: string;
  mountToken: number;
  onGranted: () => void;
  onBlocked: (reason: GateBlockedReason) => void;
}

interface PendingInitResolver {
  ownerId: string;
  onLateHandle: (handle: ManagedWebGLHandle) => void;
  onProvenNoContext: () => void;
}

interface HandleCleanupTracker {
  renderingStopped: boolean;
  resourcesDisposed: boolean;
  sceneDisposed: boolean;
  rendererDisposed: boolean;
}

type SnapshotListener = (snapshot: SpatialContextSnapshot) => void;

function runIsolatedStep(
  step: CleanupStepName,
  fn: (() => void) | undefined,
  errors: CleanupStepError[],
): boolean {
  if (!fn) return true;
  try {
    fn();
    return true;
  } catch (err) {
    errors.push({
      step,
      message: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

function isHandleConfirmedLost(handle: ManagedWebGLHandle): boolean {
  try {
    const ctx = handle.gl.getContext();
    return ctx !== null && ctx.isContextLost() === true;
  } catch {
    return false;
  }
}

class SpatialContextManagerImpl {
  private activeWebGLOwnerId: string | null = null;
  private teardownInProgress = false;
  private gateState: SpatialGateState = "idle";
  private lifecycleStage: OwnershipLifecycleStage = "idle";
  private activeHandle: ManagedWebGLHandle | null = null;
  private waitingQueue: WaitingRequest[] = [];
  private monotonicToken = 0;
  private lastTeardownResult: TeardownResult | null = null;
  private listeners = new Set<SnapshotListener>();
  private activeTeardownPromise: Promise<TeardownResult> | null = null;
  private pendingInitResolver: PendingInitResolver | null = null;
  private unconfirmedStaleHandles = new Set<ManagedWebGLHandle>();
  private staleCleanupInProgress = false;
  private activeStaleCleanupPromise: Promise<TeardownResult> | null = null;
  private activeManualRecoveryPromise: Promise<boolean> | null = null;
  private cleanupTrackers = new WeakMap<ManagedWebGLHandle, HandleCleanupTracker>();

  private getTracker(handle: ManagedWebGLHandle): HandleCleanupTracker {
    let tracker = this.cleanupTrackers.get(handle);
    if (!tracker) {
      tracker = {
        renderingStopped: false,
        resourcesDisposed: false,
        sceneDisposed: false,
        rendererDisposed: false,
      };
      this.cleanupTrackers.set(handle, tracker);
    }
    return tracker;
  }

  public getSnapshot(): SpatialContextSnapshot {
    const renderingPermitted =
      this.gateState === "owned" &&
      this.activeWebGLOwnerId !== null &&
      !this.teardownInProgress &&
      !this.staleCleanupInProgress &&
      this.unconfirmedStaleHandles.size === 0;

    return {
      activeWebGLOwnerId: this.activeWebGLOwnerId,
      teardownInProgress: this.teardownInProgress,
      staleCleanupInProgress: this.staleCleanupInProgress,
      renderingPermitted,
      gateState: this.gateState,
      lifecycleStage: this.lifecycleStage,
      waitingCount: this.waitingQueue.length,
      lastTeardownResult: this.lastTeardownResult,
    };
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  /**
   * Step 1 of lifecycle: Request exclusive global WebGL context ownership.
   * - Fail-closed if gateState === "release-failed".
   * - Grants immediately only when idle and no stale cleanup is active.
   * - Otherwise enqueues with monotonic mountToken.
   */
  public requestOwnership(
    ownerId: string,
    callbacks: {
      onGranted: () => void;
      onBlocked: (reason: GateBlockedReason) => void;
    },
  ): { mountToken: number; grantedImmediately: boolean } {
    const mountToken = ++this.monotonicToken;

    if (this.gateState === "release-failed") {
      callbacks.onBlocked("release-failed");
      return { mountToken, grantedImmediately: false };
    }

    if (
      this.activeWebGLOwnerId === null &&
      !this.teardownInProgress &&
      !this.staleCleanupInProgress &&
      this.unconfirmedStaleHandles.size === 0 &&
      this.gateState === "idle"
    ) {
      this.activeWebGLOwnerId = ownerId;
      this.gateState = "owned";
      this.lifecycleStage = "ownership-granted";
      this.emit();
      callbacks.onGranted();
      return { mountToken, grantedImmediately: true };
    }

    if (
      this.activeWebGLOwnerId === ownerId &&
      !this.teardownInProgress &&
      !this.staleCleanupInProgress &&
      this.gateState === "owned"
    ) {
      callbacks.onGranted();
      return { mountToken, grantedImmediately: true };
    }

    this.waitingQueue.push({
      ownerId,
      mountToken,
      onGranted: callbacks.onGranted,
      onBlocked: callbacks.onBlocked,
    });
    this.emit();
    return { mountToken, grantedImmediately: false };
  }

  /**
   * Step 2 of lifecycle: Explicitly mark that Canvas creation/mounting has started
   * for the active owner. Distinguishes a shell that never mounted a Canvas from one
   * whose Canvas/renderer initialization is in-flight.
   */
  public markCanvasCreationStarted(ownerId: string): boolean {
    if (
      this.activeWebGLOwnerId !== ownerId ||
      this.teardownInProgress ||
      this.gateState !== "owned"
    ) {
      return false;
    }
    if (this.lifecycleStage === "ownership-granted") {
      this.lifecycleStage = "canvas-creating";
      this.emit();
    }
    return true;
  }

  /**
   * Explicit proof that Canvas/renderer initialization aborted BEFORE allocating
   * any browser WebGL context (e.g., Canvas threw synchronously prior to getContext).
   */
  public confirmNoContextAllocated(ownerId: string): boolean {
    if (this.activeWebGLOwnerId !== ownerId || this.activeHandle !== null) {
      return false;
    }
    if (this.pendingInitResolver && this.pendingInitResolver.ownerId === ownerId) {
      const resolver = this.pendingInitResolver;
      this.pendingInitResolver = null;
      resolver.onProvenNoContext();
      return true;
    }
    if (this.lifecycleStage === "canvas-creating") {
      this.lifecycleStage = "ownership-granted";
      this.emit();
      return true;
    }
    return false;
  }

  /**
   * Cancels a queued waiter (e.g., Route B unmounting before Route A finishes teardown).
   */
  public cancelWaiter(ownerId: string, mountToken: number): void {
    const before = this.waitingQueue.length;
    this.waitingQueue = this.waitingQueue.filter(
      (req) => !(req.ownerId === ownerId && req.mountToken === mountToken),
    );
    if (this.waitingQueue.length !== before) {
      this.emit();
    }
  }

  /**
   * Step 3 of lifecycle: Register the live WebGL renderer handle for the current owner.
   */
  public registerContextHandle(
    ownerId: string,
    handle: Omit<ManagedWebGLHandle, "ownerId" | "intentionalTeardown">,
  ): boolean {
    const fullHandle: ManagedWebGLHandle = {
      ...handle,
      ownerId,
      intentionalTeardown: false,
    };

    // Case A: Late onCreated arriving while teardown is awaiting this pending Canvas
    if (
      this.activeWebGLOwnerId === ownerId &&
      this.teardownInProgress &&
      this.pendingInitResolver &&
      this.pendingInitResolver.ownerId === ownerId
    ) {
      this.activeHandle = fullHandle;
      const resolver = this.pendingInitResolver;
      this.pendingInitResolver = null;
      resolver.onLateHandle(fullHandle);
      return false;
    }

    // Case B: Late onCreated arriving AFTER pending-canvas teardown already failed closed
    if (
      this.activeWebGLOwnerId === ownerId &&
      this.gateState === "release-failed" &&
      this.activeHandle === null
    ) {
      this.activeHandle = fullHandle;
      void this.disposeHandleAndConfirm(
        fullHandle,
        "unmount",
        TEARDOWN_CONFIRMATION_TIMEOUT_MS,
      ).then((res) => {
        if (res.released && this.unconfirmedStaleHandles.size === 0) {
          this.completeRelease(res);
        }
      });
      return false;
    }

    // Case C (P0): Stray/stale callback from a non-owner (after ownership transfer,
    // after previous teardown, or during rapid A -> B -> C transitions).
    if (this.activeWebGLOwnerId !== ownerId || this.gateState !== "owned") {
      this.handleStaleRendererCallback(fullHandle);
      return false;
    }

    this.activeHandle = fullHandle;
    this.lifecycleStage = "renderer-registered";
    this.emit();
    return true;
  }

  public isIntentionalTeardown(ownerId: string): boolean {
    return Boolean(
      this.activeHandle &&
        this.activeHandle.ownerId === ownerId &&
        this.activeHandle.intentionalTeardown,
    );
  }

  /**
   * Mandatory 7-Step Fail-Closed Context-Release Teardown Barrier.
   */
  public async beginTeardown(
    ownerId: string,
    reason: TeardownReason = "unmount",
    timeoutMs: number = TEARDOWN_CONFIRMATION_TIMEOUT_MS,
  ): Promise<TeardownResult> {
    if (this.activeWebGLOwnerId !== ownerId) {
      return {
        released: true,
        reason,
        confirmedBy: "never-mounted-canvas",
        elapsedMs: 0,
      };
    }

    if (this.gateState === "release-failed" && this.lastTeardownResult) {
      return this.lastTeardownResult;
    }

    if (this.gateState === "stale-cleanup-pending" && this.activeStaleCleanupPromise) {
      return this.activeStaleCleanupPromise;
    }

    if (this.activeTeardownPromise && this.teardownInProgress) {
      return this.activeTeardownPromise;
    }

    const run = this.executeTeardownBarrier(ownerId, reason, timeoutMs);
    this.activeTeardownPromise = run;
    try {
      return await run;
    } finally {
      if (this.activeTeardownPromise === run) {
        this.activeTeardownPromise = null;
      }
    }
  }

  private async executeTeardownBarrier(
    ownerId: string,
    reason: TeardownReason,
    timeoutMs: number,
  ): Promise<TeardownResult> {
    const startMs = Date.now();
    const stageAtEntry = this.lifecycleStage;
    this.teardownInProgress = true;
    this.gateState = "tearing-down";
    this.lifecycleStage = "teardown-started";
    this.emit();

    const handle =
      this.activeHandle && this.activeHandle.ownerId === ownerId ? this.activeHandle : null;

    if (!handle && stageAtEntry === "ownership-granted") {
      const result: TeardownResult = {
        released: true,
        reason,
        confirmedBy: "never-mounted-canvas",
        elapsedMs: Date.now() - startMs,
      };
      this.completeRelease(result);
      return result;
    }

    if (!handle) {
      const pendingOutcome = await this.awaitPendingCanvasResolution(ownerId, timeoutMs);
      if (pendingOutcome.kind === "late-handle") {
        const elapsedBeforeHandle = Date.now() - startMs;
        const remainingTimeout = Math.max(50, timeoutMs - elapsedBeforeHandle);
        const res = await this.disposeHandleAndConfirm(
          pendingOutcome.handle,
          reason,
          remainingTimeout,
          startMs,
        );
        if (res.released) {
          this.completeRelease(res);
        } else {
          this.failClosed(res);
        }
        return res;
      }

      if (pendingOutcome.kind === "proven-no-context") {
        const result: TeardownResult = {
          released: true,
          reason,
          confirmedBy: "no-context-allocated-proof",
          elapsedMs: Date.now() - startMs,
        };
        this.completeRelease(result);
        return result;
      }

      const failResult: TeardownResult = {
        released: false,
        reason,
        confirmedBy: "pending-canvas-timeout",
        elapsedMs: Date.now() - startMs,
        errorMessage: `WebGL teardown timed out after ${timeoutMs}ms while Canvas creation was still pending (no renderer handle or no-context proof received).`,
      };
      this.failClosed(failResult);
      return failResult;
    }

    const res = await this.disposeHandleAndConfirm(handle, reason, timeoutMs, startMs);
    if (res.released) {
      this.completeRelease(res);
    } else {
      this.failClosed(res);
    }
    return res;
  }

  private awaitPendingCanvasResolution(
    ownerId: string,
    timeoutMs: number,
  ): Promise<
    | { kind: "late-handle"; handle: ManagedWebGLHandle }
    | { kind: "proven-no-context" }
    | { kind: "timeout" }
  > {
    return new Promise((resolve) => {
      let settled = false;

      const finish = (
        outcome:
          | { kind: "late-handle"; handle: ManagedWebGLHandle }
          | { kind: "proven-no-context" }
          | { kind: "timeout" },
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.pendingInitResolver?.ownerId === ownerId) {
          this.pendingInitResolver = null;
        }
        resolve(outcome);
      };

      this.pendingInitResolver = {
        ownerId,
        onLateHandle: (handle) => finish({ kind: "late-handle", handle }),
        onProvenNoContext: () => finish({ kind: "proven-no-context" }),
      };

      const timer = setTimeout(() => {
        finish({ kind: "timeout" });
      }, timeoutMs);
    });
  }

  /**
   * Executes every cleanup step with isolated exception handling and idempotency tracking.
   * One failing callback (e.g. stopRendering, disposeResources, scene disposal, gl.dispose,
   * or forceContextLoss) NEVER skips subsequent independent cleanup steps.
   */
  private runIsolatedCleanupSteps(
    handle: ManagedWebGLHandle,
    skipStopRendering: boolean = false,
  ): CleanupStepError[] {
    const errors: CleanupStepError[] = [];
    const tracker = this.getTracker(handle);

    // Step 1: Attempt stopRendering() safely without aborting later cleanup (idempotent once succeeded)
    if (!skipStopRendering && !tracker.renderingStopped) {
      const ok = runIsolatedStep("stopRendering", handle.stopRendering, errors);
      if (ok) tracker.renderingStopped = true;
    }

    // Step 2: Attempt disposeResources() independently (idempotent once succeeded)
    if (!tracker.resourcesDisposed) {
      const ok = runIsolatedStep("disposeResources", handle.disposeResources, errors);
      if (ok) tracker.resourcesDisposed = true;
    }

    // Step 3: Attempt scene-resource disposal independently (idempotent once succeeded)
    if (handle.scene && !tracker.sceneDisposed) {
      const scene = handle.scene;
      const ok = runIsolatedStep(
        "disposeScene",
        () => {
          disposeObject3DResources(scene);
        },
        errors,
      );
      if (ok) tracker.sceneDisposed = true;
    }

    // Step 4: Attempt gl.dispose() independently (idempotent once succeeded)
    if (!tracker.rendererDisposed) {
      const ok = runIsolatedStep(
        "disposeRenderer",
        () => {
          handle.gl.dispose();
        },
        errors,
      );
      if (ok) tracker.rendererDisposed = true;
    }

    // Step 5: Always mark intentionalTeardown before requesting context loss
    handle.intentionalTeardown = true;

    // Step 6: Attempt gl.forceContextLoss() independently if context is not yet confirmed lost
    if (!isHandleConfirmedLost(handle)) {
      runIsolatedStep(
        "forceContextLoss",
        () => {
          handle.gl.forceContextLoss();
        },
        errors,
      );
    }

    return errors;
  }

  /**
   * Structured teardown + confirmation helper.
   *
   * Confirmation strictly requires `getContext() !== null && isContextLost() === true`.
   * Cleanup errors are always recorded in `cleanupErrors` and `errorMessage` and never
   * silently swallowed, nor do they bypass actual context-loss confirmation.
   */
  private async disposeHandleAndConfirm(
    handle: ManagedWebGLHandle,
    reason: TeardownReason,
    timeoutMs: number,
    startMs: number = Date.now(),
    skipStopRendering: boolean = false,
  ): Promise<TeardownResult> {
    const errors = this.runIsolatedCleanupSteps(handle, skipStopRendering);
    const confirmation = await this.confirmContextLost(handle, timeoutMs);
    const elapsedMs = Date.now() - startMs;

    const errorSummary =
      errors.length > 0
        ? errors.map((e) => `${e.step}: ${e.message}`).join("; ")
        : undefined;

    if (confirmation.confirmed) {
      this.lifecycleStage = "context-release-confirmed";
      return {
        released: true,
        reason,
        confirmedBy: confirmation.via,
        elapsedMs,
        ...(errorSummary ? { errorMessage: `Confirmed lost with cleanup warnings (${errorSummary})` } : {}),
        ...(errors.length > 0 ? { cleanupErrors: errors } : {}),
      };
    }

    return {
      released: false,
      reason,
      confirmedBy: errors.length > 0 ? "error" : "timeout",
      elapsedMs,
      errorMessage: errorSummary
        ? `WebGL context-release unconfirmed after ${timeoutMs}ms (cleanup errors: ${errorSummary}).`
        : `WebGL context-release confirmation timed out after ${timeoutMs}ms (isContextLost() remained false).`,
      ...(errors.length > 0 ? { cleanupErrors: errors } : {}),
    };
  }

  private confirmContextLost(
    handle: ManagedWebGLHandle,
    timeoutMs: number,
  ): Promise<{
    confirmed: boolean;
    via: "sync-isContextLost" | "event-and-isContextLost" | "timeout";
  }> {
    if (isHandleConfirmedLost(handle)) {
      return Promise.resolve({ confirmed: true, via: "sync-isContextLost" });
    }

    return new Promise((resolve) => {
      let settled = false;
      const domEl = handle.gl.domElement ?? null;

      const finish = (
        confirmed: boolean,
        via: "event-and-isContextLost" | "timeout",
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        clearInterval(pollId);
        if (domEl && typeof domEl.removeEventListener === "function") {
          domEl.removeEventListener("webglcontextlost", onLostEvent);
        }
        resolve({ confirmed, via });
      };

      const onLostEvent = () => {
        if (isHandleConfirmedLost(handle)) {
          finish(true, "event-and-isContextLost");
        }
      };

      if (domEl && typeof domEl.addEventListener === "function") {
        domEl.addEventListener("webglcontextlost", onLostEvent);
      }

      const pollId = setInterval(() => {
        if (isHandleConfirmedLost(handle)) {
          finish(true, "event-and-isContextLost");
        }
      }, 25);

      const timeoutId = setTimeout(() => {
        if (isHandleConfirmedLost(handle)) {
          finish(true, "event-and-isContextLost");
        } else {
          finish(false, "timeout");
        }
      }, timeoutMs);
    });
  }

  private completeRelease(result: TeardownResult): void {
    this.activeWebGLOwnerId = null;
    this.activeHandle = null;
    this.pendingInitResolver = null;
    this.teardownInProgress = false;
    this.staleCleanupInProgress = false;
    this.gateState = "idle";
    this.lifecycleStage = "idle";
    this.lastTeardownResult = result;

    if (this.waitingQueue.length > 0) {
      const next = this.waitingQueue.pop()!;
      const superseded = this.waitingQueue.splice(0, this.waitingQueue.length);
      for (const stale of superseded) {
        stale.onBlocked("superseded");
      }
      this.activeWebGLOwnerId = next.ownerId;
      this.gateState = "owned";
      this.lifecycleStage = "ownership-granted";
      this.emit();
      next.onGranted();
      return;
    }

    this.emit();
  }

  private failClosed(result: TeardownResult): void {
    this.teardownInProgress = false;
    this.staleCleanupInProgress = false;
    this.pendingInitResolver = null;
    this.gateState = "release-failed";
    this.lifecycleStage = "release-failed";
    this.lastTeardownResult = result;

    const blockedWaiters = this.waitingQueue.splice(0, this.waitingQueue.length);
    this.emit();

    if (typeof console !== "undefined" && typeof console.warn === "function") {
      console.warn(
        "[NetPhantom SpatialContextManager] Fail-closed teardown barrier:",
        result.errorMessage,
      );
    }

    for (const waiter of blockedWaiters) {
      waiter.onBlocked("release-failed");
    }
  }

  public getPendingStaleCleanupPromise(): Promise<TeardownResult> | null {
    return this.activeStaleCleanupPromise;
  }

  /**
   * Fail-closed stale renderer cleanup with IMMEDIATE rendering revocation and
   * isolated step-by-step cleanup (P0).
   */
  private handleStaleRendererCallback(handle: ManagedWebGLHandle): void {
    const startMs = Date.now();
    this.unconfirmedStaleHandles.add(handle);

    const staleErrors = this.runIsolatedCleanupSteps(handle, false);
    const syncConfirmed = isHandleConfirmedLost(handle);

    if (syncConfirmed && staleErrors.length === 0) {
      this.unconfirmedStaleHandles.delete(handle);
      this.staleCleanupInProgress = this.unconfirmedStaleHandles.size > 0;
      const res: TeardownResult = {
        released: true,
        reason: "unmount",
        confirmedBy: "sync-isContextLost",
        elapsedMs: Date.now() - startMs,
      };
      this.lastTeardownResult = res;
      this.activeStaleCleanupPromise = Promise.resolve(res);
      this.emit();
      return;
    }

    // Revoke rendering permission BEFORE invoking any user-supplied lifecycle callback.
    // This guarantees the shell unmounts the active Canvas even if stopRendering throws.
    const prevActiveHandle = this.activeHandle;
    this.staleCleanupInProgress = true;
    this.gateState = "stale-cleanup-pending";
    this.lifecycleStage = "teardown-started";
    this.emit();

    // Run isolated cleanup on the previously active handle (stopRendering, disposeResources,
    // disposeScene, gl.dispose, forceContextLoss). If stopRendering throws, all remaining
    // cleanup operations STILL execute rather than being skipped!
    const activeCleanupErrors = prevActiveHandle
      ? this.runIsolatedCleanupSteps(prevActiveHandle, false)
      : [];
    const activeStopFailed = activeCleanupErrors.some((e) => e.step === "stopRendering");

    // If stopRendering() threw on the active renderer, fail closed immediately while
    // retaining any unconfirmed handles for safe, retryable manual recovery.
    if (activeStopFailed) {
      if (isHandleConfirmedLost(handle)) {
        this.unconfirmedStaleHandles.delete(handle);
      }
      const allErrors = [...staleErrors, ...activeCleanupErrors];
      const failResult: TeardownResult = {
        released: false,
        reason: "unmount",
        confirmedBy: "error",
        elapsedMs: Date.now() - startMs,
        errorMessage: `Active WebGL renderer stopRendering() failed during stale cleanup: ${allErrors.map((e) => `${e.step}: ${e.message}`).join("; ")}`,
        cleanupErrors: allErrors,
      };
      this.activeStaleCleanupPromise = Promise.resolve(failResult);
      this.failClosed(failResult);
      return;
    }

    // Confirm context loss on both the stale handle and any previously active handle
    const staleConfirmPromise = this.confirmContextLost(
      handle,
      TEARDOWN_CONFIRMATION_TIMEOUT_MS,
    );
    const activeConfirmPromise = prevActiveHandle
      ? this.confirmContextLost(prevActiveHandle, TEARDOWN_CONFIRMATION_TIMEOUT_MS)
      : Promise.resolve<{
          confirmed: boolean;
          via: "sync-isContextLost" | "event-and-isContextLost" | "timeout";
        }>({ confirmed: true, via: "sync-isContextLost" });

    const run = Promise.all([staleConfirmPromise, activeConfirmPromise]).then(
      ([staleConfirmation, activeConfirmation]): TeardownResult => {
        const elapsedMs = Date.now() - startMs;
        const allErrors = [...staleErrors, ...activeCleanupErrors];

        if (staleConfirmation.confirmed) {
          this.unconfirmedStaleHandles.delete(handle);
        }

        if (staleConfirmation.confirmed && activeConfirmation.confirmed) {
          this.staleCleanupInProgress = this.unconfirmedStaleHandles.size > 0;
          const res: TeardownResult = {
            released: true,
            reason: "unmount",
            confirmedBy: staleConfirmation.via,
            elapsedMs,
            ...(allErrors.length > 0 ? { cleanupErrors: allErrors } : {}),
          };
          if (!this.staleCleanupInProgress) {
            this.completeRelease(res);
          } else {
            this.lastTeardownResult = res;
            this.emit();
          }
          return res;
        }

        const failResult: TeardownResult = {
          released: false,
          reason: "unmount",
          confirmedBy: allErrors.length > 0 ? "error" : "timeout",
          elapsedMs,
          errorMessage: !staleConfirmation.confirmed
            ? `Stale WebGL renderer (${handle.ownerId}) failed to confirm isContextLost() within ${TEARDOWN_CONFIRMATION_TIMEOUT_MS}ms.`
            : `Active WebGL renderer failed to confirm context release during stale-cleanup recovery.`,
          ...(allErrors.length > 0 ? { cleanupErrors: allErrors } : {}),
        };
        this.failClosed(failResult);
        return failResult;
      },
    );

    this.activeStaleCleanupPromise = run;
  }

  /**
   * Serialized, retryable, idempotent manual recovery release.
   *
   * - Concurrent calls share the same in-flight promise (zero duplicate unsafe disposal or races).
   * - Isolated step-by-step cleanup ensures a throwing stopRendering() or partial failure never
   *   prevents gl.dispose(), forceContextLoss(), or context-loss confirmation on retry.
   * - Never removes a handle from unconfirmedStaleHandles until getContext() !== null &&
   *   isContextLost() === true is confirmed.
   * - Calls completeRelease() ONLY after every outstanding handle is confirmed lost.
   */
  public async attemptManualRecoveryRelease(
    timeoutMs: number = TEARDOWN_CONFIRMATION_TIMEOUT_MS,
  ): Promise<boolean> {
    if (this.activeManualRecoveryPromise) {
      return this.activeManualRecoveryPromise;
    }

    if (
      this.gateState === "idle" &&
      this.activeWebGLOwnerId === null &&
      this.unconfirmedStaleHandles.size === 0
    ) {
      return true;
    }
    if (this.gateState !== "release-failed") {
      return false;
    }

    const run = this.executeManualRecovery(timeoutMs);
    this.activeManualRecoveryPromise = run;
    try {
      return await run;
    } finally {
      if (this.activeManualRecoveryPromise === run) {
        this.activeManualRecoveryPromise = null;
      }
    }
  }

  private async executeManualRecovery(timeoutMs: number): Promise<boolean> {
    const startMs = Date.now();
    const collectedErrors: CleanupStepError[] = [];

    // 1. Retry cleanup & confirm every unconfirmed stale handle independently
    for (const staleHandle of Array.from(this.unconfirmedStaleHandles)) {
      const res = await this.disposeHandleAndConfirm(staleHandle, "unmount", timeoutMs, startMs);
      if (res.cleanupErrors) collectedErrors.push(...res.cleanupErrors);
      if (!res.released) {
        this.lastTeardownResult = res;
        this.emit();
        return false;
      }
      // Remove ONLY after actual context-loss confirmation succeeded
      this.unconfirmedStaleHandles.delete(staleHandle);
    }

    // 2. If activeWebGLOwnerId exists with no handle (pending Canvas timed out),
    //    we still cannot prove no context was allocated -> remain fail-closed.
    const handle = this.activeHandle;
    if (this.activeWebGLOwnerId !== null && !handle) {
      return false;
    }

    // 3. Retry cleanup & confirm activeHandle if present
    if (handle) {
      const res = await this.disposeHandleAndConfirm(handle, "unmount", timeoutMs, startMs);
      if (res.cleanupErrors) collectedErrors.push(...res.cleanupErrors);
      if (!res.released) {
        this.lastTeardownResult = res;
        this.emit();
        return false;
      }
      this.completeRelease({
        ...res,
        ...(collectedErrors.length > 0 ? { cleanupErrors: collectedErrors } : {}),
      });
      return true;
    }

    // 4. All outstanding stale handles are confirmed lost and no activeHandle remains
    this.completeRelease({
      released: true,
      reason: "unmount",
      confirmedBy: "sync-isContextLost",
      elapsedMs: Date.now() - startMs,
      ...(collectedErrors.length > 0 ? { cleanupErrors: collectedErrors } : {}),
    });
    return true;
  }

  /**
   * Resets singleton state strictly for isolated unit tests.
   */
  public resetForTests(): void {
    this.activeWebGLOwnerId = null;
    this.teardownInProgress = false;
    this.gateState = "idle";
    this.lifecycleStage = "idle";
    this.activeHandle = null;
    this.waitingQueue = [];
    this.monotonicToken = 0;
    this.lastTeardownResult = null;
    this.activeTeardownPromise = null;
    this.pendingInitResolver = null;
    this.unconfirmedStaleHandles.clear();
    this.staleCleanupInProgress = false;
    this.activeStaleCleanupPromise = null;
    this.activeManualRecoveryPromise = null;
    this.cleanupTrackers = new WeakMap();
    this.listeners.clear();
  }
}

export const SpatialContextManager = new SpatialContextManagerImpl();
