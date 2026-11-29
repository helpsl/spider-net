/** Messages between the game and GrassWorker. */

export interface GrassVariant {
  seed: number;
  /** Blade length, metres. */
  bladeLength: number;
  /** Verdant's leafDensity: about 44 blades at 1. */
  density: number;
  /** Blade level of detail: 0 full, 2 (14 triangles a blade), 3 (6). */
  lod: number;
  /** Blade width as a fraction of its length (Verdant's laminaAspect; real grass about 0.012). */
  aspect: number;
  /** How far blades arch over (Verdant's bladeArch: its grass is 0.78, low and spreading). */
  arch: number;
}

export interface GrassRequest {
  variants: GrassVariant[];
}

/** One tussock's mesh: interleaved vertices (FloatsPerVertex each) and triangles. */
export interface GrassTussock {
  Vertices: Float32Array;
  Indices: Uint16Array;
}

export interface GrassReply {
  tussocks: GrassTussock[];
}

/** Position 3, normal 3, colour 3, wind 3 (sway, flutter, phase), ambient occlusion 1. */
export const FloatsPerVertex = 13;
