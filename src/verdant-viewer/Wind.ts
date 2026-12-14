import type { WindRig } from '@helpsl/verdant';
import { RestPoints, type TubeGl } from './Tubes';
import { scene } from './Scene';
import { Loc } from './Gl';
import { TubeTexW, WindDir, WindFactorMax, WindGust, WindMean, WindSwing, WindSwingHz, WindUnitA, WindUnitR, WindUnitT } from './Shaders';

/**
 * The wind on the tubes (docs/tubes.md of Verdant), as skinning, with a joint a tube: each
 * tube's bend along it is one factor's (its own, gusting and swinging at its frequency),
 * so each point's own bend (from its tube's base) is fitted once, as a cubic in that
 * factor (WindFit); each frame the tubes that bear others are given a frame on the CPU
 * (their parent's, moved by the parent's bend where they are borne: a few thousand),
 * and each point is bent on the GPU (VsTubeWind, by transform feedback): its own bend,
 * then its tube's base carried by the frame of the tube it is borne by.
 */

/** A plant's wind (WindTubes). */
export interface TubeWind {
  /** A tube's frequency (Hz), phase, and frequency as a multiple of freqStep; a point's turn, free. */
  windT: Float32Array;
  windP: Float32Array;
  freqStep: number;
  /** Each tube's first point and count, its parent's point it is borne at (-1: none), and the parent's frame's slot. */
  first: Uint32Array;
  count: Uint16Array;
  by: Int32Array;
  parentSlot: Int32Array;
  /** Each point carried by its tube's base: none held from the base to it. */
  carried: Uint8Array;
  /** The tubes that bear others, a parent before what it bears: a frame's slot each. */
  bearing: Uint32Array;
  /** Where each is borne: the point at rest, whether carried, and its cubic's coefficients (18). */
  atRest: Float32Array;
  atCarried: Uint8Array;
  atCoef: Float32Array;
  /** The fit's bake and reach (the factor its cubics span), as a key; and the reach. */
  fitKey: string | null;
  reach: number;
  /** Each point's cubic's coefficients (WindFit), its tube + 1 (negative: not carried; 0: no point); each tube's parent's frame's slot, the point it is borne at, its frequency's multiple, its phase. */
  coefTex: WebGLTexture[];
  infoTex: WebGLTexture;
  tubeTex: WebGLTexture;
  /** The frames (rotation; move, and the factor of the tube) and their targets. */
  frameR: Float32Array;
  frameT: Float32Array;
  frameRTex: WebGLTexture;
  frameTTex: WebGLTexture;
  /** The pass's outputs (each point's place and radius, rotation, move of what it carries: R x + T) and their textures. */
  bufs: WebGLBuffer[];
  a: WebGLTexture;
  r: WebGLTexture;
  t: WebGLTexture;
  tf: WebGLTransformFeedback;
  rows: number;
  /** The rig's reference wind speed (m/s). */
  speedRef: number;
  /** What it was last made for. */
  key: string | null;
}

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
let RX = 0, RY = 0, RZ = 0, RW = 1;
/** v rotated by the quaternion (x, y, z, w). */
function Rot(x: number, y: number, z: number, w: number, vx: number, vy: number, vz: number) {
  const cx = y * vz - z * vy + w * vx, cy = z * vx - x * vz + w * vy, cz = x * vy - y * vx + w * vz;
  RX = vx + 2 * (y * cz - z * cy);
  RY = vy + 2 * (z * cx - x * cz);
  RZ = vz + 2 * (x * cy - y * cx);
}
/** The quaternion of the rotation vector (x, y, z). */
function Qexp(x: number, y: number, z: number) {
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
function Bend(first: Uint32Array, count: Uint16Array, by: Int32Array, rest: Float32Array, stride: number,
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

/**
 * A plant's wind on the GPU: its inputs (windT: a tube's frequency, phase, the frequency's
 * multiple; windP: a point's turn, free), its hierarchy (parent: each tube's, -1: none;
 * by: the parent's point it is borne at), and the targets of its pass (rows of TubeTexW).
 */
export function MakeWind(rig: WindRig, windT: Float32Array, windP: Float32Array, first: Uint32Array, count: Uint16Array, parent: Int32Array, by: Int32Array, rows: number,
  tex: (internal: number, format: number, type: number, data: ArrayBufferView | null, height: number) => WebGLTexture): TubeWind {
  const gl = scene.gl, nt = first.length, W = TubeTexW;
  // the tubes that bear others: a frame's slot each, in index order (a parent first)
  const slot = new Int32Array(nt).fill(-1);
  for (let i = 0; i < nt; i++) if (by[i] >= 0) slot[parent[i]] = 1;
  const bearing = Uint32Array.from({ length: nt }, (_, i) => i).filter(i => slot[i] > 0);
  bearing.forEach((tube, s) => { slot[tube] = s; });
  const parentSlot = Int32Array.from({ length: nt }, (_, i) => by[i] >= 0 ? slot[parent[i]] : -1);
  // a point carried by its tube's base: none held from the base to it
  const carried = new Uint8Array(rows * W), info = new Float32Array(rows * W), tubes = new Float32Array(Math.max(1, Math.ceil(nt / W)) * W * 4);
  for (let i = 0; i < nt; i++) {
    let held = false;
    for (let q = first[i]; q < first[i] + count[i]; q++) {
      held = held || windP[q * 4 + 1] < 0.5;
      carried[q] = held ? 0 : 1;
      info[q] = (i + 1) * (held ? -1 : 1);
    }
    tubes.set([parentSlot[i], by[i], windT[i * 4 + 2], windT[i * 4 + 1]], i * 4);
  }
  const ns = bearing.length, frameRows = Math.max(1, Math.ceil(ns / W));
  const target = () => tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, rows);
  const bufs = [0, 1, 2].map(() => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, b);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, rows * W * 16, gl.DYNAMIC_COPY);
    return b;
  });
  gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, null);
  return {
    windT, windP, freqStep: rig.frequencyMax / 65535, first, count, by, parentSlot, carried, bearing,
    atRest: new Float32Array(ns * 3), atCarried: new Uint8Array(ns), atCoef: new Float32Array(ns * 18), fitKey: null, reach: 1,
    coefTex: [0, 1, 2, 3, 4, 5].map(() => tex(gl.RGBA16F, gl.RGBA, gl.FLOAT, null, rows)),
    infoTex: tex(gl.R32F, gl.RED, gl.FLOAT, info, rows), tubeTex: tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, tubes, tubes.length / 4 / W),
    frameR: new Float32Array(frameRows * W * 4), frameT: new Float32Array(frameRows * W * 4),
    frameRTex: tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, frameRows), frameTTex: tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, frameRows),
    bufs, a: target(), r: target(), t: target(), tf: gl.createTransformFeedback()!, rows, speedRef: rig.referenceSpeedMps, key: null,
  };
}

/** The reach a fit is made for: past the most a tube's factor reaches at the pressure push, a power of two (few fits as the wind's speed changes). */
function FitReach(push: number) {
  return 2 ** Math.ceil(Math.log2(Math.max(push * WindFactorMax, 1 / 16)));
}

/**
 * Each point's own bend (from its tube's base, not carried) as a cubic in s, its tube's
 * factor over reach: its rotation vector (coefficients 0-2) and its move (3-5), each
 * three a point, four apart. The bend walked at the fit's nodes, and the cubic through
 * them and nothing at none.
 */
function WindFit(w: TubeWind, rest: Float32Array, reach: number) {
  const n = w.rows * TubeTexW * 4, none = new Int32Array(w.first.length).fill(-1);
  const coef = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(n));
  const a = new Float32Array(n), r = new Float32Array(n), t = new Float32Array(n);
  FitNodes.forEach((s, k) => {
    Bend(w.first, w.count, none, rest, 4, w.windP, () => s * reach, a, r, t);
    for (let i = 0; i < w.first.length; i++) for (let q = w.first[i]; q < w.first[i] + w.count[i]; q++) {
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
let PX = 0, PY = 0, PZ = 0;
function Own(coef: ArrayLike<number>, o: number, step: number, s: number, rx: number, ry: number, rz: number) {
  const c = (j: number, k: number) => coef[o + j * step + k];
  const w = (k: number) => s * (c(0, k) + s * (c(1, k) + s * c(2, k))), d = (k: number) => s * (c(3, k) + s * (c(4, k) + s * c(5, k)));
  PX = rx + d(0); PY = ry + d(1); PZ = rz + d(2);
  Qexp(w(0), w(1), w(2));
}

/**
 * How far the fit is from the bend walked (m), its points' own bends at shares of its reach
 * between the nodes: the farthest, and the farthest a point is taken.
 */
export function WindFitError(tg: TubeGl) {
  const w = tg.wind;
  if (!w) return null;
  const rest = RestPoints(tg, tg.bake.t, tg.bake.cropW).a, reach = w.reach, coef = WindFit(w, rest, reach);
  const n = w.rows * TubeTexW * 4, none = new Int32Array(w.first.length).fill(-1), a = new Float32Array(n), r = new Float32Array(n), t = new Float32Array(n);
  const flat = new Float32Array(18);
  let worst = 0, most = 0;
  for (const s of [0.1, 0.5, 0.9]) {
    Bend(w.first, w.count, none, rest, 4, w.windP, () => s * reach, a, r, t);
    for (let i = 0; i < w.first.length; i++) for (let q = w.first[i]; q < w.first[i] + w.count[i]; q++) {
      const o = q * 4;
      for (let j = 0; j < 6; j++) for (let k = 0; k < 3; k++) flat[j * 3 + k] = coef[j][o + k];
      Own(flat, 0, 3, s, rest[o], rest[o + 1], rest[o + 2]);
      worst = Math.max(worst, Math.hypot(PX - a[o], PY - a[o + 1], PZ - a[o + 2]));
      most = Math.max(most, Math.hypot(a[o] - rest[o], a[o + 1] - rest[o + 1], a[o + 2] - rest[o + 2]));
    }
  }
  return { worst, most, reach };
}

/**
 * The wind bending the tubes at time t (seconds) for a wind of speed mps, when either or the
 * bake has changed (refitted when the bake or the reach has): the frames on the CPU, the
 * points on the GPU (VsTubeWind); then the result bound for the frame's draws (WindUnitA,
 * WindUnitR, WindUnitT). No rig: the points as baked.
 */
export function WindTubes(tg: TubeGl | null, t: number, mps: number) {
  const gl = scene.gl, w = tg && tg.wind;
  // (how far it takes the points now: for the bounds the picks cull by)
  scene.windPush = w ? (mps / Math.max(1e-6, w.speedRef)) ** 2 : 0;
  scene.windGive = tg ? tg.windReach * scene.windPush : 0;
  if (tg && w) {
    const push = scene.windPush, key = (push > 0 ? t + ',' + push : 'still') + ',' + tg.bake.key;
    if (w.key !== key) {
      w.key = key;
      const reach = FitReach(push), fitKey = tg.bake.key + ',' + reach;
      if (w.fitKey !== fitKey) {
        w.fitKey = fitKey;
        w.reach = reach;
        const rest = RestPoints(tg, tg.bake.t, tg.bake.cropW).a, coef = WindFit(w, rest, reach);
        coef.forEach((c, j) => {
          gl.bindTexture(gl.TEXTURE_2D, w.coefTex[j]);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TubeTexW, w.rows, gl.RGBA, gl.FLOAT, c);
        });
        gl.bindTexture(gl.TEXTURE_2D, null);
        w.bearing.forEach((tube, s) => {
          const q = w.by[tube];
          if (q < 0) return;
          w.atRest.set(rest.subarray(q * 4, q * 4 + 3), s * 3);
          w.atCarried[s] = w.carried[q];
          for (let j = 0; j < 6; j++) for (let k = 0; k < 3; k++) w.atCoef[s * 18 + j * 3 + k] = coef[j][q * 4 + k];
        });
      }
      // the factor a tube: the pressure times a steady push that gusts, and its swing
      const tau = 2 * Math.PI, gust = Math.sin(tau * 0.11 * t) + 0.5 * Math.sin(tau * 0.27 * t + 1.3), steady = WindMean * (1 + WindGust * gust);
      const factor = (tube: number) => {
        const f = w.windT[tube * 4 + 2] * w.freqStep, fs = f / WindSwingHz;
        return push * (steady + WindSwing / (1 + fs * fs) * Math.sin(tau * f * t + w.windT[tube * 4 + 1]));
      };
      // the frames: a bearing tube's base where its parent's point is taken
      const FR = w.frameR, FT = w.frameT;
      w.bearing.forEach((tube, s) => {
        FT[s * 4 + 3] = factor(tube);
        const ps = w.parentSlot[tube];
        if (ps < 0) {
          FR.set([0, 0, 0, 1], s * 4);
          FT[s * 4] = 0; FT[s * 4 + 1] = 0; FT[s * 4 + 2] = 0;
          return;
        }
        const rx = w.atRest[s * 3], ry = w.atRest[s * 3 + 1], rz = w.atRest[s * 3 + 2];
        Own(w.atCoef, s * 18, 3, FT[ps * 4 + 3] / w.reach, rx, ry, rz);
        let qx = RX, qy = RY, qz = RZ, qw = RW;
        Rot(qx, qy, qz, qw, rx, ry, rz);
        let tx = PX - RX, ty = PY - RY, tz = PZ - RZ;
        if (w.atCarried[s]) {
          const ux = FR[ps * 4], uy = FR[ps * 4 + 1], uz = FR[ps * 4 + 2], uw = FR[ps * 4 + 3];
          Rot(ux, uy, uz, uw, tx, ty, tz);
          tx = RX + FT[ps * 4]; ty = RY + FT[ps * 4 + 1]; tz = RZ + FT[ps * 4 + 2];
          const x = uw * qx + qw * ux + uy * qz - uz * qy, y = uw * qy + qw * uy + uz * qx - ux * qz;
          const z = uw * qz + qw * uz + ux * qy - uy * qx, ww = uw * qw - ux * qx - uy * qy - uz * qz;
          qx = x; qy = y; qz = z; qw = ww;
        }
        FR[s * 4] = qx; FR[s * 4 + 1] = qy; FR[s * 4 + 2] = qz; FR[s * 4 + 3] = qw;
        FT[s * 4] = tx; FT[s * 4 + 1] = ty; FT[s * 4 + 2] = tz;
      });
      const frameRows = FR.length / 4 / TubeTexW;
      for (const [x, data] of [[w.frameRTex, FR], [w.frameTTex, FT]] as const) {
        gl.bindTexture(gl.TEXTURE_2D, x);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TubeTexW, frameRows, gl.RGBA, gl.FLOAT, data);
      }
      // the points (each frame's cycle of the least frequency: its 256ths and the rest, so a tube's own is exact in floats)
      const cycle = (t * w.freqStep) % 1, whole = Math.floor(cycle * 256) / 256;
      const prog = scene.progTubeWind as WebGLProgram;
      gl.useProgram(prog);
      const units: [string, WebGLTexture][] = [['uBakeA', tg.bake.a], ['uInfo', w.infoTex], ['uTubeW', w.tubeTex], ['uFrameR', w.frameRTex], ['uFrameT', w.frameTTex],
        ...w.coefTex.map((x, j): [string, WebGLTexture] => ['uC' + j, x])];
      units.forEach(([k, x], i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, x);
        gl.uniform1i(Loc(prog, k), i);
      });
      gl.uniform1f(Loc(prog, 'uReach'), w.reach);
      gl.uniform1f(Loc(prog, 'uPush'), push);
      gl.uniform1f(Loc(prog, 'uSteady'), steady);
      gl.uniform1f(Loc(prog, 'uFreqStep'), w.freqStep);
      gl.uniform2f(Loc(prog, 'uCycle'), whole, cycle - whole);
      gl.bindVertexArray(null);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, w.tf);
      w.bufs.forEach((b, k) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, k, b));
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, w.rows * TubeTexW);
      gl.endTransformFeedback();
      w.bufs.forEach((_, k) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, k, null));
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.disable(gl.RASTERIZER_DISCARD);
      units.forEach((_, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, null);
      });
      gl.activeTexture(gl.TEXTURE0);
      // (copied into the textures the draws read, on the GPU)
      [w.a, w.r, w.t].forEach((x, k) => {
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, w.bufs[k]);
        gl.bindTexture(gl.TEXTURE_2D, x);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TubeTexW, w.rows, gl.RGBA, gl.FLOAT, 0);
      });
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }
  BindWind(tg, true);
}

/** The tubes' points for the draws (WindUnitA, WindUnitR, WindUnitT): bent by the wind (WindTubes), or at rest. */
export function BindWind(tg: TubeGl | null, bent: boolean) {
  const gl = scene.gl, w = tg && bent ? tg.wind : null;
  const bound: [number, WebGLTexture | null][] = [
    [WindUnitA, tg ? (w ? w.a : tg.bake.a) : null], [WindUnitR, tg ? (w ? w.r : tg.still) : null], [WindUnitT, tg ? (w ? w.t : tg.zero) : null]];
  for (const [unit, x] of bound) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, x);
  }
  gl.activeTexture(gl.TEXTURE0);
}

/** The wind's GPU objects beyond its textures (the tubes' own: DeleteTubes). */
export function DeleteWind(w: TubeWind | null) {
  const gl = scene.gl;
  if (!w) return;
  w.bufs.forEach(b => gl.deleteBuffer(b));
  gl.deleteTransformFeedback(w.tf);
}
