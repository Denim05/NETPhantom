import * as THREE from "three";
export { disposeObject3DResources } from "./scene-disposal";

/**
 * Approved GPU Memory & Renderer Resource Metrics (NP-P64-09 / P64-MAJ-06 / P1-02).
 *
 * Strictly separates:
 *  1. Renderer Resource Counts (`gl.info.memory` — integer counts ONLY, never MB).
 *  2. Estimated Geometry Buffer Memory (unique BufferGeometry + backing ArrayBuffer
 *     byte-range interval merging for shared & overlapping typed-array views + index/instance buffers).
 *  3. Estimated Texture & Shadow Memory (actual internalFormat where set, explicit packed
 *     and compressed formats, exact per-level mipmap chains, cube faces, array/3D layers,
 *     render-target attachments counted in uniqueTextures, and MSAA samples; unsupported
 *     formats explicitly reported rather than silently assuming RGBA).
 *  4. Browser GPU-Process Memory (measured externally via Chrome Task Manager, never conflated here).
 */

export interface RendererResourceCounts {
  geometries: number;
  textures: number;
  drawCalls: number;
  triangles: number;
  frame: number;
}

export interface GeometryMemoryEstimate {
  uniqueGeometries: number;
  /** Number of distinct backing ArrayBuffers contributing to geometry memory */
  uniqueBackingBuffers: number;
  /** Merged non-overlapping byte total across all backing ArrayBuffers */
  estimatedBytes: number;
}

export interface TextureMemoryEstimate {
  /** Total unique Texture allocations INCLUDING render-target resolved color & depth textures */
  uniqueTextures: number;
  uniqueRenderTargets: number;
  renderTargetAttachments: number;
  /** Single-sample resolved texture storage (standalone textures + RT resolved color/depth textures; NEVER multiplied by MSAA samples) */
  resolvedTextureBytes: number;
  /** Multisample renderbuffer storage for WebGL2 MSAA render targets (samples > 1, single mip level) */
  multisampleRenderbufferBytes: number;
  /** Single-sample unexposed depth/stencil renderbuffer storage (when depthBuffer=true without depthTexture) */
  depthStencilRenderbufferBytes: number;
  /** Total estimated bytes = resolvedTextureBytes + multisampleRenderbufferBytes + depthStencilRenderbufferBytes */
  estimatedBytes: number;
  /** Explicit notes for estimated renderbuffer allocations (MSAA / unexposed depth-stencil) */
  estimatedAllocations: string[];
  hasUnsupportedFormats: boolean;
  unsupportedDetails: string[];
}

export interface SpatialRuntimeStats {
  resourceCounts: RendererResourceCounts;
  geometryEstimate: GeometryMemoryEstimate;
  textureEstimate: TextureMemoryEstimate;
  capturedAtIso: string;
}

/**
 * Merges overlapping or adjacent [start, end) byte ranges on a single ArrayBuffer
 * and returns the exact union byte length.
 */
function sumMergedIntervals(intervals: Array<[number, number]>): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let total = 0;
  let [curStart, curEnd] = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const [nextStart, nextEnd] = sorted[i];
    if (nextStart <= curEnd) {
      if (nextEnd > curEnd) curEnd = nextEnd;
    } else {
      total += curEnd - curStart;
      curStart = nextStart;
      curEnd = nextEnd;
    }
  }
  total += curEnd - curStart;
  return total;
}

/**
 * Estimates CPU-side geometry buffer memory in bytes (P1-02):
 * - Counts each unique BufferGeometry once.
 * - Deduplicates by backing ArrayBuffer and merges byte ranges [byteOffset, byteOffset + byteLength)
 *   so shared views, subarray slices, and overlapping InterleavedBufferAttribute views
 *   are never double-counted.
 * - Includes geometry.index, morphAttributes, and InstancedMesh instanceMatrix / instanceColor.
 */
export function estimateGeometryBufferBytes(
  root: THREE.Object3D | null | undefined,
): GeometryMemoryEstimate {
  if (!root) {
    return { uniqueGeometries: 0, uniqueBackingBuffers: 0, estimatedBytes: 0 };
  }

  const seenGeometries = new Set<THREE.BufferGeometry>();
  const bufferIntervals = new Map<ArrayBufferLike, Array<[number, number]>>();

  const trackView = (view: ArrayBufferView | null | undefined) => {
    if (!view || !view.buffer || view.byteLength <= 0) return;
    const start = view.byteOffset;
    const end = view.byteOffset + view.byteLength;
    const existing = bufferIntervals.get(view.buffer);
    if (existing) {
      existing.push([start, end]);
    } else {
      bufferIntervals.set(view.buffer, [[start, end]]);
    }
  };

  const trackAttribute = (
    attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined,
  ) => {
    if (!attr) return;
    if ("data" in attr && attr.data && attr.data.array) {
      trackView(attr.data.array as ArrayBufferView);
    } else if ("array" in attr && attr.array) {
      trackView(attr.array as ArrayBufferView);
    }
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && mesh.geometry instanceof THREE.BufferGeometry) {
      if (!seenGeometries.has(mesh.geometry)) {
        seenGeometries.add(mesh.geometry);
        for (const attr of Object.values(mesh.geometry.attributes)) {
          trackAttribute(attr);
        }
        if (mesh.geometry.index) {
          trackAttribute(mesh.geometry.index);
        }
        if (mesh.geometry.morphAttributes) {
          for (const morphList of Object.values(mesh.geometry.morphAttributes)) {
            for (const morphAttr of morphList) {
              trackAttribute(morphAttr);
            }
          }
        }
      }
    }

    if (obj instanceof THREE.InstancedMesh) {
      trackAttribute(obj.instanceMatrix);
      if (obj.instanceColor) {
        trackAttribute(obj.instanceColor);
      }
    }
  });

  let estimatedBytes = 0;
  for (const intervals of bufferIntervals.values()) {
    estimatedBytes += sumMergedIntervals(intervals);
  }

  return {
    uniqueGeometries: seenGeometries.size,
    uniqueBackingBuffers: bufferIntervals.size,
    estimatedBytes,
  };
}

/**
 * WebGL2 sized internalFormat bytes-per-pixel table.
 * Returns null if the internalFormat is unrecognized (never silently assumes RGBA).
 */
const INTERNAL_FORMAT_BPP: Record<string, number> = {
  // 1-byte formats
  R8: 1,
  R8_SNORM: 1,
  R8I: 1,
  R8UI: 1,
  // 2-byte formats
  R16F: 2,
  R16I: 2,
  R16UI: 2,
  RG8: 2,
  RG8_SNORM: 2,
  RG8I: 2,
  RG8UI: 2,
  RGB565: 2,
  RGBA4: 2,
  RGB5_A1: 2,
  DEPTH_COMPONENT16: 2,
  // 3-byte formats
  RGB8: 3,
  SRGB8: 3,
  RGB8_SNORM: 3,
  RGB8I: 3,
  RGB8UI: 3,
  DEPTH_COMPONENT24: 3,
  // 4-byte formats
  R32F: 4,
  R32I: 4,
  R32UI: 4,
  RG16F: 4,
  RG16I: 4,
  RG16UI: 4,
  R11F_G11F_B10F: 4,
  RGB9_E5: 4,
  RGBA8: 4,
  SRGB8_ALPHA8: 4,
  RGBA8_SNORM: 4,
  RGB10_A2: 4,
  RGB10_A2UI: 4,
  RGBA8I: 4,
  RGBA8UI: 4,
  DEPTH_COMPONENT32F: 4,
  DEPTH24_STENCIL8: 4,
  // 6-byte formats
  RGB16F: 6,
  RGB16I: 6,
  RGB16UI: 6,
  // 8-byte formats
  RG32F: 8,
  RG32I: 8,
  RG32UI: 8,
  RGBA16F: 8,
  RGBA16I: 8,
  RGBA16UI: 8,
  DEPTH32F_STENCIL8: 8,
  // 12-byte formats
  RGB32F: 12,
  RGB32I: 12,
  RGB32UI: 12,
  // 16-byte formats
  RGBA32F: 16,
  RGBA32I: 16,
  RGBA32UI: 16,
};

interface CompressedBlockSpec {
  blockW: number;
  blockH: number;
  bytesPerBlock: number;
}

function compressedBlockSpec(format: THREE.AnyPixelFormat): CompressedBlockSpec | null {
  switch (format) {
    // 8 bytes per 4x4 block (0.5 bpp)
    case THREE.RGB_S3TC_DXT1_Format:
    case THREE.RGBA_S3TC_DXT1_Format:
    case THREE.RGB_ETC1_Format:
    case THREE.RGB_ETC2_Format:
    case THREE.RED_RGTC1_Format:
    case THREE.SIGNED_RED_RGTC1_Format:
      return { blockW: 4, blockH: 4, bytesPerBlock: 8 };
    // 16 bytes per 4x4 block (1.0 bpp)
    case THREE.RGBA_S3TC_DXT3_Format:
    case THREE.RGBA_S3TC_DXT5_Format:
    case THREE.RGBA_ETC2_EAC_Format:
    case THREE.RGBA_BPTC_Format:
    case THREE.RGB_BPTC_SIGNED_Format:
    case THREE.RGB_BPTC_UNSIGNED_Format:
    case THREE.RED_GREEN_RGTC2_Format:
    case THREE.SIGNED_RED_GREEN_RGTC2_Format:
    case THREE.RGBA_ASTC_4x4_Format:
      return { blockW: 4, blockH: 4, bytesPerBlock: 16 };
    // Other ASTC block footprints (16 bytes per block)
    case THREE.RGBA_ASTC_5x4_Format:
      return { blockW: 5, blockH: 4, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_5x5_Format:
      return { blockW: 5, blockH: 5, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_6x5_Format:
      return { blockW: 6, blockH: 5, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_6x6_Format:
      return { blockW: 6, blockH: 6, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_8x5_Format:
      return { blockW: 8, blockH: 5, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_8x6_Format:
      return { blockW: 8, blockH: 6, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_8x8_Format:
      return { blockW: 8, blockH: 8, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_10x5_Format:
      return { blockW: 10, blockH: 5, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_10x6_Format:
      return { blockW: 10, blockH: 6, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_10x8_Format:
      return { blockW: 10, blockH: 8, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_10x10_Format:
      return { blockW: 10, blockH: 10, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_12x10_Format:
      return { blockW: 12, blockH: 10, bytesPerBlock: 16 };
    case THREE.RGBA_ASTC_12x12_Format:
      return { blockW: 12, blockH: 12, bytesPerBlock: 16 };
    // PVRTC (8 bytes per 4x4 or 8x4 block)
    case THREE.RGB_PVRTC_4BPPV1_Format:
    case THREE.RGBA_PVRTC_4BPPV1_Format:
      return { blockW: 4, blockH: 4, bytesPerBlock: 8 };
    case THREE.RGB_PVRTC_2BPPV1_Format:
    case THREE.RGBA_PVRTC_2BPPV1_Format:
      return { blockW: 8, blockH: 4, bytesPerBlock: 8 };
    default:
      return null;
  }
}

function bytesPerChannelForType(type: THREE.TextureDataType): number | null {
  switch (type) {
    case THREE.UnsignedByteType:
    case THREE.ByteType:
      return 1;
    case THREE.ShortType:
    case THREE.UnsignedShortType:
    case THREE.HalfFloatType:
      return 2;
    case THREE.IntType:
    case THREE.UnsignedIntType:
    case THREE.FloatType:
      return 4;
    default:
      return null;
  }
}

function channelsForFormat(format: THREE.AnyPixelFormat): number | null {
  switch (format) {
    case THREE.AlphaFormat:
    case THREE.RedFormat:
    case THREE.RedIntegerFormat:
    case THREE.DepthFormat:
      return 1;
    case THREE.RGFormat:
    case THREE.RGIntegerFormat:
    case THREE.DepthStencilFormat:
      return 2;
    case THREE.RGBFormat:
    case THREE.RGBIntegerFormat:
      return 3;
    case THREE.RGBAFormat:
    case THREE.RGBAIntegerFormat:
      return 4;
    default:
      return null;
  }
}

/**
 * Resolves exact bytes-per-pixel for an uncompressed texture using:
 *  1. `internalFormat` if explicitly set (WebGL2 sized internal format),
 *  2. Packed pixel types (`UnsignedShort565Type`, `UnsignedShort4444Type`, `UnsignedShort5551Type`,
 *     `UnsignedInt248Type`, `UnsignedInt5999Type`),
 *  3. Explicit `format` × `type` channel sizes.
 *
 * Returns null if unsupported — NEVER silently assumes RGBA.
 */
function resolveUncompressedBpp(
  format: THREE.AnyPixelFormat,
  type: THREE.TextureDataType,
  internalFormat?: string | null,
): number | null {
  if (internalFormat) {
    const sized = INTERNAL_FORMAT_BPP[internalFormat];
    return sized !== undefined ? sized : null;
  }

  // Packed pixel types (entire pixel fits in 2 or 4 bytes)
  if (
    type === THREE.UnsignedShort4444Type ||
    type === THREE.UnsignedShort5551Type ||
    type === (THREE as unknown as Record<string, number>).UnsignedShort565Type
  ) {
    return 2;
  }
  if (
    type === THREE.UnsignedInt248Type ||
    type === THREE.UnsignedInt5999Type
  ) {
    return 4;
  }

  const channels = channelsForFormat(format);
  const bpc = bytesPerChannelForType(type);
  if (channels === null || bpc === null) {
    return null;
  }
  return channels * bpc;
}

function sumMipLevelBytes(
  width: number,
  height: number,
  depth: number,
  format: THREE.AnyPixelFormat,
  type: THREE.TextureDataType,
  generateMipmaps: boolean,
  internalFormat: string | null | undefined,
  label: string,
  unsupported: string[],
  explicitMipCount?: number,
): number {
  if (width <= 0 || height <= 0 || depth <= 0) {
    unsupported.push(`${label}: zero or opaque dimensions`);
    return 0;
  }

  const compressed = compressedBlockSpec(format);
  const bpp = compressed ? null : resolveUncompressedBpp(format, type, internalFormat);

  if (!compressed && bpp === null) {
    unsupported.push(
      `${label}: unsupported texture format/type/internalFormat (format=${String(format)}, type=${String(type)}, internalFormat=${String(internalFormat ?? "none")})`,
    );
    return 0;
  }

  const maxLevels =
    explicitMipCount && explicitMipCount > 0
      ? explicitMipCount
      : generateMipmaps
        ? Math.floor(Math.log2(Math.max(width, height))) + 1
        : 1;

  let total = 0;
  for (let level = 0; level < maxLevels; level++) {
    const lw = Math.max(1, width >> level);
    const lh = Math.max(1, height >> level);
    if (compressed) {
      const blocksX = Math.ceil(lw / compressed.blockW);
      const blocksY = Math.ceil(lh / compressed.blockH);
      total += blocksX * blocksY * compressed.bytesPerBlock * depth;
    } else {
      total += lw * lh * (bpp as number) * depth;
    }
  }
  return total;
}

function estimateSingleTextureBytes(
  texture: THREE.Texture,
  unsupported: string[],
): number {
  const label = `Texture(${texture.name || texture.uuid.slice(0, 8)})`;

  // Explicit mipmap buffers (e.g. CompressedTexture / DataTexture mipmaps)
  if (Array.isArray(texture.mipmaps) && texture.mipmaps.length > 0) {
    const first = texture.mipmaps[0] as { data?: ArrayBufferView } | undefined;
    if (first?.data) {
      const faces = texture instanceof THREE.CubeTexture ? 6 : 1;
      let sum = 0;
      for (const mip of texture.mipmaps as Array<{ data?: ArrayBufferView }>) {
        if (mip.data) sum += mip.data.byteLength;
      }
      return sum * faces;
    }
  }

  const img = texture.image as
    | { width?: number; height?: number; depth?: number; length?: number }
    | undefined;

  if (!img) {
    unsupported.push(`${label}: image metadata unavailable`);
    return 0;
  }

  // CubeTexture: 6 faces
  if (texture instanceof THREE.CubeTexture && Array.isArray(img)) {
    let cubeBytes = 0;
    for (let f = 0; f < img.length; f++) {
      const face = img[f] as { width?: number; height?: number } | undefined;
      cubeBytes += sumMipLevelBytes(
        face?.width ?? 0,
        face?.height ?? 0,
        1,
        texture.format,
        texture.type,
        texture.generateMipmaps,
        texture.internalFormat,
        `${label}[face ${f}]`,
        unsupported,
      );
    }
    return cubeBytes;
  }

  const width = img.width ?? 0;
  const height = img.height ?? 0;
  const depth =
    texture instanceof THREE.Data3DTexture || texture instanceof THREE.DataArrayTexture
      ? Math.max(1, img.depth ?? 1)
      : 1;

  return sumMipLevelBytes(
    width,
    height,
    depth,
    texture.format,
    texture.type,
    texture.generateMipmaps,
    texture.internalFormat,
    label,
    unsupported,
  );
}

/**
 * Estimates CPU-side texture and render-target memory in bytes (P1-02):
 * - Counts all unique Texture allocations INCLUDING render-target color & depth attachments.
 * - Uses internalFormat when set; supports packed & compressed formats; reports unsupported formats
 *   explicitly in `unsupportedDetails` instead of silently assuming RGBA.
 */
export function estimateTextureAndTargetBytes(
  root: THREE.Object3D | null | undefined,
  extraRenderTargets: THREE.RenderTarget[] = [],
): TextureMemoryEstimate {
  const standaloneTextures = new Set<THREE.Texture>();
  const allUniqueTextures = new Set<THREE.Texture>();
  const seenTargets = new Set<THREE.RenderTarget>();
  const unsupportedDetails: string[] = [];

  if (root) {
    if (root instanceof THREE.Scene) {
      if (root.environment instanceof THREE.Texture) {
        standaloneTextures.add(root.environment);
      }
      if (root.background instanceof THREE.Texture) {
        standaloneTextures.add(root.background);
      }
    }

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : [];
      for (const mat of mats) {
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            standaloneTextures.add(value);
          }
        }
      }

      const light = obj as THREE.DirectionalLight | THREE.SpotLight | THREE.PointLight;
      if (light.shadow?.map) {
        seenTargets.add(light.shadow.map);
      }
    });
  }

  for (const rt of extraRenderTargets) {
    seenTargets.add(rt);
  }

  let resolvedTextureBytes = 0;
  let multisampleRenderbufferBytes = 0;
  let depthStencilRenderbufferBytes = 0;
  let renderTargetAttachments = 0;
  const estimatedAllocations: string[] = [];

  for (const rt of seenTargets) {
    const samples = Math.max(1, rt.samples || 1);
    const isMultisampled = samples > 1;
    const depth = Math.max(1, rt.depth || 1);
    const attachments =
      Array.isArray(rt.textures) && rt.textures.length > 0 ? rt.textures : [rt.texture];

    // 1. Color attachments:
    //    - Resolved texture storage is ALWAYS single-sample (1x, with mipmaps if enabled).
    //    - When samples > 1 (WebGL2 MSAA), an ADDITIONAL multisample color renderbuffer
    //      is allocated at samples x base level (1 mip level only).
    for (const colorTex of attachments) {
      standaloneTextures.delete(colorTex); // Avoid double-counting bytes
      allUniqueTextures.add(colorTex); // Include attachment in uniqueTextures count
      renderTargetAttachments += 1;

      const label = `RenderTargetColor(${colorTex.name || colorTex.uuid.slice(0, 8)})`;
      resolvedTextureBytes += sumMipLevelBytes(
        rt.width,
        rt.height,
        depth,
        colorTex.format,
        colorTex.type,
        colorTex.generateMipmaps,
        colorTex.internalFormat,
        label,
        unsupportedDetails,
      );

      if (isMultisampled) {
        const msaaBaseBytes = sumMipLevelBytes(
          rt.width,
          rt.height,
          depth,
          colorTex.format,
          colorTex.type,
          false, // MSAA renderbuffers have no mipmap chain
          colorTex.internalFormat,
          `${label}[MSAA]`,
          unsupportedDetails,
        );
        multisampleRenderbufferBytes += msaaBaseBytes * samples;
        estimatedAllocations.push(
          `${label}: ${samples}x MSAA color renderbuffer (${msaaBaseBytes * samples} B) separate from 1x resolved texture`,
        );
      }
    }

    // 2. Depth / Stencil attachment (accounted independently from color):
    if (rt.depthTexture) {
      standaloneTextures.delete(rt.depthTexture);
      allUniqueTextures.add(rt.depthTexture);
      renderTargetAttachments += 1;

      const depthLabel = `RenderTargetDepthTex(${rt.depthTexture.name || rt.depthTexture.uuid.slice(0, 8)})`;
      const singleSampleDepthBytes = sumMipLevelBytes(
        rt.width,
        rt.height,
        depth,
        rt.depthTexture.format,
        rt.depthTexture.type,
        false,
        rt.depthTexture.internalFormat,
        depthLabel,
        unsupportedDetails,
      );
      // Resolved depth texture is 1x (never multiplied by samples)
      resolvedTextureBytes += singleSampleDepthBytes;

      // When MSAA is enabled alongside a depthTexture, WebGL2 also allocates a multisample depth renderbuffer
      if (isMultisampled) {
        multisampleRenderbufferBytes += singleSampleDepthBytes * samples;
        estimatedAllocations.push(
          `${depthLabel}: ${samples}x MSAA depth renderbuffer (${singleSampleDepthBytes * samples} B) separate from 1x resolved depth texture`,
        );
      }
    } else if (rt.depthBuffer) {
      // Unexposed depth/stencil renderbuffer (estimated 3 B/px depth24 or 4 B/px depth24_stencil8)
      const depthBpp = rt.stencilBuffer ? 4 : 3;
      const baseDepthBytes = rt.width * rt.height * depth * depthBpp;
      if (isMultisampled) {
        multisampleRenderbufferBytes += baseDepthBytes * samples;
        estimatedAllocations.push(
          `RenderTargetDepthRB: estimated ${samples}x MSAA ${rt.stencilBuffer ? "DEPTH24_STENCIL8" : "DEPTH_COMPONENT24"} renderbuffer (${baseDepthBytes * samples} B)`,
        );
      } else {
        depthStencilRenderbufferBytes += baseDepthBytes;
        estimatedAllocations.push(
          `RenderTargetDepthRB: estimated 1x ${rt.stencilBuffer ? "DEPTH24_STENCIL8" : "DEPTH_COMPONENT24"} renderbuffer (${baseDepthBytes} B)`,
        );
      }
    }
  }

  for (const tex of standaloneTextures) {
    allUniqueTextures.add(tex);
    resolvedTextureBytes += estimateSingleTextureBytes(tex, unsupportedDetails);
  }

  const estimatedBytes =
    resolvedTextureBytes + multisampleRenderbufferBytes + depthStencilRenderbufferBytes;

  return {
    uniqueTextures: allUniqueTextures.size,
    uniqueRenderTargets: seenTargets.size,
    renderTargetAttachments,
    resolvedTextureBytes,
    multisampleRenderbufferBytes,
    depthStencilRenderbufferBytes,
    estimatedBytes,
    estimatedAllocations,
    hasUnsupportedFormats: unsupportedDetails.length > 0,
    unsupportedDetails,
  };
}

export function collectRendererResourceCounts(
  gl: THREE.WebGLRenderer | null | undefined,
): RendererResourceCounts {
  if (!gl) {
    return { geometries: 0, textures: 0, drawCalls: 0, triangles: 0, frame: 0 };
  }
  return {
    geometries: gl.info.memory.geometries,
    textures: gl.info.memory.textures,
    drawCalls: gl.info.render.calls,
    triangles: gl.info.render.triangles,
    frame: gl.info.render.frame,
  };
}
