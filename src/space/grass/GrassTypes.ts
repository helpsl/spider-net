/** Grass tussocks, as GrassRenderer keeps them. */

/** One tussock's mesh: interleaved vertices (FloatsPerVertex each) and triangles. */
export interface GrassTussock {
  Vertices: Float32Array;
  Indices: Uint16Array;
}

/** Position 3, normal 3, colour 3, wind 3 (sway, flutter, phase), ambient occlusion 1. */
export const FloatsPerVertex = 13;

/** Floats per instance: offset from the anchor (3), up (3), yaw, scale, tint, the ground's slope (3: see GrassRenderer's cellInstance). */
export const FloatsPerInstance = 12;

/** A tussock's mesh on the GPU, as GrassRenderer keeps them (and GrassCards bakes them). */
export interface TussockMesh {
  vertices: GPUBuffer;
  indices: GPUBuffer;
  indexCount: number;
}

/** A tussock mesh's vertex buffer (slot 0): locations 0-4. */
export const TussockVertexLayout: GPUVertexBufferLayout = {
  arrayStride: FloatsPerVertex * 4,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },    // position
    { shaderLocation: 1, offset: 12, format: 'float32x3' },   // normal
    { shaderLocation: 2, offset: 24, format: 'float32x3' },   // colour
    { shaderLocation: 3, offset: 36, format: 'float32x3' },   // wind: sway, flutter, phase
    { shaderLocation: 4, offset: 48, format: 'float32' },     // ambient occlusion
  ],
};

/** Tussock instances (slot 1): locations 5-8. */
export const TussockInstanceLayout: GPUVertexBufferLayout = {
  arrayStride: FloatsPerInstance * 4,
  stepMode: 'instance',
  attributes: [
    { shaderLocation: 5, offset: 0, format: 'float32x3' },    // offset from the anchor's surface point
    { shaderLocation: 6, offset: 12, format: 'float32x3' },   // up
    { shaderLocation: 7, offset: 24, format: 'float32x3' },   // yaw, scale, tint
    { shaderLocation: 8, offset: 36, format: 'float32x3' },   // the ground's slope
  ],
};
