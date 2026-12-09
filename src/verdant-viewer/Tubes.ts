import type { TubeSet } from './package/Verdant';
import { YEARS_NEVER } from './package/output';
import { Clamp, Deg2Rad, V3, type Vec3 } from './Math';
import { scene } from './Scene';
import { RibFadeReach, TubeTexW } from './Shaders';

/**
 * The plant's wood on the GPU: a TubeSet's records as textures (VsTube), the
 * segments and tips to draw as instances at the side count each tube's size
 * on screen asks for (TubeLod), what can't be on screen left out
 * (CullFrustum), and the tube points' values baked a growth time (BakeTubes).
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

/** A draw of a TubeGl: the segments (of `step` points) or tips of the tubes at one side count, its instances filled by TubeLod. */
export interface TubeDraw {
  vao: WebGLVertexArrayObject;
  /** The instances' buffer: a piece's (point, tube) or (tube, 0). */
  ib: WebGLBuffer;
  /** The side count (TubeRibbon: a ribbon). */
  sides: number;
  /** 1: tips; 0: segments. */
  tip: number;
  /** The points a segment spans (of TubeSteps). */
  step: number;
  /** A tip at 3 or 4 sides: a cone (0 for segments). */
  cone: boolean | 0;
  rings: number;
  /** Its grid's indices. */
  count: number;
  instances: number;
  /** Each instance's forming time, in order. */
  formed: Float32Array;
}

/** Every segment or every tip of a TubeSet in forming order: pairs, and each one's forming time. */
export interface TubePieces {
  list: Uint32Array;
  formed: Float32Array;
}

/** The bake's targets (BakeTubes) and its input. */
export interface TubeBake {
  fbo: WebGLFramebuffer;
  /** Each point's tube's end (the age, or its death if before). */
  endTex: WebGLTexture;
  a: WebGLTexture;
  b: WebGLTexture;
  rows: number;
  /** The growth time and crop weight baked. */
  key: string | null;
}

/** A TubeSet on the GPU (UploadTubes). */
export interface TubeGl {
  /** The point records' two textures, the tube records', then the others made (to delete). */
  texs: WebGLTexture[];
  bufs: WebGLBuffer[];
  vaos: WebGLVertexArrayObject[];
  draws: TubeDraw[];
  set: TubeSet;
  hasLoad: boolean;
  loadTex: WebGLTexture | null;
  aoTex: WebGLTexture | null;
  /** Each point's length along its tube. */
  lenTex: WebGLTexture;
  /** Every segment, every tip, in forming order. */
  all: TubePieces[];
  bake: TubeBake | null;
  /** Each tube's bounding sphere (centre, radius). */
  tBound: Float32Array;
  /** Each tube's first point and its points' count. */
  tFirst: Uint32Array;
  tCount: Uint16Array;
  /** The most sides each tube may have. */
  tMaxS: Uint8Array;
  /** Each tube's radius (m). */
  tR: Float32Array;
  /** How far each tube's points lie from segments spanning TubeSteps[1..] of them, at most (m). */
  tDev: Float32Array;
  /** Each point's place. */
  pts: Float32Array;
  /** Each tube's side count picked (0: in no draw), whether its tip is drawn, the points its segments span. */
  tS: Uint8Array;
  tTip: Uint8Array;
  tStep: Uint8Array;
  /** The view and the pixels per radian they were picked for. */
  view: View | null;
  pxAt: number;
}

/** A tube's points decoded (TubePath): formed times, places, wind sway and phase. */
export interface TubePathRec {
  f: Float64Array;
  p: Float64Array;
  w: Float64Array;
}

/**
 * A TubeSet on the GPU (VsTube): its records as integer textures, and per side count
 * (the wood mesh's: 12 sides on the trunk, 8 on its branches, 6 beyond) the segments
 * and tips to draw as instances.
 */
export function UploadTubes(ts: TubeSet | null | undefined): TubeGl | null {
  const gl = scene.gl;
  if (!ts || !ts.tubeCount) return null;
  const W = TubeTexW;
  const tex = (internal: number, format: number, type: number, data: Uint32Array | Int16Array | Float32Array, comps: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, W, data.length / comps / W, 0, format, type, data);
    return t;
  };
  const rows = (n: number) => Math.max(1, Math.ceil(n / W));
  const np = ts.pointCount, pr = rows(np), src = new DataView(ts.points.buffer, ts.points.byteOffset);
  const p0 = new Uint32Array(pr * W * 4), p1 = new Uint32Array(pr * W * 4);
  for (let i = 0; i < np; i++) {
    for (let k = 0; k < 4; k++) p0[i * 4 + k] = src.getUint32(i * 28 + k * 4, true);
    for (let k = 0; k < 3; k++) p1[i * 4 + k] = src.getUint32(i * 28 + 16 + k * 4, true);
  }
  const nt = ts.tubeCount, tr = rows(nt), tv = new DataView(ts.tubes.buffer, ts.tubes.byteOffset);
  // a ribbed tube's points near a branch's base: the branch (its tube + 1; the thickest in
  // reach), in the point record's spare word, for the ribs' fading round it (TubeSet.crossSection)
  if (ts.crossSection && ts.crossSection.ribCount > 0) {
    const at = (i: number) => [0, 1, 2].map((k) => ts.positionMin[k] + src.getUint16(i * 28 + k * 2, true) / 65535 * ts.positionRange[k]);
    const baseRadius = (tube: number) => src.getUint16(tv.getUint32(tube * 16, true) * 28 + 10, true) / 65535 * ts.radiusMax;
    const thickest = new Float32Array(np);
    for (let tube = 0; tube < nt; tube++) {
      const parent = tv.getUint32(tube * 16 + 6, true), flags = tv.getUint8(tube * 16 + 15);
      if (parent === 0xffffffff || (flags & 16) || !(tv.getUint8(parent * 16 + 15) & 32)) continue;
      const pFirst = tv.getUint32(parent * 16, true), pCount = tv.getUint16(parent * 16 + 4, true);
      const junction = at(pFirst + tv.getUint16(tube * 16 + 10, true));
      const radius = baseRadius(tube), reach = RibFadeReach * radius;
      for (let i = pFirst; i < pFirst + pCount; i++) {
        const p = at(i);
        if (Math.hypot(p[0] - junction[0], p[1] - junction[1], p[2] - junction[2]) > reach || radius <= thickest[i]) continue;
        thickest[i] = radius;
        p1[i * 4 + 3] = tube + 1;
      }
    }
  }
  const tb = new Uint32Array(tr * W * 4);
  for (let i = 0; i < nt * 4; i++) tb[i] = tv.getUint32(i * 4, true);
  const texs = [tex(gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, p0, 4), tex(gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, p1, 4),
    tex(gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT, tb, 4)];
  // (on fixed units, 3 and 4, null when absent: samplers of different types on one unit
  // fail every draw)
  let loadTex: WebGLTexture | null = null, aoTex: WebGLTexture | null = null;
  if (ts.loadOffset) {
    const lo = new Int16Array(pr * W * 3);
    lo.set(ts.loadOffset);
    loadTex = tex(gl.RGB16I, gl.RGB_INTEGER, gl.SHORT, lo, 3);
    texs.push(loadTex);
  }
  if (ts.aoKeys) {
    const av = new DataView(ts.aoKeys.buffer, ts.aoKeys.byteOffset), a = new Uint32Array(pr * W);
    for (let i = 0; i < np; i++) a[i] = av.getUint32(i * 4, true);
    aoTex = tex(gl.R32UI, gl.RED_INTEGER, gl.UNSIGNED_INT, a, 1);
    texs.push(aoTex);
  }
  // Every segment and tip, in the order its pieces form (a segment by its first point,
  // a tip by its tube's first), so in any subset the pieces formed by a growth time are
  // a prefix: drawn alone (growth playback: the rest would only be hidden by the
  // vertex shader). Each tube's side count at most its order's (the wood mesh's: 12 on
  // the trunk, 8 on its branches, 6 beyond) and fewer as it gets smaller on screen
  // (TubeLod): a whole tube at one count, so its rings always meet.
  const formedAt = (i: number) => src.getUint16(i * 28 + 8, true) / 65535 * ts.timeMax;
  // (a set without a cross section: no ribs, no buttresses, and no pad, as its absent fields gave)
  const cs = ts.crossSection || { ribCount: 0, buttressCount: 0, padRadius: 0, padWidth: 0, padThickness: 0 };
  const padSides = cs.padRadius > 0 && cs.padWidth > 2 * cs.padThickness ? PadSides : 0;   // (a flat pad's faces and rim want more sides than a round stem of its order)
  const segs: number[] = [], tips: number[] = [];
  const tFirst = new Uint32Array(nt), tCount = new Uint16Array(nt), tMaxS = new Uint8Array(nt), tR = new Float32Array(nt);
  for (let i = 0; i < nt; i++) {
    const first = tv.getUint32(i * 16, true), count = tv.getUint16(i * 16 + 4, true), order = ts.tubes[i * 16 + 14];
    tFirst[i] = first;
    tCount[i] = count;
    tMaxS[i] = order === 0 ? 12 : order === 1 ? 8 : 6;
    // (a profiled tube: enough sides for its ribs or buttresses)
    if (ts.tubes[i * 16 + 15] & 32) {
      const want = Math.max(tMaxS[i], cs.ribCount ? Math.min(48, Math.max(16, cs.ribCount * 4)) : 0, order === 0 ? cs.buttressCount * 6 : 0, padSides);
      tMaxS[i] = TubeSides.find(S => S >= want) || 48;
    }
    tR[i] = src.getUint16(first * 28 + 10, true) / 65535 * ts.radiusMax;   // (its base's largest radius key)
    if (padSides && ts.tubes[i * 16 + 15] & 32) {
      // (a pad is narrow at its joint: its widest point's half width)
      let widest = 0;
      for (let k = 0; k < count; k++) widest = Math.max(widest, src.getUint16((first + k) * 28 + 10, true));
      tR[i] = Math.min(widest / 65535 * ts.radiusMax, cs.padRadius) * cs.padWidth;
    }
    for (let j = 0; j + 1 < count; j++) segs.push(first + j, i);
    if (((ts.tubes[i * 16 + 15] >> 2) & 3) === 2) tips.push(i, 0);
  }
  const sortByFormed = (list: number[], tip: number): TubePieces => {
    const n2 = list.length / 2, ord = new Uint32Array(n2), f = new Float64Array(n2);
    for (let q = 0; q < n2; q++) {
      ord[q] = q;
      f[q] = formedAt(tip ? tFirst[list[q * 2]] : list[q * 2]);
    }
    ord.sort((a, b) => f[a] - f[b]);
    const sorted = new Uint32Array(list.length), formed = new Float32Array(n2);
    ord.forEach((q, k) => {
      sorted[k * 2] = list[q * 2];
      sorted[k * 2 + 1] = list[q * 2 + 1];
      formed[k] = f[q];
    });
    return { list: sorted, formed };
  };
  const all = [sortByFormed(segs, 0), sortByFormed(tips, 1)];
  const bufs: WebGLBuffer[] = [], vaos: WebGLVertexArrayObject[] = [], draws: TubeDraw[] = [];
  const grid = (S: number, rings: number) => {   // quads between consecutive rings of S + 1 vertices (a ribbon: of its two)
    if (S === TubeRibbon) return new Uint16Array([0, 1, 3, 0, 3, 2]);
    const idx: number[] = [];
    for (let r = 0; r + 1 < rings; r++) for (let j = 0; j < S; j++) {
      const a = r * (S + 1) + j, b = a + 1, c2 = a + S + 1, d = c2 + 1;
      idx.push(a, b, d, a, d, c2);
    }
    return new Uint16Array(idx);
  };
  // a draw per side count, kind and step, its instances filled by TubeLod
  for (const S of [TubeRibbon, ...TubeSides]) for (const [tip, step] of [[1, 1], ...TubeSteps.map(st => [0, st])]) {
    if (tip && S === TubeRibbon) continue;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    vaos.push(vao);
    const ib = gl.createBuffer()!;
    bufs.push(ib);
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, 0);
    gl.vertexAttribDivisor(0, 1);
    // (a tip a dome of three rings; at 3 or 4 sides, a cone: its first and last)
    const cone = tip && S <= 4;
    const rings = tip ? (cone ? 2 : 4) : (S >= TubeCurveSides && step === 1 ? TubeCurveRings : 2);
    const idx = grid(S, rings), eb = gl.createBuffer()!;
    bufs.push(eb);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    draws.push({ vao, ib, sides: S, tip, step, cone, rings, count: idx.length, instances: 0, formed: new Float32Array(0) });
  }
  gl.bindVertexArray(null);
  // each tube's points, for its distance from the eye
  const pts = new Float32Array(np * 3);
  for (let i = 0; i < np; i++) for (let k = 0; k < 3; k++) pts[i * 3 + k] = ts.positionMin[k] + src.getUint16(i * 28 + k * 2, true) / 65535 * ts.positionRange[k];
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
  const lenTex = tex(gl.R32F, gl.RED, gl.FLOAT, along, 1);
  texs.push(lenTex);
  // the bake's targets (BakeTubes), and its input: each point's tube's end (the age, or
  // its death if before). Without float targets (EXT_color_buffer_float) the vertices
  // work every value out
  let bake: TubeBake | null = null;
  if (gl.getExtension('EXT_color_buffer_float')) {
    const end = new Float32Array(pr * W);
    for (let i = 0; i < nt; i++) {
      const dc = tv.getUint16(i * 16 + 12, true), e = Math.min(ts.age, dc === 0xffff ? YEARS_NEVER : dc / 65534 * ts.age);
      end.fill(e, tFirst[i], tFirst[i] + tCount[i]);
    }
    const ft = (internal: number, format: number, data: Float32Array | null) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, W, pr, 0, format, gl.FLOAT, data);
      texs.push(t);
      return t;
    };
    const endTex = ft(gl.R32F, gl.RED, end), a = ft(gl.RGBA32F, gl.RGBA, null), b = ft(gl.RG32F, gl.RG, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, b, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) bake = { fbo, endTex, a, b, rows: pr, key: null };
    else gl.deleteFramebuffer(fbo);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  // each tube's bounding sphere (centre, radius): its points', its base's radius, and
  // as far as the crop's move and the wind take it
  const tBound = new Float32Array(nt * 4), give = (ts.loadOffsetMax || 0) + ts.swayMax * 0.4 + 0.05;
  for (let i = 0; i < nt; i++) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let q = tFirst[i]; q < tFirst[i] + tCount[i]; q++) for (let k = 0; k < 3; k++) {
      const v = pts[q * 3 + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
    for (let k = 0; k < 3; k++) tBound[i * 4 + k] = (lo[k] + hi[k]) / 2;
    tBound[i * 4 + 3] = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + tR[i] + give;
  }
  const tg: TubeGl = {
    texs, bufs, vaos, draws, set: ts, hasLoad: !!ts.loadOffset, loadTex, aoTex, lenTex, all, bake, tBound, tFirst, tCount, tMaxS, tR, tDev, pts,
    tS: new Uint8Array(nt), tTip: new Uint8Array(nt), tStep: new Uint8Array(nt), view: null, pxAt: 0,
  };
  TubeLod(tg, null, 0);
  return tg;
}

/**
 * Pixels per radian for picking levels of detail, in CSS pixels: a high-DPI screen picks the
 * same levels as a standard one, since twice the detail can't be seen at that density.
 */
export const LodPxPerRad = (canvas: HTMLCanvasElement) => (canvas.clientHeight || canvas.height) / (2 * Math.tan(Deg2Rad(46) / 2));

/**
 * Culling: what can't be on screen is left out when the levels of detail are picked
 * (TubeLod, the instance sorts), for the view then, widened so it still holds everything
 * visible until the next pick: its apex pulled back so an eye moved CullMove of its
 * distance sees nothing new near it, its angles widened by CullTurn (radians) for a turn
 * (an orbit's turn moves the eye as much). Picked again from VIEW_REPICK of a move (the
 * eye, the target, the aspect: ViewMoved). Tubes are picked at once; the instance sorts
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
export const TubeSides = [3, 4, 6, 8, 12, 16, 24, 32, 48];
export const TubeErrPx = 1;
/**
 * A tube drawn with this many sides or more (large on screen) curves between its points
 * and fillets into its parent smoothly: its segments of TubeCurveRings rings, not two.
 */
export const TubeCurveSides = 8;
export const TubeCurveRings = 4;
export const PadSides = 16;
/**
 * And the points a segment may span: as many as leave the points it passes within
 * TubeBendPx of it on screen (a straight twig is one piece, a curling one many), where
 * its segments are straight (under TubeCurveSides).
 */
export const TubeSteps = [1, 2, 4, 8, 16, 32];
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
 * Each tube's side count for the eye (null: the most each may have), and each draw's
 * instances: the segments and tips of the tubes at its count, in forming order. Again
 * when the eye has moved some way (oak, 280 000 segments: about 15 ms).
 */
export function TubeLod(tg: TubeGl, view: View | null, pxPerRad: number) {
  const gl = scene.gl;
  const nt = tg.tS.length, P = tg.pts, eye = view && view.eye, F = view && CullFrustum(view), B = tg.tBound;
  for (let i = 0; i < nt; i++) {
    let S = tg.tMaxS[i];
    // (out of view: in no draw)
    if (F && !InFrustum(F, B[i * 4], B[i * 4 + 1], B[i * 4 + 2], B[i * 4 + 3])) {
      tg.tS[i] = 0;
      continue;
    }
    if (eye) {
      // (its nearest point: the base, the tip or the middle)
      let d = Infinity;
      for (let e = 0; e < 3; e++) {
        const q = e === 0 ? tg.tFirst[i] : e === 1 ? tg.tFirst[i] + tg.tCount[i] - 1 : tg.tFirst[i] + (tg.tCount[i] >> 1);
        const dx = P[q * 3] - eye[0], dy = P[q * 3 + 1] - eye[1], dz = P[q * 3 + 2] - eye[2], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < d) d = d2;
      }
      d = Math.sqrt(d);
      const rPx = tg.tR[i] / Math.max(0.05, d) * pxPerRad;
      // (which of the thin ones: by the tube's number, so the same ones as the eye moves)
      if (rPx < TubeThinPx && ((Math.imul(i + 1, 0x9e3779b1) >>> 0) / 4294967296) * TubeThinPx > rPx) {
        tg.tS[i] = 0;
        continue;
      }
      let k = 0;
      while (k < TubeSides.length - 1 && rPx > TubeMaxPx[k]) k++;
      S = Math.min(S, TubeSides[k]);
      let st = 0;
      if (S < TubeCurveSides) {
        const bend = TubeBendPx * Math.max(0.05, d) / pxPerRad, NL = TubeSteps.length - 1;
        for (let l = NL; l > 0; l--) if (tg.tDev[i * NL + l - 1] <= bend) { st = l; break; }
      }
      tg.tStep[i] = TubeSteps[st];
      tg.tTip[i] = rPx < TubeCapPx ? 0 : 1;
      if (!tg.tTip[i]) S = TubeRibbon;
    } else {
      tg.tStep[i] = 1;
      tg.tTip[i] = 1;
    }
    tg.tS[i] = S;
  }
  // (each piece to its draw in one pass a kind, counted then filled: in forming order)
  const D = tg.draws, slot = new Map(D.map((d, i) => [d.sides * 100 + d.tip * 50 + d.step, i]));
  // (each tube's draw, a kind: -1 not drawn)
  const tk = [new Int16Array(nt), new Int16Array(nt)];
  for (let i = 0; i < nt; i++) {
    const S = tg.tS[i];
    // (every side count a tube can have has its draws)
    tk[0][i] = S ? slot.get(S * 100 + tg.tStep[i])! : -1;
    tk[1][i] = S && tg.tTip[i] ? slot.get(S * 100 + 51)! : -1;
  }
  for (const tip of [0, 1]) {
    const src = tg.all[tip], L2 = src.list, n2 = src.formed.length, at = new Int16Array(n2), cnt = new Uint32Array(D.length);
    const T = tk[tip], St = tg.tStep, Fi = tg.tFirst;
    for (let q = 0; q < n2; q++) {
      const tube = L2[q * 2 + 1 - tip];
      let k = T[tube];
      if (k >= 0 && !tip && St[tube] > 1 && (L2[q * 2] - Fi[tube]) % St[tube]) k = -1;
      at[q] = k;
      if (k >= 0) cnt[k]++;
    }
    const lists = D.map((d, i) => (d.tip === tip ? new Uint32Array(cnt[i] * 2) : null));
    const formed = D.map((d, i) => (d.tip === tip ? new Float32Array(cnt[i]) : null));
    const m = new Uint32Array(D.length);
    for (let q = 0; q < n2; q++) {
      const k = at[q];
      if (k < 0) continue;
      const w = m[k]++;
      // (a piece's draw is of its kind: its list is there)
      const list = lists[k]!;
      list[w * 2] = src.list[q * 2];
      list[w * 2 + 1] = src.list[q * 2 + 1];
      formed[k]![w] = src.formed[q];
    }
    D.forEach((d, i) => {
      if (d.tip !== tip) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, d.ib);
      gl.bufferData(gl.ARRAY_BUFFER, lists[i], gl.DYNAMIC_DRAW);
      d.instances = cnt[i];
      d.formed = formed[i]!;
    });
  }
  tg.view = view;
  tg.pxAt = pxPerRad;
}

/**
 * The tube points' values at growth time t and crop weight cropW (FsTubeBake), when
 * either has changed: every frame of growth playback, not while the plant stands still.
 */
export function BakeTubes(tg: TubeGl, t: number, cropW: number) {
  const gl = scene.gl;
  const bk = tg.bake;
  if (!bk) return;
  const key = t + ',' + cropW;
  if (bk.key === key) return;
  bk.key = key;
  // (the bake's program: made with the float targets a bake needs)
  const ts = tg.set, prog = scene.progTubeBake as WebGLProgram, u = (k: string) => gl.getUniformLocation(prog, k);
  gl.useProgram(prog);
  [tg.texs[0], tg.texs[1], tg.loadTex, tg.aoTex, bk.endTex].forEach((x, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, x);
  });
  gl.uniform1i(u('uPts0'), 0);
  gl.uniform1i(u('uPts1'), 1);
  gl.uniform1i(u('uLoad'), 2);
  gl.uniform1i(u('uAoK'), 3);
  gl.uniform1i(u('uEnd'), 4);
  gl.uniform1i(u('uHasLoad'), tg.hasLoad ? 1 : 0);
  gl.uniform1i(u('uHasAoK'), tg.aoTex ? 1 : 0);
  gl.uniform3fv(u('uPosMin'), ts.positionMin);
  gl.uniform3fv(u('uPosRange'), ts.positionRange);
  gl.uniform1f(u('uTimeMax'), ts.timeMax);
  gl.uniform1f(u('uAge'), ts.age);
  gl.uniform1f(u('uRadiusMax'), ts.radiusMax);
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
  for (let i = 0; i < 5; i++) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  gl.activeTexture(gl.TEXTURE0);
}

export function DeleteTubes(t: TubeGl | null | undefined) {
  const gl = scene.gl;
  if (!t) return;
  t.texs.forEach(x => gl.deleteTexture(x));
  t.bufs.forEach(b => gl.deleteBuffer(b));
  t.vaos.forEach(v => gl.deleteVertexArray(v));
  if (t.bake) gl.deleteFramebuffer(t.bake.fbo);
}

/**
 * A tube's growing tip at time t (TubeSet's rule 3), from its records (each tube's
 * points' formed times, places, wind sway and phase decoded once, kept on the TubeSet).
 */
export function TubePath(ts: TubeSet, ti: number): TubePathRec {
  // (the decoded paths, kept on the TubeSet: not a field of Verdant's)
  const own = ts as TubeSet & { _paths?: Map<number, TubePathRec> };
  const C = own._paths || (own._paths = new Map<number, TubePathRec>());
  let c = C.get(ti);
  if (c) return c;
  const tv = new DataView(ts.tubes.buffer, ts.tubes.byteOffset), pv = new DataView(ts.points.buffer, ts.points.byteOffset);
  const first = tv.getUint32(ti * 16, true), cnt = tv.getUint16(ti * 16 + 4, true);
  c = { f: new Float64Array(cnt), p: new Float64Array(cnt * 3), w: new Float64Array(cnt * 2) };
  for (let i = 0; i < cnt; i++) {
    c.f[i] = pv.getUint16((first + i) * 28 + 8, true) / 65535 * ts.timeMax;
    c.w[i * 2] = pv.getUint8((first + i) * 28 + 24) / 255 * ts.swayMax;
    c.w[i * 2 + 1] = ts.phaseRange[0] + pv.getUint8((first + i) * 28 + 26) / 255 * (ts.phaseRange[1] - ts.phaseRange[0]);
    for (let k = 0; k < 3; k++) c.p[i * 3 + k] = ts.positionMin[k] + pv.getUint16((first + i) * 28 + k * 2, true) / 65535 * ts.positionRange[k];
  }
  C.set(ti, c);
  return c;
}
/** (out: x, y, z, then the wind sway and phase there) */
export function TubeTip(ts: TubeSet, ti: number, t: number, out: number[] = [0, 0, 0, 0, 0]) {
  const { f, p, w } = TubePath(ts, ti), n = f.length;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (f[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  const g = lo + 1 >= n || f[lo] > t ? 0 : f[lo + 1] > f[lo] ? Clamp((t - f[lo]) / (f[lo + 1] - f[lo]), 0, 1) : 1, next = Math.min(lo + 1, n - 1);
  for (let k = 0; k < 3; k++) out[k] = p[lo * 3 + k] + (p[next * 3 + k] - p[lo * 3 + k]) * g;
  for (let k = 0; k < 2; k++) out[3 + k] = w[lo * 2 + k] + (w[next * 2 + k] - w[lo * 2 + k]) * g;
  return out;
}
