// Verdant's src/verdant-output.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-02.
// @ts-check
// The generator's output (src/verdant-core.js) as api/verdant.d.ts's PlantOutput and
// Templates: meshes as typed arrays, instanced shapes as templates by content id, each
// template sent once per receiver. Used by the worker (src/verdant-worker.js) and by the
// page when it builds without one.
/** @typedef {import('../api/verdant').MeshStream} MeshStream */
/** @typedef {import('../api/verdant').InstanceSet} InstanceSet */
/** @typedef {import('../api/verdant').PlantOutput} PlantOutput */
/** @typedef {import('../api/verdant').Template} Template */
/** @typedef {import('../api/verdant').TemplateId} TemplateId */
/** @typedef {import('../api/verdant').GenerateOptions} GenerateOptions */
/** @typedef {import('./verdant-core-types').CoreMesh} CoreMesh */
/** @typedef {import('./verdant-core-types').CorePlant} CorePlant */
/** @typedef {import('./verdant-core-types').Core} Core */
'use strict';

(() => {
  // ---- FNV-1a 64 (two 32-bit halves; prime 2^40 + 0x1b3) ----
  /** @param {{ hi: number, lo: number }} h @param {Uint8Array} bytes */
  function fnvBytes(h, bytes) {
    let hi = h.hi, lo = h.lo;
    for (let i = 0; i < bytes.length; i++) {
      lo = (lo ^ bytes[i]) >>> 0;
      const t = lo * 0x1b3;                       // < 2^41: exact in a double
      const carry = Math.floor(t / 4294967296);
      hi = (hi * 0x1b3 + carry + ((lo << 8) >>> 0)) >>> 0;
      lo = t >>> 0;
    }
    h.hi = hi; h.lo = lo;
  }
  /** @param {{ hi: number, lo: number }} h @param {string} s */
  const fnvString = (h, s) => fnvBytes(h, new TextEncoder().encode(s));
  /** @param {{ hi: number, lo: number }} h @param {ArrayBufferView} a */
  const fnvView = (h, a) => fnvBytes(h, new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const fnvStart = () => ({ hi: 0xcbf29ce4, lo: 0x84222325 });
  /** @param {{ hi: number, lo: number }} h */
  const fnvHex = (h) => h.hi.toString(16).padStart(8, '0') + h.lo.toString(16).padStart(8, '0');

  const STREAMS = /** @type {const} */ (['position', 'normal', 'uv', 'color', 'color2', 'color3', 'timeline', 'origin', 'loadOffset', 'wind', 'order', 'ao', 'index']);

  /** A core mesh as a MeshStream; the core's arrays are let go as they're copied
   * (generation memory).
   * @param {CoreMesh} m @returns {MeshStream} */
  function stream(m) {
    /** @param {'pos'|'norm'|'uv'|'col'|'wind'|'order'|'ao'} k */
    const f32 = (k) => { const a = Float32Array.from(m[k]); m[k] = []; return a; };
    const index = Uint32Array.from(m.idx); m.idx = [];
    /** @type {MeshStream} */
    const s = {
      vertexCount: m.count, position: f32('pos'), normal: f32('norm'), uv: f32('uv'),
      color: f32('col'), wind: f32('wind'), order: f32('order'), ao: f32('ao'), index
    };
    // keyed colours: the further keys (a fruit's ripe colour; leaves' summer and autumn)
    if (m.colK) {
      s.color2 = Float32Array.from(m.colK[0]);
      if (m.colK[1]) s.color3 = Float32Array.from(m.colK[1]);
      m.colK = null;
    }
    // a per-vertex timeline (meshed leaves: when they fall)
    if (m.tl) { s.timeline = Float32Array.from(m.tl); m.tl = null; }
    // a growing part's origin (stalks: their site)
    if (m.org) { s.origin = Float32Array.from(m.org); m.org = null; }
    // its bend under the full crop (PlantOutput.cropLoad)
    if (m.lo) { s.loadOffset = Float32Array.from(m.lo); m.lo = null; }
    return s;
  }
  /** @param {MeshStream} s @param {Set<ArrayBuffer>} transfer */
  function addBuffers(s, transfer) {
    for (const k of STREAMS) { const a = s[k]; if (a) transfer.add(/** @type {ArrayBuffer} */ (a.buffer)); }
  }

  /** The template's content id: its kind and level-of-detail settings (and a flower's
   * or fruit's timeline kind and collider), then every level's streams, byte for byte.
   * (What only some templates have enters only when present, so the others' ids stay.)
   * @param {Omit<Template, 'id'>} t @returns {TemplateId} */
  function templateId(t) {
    const h = fnvStart();
    fnvString(h, JSON.stringify(/** @type {unknown[]} */ ([t.kind, t.lodKind, t.lodRows || null, t.needleWidth == null ? null : t.needleWidth, t.parts.length])
      .concat(t.lodSize == null ? [] : [t.lodSize])
      .concat(t.timeline == null ? [] : [t.timeline, t.collider || null])));
    for (const p of t.parts) {
      fnvString(h, p.material + ':' + p.lods.length);
      for (const s of p.lods) {
        if (!s) { fnvString(h, 'null'); continue; }
        fnvString(h, 'v' + s.vertexCount);
        for (const k of STREAMS) {
          const a = s[k];
          if ((k === 'color2' || k === 'color3' || k === 'timeline' || k === 'origin') && !a) continue;
          fnvString(h, k + ':' + (a ? a.length : -1)); if (a) fnvView(h, a);
        }
      }
    }
    return fnvHex(h);
  }

  // ---- quantised instance sets (InstanceSet) ----

  const f32Bits = new Float32Array(1), u32Bits = new Uint32Array(f32Bits.buffer);
  /** A float's IEEE half bits (round to nearest even; overflow to infinity).
   * @param {number} v @returns {number} */
  function toHalf(v) {
    f32Bits[0] = v;
    const x = u32Bits[0], sign = (x >>> 16) & 0x8000, e = (x >>> 23) & 0xff, m = x & 0x7fffff;
    if (e === 0xff) return sign | 0x7c00 | (m ? 0x200 : 0);
    const he = e - 127 + 15;
    if (he >= 0x1f) return sign | 0x7c00;
    if (he <= 0) {
      if (he < -10) return sign;
      const mm = m | 0x800000, shift = 14 - he, half = 1 << (shift - 1);
      let r = mm >>> shift;
      const rest = mm & ((1 << shift) - 1);
      if (rest > half || (rest === half && (r & 1))) r++;
      return sign | r;
    }
    let r = (he << 10) | (m >>> 13);
    const rest = m & 0x1fff;
    if (rest > 0x1000 || (rest === 0x1000 && (r & 1))) r++;
    return sign | r;
  }
  /** v over [lo, lo + span] as an unsigned integer of `max` steps (0 when span is 0)
   * @param {number} v @param {number} lo @param {number} span @param {number} max @param {number} [dir] -1 down, 1 up, 0 nearest */
  const unorm = (v, lo, span, max, dir = 0) => {
    if (!(span > 0)) return 0;
    const t = Math.min(1, Math.max(0, (v - lo) / span)) * max;
    return dir < 0 ? Math.floor(t + 1e-9) : dir > 0 ? Math.ceil(t - 1e-9) : Math.round(t);
  };
  /** @param {number} v @param {number} max */
  const snorm = (v, max) => Math.round(Math.min(1, Math.max(-1, v)) * max);
  // InstanceSet.timeline's codes: 0 "always" (a time at or before -1: there from before the
  // year), 255 "never" (the core's 1e9: not decided), 1 .. 254 the set's real times
  const ALWAYS_AT = -1, NEVER_AT = 1e6, TIME_ALWAYS = -2, TIME_NEVER = 3;
  /** @param {number} v */
  const timeKind = (v) => (v <= ALWAYS_AT ? 0 : v >= NEVER_AT ? 255 : -1);
  const STRIDE = 22;                   // the core's instances (verdant-core.js, addLeafInstance)

  /**
   * One InstanceSet from the core's instances of one template and normal up-bias.
   * @param {TemplateId} template
   * @param {{ inst: number[], j: number, tl: number[] | null, lo: number[] | null }[]} rows
   * @param {boolean} timed  the template has a timeline
   * @param {boolean} bends  flowers and fruit: their droop is kept (leaves are placed rigid)
   * @param {number} normalUp
   * @param {Set<ArrayBuffer>} transfer
   * @returns {InstanceSet}
   */
  function quantiseSet(template, rows, timed, bends, normalUp, transfer) {
    const n = rows.length;
    const lo3 = [Infinity, Infinity, Infinity], hi3 = [-Infinity, -Infinity, -Infinity];
    let cLo = Infinity, cHi = -Infinity, swayMax = 0, pLo = Infinity, pHi = -Infinity, bendMax = 0, loadMax = 0;
    for (const { inst: I, j } of rows) {
      const o = j * STRIDE;
      for (let k = 0; k < 3; k++) { lo3[k] = Math.min(lo3[k], I[o + k]); hi3[k] = Math.max(hi3[k], I[o + k]); }
      cLo = Math.min(cLo, I[o + 16]); cHi = Math.max(cHi, I[o + 16]);
      swayMax = Math.max(swayMax, I[o + 19]);
      pLo = Math.min(pLo, I[o + 21]); pHi = Math.max(pHi, I[o + 21]);
    }
    const range3 = [hi3[0] - lo3[0], hi3[1] - lo3[1], hi3[2] - lo3[2]];
    const bytes = new Uint8Array(n * 24), dv = new DataView(bytes.buffer);
    rows.forEach(({ inst: I, j }, i) => {
      const o = j * STRIDE, b = i * 24;
      for (let k = 0; k < 3; k++) dv.setUint16(b + k * 2, unorm(I[o + k], lo3[k], range3[k], 65535), true);
      // the frame: three axes at right angles with one length (the core's placements)
      const X = [I[o + 3], I[o + 4], I[o + 5]], Y = [I[o + 6], I[o + 7], I[o + 8]], Z = [I[o + 9], I[o + 10], I[o + 11]];
      const s = Math.hypot(Z[0], Z[1], Z[2]);
      // (a part of no size: scale 0, no turn)
      if (!(s > 1e-12) && Math.hypot(X[0], X[1], X[2], Y[0], Y[1], Y[2]) <= 1e-12) { dv.setInt16(b + 14, 32767, true); }
      else {
      const sx = Math.hypot(X[0], X[1], X[2]), sy = Math.hypot(Y[0], Y[1], Y[2]);
      const det = X[0] * (Y[1] * Z[2] - Y[2] * Z[1]) - X[1] * (Y[0] * Z[2] - Y[2] * Z[0]) + X[2] * (Y[0] * Z[1] - Y[1] * Z[0]);
      if (!(s > 0) || Math.abs(sx / s - 1) > 1e-4 || Math.abs(sy / s - 1) > 1e-4 || !(det > 0)) throw new Error('Verdant: an instance of ' + template + ' is not a rotation and one scale');
      dv.setUint16(b + 6, toHalf(s), true);
      // rotation matrix columns X/s, Y/s, Z/s to a quaternion (w ≥ 0)
      const m00 = X[0] / s, m10 = X[1] / s, m20 = X[2] / s, m01 = Y[0] / s, m11 = Y[1] / s, m21 = Y[2] / s, m02 = Z[0] / s, m12 = Z[1] / s, m22 = Z[2] / s;
      let qx, qy, qz, qw;
      const tr = m00 + m11 + m22;
      if (tr > 0) { const t = Math.sqrt(tr + 1) * 2; qw = t / 4; qx = (m21 - m12) / t; qy = (m02 - m20) / t; qz = (m10 - m01) / t; }
      else if (m00 > m11 && m00 > m22) { const t = Math.sqrt(1 + m00 - m11 - m22) * 2; qw = (m21 - m12) / t; qx = t / 4; qy = (m01 + m10) / t; qz = (m02 + m20) / t; }
      else if (m11 > m22) { const t = Math.sqrt(1 + m11 - m00 - m22) * 2; qw = (m02 - m20) / t; qx = (m01 + m10) / t; qy = t / 4; qz = (m12 + m21) / t; }
      else { const t = Math.sqrt(1 + m22 - m00 - m11) * 2; qw = (m10 - m01) / t; qx = (m02 + m20) / t; qy = (m12 + m21) / t; qz = t / 4; }
      const ql = Math.hypot(qx, qy, qz, qw) * (qw < 0 ? -1 : 1);
      dv.setInt16(b + 8, snorm(qx / ql, 32767), true); dv.setInt16(b + 10, snorm(qy / ql, 32767), true);
      dv.setInt16(b + 12, snorm(qz / ql, 32767), true); dv.setInt16(b + 14, snorm(qw / ql, 32767), true);
      }
      bytes[b + 16] = unorm(I[o + 18], 0, 1, 255);
      bytes[b + 17] = unorm(I[o + 16], cLo, cHi - cLo, 255);
      bytes[b + 18] = unorm(I[o + 19], 0, swayMax, 255);
      bytes[b + 19] = unorm(I[o + 20], 0, 1, 255);
      dv.setUint16(b + 20, unorm(I[o + 21], pLo, pHi - pLo, 65535), true);
      bytes[b + 22] = Math.min(255, Math.max(0, Math.round(I[o + 17] * 20)));
      if (bends) bendMax = Math.max(bendMax, I[o + 14]);
    });
    transfer.add(bytes.buffer);
    /** @type {InstanceSet} */
    const set = {
      template, count: n, instances: bytes,
      positionMin: [lo3[0], lo3[1], lo3[2]], positionRange: [range3[0], range3[1], range3[2]],
      colorRange: [cLo, cHi], swayMax, phaseRange: [pLo, pHi], normalUp
    };
    // when each comes and goes: per instance only where they differ
    if (timed) {
      /** @param {number} i @param {number} k */
      const at = (i, k) => { const r = rows[i]; return r.tl ? r.tl[r.j * 4 + k] : ALWAYS_AT; };
      // the whole set shares its times: no stream (timelineMin holds them, sentinels as -2, 3)
      let same = true;
      for (let i = 1; i < n && same; i++) for (let k = 0; k < 4; k++) if (at(i, k) !== at(0, k)) { same = false; break; }
      if (same) {
        const t = [0, 1, 2, 3].map((k) => { const v = at(0, k), c = timeKind(v); return c === 0 ? TIME_ALWAYS : c === 255 ? TIME_NEVER : v; });
        set.timelineMin = [t[0], t[1], t[2], t[3]]; set.timelineRange = [0, 0, 0, 0];
      } else {
        const tmin = [Infinity, Infinity, Infinity, Infinity], tmax = [-Infinity, -Infinity, -Infinity, -Infinity];
        for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const v = at(i, k); if (timeKind(v) < 0) { tmin[k] = Math.min(tmin[k], v); tmax[k] = Math.max(tmax[k], v); } }
        for (let k = 0; k < 4; k++) if (!(tmin[k] <= tmax[k])) { tmin[k] = 0; tmax[k] = 0; }
        set.timelineMin = [tmin[0], tmin[1], tmin[2], tmin[3]];
        set.timelineRange = [tmax[0] - tmin[0], tmax[1] - tmin[1], tmax[2] - tmin[2], tmax[3] - tmin[3]];
        const t8 = new Uint8Array(n * 4);
        for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
          const v = at(i, k), c = timeKind(v);
          t8[i * 4 + k] = c >= 0 ? c : 1 + unorm(v, tmin[k], set.timelineRange[k], 253, k % 2 ? 1 : -1);
        }
        set.timeline = t8; transfer.add(t8.buffer);
      }
    }
    // a droop (flowers and fruit only)
    if (bendMax > 0) {
      const bb = new Uint8Array(n * 4), bv = new DataView(bb.buffer);
      rows.forEach(({ inst: I, j }, i) => {
        const o = j * STRIDE;
        bv.setInt8(i * 4, snorm(I[o + 12], 127)); bv.setInt8(i * 4 + 1, snorm(I[o + 13], 127));
        bv.setUint16(i * 4 + 2, unorm(I[o + 14], 0, bendMax, 65535), true);
      });
      set.bend = bb; set.bendMax = bendMax; transfer.add(bb.buffer);
    }
    // the move under the crop, where something moves
    for (const { lo, j } of rows) if (lo) for (let k = 0; k < 3; k++) loadMax = Math.max(loadMax, Math.abs(lo[j * 3 + k]));
    if (loadMax > 0) {
      const l16 = new Int16Array(n * 3);
      rows.forEach(({ lo, j }, i) => { if (lo) for (let k = 0; k < 3; k++) l16[i * 3 + k] = snorm(lo[j * 3 + k] / loadMax, 32767); });
      set.loadOffset = l16; set.loadOffsetMax = loadMax; transfer.add(l16.buffer);
    }
    return set;
  }

  /** A half's value @param {number} h */
  const fromHalf = (h) => {
    const e = (h >>> 10) & 0x1f, m = h & 0x3ff, sg = h & 0x8000 ? -1 : 1;
    return sg * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
  };
  /**
   * The reference decoder (what a viewer's shader does): instance i of a set as plain
   * numbers: position, the template's X, Y, Z axes scaled, and the rest.
   * @param {InstanceSet} set @param {number} i
   */
  function decodeInstance(set, i) {
    const b = set.instances.byteOffset + i * 24, dv = new DataView(set.instances.buffer);
    const pos = [0, 1, 2].map((k) => set.positionMin[k] + dv.getUint16(b + k * 2, true) / 65535 * set.positionRange[k]);
    const s = fromHalf(dv.getUint16(b + 6, true));
    const q = [0, 1, 2, 3].map((k) => Math.max(-1, dv.getInt16(b + 8 + k * 2, true) / 32767));
    const ql = Math.hypot(q[0], q[1], q[2], q[3]), [x, y, z, w] = q.map((v) => v / ql);
    const X = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)].map((v) => v * s);
    const Y = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)].map((v) => v * s);
    const Z = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)].map((v) => v * s);
    /** @param {number} k */
    const u8 = (k) => dv.getUint8(b + k) / 255;
    const out = {
      pos, scale: s, X, Y, Z, ao: u8(16), color: set.colorRange[0] + u8(17) * (set.colorRange[1] - set.colorRange[0]),
      sway: u8(18) * set.swayMax, flutter: u8(19), phase: set.phaseRange[0] + dv.getUint16(b + 20, true) / 65535 * (set.phaseRange[1] - set.phaseRange[0]),
      order: dv.getUint8(b + 22) / 20, normalUp: set.normalUp,
      /** @type {number[] | null} */ timeline: null, bend: [0, 0, 0], loadOffset: [0, 0, 0]
    };
    if (set.timelineMin && set.timelineRange) {
      const tm = set.timelineMin, tr = set.timelineRange, t8 = set.timeline;
      out.timeline = [0, 1, 2, 3].map((k) => {
        if (!t8) return tm[k];
        const c = t8[i * 4 + k];
        return c === 0 ? TIME_ALWAYS : c === 255 ? TIME_NEVER : tm[k] + (c - 1) / 253 * tr[k];
      });
    }
    if (set.bend && set.bendMax) {
      const bv = new DataView(set.bend.buffer, set.bend.byteOffset);
      out.bend = [Math.max(-1, bv.getInt8(i * 4) / 127), Math.max(-1, bv.getInt8(i * 4 + 1) / 127), bv.getUint16(i * 4 + 2, true) / 65535 * set.bendMax];
    }
    if (set.loadOffset && set.loadOffsetMax) { const lo = set.loadOffset, m = set.loadOffsetMax; out.loadOffset = [0, 1, 2].map((k) => Math.max(-1, lo[i * 3 + k] / 32767) * m); }
    return out;
  }

  /** Values in a fixed order (object keys sorted), for hashing
   * @param {unknown} v @returns {string} */
  const canonical = (v) => {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') {
      const o = /** @type {Record<string, unknown>} */ (v);
      return '{' + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  };
  /** The plant's key: FNV-1a 64 of everything its output depends on (the generator's
   * flat parameters it reads, the options that change the output, the build version),
   * so the same key is the same plant: a variant cache's or an impostor bake's key.
   * The season is left out: it is only what's drawn (every timeline is in the output).
   * @param {Core} core @param {Record<string, unknown>} flat
   * @returns {string} */
  function plantKey(core, flat) {
    /** @type {Record<string, unknown>} */
    const p = { ...flat };
    for (const k of core.VIEW_ONLY) delete p[k];
    p.season = 0;
    const h = fnvStart();
    fnvString(h, canonical({ build: core.BUILD_VERSION, params: p }));
    return fnvHex(h);
  }

  /**
   * The plant, and the templates it uses that `sent` doesn't hold yet (added to `sent`).
   * Instance sets of the same template are merged, in the order they first appear.
   * @param {Core} core @param {CorePlant} res @param {GenerateOptions} _opts  (none change the output now)
   * @param {Set<TemplateId>} sent  ids the receiver already has
   * @param {Record<string, unknown>} flat  the flat parameters it was built from (its key)
   * @returns {{ plant: PlantOutput, templates: Template[], transfer: ArrayBuffer[] }}
   */
  function packPlant(core, res, _opts, sent, flat) {
    /** @type {Set<ArrayBuffer>} */
    const transfer = new Set();
    // (instances are always sent as instances: the kept form too, so a crown of hundreds
    // of thousands of leaves is its templates and their placements, never one mesh)
    const woodMesh = res.wood, leavesMesh = res.leaves, reproMesh = res.repro;
    /** @type {Template[]} */
    const templates = [];
    /** @type {Map<TemplateId, { timed: boolean, bends: boolean, chunks: { inst: number[], n: number, tl: number[] | null, lo: number[] | null }[] }>} */
    const sets = new Map();
    /** @param {TemplateId} id @param {boolean} timed @param {boolean} bends @param {{ inst: number[], n: number, timeline?: number[], lo?: number[] | null }} st */
    const addTo = (id, timed, bends, st) => {
      let set = sets.get(id);
      if (!set) { set = { timed, bends, chunks: [] }; sets.set(id, set); }
      set.chunks.push({ inst: st.inst, n: st.n, tl: st.timeline && st.timeline.length ? st.timeline : null, lo: st.lo || null });
      st.inst = []; if (st.timeline) st.timeline = [];
    };
    {
      for (const st of res.leafSets) {
        // a level shared by two levels is one stream
        /** @type {Map<CoreMesh, MeshStream>} */
        const seen = new Map();
        /** @param {CoreMesh} m */
        const once = (m) => { let s = seen.get(m); if (!s) { s = stream(m); seen.set(m, s); } return s; };
        /** @type {Omit<Template, 'id'>} */
        const t = {
          kind: st.needleW != null ? 'needles' : 'leaf',
          parts: [{ material: 'leaves', lods: st.lods.map((m) => (m.idx.length ? once(m) : null)) }],
          lodKind: st.lodRows ? 'rows' : 'needles'
        };
        if (st.lodRows) t.lodRows = st.lodRows.slice();
        if (st.needleW != null) t.needleWidth = st.needleW;
        if (st.timeline) t.timeline = 'organ';   // (when each leaf or shoot falls)
        const id = templateId(t);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t });
          for (const p of full.parts) for (const s of p.lods) if (s) addBuffers(s, transfer);
          templates.push(full);
        }
        addTo(id, !!st.timeline, false, st);
      }
      // twig clusters: wood and foliage parts, the foliage at its levels
      for (const st of res.clusterSets || []) {
        const tp = st.tmpl;
        /** @type {Omit<Template, 'id'>} */
        const t = {
          kind: 'cluster',
          parts: [{ material: 'wood', lods: [stream(tp.wood)] }, { material: 'leaves', lods: tp.levels.map((m) => (m.idx.length ? stream(m) : null)) }],
          lodKind: tp.lodKind, lodSize: tp.lodSize
        };
        if (tp.lodKind === 'rows') t.lodRows = tp.lodRows.slice();
        const id = templateId(t);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t });
          for (const p of full.parts) for (const s of p.lods) if (s) addBuffers(s, transfer);
          templates.push(full);
        }
        addTo(id, false, false, st);
      }
      // flowers and fruit: one level, and a timeline per instance
      for (const st of res.reproSets || []) {
        /** @type {Omit<Template, 'id'>} */
        const t = {
          kind: st.kind,
          parts: [{ material: 'reproductive', lods: [stream(st.tmpl)] }],
          lodKind: 'none', timeline: st.kind === 'fruit' ? 'fruit' : 'organ'
        };
        if (st.collider) t.collider = { type: st.collider.type, radius: st.collider.radius, height: st.collider.height, massKg: st.collider.massKg };
        const id = templateId(t);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t });
          for (const p of full.parts) for (const s of p.lods) if (s) addBuffers(s, transfer);
          templates.push(full);
        }
        addTo(id, true, true, st);
      }
    }
    // one set per template and normal up-bias, in the order they first appear
    /** @type {InstanceSet[]} */
    const instanceSets = [];
    for (const [template, s] of sets) {
      /** @type {Map<number, { inst: number[], j: number, tl: number[] | null, lo: number[] | null }[]>} */
      const byUp = new Map();
      for (const c of s.chunks) for (let j = 0; j < c.n; j++) {
        const up = c.inst[j * STRIDE + 15];
        let rows = byUp.get(up);
        if (!rows) { rows = []; byUp.set(up, rows); }
        rows.push({ inst: c.inst, j, tl: c.tl, lo: c.lo });
      }
      for (const [up, rows] of byUp) instanceSets.push(quantiseSet(template, rows, s.timed, s.bends, up, transfer));
    }
    /** @param {CoreMesh} m */
    const mesh = (m) => { const s = stream(m); addBuffers(s, transfer); return s; };
    /** @type {PlantOutput} */
    const plant = {
      key: plantKey(core, flat),
      meshes: { wood: mesh(woodMesh), leaves: mesh(leavesMesh), reproductive: mesh(reproMesh), support: mesh(res.support) },
      instanceSets,
      lightDir: [res.lightDir[0], res.lightDir[1], res.lightDir[2]],
      season: res.season,
      seasonKeys: [res.seasonKeys[0], res.seasonKeys[1], res.seasonKeys[2], res.seasonKeys[3]],
      collider: { type: res.collider.type, radius: res.collider.radius, height: res.collider.height },
      materials: res.materials,
      ...(res.cropLoad ? { cropLoad: res.cropLoad.slice(), cropMassKg: /** @type {number} */ (res.cropMassKg) } : {}),
      stats: { triangles: res.stats.tris, branches: res.stats.branches, leaves: res.stats.leaves, ms: res.stats.ms }
    };
    return { plant, templates, transfer: [...transfer] };
  }

  /** @type {any} */ (globalThis).VerdantOutput = { packPlant, templateId, plantKey, decodeInstance };
})();
