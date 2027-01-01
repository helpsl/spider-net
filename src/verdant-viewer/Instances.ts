import type { InstanceSet, LeafCards, Template, TemplateMesh, TubeSet } from '@helpsl/verdant';
import { scene } from './Scene';
import { BladeLodPx, CardUnit, DrawsBinding, DrawVec4s, HairShells, HullLodPx, InstTexBytes, InstTexW, InstUnit, InstUnit2, NeedleLodSteps, OctahedronLodPx, PruneSteps, UScale } from './Shaders';
import { Loc, type TemplateRanges } from './Gl';
import { CullFrustum, InFrustum, TubeTip, ViewMoved, type View } from './Tubes';

/**
 * The plant's instance sets on the GPU (VsInst): a template drawn at each of its
 * instances, the sets with levels of detail sorted by level for the view (a job
 * over frames), pruned where small, and in growth playback drawn by their years.
 */

/** An instance stream's array (InstanceSet's instances, bend, timeline; loadOffset, loadTurn; life). */
export type StreamArray = Uint8Array | Int16Array | Uint16Array | Uint32Array;
export type InstStreamKey = 'rec' | 'bend' | 'load' | 'turn' | 'time' | 'life' | 'attach';

/** An InstanceSet with its template's levels and settings (the renderer's form: applyPlant makes it). */
export type InstSet = InstanceSet & {
  /** Its template's kind. */
  tkind: Template['kind'] | null;
  /** The plant's tubes (the tips anchored instances ride, the points attached ones move with). */
  tubes?: TubeSet | null;
  /** The levels drawn (a template part's). */
  lods: (TemplateMesh | null)[];
  lodKind?: Template['lodKind'];
  lodRows?: number[];
  needleWidth?: number;
  lodSize?: number;
  perScale?: boolean;
  timelineKind?: 'organ' | 'fruit' | 'leaf' | null;
  /** Its part's card levels (TemplatePart.cards: lods[fromLevel] on), and their mask's place in CardMaskTexture (UploadCardMasks). */
  cards?: LeafCards | null;
  cardPlace?: CardPlace;
};

/** The arrays a set's instances are packed from (InstanceTexels). */
export interface InstData {
  rec: Uint8Array;
  bend?: Uint8Array | null;
  load?: Int16Array | null;
  turn?: Int16Array | null;
  time?: Uint8Array | null;
  life?: Uint16Array | null;
  anchor?: Uint32Array;
  attach?: Uint32Array | null;
}

/** A template's level in the plant's atlas (InstanceBatch): its indices there, and what VsInst decodes it with. */
export interface AtlasLevel {
  tm: TemplateMesh;
  /** Its first index's byte offset in the atlas, and its indices. */
  offset: number;
  count: number;
  /** Its colour keys (1..3); 1: it has per-vertex timelines. */
  keys: number;
  vtime: number;
  tpl: TemplateRanges;
  /** A card level's: its uv (its mask's, 0 .. 1) put in its mask's rectangle of CardMaskTexture's layer. */
  uvRect?: readonly [number, number, number, number];
}

/** The set's ranges and settings, as the instance shader's uniforms take them (SetUniforms). */
export interface InstUniforms {
  posMin: number[];
  posRange: number[];
  colRange: number[];
  phRange: number[];
  swayMax: number;
  normalUp: number;
  pigmentMax: number;
  bendMax: number;
  loadMax: number;
  /** InstanceSet.loadTurnMax (0: no turn under the crop). */
  turnMax: number;
  tMin: number[];
  tRange: number[];
  tStream: number;
  lifeMode: number;
  lifeMax: number;
  foliage: boolean;
  cluster: boolean;
  swells: boolean;
  /** Radians a fruit tilts by when ripe (InstanceSet.ripeNod; 0: none). */
  ripeNod: number;
  /** A fruit's size as it sets (InstanceSet.sizeAtSet; 0: from nothing). */
  sizeAtSet: number;
}

/** A lifespan class's share of a level: where it starts in the level, its appear years, and the latest gone year up to each place. */
export interface InstPart {
  off: number;
  app: Float32Array;
  gmax: Float32Array;
}

/** One level of a LOD set (a real level, or one of its pruned shares): its template's level. */
export interface InstLod {
  lvl: AtlasLevel;
  /** Indices an instance. */
  count: number;
  /** The instances' timelines (uKind): 1 organ, 2 fruit. */
  kind?: number;
  /** A pruned share's size (the root of the share's inverse). */
  prune?: number;
  /** A card level's mask layer (CardMaskTexture), drawn with PlantMaterials.leafCards; absent: a mesh in the part's material. */
  card?: number;
}

/** A level's share of a view's sort: its instances, from `at0` in the sorted order. */
export interface InstShare {
  instances: number;
  at0: number;
  /** Growth playback: its lifespan classes (null: no years). */
  parts: InstPart[] | null;
}

/**
 * A LOD set's instances sorted for one view (the camera's, or the sun's for its shadow
 * map): packed in level order (on the page only while a sort runs), their first texel in the plant's texture, each level's
 * share, the view of the last sort, the sort under way, and its level pick on the GPU.
 */
export interface InstSlot {
  pk: Uint32Array;
  base: number;
  shares: InstShare[];
  view: View | null;
  job: InstJob | null;
  pick?: InstPick;
}

/** The anchored instances of a set (flowers and fruit at an axis's apex): their places, kept to move with the tips (MoveAnchored). */
export interface InstAnchor {
  rec: Uint8Array;
  dv: DataView;
  lo: number[];
  rng: number[];
  /** Each instance: x, y, z. */
  base: number[][];
  tube: Uint32Array;
  ts: TubeSet;
  /** The growth time they are at (null: not moved yet). */
  at: number | null;
  /** Each tube's tip at the plant's age. */
  topTip?: Map<number, number[]>;
}

/** A template drawn at one level with all its instances. */
export interface InstSingle {
  lod?: undefined;
  lvl: AtlasLevel;
  /** Indices an instance. */
  count: number;
  /** The material it is drawn with (applyPlant tags it). */
  mat?: string;
  u: InstUniforms;
  instances: number;
  kind?: number;
  /** Growth playback: each instance's appear year, in the order drawn. */
  appear?: Float32Array;
  anch?: InstAnchor;
  /** Its instances packed (InstanceTexels): their texels an instance, and their first texel in the plant's texture (InstanceBatch). */
  pk: Uint32Array;
  stride: number;
  /** Where its instances' tube points are (InstanceTexels' AttachIn). */
  attachIn: number;
  base: number;
  prune?: undefined;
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
  /** Its instances packed (InstanceTexels; in appear order with years), and their texels an instance. */
  src: Uint32Array;
  stride: number;
  attachIn: number;
  /** Sorted for the camera's view (0) and the sun's (1). */
  slots: InstSlot[];
  u: InstUniforms;
  /** Growth playback: each instance's years (appear, gone) and lifespan class. */
  la: Float32Array | null;
  lg: Float32Array | null;
  lc: Uint8Array | null;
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
 * A set's instances as the instances' texture holds them (VsInst): each its 24-byte record
 * (InstanceSet.instances), then its bend (or in growth playback, for a set with no bend,
 * its years: lifeMode 1) and its times, in 4 words; then, for a set with a crop move, that
 * (snorm16 x 3) in a third texel, with its turn under the crop (InstanceSet.loadTurn, snorm16
 * x 3) in the rest of it: x in the move's z word's high half, y and z in the fourth word. 0
 * where a stream is absent. The tube point each instance rides (InstanceSet.attachPoint) in
 * a word its set leaves free, so most sets keep two texels an instance: `attachIn` (AttachIn)
 * says which.
 */
export function InstanceTexels(d: InstData, n: number): { words: Uint32Array; stride: number; attachIn: number } {
  const view = (a: ArrayBufferView | null | undefined) => (a ? new DataView(a.buffer, a.byteOffset, a.byteLength) : null);
  const rec = view(d.rec) as DataView, slot = view(d.bend || d.life), time = view(d.time), load = d.load || null, turn = d.turn || null, attach = d.attach || null;
  const attachIn = !attach ? AttachIn.None : !time ? AttachIn.Time : !slot ? AttachIn.Bend : AttachIn.Third;
  const stride = load || turn || attachIn === AttachIn.Third ? 3 : 2, W = stride * 4, words = new Uint32Array(n * W), at = [0, 7, 6, 10][attachIn];
  for (let j = 0; j < n; j++) {
    const o = j * W;
    for (let k = 0; k < 6; k++) words[o + k] = rec.getUint32(j * 24 + k * 4, true);
    if (slot) words[o + 6] = slot.getUint32(j * 4, true);
    if (time) words[o + 7] = time.getUint32(j * 4, true);
    if (load) {
      words[o + 8] = (load[j * 3] & 0xffff) | ((load[j * 3 + 1] & 0xffff) << 16);
      words[o + 9] = load[j * 3 + 2] & 0xffff;
    }
    if (turn) {
      words[o + 9] |= (turn[j * 3] & 0xffff) << 16;
      words[o + 11] = (turn[j * 3 + 1] & 0xffff) | ((turn[j * 3 + 2] & 0xffff) << 16);
    }
    if (attach) words[o + at] = attach[j];
  }
  return { words, stride, attachIn };
}

/** Where an instance's tube point is in its texels (VsInst): none, its times' word or its bend's (a set without), or the third texel's third word. */
export const enum AttachIn { None = 0, Time = 1, Bend = 2, Third = 3 }

/** Packed instances into the plant's instances' texture from its texel `base` (a row's first). */
export function UploadTexels(words: Uint32Array, base: number) {
  const gl = scene.gl, B = scene.instBatch;
  if (!B || !words.length) return;
  const texels = words.length / 4, full = Math.floor(texels / InstTexW), rest = texels - full * InstTexW, H = B.layerRows;
  gl.activeTexture(gl.TEXTURE0 + InstUnit);
  // (a row in its texture: the first's before B.split, the second's from there)
  const place = (row: number) => {
    const second = row >= B.split, r = second ? row - B.split : row;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, second ? B.tex2 : B.tex);
    return { y: r % H, layer: Math.floor(r / H), left: (second ? Infinity : B.split - row) };
  };
  // (the whole rows a layer at a time: a set may run on from one layer, or texture, into the next)
  for (let row = base / InstTexW, done = 0; done < full;) {
    const at = place(row), n = Math.min(full - done, H - at.y, at.left);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, at.y, at.layer, InstTexW, n, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, words.subarray(done * InstTexW * 4, (done + n) * InstTexW * 4));
    row += n; done += n;
  }
  if (rest) {
    const at = place(base / InstTexW + full);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, at.y, at.layer, rest, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, words.subarray(full * InstTexW * 4));
  }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, B.tex);
  gl.activeTexture(gl.TEXTURE0);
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
    // (bendMax, loadOffsetMax, loadTurnMax: there with their streams)
    swayMax: set.swayMax, normalUp: set.normalUp, pigmentMax: set.pigmentMax || 0, bendMax: set.bend ? set.bendMax as number : 0, loadMax: set.loadOffset ? set.loadOffsetMax as number : 0, turnMax: set.loadTurn ? set.loadTurnMax || 0 : 0, tMin: tm, tRange: tr, tStream: set.timeline ? 1 : 0,
    lifeMode: LifeMode(set), lifeMax: set.lifeMax || 0, foliage: set.tkind === 'leaf' && !set.litter, cluster: set.tkind === 'cluster', swells: !!set.swells, ripeNod: set.ripeNod || 0, sizeAtSet: set.sizeAtSet || 0,   // (a needle instance is a shoot's segment: scaled, its shoot would gap; it keeps its size)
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

/** The tube point each instance moves with in the wind (InstanceSet.attachPoint): with the plant's tubes on the GPU. */
const attachOf = (set: InstSet) => (set.attachPoint && set.tubes && set.tubes.tubeCount ? set.attachPoint : null);

/** A level of the set's (null where it has none), its share of the instances empty until the first sort. */
function lodOf(set: InstSet, t: TemplateMesh | null, level: number, prune?: number): InstLod | null {
  const lvl = AtlasLevelOf(t);
  if (!lvl) return null;
  const place = set.cards && level >= set.cards.fromLevel ? set.cardPlace : undefined;
  if (place) lvl.uvRect = place.rect;
  const card = place ? place.layer : undefined;
  return { lvl, count: lvl.count, kind: set.timelineKind ? (set.timelineKind === 'fruit' ? 2 : 1) : undefined, prune, card };
}

// The leaf cards' masks (LeafCards.mask) on the GPU: packed in rows into the layers of an
// array texture, each at its own size in a rectangle a whole number of CardAlign texels (so
// its mip levels down to CardMips - 1 hold it alone, without its neighbours'). Each smaller
// mip level's alpha is scaled so as much of it passes the alpha test as of the full level (a
// mip level's mean alpha falls under the cutoff where leaves are sparse: a compound leaf or a
// cluster's mask would fade away at a distance); its RGB (the leaves' normals) the mean of
// the covered texels' normals above it
const CardMips = 6, CardAlign = 1 << (CardMips - 1);
/** A layer's widest (a card's u then keeps 1 / 4 of a texel's place, over UScale) and tallest (beyond a mask's own height). */
const CardLayerW = 256, CardLayerMaxH = 4096;
/** A mask's layer in CardMaskTexture and its rectangle there (u0, v0, du, dv over the layer). */
export interface CardPlace { layer: number; rect: readonly [number, number, number, number] }
let cardTexture: WebGLTexture | null = null;
/** The masks' array texture (CardUnit), made by UploadCardMasks; null: none. */
export const CardMaskTexture = () => cardTexture;
/** Puts the masks in one array texture for an alpha test at `cutoff`, replacing the last one; each mask's place there. */
export function UploadCardMasks(masks: LeafCards[], cutoff: number): Map<LeafCards, CardPlace> {
  const gl = scene.gl;
  if (cardTexture) gl.deleteTexture(cardTexture);
  cardTexture = null;
  const places = new Map<LeafCards, CardPlace>();
  if (!masks.length) return places;
  const up = (x: number) => Math.ceil(x / CardAlign) * CardAlign;
  // (rows of rectangles, the tallest first; a row's height its first's)
  const order = masks.map((_, k) => k).sort((a, b) => up(masks[b].mask.height) - up(masks[a].mask.height) || a - b);
  const pack = (W: number, H: number) => {
    const at: { layer: number; x: number; y: number }[] = [];
    let layer = 0, x = 0, y = 0, rowH = 0;
    for (const k of order) {
      const rw = up(masks[k].mask.width), rh = up(masks[k].mask.height);
      if (x + rw > W) { x = 0; y += rowH; rowH = 0; }
      if (y + rh > H) { layer++; x = 0; y = 0; rowH = 0; }
      at[k] = { layer, x, y };
      x += rw; rowH = Math.max(rowH, rh);
    }
    return { at, layers: layer + 1, W, H, texels: (layer + 1) * W * H };
  };
  // the layer's size of those tried that holds the masks in the fewest texels
  const widest = Math.max(...masks.map(c => up(c.mask.width))), tallest = Math.max(...masks.map(c => up(c.mask.height)));
  const most = Math.max(tallest, Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, CardLayerMaxH));
  let best: ReturnType<typeof pack> | null = null;
  for (const W of [widest, Math.max(widest, CardLayerW)])
    for (const H of [tallest, 2 * tallest, 4 * tallest, CardLayerMaxH / 2, CardLayerMaxH]) {
      if (H < tallest || H > most) continue;
      const p = pack(W, H);
      if (!best || p.texels < best.texels || (p.texels === best.texels && p.layers < best.layers)) best = p;
    }
  const { at, layers, W, H } = best!;
  const cut = cutoff * 255, t = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0 + CardUnit);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, CardMips, gl.RGBA8, W, H, layers);
  const passing = (alpha: Float32Array, scale: number) => {
    let n = 0;
    for (let k = 0; k < alpha.length; k++) if (alpha[k] * scale >= cut) n++;
    return n / alpha.length;
  };
  masks.forEach((c, k) => {
    const mw = c.mask.width, mh = c.mask.height, px = c.mask.pixels, { x: rx, y: ry } = at[k];
    let lw = up(mw), lh = up(mh);
    places.set(c, { layer: at[k].layer, rect: [rx / W, ry / H, mw / W, mh / H] });
    // (the full level: the mask in its rectangle's corner, the rest bare; the normals, -1 .. 1, by alpha)
    let alpha = new Float32Array(lw * lh), normal = new Float32Array(lw * lh * 3);
    for (let yy = 0; yy < mh; yy++)
      for (let xx = 0; xx < mw; xx++) {
        const o = (yy * mw + xx) * 4, d = yy * lw + xx, a = px[o + 3];
        alpha[d] = a;
        for (let ch = 0; ch < 3; ch++) normal[d * 3 + ch] = (px[o + ch] / 127.5 - 1) * a;
      }
    const covered = passing(alpha, 1);
    for (let level = 0; level < CardMips; level++) {
      if (level > 0) {
        // (a 2 × 2 box of the level above, unscaled)
        const nw = lw >> 1, nh = lh >> 1, next = new Float32Array(nw * nh), nextNormal = new Float32Array(nw * nh * 3);
        for (let yy = 0; yy < nh; yy++)
          for (let xx = 0; xx < nw; xx++)
            for (const s of [2 * yy * lw + 2 * xx, 2 * yy * lw + 2 * xx + 1, (2 * yy + 1) * lw + 2 * xx, (2 * yy + 1) * lw + 2 * xx + 1]) {
              next[yy * nw + xx] += alpha[s] / 4;
              for (let ch = 0; ch < 3; ch++) nextNormal[(yy * nw + xx) * 3 + ch] += normal[s * 3 + ch] / 4;
            }
        alpha = next; normal = nextNormal; lw = nw; lh = nh;
      }
      // the scale whose share passing is the full level's (bisection: the share grows with it)
      let lo = 0.25, hi = 16;
      for (let s = 0; s < 20; s++) {
        const mid = Math.sqrt(lo * hi);
        if (passing(alpha, mid) < covered) lo = mid; else hi = mid;
      }
      const scale = level === 0 ? 1 : hi, texels = new Uint8Array(lw * lh * 4);
      for (let s = 0; s < alpha.length; s++) {
        const nx = normal[s * 3], ny = normal[s * 3 + 1], nz = normal[s * 3 + 2], len = Math.hypot(nx, ny, nz);
        const n = len > 1e-6 ? [nx / len, ny / len, nz / len] : [0, 0, 1];
        for (let ch = 0; ch < 3; ch++) texels[s * 4 + ch] = Math.round((n[ch] + 1) * 127.5);
        texels[s * 4 + 3] = Math.min(255, Math.round(alpha[s] * scale));
      }
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, rx >> level, ry >> level, at[k].layer, lw, lh, 1, gl.RGBA, gl.UNSIGNED_BYTE, texels);
    }
  });
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  gl.activeTexture(gl.TEXTURE0);
  cardTexture = t;
  return places;
}

/** A set's levels (needles, leaves), each a share of its instances sorted for the view */
export function UploadLods(set: InstSet): InstLodSet {
  const lods: (InstLod | null)[] = set.lods.map((t, L) => lodOf(set, t, L));
  const n = set.count, { P, Sc } = decodePlaces(set);
  // each stream: the set's array, its share per instance, and the sorted copy
  const all: [InstStreamKey, StreamArray | null | undefined, number][] = [['rec', withAppearByte(set), 24], ['bend', set.bend, 4], ['load', set.loadOffset, 3], ['turn', set.loadTurn, 3], ['time', set.timeline, 4], ['life', lifeStream(set), 2], ['attach', attachOf(set), 1]];
  const streams = all
    .filter((s): s is [InstStreamKey, StreamArray, number] => !!s[1]).map(([k, a, per]) => ({ k, src: a, per }));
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
  // (packed as the texture holds them: copied an instance at a time in the sort)
  const by = (k: InstStreamKey) => { const st = streams.find(x => x.k === k); return st ? st.src : null; };
  const { words: src, stride, attachIn } = InstanceTexels({ rec: by('rec') as Uint8Array, bend: by('bend') as Uint8Array | null, life: by('life') as Uint16Array | null, load: by('load') as Int16Array | null, turn: by('turn') as Int16Array | null, time: by('time') as Uint8Array | null, attach: by('attach') as Uint32Array | null }, n);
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
    lods.push(lods[L] ? lodOf(set, set.lods[L], L, Math.SQRT2 ** q) : null);   // (its size: a share of 2^-q keeps the area)
  }
  return { lod: true, set, lods, nReal, prunes, last, P: P2, Sc: Sc2, src, stride, attachIn, u: SetUniforms(set), la, lg, lc, reach, give,
    slots: [0, 1].map(() => ({ pk: new Uint32Array(0), base: 0, shares: lods.map(() => ({ instances: 0, at0: 0, parts: null })), view: null, job: null })) };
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
/**
 * ... or this share of the last frame's time, where that is more (up to SortMaxMs): at a
 * frame a second (a larch's 400,000 needle tufts) 4 ms a frame took some 100 frames to
 * sort, and the tufts were drawn at the far view's widened needles, one triangle as wide
 * as long, until then (a close-up after a zoom).
 */
export const SortShare = 0.25, SortMaxMs = 250;
export const SortBudgetMs = (frameMs: number) => Math.min(SortMaxMs, Math.max(SortMs, SortShare * frameMs));

/** Starts a sort of the set's instances for the view. */
export function SortStart(nm: InstLodSet, sl: InstSlot, view: View, pxPerRad: number) {
  const NC = nm.lc ? Nlc : 1;
  // (one more level after the set's: those out of view, not drawn)
  sl.job = { view, F: CullFrustum(view), pxPerRad, NC, j: 0, phase: 0, cnt: new Array<number>((nm.lods.length + 1) * NC).fill(0), lv: new Uint16Array(nm.set.count), fill: null, at: null };
}

/** runs up to `budget` instances of the job; returns how many it ran */
export function SortStep(nm: InstLodSet, sl: InstSlot, budget: number) {
  const J = sl.job as InstJob;   // (started: SortStart)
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
      else if (!InFrustum(F, P[j * 3], P[j * 3 + 1], P[j * 3 + 2], Sc[j] * nm.reach + nm.give + (nm.attachIn ? scene.windGive : 0))) L = !nm.prunes ? nm.last : ((j * Phi) % 1) < 2 ** -PruneSteps ? KR + nm.last * PruneSteps + PruneSteps - 1 : K;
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
  // (its packed instances made here, and let go once on the GPU: a plant's slots would
  // otherwise hold twice its instances on the page for nothing between sorts)
  if (sl.pk.length !== nm.src.length) sl.pk = new Uint32Array(nm.src.length);
  const W = nm.stride * 4, src = nm.src, pk = sl.pk;
  for (; J.j < n && done < budget; J.j++, done++) {
    const j = J.j, to = fill[lv[j]]++, f = j * W, t = to * W;
    for (let e = 0; e < W; e++) pk[t + e] = src[f + e];
    if (app && gone && la && lg) {
      app[to] = la[j];
      gone[to] = lg[j];
    }
  }
  if (J.j < n) return done;
  UploadTexels(sl.pk, sl.base);
  sl.pk = new Uint32Array(0);
  nm.lods.forEach((lod, L) => {
    if (!lod) return;
    const m = sl.shares[L], a0 = at[L * NC], nL = at[L * NC + NC - 1] + cnt[L * NC + NC - 1] - a0;   // (the level's classes: one run)
    m.at0 = a0;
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
  });
  sl.view = J.view;
  sl.job = null;
  if (sl === nm.slots[1]) scene.shadowVer++;   // (the sun's: what its volume shows)
  return done;
}

/**
 * A level's instances to draw at growth time g: a [first, end) range of its share per
 * lifespan class (one range of all without years)
 */
export function DrawRanges(m: InstShare, g: number): [number, number][] {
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
function PickStart(nm: InstLodSet, sl: InstSlot, view: View, pxPerRad: number) {
  const gl = scene.gl, prog = scene.progInstPick, set = nm.set, n = set.count;
  if (!prog) return false;
  if (!sl.pick) {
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
    sl.pick = { vao, inBuf, outBuf, sync: null, view: null, pxPerRad: 0, frames: 0 };
  }
  const pk = sl.pick, F = CullFrustum(view), u = (k: string) => Loc(prog, k);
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
  gl.uniform1f(u('uGive'), nm.give + (nm.attachIn ? scene.windGive : 0));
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
export function PickLods(nm: InstLodSet, sl: InstSlot, view: View, pxPerRad: number, moved: number) {
  const gl = scene.gl, pk = sl.pick;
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
      SortStart(nm, sl, pk.view as View, pk.pxPerRad);
      (sl.job as InstJob).pick = levels;
    } else scene.progInstPick = null;   // (failed, or never signalled: picked here from now on)
    return;
  }
  if (sl.view && !sl.job && nm.set.count >= PickMin && ViewMoved(view, sl.view) >= moved) PickStart(nm, sl, view, pxPerRad);
}

/** A slot's levels still being picked or sorted in some set (what was drawn of them is not yet their last). */
export const SlotsBusy = (meshes: readonly (InstMesh | null)[], slot: number) =>
  meshes.some(im => im && im.lod && (im.slots[slot].job || im.slots[slot].pick?.sync));

/** Frees a set's pick. */
export function DeletePick(nm: InstLodSet) {
  const gl = scene.gl;
  for (const sl of nm.slots) {
    const pk = sl.pick;
    if (!pk) continue;
    if (pk.sync) gl.deleteSync(pk.sync);
    gl.deleteVertexArray(pk.vao);
    gl.deleteBuffer(pk.inBuf);
    gl.deleteBuffer(pk.outBuf);
    sl.pick = undefined;
  }
}

/**
 * the view: sorted again once it has moved `moved` (ViewMoved; the first sort at once,
 * later ones as a job, a share each frame); returns the instances sorted this frame.
 * (What it culled is drawn sparse and coarse meanwhile: never a stall to catch up)
 */
export function BucketLods(nm: InstLodSet, sl: InstSlot, view: View, pxPerRad: number, moved: number) {
  if (!sl.view) {
    SortStart(nm, sl, view, pxPerRad);
    return SortStep(nm, sl, Infinity);
  }
  if (!sl.job && !(sl.pick && sl.pick.sync) && ViewMoved(view, sl.view) >= moved) SortStart(nm, sl, view, pxPerRad);
  let k = 0;
  while (sl.job && performance.now() < scene.jobUntil) k += SortStep(nm, sl, 4096);
  return k;
}

/** A template drawn at one level with all its instances (InstanceSet's streams) */
export function UploadInstanced(set: InstSet): InstMesh | null {
  if (set.lods.length > 1 && set.count > 0) return UploadLods(set);
  const lvl = AtlasLevelOf(set.lods[0]);
  if (!lvl || set.count === 0) return null;
  const m: InstSingle = { lvl, count: lvl.count, u: SetUniforms(set), instances: set.count, pk: new Uint32Array(0), stride: 2, attachIn: 0, base: 0 };
  // growth playback: in the order they appear, so those there by the growth time are a
  // prefix, drawn alone (the vertex shader hides the gone among them)
  let data: InstData = { rec: withAppearByte(set), bend: set.bend, load: set.loadOffset, turn: set.loadTurn, time: set.timeline, life: set.life, attach: attachOf(set) };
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
    data = { rec: perm(data.rec, 24) as Uint8Array, bend: perm(data.bend, 4), load: perm(data.load, 3), turn: perm(data.turn, 3), time: perm(data.time, 4), life: perm(data.life, 2), anchor: perm(set.anchorTube, 1) || undefined, attach: perm(data.attach, 1) };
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
    const anchors: number[][] = [];
    for (let k = 0; k < n; k++) {
      const p = [0, 1, 2].map(a => set.positionMin[a] + dv.getUint16(k * 24 + a * 2, true) / 65535 * set.positionRange[a]);
      for (let a = 0; a < 3; a++) dv.setUint16(k * 24 + a * 2, Math.round((p[a] - lo[a]) / rng[a] * 65535), true);
      anchors.push(p);
    }
    data.rec = rec;
    m.anch = { rec, dv, lo, rng, base: anchors, tube: data.anchor || set.anchorTube, ts, at: null };
  }
  const { words, stride, attachIn } = InstanceTexels(data, set.count);
  m.pk = words;
  m.stride = stride;
  m.attachIn = attachIn;
  // flowers, fruit and leaves: their times (a fruit's ripe colour is its second key, 6)
  if (set.timelineKind) m.kind = set.timelineKind === 'fruit' ? 2 : 1;
  if (m.anch) { m.u = { ...m.u, posMin: m.anch.lo, posRange: m.anch.rng }; }
  return m;
}

/**
 * The anchored instances of a set moved to growth time g: by tip(g) - tip(age), each
 * tube's shift found once (the tip at the age kept)
 */
export function MoveAnchored(m: InstSingle, g: number) {
  const A = m.anch;
  if (!A || A.at === g) return;
  A.at = g;
  const top = A.ts.growth ? A.ts.growth.age : 0;
  if (!A.topTip) A.topTip = new Map();
  const topTip = A.topTip;
  const shifts = new Map<number, number[]>(), a = [0, 0, 0], ZERO = [0, 0, 0];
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
  }
  const W = m.stride * 4;
  for (let k = 0; k < base.length; k++) for (let q = 0; q < 6; q++) m.pk[k * W + q] = dv.getUint32(k * 24 + q * 4, true);
  UploadTexels(m.pk, m.base);
  scene.shadowVer++;
}

/**
 * The plant's instances on the GPU, every set's in a few draws (VsInst): its templates'
 * levels in one atlas (one vertex buffer, interleaved, and one index buffer, each level's
 * indices offset to its vertices), its instances in one texture (each set from a row's
 * start, a LOD set's sorted for the view in place), and a table of the draws' settings
 * (a set's ranges and a level's, where its instances start) filled each pass.
 */
export interface InstBatch {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  /** The instances' textures (texture arrays: InstTexW wide, layerRows rows a layer): the rows before split, and the rest (InstTexBytes). */
  tex: WebGLTexture;
  tex2: WebGLTexture;
  split: number;
  layerRows: number;
  /** The draw table's buffer and the entries it can hold at a binding (its block's size). */
  ubo: WebGLBuffer;
  cap: number;
  /** A binding's bytes, a whole number of UNIFORM_BUFFER_OFFSET_ALIGNMENT. */
  chunkBytes: number;
  /** WEBGL_multi_draw where there is one. */
  multi: WEBGL_multi_draw | null;
}

let atlasLevels = new Map<TemplateMesh, AtlasLevel>();
/** A template's level in the atlas being made (InstanceBatchStart, InstanceBatchEnd); null where it has no triangles. */
export function AtlasLevelOf(t: TemplateMesh | null | undefined): AtlasLevel | null {
  if (!t || t.index.length === 0) return null;
  let l = atlasLevels.get(t);
  if (!l) {
    l = {
      tm: t, offset: 0, count: t.index.length, keys: t.color3 ? 3 : (t.color2 ? 2 : 1), vtime: t.timeline ? 1 : 0,
      tpl: {
        posMin: t.positionMin, posRange: t.positionRange, colorMax: t.colorMax, flutter: [t.windMin[1], t.windRange[1]],
        tMin: t.timelineMin || [0, 0, 0, 0], tRange: t.timelineRange || [0, 0, 0, 0],
      },
    };
    atlasLevels.set(t, l);
  }
  return l;
}

/** Before a plant's sets are made (UploadInstanced): a new atlas. */
export function InstanceBatchStart() {
  atlasLevels = new Map();
}

/** The atlas's vertex's bytes: position (unorm16 x 3), normal (snorm8 x 2), AO, colour, wind, a byte spare, timeline, the second and third colour keys (unorm8), 2 spare, uv (unorm16 x 2, clamped to 0 .. 1). */
const AtlasStride = 32;

/** After a plant's sets are made: the atlas, the instances' texture and the draw table on the GPU, and the single sets' instances in it. */
export function InstanceBatchEnd(meshes: (InstMesh | null)[]) {
  const gl = scene.gl;
  DeleteInstanceBatch();
  const levels = [...atlasLevels.values()];
  let nv = 0, ni = 0;
  for (const l of levels) {
    nv += l.tm.position.length / 3;
    ni += l.count;
  }
  const vb = new ArrayBuffer(Math.max(1, nv) * AtlasStride), v8 = new Uint8Array(vb), v16 = new Uint16Array(vb), ib = new Uint32Array(Math.max(1, ni));
  let v0 = 0, i0 = 0;
  for (const l of levels) {
    const t = l.tm, n = t.position.length / 3;
    for (let k = 0; k < n; k++) {
      const o = (v0 + k) * AtlasStride;
      for (let c = 0; c < 3; c++) v16[o / 2 + c] = t.position[k * 3 + c];
      v8[o + 6] = t.normal[k * 2] & 255;
      v8[o + 7] = t.normal[k * 2 + 1] & 255;
      v8[o + 8] = t.ao[k];
      for (let c = 0; c < 3; c++) {
        v8[o + 9 + c] = t.color[k * 3 + c];
        v8[o + 12 + c] = t.wind[k * 3 + c];
        if (t.color2) v8[o + 20 + c] = t.color2[k * 3 + c];
        if (t.color3) v8[o + 23 + c] = t.color3[k * 3 + c];
      }
      if (t.timeline) for (let c = 0; c < 4; c++) v8[o + 16 + c] = t.timeline[k * 4 + c];
      // (u over UScale: a corolla tube's runs round it to its lobe count; MeshStream.uv)
      for (let c = 0; c < 2; c++) {
        const uv = t.uvMin[c] + t.uv[k * 2 + c] / 65535 * t.uvRange[c], r = l.uvRect;
        v16[o / 2 + 14 + c] = Math.round(Math.min(1, Math.max(0, (r ? r[c] + uv * r[c + 2] : uv) / (c ? 1 : UScale))) * 65535);
      }
    }
    for (let q = 0; q < l.count; q++) ib[i0 + q] = t.index[q] + v0;
    l.offset = i0 * 4;
    v0 += n;
    i0 += l.count;
  }
  const vao = gl.createVertexArray()!, vbo = gl.createBuffer()!, ibo = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vb, gl.STATIC_DRAW);
  const attr = (loc: number, size: number, type: number, off: number) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, true, AtlasStride, off);
  };
  attr(0, 3, gl.UNSIGNED_SHORT, 0);
  attr(1, 2, gl.BYTE, 6);
  attr(2, 1, gl.UNSIGNED_BYTE, 8);
  attr(3, 3, gl.UNSIGNED_BYTE, 9);
  attr(4, 3, gl.UNSIGNED_BYTE, 12);
  attr(5, 4, gl.UNSIGNED_BYTE, 16);
  attr(6, 3, gl.UNSIGNED_BYTE, 20);
  attr(15, 3, gl.UNSIGNED_BYTE, 23);
  attr(7, 2, gl.UNSIGNED_SHORT, 28);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ib, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  // the instances' texture: each set from a row's start
  let rows = 0;
  for (const im of meshes) for (const r of im ? (im.lod ? im.slots : [im]) : []) {
    r.base = rows * InstTexW;
    rows += Math.ceil((im!.lod ? (im as InstLodSet).src.length : r.pk.length) / 4 / InstTexW);
  }
  const tex = gl.createTexture()!;
  gl.activeTexture(gl.TEXTURE0 + InstUnit);
  // (as many rows a layer as the device allows, the rest on further layers)
  // (past InstTexBytes, its rows halved between two; as many rows a layer as the device
  // allows, the layers evened out so the last is not mostly empty)
  rows = Math.max(1, rows);
  const split = rows * InstTexW * 16 > InstTexBytes ? Math.ceil(rows / 2) : rows, most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const layers = Math.ceil(split / most), layerRows = Math.ceil(split / layers);
  const tex2 = gl.createTexture()!;
  ([[tex, split, InstUnit], [tex2, Math.max(1, rows - split), InstUnit2]] as const).forEach(([t, n, unit]) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32UI, InstTexW, Math.min(n, layerRows), Math.ceil(n / layerRows));
  });
  gl.activeTexture(gl.TEXTURE0);
  const B = scene.instBatchGpu;
  scene.instBatch = { vao, vbo, ibo, tex, tex2, split, layerRows, ubo: gl.createBuffer()!, cap: B.cap, chunkBytes: B.chunkBytes, multi: B.multi };
  for (const im of meshes) if (im && !im.lod) UploadTexels(im.pk, im.base);
}

/** Frees the plant's batch (and the sets' picks). */
export function DeleteInstanceBatch() {
  const gl = scene.gl, B = scene.instBatch;
  if (!B) return;
  gl.deleteVertexArray(B.vao);
  gl.deleteBuffer(B.vbo);
  gl.deleteBuffer(B.ibo);
  gl.deleteTexture(B.tex);
  gl.deleteTexture(B.tex2);
  gl.deleteBuffer(B.ubo);
  scene.instBatch = null;
}

/** What the draws of a pass depend on (InstanceDraws). */
export interface InstPass {
  /** The growth time, the leaves' size for it, a twig cluster's growing-in span, the plant's years. */
  g: number;
  leafK: number;
  growIn: number;
  years: number;
  playback: boolean;
  /** The instances out of the view hidden (the camera's pass). */
  cull: boolean;
}

const entryFloats = DrawVec4s * 4;

/** The camera pass's hairs (Material.hairs): a material's, the view's pixels a radian, and the eye. */
export interface HairPass {
  of: (mat: string) => { lengthM: number; cover01: number; color: readonly number[] } | null | undefined;
  pxPerRad: number;
  eye: readonly number[];
}

/**
 * Shells blended over the surface and the shells under them, by the share of the pixel their
 * hairs cover (the destination's alpha kept), without writing depth; or back to opaque.
 */
export function HairBlend(on: boolean): void {
  const gl = scene.gl;
  if (on) {
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false);
  } else {
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
}

/** How far an organ's surface may lie from its instance's place (m): the bound's margin for its hairs. */
const HairReach = 0.15;

/**
 * The shells hairs lengthM long are drawn in, over a bound (lo, the size: m): one a pixel of
 * their length where it is nearest the eye, two at least; none where they are under 0.75 of a
 * pixel there (ShellGlsl draws none either).
 */
export function HairShellsOver(lengthM: number, H: HairPass, lo: readonly number[], size: readonly number[]): number {
  let d2 = 0;
  for (let k = 0; k < 3; k++) {
    const e = H.eye[k], a = lo[k] - HairReach, b = lo[k] + size[k] + HairReach;
    const out = e < a ? a - e : e > b ? e - b : 0;
    d2 += out * out;
  }
  const px = lengthM / Math.max(0.01, Math.sqrt(d2)) * H.pxPerRad;
  // (under six pixels the shader draws a veil, which shows no depth between more than two shells;
  // over it strands, a shell every two pixels of them)
  return px < 0.75 ? 0 : px < 6 ? 2 : Math.min(HairShells, Math.ceil(px / 2));
}

/**
 * A pass's instances: the draw table's entries, a material's together, each a level's run of
 * instances (a single set's: those there by the growth time; a LOD set's level: its runs
 * for the growth time, DrawRanges); each material drawn with `setMat` and then its entries in
 * multi-draws of up to the table's entries a binding (or one by one). Returns the triangles.
 */
export function DrawInstances(prog: WebGLProgram, meshes: (InstMesh | null)[], P: InstPass, slot: number, setMat: (name: string | undefined) => void, hairs?: HairPass): number {
  const gl = scene.gl, B = scene.instBatch;
  if (!B) return 0;
  type E = { lvl: AtlasLevel; n: number; fine: boolean; u: InstUniforms };
  const groups = new Map<string, { im: InstMesh; m: InstLod | InstSingle; first: number; n: number; fine: boolean }[]>();
  const groupOf = (mat: string) => {
    const list = groups.get(mat) || [];
    groups.set(mat, list);
    return list;
  };
  for (const im of meshes) {
    if (!im) continue;
    if (im.lod) {
      const sl = im.slots[slot];
      im.lods.forEach((m, L) => {
        const sh = sl.shares[L];
        if (!m || !sh.instances) return;
        // (a card level: the cards' material, alpha tested)
        const list = groupOf(m.card !== undefined ? 'leafCards' : im.mat || '');
        for (const [r0, r1] of DrawRanges(sh, P.g)) list.push({ im, m, first: sl.base + (sh.at0 + r0) * im.stride, n: r1 - r0, fine: L === 0 });
      });
    } else {
      const list = groupOf(im.mat || '');
      let nI = im.instances;
      if (im.appear) {
        let lo = 0, hi = nI;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (im.appear[mid] <= P.g) lo = mid + 1;
          else hi = mid;
        }
        nI = lo;
      }
      if (nI) list.push({ im, m: im, first: im.base, n: nI, fine: true });
    }
  }
  // the table: each material from a binding's start
  const per = B.chunkBytes / 4;
  let chunks = 0;
  for (const list of groups.values()) chunks += Math.ceil(list.length / B.cap);
  if (!chunks) return 0;
  const table = new Float32Array(chunks * per);
  const runs: { mat: string; chunk: number; list: E[] }[] = [];
  let c = 0;
  for (const [mat, list] of groups) {
    for (let k0 = 0; k0 < list.length; k0 += B.cap, c++) {
      const run: E[] = [];
      list.slice(k0, k0 + B.cap).forEach((d, k) => {
        const f = c * per + k * entryFloats, u = d.im.u, l = d.m.lvl, t = l.tpl, im = d.im;
        const leafScale = (u.foliage && P.playback ? P.leafK : 1) * (d.m.prune || 1);
        table.set(u.posMin, f); table[f + 3] = u.swayMax;
        table.set(u.posRange, f + 4); table[f + 7] = u.normalUp;
        table.set(u.colRange, f + 8); table.set(u.phRange, f + 10);
        table.set(u.tMin, f + 12);
        table.set(u.tRange, f + 16);
        table[f + 20] = u.bendMax; table[f + 21] = u.loadMax; table[f + 22] = u.tStream; table[f + 23] = u.lifeMode;
        table[f + 24] = u.lifeMax; table[f + 25] = leafScale; table[f + 26] = u.cluster && P.playback ? P.growIn : 0; table[f + 27] = u.swells && P.playback ? P.years : 0;
        table.set(t.posMin, f + 28); table[f + 31] = t.colorMax;
        table.set(t.posRange, f + 32); table[f + 35] = l.vtime;
        table.set(t.tMin, f + 36);
        table.set(t.tRange, f + 40);
        table.set(t.flutter, f + 44); table[f + 46] = d.m.kind || 0; table[f + 47] = l.keys;
        table[f + 48] = P.cull && im.lod ? im.reach * Math.max(1, leafScale) : -1; table[f + 49] = im.lod ? im.give + (im.attachIn ? scene.windGive : 0) : 0;
        table[f + 50] = d.first; table[f + 51] = im.stride + 4 * im.attachIn;
        table[f + 52] = u.ripeNod; table[f + 53] = u.sizeAtSet; table[f + 54] = u.pigmentMax;
        const card = (d.m as InstLod).card;
        table[f + 55] = card !== undefined ? card : -1;
        table[f + 56] = u.turnMax;
        run.push({ lvl: l, n: d.n, fine: d.fine, u });
      });
      runs.push({ mat, chunk: c, list: run });
    }
  }
  gl.bindBuffer(gl.UNIFORM_BUFFER, B.ubo);
  gl.bufferData(gl.UNIFORM_BUFFER, table, gl.STREAM_DRAW);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  gl.activeTexture(gl.TEXTURE0 + InstUnit);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, B.tex);
  gl.activeTexture(gl.TEXTURE0 + InstUnit2);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, B.tex2);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(Loc(prog, 'uInst'), InstUnit);
  gl.uniform1i(Loc(prog, 'uInst2'), InstUnit2);
  gl.uniform1i(Loc(prog, 'uInstRows'), B.layerRows);
  gl.uniform1i(Loc(prog, 'uInstSplit'), B.split);
  gl.bindVertexArray(B.vao);
  const uBase = Loc(prog, 'uDrawBase');
  let tris = 0, mat: string | null = null;
  for (const r of runs) {
    if (r.mat !== mat) {
      mat = r.mat;
      setMat(mat || undefined);
    }
    gl.bindBufferRange(gl.UNIFORM_BUFFER, DrawsBinding, B.ubo, r.chunk * B.chunkBytes, B.chunkBytes);
    for (const e of r.list) tris += e.lvl.count / 3 * e.n;
    if (B.multi) {
      gl.uniform1i(uBase, 0);
      B.multi.multiDrawElementsInstancedWEBGL(gl.TRIANGLES, r.list.map(e => e.lvl.count), 0, gl.UNSIGNED_INT, r.list.map(e => e.lvl.offset), 0, r.list.map(e => e.n), 0, r.list.length);
    } else r.list.forEach((e, k) => {
      gl.uniform1i(uBase, k);
      gl.drawElementsInstanced(gl.TRIANGLES, e.lvl.count, gl.UNSIGNED_INT, e.lvl.offset, e.n);
    });
  }
  // hairs (Material.hairs) where they are close: the finest levels of the sets near enough
  // again, a shell at a time
  const uShell = hairs ? Loc(prog, 'uShell') : null, uHair = hairs ? Loc(prog, 'uHair') : null;
  if (hairs && uShell && uHair) {
    let drawn = false;
    for (const r of runs) {
      const h = hairs.of(r.mat);
      if (!h) continue;
      const shells = r.list.map(e => (e.fine ? HairShellsOver(h.lengthM, hairs, e.u.posMin, e.u.posRange) : 0));
      if (!shells.some(n => n > 0)) continue;
      setMat(r.mat || undefined);
      mat = r.mat;
      if (!drawn) HairBlend(true);
      drawn = true;
      gl.bindBufferRange(gl.UNIFORM_BUFFER, DrawsBinding, B.ubo, r.chunk * B.chunkBytes, B.chunkBytes);
      gl.uniform4f(uHair, h.color[0], h.color[1], h.color[2], h.cover01);
      // (each set in as many shells as its own nearest hairs' pixels, inner to outer)
      r.list.forEach((e, k) => {
        const n = shells[k];
        if (!n) return;
        gl.uniform1i(uBase, k);
        for (let s = 1; s <= n; s++) {
          gl.uniform4f(uShell, s / n, h.lengthM, hairs.pxPerRad, n);
          gl.drawElementsInstanced(gl.TRIANGLES, e.lvl.count, gl.UNSIGNED_INT, e.lvl.offset, e.n);
        }
      });
    }
    if (drawn) {
      gl.uniform4f(uShell, 0, 0, 0, 0);
      HairBlend(false);
    }
  }
  gl.bindVertexArray(null);
  return tris;
}
