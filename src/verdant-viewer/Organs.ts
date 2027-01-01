import type { BladeOrganSet, BladeShape, FrondOrganSet, FrondShape, LinearOrganSet, MeshStream, OrganSet, RecordedOrganSet, VerdantModule } from '@helpsl/verdant';
import { ORGAN_STRIDE } from './host/output';
import { Loc, UploadMesh, type MeshGl } from './Gl';
import { Clamp } from './Math';
import { scene } from './Scene';
import { FrondTexels, OrganTexRow, OrganTexels } from './Shaders';
import { GrowNow } from './Time';

/**
 * The plant's organ sets on the GPU: blades (VsOrgan), fronds (VsFrond), linear
 * sets (VsMain) and the recorded sets the core's module evaluates.
 */

/** A RecordedOrganSet's form as the core's module holds it (its Form* functions, by handle). */
export interface FormHandle {
  /** The set's mesh at the age fraction x. */
  evaluate(x: number): MeshStream | null;
  /** One BladeOrganSet, or null when the organ shader can't draw them. */
  axis(): BladeOrganSet | null;
  /** Rows (ORGAN_STRIDE floats each) of the leaves alive at x. */
  axisPlace(x: number): Float32Array;
  /** FrondOrganSets (one per layout), or null when the frond shader can't draw them. */
  crown(): FrondOrganSet[] | null;
  /** Group g's frond rows at x. */
  crownPlace(g: number, x: number): Float32Array;
  free(): void;
}

/** A recorded set's form, loaded into the page's module (its handle's calls, as FormHandle). */
function FormOf(core: VerdantModule, bytes: Uint8Array): FormHandle | null {
  const handle = core.formLoad(bytes);
  if (!handle) return null;
  return {
    evaluate: (x) => core.formEvaluate(handle, x),
    axis: () => core.formAxis(handle),
    axisPlace: (x) => core.formAxisPlace(handle, x),
    crown: () => { const crown = core.formCrown(handle); return crown ? crown.groups : null; },
    crownPlace: (g, x) => core.formCrownPlace(handle, g, x) ?? new Float32Array(0),
    free: () => core.formFree(handle),
  };
}

/** A BladeOrganSet on the GPU (an entry of scene.organGL). */
export interface OrganGl {
  set: BladeOrganSet;
  /** The organs: one row of OrganTexels texels each, OrganTexRow organs a texture row. */
  tex: WebGLTexture | null;
  vao: WebGLVertexArrayObject | null;
  ebo: WebGLBuffer | null;
  /** Indices (Uint16). */
  count: number;
  /** Organs drawn (instances). */
  n: number;
  /** Leaves on axes (UploadAxisBlades): the form, the age fraction its rows are placed at, the rows. */
  h?: FormHandle;
  x?: number;
  buf?: Float32Array;
}

/** A recorded set's leaves on axes (UploadAxisBlades): a recorded entry's `blades`. */
export interface AxisBladesGl extends OrganGl {
  h: FormHandle;
  x: number;
  buf: Float32Array;
}

/** A FrondOrganSet on the GPU (an entry of scene.frondGL). */
export interface FrondGl {
  set: FrondOrganSet;
  /** Each frond's inputs and draws: a texture row. */
  tex: WebGLTexture | null;
  /** The layout: two texels an entry. */
  lay: WebGLTexture | null;
  entries: number;
  vao: WebGLVertexArrayObject | null;
  ebo: WebGLBuffer | null;
  /** Indices (Uint32); a crown's (UploadCrownFronds): its fronds. */
  count: number;
  /** Fronds drawn (instances). */
  n: number;
  verts: number;
  /** A crown's fronds (UploadCrownFronds): the form, its group, the age fraction its rows are placed at. */
  h?: FormHandle;
  g?: number;
  x?: number;
}

/** A crown's fronds of one layout (UploadCrownFronds): an entry of a recorded entry's `gpu`. */
export interface CrownFrondGl extends FrondGl {
  h: FormHandle;
  g: number;
  x: number;
}

/** A LinearOrganSet on the GPU (an entry of scene.linearGL): its mesh, each vertex's rate at location 9. */
export type LinearGl = MeshGl & { mat: string; years: number };

/** A RecordedOrganSet on the GPU (an entry of scene.recGL). */
export interface RecGl {
  os: RecordedOrganSet;
  /** The set's form, held by the page's module. */
  h: FormHandle;
  /** Its mesh as last evaluated. */
  m: (MeshGl & { mat?: string }) | null;
  /** The age fraction m was evaluated at; when (performance.now()); the milliseconds it took. */
  x: number;
  ms: number;
  at: number;
  /** A crown's fronds drawn by VsFrond (UploadCrownFronds). */
  gpu: CrownFrondGl[] | null;
  /** Leaves on axes drawn by VsOrgan (UploadAxisBlades). */
  blades: AxisBladesGl | null;
}

/**
 * OrganSets (VsOrgan): each set's organs as a float texture, one row of OrganTexels
 * texels an organ, and its grid's triangles
 */
export function UploadOrgans(sets: readonly OrganSet[] | null | undefined): OrganGl[] {
  const gl = scene.gl;
  return (sets || []).filter((os): os is BladeOrganSet => os.kind === 'blade' && !!os.organCount).map((os): OrganGl => {
    const n = os.organCount, W = OrganTexRow * OrganTexels, H = Math.ceil(n / OrganTexRow);
    const data = new Float32Array(W * H * 4);
    data.set(os.organs);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, data);
    const R = os.rows, C = os.cols, G = (R + 1) * C, under = os.blade.thickness > 0;
    const idx = new Uint16Array(R * (C - 1) * 6 * (under ? 2 : 1));
    let k = 0;
    for (let si = 0; si < R; si++) for (let c = 0; c < C - 1; c++) {
      const a = si * C + c, b = a + C;
      idx[k++] = a; idx[k++] = a + 1; idx[k++] = b; idx[k++] = a + 1; idx[k++] = b + 1; idx[k++] = b;
      // (the underside: wound the other way)
      if (under) { idx[k++] = G + a; idx[k++] = G + b; idx[k++] = G + a + 1; idx[k++] = G + b; idx[k++] = G + b + 1; idx[k++] = G + a + 1; }
    }
    const vao = gl.createVertexArray(), ebo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { set: os, tex, vao, ebo, count: idx.length, n };
  });
}

export function DeleteOrgans(list: readonly OrganGl[]) {
  const gl = scene.gl;
  for (const o of list) { gl.deleteTexture(o.tex); gl.deleteBuffer(o.ebo); gl.deleteVertexArray(o.vao); }
}

/**
 * FrondOrganSets (VsFrond): each frond's inputs and draws a texture row; the layout
 * (each blade grid, then the stipe and rachis tubes, then a bipinnate frond's rachillae,
 * one a pinna: type 4) a texture of two texels an entry
 * (type, pinna, side, pinnule; pinnule side, rows, columns, first vertex); the
 * triangles of them all
 */
export function UploadFronds(sets: readonly OrganSet[] | null | undefined): FrondGl[] {
  const gl = scene.gl;
  const texOf = (w: number, h: number, data: Float32Array) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    return t;
  };
  return (sets || []).filter((os): os is FrondOrganSet => os.kind === 'frond' && !!os.organCount).map((os): FrondGl => {
    const n = os.organCount, D = os.drawCount, W = FrondTexels + Math.ceil(D / 4), org = new Float32Array(W * 4 * n);
    for (let i = 0; i < n; i++) {
      org.set(os.organs.subarray(i * 40, i * 40 + 40), i * W * 4);
      org.set(os.draws.subarray(i * D, i * D + D), i * W * 4 + FrondTexels * 4);
    }
    const F = os.frond, under = os.blade.thickness > 0, entries: number[][] = [], idx: number[] = [];
    let v = 0;
    const quads = (v0: number, rows: number, cols: number, flip: boolean) => {
      for (let si = 0; si < rows; si++) for (let c = 0; c < cols - 1; c++) {
        const a = v0 + si * cols + c, b = a + cols;
        if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    };
    for (const bl of os.blades) {
      entries.push([bl.pinna < 0 ? 1 : 0, bl.pinna, bl.side, bl.sub, bl.subSide, bl.rows, bl.cols, v]);
      const G = (bl.rows + 1) * bl.cols;
      quads(v, bl.rows, bl.cols, false);
      if (under) quads(v + G, bl.rows, bl.cols, true);
      v += G * (under ? 2 : 1);
    }
    for (const [type, pts] of [[2, F.stipeEnd > 0 ? F.stipeEnd + 1 : 0], [3, F.segments - F.stipeEnd + 1]]) {
      if (pts < 2) continue;
      entries.push([type, 0, 0, 0, 0, pts - 1, 6, v]);
      quads(v, pts - 1, 6, false);
      v += pts * 6;
    }
    // (the rachillae in the order of each pinna's first pinnule's blade)
    if (F.bipinnate && F.rachillaRadius > 0) for (const bl of os.blades) {
      if (bl.pinna < 0 || bl.sub !== 0 || bl.subSide >= 0) continue;
      entries.push([4, bl.pinna, bl.side, 0, 0, 1, 6, v]);
      quads(v, 1, 6, false);
      v += 12;
    }
    const lay = new Float32Array(entries.length * 8);
    entries.forEach((e, i) => lay.set(e, i * 8));
    const vao = gl.createVertexArray(), ebo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { set: os, tex: texOf(W, n, org), lay: texOf(2, entries.length, lay), entries: entries.length, vao, ebo, count: idx.length, n, verts: v };
  });
}

export function DeleteFronds(list: readonly FrondGl[]) {
  const gl = scene.gl;
  for (const o of list) { gl.deleteTexture(o.tex); gl.deleteTexture(o.lay); gl.deleteBuffer(o.ebo); gl.deleteVertexArray(o.vao); }
}

export function BladeUniforms(prog: WebGLProgram, B: BladeShape) {
  const gl = scene.gl;
  const u = (k: string) => Loc(prog, k);
  gl.uniform1f(u('uPeakPow'), B.peakPow); gl.uniform1f(u('uVFold'), B.vFoldRad); gl.uniform1f(u('uNBias'), B.normalBias);
  gl.uniform1f(u('uSag'), B.sag); gl.uniform1f(u('uApex'), B.apexShape); gl.uniform1f(u('uBase'), B.baseShape); gl.uniform1f(u('uFalcate'), B.falcate);
  gl.uniform1f(u('uLobes'), B.lobes); gl.uniform1f(u('uLobeDepth'), B.lobeDepth); gl.uniform1f(u('uSerr'), B.serration);
  gl.uniform1f(u('uTeeth'), B.teeth); gl.uniform1f(u('uRuffleRad'), B.ruffleRad); gl.uniform1f(u('uBendDeg'), B.bendDeg); gl.uniform1f(u('uVarieg'), B.variegation);
  gl.uniform1f(u('uCoil'), B.coil); gl.uniform1f(u('uGrav'), B.gravity); gl.uniform1f(u('uFloor'), B.floor);
  gl.uniform3fv(u('uVarCol'), B.variegationColor); gl.uniform3fv(u('uGravDir'), B.gravityDir); gl.uniform3fv(u('uUp'), B.up);
  gl.uniform1f(u('uThick'), B.thickness); gl.uniform3fv(u('uAbax'), B.abaxialColor);
  gl.uniform3f(u('uBull'), B.bullate, B.bullaeAlong, B.bullaeAcross);
  const pc = B.petioleColor;
  gl.uniform4f(u('uPetiole'), pc ? pc[0] : 0, pc ? pc[1] : 0, pc ? pc[2] : 0, pc ? 1 : 0);
}

export function FrondUniforms(prog: WebGLProgram, F: FrondShape) {
  const gl = scene.gl;
  const u = (k: string) => Loc(prog, k);
  gl.uniform1i(u('uPairs'), F.pairs); gl.uniform1i(u('uBip'), F.bipinnate ? 1 : 0); gl.uniform1i(u('uSubPairs'), F.subPairs);
  gl.uniform1i(u('uSegs'), F.segments); gl.uniform1i(u('uStipeEnd'), F.stipeEnd);
  gl.uniform1f(u('uPinLen'), F.pinnaLength); gl.uniform1f(u('uPinExp'), F.pinnaExp); gl.uniform1f(u('uPinAng'), F.angleDeg); gl.uniform1f(u('uSweep'), F.apexSweepDeg);
  gl.uniform1f(u('uDroop'), F.droopDeg); gl.uniform1f(u('uCirc'), F.circinateCoil); gl.uniform1f(u('uRachR'), F.rachisRadius); gl.uniform1f(u('uRachTip'), F.rachisTip); gl.uniform1f(u('uRachilR'), F.rachillaRadius);
  gl.uniform1f(u('uAspect'), F.aspect); gl.uniform1f(u('uStipe'), F.stipe); gl.uniform3fv(u('uStipeCol'), F.stipeColor);
}

/** LinearOrganSets (VsMain): the mesh at x = 1, each vertex's rate at location 9 */
export function UploadLinearOrgans(sets: readonly OrganSet[] | null | undefined): LinearGl[] {
  const gl = scene.gl;
  return (sets || []).filter((os): os is LinearOrganSet => os.kind === 'linear').map((os): LinearGl | null => {
    const m = UploadMesh(os.mesh);
    if (!m) return null;
    gl.bindVertexArray(m.vao);
    const b = gl.createBuffer();
    m.vbos.push(b as WebGLBuffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, os.rate, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(9);
    gl.vertexAttribPointer(9, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return Object.assign(m, { mat: os.material || 'leaves', years: os.years });
  }).filter((m): m is LinearGl => Boolean(m));
}

/**
 * RecordedOrganSets (the core's evaluator, on this thread): evaluated into a leaf mesh
 * at the organs' time; again when that time moves: each frame if a set evaluates in
 * under 25 ms, else at most once in four times what it last took (a set evaluated at
 * full age costs less at a younger one); a crown's fronds drawn by VsFrond meanwhile
 * (UploadCrownFronds) only when the next build lands
 */
export function EvalRecorded(e: RecGl, x: number) {
  const gl = scene.gl;
  const t0 = performance.now(), s = e.h.evaluate(x);
  if (e.m) { gl.deleteVertexArray(e.m.vao); e.m.vbos.forEach(v => gl.deleteBuffer(v)); }
  e.m = UploadMesh(s);
  if (e.m) e.m.mat = e.os.material || 'leaves';
  e.x = x; e.at = performance.now(); e.ms = e.at - t0;
}

export const RecX = (os: { years: number }) => Clamp(OrganNow() / Math.max(0.05, os.years), 0.08, 1);

/**
 * (each set's form held by the page's module: e.h)
 * `pageCore`: the core's module loaded on the page (null: it did not load).
 */
export function UploadRecorded(sets: readonly OrganSet[] | null | undefined, pageCore: VerdantModule | null): RecGl[] {
  return (sets || []).filter((os): os is RecordedOrganSet => os.kind === 'recorded').map((os): RecGl | null => {
    const h = pageCore && FormOf(pageCore, os.form);
    if (!h) { console.warn('a recorded organ set the page\'s module does not read'); return null; }
    const e: RecGl = { os, h, m: null, x: -1, ms: 0, at: 0, gpu: null, blades: null };
    try { e.blades = UploadAxisBlades(h); } catch (err) { console.warn(err); }
    if (e.blades) return e;
    EvalRecorded(e, RecX(os));
    if (e.ms >= 25) try { e.gpu = UploadCrownFronds(h); } catch (err) { console.warn(err); }
    return e;
  }).filter((e): e is RecGl => Boolean(e));
}

export function DeleteRecorded(list: readonly RecGl[]) {
  const gl = scene.gl;
  for (const e of list) {
    if (e.m) { gl.deleteVertexArray(e.m.vao); e.m.vbos.forEach(v => gl.deleteBuffer(v)); }
    if (e.gpu) DeleteFronds(e.gpu);
    if (e.blades) DeleteOrgans([e.blades]);
    e.h.free();
  }
}

/**
 * A crown's fronds too slow to evaluate each frame (a palm's): drawn by VsFrond, as
 * FrondOrganSets whose rows' places (its base, direction, side, sway and light, round the
 * trunk tip at x) are rewritten when x moves. Fronds of one layout share a draw. (Each
 * frond lit at its base, not pinna by pinna: the CPU mesh, exact, is drawn at the time it
 * was evaluated at.) Null for a set this can't draw: not fronds, or ones that wilt, furl,
 * sheathe or fall.
 */
export function UploadCrownFronds(h: FormHandle): CrownFrondGl[] | null {
  const sets = h.crown();
  if (!sets) return null;
  return sets.map((set, g) => {
    // (as Viewer.js: a set with no fronds has no upload, and this throws)
    const u = UploadFronds([set])[0] as CrownFrondGl;
    u.h = h; u.g = g; u.count = set.organCount; u.x = -1;
    return u;
  });
}

/**
 * Leaves on axes (a recorded blade set whose laminae VsOrgan draws): drawn by it at
 * every time, exact. When x moves the organs living then are written to the texture's
 * first rows, each base from its node's radius keys (organBase) and its light keyed
 * (organLight), and that many instances drawn. Null for a set this can't draw: one whose
 * leaves bend under a crop, wilt, furl or replay draws.
 */
export function UploadAxisBlades(h: FormHandle): AxisBladesGl | null {
  const pk = h.axis();
  if (!pk) return null;
  // (as Viewer.js: a set with no organs has no upload, and this throws)
  const u = UploadOrgans([pk])[0] as AxisBladesGl;
  u.h = h; u.x = -1; u.buf = new Float32Array(pk.organs.length + OrganTexRow * ORGAN_STRIDE); u.n = 0;
  return u;
}

export function PlaceAxisBlades(u: AxisBladesGl, x: number) {
  const gl = scene.gl;
  if (Math.abs(x - u.x) < 1e-7) return;
  const rows = u.h.axisPlace(x), m = rows.length / 44, B = u.buf;
  B.set(rows);
  if (m) {
    const n = Math.ceil(m / OrganTexRow);
    gl.bindTexture(gl.TEXTURE_2D, u.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, OrganTexRow * OrganTexels, n, gl.RGBA, gl.FLOAT, B.subarray(0, n * OrganTexRow * ORGAN_STRIDE));
  }
  u.n = m; u.x = x;
}

/** its fronds' rows at x: texels 0-4 (base0, base1, dir, side, len, arch, tint, wind, light) */
export function PlaceCrownFronds(u: CrownFrondGl, x: number) {
  const gl = scene.gl;
  if (Math.abs(x - u.x) < 1e-7) return;
  const r = u.h.crownPlace(u.g, x);
  gl.bindTexture(gl.TEXTURE_2D, u.tex);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 5, u.count, gl.RGBA, gl.FLOAT, r);
  gl.bindTexture(gl.TEXTURE_2D, null);
  u.x = x;
}

/**
 * the growth time the organs are drawn at: played back, the plant's; else the Time
 * slider's (exact at any time: the foliage follows a drag before the rebuild lands)
 */
export const OrganNow = () => (scene.curPlayback ? GrowNow() : scene.growYears);
