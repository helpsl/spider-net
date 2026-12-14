/** The wind's arithmetic, for the page and the fit's worker (WindFitWorker): no GPU, no DOM. */

/**
 * The wind's factor for a tube (Bend, docs/tubes.md of Verdant): the wind's pressure
 * (speed over the rig's reference speed, squared) times a steady push that gusts (WindMean,
 * WindGust: one gust over the plant, at two slow rates), and the tube's swing at its own
 * frequency (WindSwing), a stiff tube's less: it follows the gusts' push more than it
 * rings (its response falls past WindSwingHz).
 */
export const WindMean = 0.75, WindGust = 0.25, WindSwing = 0.25, WindSwingHz = 2;
/** The most the factor reaches at the reference speed (the gusts at their peak, 1.5). */
export const WindFactorMax = WindMean * (1 + WindGust * 1.5) + WindSwing;
/** The wind's direction (level; Verdant's for the generator's flagging). */
export const WindDir = [1 / Math.hypot(1, 0.25), 0, 0.25 / Math.hypot(1, 0.25)];

/** The fit's nodes (shares of its reach), and the cubic's coefficients from the values there: the Vandermonde inverse. */
const FitNodes = [0.25, 0.75, 1];
const FitInverse = (() => {
  const m = FitNodes.map(s => [s, s * s, s * s * s]);
  const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const c = (r: number, k: number) => {
    const rs = [0, 1, 2].filter(x => x !== r), ks = [0, 1, 2].filter(x => x !== k);
    return ((r + k) % 2 ? -1 : 1) * (m[rs[0]][ks[0]] * m[rs[1]][ks[1]] - m[rs[0]][ks[1]] * m[rs[1]][ks[0]]);
  };
  // (inverse[j][k] = cofactor[k][j] / det)
  return [0, 1, 2].map(j => [0, 1, 2].map(k => c(k, j) / det));
})();

/** What Rot and Qexp leave. */
export let RX = 0, RY = 0, RZ = 0, RW = 1;
/** v rotated by the quaternion (x, y, z, w). */
export function Rot(x: number, y: number, z: number, w: number, vx: number, vy: number, vz: number) {
  const cx = y * vz - z * vy + w * vx, cy = z * vx - x * vz + w * vy, cz = x * vy - y * vx + w * vz;
  RX = vx + 2 * (y * cz - z * cy);
  RY = vy + 2 * (z * cx - x * cz);
  RZ = vz + 2 * (x * cy - y * cx);
}
/** The quaternion of the rotation vector (x, y, z). */
export function Qexp(x: number, y: number, z: number) {
  const a = Math.sqrt(x * x + y * y + z * z);
  const s = a < 1e-9 ? 0.5 : Math.sin(0.5 * a) / a;
  RX = x * s; RY = y * s; RZ = z * s; RW = a < 1e-9 ? 1 : Math.cos(0.5 * a);
}

/**
 * The wind's bend, walked: each tube from its base, each segment turned by the tube's
 * factor (factor) times its turn's change about the axis across it and the wind (times
 * the sine between them: a segment along the wind is pushed along its length, not bent);
 * a held point (free 0) stands where it is and its tube bends from there. A tube not held
 * is carried by its parent's point it is borne at (by; -1: none), bent first: a parent's
 * index is below what it bears. Into each point's place (a: and its radius, of rest's
 * fourth if stride 4), rotation (r), and move of what it carries (t: R x + t) from rest,
 * its places stride apart.
 */
export function Bend(first: Uint32Array, count: Uint16Array, by: Int32Array, rest: Float32Array, stride: number,
  windP: Float32Array, factor: (tube: number) => number, a: Float32Array, r: Float32Array, t: Float32Array) {
  const dx = WindDir[0], dy = WindDir[1], dz = WindDir[2];
  for (let i = 0; i < first.length; i++) {
    const q0 = first[i], n = count[i];
    if (!n) continue;
    const b = factor(i), up = by[i];
    let rx = 0, ry = 0, rz = 0, rw = 1;
    let ox = rest[q0 * stride], oy = rest[q0 * stride + 1], oz = rest[q0 * stride + 2];
    let held = windP[q0 * 4 + 1] < 0.5, turn = windP[q0 * 4];
    for (let q = q0; q < q0 + n; q++) {
      const px = rest[q * stride], py = rest[q * stride + 1], pz = rest[q * stride + 2];
      if (q > q0) {
        const sx = px - rest[q * stride - stride], sy = py - rest[q * stride - stride + 1], sz = pz - rest[q * stride - stride + 2];
        const ey = sy + 1e-12, sl = Math.sqrt(sx * sx + ey * ey + sz * sz) || 1, nx = sx / sl, ny = ey / sl, nz = sz / sl;
        const ax = ny * dz - nz * dy, ay = nz * dx - nx * dz, az = nx * dy - ny * dx, l = Math.sqrt(ax * ax + ay * ay + az * az);
        const turn1 = windP[q * 4];
        if (l > 1e-6) {
          const h = 0.5 * b * (turn1 - turn) * l, sn = Math.sin(h) / l, ex = ax * sn, ey2 = ay * sn, ez = az * sn, ew = Math.cos(h);
          const x = ew * rx + rw * ex + ey2 * rz - ez * ry, y = ew * ry + rw * ey2 + ez * rx - ex * rz;
          const z = ew * rz + rw * ez + ex * ry - ey2 * rx, w = ew * rw - ex * rx - ey2 * ry - ez * rz, m = Math.sqrt(x * x + y * y + z * z + w * w);
          rx = x / m; ry = y / m; rz = z / m; rw = w / m;
        }
        Rot(rx, ry, rz, rw, sx, sy, sz);
        ox += RX; oy += RY; oz += RZ;
        if (windP[q * 4 + 1] < 0.5) { rx = 0; ry = 0; rz = 0; rw = 1; ox = px; oy = py; oz = pz; held = true; }
        turn = turn1;
      }
      let x = ox, y = oy, z = oz, qx = rx, qy = ry, qz = rz, qw = rw;
      if (!held && up >= 0) {
        // (carried: its parent's point's motion after its own)
        const ux = r[up * 4], uy = r[up * 4 + 1], uz = r[up * 4 + 2], uw = r[up * 4 + 3];
        Rot(ux, uy, uz, uw, ox, oy, oz);
        x = RX + t[up * 4]; y = RY + t[up * 4 + 1]; z = RZ + t[up * 4 + 2];
        qx = uw * rx + rw * ux + uy * rz - uz * ry; qy = uw * ry + rw * uy + uz * rx - ux * rz;
        qz = uw * rz + rw * uz + ux * ry - uy * rx; qw = uw * rw - ux * rx - uy * ry - uz * rz;
      }
      a[q * 4] = x; a[q * 4 + 1] = y; a[q * 4 + 2] = z; a[q * 4 + 3] = stride === 4 ? rest[q * 4 + 3] : 0;
      r[q * 4] = qx; r[q * 4 + 1] = qy; r[q * 4 + 2] = qz; r[q * 4 + 3] = qw;
      Rot(qx, qy, qz, qw, px, py, pz);
      t[q * 4] = x - RX; t[q * 4 + 1] = y - RY; t[q * 4 + 2] = z - RZ; t[q * 4 + 3] = 0;
    }
  }
}

/**
 * How far the wind takes each tube's points at most (m): Bend at the rig's reference speed
 * with each tube's factor at its most (the gusts at their peak, its swing at its crest),
 * the set as it is (pts: three a point).
 */
export function WindReach(first: Uint32Array, count: Uint16Array, by: Int32Array, pts: Float32Array, windT: Float32Array, windP: Float32Array) {
  const nt = first.length, np = pts.length / 3, out = new Float32Array(nt);
  const a = new Float32Array(np * 4), r = new Float32Array(np * 4), t = new Float32Array(np * 4);
  Bend(first, count, by, pts, 3, windP, i => WindFactorMax - WindSwing + WindSwing / (1 + (windT[i * 4] / WindSwingHz) ** 2), a, r, t);
  for (let i = 0; i < nt; i++) for (let q = first[i]; q < first[i] + count[i]; q++) {
    out[i] = Math.max(out[i], Math.hypot(a[q * 4] - pts[q * 3], a[q * 4 + 1] - pts[q * 3 + 1], a[q * 4 + 2] - pts[q * 3 + 2]));
  }
  return out;
}

/** The reach a fit is made for: past the most a tube's factor reaches at the pressure push, a power of two (few fits as the wind's speed changes). */
export function FitReach(push: number) {
  return 2 ** Math.ceil(Math.log2(Math.max(push * WindFactorMax, 1 / 16)));
}

/**
 * Each point's own bend (from its tube's base, not carried) as a cubic in s, its tube's
 * factor over reach: its rotation vector (coefficients 0-2) and its move (3-5), each
 * three a point, four apart. The bend walked at the fit's nodes, and the cubic through
 * them and nothing at none.
 */
export function WindFit(first: Uint32Array, count: Uint16Array, windP: Float32Array, rest: Float32Array, reach: number) {
  const n = rest.length, none = new Int32Array(first.length).fill(-1);
  const coef = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(n));
  const a = new Float32Array(n), r = new Float32Array(n), t = new Float32Array(n);
  FitNodes.forEach((s, k) => {
    Bend(first, count, none, rest, 4, windP, () => s * reach, a, r, t);
    for (let i = 0; i < first.length; i++) for (let q = first[i]; q < first[i] + count[i]; q++) {
      const o = q * 4, sg = r[o + 3] < 0 ? -1 : 1, vx = r[o] * sg, vy = r[o + 1] * sg, vz = r[o + 2] * sg, vl = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const f = vl > 1e-12 ? 2 * Math.atan2(vl, r[o + 3] * sg) / vl : 2;
      const v = [vx * f, vy * f, vz * f, a[o] - rest[o], a[o + 1] - rest[o + 1], a[o + 2] - rest[o + 2]];
      for (let j = 0; j < 3; j++) {
        const m = FitInverse[j][k];
        for (let c = 0; c < 3; c++) {
          coef[j][o + c] += m * v[c];
          coef[3 + j][o + c] += m * v[3 + c];
        }
      }
    }
  });
  return coef;
}

/** A point's own bend at s (WindFit's cubic: its six coefficients at o, step apart; the point at rest rx, ry, rz): its rotation into RX..RW, its place into PX..PZ. */
export let PX = 0, PY = 0, PZ = 0;
export function Own(coef: Float32Array, o: number, step: number, s: number, rx: number, ry: number, rz: number) {
  const c1 = o + step, c2 = o + 2 * step, c3 = o + 3 * step, c4 = o + 4 * step, c5 = o + 5 * step;
  PX = rx + s * (coef[c3] + s * (coef[c4] + s * coef[c5]));
  PY = ry + s * (coef[c3 + 1] + s * (coef[c4 + 1] + s * coef[c5 + 1]));
  PZ = rz + s * (coef[c3 + 2] + s * (coef[c4 + 2] + s * coef[c5 + 2]));
  Qexp(s * (coef[o] + s * (coef[c1] + s * coef[c2])), s * (coef[o + 1] + s * (coef[c1 + 1] + s * coef[c2 + 1])), s * (coef[o + 2] + s * (coef[c1 + 2] + s * coef[c2 + 2])));
}

