import type { TubeSet, WindRig } from '@helpsl/verdant';
import { tubesAt } from './host/output';
import { Clamp, Deg2Rad, V3, type Vec3 } from './Math';
import { Loc } from './Gl';
import { scene } from './Scene';
import { RibFadeReach, TubeTexW, WindDir, WindFactorMax, WindGust, WindMean, WindSwing, WindSwingHz, WindUnitA, WindUnitR, WindUnitT } from './Shaders';

/**
 * Tubes on the GPU: a TubeSet's records as textures (VsTube), its segments and tips as
 * instances in fixed lists, what the time and the crop change baked a point (BakeTubes),
 * and what each tube is drawn as picked a tube, on the GPU (PickTubes: its sides for its
 * size on screen, nothing for one out of view). The CPU only finds which stretches of
 * each list can hold tubes picked for a draw (TubeRanges): for a set far off, from its
 * distance alone; for one the eye is near, tube by tube.
 */

/** A view the levels of detail are picked for (ViewOf). */
export interface View {
  eye: number[];
  target: number[];
  aspect: number;
  dist: number;
}

/** A view's frustum, widened (CullFrustum): its apex, its axes, and the cosines and sines of its half angles. */
export interface Frustum {
  o: Vec3;
  f: Vec3;
  rt: Vec3;
  up: Vec3;
  cV: number;
  sV: number;
  cH: number;
  sH: number;
}

/** A list of a TubeGl's instances: a piece's (point, tube) or a tip's (tube, 0), tube by tube in an order of the tubes. */
export interface TubeList {
  buf: WebGLBuffer;
  /** Where each rank's instances begin (and, last, the list's count). */
  off: Uint32Array;
}

/** A draw of a TubeGl: the segments or the tips of the tubes picked for one class (TubeClasses). */
export interface TubeDraw {
  vao: WebGLVertexArrayObject;
  /** Its class (of TubeClasses) and that one's side count (TubeRibbon: a ribbon). */
  cls: number;
  sides: number;
  /** 1: tips; 0: segments. */
  tip: number;
  /** A tip at 3 or 4 sides: a cone (0 for segments). */
  cone: boolean | 0;
  rings: number;
  /** Its grid's indices. */
  count: number;
  /** Its instances with the tubes in one order over the set, and cell by cell of its box (TubeCells). */
  lists: TubeList[];
}

/**
 * What a view draws of a TubeGl (the camera's, and the sun's for its volume): each
 * tube's class picked for it (FsTubeSel), and each draw's stretches of one of its lists
 * (TubeRanges) copied together into a list of its own (CompactTubes), drawn in one call.
 */
export interface TubeSlot {
  selTex: WebGLTexture;
  selFbo: WebGLFramebuffer;
  selKey: string | null;
  /** Each draw's: which of its lists, and the stretches of it to draw (first instance, count, in pairs). */
  use: number[];
  ranges: number[][];
  /** The view its tube-by-tube ranges were last found for (TubeRanges), and the rest they hold for. */
  rangeView: View | null;
  rangeFor: string;
  /** Each draw's stretches copied together (made at its first), and its instances there; for the ranges of `ver`. */
  compact: (WebGLBuffer | null)[];
  count: number[];
  ver: number;
  compactVer: number;
}

/** The bake's targets (BakeTubes) and its input. */
export interface TubeBake {
  /** null: no float targets (EXT_color_buffer_float), baked on the CPU. */
  fbo: WebGLFramebuffer | null;
  /** Each point's tube's end (the age, or its death if before); with a growth stream. */
  endTex: WebGLTexture | null;
  a: WebGLTexture;
  b: WebGLTexture;
  rows: number;
  /** The growth time and crop weight baked, as a key and as they are. */
  key: string | null;
  t: number;
  cropW: number;
}

/** One set of the wind's targets (WindTubes): each point's place and radius, rotation, and move of what it carries (Bend). */
export interface WindTargets {
  a: WebGLTexture;
  r: WebGLTexture;
  t: WebGLTexture;
}
/**
 * Sets of the wind's targets a frame each in turn: a frame's upload doesn't write what the
 * frame before, perhaps still being drawn, reads (on a tiled GPU, a wait or a copy).
 */
export const WindSets = 2;

/** A plant's wind rig (WindTubes): its inputs, its result on the CPU, and the result's targets. */
export interface TubeWind {
  /** A tube's frequency and phase; a point's turn, free, tube and 1. */
  windT: Float32Array;
  windP: Float32Array;
  /** Each tube's first point and count, and its parent's point it is borne at (-1: none). */
  first: Uint32Array;
  count: Uint16Array;
  by: Int32Array;
  /** The points at rest (RestPoints: place, radius) and the bake they are of. */
  rest: Float32Array | null;
  restKey: string | null;
  /** Bend's result. */
  a: Float32Array;
  r: Float32Array;
  t: Float32Array;
  sets: WindTargets[];
  /** The set last filled. */
  cur: number;
  /** The rig's reference wind speed (m/s). */
  speedRef: number;
  /** What it was last made for. */
  key: string | null;
}

/** A TubeSet on the GPU (UploadTubes). */
export interface TubeGl {
  texs: WebGLTexture[];
  bufs: WebGLBuffer[];
  vaos: WebGLVertexArrayObject[];
  fbos: WebGLFramebuffer[];
  draws: TubeDraw[];
  set: TubeSet;
  /** Point and tube records. */
  ptsTex: WebGLTexture;
  tubesTex: WebGLTexture;
  loadTex: WebGLTexture | null;
  /** The growth stream's point and tube records, and its AO keys. */
  growPtsTex: WebGLTexture | null;
  growTubesTex: WebGLTexture | null;
  aoTex: WebGLTexture | null;
  /** A ribbed tube's points near a branch's base: the branch. */
  borneTex: WebGLTexture | null;
  /** Each point's length along its tube. */
  lenTex: WebGLTexture;
  bake: TubeBake;
  /** The wind (PlantOutput.windRig) and, without it, each point's rotation and move: none. */
  wind: TubeWind | null;
  still: WebGLTexture | null;
  zero: WebGLTexture | null;
  /** The farthest the wind takes a point (m), at the rig's reference speed with gusts: of each tube, of all. */
  reach: Float32Array;
  windReach: number;
  /** The pick's inputs a tube (FsTubeSel), its target and what it was last made for. */
  selA: WebGLTexture;
  selB: WebGLTexture;
  /** Each tube's step in each class. */
  stepTex: WebGLTexture;
  /** The camera's view (0) and the sun's (1). */
  slots: TubeSlot[];
  /** The set's bounding sphere, and the least of its tubes' radii. */
  bound: number[];
  radiusMin: number;
  /** Each rank's tube's radius (m), thickest first, and its radius over its share of the thin (TubeThinPx), falling: over the set. */
  rankRadius: Float32Array;
  rankKey: Float32Array;
  /** The tubes cell by cell: thickest first in each, and by that share. */
  cellRanks: Uint32Array[];
  /** A tube: its bounding sphere; its first, last and middle points; its radius; its most sides. And the classes it may be picked for this frame, a bit each. */
  sphere: Float32Array;
  ends: Float32Array;
  radius: Float32Array;
  most: Uint8Array;
  may: Uint16Array;
  /** Whether a tube is drawn at the set's own time (not one shed, of a set with its growth). */
  shows: Uint8Array;
}

/** A tube's points decoded (TubePath): formed times, places, wind sway and phase. */
export interface TubePathRec {
  f: Float64Array;
  p: Float64Array;
}

/**
 * A TubeSet on the GPU (VsTube): its records as integer textures, and its segments and
 * tips as instances, each tube's side count at most its order's (12 sides on a trunk, 8
 * on its branches, 6 beyond; a profiled tube's as many as its section wants).
 */
export function UploadTubes(ts: TubeSet | null | undefined, rig?: WindRig | null): TubeGl | null {
  const gl = scene.gl;
  if (!ts || !ts.tubeCount) return null;
  const W = TubeTexW;
  const texs: WebGLTexture[] = [];
  const tex = (internal: number, format: number, type: number, data: ArrayBufferView | null, height: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, W, height, 0, format, type, data);
    texs.push(t);
    return t;
  };
  /** 16-byte records as a texel each, of four words. */
  const words = (bytes: Uint8Array, n: number, rowCount: number) => {
    const out = new Uint32Array(rowCount * W * 4), dv = new DataView(bytes.buffer, bytes.byteOffset);
    for (let i = 0; i < n * 4; i++) out[i] = dv.getUint32(i * 4, true);
    return out;
  };
  const rows = (n: number) => Math.max(1, Math.ceil(n / W));
  const np = ts.pointCount, pr = rows(np), src = new DataView(ts.points.buffer, ts.points.byteOffset);
  const nt = ts.tubeCount, tr = rows(nt), tv = new DataView(ts.tubes.buffer, ts.tubes.byteOffset);
  const grow = ts.growth, gt = grow && new DataView(grow.tubes.buffer, grow.tubes.byteOffset);
  const ptsTex = tex(gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, words(ts.points, np, pr), pr);
  const tubesTex = tex(gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, words(ts.tubes, nt, tr), tr);
  // each tube's first point and all the points it has (with a growth stream, those of a
  // tube shed too: drawn at earlier times)
  const tFirst = new Uint32Array(nt), tCount = new Uint16Array(nt);
  for (let i = 0; i < nt; i++) {
    tFirst[i] = tv.getUint32(i * 16, true);
    tCount[i] = gt ? gt.getUint16(i * 4, true) : tv.getUint16(i * 16 + 4, true);
  }
  const pts = new Float32Array(np * 3);
  for (let i = 0; i < np; i++) for (let k = 0; k < 3; k++) pts[i * 3 + k] = ts.positionMin[k] + src.getUint16(i * 16 + k * 2, true) / 65535 * ts.positionRange[k];
  const radiusAt = (i: number) => src.getUint16(i * 16 + 8, true) / 65535 * ts.radiusMax;
  // a ribbed tube's points near a branch's base: the branch (its tube + 1; the thickest in
  // reach), for the ribs' fading round it (TubeSet.crossSection)
  let borneTex: WebGLTexture | null = null;
  if (ts.crossSection && ts.crossSection.ribCount > 0) {
    const thickest = new Float32Array(np), borne = new Uint32Array(pr * W);
    for (let tube = 0; tube < nt; tube++) {
      const parent = tv.getUint32(tube * 16 + 6, true), flags = tv.getUint8(tube * 16 + 15);
      if (parent === 0xffffffff || (flags & 16) || !(tv.getUint8(parent * 16 + 15) & 32) || !tCount[tube]) continue;
      const junction = tFirst[parent] + tv.getUint16(tube * 16 + 10, true);
      const radius = radiusAt(tFirst[tube]), reach = RibFadeReach * radius;
      for (let i = tFirst[parent]; i < tFirst[parent] + tCount[parent]; i++) {
        if (Math.hypot(pts[i * 3] - pts[junction * 3], pts[i * 3 + 1] - pts[junction * 3 + 1], pts[i * 3 + 2] - pts[junction * 3 + 2]) > reach || radius <= thickest[i]) continue;
        thickest[i] = radius;
        borne[i] = tube + 1;
      }
    }
    borneTex = tex(gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, borne, pr);
  }
  let loadTex: WebGLTexture | null = null, aoTex: WebGLTexture | null = null, growPtsTex: WebGLTexture | null = null, growTubesTex: WebGLTexture | null = null, endTex: WebGLTexture | null = null;
  if (ts.loadOffset) {
    const lo = new Int16Array(pr * W * 3);
    lo.set(ts.loadOffset);
    loadTex = tex(gl.RGB16I, gl.RGB_INTEGER, gl.SHORT, lo, pr);
  }
  if (grow && gt) {
    // (the records' spare byte: 1 on a tube's first point, which is no growing tip)
    const g = words(grow.points, np, pr), tubes = new Uint32Array(tr * W), end = new Float32Array(pr * W);
    for (let i = 0; i < nt; i++) {
      tubes[i] = gt.getUint32(i * 4, true);
      if (!tCount[i]) continue;
      g[tFirst[i] * 4 + 3] |= 1 << 24;
      const dc = gt.getUint16(i * 4 + 2, true);
      end.fill(dc === 0xffff ? grow.age : Math.min(grow.age, dc / 65534 * grow.age), tFirst[i], tFirst[i] + tCount[i]);
    }
    growPtsTex = tex(gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, g, pr);
    growTubesTex = tex(gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, tubes, tr);
    endTex = tex(gl.R32F, gl.RED, gl.FLOAT, end, pr);
    if (grow.aoKeys) {
      const av = new DataView(grow.aoKeys.buffer, grow.aoKeys.byteOffset), a = new Uint32Array(pr * W);
      for (let i = 0; i < np; i++) a[i] = av.getUint32(i * 4, true);
      aoTex = tex(gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, a, pr);
    }
  }
  // (a set without a cross section: no ribs, no buttresses, and no pad, as its absent fields gave)
  const cs = ts.crossSection || { ribCount: 0, buttressCount: 0, padRadius: 0, padWidth: 0, padThickness: 0 };
  const padSides = cs.padRadius > 0 && cs.padWidth > 2 * cs.padThickness ? PadSides : 0;   // (a flat pad's faces and rim want more sides than a round stem of its order)
  const tMaxS = new Uint8Array(nt), tR = new Float32Array(nt);
  for (let i = 0; i < nt; i++) {
    const order = ts.tubes[i * 16 + 14], profiled = ts.tubes[i * 16 + 15] & 32;
    tMaxS[i] = order === 0 ? 12 : order === 1 ? 8 : 6;
    // (a profiled tube: enough sides for its ribs or buttresses)
    if (profiled) {
      const want = Math.max(tMaxS[i], cs.ribCount ? Math.min(48, Math.max(16, cs.ribCount * 4)) : 0, order === 0 ? cs.buttressCount * 6 : 0, padSides);
      tMaxS[i] = TubeSides.find(S => S >= want) || 48;
    }
    tR[i] = tCount[i] ? radiusAt(tFirst[i]) : 0;   // (its base's)
    if (padSides && profiled) {
      // (a pad is narrow at its joint: its widest point's half width)
      let widest = 0;
      for (let k = 0; k < tCount[i]; k++) widest = Math.max(widest, radiusAt(tFirst[i] + k));
      tR[i] = Math.min(widest, cs.padRadius) * cs.padWidth;
    }
  }
  // how far a tube's points lie from segments spanning TubeSteps[1..] of them, at most (m)
  const NL = TubeSteps.length - 1, tDev = new Float32Array(nt * NL);
  for (let i = 0; i < nt; i++) for (let l = 1; l <= NL; l++) {
    const st = TubeSteps[l], end = tFirst[i] + tCount[i] - 1;
    let worst = 0;
    for (let a = tFirst[i]; a < end; a += st) {
      const b = Math.min(a + st, end), ax = pts[a * 3], ay = pts[a * 3 + 1], az = pts[a * 3 + 2];
      const ux = pts[b * 3] - ax, uy = pts[b * 3 + 1] - ay, uz = pts[b * 3 + 2] - az, uu = ux * ux + uy * uy + uz * uz;
      for (let q = a + 1; q < b; q++) {
        const vx = pts[q * 3] - ax, vy = pts[q * 3 + 1] - ay, vz = pts[q * 3 + 2] - az;
        const k = uu > 0 ? Math.min(1, Math.max(0, (vx * ux + vy * uy + vz * uz) / uu)) : 0;
        worst = Math.max(worst, (vx - ux * k) ** 2 + (vy - uy * k) ** 2 + (vz - uz * k) ** 2);
      }
    }
    tDev[i * NL + l - 1] = Math.sqrt(worst);
  }
  // each point's length along its tube, for the bark's pattern (BarkGlsl)
  const along = new Float32Array(pr * W);
  for (let i = 0; i < nt; i++) for (let q = tFirst[i] + 1; q < tFirst[i] + tCount[i]; q++) {
    along[q] = along[q - 1] + Math.hypot(pts[q * 3] - pts[q * 3 - 3], pts[q * 3 + 1] - pts[q * 3 - 2], pts[q * 3 + 2] - pts[q * 3 - 1]);
  }
  const lenTex = tex(gl.R32F, gl.RED, gl.FLOAT, along, pr);
  // the wind's inputs (WindTubes): a tube's frequency and phase; a point's turn, free,
  // tube, and 1 (0: a texel past the points)
  const hasRig = !!rig && rig.tubes.length >= nt * 4 && rig.points.length >= np * 4;
  const windT = new Float32Array(tr * W * 4), windP = new Float32Array(pr * W * 4);
  if (rig && hasRig) {
    const rt = new DataView(rig.tubes.buffer, rig.tubes.byteOffset), rp = new DataView(rig.points.buffer, rig.points.byteOffset);
    for (let i = 0; i < nt; i++) {
      windT.set([rt.getUint16(i * 4, true) / 65535 * rig.frequencyMax, rig.tubes[i * 4 + 2] / 255 * 2 * Math.PI, 0, 0], i * 4);
      for (let q = tFirst[i]; q < tFirst[i] + tCount[i]; q++) windP.set([rp.getUint16(q * 4, true) / 65535 * rig.turnMax, rig.points[q * 4 + 2] / 255, i, 1], q * 4);
    }
  }
  const by = Int32Array.from({ length: nt }, (_, i) => {
    const parent = tv.getUint32(i * 16 + 6, true);
    return parent === 0xffffffff || parent >= i ? -1 : tFirst[parent] + tv.getUint16(i * 16 + 10, true);
  });
  const reach = hasRig ? WindReach(tFirst, tCount, by, pts, windT, windP) : new Float32Array(nt);
  // the pick's inputs a tube: its bounding sphere (its points', its radius, and as far
  // as the crop's move takes it; and the wind's reach at the reference speed, scaled by
  // the wind's pressure when picked); its radius, its most sides, its bends
  const selA = new Float32Array(tr * W * 4), selB = new Float32Array(tr * W * 4), give = (ts.loadOffsetMax || 0) + 0.05;
  const all = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
  for (let i = 0; i < nt; i++) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let q = tFirst[i]; q < tFirst[i] + tCount[i]; q++) for (let k = 0; k < 3; k++) {
      const v = pts[q * 3 + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
    if (!tCount[i]) continue;
    for (let k = 0; k < 3; k++) {
      selA[i * 4 + k] = (lo[k] + hi[k]) / 2;
      all.lo[k] = Math.min(all.lo[k], lo[k]);
      all.hi[k] = Math.max(all.hi[k], hi[k]);
    }
    selA[i * 4 + 3] = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + tR[i] + give;
    selB.set([tR[i], tMaxS[i], reach[i], 0], i * 4);
  }
  // (each tube's cell of the set's box, by its sphere's centre)
  const cellOf = Uint16Array.from({ length: nt }, (_, i) => [0, 1, 2].reduce((cell, k) =>
    cell * TubeCells + Math.min(TubeCells - 1, Math.max(0, Math.floor((selA[i * 4 + k] - all.lo[k]) / Math.max(1e-9, all.hi[k] - all.lo[k]) * TubeCells))), 0));
  const selATex = tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, selA, tr), selBTex = tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, selB, tr);
  const fbos: WebGLFramebuffer[] = [];
  const slots = [0, 1].map((): TubeSlot => {
    const selTex = tex(gl.RGBA16UI, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, null, tr), selFbo = gl.createFramebuffer()!;
    fbos.push(selFbo);
    gl.bindFramebuffer(gl.FRAMEBUFFER, selFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, selTex, 0);
    return { selTex, selFbo, selKey: null, use: [], ranges: [], rangeView: null, rangeFor: '', compact: [], count: [], ver: 0, compactVer: -1 };
  });
  // the bake's targets (BakeTubes); without float targets (EXT_color_buffer_float) filled from the CPU
  const bakeA = tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, pr), bakeB = tex(gl.RG32F, gl.RG, gl.FLOAT, null, pr);
  const bake: TubeBake = { fbo: null, endTex, a: bakeA, b: bakeB, rows: pr, key: null, t: 0, cropW: 0 };
  if (gl.getExtension('EXT_color_buffer_float')) {
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bakeA, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, bakeB, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
      bake.fbo = fbo;
      fbos.push(fbo);
    } else gl.deleteFramebuffer(fbo);
  }
  // the wind's targets; without a rig the points stand as baked
  let wind: TubeWind | null = null, still: WebGLTexture | null = null, zero: WebGLTexture | null = null;
  if (hasRig && rig) {
    const target = () => tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, pr);
    const sets = Array.from({ length: WindSets }, (): WindTargets => ({ a: target(), r: target(), t: target() }));
    const out = () => new Float32Array(pr * W * 4);
    wind = { windT, windP, first: tFirst, count: tCount, by, rest: null, restKey: null, a: out(), r: out(), t: out(), sets, cur: 0, speedRef: rig.referenceSpeedMps, key: null };
  }
  if (!wind) {
    const q = new Float32Array(pr * W * 4);
    for (let i = 3; i < q.length; i += 4) q[i] = 1;
    still = tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, q, pr);
    zero = tex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null, pr);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  // Each tube's step in each class it can be picked for (TubeClasses), two bits a class:
  // the longest that keeps its points within TubeBendPx of its segments at the class's
  // largest size on screen. Fixed a class, so a tube's segments are in one list a class.
  const stepAt = (tube: number, c: TubeClass) => {
    if (c.over || c.sides >= TubeCurveSides) return 0;
    const bend = TubeBendPx * tR[tube] / c.hi;
    for (let l = NL; l > 0; l--) if (tDev[tube * NL + l - 1] <= bend) return l;
    return 0;
  };
  const eligible = (tube: number, c: TubeClass) => tCount[tube] > 0 && (c.over ? tMaxS[tube] === TubeOverSides : c.sides === TubeRibbon || tMaxS[tube] >= c.sides);
  const steps = new Uint32Array(tr * W);
  for (let i = 0; i < nt; i++) TubeClasses.forEach((c, k) => { steps[i] |= stepAt(i, c) << (2 * k); });
  const stepTex = tex(gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, steps, tr);
  // The tubes in four orders. Thickest first: the tubes picked for a class are those of
  // a span of sizes on screen, so (their distances from the eye bounded) a stretch of
  // the list. By radius over the tube's share of the thin ones (TubeThinPx: a tube is
  // dropped once its radius in pixels is under that share), falling: the thin tubes
  // still drawn are a prefix, for the thinnest class, the one most tubes of a far set
  // are in. And each of the two cell by cell of the set's box (tubes near one another are
  // about as far from the eye, so picked alike: long runs), for a set the eye is near or in.
  const key = Float32Array.from(tR, (r, i) => r / Math.max(1e-6, ThinShare(i)));
  const ranks = () => Uint32Array.from({ length: nt }, (_, i) => i);
  const byRadius = [ranks().sort((a, b) => tR[b] - tR[a] || a - b), ranks().sort((a, b) => cellOf[a] - cellOf[b] || tR[b] - tR[a] || a - b)];
  const byKey = [ranks().sort((a, b) => key[b] - key[a] || a - b), ranks().sort((a, b) => cellOf[a] - cellOf[b] || key[b] - key[a] || a - b)];
  const ends = new Float32Array(nt * 9);
  let radiusMin = Infinity;
  for (let i = 0; i < nt; i++) {
    const drawn = tv.getUint16(i * 16 + 4, true);
    if (!tCount[i]) continue;
    radiusMin = Math.min(radiusMin, tR[i]);
    [tFirst[i], tFirst[i] + Math.max(1, drawn) - 1, tFirst[i] + (drawn >> 1)].forEach((q, e) => ends.set(pts.subarray(q * 3, q * 3 + 3), i * 9 + e * 3));
  }
  const bound = [0, 1, 2].map(k => (all.lo[k] + all.hi[k]) / 2);
  bound.push(Math.hypot(all.hi[0] - all.lo[0], all.hi[1] - all.lo[1], all.hi[2] - all.lo[2]) / 2 + ts.radiusMax + give);
  const bufs: WebGLBuffer[] = [], vaos: WebGLVertexArrayObject[] = [];
  /** A list: `pieces` of each tube, in `rank` order. */
  const list = (rank: Uint32Array, pieces: (tube: number, out: number[]) => void): TubeList => {
    const off = new Uint32Array(nt + 1), out: number[] = [];
    rank.forEach((tube, q) => {
      pieces(tube, out);
      off[q + 1] = out.length / 2;
    });
    const buf = gl.createBuffer()!;
    bufs.push(buf);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint32Array(out), gl.STATIC_DRAW);
    return { buf, off };
  };
  const segments = (c: TubeClass) => (tube: number, out: number[]) => {
    if (eligible(tube, c)) for (let j = 0, step = TubeSteps[stepAt(tube, c)]; j + 1 < tCount[tube]; j += step) out.push(tFirst[tube] + j, tube);
  };
  const tips = (c: TubeClass) => (tube: number, out: number[]) => { if (eligible(tube, c) && ((ts.tubes[tube * 16 + 15] >> 2) & 3) === 2) out.push(tube, 0); };
  const grid = (S: number, rings: number) => {   // quads between consecutive rings of S + 1 vertices (a ribbon: of its two)
    if (S === TubeRibbon) return new Uint16Array([0, 1, 3, 0, 3, 2]);
    const idx: number[] = [];
    for (let r = 0; r + 1 < rings; r++) for (let j = 0; j < S; j++) {
      const a = r * (S + 1) + j, b = a + 1, c2 = a + S + 1, d = c2 + 1;
      idx.push(a, b, d, a, d, c2);
    }
    return new Uint16Array(idx);
  };
  // a draw per class and kind
  const draws: TubeDraw[] = [];
  TubeClasses.forEach((c, cls) => {
    for (const tip of [0, 1]) {
      const S = c.sides;
      if (tip && S === TubeRibbon) continue;
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      vaos.push(vao);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribDivisor(0, 1);
      // (a tip a dome of three rings; at 3 or 4 sides, a cone: its first and last)
      const cone = tip && S <= 4;
      const rings = tip ? (cone ? 2 : 4) : (S >= TubeCurveSides ? TubeCurveRings : 2);
      const idx = grid(S, rings), eb = gl.createBuffer()!;
      bufs.push(eb);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      const order = cls === TubeThinClass ? byKey : byRadius;
      draws.push({ vao, cls, sides: S, tip, cone, rings, count: idx.length, lists: order.map(rank => list(rank, tip ? tips(c) : segments(c))) });
    }
  });
  gl.bindVertexArray(null);
  return {
    texs, bufs, vaos, fbos, draws, set: ts, ptsTex, tubesTex, loadTex, growPtsTex, growTubesTex, aoTex, borneTex, lenTex, bake, wind, still, zero, reach,
    windReach: reach.reduce((m, v) => Math.max(m, v), 0),
    selA: selATex, selB: selBTex, stepTex, slots, bound, radiusMin,
    rankRadius: Float32Array.from(byRadius[0], i => tR[i]), rankKey: Float32Array.from(byKey[0], i => key[i]), cellRanks: [byRadius[1], byKey[1]],
    sphere: selA, ends, radius: tR, most: tMaxS, may: new Uint16Array(nt),
    shows: Uint8Array.from({ length: nt }, (_, i) => (tv.getUint16(i * 16 + 4, true) ? 1 : 0)),
  };
}

/**
 * Pixels per radian for picking levels of detail, in CSS pixels: a high-DPI screen picks the
 * same levels as a standard one, since twice the detail can't be seen at that density.
 */
export const LodPxPerRad = (canvas: HTMLCanvasElement) => (canvas.clientHeight || canvas.height) / (2 * Math.tan(Deg2Rad(46) / 2));

/**
 * Culling: what can't be on screen is left out when the levels of detail are picked
 * (PickTubes, the instance sorts), for the view then, widened so it still holds everything
 * visible until the next pick: its apex pulled back so an eye moved CullMove of its
 * distance sees nothing new near it, its angles widened by CullTurn (radians) for a turn
 * (an orbit's turn moves the eye as much). Picked again from VIEW_REPICK of a move (the
 * eye, the target, the aspect: ViewMoved). Tubes are picked each frame, on the GPU; the instance sorts
 * run over frames, so what they cull is kept as a sparse coarse stand-in (SortStep).
 */
export const CullMove = 0.3;
export const CullTurn = 0.3;
export const ViewFov = Deg2Rad(46);
export const ViewOf = (eye: readonly number[], target: readonly number[], aspect: number, dist: number): View => ({ eye: [...eye], target: [...target], aspect, dist });
/** How far one view is from another, in the eye's distances (an aspect's change as its log). */
export const ViewMoved = (a: View, b: View) =>
  (Math.hypot(a.eye[0] - b.eye[0], a.eye[1] - b.eye[1], a.eye[2] - b.eye[2]) + Math.hypot(a.target[0] - b.target[0], a.target[1] - b.target[1], a.target[2] - b.target[2])) / Math.max(0.05, b.dist)
  + Math.abs(Math.log(a.aspect / b.aspect));
/** The view's own frustum, a little wider (ViewSlack, radians): for what is tested against it each frame. */
export const ViewSlack = 0.03;
export function ViewFrustum(v: View): Frustum | null {
  if (!scene.cullOn) return null;
  const f = V3.norm(V3.sub(v.target, v.eye)), rt = V3.norm(V3.cross(f, Math.abs(f[1]) > 0.999 ? [1, 0, 0] : [0, 1, 0])), up = V3.cross(rt, f);
  const aV = Math.min(1.5, ViewFov / 2 + ViewSlack), aH = Math.min(1.5, Math.atan(Math.tan(ViewFov / 2) * v.aspect) + ViewSlack);
  return { o: [v.eye[0], v.eye[1], v.eye[2]], f, rt, up, cV: Math.cos(aV), sV: Math.sin(aV), cH: Math.cos(aH), sH: Math.sin(aH) };
}
export function CullFrustum(v: View): Frustum | null {
  if (!scene.cullOn) return null;
  const f = V3.norm(V3.sub(v.target, v.eye)), rt = V3.norm(V3.cross(f, Math.abs(f[1]) > 0.999 ? [1, 0, 0] : [0, 1, 0])), up = V3.cross(rt, f);
  const tv = Math.tan(ViewFov / 2), back = CullMove * v.dist / Math.min(tv, tv * v.aspect);
  const aV = Math.min(1.5, ViewFov / 2 + CullTurn), aH = Math.min(1.5, Math.atan(tv * v.aspect) + CullTurn);
  return { o: V3.sub(v.eye, V3.scale(f, back)), f, rt, up, cV: Math.cos(aV), sV: Math.sin(aV), cH: Math.cos(aH), sH: Math.sin(aH) };
}
/** A sphere (x, y, z, radius r) at least partly in the frustum. */
export function InFrustum(F: Frustum | null, x: number, y: number, z: number, r: number) {
  if (!F) return true;
  const dx = x - F.o[0], dy = y - F.o[1], dz = z - F.o[2];
  const d = dx * F.f[0] + dy * F.f[1] + dz * F.f[2];
  if (d < -r) return false;
  const h = dx * F.rt[0] + dy * F.rt[1] + dz * F.rt[2], v = dx * F.up[0] + dy * F.up[1] + dz * F.up[2];
  return Math.abs(h) * F.cH - d * F.sH <= r && Math.abs(v) * F.cV - d * F.sV <= r;
}

/**
 * Side counts a tube may be drawn with, and the fewest that keep a ring within
 * TubeErrPx of the circle on screen: a polygon of S sides falls short of its circle by
 * r (1 - cos(pi / S)), so S sides do for radii up to TubeErrPx / (1 - cos(pi / S)) px.
 */
export const TubeSides = [3, 4, 6, 8, 12, 16, 24, 48];
export const TubeErrPx = 1;
/**
 * A tube drawn with this many sides or more (large on screen) curves between its points
 * and fillets into its parent smoothly: its segments of TubeCurveRings rings, not two.
 */
export const TubeCurveSides = 8;
export const TubeCurveRings = 4;
export const PadSides = 16;
/** A set's box is cut in this many cells a side: its tubes drawn block by block (TubeBlock). */
export const TubeCells = 4;
/**
 * And the points a segment may span: as many as leave the points it passes within
 * TubeBendPx of it on screen (a straight twig is one piece, a curling one many), where
 * its segments are straight (under TubeCurveSides).
 */
export const TubeSteps = [1, 4, 16];
export const TubeBendPx = 0.5;
/**
 * A tube under TubeCapPx in radius is a ribbon facing the eye (TubeRibbon, its "sides");
 * one of TubeFarSides or fewer is too small for its bark's pattern (progTubeFar).
 */
export const TubeRibbon = 2;
export const TubeFarSides = 3;
/**
 * A tube under this many pixels in radius is drawn without the dome over its tip (smaller
 * than a pixel), and where it spans several points a segment without its collar's swell.
 */
export const TubeCapPx = 1;
/**
 * No tube is drawn thinner than this many pixels in radius (a thinner one only flickers),
 * and of the tubes thinner than that, the share that covers as much: a tenth as thick, one in ten.
 */
export const TubeThinPx = 0.25;
export const TubeMaxPx = TubeSides.map(S => TubeErrPx / (1 - Math.cos(Math.PI / S)));
/**
 * What a tube can be picked as, by its radius on screen (lo, hi], in pixels: a ribbon
 * (the thinnest two: under half a pixel, and up to TubeCapPx), then each side count up
 * to the radius it does for (the last for any above). A tube that may have no more
 * sides than a class's stays in that class above its span; one of TubeOverSides, which
 * a far twig is also drawn with, goes to a class of its own there (`over`), of every
 * point. The classes are FsTubeSel's: it reads their spans and sides from here.
 */
export interface TubeClass {
  sides: number;
  lo: number;
  hi: number;
  over?: boolean;
}
export const TubeOverSides = 6;
export const TubeClasses: TubeClass[] = [
  { sides: TubeRibbon, lo: 0, hi: TubeCapPx / 2 }, { sides: TubeRibbon, lo: TubeCapPx / 2, hi: TubeCapPx },
  ...TubeSides.map((sides, k) => ({ sides, lo: k ? TubeMaxPx[k - 1] : TubeCapPx, hi: k + 1 < TubeSides.length ? TubeMaxPx[k] : Infinity })),
  { sides: TubeOverSides, lo: TubeMaxPx[TubeSides.indexOf(TubeOverSides)], hi: Infinity, over: true },
];
export const TubeThinClass = 0;
const TubeSpans = TubeClasses.filter(c => !c.over), TubeOverClass = TubeClasses.findIndex(c => c.over);
/** A set whose farthest point from the eye is within this many times its nearest is drawn by its distance alone; a nearer one tube by tube. */
export const TubeWholeWithin = 1.6;
/** A near set's ranges hold until the view has moved this far (ViewMoved). */
export const TubeRangeMove = 0.1;
/** Runs of a list nearer than this many tubes are drawn as one. */
export const TubeRunGap = 16;

/** Tube i's share of the thin ones (TubeThinPx): by its number, so the same ones as the eye moves (FsTubeSel's). */
const ThinShare = (i: number) => (Math.imul(i + 1, 0x9e3779b1) >>> 0) / 4294967296;

/** The first of a falling list's [from, to) at or under x. */
function FirstAtMost(list: Float32Array, from: number, to: number, x: number) {
  let lo = from, hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= x) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The class a tube of at most `most` sides is picked for at a radius of rPx pixels (FsTubeSel's). */
function ClassAt(rPx: number, most: number) {
  let q = 0;
  while (q < TubeSpans.length - 1 && rPx > TubeSpans[q].hi) q++;
  if (TubeSpans[q].sides <= most) return q;
  if (most === TubeOverSides) return TubeOverClass;
  let k = TubeSpans.length - 1;
  while (k > 0 && TubeSpans[k].sides > most) k--;
  return k;
}

/**
 * Each draw's stretches of its list for the eye (null: all of it): those that hold the
 * tubes that may be picked for its class (PickTubes). The vertex shader drops what was
 * not picked.
 * A set far off next to its size (one of a forest): from the nearest and farthest its
 * tubes are from the eye, a stretch a class of the lists ordered by size. A few searches,
 * whatever the set's size, and little sent but what shows.
 * A set the eye is near or in: tube by tube, each one's classes worked out as the pick
 * does (from its bounding sphere while it is played back: its points move), and the runs
 * of each list whose tubes may be of its class. No list is made: a pass over the tubes,
 * again only once the view has moved TubeRangeMove (ViewMoved), each tube's classes
 * being all it may be picked for within that move.
 */
export function TubeRanges(tg: TubeGl, slot: TubeSlot, view: View | null, pxPerRad: number, playing: boolean) {
  const held = pxPerRad + ',' + playing + ',' + scene.windPush;
  if (view && slot.rangeView && slot.rangeFor === held && ViewMoved(view, slot.rangeView) < TubeRangeMove) return;
  // (the same ranges again, as for a far set until it comes near: nothing to copy)
  const before = JSON.stringify([slot.use, slot.ranges]);
  slot.rangeView = null;
  slot.ranges = tg.draws.map(() => []);
  slot.use = tg.draws.map(() => 0);
  const index = new Map(tg.draws.map((d, k) => [d, k]));
  const nt = tg.may.length;
  /** A stretch of a draw's list, joined to the one before where it follows on. */
  const add = (d: TubeDraw, from: number, to: number) => {
    const k = index.get(d) as number, off = d.lists[slot.use[k]].off, first = off[from], count = off[to] - first, R = slot.ranges[k];
    if (count <= 0) return;
    if (R.length && R[R.length - 2] + R[R.length - 1] === first) R[R.length - 1] += count;
    else R.push(first, count);
  };
  const changed = () => {
    if (JSON.stringify([slot.use, slot.ranges]) !== before) slot.ver++;
  };
  if (!view) {
    for (const d of tg.draws) add(d, 0, nt);
    return changed();
  }
  const F = CullFrustum(view), slack = 1.02, B = tg.bound, eye = view.eye;
  if (!InFrustum(F, B[0], B[1], B[2], B[3])) return changed();
  const centre = Math.hypot(eye[0] - B[0], eye[1] - B[1], eye[2] - B[2]), near = Math.max(0.05, centre - B[3]), far = centre + B[3];
  if (far <= near * TubeWholeWithin) {
    for (const d of tg.draws) {
      const c = TubeClasses[d.cls];
      // (a class of eight sides or more also holds the tubes that may have no more: any size above)
      const hi = c.sides >= TubeCurveSides ? Infinity : c.hi;
      if (tg.radiusMin * pxPerRad / far > hi * slack) continue;
      // (the thinnest: those not dropped as too thin)
      if (d.cls === TubeThinClass) add(d, 0, FirstAtMost(tg.rankKey, 0, nt, TubeThinPx * near / pxPerRad / slack));
      else add(d, hi === Infinity ? 0 : FirstAtMost(tg.rankRadius, 0, nt, hi * far / pxPerRad * slack), FirstAtMost(tg.rankRadius, 0, nt, c.lo * near / pxPerRad / slack));
    }
    return changed();
  }
  // each tube's classes, within a move of the eye
  slot.rangeView = view;
  slot.rangeFor = held;
  const may = tg.may, Sp = tg.sphere, E = tg.ends, edge = 1.01, move = TubeRangeMove * view.dist;
  for (let i = 0; i < nt; i++) {
    may[i] = 0;
    const r = Sp[i * 4 + 3] + tg.reach[i] * scene.windPush;
    if (!(r > 0) || (!playing && !tg.shows[i]) || !InFrustum(F, Sp[i * 4], Sp[i * 4 + 1], Sp[i * 4 + 2], r * 1.001 + 1e-4)) continue;
    let dNear: number, dFar: number;
    if (playing) {
      const d = Math.hypot(Sp[i * 4] - eye[0], Sp[i * 4 + 1] - eye[1], Sp[i * 4 + 2] - eye[2]);
      dNear = Math.max(0.05, d - r - move);
      dFar = d + r + move;
    } else {
      // (its nearest point: the base, the tip or the middle)
      let d2 = Infinity;
      for (let e = 0; e < 9; e += 3) d2 = Math.min(d2, (E[i * 9 + e] - eye[0]) ** 2 + (E[i * 9 + e + 1] - eye[1]) ** 2 + (E[i * 9 + e + 2] - eye[2]) ** 2);
      const d = Math.sqrt(d2);
      dNear = Math.max(0.05, d - move) / edge;
      dFar = Math.max(0.05, d + move) * edge;
    }
    const most = tg.most[i], pxMax = tg.radius[i] * pxPerRad / dNear, pxMin = tg.radius[i] * pxPerRad / dFar;
    if (pxMax < TubeThinPx && ThinShare(i) * TubeThinPx > pxMax) continue;
    let bits = 1 << ClassAt(pxMin, most) | 1 << ClassAt(pxMax, most);
    for (let q = 0; q < TubeSpans.length; q++) if (TubeSpans[q].hi > pxMin && TubeSpans[q].hi < pxMax) bits |= 1 << ClassAt(TubeSpans[q].hi * 1.0001, most);
    may[i] = bits;
  }
  // each class's runs of the cell-by-cell lists
  const open = new Int32Array(TubeClasses.length), last = new Int32Array(TubeClasses.length);
  for (const order of [0, 1]) {
    const rank = tg.cellRanks[order], mine = order ? 1 : ~1;
    const drawsOf = TubeClasses.map((_, cls) => tg.draws.filter(d => d.cls === cls && (cls === TubeThinClass) === (order === 1)));
    for (const draws of drawsOf) for (const d of draws) slot.use[index.get(d) as number] = 1;
    const close = (cls: number) => { for (const d of drawsOf[cls]) add(d, open[cls], last[cls] + 1); };
    let opened = 0;
    for (let q = 0; q < nt; q++) {
      const bits = may[rank[q]] & mine;
      for (let set = bits; set; set &= set - 1) {
        const cls = 31 - Math.clz32(set & -set);
        if (!(opened & (1 << cls))) {
          open[cls] = q;
          opened |= 1 << cls;
        }
        last[cls] = q;
      }
      for (let stale = opened & ~bits; stale; stale &= stale - 1) {
        const cls = 31 - Math.clz32(stale & -stale);
        if (q - last[cls] <= TubeRunGap) continue;
        close(cls);
        opened &= ~(1 << cls);
      }
    }
    for (let set = opened; set; set &= set - 1) close(31 - Math.clz32(set & -set));
  }
  changed();
}

/**
 * The slot's stretches of each draw's list copied together, on the GPU (a buffer to buffer
 * copy a stretch), when its ranges have changed: each draw is then one call.
 */
export function CompactTubes(tg: TubeGl, slot: TubeSlot) {
  if (slot.compactVer === slot.ver) return;
  slot.compactVer = slot.ver;
  const gl = scene.gl;
  tg.draws.forEach((d, k) => {
    const R = slot.ranges[k] || [], src = d.lists[slot.use[k] || 0];
    let n = 0;
    for (let q = 1; q < R.length; q += 2) n += R[q];
    slot.count[k] = n;
    if (!n) return;
    let buf = slot.compact[k];
    if (!buf) {
      buf = slot.compact[k] = gl.createBuffer()!;
      tg.bufs.push(buf);
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, buf);
      gl.bufferData(gl.COPY_WRITE_BUFFER, src.off[src.off.length - 1] * 8, gl.DYNAMIC_COPY);
    }
    gl.bindBuffer(gl.COPY_READ_BUFFER, src.buf);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, buf);
    let at = 0;
    for (let q = 0; q < R.length; q += 2) {
      gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, R[q] * 8, at * 8, R[q + 1] * 8);
      at += R[q + 1];
    }
  });
  gl.bindBuffer(gl.COPY_READ_BUFFER, null);
  gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
}

/**
 * What each tube is drawn as, picked on the GPU (FsTubeSel) for the view (null: all at
 * the most sides each may have) at growth time t, after the bake (its points' places):
 * when the view, the time or the bake has changed.
 */
export function PickTubes(tg: TubeGl, slot: TubeSlot, view: View | null, pxPerRad: number, t: number) {
  // (picked afresh for each view: against the view's own frustum, not the ranges' widened one)
  const gl = scene.gl, ts = tg.set, grow = ts.growth, F = view && ViewFrustum(view);
  const key = JSON.stringify([view, pxPerRad, t, tg.bake.key, !!F, scene.windPush]);
  if (slot.selKey === key) return;
  slot.selKey = key;
  const prog = scene.progTubeSel, u = (k: string) => Loc(prog, k);
  gl.useProgram(prog);
  const units = [tg.tubesTex, tg.growPtsTex, tg.growTubesTex, tg.bake.a, tg.selA, tg.selB, tg.stepTex];
  units.forEach((x, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, x);
  });
  ['uTubes', 'uGrowPts', 'uGrowTubes', 'uBakeA', 'uSelA', 'uSelB', 'uStepAt'].forEach((k, i) => gl.uniform1i(u(k), i));
  gl.uniform1i(u('uPlay'), grow && t < grow.age ? 1 : 0);
  gl.uniform1i(u('uLod'), view ? 1 : 0);
  gl.uniform1i(u('uCull'), F ? 1 : 0);
  gl.uniform1f(u('uGrow'), t);
  gl.uniform1f(u('uTimeMax'), grow ? grow.timeMax : 1);
  gl.uniform1f(u('uAge'), grow ? grow.age : 1);
  gl.uniform1f(u('uPx'), pxPerRad || 1);
  gl.uniform3fv(u('uEye'), view ? view.eye : [0, 0, 0]);
  if (F) {
    gl.uniform3fv(u('uFo'), F.o);
    gl.uniform3fv(u('uFf'), F.f);
    gl.uniform3fv(u('uFr'), F.rt);
    gl.uniform3fv(u('uFu'), F.up);
    gl.uniform4f(u('uFc'), F.cV, F.sV, F.cH, F.sH);
  }
  const spans = TubeSpans, pad = (list: number[]) => [...list, ...new Array<number>(16 - list.length).fill(0)];
  gl.uniform1fv(u('uClassHi'), pad(spans.map(c => Math.min(c.hi, 1e9))));
  gl.uniform1iv(u('uClassSides'), pad(spans.map(c => c.sides)));
  gl.uniform1i(u('uClassCount'), spans.length);
  gl.uniform2i(u('uOver'), TubeOverSides, TubeOverClass);
  gl.uniform3i(u('uSteps'), TubeSteps[0], TubeSteps[1], TubeSteps[2]);
  gl.uniform1f(u('uThinPx'), TubeThinPx);
  gl.uniform1f(u('uWindPush'), scene.windPush);
  gl.uniform1f(u('uCapPx'), TubeCapPx);
  gl.bindFramebuffer(gl.FRAMEBUFFER, slot.selFbo);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  gl.viewport(0, 0, TubeTexW, Math.max(1, Math.ceil(ts.tubeCount / TubeTexW)));
  gl.disable(gl.DEPTH_TEST);
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  units.forEach((_, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, null);
  });
  gl.activeTexture(gl.TEXTURE0);
}

/**
 * The tube points' values at growth time t and crop weight cropW (FsTubeBake), when
 * either has changed: every frame of growth playback, not while the plant stands still.
 */
export function BakeTubes(tg: TubeGl, t: number, cropW: number) {
  const gl = scene.gl;
  const bk = tg.bake, ts = tg.set, grow = ts.growth, play = !!grow && t < grow.age;
  const key = (play ? t : 'now') + ',' + (tg.loadTex ? cropW : 0);
  if (bk.key === key) return;
  bk.key = key;
  bk.t = t;
  bk.cropW = cropW;
  if (!bk.fbo) {
    // (no float targets: made here)
    const { a, b } = RestPoints(tg, t, cropW);
    gl.bindTexture(gl.TEXTURE_2D, bk.a);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TubeTexW, bk.rows, gl.RGBA, gl.FLOAT, a);
    gl.bindTexture(gl.TEXTURE_2D, bk.b);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TubeTexW, bk.rows, gl.RG, gl.FLOAT, b);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return;
  }
  // (the bake's program: made with the float targets a bake needs)
  const prog = scene.progTubeBake as WebGLProgram, u = (k: string) => Loc(prog, k);
  gl.useProgram(prog);
  const units = [tg.ptsTex, tg.loadTex, tg.growPtsTex, tg.aoTex, bk.endTex];
  units.forEach((x, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, x);
  });
  ['uPts', 'uLoad', 'uGrowPts', 'uAoK', 'uEnd'].forEach((k, i) => gl.uniform1i(u(k), i));
  gl.uniform1i(u('uHasLoad'), tg.loadTex ? 1 : 0);
  gl.uniform1i(u('uHasAoK'), tg.aoTex ? 1 : 0);
  gl.uniform1i(u('uPlay'), play ? 1 : 0);
  gl.uniform3fv(u('uPosMin'), ts.positionMin);
  gl.uniform3fv(u('uPosRange'), ts.positionRange);
  gl.uniform1f(u('uRadiusMax'), ts.radiusMax);
  gl.uniform1f(u('uGrowRadiusMax'), grow ? grow.radiusMax : 0);
  gl.uniform1f(u('uTimeMax'), grow ? grow.timeMax : 1);
  gl.uniform1f(u('uAge'), grow ? grow.age : 1);
  gl.uniform1f(u('uLoadMax'), ts.loadOffsetMax || 0);
  gl.uniform1f(u('uCrop'), cropW);
  gl.uniform1f(u('uGrow'), t);
  gl.bindFramebuffer(gl.FRAMEBUFFER, bk.fbo);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.viewport(0, 0, TubeTexW, bk.rows);
  gl.disable(gl.DEPTH_TEST);
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  units.forEach((_, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, null);
  });
  gl.activeTexture(gl.TEXTURE0);
}

/** What Bend leaves: v rotated by a quaternion (Rot). */
let RX = 0, RY = 0, RZ = 0;
function Rot(x: number, y: number, z: number, w: number, vx: number, vy: number, vz: number) {
  const cx = y * vz - z * vy + w * vx, cy = z * vx - x * vz + w * vy, cz = x * vy - y * vx + w * vz;
  RX = vx + 2 * (y * cz - z * cy);
  RY = vy + 2 * (z * cx - x * cz);
  RZ = vz + 2 * (x * cy - y * cx);
}
/**
 * The wind bending the tubes (docs/tubes.md of Verdant), as skinning: each tube walked from
 * its base, each segment turned by the tube's factor (factor) times its turn's change about
 * the axis across it and the wind (times the sine between them: a segment along the wind
 * is pushed along its length, not bent); a held point (free 0) stands where it is and its
 * tube bends from there. A tube not held is carried by its parent's point it is borne at
 * (by; -1: none), bent first: the tubes in their order, a parent before what it bears.
 * Into each point's place (a: and its radius, of rest's fourth if stride 4), rotation (r),
 * and move of what it carries (t: R x + t) from rest, its places stride apart.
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
        const ey0 = sy + 1e-12, sl = Math.sqrt(sx * sx + ey0 * ey0 + sz * sz) || 1, nx = sx / sl, ny = ey0 / sl, nz = sz / sl;
        const ax = ny * dz - nz * dy, ay = nz * dx - nx * dz, az = nx * dy - ny * dx, l = Math.sqrt(ax * ax + ay * ay + az * az);
        const turn1 = windP[q * 4];
        if (l > 1e-6) {
          const h = 0.5 * b * (turn1 - turn) * l, sn = Math.sin(h) / l, ex = ax * sn, ey = ay * sn, ez = az * sn, ew = Math.cos(h);
          const x = ew * rx + rw * ex + ey * rz - ez * ry, y = ew * ry + rw * ey + ez * rx - ex * rz;
          const z = ew * rz + rw * ez + ex * ry - ey * rx, w = ew * rw - ex * rx - ey * ry - ez * rz, m = Math.sqrt(x * x + y * y + z * z + w * w);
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
 * the set as it is.
 */
function WindReach(tFirst: Uint32Array, tCount: Uint16Array, by: Int32Array, pts: Float32Array, windT: Float32Array, windP: Float32Array) {
  const nt = tFirst.length, np = pts.length / 3, out = new Float32Array(nt);
  const a = new Float32Array(np * 4), r = new Float32Array(np * 4), t = new Float32Array(np * 4);
  Bend(tFirst, tCount, by, pts, 3, windP, i => WindFactorMax - WindSwing + WindSwing / (1 + (windT[i * 4] / WindSwingHz) ** 2), a, r, t);
  for (let i = 0; i < nt; i++) for (let q = tFirst[i]; q < tFirst[i] + tCount[i]; q++) {
    out[i] = Math.max(out[i], Math.hypot(a[q * 4] - pts[q * 3], a[q * 4 + 1] - pts[q * 3 + 1], a[q * 4 + 2] - pts[q * 3 + 2]));
  }
  return out;
}

/**
 * The points at growth time t under the crop's weight cropW, as BakeTubes bakes them (the
 * set of that time, output's tubesAt): each one's place and radius (a), and its AO (b).
 */
function RestPoints(tg: TubeGl, t: number, cropW: number) {
  const ts = tg.set, grow = ts.growth, play = !!grow && t < grow.age;
  const at = play ? tubesAt(ts, t) : ts, n = ts.pointCount, pv = new DataView(at.points.buffer, at.points.byteOffset);
  const a = new Float32Array(tg.bake.rows * TubeTexW * 4), b = new Float32Array(tg.bake.rows * TubeTexW * 2);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      a[i * 4 + k] = ts.positionMin[k] + pv.getUint16(i * 16 + k * 2, true) / 65535 * ts.positionRange[k]
        + (ts.loadOffset ? Math.max(-1, ts.loadOffset[i * 3 + k] / 32767) * (ts.loadOffsetMax || 0) * cropW : 0);
    }
    a[i * 4 + 3] = pv.getUint16(i * 16 + 8, true) / 65535 * at.radiusMax;
    b[i * 2] = at.points[i * 16 + 10] / 255;
  }
  return { a, b };
}

/**
 * The wind bending the tubes at time t (seconds) for a wind of speed mps (Bend, on the CPU:
 * a walk down the plant, where the GPU would walk each point's tube from its base), when
 * either or the bake has changed, into the next of its sets; then the result bound for
 * the frame's draws (WindUnitA, WindUnitR, WindUnitT). No rig: the points as baked.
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
      if (w.restKey !== tg.bake.key) {
        w.rest = RestPoints(tg, tg.bake.t, tg.bake.cropW).a;
        w.restKey = tg.bake.key;
      }
      // the factor a tube: the pressure times a steady push that gusts, and its swing
      const tau = 2 * Math.PI, gust = Math.sin(tau * 0.11 * t) + 0.5 * Math.sin(tau * 0.27 * t + 1.3), steady = WindMean * (1 + WindGust * gust);
      const wt = w.windT;
      Bend(w.first, w.count, w.by, w.rest as Float32Array, 4, w.windP, i => {
        const f = wt[i * 4] / WindSwingHz;
        return push * (steady + WindSwing / (1 + f * f) * Math.sin(tau * wt[i * 4] * t + wt[i * 4 + 1]));
      }, w.a, w.r, w.t);
      w.cur = (w.cur + 1) % w.sets.length;
      const ws = w.sets[w.cur], rows = tg.bake.rows;
      for (const [x, data] of [[ws.a, w.a], [ws.r, w.r], [ws.t, w.t]] as const) {
        gl.bindTexture(gl.TEXTURE_2D, x);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TubeTexW, rows, gl.RGBA, gl.FLOAT, data);
      }
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }
  BindWind(tg, true);
}

/** The tubes' points for the draws (WindUnitA, WindUnitR, WindUnitT): bent by the wind (WindTubes), or at rest. */
export function BindWind(tg: TubeGl | null, bent: boolean) {
  const gl = scene.gl, w = tg && bent && tg.wind ? tg.wind.sets[tg.wind.cur] : null;
  const bound: [number, WebGLTexture | null][] = [
    [WindUnitA, tg ? (w ? w.a : tg.bake.a) : null], [WindUnitR, tg ? (w ? w.r : tg.still) : null], [WindUnitT, tg ? (w ? w.t : tg.zero) : null]];
  for (const [unit, x] of bound) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, x);
  }
  gl.activeTexture(gl.TEXTURE0);
}

export function DeleteTubes(t: TubeGl | null | undefined) {
  const gl = scene.gl;
  if (!t) return;
  t.texs.forEach(x => gl.deleteTexture(x));
  t.bufs.forEach(b => gl.deleteBuffer(b));
  t.vaos.forEach(v => gl.deleteVertexArray(v));
  t.fbos.forEach(f => gl.deleteFramebuffer(f));
}

/**
 * A tube's growing tip at time t (TubeGrowth), from its records (each tube's points'
 * formed times and places decoded once, kept on the TubeSet).
 */
export function TubePath(ts: TubeSet, ti: number): TubePathRec {
  // (the decoded paths, kept on the TubeSet: not a field of Verdant's)
  const own = ts as TubeSet & { _paths?: Map<number, TubePathRec> };
  const C = own._paths || (own._paths = new Map<number, TubePathRec>());
  let c = C.get(ti);
  if (c) return c;
  const tv = new DataView(ts.tubes.buffer, ts.tubes.byteOffset), pv = new DataView(ts.points.buffer, ts.points.byteOffset);
  const g = ts.growth, gt = g && new DataView(g.tubes.buffer, g.tubes.byteOffset), gp = g && new DataView(g.points.buffer, g.points.byteOffset);
  const first = tv.getUint32(ti * 16, true), cnt = gt ? gt.getUint16(ti * 4, true) : tv.getUint16(ti * 16 + 4, true);
  c = { f: new Float64Array(cnt), p: new Float64Array(cnt * 3) };
  for (let i = 0; i < cnt; i++) {
    // (no growth stream: all formed)
    c.f[i] = g && gp ? gp.getUint16((first + i) * 16, true) / 65535 * g.timeMax : 0;
    for (let k = 0; k < 3; k++) c.p[i * 3 + k] = ts.positionMin[k] + pv.getUint16((first + i) * 16 + k * 2, true) / 65535 * ts.positionRange[k];
  }
  C.set(ti, c);
  return c;
}
/** (out: x, y, z) */
export function TubeTip(ts: TubeSet, ti: number, t: number, out: number[] = [0, 0, 0]) {
  const { f, p } = TubePath(ts, ti), n = f.length;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (f[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  const g = lo + 1 >= n || f[lo] > t ? 0 : f[lo + 1] > f[lo] ? Clamp((t - f[lo]) / (f[lo + 1] - f[lo]), 0, 1) : 1, next = Math.min(lo + 1, n - 1);
  for (let k = 0; k < 3; k++) out[k] = p[lo * 3 + k] + (p[next * 3 + k] - p[lo * 3 + k]) * g;
  return out;
}
