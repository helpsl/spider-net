import type GraphicsDevice from "./GraphicsDevice";
import { UploadGeometryToGpu, type Geometry, type GpuGeometry } from "./primitives/GeometricPrimitive";

/**
 * A geometric primitive uploaded to the GPU, drawable solid or as a
 * wireframe (a second index buffer holding each triangle edge once, drawn
 * as lines). Draw it with an effect (BasicEffect.Draw).
 */
export default class PrimitiveMesh {
  readonly Solid: GpuGeometry;
  readonly Wire: GpuGeometry;

  constructor(gpu: GraphicsDevice, geometry: Readonly<Geometry>) {
    if (geometry.mode !== 'TRIANGLES' || !geometry.indexBuffer)
      throw new Error("PrimitiveMesh expects indexed triangles");
    this.Solid = UploadGeometryToGpu(gpu.Device, geometry);
    this.Wire = UploadGeometryToGpu(gpu.Device, { ...geometry, mode: 'LINES', indexBuffer: PrimitiveMesh.buildEdgeIndices(geometry.indexBuffer) });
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

  /** Records drawing it, with whatever pipeline and bind groups are set. */
  Draw(pass: GPURenderPassEncoder, wireframe = false) {
    const mesh = wireframe ? this.Wire : this.Solid;
    pass.setVertexBuffer(0, mesh.vertexBuffer);
    if (mesh.indexBuffer) {
      pass.setIndexBuffer(mesh.indexBuffer, 'uint16');
      pass.drawIndexed(mesh.count);
    } else
      pass.draw(mesh.count);
  }
}
