import type { InstanceSet, Template, TemplateMesh, TubeSet } from './package/Verdant';
import { Clamp } from './Math';
import { scene } from './Scene';
import { BladeLodPx, HullLodPx, NeedleLodSteps, OctahedronLodPx, PruneSteps } from './Shaders';
import { UploadTemplateMesh, type MeshGl } from './Gl';
import { CullFrustum, InFrustum, TubeTip, ViewMoved, type View } from './Tubes';

/**
 * The plant's instance sets on the GPU (VsInst): a template drawn at each of its
 * instances, the sets with levels of detail sorted by level for the view (a job
 * over frames), pruned where small, and in growth playback drawn by their years.
 */

/** An instance stream's array (InstanceSet's instances, bend, timeline; loadOffset; life). */
export type StreamArray = Uint8Array | Int16Array | Uint16Array;
export type InstStreamKey = 'rec' | 'bend' | 'load' | 'time' | 'life';

/** An InstanceSet with its template's levels and settings (the renderer's form: applyPlant makes it). */
export type InstSet = InstanceSet & {
  /** Its template's kind. */
  tkind: Template['kind'] | null;
  /** The plant's tubes (the tips anchored instances ride). */
  tubes?: TubeSet | null;
  /** The levels drawn (a template part's). */
  lods: (TemplateMesh | null)[];
  lodKind?: Template['lodKind'];
  lodRows?: number[];
  needleWidth?: number;
  lodSize?: number;
  perScale?: boolean;
  timelineKind?: 'organ' | 'fruit' | 'leaf' | null;
};

/** Each stream's buffer for one draw (null: the set has none). */
export interface InstStreams {
  rec: WebGLBuffer | null;
  bend: WebGLBuffer | null;
  load: WebGLBuffer | null;
  time: WebGLBuffer | null;
  life: WebGLBuffer | null;
}

/** The arrays the streams' buffers are filled from (InstanceBuffers). */
export interface InstData {
  rec: Uint8Array;
  bend?: Uint8Array | null;
  load?: Int16Array | null;
  time?: Uint8Array | null;
  life?: Uint16Array | null;
  anchor?: Uint32Array;
}

/** The set's ranges and settings, as the instance shader's uniforms take them (SetUniforms). */
export interface InstUniforms {
  posMin: number[];
  posRange: number[];
  colRange: number[];
  phRange: number[];
  swayMax: number;
  normalUp: number;
  bendMax: number;
  loadMax: number;
  tMin: number[];
  tRange: number[];
  tStream: number;
  lifeMode: number;
  lifeMax: number;
  foliage: boolean;
  cluster: boolean;
  swells: boolean;
}

/** A lifespan class's share of a level: where it starts in the level, its appear years, and the latest gone year up to each place. */
export interface InstPart {
  off: number;
  app: Float32Array;
  gmax: Float32Array;
}

/** One level of a LOD set (a real level, or one of its pruned shares): a mesh with its own instance buffers. */
export type InstLod = MeshGl & {
  ib: InstStreams;
  /** The instances in it now (its share of the last sort). */
  instances: number;
  /** The instances' timelines (uKind): 1 organ, 2 fruit. */
  kind?: number;
  /** A pruned share's size (the root of the share's inverse). */
  prune?: number;
  /** Growth playback: its lifespan classes (null: no years); set by a sort. */
  parts?: InstPart[] | null;
  /** The instance its streams are bound from (-1: to bind again). */
  first?: number;
  appear?: undefined;
  anch?: undefined;
};

/** The anchored instances of a set (flowers and fruit at an axis's apex): their places, kept to move with the tips (MoveAnchored). */
export interface InstAnchor {
  rec: Uint8Array;
  dv: DataView;
  lo: number[];
  rng: number[];
  /** Each instance: x, y, z, then its wind sway and phase. */
  base: number[][];
  tube: Uint32Array;
  ts: TubeSet;
  /** The growth time they are at (null: not moved yet). */
  at: number | null;
  swayMax: number;
  phaseRange: [number, number];
  /** Each tube's tip at the plant's age. */
  topTip?: Map<number, number[]>;
}

/** A template drawn at one level with all its instances (a set with no instances: the mesh alone, no `ib`, `u` or `instances`). */
export type InstSingle = MeshGl & {
  lod?: undefined;
  /** The material it is drawn with (applyPlant tags it). */
  mat?: string;
  u?: InstUniforms;
  ib?: InstStreams;
  instances?: number;
  kind?: number;
  /** Growth playback: each instance's appear year, in the order drawn. */
  appear?: Float32Array;
  anch?: InstAnchor;
  prune?: undefined;
  parts?: undefined;
  first?: undefined;
};

/** A stream of a LOD set: the set's array, its share per instance, and the sorted copy. */
export interface InstStream {
  k: InstStreamKey;
  src: StreamArray;
  per: number;
  out: StreamArray;
  /** A record a whole number of words: the words in it, and both arrays as words. */
  w32?: number;
  s32?: Uint32Array;
  o32?: Uint32Array;
}

/**
 * A set's level pick on the GPU (PickStart): the instances' places in, a level each out,
 * and the pick in flight: its fence and the view it is for.
 */
export interface InstPick {
  vao: WebGLVertexArrayObject;
  inBuf: WebGLBuffer;
  outBuf: WebGLBuffer;
  sync: WebGLSync | null;
  view: View | null;
  pxPerRad: number;
  /** Frames the fence has been waited on. */
  frames: number;
}

/** A sort under way (SortStart, SortStep). */
export interface InstJob {
  view: View;
  F: ReturnType<typeof CullFrustum>;
  pxPerRad: number;
  /** Lifespan classes a level. */
  NC: number;
  j: number;
  /** 0: each instance's level picked and counted; 1: the streams copied in that order. */
  phase: number;
  cnt: number[];
  lv: Uint16Array;
  fill: number[] | null;
  at: number[] | null;
  /** Each instance's level as the GPU picked it (PickLods); else picked here. */
  pick?: Uint32Array;
  app?: Float32Array;
  gone?: Float32Array;
}

/** A set's levels (UploadLods), each with its share of the instances for the view. */
export interface InstLodSet {
  lod: true;
  set: InstSet;
  /** The set's levels, then (where it prunes) each level again for each share kept; null where a level is absent. */
  lods: (InstLod | null)[];
  nReal: number;
  prunes: boolean;
  /** The coarsest level there is. */
  last: number;
  /** Each instance's position and scale (in appear order with years). */
  P: Float32Array;
  Sc: Float32Array;
  streams: InstStream[];
  u: InstUniforms;
  lv: Uint8Array | Uint16Array;
  /** The view of the last sort (null: none yet). */
  view: View | null;
  /** Growth playback: each instance's years (appear, gone) and lifespan class. */
  la: Float32Array | null;
  lg: Float32Array | null;
  lc: Uint8Array | null;
  job: InstJob | null;
  /** Its levels' pick on the GPU (PickLods), made at the first one. */
  pick?: InstPick;
  reach: number;
  give: number;
  /** The material it is drawn with (applyPlant tags it). */
  mat?: string;
}

/** What scene.instMeshes holds: a set's levels (`lod` true) or a single mesh. */
export type InstMesh = InstLodSet | InstSingle;

// (an array as `a` is, of `length`: new a.constructor(length))
const sameKind = <T extends StreamArray | Uint32Array>(a: T, length: number) => new (a.constructor as new (length: number) => T)(length);

/**
 * An InstanceSet's streams as instanced attributes (VsInst): the 24-byte records
 * (7-11), and the optional bend (12), crop move (13) and times (14)
 * (from instance `first` on: WebGL 2 has no base instance, so a range that doesn't start
 * at 0 is drawn with its streams bound from there)
 */
export function BindInstanceStreams(st: InstStreams, first = 0) {
  const gl = scene.gl;
  const attr = (buf: WebGLBuffer | null, loc: number, size: number, type: number, norm: boolean, stride: number, off: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, norm, stride, off + first * stride);
    gl.vertexAttribDivisor(loc, 1);
  };
  attr(st.rec, 7, 3, gl.UNSIGNED_SHORT, true, 24, 0);
  attr(st.rec, 8, 1, gl.HALF_FLOAT, false, 24, 6);
  attr(st.rec, 9, 4, gl.SHORT, true, 24, 8);
  attr(st.rec, 10, 4, gl.UNSIGNED_BYTE, true, 24, 16);
  attr(st.rec, 11, 4, gl.UNSIGNED_BYTE, false, 24, 20);
  if (st.bend) attr(st.bend, 12, 4, gl.UNSIGNED_BYTE, false, 4, 0);
  else if (st.life) attr(st.life, 12, 2, gl.UNSIGNED_SHORT, false, 4, 0);   // (growth playback: lifeMode 1)
  if (st.load) attr(st.load, 13, 3, gl.SHORT, true, 6, 0);
  if (st.time) attr(st.time, 14, 4, gl.UNSIGNED_BYTE, true, 4, 0);
}

/**
 * Each stream's buffers for one draw (one level, or the whole set), filled from `data`
 * (the set's arrays, or a level's share of them)
 */
export function InstanceBuffers(m: MeshGl & { ib?: InstStreams }, data: InstData, usage: number) {
  const gl = scene.gl;
  const mk = (a: StreamArray | null | undefined) => {
    if (!a) return null;
    const b = gl.createBuffer()!;
    m.vbos.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, a, usage);
    return b;
  };
  m.ib = { rec: mk(data.rec), bend: mk(data.bend), load: mk(data.load), time: mk(data.time), life: mk(data.life) };
  gl.bindVertexArray(m.vao);
  BindInstanceStreams(m.ib);
  gl.bindVertexArray(null);
}

// The set's ranges (uniforms) and, for picking levels, each instance's position and
// scale decoded on the CPU
/** A float16's value, from its bits. */
export const HalfToFloat = (h: number) => {
  const e = (h >>> 10) & 0x1f, f = h & 0x3ff, sg = h & 0x8000 ? -1 : 1;
  return sg * (e === 0 ? f * 2 ** -24 : e === 31 ? Infinity : (1 + f / 1024) * 2 ** (e - 15));
};

/** The set's ranges, as the instance shader's uniforms. */
export function SetUniforms(set: InstSet): InstUniforms {
  const tm = set.timelineMin || [0, 0, 0, 0], tr = set.timelineRange || [0, 0, 0, 0];
  return {
    posMin: set.positionMin, posRange: set.positionRange, colRange: set.colorRange, phRange: set.phaseRange,
    // (bendMax, loadOffsetMax: there with their streams)
    swayMax: set.swayMax, normalUp: set.normalUp, bendMax: set.bend ? set.bendMax as number : 0, loadMax: set.loadOffset ? set.loadOffsetMax as number : 0, tMin: tm, tRange: tr, tStream: set.timeline ? 1 : 0,
    lifeMode: LifeMode(set), lifeMax: set.lifeMax || 0, foliage: set.tkind === 'leaf', cluster: set.tkind === 'cluster', swells: !!set.swells,   // (a needle instance is a shoot's segment: scaled, its shoot would gap; it keeps its size)
  };
}

/**
 * Growth playback (InstanceSet.life) on the GPU: in the bend's slot (lifeMode 1), or for a
 * set that bends, its appear year in the record's spare byte (2; flowers and fruit,
 * which stay once there)
 */
export const LifeMode = (set: InstanceSet) => (!set.life || !set.lifeMax ? 0 : set.bend ? 2 : 1);

function withAppearByte(set: InstanceSet) {
  const life = set.life;
  if (LifeMode(set) !== 2 || !life) return set.instances;
  const rec = set.instances.slice();
  for (let j = 0; j < set.count; j++) rec[j * 24 + 23] = Math.floor(life[j * 2] / 65534 * 255);
  return rec;
}

const lifeStream = (set: InstanceSet) => (LifeMode(set) === 1 ? set.life : null);

function decodePlaces(set: InstanceSet) {
  const n = set.count, P = new Float32Array(n * 3), Sc = new Float32Array(n);
  const dv = new DataView(set.instances.buffer, set.instances.byteOffset, set.instances.byteLength);
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < 3; k++) P[j * 3 + k] = set.positionMin[k] + dv.getUint16(j * 24 + k * 2, true) / 65535 * set.positionRange[k];
    Sc[j] = HalfToFloat(dv.getUint16(j * 24 + 6, true));
  }
  return { P, Sc };
}

/** A set's LOD meshes (needles, leaves), each with its own instance buffers (filled per view) */
export function UploadLods(set: InstSet): InstLodSet {
  const gl = scene.gl;
  const lods: (InstLod | null)[] = set.lods.map(t => {
    const mesh = UploadTemplateMesh(t);
    if (!mesh) return null;
    const m = mesh as InstLod;   // (its streams and its count: set just below)
    // (empty until the first sort: each level gets its share of every stream)
    InstanceBuffers(m, { rec: new Uint8Array(0), bend: set.bend ? new Uint8Array(0) : null, load: set.loadOffset ? new Int16Array(0) : null, time: set.timeline ? new Uint8Array(0) : null, life: lifeStream(set) ? new Uint16Array(0) : null }, gl.DYNAMIC_DRAW);
    if (set.timelineKind) m.kind = set.timelineKind === 'fruit' ? 2 : 1;
    m.instances = 0;
    return m;
  });
  const n = set.count, { P, Sc } = decodePlaces(set);
  // each stream: the set's array, its share per instance, and the sorted copy
  const all: [InstStreamKey, StreamArray | null | undefined, number][] = [['rec', withAppearByte(set), 24], ['bend', set.bend, 4], ['load', set.loadOffset, 3], ['time', set.timeline, 4], ['life', lifeStream(set), 2]];
  const streams: InstStream[] = all
    .filter((s): s is [InstStreamKey, StreamArray, number] => !!s[1]).map(([k, a, per]) => ({ k, src: a, per, out: sameKind(a, a.length) }));
  // growth playback: each instance's years (la appear, lg gone), and every stream put in
  // the order they appear, so each level's share, filled in this order, is sorted by
  // appear year too: the instances there at a growth time are then one range of it
  // (DrawRanges), and moving the time sorts nothing
  let la: Float32Array | null = null, lg: Float32Array | null = null, P2 = P, Sc2 = Sc;
  if (set.life && set.lifeMax) {
    const a0 = new Float32Array(n), g0 = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      a0[j] = set.life[j * 2] / 65534 * set.lifeMax;
      const g = set.life[j * 2 + 1];
      g0[j] = g === 65535 ? Infinity : g / 65534 * set.lifeMax;
    }
    const ord = new Uint32Array(n);
    for (let j = 0; j < n; j++) ord[j] = j;
    ord.sort((x, y) => a0[x] - a0[y] || x - y);
    la = new Float32Array(n);
    lg = new Float32Array(n);
    P2 = new Float32Array(n * 3);
    Sc2 = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const j = ord[k];
      la[k] = a0[j]; lg[k] = g0[j]; Sc2[k] = Sc[j];
      P2[k * 3] = P[j * 3]; P2[k * 3 + 1] = P[j * 3 + 1]; P2[k * 3 + 2] = P[j * 3 + 2];
    }
    for (const st of streams) {
      const o = sameKind(st.src, st.src.length);
      for (let k = 0; k < n; k++) o.set(st.src.subarray(ord[k] * st.per, ord[k] * st.per + st.per), k * st.per);
      st.src = o;
    }
  }
  // (records a whole number of words: copied as words in the sort)
  for (const st of streams) {
    const bytes = st.per * st.src.BYTES_PER_ELEMENT;
    if (bytes % 4 === 0 && st.src.byteOffset % 4 === 0) {
      st.w32 = bytes / 4;
      st.s32 = new Uint32Array(st.src.buffer, st.src.byteOffset, st.src.byteLength / 4);
      st.o32 = new Uint32Array(st.out.buffer, st.out.byteOffset, st.out.byteLength / 4);
    }
  }
  // (and each instance's lifespan class: LifeClass)
  let lc: Uint8Array | null = null;
  if (la && lg) {
    lc = new Uint8Array(n);
    for (let j = 0; j < n; j++) lc[j] = lifeClass(lg[j] - la[j]);
  }
  // (for culling: the template's reach from its origin, and as far as the wind, its bend
  // and the crop's move take an instance)
  const t0 = set.lods[0];
  let reach = 0;
  if (t0) {
    const tp = t0.position, lo = t0.positionMin, range = t0.positionRange;
    for (let i = 0; i < tp.length; i += 3) reach = Math.max(reach, Math.hypot(lo[0] + tp[i] / 65535 * range[0], lo[1] + tp[i + 1] / 65535 * range[1], lo[2] + tp[i + 2] / 65535 * range[2]));
  }
  const give = (set.loadOffset ? set.loadOffsetMax as number : 0) + set.swayMax * 0.5 + 0.05;
  // pruning (PrunePx): each level again for each share kept, at nReal + L × PruneSteps +
  // q - 1 (a leaf or a needle shoot; not a twig cluster, whose foliage is one part of it)
  const nReal = lods.length, prunes = set.tkind !== 'cluster' && set.lodKind !== 'hull' && nReal > 1;
  let last = nReal - 1;
  while (last > 0 && !lods[last]) last--;
  if (prunes) for (let L = 0; L < nReal; L++) for (let q = 1; q <= PruneSteps; q++) {
    const m = (lods[L] && UploadTemplateMesh(set.lods[L])) as InstLod | null;   // (its streams and its count: set just below)
    if (m) {
      InstanceBuffers(m, { rec: new Uint8Array(0), bend: set.bend ? new Uint8Array(0) : null, load: set.loadOffset ? new Int16Array(0) : null, time: set.timeline ? new Uint8Array(0) : null, life: lifeStream(set) ? new Uint16Array(0) : null }, gl.DYNAMIC_DRAW);
      if (set.timelineKind) m.kind = set.timelineKind === 'fruit' ? 2 : 1;
      m.instances = 0;
      m.prune = Math.SQRT2 ** q;   // (its size: a share of 2^-q keeps the area)
    }
    lods.push(m);
  }
  return { lod: true, set, lods, nReal, prunes, last, P: P2, Sc: Sc2, streams, u: SetUniforms(set), lv: new Uint8Array(n), view: null, la, lg, lc, job: null, reach, give };
}

// Each instance drawn at its coarsest level that still reads at this distance
// (pxPerRad: pixels per radian of view): a needle shoot while its widened needles
// are about a pixel across, a leaf while its rows are BladeLodPx apart, a flower or
// fruit by its size (HullLodPx, OctahedronLodPx). Sorted
// again when the eye has moved some way. A sort is a job (SortStart, SortStep): the
// first one runs at once; later ones (the eye moved) a few ms a frame, the levels as
// they were drawn meanwhile (oak: a whole sort is 40 to 100 ms; it stalled a frame).
// Growth playback: each level's share in appear order, with its appear years and the
// latest gone year so far along it; the instances there at the growth time g lie in one
// range of it, [first whose running gone year is past g, first appearing after g),
// found by binary search each frame (DrawRanges; per lifespan class, LifeClass); the vertex shader hides the few in it
// that are gone. Moving the time sorts nothing.
// Within a level, instances in classes by how long they last (a season's leaves, a
// few years' needles, longer, never gone: LifeClass upper bounds, years), each class a
// range in appear order: a long-lived instance early in the order would otherwise keep
// every later short-lived one in the range drawn; a class wastes at most its own span
// Pruning (stochastic simplification): a needle shoot smaller than PrunePx on screen (its
// length, its reach), or a leaf smaller than LeafPrunePx (a blade twice the size shows
// its growing as the eye moves), is one of a share of them drawn, a half, a quarter or an
// eighth (PruneSteps), each scaled up by the root of the share's inverse so the crown
// covers what it did. Which ones: frac(j × golden ratio) < share, so a quarter's are
// among the half's and spread through the set. Leaves at a few pixels are most of a big
// crown's instances (oak: 334 000 leaves, spruce: 204 000 shoots at the default view)
export const PrunePx = 6, LeafPrunePx = 3, Phi = 0.6180339887498949;
export { PruneSteps };
/** Lifespan classes: their upper bounds, years. */
export const LifeClass = [0.6, 1.1, 1.6, 2.5, 4, 8, 16, 32, Infinity], Nlc = LifeClass.length + 1;
const lifeClass = (d: number) => {
  let c = 0;
  while (c < LifeClass.length && !(d < LifeClass[c])) c++;
  return c;
};
/** A frame's time for sort jobs, over all sets (scene.jobUntil: this frame's deadline for them). */
export const SortMs = 4;

/** Starts a sort of the set's instances for the view. */
export function SortStart(nm: InstLodSet, view: View, pxPerRad: number) {
  const NC = nm.lc ? Nlc : 1;
  // (one more level after the set's: those out of view, not drawn)
  nm.job = { view, F: CullFrustum(view), pxPerRad, NC, j: 0, phase: 0, cnt: new Array<number>((nm.lods.length + 1) * NC).fill(0), lv: new Uint16Array(nm.set.count), fill: null, at: null };
}

/** runs up to `budget` instances of the job; returns how many it ran */
export function SortStep(nm: InstLodSet, budget: number) {
  const gl = scene.gl;
  const J = nm.job as InstJob;   // (started: SortStart)
  const P = nm.P, Sc = nm.Sc, n = nm.set.count, K = nm.lods.length, KR = nm.nReal, rows = nm.set.lodKind === 'rows' ? nm.set.lodRows : null;
  const eye = J.view.eye, F = J.F, pxPerRad = J.pxPerRad, lv = J.lv, cnt = J.cnt, NC = J.NC, lc = nm.lc, pick = J.pick;
  let done = 0;
  if (J.phase === 0) {
    for (; J.j < n && done < budget; J.j++, done++) {
      const j = J.j;
      const dx = P[j * 3] - eye[0], dy = P[j * 3 + 1] - eye[1], dz = P[j * 3 + 2] - eye[2], dist = Math.max(0.05, Math.sqrt(dx * dx + dy * dy + dz * dz));
      let L = 0;
      // (out of view: an eighth of them at the coarsest level, scaled to cover, so a view
      // that turns before the next sort lands sees coarse foliage there, not none; where
      // a set doesn't prune, all of them at its coarsest level)
      if (pick) L = Math.min(pick[j], K);
      else if (!InFrustum(F, P[j * 3], P[j * 3 + 1], P[j * 3 + 2], Sc[j] * nm.reach + nm.give)) L = !nm.prunes ? nm.last : ((j * Phi) % 1) < 2 ** -PruneSteps ? KR + nm.last * PruneSteps + PruneSteps - 1 : K;
      else {
        // (small: one of a share kept, scaled up, or not drawn)
        let q = 0;
        if (nm.prunes) {
          const share = ((Sc[j] * nm.reach / dist) * pxPerRad / (nm.set.tkind === 'leaf' ? LeafPrunePx : PrunePx)) ** 2;
          while (q < PruneSteps && share < 2 ** -(q + 1)) q++;
        }
        const grow = Math.SQRT2 ** q;
        if (q && ((j * Phi) % 1) >= 2 ** -q) L = K;
        else {
          // a cluster's foliage: one leaf (or needle) is lodSize of the instance's scale
          const unit = nm.set.perScale ? Sc[j] : 1;
          // (lodSize, needleWidth: the template's, there for its kind of levels)
          if (nm.set.lodKind === 'hull') {
            const px = (Sc[j] * (nm.set.lodSize as number) / dist) * pxPerRad;
            if (nm.lods[2] && px < OctahedronLodPx) L = 2;
            else if (nm.lods[1] && px < HullLodPx) L = 1;
          } else if (rows) {
            const px = (Sc[j] * grow * (nm.set.perScale ? nm.set.lodSize as number : 1) / dist) * pxPerRad;
            L = KR - 1;
            while (L > 0 && (!nm.lods[L] || rows[L] * BladeLodPx < px)) L--;
          } else {
            const px = ((nm.set.needleWidth as number) * grow * unit / dist) * pxPerRad;
            while (L < KR - 1 && px * NeedleLodSteps[L] < 1) L++;
            while (L > 0 && !nm.lods[L]) L--;
          }
          if (q) L = KR + L * PruneSteps + q - 1;
        }
      }
      const key = lc ? L * NC + lc[j] : L;
      lv[j] = key;
      cnt[key]++;
    }
    if (J.j < n) return done;
    J.at = [0];
    for (let q = 1; q < (K + 1) * NC; q++) J.at.push(J.at[q - 1] + cnt[q - 1]);
    J.fill = J.at.slice();
    J.phase = 1;
    J.j = 0;
    if (nm.la) {
      J.app = new Float32Array(n);
      J.gone = new Float32Array(n);
    }
  }
  // (phase 1: where each level and class starts and fills to, and with years the sorted years)
  const at = J.at as number[], fill = J.fill as number[], app = J.app, gone = J.gone, la = nm.la, lg = nm.lg;
  const S = nm.streams;
  for (; J.j < n && done < budget; J.j++, done++) {
    const j = J.j, to = fill[lv[j]]++;
    // (whole words where a record is: no subarray an instance)
    for (let k = 0; k < S.length; k++) {
      const s = S[k], a = (s.w32 ? s.s32 : s.src) as StreamArray | Uint32Array, b = (s.w32 ? s.o32 : s.out) as StreamArray | Uint32Array, per = s.w32 || s.per, f = j * per, t = to * per;
      for (let e = 0; e < per; e++) b[t + e] = a[f + e];
    }
    if (app && gone && la && lg) {
      app[to] = la[j];
      gone[to] = lg[j];
    }
  }
  if (J.j < n) return done;
  nm.lods.forEach((m, L) => {
    if (!m) return;
    const a0 = at[L * NC], nL = at[L * NC + NC - 1] + cnt[L * NC + NC - 1] - a0;   // (the level's classes: one run)
    for (const s of nm.streams) {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ib[s.k]);
      gl.bufferData(gl.ARRAY_BUFFER, s.out.subarray(a0 * s.per, (a0 + nL) * s.per), gl.DYNAMIC_DRAW);
    }
    m.instances = nL;
    if (app && gone) {
      // each class: where it starts in the level, its appear years, and the latest gone
      // year up to each place (both never fall)
      m.parts = [];
      for (let c = 0; c < NC; c++) {
        const q = L * NC + c, from = at[q], k = cnt[q];
        if (!k) continue;
        const appC = app.slice(from, from + k), gmax = gone.slice(from, from + k);
        for (let i = 1; i < k; i++) if (gmax[i] < gmax[i - 1]) gmax[i] = gmax[i - 1];
        m.parts.push({ off: from - a0, app: appC, gmax });
      }
    } else m.parts = null;
    m.first = -1;   // (its streams to bind again: DrawRanges)
  });
  nm.lv = lv;
  nm.view = J.view;
  nm.job = null;
  return done;
}

/**
 * A level's instances to draw at growth time g: a [first, end) range of its share per
 * lifespan class (one range of all without years)
 */
export function DrawRanges(m: InstLod, g: number): [number, number][] {
  if (!m.parts) return [[0, m.instances]];
  const out: [number, number][] = [];
  for (const { off, app: a, gmax: gm } of m.parts) {
    let lo = 0, hi = a.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid] <= g) lo = mid + 1; else hi = mid;
    }
    const end = lo;
    lo = 0; hi = end;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (gm[mid] > g) hi = mid; else lo = mid + 1;
    }
    if (end > lo) out.push([off + lo, off + end]);
  }
  return out;
}

/** A set of fewer instances has its levels picked here: a pick on the GPU is a pass and a read back. */
export const PickMin = 4096;
/** Frames a pick's fence is waited on before the set's levels are picked here instead. */
export const PickWaitFrames = 60;

/** Starts a pick of the set's levels for the view on the GPU; false where there is none. */
function PickStart(nm: InstLodSet, view: View, pxPerRad: number) {
  const gl = scene.gl, prog = scene.progInstPick, set = nm.set, n = set.count;
  if (!prog) return false;
  if (!nm.pick) {
    const data = new Float32Array(n * 5);
    for (let j = 0; j < n; j++) data.set([nm.P[j * 3], nm.P[j * 3 + 1], nm.P[j * 3 + 2], nm.Sc[j], (j * Phi) % 1], j * 5);
    const vao = gl.createVertexArray()!, inBuf = gl.createBuffer()!, outBuf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, inBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, outBuf);
    gl.bufferData(gl.ARRAY_BUFFER, n * 4, gl.DYNAMIC_READ);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    nm.pick = { vao, inBuf, outBuf, sync: null, view: null, pxPerRad: 0, frames: 0 };
  }
  const pk = nm.pick, F = CullFrustum(view), u = (k: string) => gl.getUniformLocation(prog, k);
  gl.useProgram(prog);
  gl.uniform3fv(u('uEye'), view.eye);
  gl.uniform1f(u('uCull'), F ? 1 : 0);
  if (F) {
    gl.uniform3fv(u('uFo'), F.o);
    gl.uniform3fv(u('uFf'), F.f);
    gl.uniform3fv(u('uFr'), F.rt);
    gl.uniform3fv(u('uFu'), F.up);
    gl.uniform4f(u('uFc'), F.cV, F.sV, F.cH, F.sH);
  }
  gl.uniform1f(u('uPx'), pxPerRad);
  gl.uniform1f(u('uReach'), nm.reach);
  gl.uniform1f(u('uGive'), nm.give);
  gl.uniform1f(u('uPrunePx'), set.tkind === 'leaf' ? LeafPrunePx : PrunePx);
  gl.uniform1f(u('uLodSize'), set.lodSize || 0);
  gl.uniform1f(u('uNeedleWidth'), set.needleWidth || 0);
  gl.uniform1f(u('uPerScale'), set.perScale ? 1 : 0);
  gl.uniform1i(u('uPrunes'), nm.prunes ? 1 : 0);
  gl.uniform1i(u('uLast'), nm.last);
  gl.uniform1i(u('uLevels'), nm.lods.length);
  gl.uniform1i(u('uReal'), nm.nReal);
  const rows = set.lodKind === 'rows' ? set.lodRows : null;
  gl.uniform1i(u('uKind'), set.lodKind === 'hull' ? 0 : rows ? 1 : 2);
  let have = 0;
  for (let L = 0; L < nm.nReal; L++) if (nm.lods[L]) have |= 1 << L;
  gl.uniform1i(u('uHave'), have);
  const rows8 = new Float32Array(8);
  if (rows) rows8.set(rows.slice(0, 8));
  gl.uniform1fv(u('uRows[0]'), rows8);
  gl.bindVertexArray(pk.vao);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, pk.outBuf);
  gl.enable(gl.RASTERIZER_DISCARD);
  gl.beginTransformFeedback(gl.POINTS);
  gl.drawArrays(gl.POINTS, 0, n);
  gl.endTransformFeedback();
  gl.disable(gl.RASTERIZER_DISCARD);
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
  gl.bindVertexArray(null);
  pk.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  pk.view = view;
  pk.pxPerRad = pxPerRad;
  pk.frames = 0;
  gl.flush();   // (or the fence may never signal)
  return !!pk.sync;
}

/**
 * A set's levels picked on the GPU (VsInstPick) once the view has moved `moved`: a pass
 * now, its levels read back in a later frame once its fence has signalled (never waited
 * for), then sorted into the levels' buffers as a job (SortStep), the levels as they were
 * drawn meanwhile. Before the frame's draws: it binds its own program. A small set, the
 * first sort, and a set whose pick fails or never signals are picked here (BucketLods).
 */
export function PickLods(nm: InstLodSet, view: View, pxPerRad: number, moved: number) {
  const gl = scene.gl, pk = nm.pick;
  if (pk && pk.sync) {
    const state = gl.clientWaitSync(pk.sync, 0, 0);
    if (state === gl.TIMEOUT_EXPIRED && ++pk.frames < PickWaitFrames) return;
    gl.deleteSync(pk.sync);
    pk.sync = null;
    if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) {
      const levels = new Uint32Array(nm.set.count);
      gl.bindBuffer(gl.COPY_READ_BUFFER, pk.outBuf);
      gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, levels);
      gl.bindBuffer(gl.COPY_READ_BUFFER, null);
      SortStart(nm, pk.view as View, pk.pxPerRad);
      (nm.job as InstJob).pick = levels;
    } else scene.progInstPick = null;   // (failed, or never signalled: picked here from now on)
    return;
  }
  if (nm.view && !nm.job && nm.set.count >= PickMin && ViewMoved(view, nm.view) >= moved) PickStart(nm, view, pxPerRad);
}

/** Frees a set's pick. */
export function DeletePick(nm: InstLodSet) {
  const gl = scene.gl, pk = nm.pick;
  if (!pk) return;
  if (pk.sync) gl.deleteSync(pk.sync);
  gl.deleteVertexArray(pk.vao);
  gl.deleteBuffer(pk.inBuf);
  gl.deleteBuffer(pk.outBuf);
  nm.pick = undefined;
}

/**
 * the view: sorted again once it has moved `moved` (ViewMoved; the first sort at once,
 * later ones as a job, a share each frame); returns the instances sorted this frame.
 * (What it culled is drawn sparse and coarse meanwhile: never a stall to catch up)
 */
export function BucketLods(nm: InstLodSet, view: View, pxPerRad: number, moved: number) {
  if (!nm.view) {
    SortStart(nm, view, pxPerRad);
    return SortStep(nm, Infinity);
  }
  if (!nm.job && !(nm.pick && nm.pick.sync) && ViewMoved(view, nm.view) >= moved) SortStart(nm, view, pxPerRad);
  let k = 0;
  while (nm.job && performance.now() < scene.jobUntil) k += SortStep(nm, 4096);
  return k;
}

/** A template drawn at one level with all its instances (InstanceSet's streams) */
export function UploadInstanced(set: InstSet): InstMesh | null {
  const gl = scene.gl;
  if (set.lods.length > 1 && set.count > 0) return UploadLods(set);
  const m: InstSingle | null = UploadTemplateMesh(set.lods[0]);
  if (!m || set.count === 0) return m;
  // growth playback: in the order they appear, so those there by the growth time are a
  // prefix, drawn alone (the vertex shader hides the gone among them)
  let data: InstData = { rec: withAppearByte(set), bend: set.bend, load: set.loadOffset, time: set.timeline, life: set.life };
  if (LifeMode(set)) {
    // (LifeMode: it has its years)
    const life = set.life as Uint16Array, lifeMax = set.lifeMax as number;
    const n = set.count, ord = Array.from({ length: n }, (_, j) => j), a = (j: number) => life[j * 2];
    ord.sort((x, y) => a(x) - a(y));
    const perm = <T extends StreamArray | Uint32Array>(arr: T | null | undefined, per: number) => {
      if (!arr) return arr;
      const o = sameKind(arr, arr.length);
      ord.forEach((j, k) => o.set(arr.subarray(j * per, j * per + per), k * per));
      return o;
    };
    data = { rec: perm(data.rec, 24) as Uint8Array, bend: perm(data.bend, 4), load: perm(data.load, 3), time: perm(data.time, 4), life: perm(data.life, 2), anchor: perm(set.anchorTube, 1) || undefined };
    m.appear = Float32Array.from(ord, (j) => a(j) / 65534 * lifeMax);
  }
  if (LifeMode(set) !== 1) data.life = null;
  // flowers and fruit at an axis's apex ride its growing tip (InstanceSet.anchorTube): their
  // places kept here, over a range that holds the tips' paths too, and moved when the
  // growth time does (MoveAnchored)
  if (set.anchorTube && set.tubes && set.tubes.tubeCount) {
    const ts = set.tubes, n = set.count, rec = data.rec === set.instances ? data.rec.slice() : data.rec;
    const lo = [0, 1, 2].map(k => Math.min(set.positionMin[k], ts.positionMin[k])), hi = [0, 1, 2].map(k => Math.max(set.positionMin[k] + set.positionRange[k], ts.positionMin[k] + ts.positionRange[k]));
    const rng = [0, 1, 2].map(k => Math.max(1e-9, hi[k] - lo[k])), dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    const anchors: number[][] = [], phaseSpan = set.phaseRange[1] - set.phaseRange[0];
    for (let k = 0; k < n; k++) {
      const p = [0, 1, 2].map(a => set.positionMin[a] + dv.getUint16(k * 24 + a * 2, true) / 65535 * set.positionRange[a]);
      for (let a = 0; a < 3; a++) dv.setUint16(k * 24 + a * 2, Math.round((p[a] - lo[a]) / rng[a] * 65535), true);
      // and its wind: it sways as the tip it rides does
      p.push(dv.getUint8(k * 24 + 18) / 255 * set.swayMax, set.phaseRange[0] + dv.getUint16(k * 24 + 20, true) / 65535 * phaseSpan);
      anchors.push(p);
    }
    data.rec = rec;
    m.anch = { rec, dv, lo, rng, base: anchors, tube: data.anchor || set.anchorTube, ts, at: null, swayMax: set.swayMax, phaseRange: set.phaseRange };
  }
  InstanceBuffers(m, data, gl.STATIC_DRAW);
  // flowers, fruit and leaves: their times (a fruit's ripe colour is its second key, 6)
  if (set.timelineKind) m.kind = set.timelineKind === 'fruit' ? 2 : 1;
  m.u = SetUniforms(set);
  if (m.anch) { m.u = { ...m.u, posMin: m.anch.lo, posRange: m.anch.rng }; }
  m.instances = set.count;
  return m;
}

/**
 * The anchored instances of a set moved to growth time g: by tip(g) - tip(age), their
 * wind sway and phase by the tip's change too (each tube's shift once; the tip at the age kept)
 */
export function MoveAnchored(m: InstSingle, g: number) {
  const gl = scene.gl;
  const A = m.anch;
  if (!A || A.at === g) return;
  A.at = g;
  const top = A.ts.growth ? A.ts.growth.age : 0;
  if (!A.topTip) A.topTip = new Map();
  const topTip = A.topTip;
  const shifts = new Map<number, number[]>(), a = [0, 0, 0, 0, 0], ZERO = [0, 0, 0, 0, 0];
  const shift = (ti: number) => {
    let d = shifts.get(ti);
    if (d) return d;
    let b = topTip.get(ti);
    if (!b) {
      b = TubeTip(A.ts, ti, top);
      topTip.set(ti, b);
    }
    const tip = b;
    TubeTip(A.ts, ti, g, a);
    d = a.map((v, q) => v - tip[q]);
    shifts.set(ti, d);
    return d;
  };
  const dv = A.dv, lo = A.lo, rng = A.rng, base = A.base, tube = A.tube;
  for (let k = 0; k < base.length; k++) {
    const ti = tube[k], d = ti === 0xffffffff ? ZERO : shift(ti), bk = base[k];
    for (let q = 0; q < 3; q++) {
      const v = (bk[q] + d[q] - lo[q]) / rng[q];
      dv.setUint16(k * 24 + q * 2, Math.round((v < 0 ? 0 : v > 1 ? 1 : v) * 65535), true);
    }
    if (A.swayMax > 0) dv.setUint8(k * 24 + 18, Math.round(Clamp((bk[3] + d[3]) / A.swayMax, 0, 1) * 255));
    const phaseSpan = A.phaseRange[1] - A.phaseRange[0];
    if (phaseSpan > 0) dv.setUint16(k * 24 + 20, Math.round(Clamp((bk[4] + d[4] - A.phaseRange[0]) / phaseSpan, 0, 1) * 65535), true);
  }
  // (anchored: its streams are there, UploadInstanced)
  gl.bindBuffer(gl.ARRAY_BUFFER, (m.ib as InstStreams).rec);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, A.rec);
}
