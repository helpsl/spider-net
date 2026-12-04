// Verdant's src/verdant-output.js, copied from Verdant f8316e5 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// @ts-check
// Readers of api/verdant.d.ts's PlantOutput and Templates (the core's module makes them:
// cpp/src/pack.cpp, read back by src/verdant-wasm.js): a template's content id and the
// plant's key (the worker's), the reference decoders of quantised instances and tubes
// (what a viewer's shaders do), the crop's weight at a season.
/** @typedef {import('../api/verdant').InstanceSet} InstanceSet */
/** @typedef {import('../api/verdant').TubeSet} TubeSet */
/** @typedef {import('../api/verdant').Template} Template */
/** @typedef {import('../api/verdant').TemplateId} TemplateId */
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

  // InstanceSet.timeline's codes: 0 "always" (there from before the year), 255 "never"
  // (not decided), 1 .. 254 the set's real times: decoded as these
  const TIME_ALWAYS = -2, TIME_NEVER = 3;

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

  const TUBE_POINT_BYTES = 28, TUBE_RADIUS_AT = [17, 18, 19, 20, 21, 27];   // each key's radius byte
  /** @param {number} a @param {number} b @returns {[number, number, number]} */
  function octDecode(a, b) {
    const u = Math.max(-1, a / 127), v = Math.max(-1, b / 127), z = 1 - Math.abs(u) - Math.abs(v);
    let x = u, y = v;
    if (z < 0) { x = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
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
   * @param {Record<string, unknown>} flat
   * @param {string[]} viewOnly  the page's keys (VerdantParams.VIEW_ONLY): not the plant's
   * @param {number} build  the module's build version (vd_build_version)
   * @returns {string} */
  function plantKey(flat, viewOnly, build) {
    /** @type {Record<string, unknown>} */
    const p = { ...flat };
    for (const k of viewOnly) delete p[k];
    p.season = 0;
    const h = fnvStart();
    fnvString(h, canonical({ build, params: p }));
    return fnvHex(h);
  }

  /** The crop's weight at season s: PlantOutput.cropLoad (its steps over the year,
   * wrapping) read between steps. 0 without one. @param {Float32Array | number[] | null | undefined} cropLoad @param {number} s */
  function cropWeightAt(cropLoad, s) {
    const W = cropLoad;
    if (!W || !W.length) return 0;
    const x = (((s % 1) + 1) % 1) * W.length, i = Math.floor(x) % W.length, f = x - Math.floor(x);
    return W[i] + (W[(i + 1) % W.length] - W[i]) * f;
  }

  // ---- parametric organs (OrganSet) ----

  /** Floats an organ (OrganSet.organs; api/verdant.d.ts has the layout). */
  const ORGAN_STRIDE = 44;
  /** Floats a frond (FrondOrganSet.organs). */
  const FROND_STRIDE = 40;

  /** @type {any} */ (globalThis).VerdantOutput = { ORGAN_STRIDE, FROND_STRIDE, templateId, plantKey, cropWeightAt, decodeInstance, lifeYears, decodeTube, decodeTubePoint, tubeRadius };
})();
