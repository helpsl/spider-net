// Verdant 0.0.0-local.98cfb1a: cpp/build/generated/js/VerdantConstants.js, src/VerdantOutput.js as an ES module.
// (the scripts' CommonJS ways out, for Node, find nothing here: a bundler must not follow them)
const module = undefined, require = undefined;
// ---- cpp/build/generated/js/VerdantConstants.js
// GENERATED from cpp/include/VerdantConstants.hpp by cpp/tools/GenerateConstants.mjs.
'use strict';

/** @type {any} */ (globalThis).VerdantConstants = Object.freeze({
  /** An op on the tape. A value is one op and what follows it: Number its number; String its offset and length in the characters; Array its element count, then the elements; Object its key count, then each key (a String's operands) and value; Numbers a count, then plain numbers (a number[]); Buffer a buffer's index; Concat a count of values, joined as JavaScript's String() writes them. */
  TapeOp: Object.freeze({
    Null: 0,
    False: 1,
    True: 2,
    Undefined: 3,
    Number: 4,
    String: 5,
    Array: 6,
    Object: 7,
    Numbers: 8,
    Buffer: 9,
    Concat: 10,
  }),
  /** A tape buffer's element type. */
  BufferType: Object.freeze({
    F32: 0,
    U8: 1,
    U16: 2,
    I16: 3,
    U32: 4,
    I8: 5,
    F64: 6,
  }),
  /** Why packed parameters were not read. */
  DecodeError: Object.freeze({
    None: 0,
    /** fewer numbers than the layout needs */
    Short: 1,
    /** packed for another set of parameters (the field hash differs) */
    Hash: 2,
    /** packed with another number of fields */
    Count: 3,
    /** a value out of its range */
    Value: 4,
    /** a per-order override of a field that doesn't exist */
    Field: 5,
  }),
  /** Floats per organ row: a BladeOrganSet's organs, and VerdantFormAxisPlace's rows. */
  ORGAN_STRIDE: 44,
  /** Floats per frond row: a FrondOrganSet's organs. */
  FROND_STRIDE: 40,
  /** Floats per placed frond (VerdantFormCrownPlace). */
  CROWN_PLACE_STRIDE: 20,
  /** An InstanceSet.timeline code's decoded time for code 0: there from before the year. */
  TIME_ALWAYS: -2,
  /** An InstanceSet.timeline code's decoded time for code 255: not decided (never, this year). */
  TIME_NEVER: 3,
  /** A fall or death time that never comes (fruit that never falls). */
  YEARS_NEVER: 1000000000,
});

// ---- src/VerdantOutput.js
// @ts-check
// Helpers over PlantOutput and Templates: template content ids, the plant key, reference
// decoders for quantised instances and tubes (what a viewer's shaders do), crop weight.
/** @typedef {import('../api/Verdant').InstanceSet} InstanceSet */
/** @typedef {import('../api/Verdant').TubeSet} TubeSet */
/** @typedef {import('../api/Verdant').Template} Template */
/** @typedef {import('../api/Verdant').TemplateId} TemplateId */
'use strict';

(() => {
  // FNV-1a 64 as two 32-bit halves; prime 2^40 + 0x1b3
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

  /** Content id: kind and LOD settings, then every level's streams byte for byte. Optional
   * fields are hashed only when present so other templates' ids stay stable. Bounds are
   * omitted: they follow from the streams. @param {Omit<Template, 'id' | 'bounds'>} t @returns {TemplateId} */
  function templateId(t) {
    const h = fnvStart();
    fnvString(h, JSON.stringify(/** @type {unknown[]} */ ([t.kind, t.lodKind, t.lodRows || null, t.needleWidth == null ? null : t.needleWidth, t.parts.length])
      .concat(t.lodSize == null ? [] : [t.lodSize])
      .concat(t.timeline == null ? [] : [t.timeline, t.collider || null])));
    for (const p of t.parts) {
      fnvString(h, p.material + ':' + p.lods.length);
      for (const s of p.lods) {
        if (!s) { fnvString(h, 'null'); continue; }
        fnvString(h, 'v' + s.vertexCount + JSON.stringify([s.positionMin, s.positionRange, s.uvMin, s.uvRange, s.colorMax, s.windMin, s.windRange, s.timelineMin || null, s.timelineRange || null]));
        for (const k of STREAMS) {
          const a = s[k];
          if ((k === 'color2' || k === 'color3' || k === 'timeline' || k === 'origin') && !a) continue;
          fnvString(h, k + ':' + (a ? a.length : -1)); if (a) fnvView(h, a);
        }
      }
    }
    return fnvHex(h);
  }

  const { TIME_ALWAYS, TIME_NEVER } = VerdantConstants;

  /** @type {WeakMap<object, import('../api/Verdant').MeshStream>} */
  const decodedLevels = new WeakMap();
  /** A template level decoded to floats (what a viewer's shader does with a TemplateMesh):
   * the same streams as a MeshStream. Decoded once a level and kept while the level is.
   * @param {import('../api/Verdant').TemplateMesh} level @returns {import('../api/Verdant').MeshStream} */
  function decodeTemplateMesh(level) {
    const kept = decodedLevels.get(level);
    if (kept) return kept;
    const n = level.vertexCount;
    const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2), wind = new Float32Array(n * 3), order = new Float32Array(n), ao = new Float32Array(n);
    /** @param {Uint8Array} codes */
    const colours = (codes) => Float32Array.from(codes, (code) => (code / 255) ** 2 * level.colorMax);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = level.positionMin[k] + level.position[i * 3 + k] / 65535 * level.positionRange[k];
        wind[i * 3 + k] = level.windMin[k] + level.wind[i * 3 + k] / 255 * level.windRange[k];
      }
      for (let k = 0; k < 2; k++) uv[i * 2 + k] = level.uvMin[k] + level.uv[i * 2 + k] / 65535 * level.uvRange[k];
      // (the octahedron unfolded: its lower half lies folded over the upper's corners)
      let x = Math.max(-1, level.normal[i * 2] / 127), y = Math.max(-1, level.normal[i * 2 + 1] / 127);
      const z = 1 - Math.abs(x) - Math.abs(y), fold = Math.max(0, -z);
      x += x >= 0 ? -fold : fold; y += y >= 0 ? -fold : fold;
      const length = Math.hypot(x, y, z) || 1;
      normal[i * 3] = x / length; normal[i * 3 + 1] = y / length; normal[i * 3 + 2] = z / length;
      order[i] = level.order[i] / 20;
      ao[i] = level.ao[i] / 255;
    }
    /** @type {import('../api/Verdant').MeshStream} */
    const mesh = { vertexCount: n, position, normal, uv, color: colours(level.color), wind, order, ao, index: level.index instanceof Uint32Array ? level.index : Uint32Array.from(level.index) };
    if (level.color2) mesh.color2 = colours(level.color2);
    if (level.color3) mesh.color3 = colours(level.color3);
    if (level.timeline && level.timelineMin && level.timelineRange) {
      const codes = level.timeline, low = level.timelineMin, span = level.timelineRange;
      mesh.timeline = Float32Array.from(codes, (code, j) => (code === 0 ? TIME_ALWAYS : code === 255 ? TIME_NEVER : low[j % 4] + (code - 1) / 253 * span[j % 4]));
    }
    if (level.origin) mesh.origin = level.origin;
    if (level.loadOffset) mesh.loadOffset = level.loadOffset;
    decodedLevels.set(level, mesh);
    return mesh;
  }


  /** Instance i's life in years [appear, gone); gone is Infinity if still alive
   * @param {InstanceSet} set @param {number} i @returns {[number, number]} */
  function lifeYears(set, i) {
    if (!set.life || !set.lifeMax) return [0, Infinity];
    const a = set.life[i * 2], g = set.life[i * 2 + 1];
    return [a / 65534 * set.lifeMax, g === 65535 ? Infinity : g / 65534 * set.lifeMax];
  }
  /** IEEE half-float bits to a number @param {number} h */
  const fromHalf = (h) => {
    const e = (h >>> 10) & 0x1f, m = h & 0x3ff, sg = h & 0x8000 ? -1 : 1;
    return sg * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
  };
  /**
   * Reference decoder (what a viewer's shader does): instance i as plain numbers; X, Y, Z are
   * the template's axes, scaled.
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
   * Reference decoder: tube i as plain numbers.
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
   * Reference decoder: point j of a tube from decodeTube, as plain numbers.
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
  /** Radius at time t: linear between keys, clamped outside @param {number[]} times @param {number[]} radii @param {number} t */
  function tubeRadius(times, radii, t) {
    if (t <= times[0]) return radii[0];
    for (let k = 0; k + 1 < times.length; k++) if (t <= times[k + 1]) { const d = times[k + 1] - times[k]; return d > 1e-12 ? radii[k] + (radii[k + 1] - radii[k]) * (t - times[k]) / d : radii[k + 1]; }
    return radii[radii.length - 1];
  }

  /** JSON with sorted object keys, for hashing
   * @param {unknown} v @returns {string} */
  const canonical = (v) => {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') {
      const o = /** @type {Record<string, unknown>} */ (v);
      return '{' + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  };
  /** FNV-1a 64 of everything the output depends on (plant parameters and build version):
   * equal keys mean the same plant, e.g. for a variant cache or impostor bake. Season is
   * excluded: every timeline is in the output, so it only affects drawing.
   * @param {Record<string, unknown>} flat
   * @param {string[]} viewOnly  keys that don't affect the plant (VerdantParams.VIEW_ONLY)
   * @param {number} build  VerdantBuildVersion()
   * @param {OutputSelect} [select]  what selectOutput left out, if anything
   * @returns {string} */
  function plantKey(flat, viewOnly, build, select) {
    /** @type {Record<string, unknown>} */
    const p = { ...flat };
    for (const k of viewOnly) delete p[k];
    p.season = 0;
    const h = fnvStart();
    fnvString(h, canonical({ build, params: p, select }));
    return fnvHex(h);
  }

  /** @typedef {{ playback?: boolean }} OutputSelect */
  /** Streams of an instance set, one row per instance: [key, values a row]. */
  const INSTANCE_STREAMS = /** @type {const} */ ([['instances', 24], ['timeline', 4], ['bend', 4], ['loadOffset', 3]]);
  const GONE = 65535;
  /** A tube record's bytes; its `parent` when it has none. */
  const TUBE_BYTES = 16, NO_TUBE = 0xffffffff;
  /**
   * Leaves out of a plant (in place) what GenerateOptions turns off. playback false: the
   * instances gone at the plant's age (InstanceSet.life), then life and anchorTube, sets
   * left empty, and the tubes dead by then. Returns the template indices the kept sets use.
   * @param {any} plant  as the tape holds it (instance sets' `template` an index)
   * @param {OutputSelect} select
   * @returns {Set<number>}
   */
  function selectOutput(plant, select) {
    if (select.playback === false) {
      const kept = [];
      for (const set of plant.instanceSets) {
        if (set.life) {
          const rows = [];
          for (let i = 0; i < set.count; i++) if (set.life[i * 2 + 1] === GONE) rows.push(i);
          if (rows.length < set.count) {
            for (const [key, width] of INSTANCE_STREAMS) {
              const from = set[key];
              if (!from) continue;
              const to = new from.constructor(rows.length * width);
              rows.forEach((row, k) => to.set(from.subarray(row * width, (row + 1) * width), k * width));
              set[key] = to;
            }
            set.count = rows.length;
          }
        }
        delete set.life; delete set.lifeMax; delete set.anchorTube;
        if (set.count > 0) kept.push(set);
      }
      plant.instanceSets = kept;
      if (plant.tubes) standingTubes(plant.tubes);
    }
    return new Set(plant.instanceSets.map((/** @type {any} */ s) => s.template));
  }

  /**
   * Leaves out of a tube set (in place) the tubes dead by the plant's age, with their
   * points; the rest keep their order. A standing tube's parent stands (a tube dies with
   * its parent), so `parent` only needs the new index.
   * @param {TubeSet} set
   */
  function standingTubes(set) {
    const from = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
    const newIndex = new Uint32Array(set.tubeCount).fill(NO_TUBE);
    let tubeCount = 0, pointCount = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      if (from.getUint16(i * TUBE_BYTES + 12, true) !== GONE) continue;
      newIndex[i] = tubeCount++;
      pointCount += from.getUint16(i * TUBE_BYTES + 4, true);
    }
    if (tubeCount === set.tubeCount) return;
    const tubes = new Uint8Array(tubeCount * TUBE_BYTES), to = new DataView(tubes.buffer);
    const points = new Uint8Array(pointCount * TUBE_POINT_BYTES);
    const loadOffset = set.loadOffset && new Int16Array(pointCount * 3), aoKeys = set.aoKeys && new Uint8Array(pointCount * 4);
    let first = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      if (newIndex[i] === NO_TUBE) continue;
      const b = i * TUBE_BYTES, at = newIndex[i] * TUBE_BYTES, oldFirst = from.getUint32(b, true), count = from.getUint16(b + 4, true), parent = from.getUint32(b + 6, true);
      tubes.set(set.tubes.subarray(b, b + TUBE_BYTES), at);
      to.setUint32(at, first, true);
      if (parent !== NO_TUBE) to.setUint32(at + 6, newIndex[parent], true);
      points.set(set.points.subarray(oldFirst * TUBE_POINT_BYTES, (oldFirst + count) * TUBE_POINT_BYTES), first * TUBE_POINT_BYTES);
      if (loadOffset) loadOffset.set(/** @type {Int16Array} */ (set.loadOffset).subarray(oldFirst * 3, (oldFirst + count) * 3), first * 3);
      if (aoKeys) aoKeys.set(/** @type {Uint8Array} */ (set.aoKeys).subarray(oldFirst * 4, (oldFirst + count) * 4), first * 4);
      first += count;
    }
    set.tubes = tubes; set.points = points; set.tubeCount = tubeCount; set.pointCount = pointCount;
    if (loadOffset) set.loadOffset = loadOffset;
    if (aoKeys) set.aoKeys = aoKeys;
  }

  /** Crop weight at season s, interpolating PlantOutput.cropLoad's steps (wrapping over the
   * year). 0 without one. @param {Float32Array | number[] | null | undefined} cropLoad @param {number} s */
  function cropWeightAt(cropLoad, s) {
    const W = cropLoad;
    if (!W || !W.length) return 0;
    const x = (((s % 1) + 1) % 1) * W.length, i = Math.floor(x) % W.length, f = x - Math.floor(x);
    return W[i] + (W[(i + 1) % W.length] - W[i]) * f;
  }

  /** Floats per organ (OrganSet.organs; layout in api/Verdant.d.ts). */
  const { ORGAN_STRIDE } = VerdantConstants;
  /** Floats per frond (FrondOrganSet.organs). */
  const { FROND_STRIDE } = VerdantConstants;

  /** @type {any} */ (globalThis).VerdantOutput = { ORGAN_STRIDE, FROND_STRIDE, templateId, plantKey, selectOutput, cropWeightAt, decodeInstance, decodeTemplateMesh, lifeYears, decodeTube, decodeTubePoint, tubeRadius };
})();

const exported = globalThis.VerdantOutput;
export const ORGAN_STRIDE = exported.ORGAN_STRIDE;
export const FROND_STRIDE = exported.FROND_STRIDE;
export const cropWeightAt = exported.cropWeightAt;
export const lifeYears = exported.lifeYears;
export const decodeInstance = exported.decodeInstance;
export const decodeTube = exported.decodeTube;
export const decodeTubePoint = exported.decodeTubePoint;
export const tubeRadius = exported.tubeRadius;
export const YEARS_NEVER = globalThis.VerdantConstants.YEARS_NEVER;
