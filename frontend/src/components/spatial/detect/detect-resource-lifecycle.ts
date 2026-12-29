/**
 * Milestone 6.4.3 — Stage A: Self-Contained, Exception-Safe Resource Ownership &
 * Lifecycle Controller for `AnomalySignalScene` (`ADR-046` — APPROVED).
 *
 * STRICT ARCHITECTURAL INVARIANTS:
 *  - Self-contained strictly for the PhantomDetect scene (zero modifications to
 *    accepted Milestone 6.4.2 files; zero shared generic base class extracted).
 *  - ZERO Three.js, React, React Three Fiber, or browser DOM runtime imports.
 *  - Separates persistent scene-scoped pools (`pbrMaterials`, `chamberMaterials`,
 *    `staticGeometries`, bounded `hardwareGeometryPool`) from responsive LOD
 *    geometries (`horizonRings`, `deviceRim`, `ribbonGeometry`).
 *  - Retains any replaced responsive geometry whose `dispose()` throws inside
 *    `pendingReplacedDisposals` for automatic retry during subsequent transitions
 *    and final teardown (never repeats succeeded siblings; never disposes active
 *    geometries prematurely).
 *  - Independent `try/catch` isolation across every resource and shadow target
 *    (`shadow.map`, `shadow.mapPass`), setting `finalized = true` ONLY when zero
 *    errors and zero pending disposals remain.
 */

export interface DetectDisposableResource {
  dispose(): void;
}

export interface DetectResourceDisposalError {
  readonly resourceName: string;
  readonly message: string;
}

export interface DetectShadowReleaseResult {
  readonly releasedAny: boolean;
  readonly errors: readonly DetectResourceDisposalError[];
}

export interface DetectFinalizeResult {
  readonly completed: boolean;
  readonly errors: readonly DetectResourceDisposalError[];
}

export interface DetectResponsiveGeometrySet<
  THorizon extends DetectDisposableResource = DetectDisposableResource,
  TDeviceRim extends DetectDisposableResource = DetectDisposableResource,
  TRibbon extends DetectDisposableResource = DetectDisposableResource,
> {
  readonly lodKey: "desktop" | "mobile";
  readonly horizonRings: THorizon;
  readonly deviceRim: TDeviceRim;
  readonly ribbonGeometry: TRibbon;
}

export interface DetectDirectionalLightShadowLike {
  map: DetectDisposableResource | null;
  mapPass?: DetectDisposableResource | null;
  needsUpdate: boolean;
  mapSize?: { set(width: number, height: number): unknown };
}

export interface DetectDirectionalLightLike {
  castShadow: boolean;
  shadow: DetectDirectionalLightShadowLike;
}

export interface DetectPersistentResources<
  TPbr extends DetectDisposableResource = DetectDisposableResource,
  TChamber extends DetectDisposableResource = DetectDisposableResource,
  TPillar extends DetectDisposableResource = DetectDisposableResource,
  TNeedle extends DetectDisposableResource = DetectDisposableResource,
  THwPool extends DetectDisposableResource = DetectDisposableResource,
> {
  readonly pbrMaterials: TPbr;
  readonly chamberMaterials: TChamber;
  readonly pillarGeometry: TPillar;
  readonly needleGeometry: TNeedle;
  readonly hardwareGeometryPool: THwPool;
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Exception-safe, idempotent release of obsolete directional-light shadow render targets
 * (`shadow.map` and auxiliary `shadow.mapPass` attempted independently).
 */
export function releaseDetectDirectionalLightShadows(
  light: DetectDirectionalLightLike | null | undefined,
  options?: { readonly nextShadowSize?: number; readonly enableShadows?: boolean },
): DetectShadowReleaseResult {
  const errors: DetectResourceDisposalError[] = [];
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
      errors.push({
        resourceName: "detectLight.shadow.map",
        message: toErrorMessage(err),
      });
    }
  }

  if (light.shadow.mapPass) {
    try {
      light.shadow.mapPass.dispose();
      light.shadow.mapPass = null;
      releasedAny = true;
    } catch (err) {
      errors.push({
        resourceName: "detectLight.shadow.mapPass",
        message: toErrorMessage(err),
      });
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
    errors.push({
      resourceName: "detectLight.shadow.config",
      message: toErrorMessage(err),
    });
  }

  return { releasedAny, errors };
}

export class DetectSceneResourceOwner<
  TPbr extends DetectDisposableResource = DetectDisposableResource,
  TChamber extends DetectDisposableResource = DetectDisposableResource,
  TPillar extends DetectDisposableResource = DetectDisposableResource,
  TNeedle extends DetectDisposableResource = DetectDisposableResource,
  THwPool extends DetectDisposableResource = DetectDisposableResource,
  THorizon extends DetectDisposableResource = DetectDisposableResource,
  TDeviceRim extends DetectDisposableResource = DetectDisposableResource,
  TRibbon extends DetectDisposableResource = DetectDisposableResource,
> {
  readonly persistent: DetectPersistentResources<TPbr, TChamber, TPillar, TNeedle, THwPool>;
  private currentResponsive: DetectResponsiveGeometrySet<THorizon, TDeviceRim, TRibbon>;
  private readonly disposedObjects = new WeakSet<DetectDisposableResource>();
  private readonly pendingReplacedDisposals = new Set<DetectDisposableResource>();
  private keyLight: DetectDirectionalLightLike | null = null;
  private managerRegistered = false;
  private finalized = false;
  private lastDisposalErrors: DetectResourceDisposalError[] = [];

  /**
   * Stable teardown callback bound once at construction for `SpatialContextManager`.
   * Always disposes the latest live responsive geometries + persistent pools + shadows.
   */
  readonly disposeAll: () => void;

  constructor(
    persistent: DetectPersistentResources<TPbr, TChamber, TPillar, TNeedle, THwPool>,
    initialResponsive: DetectResponsiveGeometrySet<THorizon, TDeviceRim, TRibbon>,
  ) {
    this.persistent = persistent;
    this.currentResponsive = initialResponsive;
    this.disposeAll = () => {
      const result = this.finalize();
      if (!result.completed) {
        const detail = result.errors.map((e) => `${e.resourceName}: ${e.message}`).join("; ");
        throw new Error(
          `DetectSceneResourceOwner teardown incomplete (${result.errors.length} error(s)): ${detail}`,
        );
      }
    };
  }

  get responsive(): DetectResponsiveGeometrySet<THorizon, TDeviceRim, TRibbon> {
    return this.currentResponsive;
  }

  get isManagerOwned(): boolean {
    return this.managerRegistered;
  }

  get isDisposed(): boolean {
    return this.finalized;
  }

  get lastErrors(): readonly DetectResourceDisposalError[] {
    return this.lastDisposalErrors;
  }

  get pendingReplacedCount(): number {
    return this.pendingReplacedDisposals.size;
  }

  attachKeyDirectionalLight(light: DetectDirectionalLightLike | null): void {
    this.keyLight = light;
  }

  markManagerRegistered(): void {
    this.managerRegistered = true;
  }

  private isActiveResponsiveGeometry(resource: DetectDisposableResource): boolean {
    return (
      resource === this.currentResponsive.horizonRings ||
      resource === this.currentResponsive.deviceRim ||
      resource === this.currentResponsive.ribbonGeometry
    );
  }

  private disposeOnceSafe(
    resource: DetectDisposableResource | null | undefined,
    resourceName: string,
    errors: DetectResourceDisposalError[],
  ): boolean {
    if (!resource || this.disposedObjects.has(resource)) {
      return false;
    }
    try {
      resource.dispose();
      this.disposedObjects.add(resource);
      return true;
    } catch (err) {
      errors.push({ resourceName, message: toErrorMessage(err) });
      return false;
    }
  }

  stageResponsiveGeometries(
    next: DetectResponsiveGeometrySet<THorizon, TDeviceRim, TRibbon>,
  ): DetectResponsiveGeometrySet<THorizon, TDeviceRim, TRibbon> | null {
    if (this.finalized) {
      const errors: DetectResourceDisposalError[] = [];
      for (const [name, geo] of [
        ["staged.horizonRings", next.horizonRings],
        ["staged.deviceRim", next.deviceRim],
        ["staged.ribbonGeometry", next.ribbonGeometry],
      ] as const) {
        this.disposeOnceSafe(geo, name, errors);
        if (!this.disposedObjects.has(geo)) {
          this.pendingReplacedDisposals.add(geo);
        }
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

  retryPendingReplacedDisposals(): DetectFinalizeResult {
    const errors: DetectResourceDisposalError[] = [];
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

  disposeReplacedResponsiveSet(
    replaced: DetectResponsiveGeometrySet<THorizon, TDeviceRim, TRibbon> | null | undefined,
  ): DetectFinalizeResult {
    const errors: DetectResourceDisposalError[] = [];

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

    const candidates: readonly { readonly geo: DetectDisposableResource; readonly name: string }[] =
      [
        { geo: replaced.horizonRings, name: "replaced.horizonRings" },
        { geo: replaced.deviceRim, name: "replaced.deviceRim" },
        { geo: replaced.ribbonGeometry, name: "replaced.ribbonGeometry" },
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

  onReactUnmount(): DetectFinalizeResult {
    if (this.managerRegistered) {
      return { completed: false, errors: [] };
    }
    return this.finalize();
  }

  finalize(): DetectFinalizeResult {
    if (this.finalized) {
      return { completed: true, errors: [] };
    }

    const errors: DetectResourceDisposalError[] = [];

    const shadowResult = releaseDetectDirectionalLightShadows(this.keyLight, {
      enableShadows: false,
    });
    errors.push(...shadowResult.errors);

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

    this.disposeOnceSafe(this.currentResponsive.horizonRings, "responsive.horizonRings", errors);
    this.disposeOnceSafe(this.currentResponsive.deviceRim, "responsive.deviceRim", errors);
    this.disposeOnceSafe(this.currentResponsive.ribbonGeometry, "responsive.ribbonGeometry", errors);
    this.disposeOnceSafe(this.persistent.pillarGeometry, "persistent.pillarGeometry", errors);
    this.disposeOnceSafe(this.persistent.needleGeometry, "persistent.needleGeometry", errors);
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
