import { vec3, type ReadonlyVec2, type ReadonlyVec3 } from "gl-matrix";
import PrimitiveMesh from "../core/PrimitiveMesh";
import type { Geometry } from "../core/primitives/GeometricPrimitive";
import type Color from "../types/Color";

type Triangle = [ReadonlyVec3, ReadonlyVec3, ReadonlyVec3];

/** Two faces meeting at less than this angle are shaded as one smooth surface; more, as an edge. */
const CreaseAngle = 40 * Math.PI / 180;

/**
 * Geometry for one or more convex pieces drawn as one mesh. Each triangle
 * is wound so it faces away from its own piece's centre, so the winding
 * can't come out inside out however the corners are listed; or, given
 * `facing`, towards the direction it gives for the triangle's middle (for
 * pieces that aren't convex, such as the inside of the engine's nozzle).
 * Separate blocks (the skids, flaps, thruster quads) must be separate
 * pieces: one centre between them would turn the faces of each that look
 * towards it inside out, and culling would leave holes.
 *
 * Shaded smooth where faces meet at under CreaseAngle (the hull's curves,
 * the engine bells), with edges kept where they meet more sharply (a fin's
 * edges, the hull's chine, a block's corners): each corner's normal is the
 * faces' round it that lie near enough its own, weighted by their size.
 * `neighbours` adds faces from other meshes to that (the hull's top,
 * underside and nose are drawn apart, for their materials, but are one
 * surface), oriented by `facing` too.
 */
function ConvexPiecesGeometry(pieces: Triangle[][], facing?: (middle: ReadonlyVec3) => ReadonlyVec3, neighbours: Triangle[] = []): Geometry {
  const faces: { corners: ReadonlyVec3[], normal: vec3, area: number, piece: number }[] = [];
  const orient = (group: Triangle[], piece: number, keep: boolean) => {
    const centre = vec3.create();
    for (const t of group)
      for (const p of t)
        vec3.add(centre, centre, p);
    vec3.scale(centre, centre, 1 / (group.length * 3));
    const out: typeof faces = [];
    for (const [a, b0, c0] of group) {
      let b = b0, c = c0;
      const normal = vec3.cross(vec3.create(), vec3.sub(vec3.create(), b, a), vec3.sub(vec3.create(), c, a));
      const middle = vec3.fromValues((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3);
      const outward = facing ? facing(middle) : vec3.sub(vec3.create(), middle, centre);
      if (vec3.dot(normal, outward) < 0) {
        [b, c] = [c, b];
        vec3.negate(normal, normal);
      }
      const area = vec3.length(normal);
      if (area > 0)
        vec3.scale(normal, normal, 1 / area);
      out.push({ corners: [a, b, c], normal, area, piece: keep ? piece : -1 });
    }
    return out;
  };
  pieces.forEach((group, i) => faces.push(...orient(group, i, true)));
  const drawn = faces.length;
  if (neighbours.length)
    faces.push(...orient(neighbours, -1, false));

  // Faces round each corner (by where it is, to a tenth of a millimetre), in their own piece or shared.
  const key = (p: ReadonlyVec3, piece: number) => `${piece}:${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
  const around = new Map<string, number[]>();
  faces.forEach((f, i) => {
    for (const p of f.corners) {
      // (A neighbour counts for every drawn piece: it's another mesh's face of the same surface.)
      const pieceKeys = f.piece >= 0 ? [f.piece] : pieces.map((_, j) => j);
      for (const piece of pieceKeys) {
        const k = key(p, piece);
        const list = around.get(k);
        if (list)
          list.push(i);
        else
          around.set(k, [i]);
      }
    }
  });
  const cosCrease = Math.cos(CreaseAngle);

  const data = new Float32Array(drawn * 3 * 6);
  const normal = vec3.create();
  let k = 0;
  for (let i = 0; i < drawn; i++) {
    const f = faces[i];
    for (const p of f.corners) {
      vec3.zero(normal);
      for (const j of around.get(key(p, f.piece)) ?? [i]) {
        const g = faces[j];
        if (vec3.dot(g.normal, f.normal) >= cosCrease)
          vec3.scaleAndAdd(normal, normal, g.normal, g.area);
      }
      vec3.normalize(normal, normal);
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
    indexBuffer: Uint16Array.from({ length: drawn * 3 }, (_, i) => i),
  };
}

/** ConvexPiecesGeometry for a single convex piece. */
function ConvexPieceGeometry(triangles: Triangle[], facing?: (middle: ReadonlyVec3) => ReadonlyVec3, neighbours: Triangle[] = []): Geometry {
  return ConvexPiecesGeometry([triangles], facing, neighbours);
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

/**
 * A flat slab between two outlines (top and bottom), e.g. a wing or fin:
 * its faces cut into triangles no more than SlabEdge across (see SplitLongEdges).
 */
function SlabBetweenOutlines(top: ReadonlyVec3[], bottom: ReadonlyVec3[]): Triangle[] {
  const triangles = LoftBetweenRings([top, bottom], null, null);
  for (let i = 1; i + 1 < top.length; i++) {
    triangles.push([top[0], top[i], top[i + 1]]);
    triangles.push([bottom[0], bottom[i], bottom[i + 1]]);
  }
  return SplitLongEdges(triangles, SlabEdge);
}

/** Longest a slab's triangles' edges may be, metres (SplitLongEdges). */
const SlabEdge = 0.35;

/**
 * Cuts `triangles` until none has an edge longer than `longest`, halving
 * the long edges (each the same whichever triangle has it, so there are
 * no cracks). The depth drawn is the log of the distance (LogDepthGLSL),
 * worked out at the corners and spread straight across: on a triangle
 * metres long seen from close by, it's well off in the middle, enough for
 * the hull to show through a fin's root, sunk only centimetres into it.
 */
function SplitLongEdges(triangles: Triangle[], longest: number): Triangle[] {
  const middles = new Map<string, ReadonlyVec3>();
  const key = (p: ReadonlyVec3) => `${p[0].toFixed(5)},${p[1].toFixed(5)},${p[2].toFixed(5)}`;
  const middle = (a: ReadonlyVec3, b: ReadonlyVec3) => {
    const ka = key(a), kb = key(b), k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    let m = middles.get(k);
    if (!m)
      middles.set(k, m = vec3.lerp(vec3.create(), a, b, 0.5));
    return m;
  };
  let list = triangles;
  for (let pass = 0; pass < 8; pass++) {
    const next: Triangle[] = [];
    let split = false;
    for (const [a, b, c] of list) {
      const ab = vec3.distance(a, b) > longest, bc = vec3.distance(b, c) > longest, ca = vec3.distance(c, a) > longest;
      if (ab && bc && ca) {
        const mab = middle(a, b), mbc = middle(b, c), mca = middle(c, a);
        next.push([a, mab, mca], [mab, b, mbc], [mca, mbc, c], [mab, mbc, mca]);
      } else if (ab && bc) {
        const mab = middle(a, b), mbc = middle(b, c);
        next.push([mab, b, mbc], [a, mab, mbc], [a, mbc, c]);
      } else if (bc && ca) {
        const mbc = middle(b, c), mca = middle(c, a);
        next.push([mca, mbc, c], [a, b, mbc], [a, mbc, mca]);
      } else if (ca && ab) {
        const mca = middle(c, a), mab = middle(a, b);
        next.push([a, mab, mca], [mab, b, c], [mab, c, mca]);
      } else if (ab) {
        const m = middle(a, b);
        next.push([a, m, c], [m, b, c]);
      } else if (bc) {
        const m = middle(b, c);
        next.push([a, b, m], [a, m, c]);
      } else if (ca) {
        const m = middle(c, a);
        next.push([a, b, m], [m, b, c]);
      } else {
        next.push([a, b, c]);
        continue;
      }
      split = true;
    }
    list = next;
    if (!split)
      break;
  }
  return list;
}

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
  /**
   * The detail worked out on it per pixel (ShipRenderer): painted panels
   * (panel lines, soot towards the base), heat-shield tiles (a staggered
   * grid, each tile a little different, some replaced), the base's sooty
   * metal, or an engine's bell (heat tinted towards its exit). None if left out.
   */
  surface?: 'paint' | 'tiles' | 'base' | 'bell';
}

export interface ShipPart {
  mesh: PrimitiveMesh;
  material: ShipMaterial;
  /** Painted in the player's colour on other players' ships. */
  painted: boolean;
  /** The skids: they stay on the ground as the hull sinks onto them (ShipState.compression). */
  skids?: boolean;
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
  /** Its colour (linear). An engine's glow: its brightness too, as ShipRenderer's glows are written. */
  color: ReadonlyVec3;
  /** A lamp's luminous intensity, candela (its colour then only a colour). */
  candela?: number;
  kind: 'steady' | 'beacon' | 'engine';
}

/**
 * What a ship is doing, for its lights and jets: its throttle (0..1,
 * negative: airbrakes), whether it's landed, the time (seconds, for the
 * beacon); and its stick (Ship.SmoothedSteer: x turns right, y pitches up)
 * with how much of that turning its thrusters do (Ship.ThrusterShare), for
 * the thrusters firing.
 */
export interface ShipState {
  throttle: number;
  /** How hot the air makes it (Ship.ReentryHeat): its nose and belly glow, and a trail of glowing air streams back. */
  heat?: number;
  /** How far the hull's sunk onto its skids (Ship.Compression), metres: they're drawn that much higher in its frame, so they stay on the ground. */
  compression?: number;
  landed: boolean;
  time: number;
  steer?: ReadonlyVec2;
  thrusters?: number;
}

/** A ring of `count` corners round the Z axis at `z`, `rx` across and `ry` high, centred at `x`, `y`. */
const Ring = (z: number, rx: number, ry: number, y: number, count = 14, x = 0): ReadonlyVec3[] =>
  Array.from({ length: count }, (_, i) => {
    const a = i / count * Math.PI * 2;
    return vec3.fromValues(x + Math.cos(a) * rx, y + Math.sin(a) * ry, z);
  });

/** Triangles joining open strips of corners (same count, not closed round). */
function LoftStrips(strips: ReadonlyVec3[][]): Triangle[] {
  const triangles: Triangle[] = [];
  for (let r = 0; r + 1 < strips.length; r++) {
    const a = strips[r], b = strips[r + 1];
    for (let i = 0; i + 1 < a.length; i++)
      triangles.push([a[i], b[i], b[i + 1]], [a[i], b[i + 1], a[i + 1]]);
  }
  return triangles;
}

/**
 * The hull's stations, nose to base: z, half width, the top's height and
 * the flat bottom's. Every one of them changes ever more slowly towards the
 * base (concave), so the whole hull is convex.
 */
const Stations: [number, number, number, number][] = [
  [-4.8, 0.55, 0.05, -0.62],
  [-3.6, 1.05, 0.45, -0.78],
  [-2.6, 1.27, 0.67, -0.82],
  [-1.8, 1.45, 0.85, -0.85],
  [0.4, 1.65, 1.0, -0.85],
  [2.2, 1.7, 0.95, -0.85],
  [3.2, 1.65, 0.85, -0.85],
];
const NoseTip: ReadonlyVec3 = [0, -0.35, -5.6];
/** The hull's base: the flat back the engines stand out of. */
export const HullBase = 3.2;
/** Corners along the bottom (chine to chine) and over the top (chine to chine). */
const BottomCorners = 9, TopCorners = 13;

/**
 * One station's cross-section, D-shaped as a lifting body's is: a flat
 * bottom rounding up at the chines, then a low dome over the top. Returned
 * as its bottom (port chine to starboard) and top (starboard chine over to
 * port), sharing the chines.
 */
function Section([z, w, top, bottom]: [number, number, number, number]) {
  const chineY = bottom + 0.28 * (top - bottom);
  const flat = 0.72 * w;
  const bottomStrip: ReadonlyVec3[] = [];
  for (let i = 0; i < BottomCorners; i++) {
    const u = i / (BottomCorners - 1) * 2 - 1;   // -1 port chine .. 1 starboard chine
    const a = Math.abs(u);
    // Flat across the middle, rounding up into the chines.
    const x = a < 0.6 ? u / 0.6 * flat * 0.9 : Math.sign(u) * (flat * 0.9 + (w - flat * 0.9) * Math.sin((a - 0.6) / 0.4 * Math.PI / 2));
    const y = a < 0.6 ? bottom : bottom + (chineY - bottom) * (1 - Math.cos((a - 0.6) / 0.4 * Math.PI / 2));
    bottomStrip.push(vec3.fromValues(x, y, z));
  }
  const topStrip: ReadonlyVec3[] = [];
  for (let i = 0; i < TopCorners; i++) {
    const a = i / (TopCorners - 1) * Math.PI;    // 0 starboard chine .. pi port chine
    topStrip.push(vec3.fromValues(Math.cos(a) * w, chineY + Math.sin(a) * (top - chineY), z));
  }
  return { bottom: bottomStrip, top: topStrip };
}

/** The hull's middle at `z` (between its top and bottom), for facing its triangles outwards. */
function HullAxis(z: number): ReadonlyVec3 {
  if (z <= Stations[0][0]) {
    const t = (z - NoseTip[2]) / (Stations[0][0] - NoseTip[2]);
    return [0, NoseTip[1] + t * ((Stations[0][2] + Stations[0][3]) / 2 - NoseTip[1]), z];
  }
  for (let i = 0; i + 1 < Stations.length; i++) {
    const [z0, , t0, b0] = Stations[i], [z1, , t1, b1] = Stations[i + 1];
    if (z <= z1) {
      const t = (z - z0) / (z1 - z0);
      return [0, ((t0 + b0) / 2) * (1 - t) + ((t1 + b1) / 2) * t, z];
    }
  }
  const [, , t, b] = Stations[Stations.length - 1];
  return [0, (t + b) / 2, z];
}
const FromHullAxis = (m: ReadonlyVec3) => vec3.sub(vec3.create(), m, HullAxis(m[2]));

/** The hull's section at z, between stations as the hull's facets join them: its half width, top and (flat) bottom. */
function StationAt(z: number): [number, number, number] {
  let i = 0;
  while (i + 2 < Stations.length && z > Stations[i + 1][0])
    i++;
  const [z0, w0, t0, b0] = Stations[i], [z1, w1, t1, b1] = Stations[i + 1];
  const t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
  return [w0 + (w1 - w0) * t, t0 + (t1 - t0) * t, b0 + (b1 - b0) * t];
}

/**
 * The height of the hull's top at (x, z), on the curve its corners lie on
 * (a little above the flat facets between them), for setting things onto
 * it: between stations it's interpolated as the hull is.
 */
function HullTopAt(x: number, z: number): number {
  const [w, top, bottom] = StationAt(z);
  const chineY = bottom + 0.28 * (top - bottom);
  const c = Math.min(1, Math.abs(x) / w);
  return chineY + Math.sqrt(1 - c * c) * (top - chineY);
}

/** An engine: its exit's centre (in the base) and radius, as ShipRenderer's plumes start from. */
export interface Nozzle { exit: ReadonlyVec3; radius: number }
/** The three engines in the base: a bigger one above, two below either side, swivelling (gimballed) to steer. */
export const Nozzles: Nozzle[] = [
  { exit: [0, 0.25, 3.75], radius: 0.3 },
  { exit: [-0.78, -0.4, 3.7], radius: 0.24 },
  { exit: [0.78, -0.4, 3.7], radius: 0.24 },
];

/**
 * The reaction control thrusters, in four quads (nose and tail, either
 * side), as spacecraft steer where there's no air to push on: each quad has
 * jets up, down, and outwards. Each fires for one way of turning (see
 * ShipRenderer): `pitch` and `yaw` say which way (+1, -1) of the stick
 * fires it, for the turn it gives (nose up / nose right), 0 if neither.
 */
export interface RcsJet { position: ReadonlyVec3; direction: ReadonlyVec3; pitch: number; yaw: number }
const Quads: [number, number, number][] = [[-0.98, 0.05, -3.4], [0.98, 0.05, -3.4], [-1.62, 0.2, 2.6], [1.62, 0.2, 2.6]];
export const RcsJets: RcsJet[] = Quads.flatMap(([x, y, z]) => {
  const nose = z < 0 ? 1 : -1, side = Math.sign(x);
  return [
    // Down at the nose (or up at the tail) lifts the nose: nose up.
    { position: [x, y - 0.14, z], direction: [0, -1, 0], pitch: nose, yaw: 0 },
    { position: [x, y + 0.14, z], direction: [0, 1, 0], pitch: -nose, yaw: 0 },
    // Out to port at the nose (or to starboard at the tail) swings the nose to starboard: right.
    { position: [x + side * 0.14, y, z], direction: [side, 0, 0], pitch: 0, yaw: -side * nose },
  ];
});

/**
 * A small, nimble spacecraft, about 9.5 m long, built in code: a lifting
 * body, as NASA's HL-20 and Sierra Space's Dream Chaser are (the hull
 * itself gives the lift: no wings), for flying in the air and out of it.
 * It points down -Z with +Y up (so +X is to starboard), centred on its
 * middle.
 *
 * - The hull: flat bottomed and round topped, blunt at the nose; its
 *   underside and nose black heat-shield tiles (for coming back in), its
 *   top painted (the player's colour on others' ships).
 * - Two fins canted out at the tail and a small one in the middle, with
 *   body flaps under the base, for flying in the air.
 * - Three engines in the blunt base, bare metal, heat-tinted, sooty
 *   inside, their cores glowing with the throttle.
 * - Four quads of thrusters, nose and tail (RcsJets), for steering where
 *   the air's too thin.
 * - Small, thick windows, not a bubble canopy; flush skids to land on.
 * - Navigation lights and a beacon (ShipLights).
 */
export default function ShipModel(gl: WebGL2RenderingContext): ShipPart[] {
  const sections = Stations.map(Section);
  // The nose cap, tip to the first station, all heat shield; then the
  // underside (heat shield) and the top (paint) back to the base.
  const ringAt0: ReadonlyVec3[] = [...sections[0].bottom, ...sections[0].top.slice(1, -1)];
  const noseCap: Triangle[] = ringAt0.map((p, i) => [NoseTip, p, ringAt0[(i + 1) % ringAt0.length]] as Triangle);
  const underside = LoftStrips(sections.map((s) => s.bottom));
  const top = LoftStrips(sections.map((s) => s.top));
  // The base: flat, closing the hull's last section.
  const last = sections[sections.length - 1];
  const baseRing: ReadonlyVec3[] = [...last.bottom, ...last.top.slice(1, -1)];
  const baseCentre: ReadonlyVec3 = HullAxis(HullBase);
  const base: Triangle[] = baseRing.map((p, i) => [baseCentre, p, baseRing[(i + 1) % baseRing.length]] as Triangle);

  // Windows: a band over the top just behind the nose, pushed out a little.
  const windowRows = [1, 2].map((s) => sections[s].top.slice(4, 9).map((p) => {
    const out = vec3.normalize(vec3.create(), FromHullAxis(p));
    return vec3.scaleAndAdd(vec3.create(), p, out, 0.015);
  }));
  const windows = LoftStrips(windowRows);

  // Fins: two canted out from the top's shoulders at the tail, and a small
  // one in the middle; thin slabs.
  const fin = (root: ReadonlyVec3[], tip: ReadonlyVec3[], thickness: number, normal: ReadonlyVec3) => {
    const outline = [...root, ...[...tip].reverse()];
    return SlabBetweenOutlines(outline.map((p) => vec3.scaleAndAdd(vec3.create(), p, normal, thickness / 2)),
      outline.map((p) => vec3.scaleAndAdd(vec3.create(), p, normal, -thickness / 2)));
  };
  const cant = 0.75;   // radians out from upright
  const starboardFinNormal = vec3.fromValues(Math.cos(cant), -Math.sin(cant), 0);
  // The roots sit a little into the hull, so there's no gap between them however it curves.
  const finRoot = (x: number, z: number): ReadonlyVec3 => [x, HullTopAt(x, z) - 0.06, z];
  // A canted fin's roots: where its plane (through its tip, square to
  // `normal`) meets the hull (a little into it) at `z`, so the fin's flat:
  // roots just above the hull at the same x, where the top's at different
  // heights, would twist it, its faces shaded in facets.
  const cantedRoot = (tip: ReadonlyVec3, normal: ReadonlyVec3, z: number): ReadonlyVec3 => {
    const side = Math.sign(tip[0]);
    // The plane's height at x (it's square to the ship's length: no z in its normal).
    const planeY = (x: number) => tip[1] - (x - tip[0]) * normal[0] / normal[1];
    // Bisect along the plane from inside the hull's top out to the tip.
    let inside = 0.3 * side, outside = tip[0];
    for (let i = 0; i < 40; i++) {
      const x = (inside + outside) / 2;
      if (planeY(x) > HullTopAt(x, z) - 0.06)
        outside = x;
      else
        inside = x;
    }
    const x = (inside + outside) / 2;
    return [x, planeY(x), z];
  };
  const starboardTips: ReadonlyVec3[] = [[2.45, 1.62, 2.05], [2.45, 1.62, 3.25]];
  const starboardFin = fin([cantedRoot(starboardTips[1], starboardFinNormal, 0.4), cantedRoot(starboardTips[1], starboardFinNormal, 3.2)],
    starboardTips, 0.09, starboardFinNormal);
  const portFinNormal = vec3.fromValues(-starboardFinNormal[0], starboardFinNormal[1], 0);
  const portTips: ReadonlyVec3[] = starboardTips.map(([x, y, z]) => [-x, y, z]);
  const portFin = fin([cantedRoot(portTips[1], portFinNormal, 0.4), cantedRoot(portTips[1], portFinNormal, 3.2)], portTips, 0.09, portFinNormal);
  const centreFin = fin([finRoot(0, 1.4), finRoot(0, 3.2)], [[0, 1.6, 2.6], [0, 1.6, 3.25]], 0.08, [1, 0, 0]);
  // Body flaps under the base, either side of the lower engines.
  const flap = (x0: number, x1: number) => SlabBetweenOutlines(
    [[x0, -0.82, 3.15], [x1, -0.82, 3.15], [x1, -0.78, 3.6], [x0, -0.78, 3.6]],
    [[x0, -0.88, 3.15], [x1, -0.88, 3.15], [x1, -0.84, 3.6], [x0, -0.84, 3.6]]);

  // The engines: for each, its outside, lip and inside (facing in, as the
  // chase camera looks straight into them), and deep in it the hot core.
  const engines = Nozzles.map(({ exit, radius }) => {
    const [x, y, z] = exit;
    const front = z - 0.55;
    const outerFront = Ring(front, radius * 1.3, radius * 1.3, y, 14, x), outerBack = Ring(z, radius * 1.18, radius * 1.18, y, 14, x);
    const innerFront = Ring(front + 0.15, radius * 0.82, radius * 0.82, y, 14, x), innerBack = Ring(z, radius, radius, y, 14, x);
    const axisOut = (m: ReadonlyVec3) => vec3.fromValues(m[0] - x, m[1] - y, 0);
    const axisIn = (m: ReadonlyVec3) => vec3.fromValues(x - m[0], y - m[1], 0);
    return {
      outside: ConvexPieceGeometry(LoftBetweenRings([outerFront, outerBack], null, null), axisOut),
      lip: ConvexPieceGeometry(LoftBetweenRings([outerBack, innerBack], null, null), () => [0, 0, 1]),
      throat: ConvexPieceGeometry(LoftBetweenRings([innerFront, innerBack], null, null), axisIn),
      core: ConvexPieceGeometry(LoftBetweenRings([innerFront], null, [x, y, front + 0.05]), () => [0, 0, 1]),
    };
  });

  // The thruster quads: small blocks standing out of the hull.
  const block = (x: number, y: number, z: number, s: number) => {
    const b: ReadonlyVec3[] = [[x - s, y - s, z - s * 1.2], [x + s, y - s, z - s * 1.2], [x + s, y + s, z - s * 1.2], [x - s, y + s, z - s * 1.2]];
    return SlabBetweenOutlines(b, b.map(([px, py, pz]) => vec3.fromValues(px, py, pz + s * 2.4)));
  };
  const quads = Quads.map(([x, y, z]) => block(x, y, z, 0.13));

  // Skids, folded flush under the hull: two aft, one under the nose.
  // Their tops are set into the hull's flat bottom (deeper than the 3 cm
  // they spring down: ShipState.compression), so no gap shows above them.
  const skid = (x: number, z0: number, z1: number, w: number) => {
    const top0 = StationAt(z0)[2] + 0.05, top1 = StationAt(z1)[2] + 0.05;
    return SlabBetweenOutlines(
      [[x - w, top0, z0], [x + w, top0, z0], [x + w, top1, z1], [x - w, top1, z1]],
      [[x - w, -0.93, z0], [x + w, -0.93, z0], [x + w, -0.93, z1], [x - w, -0.93, z1]]);
  };

  const paint: ShipMaterial = { base: [0.86, 0.87, 0.88, 1], metalness: 0, roughness: 0.4, surface: 'paint' };
  // Heat-shield tiles: black glass-coated ceramic, a little sheen.
  const tiles: ShipMaterial = { base: [0.035, 0.035, 0.04, 1], metalness: 0, roughness: 0.6, surface: 'tiles' };
  const mesh = (g: Geometry) => new PrimitiveMesh(gl, g);
  const parts: ShipPart[] = [
    // (The hull's top, underside and nose: one surface, shaded smooth across where they meet.)
    { mesh: mesh(ConvexPieceGeometry(top, FromHullAxis, [...underside, ...noseCap])), material: paint, painted: true },
    { mesh: mesh(ConvexPieceGeometry(underside, FromHullAxis, [...top, ...noseCap])), material: tiles, painted: false },
    { mesh: mesh(ConvexPieceGeometry(noseCap, FromHullAxis, [...top, ...underside])), material: tiles, painted: false },
    // The base: bare, sooty metal round the engines.
    { mesh: mesh(ConvexPieceGeometry(base, () => [0, 0, 1])), material: { base: [0.16, 0.16, 0.17, 1], metalness: 1, roughness: 0.6, surface: 'base' }, painted: false },
    { mesh: mesh(ConvexPieceGeometry(windows, FromHullAxis)), material: { base: [0.03, 0.04, 0.05, 1], metalness: 0, roughness: 0.04, emission: 'instruments' }, painted: false },
    { mesh: mesh(ConvexPieceGeometry(starboardFin)), material: paint, painted: true },
    { mesh: mesh(ConvexPieceGeometry(portFin)), material: paint, painted: true },
    { mesh: mesh(ConvexPieceGeometry(centreFin)), material: { base: [0.85, 0.32, 0.18, 1], metalness: 0, roughness: 0.45, surface: 'paint' }, painted: false },
    { mesh: mesh(ConvexPiecesGeometry([flap(-1.25, -0.35), flap(0.35, 1.25)])), material: tiles, painted: false },
    { mesh: mesh(ConvexPiecesGeometry(quads)), material: { base: [0.2, 0.2, 0.21, 1], metalness: 0.6, roughness: 0.5 }, painted: false },
    { mesh: mesh(ConvexPiecesGeometry([skid(-1.0, 1.0, 2.8, 0.1), skid(1.0, 1.0, 2.8, 0.1), skid(0, -3.0, -2.2, 0.12)])),
      material: { base: [0.3, 0.3, 0.32, 1], metalness: 1, roughness: 0.5 }, painted: false, skids: true },
  ];
  for (const e of engines)
    parts.push(
      // Titanium, blued and strawed by the heat.
      { mesh: mesh(e.outside), material: { base: [0.5, 0.46, 0.44, 1], metalness: 1, roughness: 0.35, surface: 'bell' }, painted: false },
      { mesh: mesh(e.lip), material: { base: [0.38, 0.36, 0.4, 1], metalness: 1, roughness: 0.4 }, painted: false },
      { mesh: mesh(e.throat), material: { base: [0.12, 0.11, 0.1, 1], metalness: 1, roughness: 0.65 }, painted: false },
      { mesh: mesh(e.core), material: { base: [0.05, 0.05, 0.05, 1], metalness: 0, roughness: 0.8, emission: 'engine' }, painted: false },
    );
  return parts;
}

/**
 * The ship's lights, as aircraft carry them: red on the port fin's tip and
 * green on the starboard, each shining forward and out to its own side;
 * white astern, over the base; a red anti-collision beacon on top of the
 * middle fin, flashing; and each engine's exhaust glow. As bright as
 * aircraft's must be at the least: 40 candela the red and the green, 20
 * the white astern, 400 the beacon at its flash.
 */
export const ShipLights: ShipLight[] = [
  { position: [-2.5, 1.66, 2.15], facing: vec3.normalize(vec3.create(), [-1, 0.2, -0.7]), full: 0.6, gone: -0.1, color: [1, 0.05, 0.02], candela: 40, kind: 'steady' },
  { position: [2.5, 1.66, 2.15], facing: vec3.normalize(vec3.create(), [1, 0.2, -0.7]), full: 0.6, gone: -0.1, color: [0.05, 1, 0.3], candela: 40, kind: 'steady' },
  { position: [0, 0.82, 3.24], facing: [0, 0, 1], full: 0.5, gone: -0.1, color: [0.9, 0.9, 0.85], candela: 20, kind: 'steady' },
  { position: [0, 1.66, 2.95], facing: [0, 1, 0], full: -0.2, gone: -0.6, color: [1, 0.04, 0.02], candela: 400, kind: 'beacon' },
  ...Nozzles.map(({ exit }): ShipLight => ({ position: [exit[0], exit[1], exit[2] - 0.15], facing: [0, 0, 1], full: 0.3, gone: -0.05, color: [1, 1, 1], kind: 'engine' })),
];
