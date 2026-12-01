import { vec3, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../core/GraphicsDevice";
import PrimitiveMesh from "../core/PrimitiveMesh";
import type { Geometry } from "../core/primitives/GeometricPrimitive";
import type Color from "../types/Color";

type Triangle = [ReadonlyVec3, ReadonlyVec3, ReadonlyVec3];

/**
 * Flat-shaded geometry for one convex piece. Each triangle is wound so it
 * faces away from the piece's centre, so the winding can't come out inside
 * out however the corners are listed.
 */
function ConvexPieceGeometry(triangles: Triangle[]): Geometry {
  const centre = vec3.create();
  for (const t of triangles)
    for (const p of t)
      vec3.add(centre, centre, p);
  vec3.scale(centre, centre, 1 / (triangles.length * 3));

  const data = new Float32Array(triangles.length * 3 * 6);
  let k = 0;
  for (const [a, b0, c0] of triangles) {
    let b = b0, c = c0;
    const normal = vec3.cross(vec3.create(), vec3.sub(vec3.create(), b, a), vec3.sub(vec3.create(), c, a));
    const middle = vec3.fromValues((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3);
    if (vec3.dot(normal, vec3.sub(middle, middle, centre)) < 0) {
      [b, c] = [c, b];
      vec3.negate(normal, normal);
    }
    vec3.normalize(normal, normal);
    for (const p of [a, b, c]) {
      data.set([p[0], p[1], p[2], normal[0], normal[1], normal[2]], k);
      k += 6;
    }
  }

  const attributes: Geometry['attributes'] = new Map();
  attributes.set(0, { size: 3, type: 'FLOAT', offset: 0 });
  attributes.set(1, { size: 3, type: 'FLOAT', offset: 12 });
  return {
    attributes,
    vertexBuffer: data.buffer,
    stride: 24,
    mode: 'TRIANGLES',
    indexBuffer: Uint16Array.from({ length: triangles.length * 3 }, (_, i) => i),
  };
}

/** Triangles joining two rings of corners (same count), plus caps if asked. */
function LoftBetweenRings(rings: ReadonlyVec3[][], capStart: ReadonlyVec3 | null, capEnd: ReadonlyVec3 | null): Triangle[] {
  const triangles: Triangle[] = [];
  for (let r = 0; r + 1 < rings.length; r++) {
    const a = rings[r], b = rings[r + 1];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      triangles.push([a[i], b[i], b[j]], [a[i], b[j], a[j]]);
    }
  }
  const fanAroundTip = (ring: ReadonlyVec3[], tip: ReadonlyVec3) => {
    for (let i = 0; i < ring.length; i++)
      triangles.push([tip, ring[i], ring[(i + 1) % ring.length]]);
  };
  if (capStart)
    fanAroundTip(rings[0], capStart);
  if (capEnd)
    fanAroundTip(rings[rings.length - 1], capEnd);
  return triangles;
}

/** A flat slab between two outlines (top and bottom), e.g. a wing or fin. */
function SlabBetweenOutlines(top: ReadonlyVec3[], bottom: ReadonlyVec3[]): Triangle[] {
  const triangles = LoftBetweenRings([top, bottom], null, null);
  for (let i = 1; i + 1 < top.length; i++) {
    triangles.push([top[0], top[i], top[i + 1]]);
    triangles.push([bottom[0], bottom[i], bottom[i + 1]]);
  }
  return triangles;
}

const mirrorAcrossX = (points: ReadonlyVec3[]) => points.map(([x, y, z]) => vec3.fromValues(-x, y, z));

export interface ShipPart {
  mesh: PrimitiveMesh;
  color: Color;
  /** Unlit parts glow (the engine). */
  emissive: boolean;
  /** Painted in the player's colour on other players' ships. */
  painted: boolean;
}

/**
 * A small low-poly spaceship, about 9 m long, built in code. It points
 * down -Z with +Y up, centred on its middle.
 */
export default function ShipModel(gpu: GraphicsDevice): ShipPart[] {
  // Fuselage: nose, two cross-section rings, flat tail.
  const crossSectionRing = (z: number, w: number, top: number, bottom: number): ReadonlyVec3[] => [
    [0, top, z], [w, top * 0.35, z], [w * 0.85, bottom * 0.6, z], [0, bottom, z],
    [-w * 0.85, bottom * 0.6, z], [-w, top * 0.35, z],
  ];
  const fuselage = LoftBetweenRings([crossSectionRing(-1.2, 1.05, 0.85, -0.55), crossSectionRing(2.6, 0.85, 0.7, -0.5)], [0, 0, -5], [0, 0.05, 3.1]);

  // Swept wings, thin slabs either side.
  const wingTop: ReadonlyVec3[] = [[0.7, 0.05, -0.6], [5.0, -0.15, 2.0], [5.0, -0.15, 2.9], [0.7, 0.05, 2.6]];
  const wingBottom = wingTop.map(([x, y, z]) => vec3.fromValues(x, y - 0.18, z));

  // Tail fin on top, and the canopy over the cockpit.
  const fin = SlabBetweenOutlines(
    [[0.09, 0.6, 1.0], [0.09, 2.0, 2.6], [0.09, 2.0, 3.1], [0.09, 0.6, 3.0]],
    [[-0.09, 0.6, 1.0], [-0.09, 2.0, 2.6], [-0.09, 2.0, 3.1], [-0.09, 0.6, 3.0]]);
  const canopy = LoftBetweenRings([[[0.45, 0.55, -2.4], [0.5, 0.6, -0.4], [-0.5, 0.6, -0.4], [-0.45, 0.55, -2.4]]], [0, 1.15, -1.2], null);
  canopy.push([[0.45, 0.55, -2.4], [0.5, 0.6, -0.4], [-0.5, 0.6, -0.4]], [[0.45, 0.55, -2.4], [-0.5, 0.6, -0.4], [-0.45, 0.55, -2.4]]);

  // Engine glow at the tail.
  const engine = LoftBetweenRings([crossSectionRing(3.05, 0.55, 0.45, -0.35), crossSectionRing(3.35, 0.45, 0.35, -0.28)], null, [0, 0.03, 3.4]);

  const hull: Color = [0.82, 0.84, 0.88, 1];
  const trim: Color = [0.85, 0.32, 0.18, 1];
  return [
    { mesh: new PrimitiveMesh(gpu, ConvexPieceGeometry(fuselage)), color: hull, emissive: false, painted: true },
    { mesh: new PrimitiveMesh(gpu, ConvexPieceGeometry(SlabBetweenOutlines(wingTop, wingBottom))), color: hull, emissive: false, painted: true },
    { mesh: new PrimitiveMesh(gpu, ConvexPieceGeometry(SlabBetweenOutlines(mirrorAcrossX(wingTop), mirrorAcrossX(wingBottom)))), color: hull, emissive: false, painted: true },
    { mesh: new PrimitiveMesh(gpu, ConvexPieceGeometry(fin)), color: trim, emissive: false, painted: false },
    { mesh: new PrimitiveMesh(gpu, ConvexPieceGeometry(canopy)), color: [0.1, 0.18, 0.3, 1], emissive: false, painted: false },
    { mesh: new PrimitiveMesh(gpu, ConvexPieceGeometry(engine)), color: [1, 0.62, 0.2, 1], emissive: true, painted: false },
  ];
}
