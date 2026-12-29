/**
 * Deterministic, Exception-Safe Resource Ownership & Lifecycle Controller for `OverviewCommandScene`.
 *
 * Separates:
 *  1. Persistent scene-scoped resources (PBR materials, chamber materials, static geometries,
 *     and the bounded HardwareGeometryPool) — survive ALL responsive LOD transitions and are
 *     disposed idempotently ONLY at final scene teardown.
 *  2. Responsive LOD geometry set (`deviceRim`, `probeRim`) — swapped when `isMobileLod`
 *     changes; replaced geometries are disposed strictly ONCE after React commits the new
 *     geometries, and manager-driven teardown ALWAYS accesses the latest live set.
 *  3. Key directional-light shadow render target (`map` + `mapPass`) — safely disposed on
 *     mobile LOD transition (or shadowSize resize) and on final teardown with independent
 *     exception isolation so a shadow failure never blocks other cleanup.
 *  4. Exception-safe teardown & retry — `finalize()` attempts every independent resource
 *     even if an earlier `dispose()` throws, records only successfully disposed objects in
 *     `disposedObjects`, sets `finalized = true` ONLY when zero errors remain, and allows
 *     safe retry of failed resources without double-disposing already-disposed ones.
 */

export interface DisposableResource {
  dispose(): void;
}

export interface ResourceDisposalError {
  resourceName: string;
  message: string;
}

export interface ShadowReleaseResult {
  releasedAny: boolean;
  errors: ResourceDisposalError[];
}

export interface FinalizeResult {
  completed: boolean;
  errors: ResourceDisposalError[];
}

export interface ResponsiveGeometrySet<
  TDeviceRim extends DisposableResource = DisposableResource,
  TProbeRim extends DisposableResource = DisposableResource,
> {
  lodKey: "desktop" | "mobile";
  deviceRim: TDeviceRim;
  probeRim: TProbeRim;
}

export interface ShadowMapTargetLike {
  dispose(): void;
}

export interface DirectionalLightShadowLike {
  map: ShadowMapTargetLike | null;
  mapPass?: ShadowMapTargetLike | null;
  needsUpdate: boolean;
  mapSize?: { set(width: number, height: number): unknown };
}

export interface DirectionalLightLike {
  castShadow: boolean;
  shadow: DirectionalLightShadowLike;
}

export interface OverviewPersistentResources<
  TPbr extends DisposableResource = DisposableResource,
  TChamber extends DisposableResource = DisposableResource,
  TPrism extends DisposableResource = DisposableResource,
  TLed extends DisposableResource = DisposableResource,
  THwPool extends DisposableResource = DisposableResource,
> {
  pbrMaterials: TPbr;
  chamberMaterials: TChamber;
  probePrismGeo: TPrism;
  ledSphereGeo: TLed;
  hardwareGeometryPool: THwPool;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Exception-safe release of obsolete shadow render targets on a directional light
 * (`shadow.map` and auxiliary `shadow.mapPass` attempted independently).
 *
 * - Only clears `map` / `mapPass` to `null` AFTER its `dispose()` succeeds so a failed
 *   target can be retried cleanly without double-disposing a target that succeeded.
 * - Idempotent: safe to call repeatedly when targets are already `null`.
 */
export function releaseDirectionalLightShadowTargets(
  light: DirectionalLightLike | null | undefined,
  options?: { nextShadowSize?: number; enableShadows?: boolean },
): ShadowReleaseResult {
  const errors: ResourceDisposalError[] = [];
  if (!light || !light.shadow) {
    return { releasedAny: false, errors };
  }

  let releasedAny = false;

  if (light.shadow.map) {
    try {
      light.shadow.map.dispose();
      light.shadow.map = null;
      releasedAny = true;
    } catch (err) {
      errors.push({ resourceName: "directionalLight.shadow.map", message: errorMessage(err) });
    }
  }

  if (light.shadow.mapPass) {
    try {
      light.shadow.mapPass.dispose();
      light.shadow.mapPass = null;
      releasedAny = true;
    } catch (err) {
      errors.push({ resourceName: "directionalLight.shadow.mapPass", message: errorMessage(err) });
    }
  }

  try {
    if (options?.nextShadowSize !== undefined && light.shadow.mapSize) {
      light.shadow.mapSize.set(options.nextShadowSize, options.nextShadowSize);
    }
    if (options?.enableShadows !== undefined) {
      light.castShadow = options.enableShadows;
      light.shadow.needsUpdate = options.enableShadows;
    } else {
      light.shadow.needsUpdate = false;
    }
  } catch (err) {
    errors.push({ resourceName: "directionalLight.shadow.config", message: errorMessage(err) });
  }

  return { releasedAny, errors };
}

export class OverviewSceneResourceOwner<
  TPbr extends DisposableResource = DisposableResource,
  TChamber extends DisposableResource = DisposableResource,
  TPrism extends DisposableResource = DisposableResource,
  TLed extends DisposableResource = DisposableResource,
  THwPool extends DisposableResource = DisposableResource,
  TDeviceRim extends DisposableResource = DisposableResource,
  TProbeRim extends DisposableResource = DisposableResource,
> {
  readonly persistent: OverviewPersistentResources<TPbr, TChamber, TPrism, TLed, THwPool>;
  private currentResponsive: ResponsiveGeometrySet<TDeviceRim, TProbeRim>;
  private readonly disposedObjects = new WeakSet<DisposableResource>();
  private readonly pendingReplacedDisposals = new Set<DisposableResource>();
  private keyLight: DirectionalLightLike | null = null;
  private managerRegistered = false;
  private finalized = false;
  private lastDisposalErrors: ResourceDisposalError[] = [];

  /**
   * Stable teardown callback bound once at construction for `SpatialContextManager`.
   *
   * Runs exception-safe `finalize()` across ALL independent resources; if any resource
   * fails to dispose, throws an Error so `SpatialContextManager`'s `runIsolatedStep`
   * records the cleanup error, leaves `resourcesDisposed = false` for retry/recovery,
   * and still continues with `gl.dispose()` + `forceContextLoss()` + 500ms confirmation.
   */
  readonly disposeAll: () => void;

  constructor(
    persistent: OverviewPersistentResources<TPbr, TChamber, TPrism, TLed, THwPool>,
    initialResponsive: ResponsiveGeometrySet<TDeviceRim, TProbeRim>,
  ) {
    this.persistent = persistent;
    this.currentResponsive = initialResponsive;
    this.disposeAll = () => {
      const result = this.finalize();
      if (!result.completed) {
        const detail = result.errors.map((e) => `${e.resourceName}: ${e.message}`).join("; ");
        throw new Error(`OverviewSceneResourceOwner teardown incomplete (${result.errors.length} error(s)): ${detail}`);
      }
    };
  }

  get responsive(): ResponsiveGeometrySet<TDeviceRim, TProbeRim> {
    return this.currentResponsive;
  }

  get isManagerOwned(): boolean {
    return this.managerRegistered;
  }

  /**
   * Strictly true ONLY when every owned resource has been successfully disposed with 0 errors.
   */
  get isDisposed(): boolean {
    return this.finalized;
  }

  get lastErrors(): readonly ResourceDisposalError[] {
    return this.lastDisposalErrors;
  }

  get pendingReplacedCount(): number {
    return this.pendingReplacedDisposals.size;
  }

  private isActiveResponsiveGeometry(resource: DisposableResource): boolean {
    return (
      resource === this.currentResponsive.deviceRim ||
      resource === this.currentResponsive.probeRim
    );
  }

  attachKeyDirectionalLight(light: DirectionalLightLike | null): void {
    this.keyLight = light;
  }

  markManagerRegistered(): void {
    this.managerRegistered = true;
  }

  /**
   * Attempts `resource.dispose()` safely, recording the resource in `disposedObjects`
   * ONLY upon success so failed resources remain eligible for safe retry without
   * double-disposing resources that already succeeded.
   */
  private disposeOnceSafe(
    resource: DisposableResource | null | undefined,
    resourceName: string,
    errors: ResourceDisposalError[],
  ): boolean {
    if (!resource || this.disposedObjects.has(resource)) {
      return false;
    }
    try {
      resource.dispose();
      this.disposedObjects.add(resource);
      return true;
    } catch (err) {
      errors.push({ resourceName, message: errorMessage(err) });
      return false;
    }
  }

  /**
   * Updates the active responsive geometry set without disposing the previous set yet.
   * Returns the replaced set (if any) so the caller can dispose it in a post-commit
   * `useEffect` ONLY once meshes are bound to the new geometries.
   */
  stageResponsiveGeometries(
    next: ResponsiveGeometrySet<TDeviceRim, TProbeRim>,
  ): ResponsiveGeometrySet<TDeviceRim, TProbeRim> | null {
    if (this.finalized) {
      const errors: ResourceDisposalError[] = [];
      this.disposeOnceSafe(next.deviceRim, "staged.deviceRim", errors);
      if (!this.disposedObjects.has(next.deviceRim)) {
        this.pendingReplacedDisposals.add(next.deviceRim);
      }
      this.disposeOnceSafe(next.probeRim, "staged.probeRim", errors);
      if (!this.disposedObjects.has(next.probeRim)) {
        this.pendingReplacedDisposals.add(next.probeRim);
      }
      if (errors.length > 0) {
        this.lastDisposalErrors = errors;
        this.finalized = false;
      }
      return null;
    }
    if (this.currentResponsive === next) {
      return null;
    }
    const previous = this.currentResponsive;
    this.currentResponsive = next;
    return previous;
  }

  /**
   * Retries disposal of any previously replaced responsive geometries whose earlier
   * `dispose()` threw. Never retries already-succeeded resources and never disposes
   * geometries belonging to the currently active responsive set.
   */
  retryPendingReplacedDisposals(): FinalizeResult {
    const errors: ResourceDisposalError[] = [];
    for (const resource of Array.from(this.pendingReplacedDisposals)) {
      if (this.isActiveResponsiveGeometry(resource)) {
        continue;
      }
      if (this.disposedObjects.has(resource)) {
        this.pendingReplacedDisposals.delete(resource);
        continue;
      }
      this.disposeOnceSafe(resource, "pendingReplaced.geometry", errors);
      if (this.disposedObjects.has(resource)) {
        this.pendingReplacedDisposals.delete(resource);
      }
    }
    if (errors.length > 0) {
      this.lastDisposalErrors = errors;
    }
    return {
      completed: errors.length === 0 && this.pendingReplacedDisposals.size === 0,
      errors,
    };
  }

  /**
   * Disposes a previously replaced responsive geometry set strictly once,
   * refusing to dispose if it is still the active set. Any geometry whose
   * `dispose()` throws is retained in `pendingReplacedDisposals` for automatic
   * retry during subsequent transitions or final teardown.
   */
  disposeReplacedResponsiveSet(
    replaced: ResponsiveGeometrySet<TDeviceRim, TProbeRim> | null | undefined,
  ): FinalizeResult {
    const errors: ResourceDisposalError[] = [];

    // Opportunistically retry any previously failed replaced geometries first
    if (this.pendingReplacedDisposals.size > 0) {
      const priorRetry = this.retryPendingReplacedDisposals();
      errors.push(...priorRetry.errors);
    }

    if (!replaced || replaced === this.currentResponsive) {
      return {
        completed: errors.length === 0 && this.pendingReplacedDisposals.size === 0,
        errors,
      };
    }

    const candidates: Array<{ geo: DisposableResource; name: string }> = [
      { geo: replaced.deviceRim, name: "replaced.deviceRim" },
      { geo: replaced.probeRim, name: "replaced.probeRim" },
    ];

    for (const { geo, name } of candidates) {
      if (this.isActiveResponsiveGeometry(geo)) {
        continue;
      }
      if (this.disposedObjects.has(geo)) {
        this.pendingReplacedDisposals.delete(geo);
        continue;
      }
      this.disposeOnceSafe(geo, name, errors);
      if (this.disposedObjects.has(geo)) {
        this.pendingReplacedDisposals.delete(geo);
      } else {
        this.pendingReplacedDisposals.add(geo);
      }
    }

    if (errors.length > 0) {
      this.lastDisposalErrors = errors;
    }

    return {
      completed: errors.length === 0 && this.pendingReplacedDisposals.size === 0,
      errors,
    };
  }

  /**
   * Called from React's final unmount `useEffect(..., [])` cleanup.
   *
   * When `SpatialContextManager` owns the renderer (`managerRegistered === true`),
   * React cleanup does NOT prematurely dispose materials/geometries — teardown is
   * orchestrated by `SpatialContextManager`.
   *
   * When `onCreated` never completed (`managerRegistered === false`), React unmount
   * performs the exception-safe idempotent cleanup directly.
   */
  onReactUnmount(): FinalizeResult {
    if (this.managerRegistered) {
      return { completed: false, errors: [] };
    }
    return this.finalize();
  }

  /**
   * Exception-safe, idempotent, retryable final teardown of all persistent + latest
   * responsive resources + directional-light shadow targets.
   *
   * - Always attempts EVERY independent cleanup operation even if earlier ones throw.
   * - Marks `finalized = true` ONLY when zero errors occur across all resources.
   * - Subsequent calls retry ONLY resources that failed previously, never double-disposing
   *   resources already disposed successfully.
   */
  finalize(): FinalizeResult {
    if (this.finalized) {
      return { completed: true, errors: [] };
    }

    const errors: ResourceDisposalError[] = [];

    const shadowResult = releaseDirectionalLightShadowTargets(this.keyLight, {
      enableShadows: false,
    });
    errors.push(...shadowResult.errors);

    // Retry any previously failed replaced responsive geometries before disposing the active set
    for (const pendingGeo of Array.from(this.pendingReplacedDisposals)) {
      if (this.disposedObjects.has(pendingGeo)) {
        this.pendingReplacedDisposals.delete(pendingGeo);
        continue;
      }
      this.disposeOnceSafe(pendingGeo, "pendingReplaced.geometry", errors);
      if (this.disposedObjects.has(pendingGeo)) {
        this.pendingReplacedDisposals.delete(pendingGeo);
      }
    }

    this.disposeOnceSafe(this.currentResponsive.deviceRim, "responsive.deviceRim", errors);
    this.disposeOnceSafe(this.currentResponsive.probeRim, "responsive.probeRim", errors);
    this.disposeOnceSafe(this.persistent.probePrismGeo, "persistent.probePrismGeo", errors);
    this.disposeOnceSafe(this.persistent.ledSphereGeo, "persistent.ledSphereGeo", errors);
    this.disposeOnceSafe(
      this.persistent.hardwareGeometryPool,
      "persistent.hardwareGeometryPool",
      errors,
    );
    this.disposeOnceSafe(this.persistent.pbrMaterials, "persistent.pbrMaterials", errors);
    this.disposeOnceSafe(this.persistent.chamberMaterials, "persistent.chamberMaterials", errors);

    this.lastDisposalErrors = errors;

    if (errors.length === 0 && this.pendingReplacedDisposals.size === 0) {
      this.finalized = true;
      return { completed: true, errors: [] };
    }

    return { completed: false, errors };
  }
}
