/** Grass tussocks, as GrassRenderer keeps them. */

/** One tussock's mesh: interleaved vertices (FloatsPerVertex each) and triangles. */
export interface GrassTussock {
  Vertices: Float32Array;
  Indices: Uint16Array;
}

/** Position 3, normal 3, colour 3, wind 3 (sway, flutter, phase), ambient occlusion 1. */
export const FloatsPerVertex = 13;
