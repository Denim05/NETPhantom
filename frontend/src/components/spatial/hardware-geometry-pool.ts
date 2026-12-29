import * as React from "react";
import * as THREE from "three";

/**
 * Strictly Bounded, Scene-Scoped Dimension-Cached BufferGeometry Pool for NetPhantom
 * procedural PBR hardware models (`hardware-library.tsx`).
 *
 * Ownership & Capacity Semantics:
 *  - NO global unbounded cache: every pool is explicitly owned by a scene/lifecycle boundary.
 *  - Strict total allocation limit (`maxEntries`, default `96`, >2x the ~42 unique primitives
 *    across all 11 NetPhantom hardware models). Zero unbounded overflow array.
 *  - Duplicate keys ALWAYS return the existing shared `THREE.BufferGeometry` reference, even
 *    when `size === maxEntries`.
 *  - Deterministic capacity-exhaustion behavior: requesting a NEW unseen key when
 *    `size >= maxEntries` throws `HardwareGeometryPoolCapacityError` (fail-closed; never
 *    silently allocates unbounded geometries and never evicts/disposes geometries still
 *    referenced by active meshes).
 *  - Exception-safe, idempotent, retryable `dispose()`: attempts every cached geometry
 *    independently, removes each entry ONLY after its `dispose()` succeeds, marks
 *    `isDisposed = true` ONLY when all geometries are disposed cleanly, and allows safe
 *    retry of any failed geometry without double-disposing those that succeeded.
 */
export const DEFAULT_MAX_HARDWARE_GEOMETRY_ENTRIES = 96;

export class HardwareGeometryPoolCapacityError extends Error {
  readonly maxEntries: number;
  readonly requestedKey: string;

  constructor(maxEntries: number, requestedKey: string) {
    super(
      `HardwareGeometryPool capacity exhausted (maxEntries=${maxEntries}) while requesting "${requestedKey}".`,
    );
    this.name = "HardwareGeometryPoolCapacityError";
    this.maxEntries = maxEntries;
    this.requestedKey = requestedKey;
  }
}

function quantize(v: number): string {
  // 4 decimal places is sub-millimeter precision for 1U hardware models and prevents float key drift
  return Number.isFinite(v) ? v.toFixed(4) : "0";
}

export class HardwareGeometryPool {
  private readonly cache = new Map<string, THREE.BufferGeometry>();
  readonly maxEntries: number;
  private disposed = false;

  constructor(maxEntries: number = DEFAULT_MAX_HARDWARE_GEOMETRY_ENTRIES) {
    if (typeof maxEntries !== "number" || !Number.isFinite(maxEntries)) {
      throw new RangeError(
        `HardwareGeometryPool: maxEntries must be a finite number (received ${String(maxEntries)}).`,
      );
    }
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
  }

  get size(): number {
    return this.cache.size;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  private getOrCreate(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
    if (this.disposed) {
      throw new Error("HardwareGeometryPool: attempted to acquire geometry after dispose().");
    }

    // Always reuse existing cached geometry for duplicate keys, even at capacity
    const existing = this.cache.get(key);
    if (existing) {
      return existing;
    }

    // Strict total allocation bound: fail-closed on unseen keys once full (no silent overflow,
    // no eviction of geometries still referenced by active meshes)
    if (this.cache.size >= this.maxEntries) {
      throw new HardwareGeometryPoolCapacityError(this.maxEntries, key);
    }

    const created = factory();
    this.cache.set(key, created);
    return created;
  }

  box(width: number, height: number, depth: number): THREE.BufferGeometry {
    const key = `box:${quantize(width)}:${quantize(height)}:${quantize(depth)}`;
    return this.getOrCreate(key, () => new THREE.BoxGeometry(width, height, depth));
  }

  cylinder(
    radiusTop: number,
    radiusBottom: number,
    height: number,
    radialSegments: number = 16,
  ): THREE.BufferGeometry {
    const segs = Math.max(3, Math.floor(radialSegments));
    const key = `cyl:${quantize(radiusTop)}:${quantize(radiusBottom)}:${quantize(height)}:${segs}`;
    return this.getOrCreate(
      key,
      () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segs),
    );
  }

  /**
   * Shared unit sphere (`radius = 1`) for StatusLed diodes — each LED mesh scales
   * uniformly by `[radius, radius, radius]` so all LEDs share one BufferGeometry.
   */
  unitSphere(widthSegments: number = 12, heightSegments: number = 12): THREE.BufferGeometry {
    const ws = Math.max(6, Math.floor(widthSegments));
    const hs = Math.max(6, Math.floor(heightSegments));
    const key = `usph:${ws}:${hs}`;
    return this.getOrCreate(key, () => new THREE.SphereGeometry(1, ws, hs));
  }

  torus(
    radius: number,
    tube: number,
    radialSegments: number = 16,
    tubularSegments: number = 48,
  ): THREE.BufferGeometry {
    const rs = Math.max(4, Math.floor(radialSegments));
    const ts = Math.max(8, Math.floor(tubularSegments));
    const key = `tor:${quantize(radius)}:${quantize(tube)}:${rs}:${ts}`;
    return this.getOrCreate(key, () => new THREE.TorusGeometry(radius, tube, rs, ts));
  }

  /**
   * Exception-safe, idempotent, retryable disposal of every geometry owned by this pool.
   *
   * - Attempts every entry independently even if an earlier `dispose()` throws.
   * - Removes each entry ONLY after its `dispose()` succeeds so retries never double-dispose.
   * - Marks `isDisposed = true` ONLY when every entry has been cleanly released.
   */
  dispose(): void {
    if (this.disposed) return;

    const failures: string[] = [];
    for (const [key, geo] of Array.from(this.cache.entries())) {
      try {
        geo.dispose();
        this.cache.delete(key);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failures.push(`${key}: ${msg}`);
      }
    }

    if (failures.length > 0) {
      throw new Error(
        `HardwareGeometryPool disposal failed for ${failures.length} geometry(ies): ${failures.join("; ")}`,
      );
    }

    this.disposed = true;
  }
}

export function createHardwareGeometryPool(
  maxEntries: number = DEFAULT_MAX_HARDWARE_GEOMETRY_ENTRIES,
): HardwareGeometryPool {
  return new HardwareGeometryPool(maxEntries);
}

/**
 * Scene-scoped React Context so `OverviewCommandScene` (or any managed 3D scene)
 * can provide a single owned `HardwareGeometryPool` to all `HardwareModelMesh`
 * instances without global caches or premature per-model disposal.
 */
export const HardwareGeometryPoolContext = React.createContext<HardwareGeometryPool | null>(null);

/**
 * Resolves the active `HardwareGeometryPool`:
 *  1. Explicit prop pool if provided;
 *  2. Scene-level `HardwareGeometryPoolContext` pool if mounted inside a provider;
 *  3. Otherwise allocates a component-local pool disposed cleanly on unmount.
 */
export function useHardwareGeometryPool(
  explicitPool?: HardwareGeometryPool | null,
): HardwareGeometryPool {
  const contextPool = React.useContext(HardwareGeometryPoolContext);
  const externalPool = explicitPool ?? contextPool;

  const localPoolRef = React.useRef<HardwareGeometryPool | null>(null);
  if (!externalPool && !localPoolRef.current) {
    localPoolRef.current = createHardwareGeometryPool();
  }

  React.useEffect(() => {
    return () => {
      if (localPoolRef.current) {
        try {
          localPoolRef.current.dispose();
        } finally {
          localPoolRef.current = null;
        }
      }
    };
  }, []);

  return externalPool ?? localPoolRef.current!;
}
