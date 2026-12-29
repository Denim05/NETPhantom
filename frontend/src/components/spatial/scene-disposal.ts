import type * as THREE from "three";

/**
 * Zero-Three.js-Runtime Deterministic Scene Resource Disposal Helper.
 *
 * Uses Three.js canonical duck-type markers (`isBufferGeometry`, `isTexture`, `dispose()`)
 * so SpatialContextManager & SpatialEnvironmentShell never pull `three-core` eagerly into
 * the initial entry bundle (`index-*.js`) on `/login` or CSS 3D fallback routes.
 */

interface DisposableLike {
  dispose: () => void;
}

function isBufferGeometryLike(value: unknown): value is DisposableLike {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { isBufferGeometry?: boolean }).isBufferGeometry === true &&
    typeof (value as { dispose?: unknown }).dispose === "function"
  );
}

function isTextureLike(value: unknown): value is DisposableLike {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { isTexture?: boolean }).isTexture === true &&
    typeof (value as { dispose?: unknown }).dispose === "function"
  );
}

function isMaterialLike(value: unknown): value is Record<string, unknown> & DisposableLike {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { dispose?: unknown }).dispose === "function"
  );
}

export function disposeObject3DResources(root: THREE.Object3D | null | undefined): {
  geometriesDisposed: number;
  materialsDisposed: number;
  texturesDisposed: number;
} {
  if (!root || typeof root.traverse !== "function") {
    return { geometriesDisposed: 0, materialsDisposed: 0, texturesDisposed: 0 };
  }

  const geometries = new Set<DisposableLike>();
  const materials = new Set<Record<string, unknown> & DisposableLike>();
  const textures = new Set<DisposableLike>();

  root.traverse((obj) => {
    const candidate = obj as unknown as {
      geometry?: unknown;
      material?: unknown;
    };
    if (isBufferGeometryLike(candidate.geometry)) {
      geometries.add(candidate.geometry);
    }

    const mat = candidate.material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (isMaterialLike(m)) materials.add(m);
      }
    } else if (isMaterialLike(mat)) {
      materials.add(mat);
    }
  });

  for (const mat of materials) {
    for (const value of Object.values(mat)) {
      if (isTextureLike(value)) {
        textures.add(value);
      }
    }
  }

  for (const tex of textures) {
    tex.dispose();
  }
  for (const geo of geometries) {
    geo.dispose();
  }
  for (const mat of materials) {
    mat.dispose();
  }

  return {
    geometriesDisposed: geometries.size,
    materialsDisposed: materials.size,
    texturesDisposed: textures.size,
  };
}
