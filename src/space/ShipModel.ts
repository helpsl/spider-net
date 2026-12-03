import { vec3, type ReadonlyVec3 } from "gl-matrix";
import PrimitiveMesh from "../core/PrimitiveMesh";
import type { Geometry } from "../core/primitives/GeometricPrimitive";
import type Color from "../types/Color";

type Triangle = [ReadonlyVec3, ReadonlyVec3, ReadonlyVec3];

/**
 * Flat-shaded geometry for one convex piece. Each triangle is wound so it
 * faces away from the piece's centre, so the winding can't come out inside
 * out however the corners are listed; or, given `facing`, towards the
 * direction it gives for the triangle's middle (for pieces that aren't
 * convex, such as the inside of the engine's nozzle).
 */
function ConvexPieceGeometry(triangles: Triangle[], facing?: (middle: ReadonlyVec3) => ReadonlyVec3): Geometry {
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
    const out = facing ? facing(middle) : vec3.sub(vec3.create(), middle, centre);
    if (vec3.dot(normal, out) < 0) {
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

/**
 * What a part is made of, for physically based shading (ShipRenderer):
 * its colour (sRGB, as the game's colours), metal or not, how rough, and
 * any light it gives off of its own.
 */
export interface ShipMaterial {
  base: Color;
  /** 1: bare metal (reflections tinted by its colour); 0: paint, glass (a dielectric: about 4% reflected head on). */
  metalness: number;
  /** 0: mirror smooth .. 1: matt. */
  roughness: number;
  /** Light it gives off of its own (see ShipState): the engine's hot core with the throttle, the cockpit's instruments faintly. */
  emission?: 'engine' | 'instruments';
}

export interface ShipPart {
  mesh: PrimitiveMesh;
  material: ShipMaterial;
  /** Painted in the player's colour on other players' ships. */
  painted: boolean;
}

/**
 * A light on the ship (in its own frame), drawn as a glow (ShipRenderer):
 * the navigation lights (red to port, green to starboard, white astern),
 * the red anti-collision beacon, and the engine's exhaust.
 */
export interface ShipLight {
  position: ReadonlyVec3;
  /** Which way it shines (unit): it fades out away from that, so a light behind the hull doesn't show through it. */
  facing: ReadonlyVec3;
  /** How far round from `facing` it still shines fully, and where it's gone (cosines of the angles). */
  full: number;
  gone: number;
  /** Linear colour times intensity (candela-ish, scaled for the game's exposure). */
  color: ReadonlyVec3;
  kind: 'steady' | 'beacon' | 'engine';
}

/** What a ship is doing, for its lights: its throttle (0..1, negative: airbrakes), whether it's landed, the time (seconds, for the beacon). */
export interface ShipState {
  throttle: number;
  landed: boolean;
  time: number;
}

/** A ring of `count` corners round the Z axis at `z`, `rx` across and `ry` high, centred at height `y`. */
const Ring = (z: number, rx: number, ry: number, y: number, count = 14): ReadonlyVec3[] =>
  Array.from({ length: count }, (_, i) => {
    const a = i / count * Math.PI * 2;
    return vec3.fromValues(Math.cos(a) * rx, y + Math.sin(a) * ry, z);
  });

/**
 * A small low-poly spaceship, about 9 m long, built in code. It points
 * down -Z with +Y up (so +X is to starboard), centred on its middle.
 *
 * Its materials are what such a craft is made of: a painted hull (the
 * player's colour on others' ships) with an orange-red fin, tinted glass
 * over the cockpit, and a bare metal engine nozzle, heat-tinted, sooty
 * inside. Only what would give off light does: the hot core of the engine
 * with the throttle, the instruments faintly through the canopy, and the
 * lights (see ShipLights).
 */
export default function ShipModel(gl: WebGL2RenderingContext): ShipPart[] {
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

  // The engine at the tail: a nozzle (its outside, its lip, and its inside,
  // facing in, as the chase camera looks straight into it), and deep in it
  // the hot core.
  const y = 0.05, outerFront = Ring(3.0, 0.56, 0.44, y), outerBack = Ring(3.45, 0.5, 0.4, y);
  const innerFront = Ring(3.15, 0.42, 0.33, y), innerBack = Ring(3.45, 0.45, 0.35, y);
  const axisOut = (m: ReadonlyVec3) => vec3.fromValues(m[0], m[1] - y, 0);
  const axisIn = (m: ReadonlyVec3) => vec3.fromValues(-m[0], y - m[1], 0);
  const nozzle = ConvexPieceGeometry([...LoftBetweenRings([outerFront, outerBack], null, null)], axisOut);
  const lip = ConvexPieceGeometry(LoftBetweenRings([outerBack, innerBack], null, null), () => [0, 0, 1]);
  const throat = ConvexPieceGeometry(LoftBetweenRings([innerFront, innerBack], null, null), axisIn);
  const core = ConvexPieceGeometry(LoftBetweenRings([innerFront], null, [0, y, 3.2]), () => [0, 0, 1]);

  const hull: ShipMaterial = { base: [0.8, 0.82, 0.85, 1], metalness: 0, roughness: 0.4 };
  return [
    { mesh: new PrimitiveMesh(gl, ConvexPieceGeometry(fuselage)), material: hull, painted: true },
    { mesh: new PrimitiveMesh(gl, ConvexPieceGeometry(SlabBetweenOutlines(wingTop, wingBottom))), material: hull, painted: true },
    { mesh: new PrimitiveMesh(gl, ConvexPieceGeometry(SlabBetweenOutlines(mirrorAcrossX(wingTop), mirrorAcrossX(wingBottom)))), material: hull, painted: true },
    { mesh: new PrimitiveMesh(gl, ConvexPieceGeometry(fin)), material: { base: [0.85, 0.32, 0.18, 1], metalness: 0, roughness: 0.45 }, painted: false },
    { mesh: new PrimitiveMesh(gl, ConvexPieceGeometry(canopy)), material: { base: [0.03, 0.04, 0.05, 1], metalness: 0, roughness: 0.04, emission: 'instruments' }, painted: false },
    // Titanium, blued and strawed by the heat.
    { mesh: new PrimitiveMesh(gl, nozzle), material: { base: [0.5, 0.46, 0.44, 1], metalness: 1, roughness: 0.35 }, painted: false },
    { mesh: new PrimitiveMesh(gl, lip), material: { base: [0.38, 0.36, 0.4, 1], metalness: 1, roughness: 0.4 }, painted: false },
    { mesh: new PrimitiveMesh(gl, throat), material: { base: [0.12, 0.11, 0.1, 1], metalness: 1, roughness: 0.65 }, painted: false },
    { mesh: new PrimitiveMesh(gl, core), material: { base: [0.05, 0.05, 0.05, 1], metalness: 0, roughness: 0.8, emission: 'engine' }, painted: false },
  ];
}

/**
 * The ship's lights, as aircraft carry them: red on the port (left) wing
 * tip and green on the starboard, each shining forward and out to its own
 * side; white astern, on the fin; a red anti-collision beacon on top of
 * the fin, flashing; and the engine's exhaust glow.
 */
export const ShipLights: ShipLight[] = [
  { position: [-5.04, -0.24, 2.3], facing: vec3.normalize(vec3.create(), [-1, 0, -0.7]), full: 0.6, gone: -0.1, color: [1, 0.05, 0.02], kind: 'steady' },
  { position: [5.04, -0.24, 2.3], facing: vec3.normalize(vec3.create(), [1, 0, -0.7]), full: 0.6, gone: -0.1, color: [0.05, 1, 0.3], kind: 'steady' },
  { position: [0, 1.95, 3.14], facing: [0, 0, 1], full: 0.5, gone: -0.1, color: [0.9, 0.9, 0.85], kind: 'steady' },
  { position: [0, 2.06, 2.85], facing: [0, 1, 0], full: -0.2, gone: -0.6, color: [2, 0.08, 0.04], kind: 'beacon' },
  { position: [0, 0.05, 3.3], facing: [0, 0, 1], full: 0.3, gone: -0.05, color: [1, 1, 1], kind: 'engine' },
];
