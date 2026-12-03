// Verdant's src/verdant-output.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-03.
// @ts-check
// The generator's output (src/verdant-core.js) as api/verdant.d.ts's PlantOutput and
// Templates: meshes as typed arrays, instanced shapes as templates by content id, each
// template sent once per receiver. Used by the worker (src/verdant-worker.js) and by the
// page when it builds without one.
/** @typedef {import('../api/verdant').MeshStream} MeshStream */
/** @typedef {import('../api/verdant').InstanceSet} InstanceSet */
/** @typedef {import('../api/verdant').PlantOutput} PlantOutput */
/** @typedef {import('../api/verdant').TubeSet} TubeSet */
/** @typedef {import('../api/verdant').OrganSet} OrganSet */
/** @typedef {import('./verdant-core-types').CoreTubes} CoreTubes */
/** @typedef {import('../api/verdant').Template} Template */
/** @typedef {import('../api/verdant').Bounds} Bounds */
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
   * (Not its bounds: they follow from the streams.) @param {Omit<Template, 'id' | 'bounds'>} t @returns {TemplateId} */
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
   * @param {{ inst: number[], j: number, tl: number[] | null, lo: number[] | null, life: number[] | null, anchor: number[] | null }[]} rows
   * @param {boolean} timed  the template has a timeline
   * @param {boolean} bends  flowers and fruit: their droop is kept (leaves are placed rigid)
   * @param {number} normalUp
   * @param {number} age  the plant's age (years): the life stream's range
   * @param {Set<ArrayBuffer>} transfer
   * @returns {InstanceSet}
   */
  function quantiseSet(template, rows, timed, bends, normalUp, age, transfer) {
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
    // the years each shows (growth playback): appear rounded down, gone up, 65535 never
    // gone; only where some instance isn't there all the plant's life
    const lifeOf = (/** @type {number} */ i) => { const r = rows[i]; return r.life ? [r.life[r.j * 2], r.life[r.j * 2 + 1]] : [0, Infinity]; };
    let anyLife = false;
    for (let i = 0; i < n && !anyLife; i++) { const l = lifeOf(i); if (l[0] > 0 || isFinite(l[1])) anyLife = true; }
    if (anyLife && age > 0) {
      const l16 = new Uint16Array(n * 2);
      for (let i = 0; i < n; i++) {
        const l = lifeOf(i);
        l16[i * 2] = Math.min(65534, unorm(l[0], 0, age, 65534, -1));
        l16[i * 2 + 1] = isFinite(l[1]) ? Math.min(65534, unorm(l[1], 0, age, 65534, 1)) : 65535;
      }
      set.life = l16; set.lifeMax = age; transfer.add(l16.buffer);
    }
    // the tube whose growing tip carries each (flowers and fruit at an axis's apex)
    if (rows.some((r) => r.anchor && r.anchor[r.j] >= 0)) {
      const a32 = new Uint32Array(n);
      rows.forEach((r, i) => { const t = r.anchor ? r.anchor[r.j] : -1; a32[i] = t >= 0 ? t : 0xffffffff; });
      set.anchorTube = a32; transfer.add(a32.buffer);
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

  /** Instance i's years [appear, gone) (InstanceSet.life; gone Infinity: there at the age)
   * @param {InstanceSet} set @param {number} i @returns {[number, number]} */
  function lifeYears(set, i) {
    if (!set.life || !set.lifeMax) return [0, Infinity];
    const a = set.life[i * 2], g = set.life[i * 2 + 1];
    return [a / 65534 * set.lifeMax, g === 65535 ? Infinity : g / 65534 * set.lifeMax];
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
      /** @type {number[] | null} */ timeline: null, bend: [0, 0, 0], loadOffset: [0, 0, 0], life: lifeYears(set, i),
      anchorTube: set.anchorTube && set.anchorTube[i] !== 0xffffffff ? set.anchorTube[i] : -1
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

  // ---- tubes (TubeSet) ----

  // the core's (verdant-core.js, collectTubes): a point's floats, its keys' times at 6..,
  // radii at 6 + K.., then AO, tint, sway, flutter, phase
  const TUBE_KEYS = 6, TUBE_STRIDE = 8, TUBE_POINT_STRIDE = 6 + 2 * TUBE_KEYS + 5, TP_R = 6 + TUBE_KEYS, TP_AO = 6 + 2 * TUBE_KEYS;
  const TUBE_POINT_BYTES = 28, TUBE_RADIUS_AT = [17, 18, 19, 20, 21, 27];   // each key's radius byte
  /** A unit vector, octahedral, as two snorm8 @param {number} x @param {number} y @param {number} z @returns {[number, number]} */
  function octEncode(x, y, z) {
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    let u = x / l, v = y / l;
    if (z < 0) { const ou = u; u = (1 - Math.abs(v)) * (ou < 0 ? -1 : 1); v = (1 - Math.abs(ou)) * (v < 0 ? -1 : 1); }
    return [snorm(u, 127), snorm(v, 127)];
  }
  /** @param {number} a @param {number} b @returns {[number, number, number]} */
  function octDecode(a, b) {
    const u = Math.max(-1, a / 127), v = Math.max(-1, b / 127), z = 1 - Math.abs(u) - Math.abs(v);
    let x = u, y = v;
    if (z < 0) { x = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  /** The core's tubes as a TubeSet (28 bytes a point, 16 a tube).
   * @param {CoreTubes} ct @param {Set<ArrayBuffer>} transfer @returns {TubeSet} */
  function packTubes(ct, transfer) {
    const T = ct.tubes, P = ct.points, nt = T.length / TUBE_STRIDE, np = P.length / TUBE_POINT_STRIDE, age = ct.age;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let timeMax = age, radiusMax = 0, swayMax = 0, phLo = Infinity, phHi = -Infinity;
    for (let i = 0; i < np; i++) {
      const o = i * TUBE_POINT_STRIDE;
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[o + k]); hi[k] = Math.max(hi[k], P[o + k]); }
      timeMax = Math.max(timeMax, P[o + 6]);
      for (let k = 0; k < TUBE_KEYS; k++) radiusMax = Math.max(radiusMax, P[o + TP_R + k]);
      swayMax = Math.max(swayMax, P[o + TP_AO + 2]); phLo = Math.min(phLo, P[o + TP_AO + 4]); phHi = Math.max(phHi, P[o + TP_AO + 4]);
    }
    if (!np) { lo.fill(0); hi.fill(0); phLo = phHi = 0; }
    const range = [0, 1, 2].map((k) => hi[k] - lo[k]);
    const tb = new Uint8Array(nt * 16), tv = new DataView(tb.buffer);
    const pb = new Uint8Array(np * TUBE_POINT_BYTES), pv = new DataView(pb.buffer);
    for (let i = 0; i < nt; i++) {
      const o = i * TUBE_STRIDE, b = i * 16, death = T[o + 4];
      tv.setUint32(b, T[o], true); tv.setUint16(b + 4, T[o + 1], true);
      tv.setUint32(b + 6, T[o + 2] < 0 ? 0xffffffff : T[o + 2], true); tv.setUint16(b + 10, T[o + 3], true);
      tv.setUint16(b + 12, death > age ? 65535 : unorm(death, 0, age, 65534, -1), true);
      tb[b + 14] = T[o + 5]; tb[b + 15] = (T[o + 6] & 3) | ((T[o + 7] & 3) << 2);
      // the points: keys 1..3 over the time the tube stands from each point's forming
      const end = Math.min(age, death), first = T[o], count = T[o + 1];
      for (let j = first; j < first + count; j++) {
        const q = j * TUBE_POINT_STRIDE, c = j * TUBE_POINT_BYTES;
        for (let k = 0; k < 3; k++) pv.setUint16(c + k * 2, unorm(P[q + k], lo[k], range[k], 65535), true);
        const [nu, nv] = octEncode(P[q + 3], P[q + 4], P[q + 5]);
        pv.setInt8(c + 6, nu); pv.setInt8(c + 7, nv);
        const f0 = unorm(P[q + 6], 0, timeMax, 65535), t0 = f0 / 65535 * timeMax;
        pv.setUint16(c + 8, f0, true);
        // the radii: the largest key's (unorm16, rounded up), each key a share of it
        let rTop = 0;
        for (let k = 0; k < TUBE_KEYS; k++) rTop = Math.max(rTop, P[q + TP_R + k]);
        const rl = radiusMax > 0 ? Math.min(65535, Math.ceil(rTop / radiusMax * 65535)) : 0, rlv = rl / 65535 * radiusMax;
        pv.setUint16(c + 10, rl, true);
        for (let k = 1; k < TUBE_KEYS; k++) pb[c + 11 + k] = unorm(P[q + 6 + k], t0, Math.max(0, end - t0), 255);
        for (let k = 0; k < TUBE_KEYS; k++) pb[c + TUBE_RADIUS_AT[k]] = rlv > 0 ? Math.round(Math.sqrt(Math.min(1, Math.max(0, P[q + TP_R + k] / rlv))) * 255) : 0;
        pb[c + 22] = unorm(P[q + TP_AO], 0, 1, 255); pb[c + 23] = unorm(P[q + TP_AO + 1], 0, 1, 255);
        pb[c + 24] = unorm(P[q + TP_AO + 2], 0, swayMax, 255); pb[c + 25] = unorm(P[q + TP_AO + 3], 0, 1, 255);
        pb[c + 26] = unorm(P[q + TP_AO + 4], phLo, phHi - phLo, 255);
      }
    }
    transfer.add(tb.buffer); transfer.add(pb.buffer);
    /** @type {{ loadOffset?: Int16Array, loadOffsetMax?: number }} */
    const load = {};
    if (ct.lo) {
      let m = 0;
      for (let i = 0; i < ct.lo.length; i++) m = Math.max(m, Math.abs(ct.lo[i]));
      if (m > 0) {
        const l16 = new Int16Array(ct.lo.length);
        for (let i = 0; i < l16.length; i++) l16[i] = snorm(ct.lo[i] / m, 32767);
        load.loadOffset = l16; load.loadOffsetMax = m; transfer.add(l16.buffer);
      }
    }
    /** @type {{ aoKeys?: Uint8Array }} */
    const aoKeys = {};
    if (ct.aoK && ct.aoK.length === np * 4) {
      const a8 = new Uint8Array(np * 4);
      for (let i = 0; i < a8.length; i++) a8[i] = unorm(ct.aoK[i], 0, 1, 255);
      aoKeys.aoKeys = a8; transfer.add(a8.buffer);
    }
    return {
      ...load, ...aoKeys,
      tubeCount: nt, pointCount: np, tubes: tb, points: pb,
      positionMin: [lo[0], lo[1], lo[2]], positionRange: [range[0], range[1], range[2]],
      age, years: ct.years, timeMax, radiusMax, swayMax, phaseRange: [phLo, phHi],
      tintColors: ct.tintColors.map((c) => /** @type {[number, number, number]} */ ([c[0], c[1], c[2]]))
    };
  }
  /**
   * The reference decoder: tube i of a TubeSet as plain numbers.
   * @param {TubeSet} set @param {number} i
   */
  function decodeTube(set, i) {
    const dv = new DataView(set.tubes.buffer, set.tubes.byteOffset), b = i * 16, d = dv.getUint16(b + 12, true), par = dv.getUint32(b + 6, true);
    return {
      first: dv.getUint32(b, true), count: dv.getUint16(b + 4, true), parent: par === 0xffffffff ? -1 : par, parentPoint: dv.getUint16(b + 10, true),
      death: d === 65535 ? Infinity : d / 65534 * set.age, order: set.tubes[b + 14], capStart: set.tubes[b + 15] & 3, capEnd: (set.tubes[b + 15] >> 2) & 3
    };
  }
  /**
   * The reference decoder: point j (of tube `tube`, decodeTube's) as plain numbers.
   * @param {TubeSet} set @param {{ death: number }} tube @param {number} j
   */
  function decodeTubePoint(set, tube, j) {
    const dv = new DataView(set.points.buffer, set.points.byteOffset), c = j * TUBE_POINT_BYTES, pb = set.points;
    const pos = [0, 1, 2].map((k) => set.positionMin[k] + dv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]);
    const formed = dv.getUint16(c + 8, true) / 65535 * set.timeMax, end = Math.min(set.age, tube.death);
    const times = [formed, ...[1, 2, 3, 4, 5].map((k) => formed + pb[c + 11 + k] / 255 * Math.max(0, end - formed))];
    const rl = dv.getUint16(c + 10, true) / 65535 * set.radiusMax;
    const radii = TUBE_RADIUS_AT.map((b) => rl * (pb[c + b] / 255) ** 2);
    return {
      pos, normal: octDecode(dv.getInt8(c + 6), dv.getInt8(c + 7)), times, radii,
      loadOffset: set.loadOffset && set.loadOffsetMax ? [0, 1, 2].map((k) => Math.max(-1, /** @type {Int16Array} */ (set.loadOffset)[j * 3 + k] / 32767) * /** @type {number} */ (set.loadOffsetMax)) : [0, 0, 0],
      ao: pb[c + 22] / 255, aoKeys: set.aoKeys ? [0, 1, 2, 3].map((k) => /** @type {Uint8Array} */ (set.aoKeys)[j * 4 + k] / 255) : null, tint: pb[c + 23] / 255, sway: pb[c + 24] / 255 * set.swayMax, flutter: pb[c + 25] / 255,
      phase: set.phaseRange[0] + pb[c + 26] / 255 * (set.phaseRange[1] - set.phaseRange[0])
    };
  }
  /** A point's radius at time t from its keys (linear, held outside) @param {number[]} times @param {number[]} radii @param {number} t */
  function tubeRadius(times, radii, t) {
    if (t <= times[0]) return radii[0];
    for (let k = 0; k + 1 < times.length; k++) if (t <= times[k + 1]) { const d = times[k + 1] - times[k]; return d > 1e-12 ? radii[k] + (radii[k + 1] - radii[k]) * (t - times[k]) / d : radii[k + 1]; }
    return radii[radii.length - 1];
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

  /** A box ({ min, max }) round a stream's vertices, and where the full crop moves them;
   * grown in place (lo, hi) @param {MeshStream | null} s @param {number[]} lo @param {number[]} hi */
  function streamBounds(s, lo, hi) {
    if (!s) return;
    const p = s.position, d = s.loadOffset;
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
      const v = p[i + k], w = d ? v + d[i + k] : v;
      lo[k] = Math.min(lo[k], v, w); hi[k] = Math.max(hi[k], v, w);
    }
  }
  /** @param {number[]} lo @param {number[]} hi @returns {Bounds} */
  const boundsOf = (lo, hi) => (lo[0] <= hi[0] ? { min: /** @type {[number, number, number]} */ (lo.slice()), max: /** @type {[number, number, number]} */ (hi.slice()) }
    : { min: [0, 0, 0], max: [0, 0, 0] });
  /** A template's box: its parts' finest levels @param {Omit<Template, 'id' | 'bounds'>} t @returns {Bounds} */
  function templateBounds(t) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of t.parts) streamBounds(p.lods[0], lo, hi);
    return boundsOf(lo, hi);
  }
  /** The plant's box (PlantOutput.bounds): its meshes, tubes (each point and its radius),
   * the instances there at the age (each its template's box turned and scaled) and the
   * organs (VerdantCore.organSetBounds, taken before packing), each where it is and where the full crop moves it
   * @param {Omit<PlantOutput, 'bounds'>} plant @param {Map<TemplateId, Bounds>} tb @param {{ min: number[], max: number[] }} organs  the organs' (before packing) @returns {Bounds} */
  function plantBounds(plant, tb, organs) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const m of Object.values(plant.meshes)) streamBounds(m, lo, hi);
    const ts = plant.tubes;
    if (ts && ts.pointCount) {
      const dv = new DataView(ts.points.buffer, ts.points.byteOffset), L = ts.loadOffset, lm = ts.loadOffsetMax || 0;
      for (let j = 0; j < ts.pointCount; j++) {
        const c = j * TUBE_POINT_BYTES, r = dv.getUint16(c + 10, true) / 65535 * ts.radiusMax;
        for (let k = 0; k < 3; k++) {
          const v = ts.positionMin[k] + dv.getUint16(c + k * 2, true) / 65535 * ts.positionRange[k], w = L ? v + Math.max(-1, L[j * 3 + k] / 32767) * lm : v;
          lo[k] = Math.min(lo[k], v - r, w - r); hi[k] = Math.max(hi[k], v + r, w + r);
        }
      }
    }
    const age = ts ? ts.age : Infinity;
    for (const set of plant.instanceSets) {
      const b = tb.get(set.template);
      if (!b) continue;
      const c = [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2), h = [0, 1, 2].map((k) => (b.max[k] - b.min[k]) / 2);
      const dv = new DataView(set.instances.buffer, set.instances.byteOffset), L = set.loadOffset, lm = set.loadOffsetMax || 0;
      for (let i = 0; i < set.count; i++) {
        if (set.life && set.lifeMax) {   // (there at the age)
          const a = set.life[i * 2] / 65534 * set.lifeMax, g = set.life[i * 2 + 1];
          if (a > age || (g !== 65535 && g / 65534 * set.lifeMax <= age)) continue;
        }
        const o = i * 24, s = fromHalf(dv.getUint16(o + 6, true));
        let x = dv.getInt16(o + 8, true) / 32767, y = dv.getInt16(o + 10, true) / 32767, z = dv.getInt16(o + 12, true) / 32767, w = dv.getInt16(o + 14, true) / 32767;
        const ql = Math.hypot(x, y, z, w) || 1; x /= ql; y /= ql; z /= ql; w /= ql;
        // (the rotation's rows, scaled)
        const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
        for (let k = 0; k < 3; k++) {
          const p = set.positionMin[k] + dv.getUint16(o + k * 2, true) / 65535 * set.positionRange[k];
          const cw = p + s * (R[k][0] * c[0] + R[k][1] * c[1] + R[k][2] * c[2]), hw = s * (Math.abs(R[k][0]) * h[0] + Math.abs(R[k][1]) * h[1] + Math.abs(R[k][2]) * h[2]);
          const dl = L ? Math.max(-1, L[i * 3 + k] / 32767) * lm : 0;
          lo[k] = Math.min(lo[k], cw - hw, cw + dl - hw); hi[k] = Math.max(hi[k], cw + hw, cw + dl + hw);
        }
      }
    }
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], organs.min[k]); hi[k] = Math.max(hi[k], organs.max[k]); }
    return boundsOf(lo, hi);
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
    // (the organs' box first: packing lets their inputs go)
    const organs = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const os of res.organSets || []) core.organSetBounds(os, os.x != null ? os.x : 1, organs.min, organs.max);   // (at the build's age)
    // (instances are always sent as instances: the kept form too, so a crown of hundreds
    // of thousands of leaves is its templates and their placements, never one mesh)
    const woodMesh = res.wood, leavesMesh = res.leaves, reproMesh = res.repro;
    /** @type {Template[]} */
    const templates = [];
    /** each template's box, sent now or before (for the plant's) @type {Map<TemplateId, Bounds>} */
    const tBounds = new Map();
    /** @typedef {{ inst: number[], n: number, tl: number[] | null, lo: number[] | null, life: number[] | null, anchor: number[] | null }} Chunk */
    /** @type {Map<TemplateId, { timed: boolean, bends: boolean, chunks: Chunk[] }>} */
    const sets = new Map();
    /** @typedef {{ inst: number[], n: number, timeline?: number[], lo?: number[] | null, life?: number[], anchor?: number[] }} CoreRows */
    /** @param {TemplateId} id @param {boolean} timed @param {boolean} bends @param {CoreRows} st */
    const addTo = (id, timed, bends, st) => {
      let set = sets.get(id);
      if (!set) { set = { timed, bends, chunks: [] }; sets.set(id, set); }
      set.chunks.push({ inst: st.inst, n: st.n, tl: st.timeline && st.timeline.length ? st.timeline : null, lo: st.lo || null, life: st.life && st.life.length ? st.life : null, anchor: st.anchor && st.anchor.some((t) => t >= 0) ? st.anchor : null });
      st.inst = []; if (st.timeline) st.timeline = [];
    };
    // (the leaves gone by the age, growth playback: after every set's own, so those
    // there at the age keep their order)
    /** @type {[TemplateId, boolean, CoreRows][]} */
    const goneRows = [];
    {
      for (const st of [...res.leafSets, ...(res.leafSetsGone || [])]) {
        // a level shared by two levels is one stream
        /** @type {Map<CoreMesh, MeshStream>} */
        const seen = new Map();
        /** @param {CoreMesh} m */
        const once = (m) => { let s = seen.get(m); if (!s) { s = stream(m); seen.set(m, s); } return s; };
        /** @type {Omit<Template, 'id' | 'bounds'>} */
        const t = {
          kind: st.needleW != null ? 'needles' : 'leaf',
          parts: [{ material: 'leaves', lods: st.lods.map((m) => (m.idx.length ? once(m) : null)) }],
          lodKind: st.lodRows ? 'rows' : 'needles'
        };
        if (st.lodRows) t.lodRows = st.lodRows.slice();
        if (st.lodSize != null) t.lodSize = st.lodSize;   // (a compound leaf: its longest leaflet)
        if (st.needleW != null) t.needleWidth = st.needleW;
        if (st.timeline) t.timeline = 'organ';   // (when each leaf or shoot falls)
        const id = templateId(t);
        const bounds = templateBounds(t);
        tBounds.set(id, bounds);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t, bounds });
          for (const p of full.parts) for (const s of p.lods) if (s) addBuffers(s, transfer);
          templates.push(full);
        }
        if (st.n) addTo(id, !!st.timeline, false, st);
        if (st.gone && st.gone.n) goneRows.push([id, !!st.timeline, st.gone]);
      }
      for (const [id, timed, g] of goneRows) addTo(id, timed, false, g);
      // twig clusters: wood and foliage parts, the foliage at its levels
      for (const st of res.clusterSets || []) {
        const tp = st.tmpl;
        /** @type {Omit<Template, 'id' | 'bounds'>} */
        const t = {
          kind: 'cluster',
          parts: [{ material: 'wood', lods: [stream(tp.wood)] }, { material: 'leaves', lods: tp.levels.map((m) => (m.idx.length ? stream(m) : null)) }],
          lodKind: tp.lodKind, lodSize: tp.lodSize
        };
        if (tp.lodKind === 'rows') t.lodRows = tp.lodRows.slice();
        const id = templateId(t);
        const bounds = templateBounds(t);
        tBounds.set(id, bounds);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t, bounds });
          for (const p of full.parts) for (const s of p.lods) if (s) addBuffers(s, transfer);
          templates.push(full);
        }
        addTo(id, false, false, st);
      }
      // flowers and fruit: one level, and a timeline per instance
      for (const st of res.reproSets || []) {
        /** @type {Omit<Template, 'id' | 'bounds'>} */
        const t = {
          kind: st.kind,
          parts: [{ material: 'reproductive', lods: [stream(st.tmpl)] }],
          lodKind: 'none', timeline: st.kind === 'fruit' ? 'fruit' : 'organ'
        };
        if (st.collider) t.collider = { type: st.collider.type, radius: st.collider.radius, height: st.collider.height, massKg: st.collider.massKg };
        const id = templateId(t);
        const bounds = templateBounds(t);
        tBounds.set(id, bounds);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t, bounds });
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
      /** @type {Map<number, { inst: number[], j: number, tl: number[] | null, lo: number[] | null, life: number[] | null, anchor: number[] | null }[]>} */
      const byUp = new Map();
      for (const c of s.chunks) for (let j = 0; j < c.n; j++) {
        const up = c.inst[j * STRIDE + 15];
        let rows = byUp.get(up);
        if (!rows) { rows = []; byUp.set(up, rows); }
        rows.push({ inst: c.inst, j, tl: c.tl, lo: c.lo, life: c.life, anchor: c.anchor });
      }
      for (const [up, rows] of byUp) instanceSets.push(quantiseSet(template, rows, s.timed, s.bends, up, res.tubes ? res.tubes.age : 0, transfer));
    }
    /** @param {CoreMesh} m */
    const mesh = (m) => { const s = stream(m); addBuffers(s, transfer); return s; };
    /** @type {Omit<PlantOutput, 'bounds'>} */
    const plant0 = {
      key: plantKey(core, flat),
      meshes: { wood: mesh(woodMesh), leaves: mesh(leavesMesh), reproductive: mesh(reproMesh), support: mesh(res.support) },
      tubes: packTubes(res.tubes, transfer),
      instanceSets,
      organSets: packOrgans(res, transfer),
      lightDir: [res.lightDir[0], res.lightDir[1], res.lightDir[2]],
      season: res.season,
      seasonKeys: [res.seasonKeys[0], res.seasonKeys[1], res.seasonKeys[2], res.seasonKeys[3]],
      collider: { type: res.collider.type, radius: res.collider.radius, height: res.collider.height },
      materials: res.materials,
      ...(res.cropLoad ? { cropLoad: res.cropLoad.slice(), cropMassKg: /** @type {number} */ (res.cropMassKg) } : {}),
      stats: { triangles: res.stats.tris, branches: res.stats.branches, leaves: res.stats.leaves, ms: res.stats.ms }
    };
    /** @type {PlantOutput} */
    const plant = { ...plant0, bounds: plantBounds(plant0, tBounds, organs) };
    return { plant, templates, transfer: [...transfer] };
  }

  // ---- parametric organs (OrganSet) ----

  /** Floats an organ (OrganSet.organs; api/verdant.d.ts has the layout). */
  const ORGAN_STRIDE = 44;
  /** Floats a frond (FrondOrganSet.organs). */
  const FROND_STRIDE = 40;
  /** @param {any} L @param {any} d @param {any} sc @param {number} coilK */
  const bladeShape = (L, d, sc, coilK) => ({
    peakPow: d.peakPow, vFoldRad: d.vFoldRad, normalBias: L.normalBias, sag: L.sag,
    apexShape: L.laminaApexShape, baseShape: L.laminaBaseShape,
    lobes: Math.max(0, Math.round(L.marginLobes || 0)), lobeDepth: L.marginLobeDepth,
    serration: L.marginSerration, teeth: L.marginTeeth != null ? Math.max(1, L.marginTeeth) : 10,
    bendDeg: L.laminaBendDeg || 0, variegation: L.variegation, variegationColor: /** @type {[number, number, number]} */ ([d.varCol[0], d.varCol[1], d.varCol[2]]),
    coil: coilK, gravity: sc.s_g, gravityDir: /** @type {[number, number, number]} */ ([sc.gravDir[0], sc.gravDir[1], sc.gravDir[2]]),
    up: /** @type {[number, number, number]} */ ([sc.upAxis[0], sc.upAxis[1], sc.upAxis[2]]), floor: sc.floor,
    // (a thick blade's underside shell: bladeMesh's volumetric blades)
    thickness: Math.max(0, L.laminaThickness || 0) > 0.002 ? Math.max(0, L.laminaThickness) : 0,
    abaxialColor: /** @type {[number, number, number]} */ ([d.abaxCol[0], d.abaxCol[1], d.abaxCol[2]])
  });

  /** A core frond set's organs (or some of them, with their layout) as a FrondOrganSet.
   * @param {any} os @param {any[]} organs @param {number[][]} layout @param {Set<ArrayBuffer>} transfer @returns {OrganSet} */
  function packFrond(os, organs, layout, transfer) {
    const n = organs.length, a = new Float32Array(n * FROND_STRIDE), L = os.blade;
    const D = n ? organs[0].draws.length : 0, draws = new Float32Array(n * D);
    for (let i = 0; i < n; i++) {
      const o = organs[i], b = i * FROND_STRIDE;
      // (a crown's frond: its place, round the trunk tip at x, left for the caller)
      if (o.base) { a.set(o.base[0], b); a.set(o.base[1], b + 3); a.set(o.dir, b + 6); a.set(o.side, b + 9); }
      a[b + 12] = o.len[0]; a[b + 13] = o.len[1]; a[b + 14] = o.arch; a[b + 15] = o.tint;
      if (o.wind) a.set(o.wind, b + 16);   // (a crown's: its trunk tip's, at x)
      a[b + 19] = o.light; a[b + 20] = o.ageF; a[b + 21] = o.tl ? 1 : 0;
      if (o.tl) a.set(o.tl, b + 24);
      for (let k = 0; k < 9; k++) a[b + 28 + k] = o.col[o.col.length >= 9 ? k : k % 3];
      if (o.draws.length !== D) throw new Error('frond draws differ in count');
      draws.set(o.draws, i * D);
    }
    const pairs = Math.min(60, Math.max(1, Math.round(L.pinnaePairs))), stipe = Math.min(0.8, Math.max(0, L.petioleRatio));
    const nSeg = Math.max(pairs + 2, Math.ceil(pairs / Math.max(0.2, 1 - stipe)));
    let stipeEnd = 0;
    for (let si = 0; si < nSeg; si++) if (((si + 0.5) / nSeg - stipe) / Math.max(0.05, 1 - stipe) <= 0) stipeEnd = si + 1;
    transfer.add(/** @type {ArrayBuffer} */ (a.buffer)); transfer.add(/** @type {ArrayBuffer} */ (draws.buffer));
    return /** @type {OrganSet} */ ({
      kind: 'frond', material: 'leaves', years: os.years, organCount: n, organs: a, drawCount: D, draws,
      blade: bladeShape(L, os.derived, os.scene, os.coilK),
      frond: {
        pairs, bipinnate: Math.round(L.compoundOrder || 1) >= 2, subPairs: Math.max(1, Math.round(L.subPinnaePairs)),
        terminal: !!L.pinnaTerminal, pinnaLength: L.pinnaLengthFrac > 0 ? L.pinnaLengthFrac : (Math.round(L.compoundOrder || 1) >= 2 ? 0.30 : 0.24),
        angleDeg: L.pinnaAngleDeg, apexSweepDeg: L.pinnaApexSweepDeg, droopDeg: L.pinnaDroopDeg, circinateCoil: L.circinateCoil,
        rachisRadius: L.rachisRadiusFrac, aspect: L.laminaAspect, stipe, segments: nSeg, stipeEnd, stipeColor: /** @type {[number, number, number]} */ (os.derived.stipeCol.slice(0, 3))
      },
      blades: layout.map((/** @type {number[]} */ e) => ({ pinna: e[0], side: e[1], sub: e[2], subSide: e[3], rows: e[4], cols: e[5] }))
    });
  }

  /** A blade set's organs (some of them: a viewer drawing a recorded set's living ones)
   * as a BladeOrganSet. @param {any} os @param {any[]} organs @param {Set<ArrayBuffer>} transfer @returns {OrganSet} */
  function packBlade(os, organs, transfer) {
    const n = organs.length, a = new Float32Array(n * ORGAN_STRIDE), L = os.blade, d = os.derived, sc = os.scene;
    for (let i = 0; i < n; i++) {
      const o = organs[i], b = i * ORGAN_STRIDE;
      a.set(o.base[0], b); a.set(o.base[1], b + 3); a.set(o.dir, b + 6); a.set(o.side, b + 9);
      a[b + 12] = o.len[0]; a[b + 13] = o.len[1]; a[b + 14] = o.aspect; a[b + 15] = o.arch;
      a[b + 16] = o.camber; a[b + 17] = o.ruffle; a[b + 18] = o.pet; a[b + 19] = o.tint;
      a.set(o.wind, b + 20); a[b + 23] = o.light; a[b + 24] = o.phase; a[b + 25] = o.ord;
      a[b + 26] = o.tl ? 1 : 0;
      if (o.tl) a.set(o.tl, b + 28);
      // (its colour's three keys: one key repeated)
      for (let k = 0; k < 9; k++) a[b + 32 + k] = o.col[o.col.length >= 9 ? k : k % 3];
    }
    transfer.add(/** @type {ArrayBuffer} */ (a.buffer));
    return /** @type {OrganSet} */ ({
      kind: /** @type {'blade'} */ ('blade'), material: /** @type {'leaves'} */ ('leaves'),
      rows: os.rows, cols: os.cols, years: os.years, organCount: n, organs: a,
      blade: bladeShape(L, d, sc, os.coilK)
    });
  }

  /** The core's organ sets as OrganSets.
   * @param {CorePlant} res @param {Set<ArrayBuffer>} transfer @returns {OrganSet[]} */
  function packOrgans(res, transfer) {
    return (res.organSets || []).map((os) => {
      // organs the shaders do not evaluate (a lamina that is not flat and open, a crown on
      // a trunk, a leaf or tendril on an axis): their inputs as the core keeps them, for the
      // core's evaluator
      if (os.kind === 'tendril' || /** @type {any} */ (os).gpu === false || /** @type {any} */ (os).anchor || /** @type {any} */ (os).axis) {
        /** @type {Record<string, any>} */
        const form = { ...os };
        delete form._field; delete form._fieldX;   // (the evaluator's cache)
        return /** @type {OrganSet} */ ({ kind: 'recorded', material: 'leaves', years: os.years, form });
      }
      if (os.kind === 'frond') return packFrond(os, os.organs, os.layout, transfer);
      if (os.kind === 'linear') {
        const rate = Float32Array.from(os.rate), mesh = stream(os.mesh);
        addBuffers(mesh, transfer); transfer.add(/** @type {ArrayBuffer} */ (rate.buffer));
        return /** @type {OrganSet} */ ({ kind: 'linear', material: 'leaves', years: os.years, mesh, rate });
      }
      return packBlade(os, os.organs, transfer);
    });
  }

  /** @type {any} */ (globalThis).VerdantOutput = { ORGAN_STRIDE, FROND_STRIDE, packPlant, packFrond, packBlade, stream, templateId, plantKey, decodeInstance, lifeYears, decodeTube, decodeTubePoint, tubeRadius };
})();
