import type { TubeSet, WindRig } from "../../verdant/package/Verdant";
import { FitReach, WindFactorMax, WindGust, WindMean, WindSwing, WindSwingHz } from "../../verdant-viewer/WindMath";

/**
 * The wind on a tree, as Verdant's page moves a plant (its docs/tubes.md,
 * "Wind"; the page's Wind.ts): the tubes bend as bones, each from where it
 * leaves its parent and carried by its parent's point there, and everything
 * else (the twigs that have no bend of their own, the leaves) rides the
 * point of a bending tube that carries it. Verdant's rig (WindRig) says how
 * far each point of a tube turns under a reference wind, and each tube's
 * frequency and phase.
 *
 * The game has many trees of a kind, each turned its own way to the wind
 * and swaying at its own time, so what is worked out once a kind (here, in
 * the tree worker) holds for any of them: the points that move ("sway
 * points": those of the tubes that bend), each with its own bend from its
 * tube's base as a cubic in the tube's factor (as the page's WindFit), for
 * a wind along the tree's x and one along its z. A wind between the two is
 * their mix (the odd terms by the wind's direction, the even by its
 * squares: right for a light wind, see WindSpeedMost), so no fit is made a
 * heading. Each frame the GPU poses each tree drawn in three dimensions
 * (WindPoseGLSL: a texel a sway point, its rotation and its move), walking
 * up the tubes that bear it (a tree's are four deep at most), and the
 * shaders that place rings, leaves and leaf pictures read the pose of the
 * point that carries them.
 */

export { FitReach, WindFactorMax, WindGust, WindMean, WindSwing, WindSwingHz };

/**
 * The fastest wind the two fits' mix is good for (m/s): at 3 the points are
 * within a few centimetres of the bend walked (9 cm on a poplar whose top
 * moves 4.5 m); at Verdant's reference 6 it is metres out on the tallest.
 */
export const WindSpeedMost = 3;
/** Texels (RGBA32F) a sway point in a kind's rig, and points a row. */
export const WindTexels = 12, WindRowPoints = 128;
/** The most tubes that bear a point, one on the next (Verdant's trees: 4; a walk in the shader this long at most). */
export const WindDepth = 6;

/** A kind's rig, for the GPU. */
export interface TreeWind {
  /**
   * WindTexels texels a sway point, WindRowPoints a row. A point's texels:
   * its turn (a rotation vector) for a wind along x, the coefficients of
   * s, s², s³ (0..2), and along z (3..5); its move, likewise (6..8, 9..11);
   * in their fourth numbers: where it is at rest (0..2), the sway point
   * that bears its tube + 1 (3; 0: none, or a support holds it), its
   * tube's frequency (4, Hz) and phase (5).
   */
  Data: Float32Array;
  /** Sway points. */
  Count: number;
  /** Of them, the trunk's and limbs' (the first so many: BuildTreeWind's limbOrders). */
  Limbs: number;
  /** As Carrier, but the trunk's or limb's sway point that carries it (what a twig's own bend adds is left out). */
  LimbCarrier: Int32Array;
  /** For each of Verdant's tube points, the sway point that carries it (itself, on a tube that bends), or -1: it stays where it is. */
  Carrier: Int32Array;
  /** The factor the cubics' s is a share of. */
  Reach: number;
  /** The wind speed (m/s) Verdant's turns are for. */
  ReferenceSpeed: number;
}

/** Each tube point where it stands (three numbers a point), with the crop's weight `crop` (as DecodeTubes places them). */
export function TubePositions(set: TubeSet, crop: number): Float32Array {
  const pv = new DataView(set.points.buffer, set.points.byteOffset, set.points.byteLength), out = new Float32Array(set.pointCount * 3);
  const load = crop && set.loadOffset && set.loadOffsetMax ? set.loadOffset : null;
  for (let j = 0; j < set.pointCount; j++)
    for (let k = 0; k < 3; k++)
      out[j * 3 + k] = set.positionMin[k] + pv.getUint16(j * 16 + k * 2, true) / 65535 * set.positionRange[k]
        + (load ? Math.max(-1, load[j * 3 + k] / 32767) * set.loadOffsetMax! * crop : 0);
  return out;
}

/** The nodes a cubic is fitted at (shares of its reach), and the coefficients from the values there (as the page's WindFit). */
const FitNodes = [0.25, 0.75, 1];
const FitInverse = (() => {
  const m = FitNodes.map((s) => [s, s * s, s * s * s]);
  const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const cofactor = (r: number, k: number) => {
    const rs = [0, 1, 2].filter((x) => x !== r), ks = [0, 1, 2].filter((x) => x !== k);
    return ((r + k) % 2 ? -1 : 1) * (m[rs[0]][ks[0]] * m[rs[1]][ks[1]] - m[rs[0]][ks[1]] * m[rs[1]][ks[0]]);
  };
  return [0, 1, 2].map((j) => [0, 1, 2].map((k) => cofactor(k, j) / det));
})();

/**
 * A tube's own bend, walked from its base (Verdant's docs/tubes.md, step
 * 2; the page's Bend, nothing carried): each segment turned by `factor`
 * times its turn's change about the axis across it and the wind (wx, wz:
 * level, a unit), a held point standing where it is. Into `rotation` (a
 * rotation vector, three a point from `into`) and `move` (from rest).
 */
function ownBend(first: number, count: number, rest: Float32Array, turn: Float32Array, free: Uint8Array, factor: number, wx: number, wz: number,
  rotation: Float32Array, move: Float32Array, into: number) {
  let rx = 0, ry = 0, rz = 0, rw = 1;
  let ox = rest[first * 3], oy = rest[first * 3 + 1], oz = rest[first * 3 + 2];
  for (let q = first; q < first + count; q++) {
    const px = rest[q * 3], py = rest[q * 3 + 1], pz = rest[q * 3 + 2];
    if (q > first) {
      const sx = px - rest[q * 3 - 3], sy = py - rest[q * 3 - 2], sz = pz - rest[q * 3 - 1];
      const ey = sy + 1e-12, sl = Math.sqrt(sx * sx + ey * ey + sz * sz) || 1, nx = sx / sl, ny = ey / sl, nz = sz / sl;
      // (Across the segment and the wind (wx, 0, wz).)
      const ax = ny * wz, ay = nz * wx - nx * wz, az = -ny * wx, l = Math.sqrt(ax * ax + ay * ay + az * az);
      if (l > 1e-6) {
        const h = 0.5 * factor * (turn[q] - turn[q - 1]) * l, sn = Math.sin(h) / l, ex = ax * sn, ey2 = ay * sn, ez = az * sn, ew = Math.cos(h);
        const x = ew * rx + rw * ex + ey2 * rz - ez * ry, y = ew * ry + rw * ey2 + ez * rx - ex * rz;
        const z = ew * rz + rw * ez + ex * ry - ey2 * rx, w = ew * rw - ex * rx - ey2 * ry - ez * rz, m = Math.sqrt(x * x + y * y + z * z + w * w);
        rx = x / m; ry = y / m; rz = z / m; rw = w / m;
      }
      // (The segment turned.)
      const cx = ry * sz - rz * sy + rw * sx, cy = rz * sx - rx * sz + rw * sy, cz = rx * sy - ry * sx + rw * sz;
      ox += sx + 2 * (ry * cz - rz * cy);
      oy += sy + 2 * (rz * cx - rx * cz);
      oz += sz + 2 * (rx * cy - ry * cx);
      if (!free[q]) { rx = 0; ry = 0; rz = 0; rw = 1; ox = px; oy = py; oz = pz; }
    }
    const o = into + (q - first) * 3, sign = rw < 0 ? -1 : 1, vl = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const f = vl > 1e-12 ? 2 * Math.atan2(vl, rw * sign) / vl * sign : 2;
    rotation[o] = rx * f; rotation[o + 1] = ry * f; rotation[o + 2] = rz * f;
    move[o] = ox - px; move[o + 1] = oy - py; move[o + 2] = oz - pz;
  }
}

/**
 * A kind's rig from Verdant's (see TreeWind), its tubes standing as
 * `rest` has them (TubePositions), fitted for a wind up to `speed` m/s.
 */
export function BuildTreeWind(set: TubeSet, rig: WindRig, rest: Float32Array, limbOrders = Infinity, speed = WindSpeedMost): TreeWind {
  const tv = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
  const wt = new DataView(rig.tubes.buffer, rig.tubes.byteOffset, rig.tubes.byteLength), wp = new DataView(rig.points.buffer, rig.points.byteOffset, rig.points.byteLength);
  const tubes = set.tubeCount, points = set.pointCount;
  const turn = new Float32Array(points), free = new Uint8Array(points);
  for (let q = 0; q < points; q++) {
    turn[q] = wp.getUint16(q * 4, true) / 65535 * rig.turnMax;
    free[q] = rig.points[q * 4 + 2] >= 128 ? 1 : 0;
  }
  // The tubes that bend (a turn that changes along them), their points the sway points; every other point is carried by
  // the sway point its tube is borne at (a parent comes before what it bears), or by none.
  const carrier = new Int32Array(points).fill(-1);
  /** A sway point's tube, and the sway point that bears the tube's base (-1: none), or -1 for a point not carried by its base (a support holds one before it). */
  const tubeOf: number[] = [], borneBy: number[] = [];
  const bends: number[] = [];
  let count = 0, limbs = 0;
  // (The trunk's and limbs' sway points first, so a tree's can be posed without its twigs': Limbs.)
  for (const twigs of [false, true]) {
    if (twigs)
      limbs = count;
    for (let i = 0; i < tubes; i++) {
    if ((set.tubes[i * 16 + 14] > limbOrders) !== twigs)
      continue;
    const first = tv.getUint32(i * 16, true), n = tv.getUint16(i * 16 + 4, true), parent = tv.getUint32(i * 16 + 6, true);
    const at = parent === 0xffffffff ? -1 : carrier[tv.getUint32(parent * 16, true) + tv.getUint16(i * 16 + 10, true)];
    let bending = false;
    for (let q = first + 1; q < first + n && !bending; q++)
      bending = turn[q] !== turn[first] || !free[q];
    if (!bending) {
      carrier.fill(at, first, first + n);
      continue;
    }
    bends.push(i);
    let held = false;
    for (let q = first; q < first + n; q++) {
      held ||= !free[q];
      carrier[q] = count++;
      tubeOf.push(i);
      borneBy.push(held ? -1 : at);
    }
    }
  }
  const limbCarrier = carrier.map((c) => {
    while (c >= limbs)
      c = borneBy[c];
    return c;
  });
  const reach = FitReach((speed / rig.referenceSpeedMps) ** 2);
  const data = new Float32Array(Math.max(1, Math.ceil(count / WindRowPoints)) * WindRowPoints * WindTexels * 4);
  const rotation = new Float32Array(3 * 0xffff), move = new Float32Array(3 * 0xffff);
  for (const i of bends) {
    const first = tv.getUint32(i * 16, true), n = tv.getUint16(i * 16 + 4, true), k0 = carrier[first];
    const frequency = wt.getUint16(i * 4, true) / 65535 * rig.frequencyMax, phase = rig.tubes[i * 4 + 2] / 255 * 2 * Math.PI;
    [[1, 0], [0, 1]].forEach(([wx, wz], direction) => FitNodes.forEach((s, node) => {
      ownBend(first, n, rest, turn, free, s * reach, wx, wz, rotation, move, 0);
      for (let q = 0; q < n; q++)
        for (let j = 0; j < 3; j++)
          for (let c = 0; c < 3; c++) {
            const o = ((k0 + q) * WindTexels + direction * 3 + j) * 4 + c;
            data[o] += FitInverse[j][node] * rotation[q * 3 + c];
            data[o + 6 * 4] += FitInverse[j][node] * move[q * 3 + c];
          }
    }));
    for (let q = 0; q < n; q++) {
      const o = (k0 + q) * WindTexels * 4;
      for (let c = 0; c < 3; c++)
        data[o + c * 4 + 3] = rest[(first + q) * 3 + c];
      data[o + 3 * 4 + 3] = borneBy[k0 + q] + 1;
      data[o + 4 * 4 + 3] = frequency;
      data[o + 5 * 4 + 3] = phase;
    }
  }
  return { Data: data, Count: count, Limbs: limbs, Carrier: carrier, LimbCarrier: limbCarrier, Reach: reach, ReferenceSpeed: rig.referenceSpeedMps };
}

/**
 * A sway point's pose worked out as the GPU does (WindPoseGLSL), for tests:
 * its rotation (a quaternion) and where it is, for a wind from (wx, wz) in
 * the tree's frame, `factor` giving a tube's factor from its frequency and
 * phase.
 */
export function PoseAt(wind: TreeWind, point: number, wx: number, wz: number, factor: (frequency: number, phase: number) => number): { rotation: number[], at: number[] } {
  const d = wind.Data;
  const own = (k: number) => {
    const o = k * WindTexels * 4, s = factor(d[o + 4 * 4 + 3], d[o + 5 * 4 + 3]) / wind.Reach;
    const mix = (t: number) => [0, 1, 2].map((c) => s * (wx * d[o + t * 4 + c] + wz * d[o + (t + 3) * 4 + c])
      + s * s * (wx * wx * d[o + (t + 1) * 4 + c] + wz * wz * d[o + (t + 4) * 4 + c]) + s * s * s * (wx * d[o + (t + 2) * 4 + c] + wz * d[o + (t + 5) * 4 + c]));
    const v = mix(0), m = mix(6), a = Math.hypot(...v), sn = a < 1e-9 ? 0.5 : Math.sin(0.5 * a) / a;
    const rest = [d[o + 3], d[o + 7], d[o + 11]];
    return { q: [v[0] * sn, v[1] * sn, v[2] * sn, a < 1e-9 ? 1 : Math.cos(0.5 * a)], rest, at: rest.map((x, c) => x + m[c]), by: d[o + 3 * 4 + 3] - 1 };
  };
  const turned = (q: number[], v: number[]) => {
    const cx = q[1] * v[2] - q[2] * v[1] + q[3] * v[0], cy = q[2] * v[0] - q[0] * v[2] + q[3] * v[1], cz = q[0] * v[1] - q[1] * v[0] + q[3] * v[2];
    return [v[0] + 2 * (q[1] * cz - q[2] * cy), v[1] + 2 * (q[2] * cx - q[0] * cz), v[2] + 2 * (q[0] * cy - q[1] * cx)];
  };
  const times = (a: number[], b: number[]) => [a[3] * b[0] + b[3] * a[0] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] + b[3] * a[1] + a[2] * b[0] - a[0] * b[2],
    a[3] * b[2] + b[3] * a[2] + a[0] * b[1] - a[1] * b[0], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  let { q: rotation, at, by } = own(point);
  for (let depth = 0; depth < WindDepth && by >= 0; depth++) {
    // (Carried by the point its tube is borne at: turned about it, and moved with it.)
    const bearer = own(by);
    at = turned(bearer.q, at.map((x, c) => x - bearer.rest[c])).map((x, c) => x + bearer.at[c]);
    rotation = times(bearer.q, rotation);
    by = bearer.by;
  }
  return { rotation, at };
}
