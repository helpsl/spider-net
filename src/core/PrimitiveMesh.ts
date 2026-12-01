import { UploadGeometryToGpu, type Geometry } from "./primitives/GeometricPrimitive";

/**
 * A geometric primitive uploaded to the GPU, drawable solid or as a
 * wireframe. WebGL has no wireframe fill mode, so the wireframe is a second
 * index buffer holding each triangle edge once, drawn as lines.
 */
export default class PrimitiveMesh {
  private readonly solid;
  private readonly wire;

  constructor(gl: WebGL2RenderingContext, geometry: Readonly<Geometry>) {
    if (geometry.mode !== 'TRIANGLES' || !geometry.indexBuffer)
      throw new Error("PrimitiveMesh expects indexed triangles");
    this.solid = UploadGeometryToGpu(gl, geometry);
    this.wire = UploadGeometryToGpu(gl, { ...geometry, mode: 'LINES', indexBuffer: PrimitiveMesh.buildEdgeIndices(geometry.indexBuffer) });
  }

  /** Each edge of the triangle list, once. */
  private static buildEdgeIndices(triangles: Uint16Array) {
    const seen = new Set<number>();
    const lines: number[] = [];
    for (let i = 0; i + 2 < triangles.length; i += 3) {
      for (const [a, b] of [[triangles[i], triangles[i + 1]], [triangles[i + 1], triangles[i + 2]], [triangles[i + 2], triangles[i]]]) {
        const key = Math.min(a, b) * 0x10000 + Math.max(a, b);
        if (!seen.has(key)) {
          seen.add(key);
          lines.push(a, b);
        }
      }
    }
    return new Uint16Array(lines);
  }

  /** Draws with whatever program is in use. */
  Draw(gl: WebGL2RenderingContext, wireframe = false) {
    const mesh = wireframe ? this.wire : this.solid;
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(mesh.mode, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
}
