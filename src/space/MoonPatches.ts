import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { Position } from "./Planet";
import { Bodies, MoonIndex } from "./Bodies";
import { TileWrap } from "./GroundDetail";
import { SurfaceAlbedo, SurfaceBounds, SurfaceHeight } from "./MoonSurface";

/**
 * The surface patches of the bodies other than the planet (MoonRenderer),
 * built from MoonSurface: on a worker (MoonPatchWorker), as each takes
 * milliseconds of noise and shadow finding, and flying low and fast over
 * a moon needs many a second.
 */

/** Grid cells along a patch's side. */
export const Cells = 16;
/** Vertices along a side, and with the extra ring for normals. */
export const Side = Cells + 1;
/**
 * The faces of the cube the sphere is made from: each face's outward
 * axis and the two across it (a × b = normal, so the grid's triangles wind
 * anticlockwise seen from outside).
 */
const Faces: [ReadonlyVec3, ReadonlyVec3, ReadonlyVec3][] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];

/**
 * A patch built: its vertices (BuildPatch), its centre (moon frame, doubles)
 * and where its texture coordinates start (GroundDetail: metres across its
 * cube face, wrapped at TileWrap so floats hold them finely).
 */
export interface BuiltPatch { data: Float32Array, centre: Float64Array, uvOrigin: [number, number] }

/** Floats a vertex: position, normal, albedo, sunlit, texture coordinates (metres from the patch's corner). */
export const VertexFloats = 10;

/** The grid's edge vertices, in order round it. */
export function EdgeOrder() {
  const order: number[] = [];
  for (let x = 0; x < Cells; x++) order.push(x);
  for (let y = 0; y < Cells; y++) order.push(y * Side + Cells);
  for (let x = Cells; x > 0; x--) order.push(Cells * Side + x);
  for (let y = Cells; y > 0; y--) order.push(y * Side);
  return order;
}

/** The unit direction for a point on a face: (u, v) in -1..1, spread so the cells come out about the same size all over. */
export function FaceDirection(face: number, u: number, v: number, out: Float64Array) {
  const [n, a, b] = Faces[face];
  const tu = Math.tan(u * Math.PI / 4), tv = Math.tan(v * Math.PI / 4);
  const x = n[0] + a[0] * tu + b[0] * tv, y = n[1] + a[1] * tu + b[1] * tv, z = n[2] + a[2] * tu + b[2] * tv;
  const l = Math.hypot(x, y, z);
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}

/** Size of a patch at `level` on a body, metres across (about). */
export function PatchSize(body: number, level: number) {
  return Bodies[body].radius * Math.PI / 2 / 2 ** level;
}

/** A body's finest patches' level: about 20 m across, their cells a little over a metre (the moon's: 17). */
export function FinestLevel(body: number) {
  return Math.max(4, Math.round(Math.log2(Bodies[body].radius * Math.PI / 2 / 20)));
}

/**
 * Builds a patch of a body's mesh from MoonSurface, for the sun in
 * direction `sun` (the body's frame): per vertex, its position (relative to
 * the patch's centre), normal, albedo and how sunlit it is (shadows); then
 * its skirt's.
 */
export function BuildPatch(body: number, face: number, level: number, px: number, py: number, sun: ArrayLike<number>): BuiltPatch {
  const bodyRadius = Bodies[body].radius;
  const count = 2 ** level;
  const step = 2 / count / Cells;
  const u0 = -1 + 2 * px / count, v0 = -1 + 2 * py / count;
  const spacing = PatchSize(body, level) / Cells;
  // Heights over a grid one wider each side, for the normals at the edges.
  const wide = Side + 2;
  const points = new Float64Array(wide * wide * 3);
  const dir = new Float64Array(3);
  for (let j = 0; j < wide; j++)
    for (let i = 0; i < wide; i++) {
      FaceDirection(face, u0 + (i - 1) * step, v0 + (j - 1) * step, dir);
      const r = bodyRadius + SurfaceHeight(body, dir[0], dir[1], dir[2], spacing);
      const k = (j * wide + i) * 3;
      points[k] = dir[0] * r; points[k + 1] = dir[1] * r; points[k + 2] = dir[2] * r;
    }
  const mid = ((Side >> 1) + 1) * (wide + 1) * 3;
  const centre = new Float64Array([points[mid], points[mid + 1], points[mid + 2]]);
  // Position, normal and albedo per vertex; then the skirt's.
  const edge = EdgeOrder();
  const data = new Float32Array((Side * Side + edge.length) * VertexFloats);
  // Metres across a face per unit of u or v (its cells are about the same size all over).
  const metres = bodyRadius * Math.PI / 4;
  const sunlit = shadows(body, points, wide, spacing, sun);
  const normal = vec3.create();
  const across = Position(), along = Position();
  for (let y = 0; y < Side; y++)
    for (let x = 0; x < Side; x++) {
      const k = ((y + 1) * wide + x + 1) * 3;
      const left = k - 3, right = k + 3, down = k - wide * 3, up = k + wide * 3;
      for (let c = 0; c < 3; c++) {
        across[c] = points[right + c] - points[left + c];
        along[c] = points[up + c] - points[down + c];
      }
      vec3.cross(normal, across, along);
      vec3.normalize(normal, normal);
      const o = (y * Side + x) * VertexFloats;
      const length = Math.hypot(points[k], points[k + 1], points[k + 2]);
      data[o] = points[k] - centre[0];
      data[o + 1] = points[k + 1] - centre[1];
      data[o + 2] = points[k + 2] - centre[2];
      data[o + 3] = normal[0]; data[o + 4] = normal[1]; data[o + 5] = normal[2];
      data[o + 6] = SurfaceAlbedo(body, points[k] / length, points[k + 1] / length, points[k + 2] / length);
      data[o + 7] = sunlit[y * Side + x];
      data[o + 8] = x * step * metres;
      data[o + 9] = y * step * metres;
    }
  // The skirt hangs straight down from the edge, far enough to cover any crack.
  const drop = spacing * 1.5 + 2;
  for (let i = 0; i < edge.length; i++) {
    const s = edge[i] * VertexFloats, o = (Side * Side + i) * VertexFloats;
    const x = data[s] + centre[0], y = data[s + 1] + centre[1], z = data[s + 2] + centre[2];
    const l = Math.hypot(x, y, z), down = (l - drop) / l;
    data[o] = x * down - centre[0];
    data[o + 1] = y * down - centre[1];
    data[o + 2] = z * down - centre[2];
    for (let c = 3; c < VertexFloats; c++)
      data[o + c] = data[s + c];
  }
  const wrap = (v: number) => ((v % TileWrap) + TileWrap) % TileWrap;
  return { data, centre, uvOrigin: [wrap((u0 + 1) * metres), wrap((v0 + 1) * metres)] };
}

/**
 * How far the sun stands above the ground round about at each of a
 * patch's vertices, as a slope (below 0, in its shadow; the shader
 * softens the edge): the sun's height there less the highest the ground
 * rises towards it. Near, from the patch's own grid
 * of points (`wide` a side, `spacing` metres apart), for every vertex;
 * further, out to where even the tallest ground couldn't reach the
 * sun's height, from MoonSurface itself, coarser further off, for a few
 * vertices, in between for the rest. The sun barely moves in the moon's
 * sky (a month a turn), so this holds till it has (see Draw).
 */
function shadows(body: number, points: Float64Array, wide: number, spacing: number, sun: ArrayLike<number>) {
  const bodyRadius = Bodies[body].radius;
  // (How far the tallest ground rises over the lowest, at most: 16 km, as always for the moon.)
  const bounds = SurfaceBounds(body), tallest = body === MoonIndex ? 16_000 : Math.min(16_000, bounds.highest - bounds.lowest);
  const lit = new Float32Array(Side * Side);
  const radius = new Float64Array(wide * wide);
  for (let i = 0; i < radius.length; i++)
    radius[i] = Math.hypot(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
  // The grid's axes at its middle (metres a cell), and the way to the sun along it, in cells a metre.
  const c = (Side >> 1) + 1, mid = (c * wide + c) * 3;
  const a = [0, 0, 0], b = [0, 0, 0], up = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    a[k] = (points[mid + 3 + k] - points[mid - 3 + k]) / 2;
    b[k] = (points[mid + wide * 3 + k] - points[mid - wide * 3 + k]) / 2;
    up[k] = points[mid + k] / radius[mid / 3];
  }
  const dot = (p: number[], q: ArrayLike<number>) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const level = dot(up, sun);
  const toSun = [sun[0] - up[0] * level, sun[1] - up[1] * level, sun[2] - up[2] * level];
  const aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), as = dot(a, toSun), bs = dot(b, toSun);
  const det = aa * bb - ab * ab;
  let du = (bb * as - ab * bs) / det, dv = (aa * bs - ab * as) / det;
  const metres = Math.hypot(du * a[0] + dv * b[0], du * a[1] + dv * b[1], du * a[2] + dv * b[2]);
  const flat = metres < 1e-9;
  if (!flat) { du /= metres; dv /= metres; }
  // Half the sun's width, as a slope.
  const penumbra = 0.0047;
  // The highest slope up to the ground towards the sun from each vertex (its horizon), and the sun's.
  const horizon = new Float64Array(Side * Side).fill(-1);
  const sunSlope = new Float64Array(Side * Side);
  const step = 0.5 * spacing;
  for (let y = 0; y < Side; y++)
    for (let x = 0; x < Side; x++) {
      const k = (y + 1) * wide + x + 1, v = y * Side + x;
      const sine = (points[k * 3] * sun[0] + points[k * 3 + 1] * sun[1] + points[k * 3 + 2] * sun[2]) / radius[k];
      sunSlope[v] = sine / Math.sqrt(Math.max(1e-6, 1 - sine * sine));
      if (flat || sunSlope[v] < -0.05)
        continue;
      let best = -1;
      for (let n = 1; ; n++) {
        const gx = x + 1 + du * step * n, gy = y + 1 + dv * step * n;
        if (gx < 0 || gy < 0 || gx > wide - 1 || gy > wide - 1)
          break;
        const ix = Math.min(wide - 2, Math.floor(gx)), iy = Math.min(wide - 2, Math.floor(gy));
        const fx = gx - ix, fy = gy - iy, g = iy * wide + ix;
        const h = (radius[g] * (1 - fx) + radius[g + 1] * fx) * (1 - fy) + (radius[g + wide] * (1 - fx) + radius[g + wide + 1] * fx) * fy;
        const d = step * n;
        best = Math.max(best, (h - radius[k] - d * d / (2 * bodyRadius)) / d);
      }
      horizon[v] = best;
    }
  // Further off, from a few vertices (every Far-th), only while the sun's low enough for the ground to hide it.
  const Far = 8, across = Cells / Far + 1;
  const far = new Float64Array(across * across).fill(-1);
  const p = [0, 0, 0], t = [0, 0, 0], q = [0, 0, 0];
  for (let fy = 0; fy < across; fy++)
    for (let fx = 0; fx < across; fx++) {
      const k = ((fy * Far + 1) * wide + fx * Far + 1) * 3;
      const r0 = radius[k / 3];
      for (let i = 0; i < 3; i++) p[i] = points[k + i] / r0;
      const sine = dot(p, sun);
      // (Sun overhead, or down: nothing to find; the sun's slope at most this, past what the tallest ground could rise to.)
      if (sine > 0.8 || sine < -0.05 || tallest <= 0)
        continue;
      const slope = sine / Math.sqrt(1 - sine * sine);
      const reach = Math.min(150_000, bodyRadius, tallest / Math.max(0.01, slope + penumbra));
      const tl = Math.sqrt(1 - sine * sine);
      for (let i = 0; i < 3; i++) t[i] = (sun[i] - p[i] * sine) / tl;
      let best = -1;
      for (let d = spacing * 2; d < reach; d *= 1.5) {
        const angle = d / bodyRadius;
        for (let i = 0; i < 3; i++) q[i] = p[i] + t[i] * angle;
        const l = Math.hypot(q[0], q[1], q[2]);
        const cos = 1 / l, sin = angle / l;
        const h = bodyRadius + SurfaceHeight(body, q[0] / l, q[1] / l, q[2] / l, Math.max(spacing, 0.03 * d));
        best = Math.max(best, (h * cos - r0) / (h * sin));
      }
      far[fy * across + fx] = best;
    }
  for (let y = 0; y < Side; y++)
    for (let x = 0; x < Side; x++) {
      const gx = Math.min(across - 2, Math.floor(x / Far)), gy = Math.min(across - 2, Math.floor(y / Far));
      const fx = x / Far - gx, fy = y / Far - gy, g = gy * across + gx;
      const further = (far[g] * (1 - fx) + far[g + 1] * fx) * (1 - fy) + (far[g + across] * (1 - fx) + far[g + across + 1] * fx) * fy;
      const v = y * Side + x;
      const h = Math.max(horizon[v], further);
      // (Kept within a little either side: only near the edge does the size matter.)
      lit[v] = Math.max(-0.2, Math.min(0.2, sunSlope[v] - h));
    }
  return lit;
}

