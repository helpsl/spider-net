import type { WindRig } from '@helpsl/verdant';
import { RestPoints, type TubeGl } from './Tubes';
import { scene } from './Scene';
import { Loc } from './Gl';
import { TubeTexW, WindFactorMax, WindGust, WindMean, WindSwing, WindSwingHz, WindUnitA, WindUnitR, WindUnitT } from './Shaders';
import { Bend, FitReach, Own, PX, PY, PZ, Rot, RW, RX, RY, RZ, WindFit } from './WindMath';
import WindFitWorkerUrl from './WindFitWorker.ts?worker';

/**
 * The wind on the tubes (docs/tubes.md of Verdant), as skinning, with a joint a tube: each
 * tube's bend along it is one factor's (its own, gusting and swinging at its frequency),
 * so each point's own bend (from its tube's base) is fitted once, as a cubic in that
 * factor (WindFit, in a worker: WindFitWorker); each frame the tubes that bear others are given a frame on the CPU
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
  /** The plant (to the fit's worker), and whether a fit is under way; the fit's in the textures (its bake and reach) and its reach. */
  id: number;
  fitting: boolean;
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

/** The fit's worker, made once; and the plants given it (each one's id). */
let FitWorker: Worker | null = null, WindPlants = 0;

/** Ask the fit's worker for the points' cubics at the rest shape now and reach (key: of both); taken in when back (TakeFit). */
function AskFit(tg: TubeGl, w: TubeWind, key: string, reach: number) {
  w.fitting = true;
  if (!FitWorker) FitWorker = new Worker(WindFitWorkerUrl);
  FitWorker.onmessage = (e: MessageEvent) => TakeFit(scene.tubeGL, e.data);
  const rest = RestPoints(tg, tg.bake.t, tg.bake.cropW).a;
  FitWorker.postMessage({ type: 'fit', id: w.id, key, reach, rest }, [rest.buffer]);
}

/** A fit back from the worker: into the coefficients' textures and the frames' points, if still the plant shown; bent again with it the next frame. */
function TakeFit(tg: TubeGl | null, m: { id: number; key: string; reach: number; rest: Float32Array; coef: Float32Array[] }) {
  const w = tg && tg.wind;
  if (!tg || !w || w.id !== m.id) return;
  const gl = scene.gl, { rest, coef } = m;
  w.fitting = false;
  w.fitKey = m.key;
  w.reach = m.reach;
  w.key = null;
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
  if (!FitWorker) FitWorker = new Worker(WindFitWorkerUrl);
  FitWorker.postMessage({ type: 'plant', id: WindPlants + 1, first, count, windP });
  return {
    windT, windP, freqStep: rig.frequencyMax / 65535, first, count, by, parentSlot, carried, bearing,
    atRest: new Float32Array(ns * 3), atCarried: new Uint8Array(ns), atCoef: new Float32Array(ns * 18), id: ++WindPlants, fitting: false, fitKey: null, reach: 1,
    coefTex: [0, 1, 2, 3, 4, 5].map(() => tex(gl.RGBA16F, gl.RGBA, gl.FLOAT, null, rows)),
    infoTex: tex(gl.R32F, gl.RED, gl.FLOAT, info, rows), tubeTex: tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, tubes, tubes.length / 4 / W),
    frameR: new Float32Array(frameRows * W * 4), frameT: new Float32Array(frameRows * W * 4),
    frameRTex: tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, frameRows), frameTTex: tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, frameRows),
    bufs, a: target(), r: target(), t: target(), tf: gl.createTransformFeedback()!, rows, speedRef: rig.referenceSpeedMps, key: null,
  };
}

/**
 * How far the fit is from the bend walked (m), its points' own bends at shares of its reach
 * between the nodes: the farthest, and the farthest a point is taken.
 */
export function WindFitError(tg: TubeGl) {
  const w = tg.wind;
  if (!w) return null;
  const rest = RestPoints(tg, tg.bake.t, tg.bake.cropW).a, reach = w.reach, coef = WindFit(w.first, w.count, w.windP, rest, reach);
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
/**
 * A step of the wind's job alone, for the performance report: the frames on the CPU and their upload; the
 * frames' walk without the upload; the points without the copy; the points without their parent's bend
 * (copied); the point pass reading nothing, its outputs written (bare1: only the first, 16 bytes a
 * point, against 48); the copy.
 */
export type WindStep = 'all' | 'frames' | 'walk' | 'points' | 'own' | 'bare' | 'bare1' | 'copy';

export function WindTubes(tg: TubeGl | null, t: number, mps: number, step: WindStep = 'all') {
  const gl = scene.gl, w = tg && tg.wind;
  // (how far it takes the points now: for the bounds the picks cull by)
  scene.windPush = w ? (mps / Math.max(1e-6, w.speedRef)) ** 2 : 0;
  scene.windGive = tg ? tg.windReach * scene.windPush : 0;
  if (tg && w) {
    const push = scene.windPush, key = (push > 0 ? t + ',' + push : 'still') + ',' + tg.bake.key;
    if (w.key !== key) {
      w.key = key;
      const reach = FitReach(push), fitKey = tg.bake.key + ',' + reach;
      if (w.fitKey !== fitKey && !w.fitting) AskFit(tg, w, fitKey, reach);
      // (the pressure the fit in use reaches: none until the first is back)
      const pressure = w.fitKey === null ? 0 : Math.min(push, w.reach / WindFactorMax);
      const tau = 2 * Math.PI, gust = Math.sin(tau * 0.11 * t) + 0.5 * Math.sin(tau * 0.27 * t + 1.3), steady = WindMean * (1 + WindGust * gust);
      // the frames: a bearing tube's base where its parent's point is taken
      const FR = w.frameR, FT = w.frameT, WT = w.windT, bearing = w.bearing, parentSlot = w.parentSlot, atRest = w.atRest, atCoef = w.atCoef;
      if (step !== 'copy' && step !== 'bare' && step !== 'bare1') {
        const inReach = 1 / w.reach;
        for (let s = 0; s < bearing.length; s++) {
          // the tube's factor: the pressure times a steady push that gusts, and its swing
          const tube = bearing[s], f = WT[tube * 4 + 2] * w.freqStep, fs = f / WindSwingHz, o = s * 4;
          FT[o + 3] = pressure * (steady + WindSwing / (1 + fs * fs) * Math.sin(tau * f * t + WT[tube * 4 + 1]));
          const ps = parentSlot[tube];
          if (ps < 0) {
            FR[o] = 0; FR[o + 1] = 0; FR[o + 2] = 0; FR[o + 3] = 1;
            FT[o] = 0; FT[o + 1] = 0; FT[o + 2] = 0;
            continue;
          }
          const p = ps * 4, rx = atRest[s * 3], ry = atRest[s * 3 + 1], rz = atRest[s * 3 + 2];
          Own(atCoef, s * 18, 3, FT[p + 3] * inReach, rx, ry, rz);
          let qx = RX, qy = RY, qz = RZ, qw = RW;
          Rot(qx, qy, qz, qw, rx, ry, rz);
          let tx = PX - RX, ty = PY - RY, tz = PZ - RZ;
          if (w.atCarried[s]) {
            const ux = FR[p], uy = FR[p + 1], uz = FR[p + 2], uw = FR[p + 3];
            Rot(ux, uy, uz, uw, tx, ty, tz);
            tx = RX + FT[p]; ty = RY + FT[p + 1]; tz = RZ + FT[p + 2];
            const x = uw * qx + qw * ux + uy * qz - uz * qy, y = uw * qy + qw * uy + uz * qx - ux * qz;
            const z = uw * qz + qw * uz + ux * qy - uy * qx, ww = uw * qw - ux * qx - uy * qy - uz * qz;
            qx = x; qy = y; qz = z; qw = ww;
          }
          FR[o] = qx; FR[o + 1] = qy; FR[o + 2] = qz; FR[o + 3] = qw;
          FT[o] = tx; FT[o + 1] = ty; FT[o + 2] = tz;
        }
        const frameRows = FR.length / 4 / TubeTexW;
        if (step !== 'walk') for (const [x, data] of [[w.frameRTex, FR], [w.frameTTex, FT]] as const) {
          gl.bindTexture(gl.TEXTURE_2D, x);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TubeTexW, frameRows, gl.RGBA, gl.FLOAT, data);
        }
      }
      if (step !== 'frames' && step !== 'walk' && step !== 'copy') {
        // the points (each frame's cycle of the least frequency: its 256ths and the rest, so a tube's own is exact in floats)
        const cycle = (t * w.freqStep) % 1, whole = Math.floor(cycle * 256) / 256;
        const prog = (step === 'bare1' ? scene.progTubeWindOne : scene.progTubeWind) as WebGLProgram;
        gl.useProgram(prog);
        const units: [string, WebGLTexture][] = [['uBakeA', tg.bake.a], ['uInfo', w.infoTex], ['uTubeW', w.tubeTex], ['uFrameR', w.frameRTex], ['uFrameT', w.frameTTex],
          ...w.coefTex.map((x, j): [string, WebGLTexture] => ['uC' + j, x])];
        units.forEach(([k, x], i) => {
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, x);
          gl.uniform1i(Loc(prog, k), i);
        });
        gl.uniform1f(Loc(prog, 'uReach'), w.reach);
        gl.uniform1f(Loc(prog, 'uPush'), pressure);
        gl.uniform1f(Loc(prog, 'uSteady'), steady);
        gl.uniform1f(Loc(prog, 'uFreqStep'), w.freqStep);
        gl.uniform2f(Loc(prog, 'uCycle'), whole, cycle - whole);
        gl.uniform1i(Loc(prog, 'uOwnOnly'), step === 'own' ? 1 : 0);
        gl.uniform1i(Loc(prog, 'uBare'), step === 'bare' || step === 'bare1' ? 1 : 0);
        gl.bindVertexArray(null);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, w.tf);
        const outs = step === 'bare1' ? w.bufs.slice(0, 1) : w.bufs;
        outs.forEach((b, k) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, k, b));
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, w.rows * TubeTexW);
        gl.endTransformFeedback();
        outs.forEach((_, k) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, k, null));
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        gl.disable(gl.RASTERIZER_DISCARD);
        units.forEach((_, i) => {
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, null);
        });
        gl.activeTexture(gl.TEXTURE0);
      }
      // (copied into the textures the draws read, on the GPU)
      if (step === 'all' || step === 'own' || step === 'copy') [w.a, w.r, w.t].forEach((x, k) => {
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
