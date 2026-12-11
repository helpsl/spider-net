// Verdant 0.0.0-local.c157b57: cpp/build/generated/js/VerdantConstants.js, src/VerdantOutput.js, docs/tubes-to-mesh.js, src/VerdantMesh.js as an ES module.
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

  /** A tube record's bytes, a point record's, and each one's record in the growth stream (TubeGrowth). */
  const TUBE_BYTES = 16, TUBE_POINT_BYTES = 16, TUBE_GROWTH_BYTES = 4, TUBE_GROWTH_POINT_BYTES = 16;
  /** A point's radius keys, and its AO keys' times as shares of the age (TubeGrowth.aoKeys; the last is the point's own). */
  const TUBE_KEYS = 6, TUBE_AO_TIMES = [1 / 8, 2 / 8, 4 / 8, 6 / 8, 1];
  /** @param {number} a @param {number} b @returns {[number, number, number]} */
  function octDecode(a, b) {
    const u = Math.max(-1, a / 127), v = Math.max(-1, b / 127), z = 1 - Math.abs(u) - Math.abs(v);
    let x = u, y = v;
    if (z < 0) { x = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  /**
   * Reference decoder: tube i as plain numbers. `count` its points drawn; `points` all it
   * has (more than count only with a growth stream: a tube shed by the age draws none);
   * `death` the year it was shed (Infinity: standing, or no growth stream).
   * @param {TubeSet} set @param {number} i
   */
  function decodeTube(set, i) {
    const dv = new DataView(set.tubes.buffer, set.tubes.byteOffset), b = i * TUBE_BYTES, par = dv.getUint32(b + 6, true), count = dv.getUint16(b + 4, true), g = set.growth;
    const gv = g && new DataView(g.tubes.buffer, g.tubes.byteOffset), d = gv ? gv.getUint16(i * TUBE_GROWTH_BYTES + 2, true) : 65535;
    return {
      first: dv.getUint32(b, true), count, points: gv ? gv.getUint16(i * TUBE_GROWTH_BYTES, true) : count, parent: par === 0xffffffff ? -1 : par, parentPoint: dv.getUint16(b + 10, true),
      death: d === 65535 || !g ? Infinity : d / 65534 * g.age, order: set.tubes[b + 14], flags: set.tubes[b + 15], capStart: set.tubes[b + 15] & 3, capEnd: (set.tubes[b + 15] >> 2) & 3
    };
  }
  /**
   * Reference decoder: point j as plain numbers, as it is drawn (a plant's: at its age).
   * @param {TubeSet} set @param {number} j
   */
  function decodeTubePoint(set, j) {
    const dv = new DataView(set.points.buffer, set.points.byteOffset), c = j * TUBE_POINT_BYTES, pb = set.points;
    return {
      pos: [0, 1, 2].map((k) => set.positionMin[k] + dv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]),
      normal: octDecode(dv.getInt8(c + 6), dv.getInt8(c + 7)), radius: dv.getUint16(c + 8, true) / 65535 * set.radiusMax,
      loadOffset: set.loadOffset && set.loadOffsetMax ? [0, 1, 2].map((k) => Math.max(-1, /** @type {Int16Array} */ (set.loadOffset)[j * 3 + k] / 32767) * /** @type {number} */ (set.loadOffsetMax)) : [0, 0, 0],
      ao: pb[c + 10] / 255, tint: pb[c + 11] / 255, sway: pb[c + 12] / 255 * set.swayMax, flutter: pb[c + 13] / 255,
      phase: set.phaseRange[0] + pb[c + 14] / 255 * (set.phaseRange[1] - set.phaseRange[0])
    };
  }
  /**
   * Reference decoder: point j's history (TubeGrowth) as plain numbers; `tube` its tube's
   * record (decodeTube), for the death its key times end at.
   * @param {TubeSet} set @param {{ death: number }} tube @param {number} j
   */
  function decodeTubeGrowthPoint(set, tube, j) {
    const g = /** @type {NonNullable<TubeSet['growth']>} */ (set.growth), dv = new DataView(g.points.buffer, g.points.byteOffset), c = j * TUBE_GROWTH_POINT_BYTES, pb = g.points;
    const formed = dv.getUint16(c, true) / 65535 * g.timeMax, end = Math.min(g.age, tube.death), peak = dv.getUint16(c + 2, true) / 65535 * g.radiusMax;
    const times = [formed], radii = [];
    for (let k = 1; k < TUBE_KEYS; k++) times.push(formed + pb[c + 3 + k] / 255 * Math.max(0, end - formed));
    for (let k = 0; k < TUBE_KEYS; k++) radii.push(peak * (pb[c + 9 + k] / 255) ** 2);
    return { formed, times, radii, aoKeys: g.aoKeys ? [0, 1, 2, 3].map((k) => /** @type {Uint8Array} */ (g.aoKeys)[j * 4 + k] / 255) : null };
  }
  /** Radius at time t: linear between keys, clamped outside @param {number[]} times @param {number[]} radii @param {number} t */
  function tubeRadius(times, radii, t) {
    if (t <= times[0]) return radii[0];
    for (let k = 0; k + 1 < times.length; k++) if (t <= times[k + 1]) { const d = times[k + 1] - times[k]; return d > 1e-12 ? radii[k] + (radii[k + 1] - radii[k]) * (t - times[k]) / d : radii[k + 1]; }
    return radii[radii.length - 1];
  }
  /**
   * The tubes as they stood at growth time t (years), from a set with its growth stream: a
   * set of the same tubes and points (their indices hold) with no growth stream, each
   * tube's `count` the points formed by t and the one its tip was growing toward (placed
   * where the tip had got to), none for a tube not yet begun or already shed; radii and AO
   * as then. What a viewer's bake does on the GPU. At the set's age or after, or with no
   * growth stream: the set itself.
   * @param {TubeSet} set @param {number} t @returns {TubeSet}
   */
  function tubesAt(set, t) {
    const g = set.growth;
    if (!g || t >= g.age) return set;
    const tubes = set.tubes.slice(), points = set.points.slice(), tv = new DataView(tubes.buffer), pv = new DataView(points.buffer);
    const gp = new DataView(g.points.buffer, g.points.byteOffset), radiusMax = Math.max(set.radiusMax, g.radiusMax);
    const formedAt = (/** @type {number} */ j) => gp.getUint16(j * TUBE_GROWTH_POINT_BYTES, true) / 65535 * g.timeMax;
    for (let i = 0; i < set.tubeCount; i++) {
      const tube = decodeTube(set, i), first = tube.first;
      let shown = 0;
      if (tube.death > t) while (shown < tube.points && formedAt(first + shown) <= t) shown++;
      const growing = shown > 0 && shown < tube.points;
      tv.setUint16(i * TUBE_BYTES + 4, shown + (growing ? 1 : 0), true);
      for (let k = 0; k < shown + (growing ? 1 : 0); k++) {
        const j = first + k, c = j * TUBE_POINT_BYTES, h = decodeTubeGrowthPoint(set, tube, j);
        pv.setUint16(c + 8, Math.min(65535, Math.round(tubeRadius(h.times, h.radii, t) / radiusMax * 65535)), true);
        if (h.aoKeys) {
          // (linear between the keys' times, held before the first)
          const ao = [...h.aoKeys, points[c + 10] / 255], x = t / g.age;
          let a = ao[0];
          for (let q = 0; q + 1 < TUBE_AO_TIMES.length; q++) if (x > TUBE_AO_TIMES[q]) a = ao[q] + (ao[q + 1] - ao[q]) * Math.min(1, (x - TUBE_AO_TIMES[q]) / (TUBE_AO_TIMES[q + 1] - TUBE_AO_TIMES[q]));
          points[c + 10] = Math.round(a * 255);
        }
        if (k === shown) {
          // (the growing tip: from the last point formed toward this one)
          const f0 = formedAt(j - 1), f1 = h.formed, reached = f1 > f0 ? Math.min(1, Math.max(0, (t - f0) / (f1 - f0))) : 1;
          for (let q = 0; q < 3; q++) { const from = pv.getUint16(c - TUBE_POINT_BYTES + q * 2, true); pv.setUint16(c + q * 2, Math.round(from + (pv.getUint16(c + q * 2, true) - from) * reached), true); }
        }
      }
    }
    const at = { ...set, tubes, points, radiusMax };
    delete at.growth;
    return at;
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
  /** A tube's `parent` when it has none. */
  const NO_TUBE = 0xffffffff;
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
   * Leaves out of a tube set (in place) its growth stream, and with it the tubes it draws
   * no point of (shed by the plant's age) and their points; the rest keep their order. A
   * standing tube's parent stands (a tube dies with its parent), so `parent` only needs
   * the new index.
   * @param {TubeSet} set
   */
  function standingTubes(set) {
    if (!set.growth) return;
    delete set.growth;
    const from = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
    const newIndex = new Uint32Array(set.tubeCount).fill(NO_TUBE);
    let tubeCount = 0, pointCount = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      const count = from.getUint16(i * TUBE_BYTES + 4, true);
      if (!count) continue;
      newIndex[i] = tubeCount++;
      pointCount += count;
    }
    if (tubeCount === set.tubeCount && pointCount === set.pointCount) return;
    const tubes = new Uint8Array(tubeCount * TUBE_BYTES), to = new DataView(tubes.buffer);
    const points = new Uint8Array(pointCount * TUBE_POINT_BYTES);
    const loadOffset = set.loadOffset && new Int16Array(pointCount * 3);
    let first = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      if (newIndex[i] === NO_TUBE) continue;
      const b = i * TUBE_BYTES, at = newIndex[i] * TUBE_BYTES, oldFirst = from.getUint32(b, true), count = from.getUint16(b + 4, true), parent = from.getUint32(b + 6, true);
      tubes.set(set.tubes.subarray(b, b + TUBE_BYTES), at);
      to.setUint32(at, first, true);
      if (parent !== NO_TUBE) to.setUint32(at + 6, newIndex[parent], true);
      points.set(set.points.subarray(oldFirst * TUBE_POINT_BYTES, (oldFirst + count) * TUBE_POINT_BYTES), first * TUBE_POINT_BYTES);
      if (loadOffset) loadOffset.set(/** @type {Int16Array} */ (set.loadOffset).subarray(oldFirst * 3, (oldFirst + count) * 3), first * 3);
      first += count;
    }
    set.tubes = tubes; set.points = points; set.tubeCount = tubeCount; set.pointCount = pointCount;
    if (loadOffset) set.loadOffset = loadOffset;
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

  /** @type {any} */ (globalThis).VerdantOutput = { ORGAN_STRIDE, FROND_STRIDE, templateId, plantKey, selectOutput, cropWeightAt, decodeInstance, decodeTemplateMesh, lifeYears, decodeTube, decodeTubePoint, decodeTubeGrowthPoint, tubeRadius, tubesAt };
})();

// ---- docs/tubes-to-mesh.js
// tubes-to-mesh.js: a Verdant TubeSet (api/Verdant.d.ts, API 33) as a triangle mesh, on the
// CPU. A reference for engines: one that has no GPU tube pass, or wants a mesh to keep or
// bake, ports this. It is not part of Verdant's API (the API exports tubes only) and has no
// dependencies. Its geometry is the reference shader's (the viewer, VS_TUBE), so a mesh
// made here and tubes drawn there match; docs/tubes.md explains both.
//
//   const mesh = tubesToMesh(plant.tubes, { crop: 0 });
//   // mesh.positions, normals, uvs, colors, ao, wind, order (per vertex), indices
//
// It meshes the set as it is. A plant at an earlier growth time is the set of that time,
// made from the set's growth stream: tubesToMesh(tubesAt(plant.tubes, t)), tubesAt from
// output.js.
//
// Options:
//   crop   the crop's weight now, 0 .. 1 (PlantOutput.cropLoad at the season; default 0):
//          adds each point's loadOffset times it
//   sides  (radius m, order) => sides around a ring (default: 12 on the trunk, 8 on its
//          branches, 6 beyond, as the reference renderer; an engine would pick by size)
//   caps   true (default): round ends where a tube's record asks for them
'use strict';

(function (root) {
  const TAU = Math.PI * 2;

  // ---- decoding the records (the tables in api/Verdant.d.ts, TubeSet) ----
  function reader(set) {
    const tv = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
    const pv = new DataView(set.points.buffer, set.points.byteOffset, set.points.byteLength);
    const pb = set.points, s8 = (b) => Math.max(-1, b / 127);
    return {
      tube(i) {
        const b = i * 16, par = tv.getUint32(b + 6, true), caps = set.tubes[b + 15];
        return {
          first: tv.getUint32(b, true), count: tv.getUint16(b + 4, true),
          parent: par === 0xffffffff ? -1 : par, parentPoint: tv.getUint16(b + 10, true), order: set.tubes[b + 14],
          capStart: caps & 3, capEnd: (caps >> 2) & 3, profiled: (caps & 32) !== 0
        };
      },
      pos(j, crop) {
        const c = j * 16, p = [0, 1, 2].map((k) => set.positionMin[k] + pv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]);
        if (crop && set.loadOffset && set.loadOffsetMax) for (let k = 0; k < 3; k++) p[k] += Math.max(-1, set.loadOffset[j * 3 + k] / 32767) * set.loadOffsetMax * crop;
        return p;
      },
      frameNormal(j) {   // octahedral
        const u = s8(pv.getInt8(j * 16 + 6)), v = s8(pv.getInt8(j * 16 + 7)), z = 1 - Math.abs(u) - Math.abs(v);
        const n = z < 0 ? [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1), z] : [u, v, z];
        return norm(n);
      },
      radius(j) { return pv.getUint16(j * 16 + 8, true) / 65535 * set.radiusMax; },
      misc(j) {
        const c = j * 16;
        return {
          ao: pb[c + 10] / 255, tint: pb[c + 11] / 255, sway: pb[c + 12] / 255 * set.swayMax, flutter: pb[c + 13] / 255,
          phase: set.phaseRange[0] + pb[c + 14] / 255 * (set.phaseRange[1] - set.phaseRange[0])
        };
      }
    };
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  function norm(a) { const l = Math.hypot(a[0], a[1], a[2]); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; }
  // a tint (0..1) along the set's colour stops, evenly spaced
  function tintColour(stops, x) {
    const s = Math.min(1, Math.max(0, x)) * (stops.length - 1), k = Math.min(Math.floor(s), stops.length - 2), u = s - k;
    return lerp(stops[k], stops[k + 1], u);
  }

  function tubesToMesh(set, opts = {}) {
    const crop = opts.crop || 0, caps = opts.caps !== false;
    const sidesOf = opts.sides || ((r, order) => (order === 0 ? 12 : order === 1 ? 8 : 6));
    const R = reader(set);
    const P = [], N = [], UV = [], C = [], AO = [], WD = [], OR = [], I = [];

    for (let i = 0; i < set.tubeCount; i++) {
      const tb = R.tube(i), first = tb.first, last = tb.first + tb.count - 1;
      if (!tb.count) continue;   // (none drawn: with a growth stream, a tube shed or not begun)
      const ring = [];   // { c, tan, n, r, j (its point) }
      const tangentAt = (j) => norm(sub(R.pos(Math.min(j + 1, last), crop), R.pos(j > first ? j - 1 : j, crop)));
      for (let j = first; j <= last; j++) ring.push({ c: R.pos(j, crop), tan: tangentAt(j), j });
      const order = tb.order, cs = set.crossSection || {};
      let S = Math.max(3, sidesOf(R.radius(first), order));
      if (tb.profiled) S = Math.max(S, cs.ribCount ? Math.min(48, Math.max(16, cs.ribCount * 4)) : 0, order === 0 ? (cs.buttressCount || 0) * 6 : 0);
      // a profiled tube's radii across (TubeSet.crossSection) at angle th, its slope round, and its shade
      const section = (r, th, fade, along) => {
        let rx = r, ry = r, slope = 0, shade = 1;
        if (!tb.profiled) return { rx, ry, slope, shade };
        if (cs.ribCount > 0) {
          const depth = cs.ribDepth * fade;
          rx = ry = r * (1 + depth * Math.cos(th * cs.ribCount));
          slope = -r * depth * cs.ribCount * Math.sin(th * cs.ribCount);
          shade = 0.86 + 0.14 * Math.cos(th * cs.ribCount) * fade;
        } else if (cs.padRadius > 0) {
          const f = Math.min(r, cs.padRadius), e = Math.max(0, r - cs.padRadius);
          rx = f * cs.padWidth + e; ry = f * cs.padThickness + e;
        }
        const bf = order === 0 && cs.buttressCount > 0 ? Math.max(0, 1 - along / 0.45) ** 1.8 * fade : 0, bc = Math.cos(th * cs.buttressCount);
        if (bf > 0.002 && bc > 0) {
          const add = r * cs.buttressReach * bf * bc ** 5;
          rx += add; ry += add;
          slope += -r * cs.buttressReach * bf * 5 * bc ** 4 * cs.buttressCount * Math.sin(th * cs.buttressCount);
        }
        return { rx, ry, slope, shade };
      };
      // each ring's frame: the point's frame normal made square to the tangent
      let arc = 0;
      for (let q = 0; q < ring.length; q++) {
        const g = ring[q];
        if (q > 0) arc += Math.hypot(...sub(g.c, ring[q - 1].c));
        let n = R.frameNormal(g.j);
        n = sub(n, g.tan.map((v) => v * dot(n, g.tan)));
        n = dot(n, n) > 1e-8 ? norm(n) : norm(cross(g.tan, Math.abs(g.tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        g.n = n; g.b = cross(g.tan, n); g.r = R.radius(g.j); g.v = arc; g.m = R.misc(g.j);
      }
      // a ring of S + 1 vertices (the seam doubled for uvs); dome rings lean along the tangent
      const emit = (g, phi = 0, along = 0) => {
        const base = P.length / 3, col = tintColour(set.tintColors, g.m.tint), fraction = (g.j - first) / Math.max(1, last - first);
        for (let s = 0; s <= S; s++) {
          const th = s / S * TAU, ct = Math.cos(th), st = Math.sin(th);
          const { rx, ry, slope, shade } = section(g.r, th, Math.cos(phi), fraction);
          const k = phi ? Math.max(1e-4, Math.cos(phi)) : 1;
          const rim = [0, 1, 2].map((a) => (g.n[a] * ct * rx + g.b[a] * st * ry) * k);
          P.push(g.c[0] + rim[0] + g.tan[0] * along, g.c[1] + rim[1] + g.tan[1] * along, g.c[2] + rim[2] + g.tan[2] * along);
          let rad;
          if (Math.abs(slope) > 1e-7) rad = norm(cross([0, 1, 2].map((a) => g.n[a] * (-st * rx + ct * slope) + g.b[a] * (ct * rx + st * slope)), g.tan));
          else rad = norm([0, 1, 2].map((a) => g.n[a] * ct / Math.max(1e-5, rx) + g.b[a] * st / Math.max(1e-5, ry)));
          const nn = phi ? norm(rad.map((v, a) => v * Math.cos(phi) + g.tan[a] * Math.sin(phi))) : rad;
          N.push(nn[0], nn[1], nn[2]);
          UV.push(s / S, g.v + along);
          C.push(col[0] * shade, col[1] * shade, col[2] * shade); AO.push(g.m.ao); WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order);
        }
        return base;
      };
      const band = (a, b) => { for (let s = 0; s < S; s++) I.push(a + s, a + s + 1, b + s + 1, a + s, b + s + 1, b + s); };
      let prev = -1;
      for (const g of ring) { const cur = emit(g); if (prev >= 0) band(prev, cur); prev = cur; }
      const tip = ring[ring.length - 1];
      if (caps && tb.capEnd === 2) {   // a round end: three rings over 0.65 radii, as the mesh's
        for (let c = 1; c <= 3; c++) { const phi = c / 3 * Math.PI / 2, cur = emit(tip, phi, Math.sin(phi) * tip.r * 0.65); band(prev, cur); prev = cur; }
      } else if (caps && tb.capEnd === 1) {   // flat: a fan to the centre
        const centre = P.length / 3;
        P.push(...tip.c); N.push(...tip.tan); UV.push(0.5, tip.v); C.push(...tintColour(set.tintColors, tip.m.tint)); AO.push(tip.m.ao); WD.push(tip.m.sway, tip.m.flutter, tip.m.phase); OR.push(order);
        const rimBase = emit({ ...tip });
        for (let s = 0; s < S; s++) I.push(rimBase + s, rimBase + s + 1, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...tip.tan);
      }
      if (caps && tb.capStart === 1) {
        const g = ring[0], centre = P.length / 3, back = g.tan.map((v) => -v);
        P.push(...g.c); N.push(...back); UV.push(0.5, 0); C.push(...tintColour(set.tintColors, g.m.tint)); AO.push(g.m.ao); WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order);
        const rimBase = emit({ ...g });
        for (let s = 0; s < S; s++) I.push(rimBase + s + 1, rimBase + s, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...back);
      }
    }
    return {
      vertexCount: P.length / 3, positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV),
      colors: new Float32Array(C), ao: new Float32Array(AO), wind: new Float32Array(WD), order: new Float32Array(OR), indices: new Uint32Array(I)
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { tubesToMesh };
  else root.tubesToMesh = tubesToMesh;
})(typeof globalThis !== 'undefined' ? globalThis : this);

// ---- src/VerdantMesh.js
// @ts-nocheck
// A plant as plain triangles, on the CPU, for the page's .glb export and the tools: not part
// of the API (an engine draws PlantOutput's tubes, instances and organ sets itself, or ports
// this). Needs VerdantOutput (in Node, tools/VerdantNode.js sets it) and docs/tubes-to-mesh.js.
//
//   supportMesh(plant.supports)                      MeshStream of the supports' shapes
//   plantMesh(plant, templates, { lod, maxTris })    { wood, leaves, repro, support: { pos,
//       norm, col, ao, idx }, tris, lod }: the plant at its age and season, its tubes meshed,
//       every instance alive then placed from its template's level `lod` (or coarser to stay
//       under maxTris), and its organs from `plant.organMesh` (a build with the internal flag
//       organsAsMesh) when there is one
//   plantGlb(plant, templates, name)                 Uint8Array: glTF 2.0 binary. Materials as
//       PlantOutput.materials; meshes wood (tubes), leaves (organs), reproductive and
//       support, each template's finest level placed through EXT_mesh_gpu_instancing;
//       POSITION, NORMAL, TEXCOORD_0, COLOR_0 (linear, keyed colours at the season) and
//       _OCCLUSION (baked AO). Left out: wind, timelines and playback, the crop's bend,
//       per-instance tint and AO, and instances not alive at the age.
'use strict';

(function (root) {
  const output = () => root.VerdantOutput;
  const tubesToMesh = (...a) => (root.tubesToMesh || require('../docs/tubes-to-mesh.js').tubesToMesh)(...a);
  const ramp = (a, b, x) => (b > a ? Math.min(1, Math.max(0, (x - a) / (b - a))) : x >= a ? 1 : 0);
  const CAPSULE_SIDES = 12;

  /** The supports: each capsule a tube with round ends, each box six faces. */
  function supportMesh(supports) {
    const pos = [], norm = [], uv = [], col = [], idx = [];
    const vertex = (p, n, u, v, c) => { pos.push(...p); norm.push(...n); uv.push(u, v); col.push(...c); return pos.length / 3 - 1; };
    const add = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
    for (const c of (supports && supports.capsules) || []) {
      const axis = unit([c.end[0] - c.start[0], c.end[1] - c.start[1], c.end[2] - c.start[2]]);
      const side = unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), across = cross(axis, side);
      // rings from the start's pole to the end's: half spheres either side of the shaft
      const RINGS = 4, rings = [];
      for (let i = 0; i <= RINGS; i++) rings.push([c.start, -Math.cos((i / RINGS) * Math.PI / 2), Math.sin((i / RINGS) * Math.PI / 2)]);
      for (let i = 0; i <= RINGS; i++) rings.push([c.end, Math.sin((i / RINGS) * Math.PI / 2), Math.cos((i / RINGS) * Math.PI / 2)]);
      const first = pos.length / 3;
      rings.forEach(([centre, along, around], r) => {
        for (let j = 0; j <= CAPSULE_SIDES; j++) {
          const t = (j / CAPSULE_SIDES) * Math.PI * 2, out = add(add([0, 0, 0], side, Math.cos(t) * around), across, Math.sin(t) * around);
          const n = add(out, axis, along);
          vertex(add(centre, n, c.radius), unit(n), j / CAPSULE_SIDES, r / (rings.length - 1), c.color);
        }
      });
      for (let r = 0; r + 1 < rings.length; r++)
        for (let j = 0; j < CAPSULE_SIDES; j++) {
          const a = first + r * (CAPSULE_SIDES + 1) + j, b = a + CAPSULE_SIDES + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    for (const box of (supports && supports.boxes) || []) {
      const H = box.halfAxes;
      for (let k = 0; k < 3; k++)
        for (const s of [-1, 1]) {
          const n = unit(H[k].map((x) => x * s)), u = H[(k + 1) % 3], v = H[(k + 2) % 3], centre = add(box.center, H[k], s);
          const first = pos.length / 3;
          for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vertex(add(add(centre, u, a), v, b), n, (a + 1) / 2, (b + 1) / 2, box.color);
          // wound counter-clockwise seen from outside
          if (s > 0) idx.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
          else idx.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
        }
    }
    return { vertexCount: pos.length / 3, position: new Float32Array(pos), normal: new Float32Array(norm), uv: new Float32Array(uv), color: new Float32Array(col), index: new Uint32Array(idx) };
  }

  /** keyed leaf colours blended at the season */
  function coloursAt(s, mat, season, sk) {
    const c1 = s.color || s.colors;
    if (!(s.color2 && mat === 'leaves')) return c1;
    const c2 = s.color2, c3 = s.color3 || s.color2, early = season < sk[2], f = early ? ramp(sk[0], sk[1], season) : ramp(sk[2], sk[3], season);
    const c = new Float32Array(c1.length);
    for (let i = 0; i < c.length; i++) c[i] = early ? c1[i] + (c2[i] - c1[i]) * f : c2[i] + (c3[i] - c2[i]) * f;
    return c;
  }

  /** each instance alive at the plant's age, decoded */
  function liveInstances(plant, templates) {
    const O = output(), age = plant.age;
    return plant.instanceSets.map((set) => {
      const t = templates.get(set.template), d = [];
      if (t) for (let i = 0; i < set.count; i++) { const x = O.decodeInstance(set, i); if (!x.life || (x.life[0] <= age && age < x.life[1])) d.push(x); }
      return { set, t, d };
    });
  }

  function plantMesh(plant, templates, opts = {}) {
    const season = plant.season, sk = plant.seasonKeys, age = plant.age;
    const out = {};
    for (const k of ['wood', 'leaves', 'reproductive', 'support']) out[k] = { pos: [], norm: [], col: [], ao: [], idx: [] };
    /** each vertex placed by place(p, n) if given */
    const add = (s, mat, place, aoMul = 1) => {
      if (!s || !s.vertexCount) return;
      const M = out[mat], base = M.pos.length / 3, P = s.position || s.positions, N = s.normal || s.normals, C = coloursAt(s, mat, season, sk), A = s.ao, I = s.index || s.indices;
      for (let i = 0; i < s.vertexCount; i++) {
        let p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
        if (place) [p, n] = place(p, n);
        M.pos.push(p[0], p[1], p[2]); M.norm.push(n[0], n[1], n[2]);
        M.col.push(C ? C[i * 3] : 1, C ? C[i * 3 + 1] : 1, C ? C[i * 3 + 2] : 1);
        M.ao.push((A ? A[i] : 1) * aoMul);
      }
      for (let i = 0; i < I.length; i++) M.idx.push(base + I[i]);
    };
    if (plant.tubes) add(tubesToMesh(plant.tubes, { time: age }), 'wood');
    add(plant.organMesh, 'leaves');
    add(supportMesh(plant.supports), 'support');
    const live = liveInstances(plant, templates), O = output();
    // a part at level k: the one before where it is null (no coarser than that one)
    const levelOf = (p, k) => { let L = Math.min(k, p.lods.length - 1); while (L > 0 && !p.lods[L]) L--; return p.lods[L] && O.decodeTemplateMesh(p.lods[L]); };
    const trisAt = (k) => live.reduce((a, { t, d }) => a + (t ? d.length * t.parts.reduce((b, p) => { const l = levelOf(p, k); return b + (l ? l.index.length / 3 : 0); }, 0) : 0), 0);
    let lod = opts.lod != null ? opts.lod : 0;
    if (opts.lod == null && opts.maxTris) while (lod < 3 && trisAt(lod) > opts.maxTris) lod++;
    for (const { t, d } of live) {
      if (!t) continue;
      for (const x of d) {
        const s = x.scale || 1e-9;
        const place = (p, n) => [
          [0, 1, 2].map((k) => x.pos[k] + x.X[k] * p[0] + x.Y[k] * p[1] + x.Z[k] * p[2]),
          [0, 1, 2].map((k) => (x.X[k] * n[0] + x.Y[k] * n[1] + x.Z[k] * n[2]) / s)
        ];
        for (const part of t.parts) add(levelOf(part, lod), part.material, place, x.ao);
      }
    }
    const mesh = (m) => ({ pos: Float32Array.from(m.pos), norm: Float32Array.from(m.norm), col: Float32Array.from(m.col), ao: Float32Array.from(m.ao), idx: Uint32Array.from(m.idx) });
    const r = { wood: mesh(out.wood), leaves: mesh(out.leaves), repro: mesh(out.reproductive), support: mesh(out.support), lod };
    r.tris = (r.wood.idx.length + r.leaves.idx.length + r.repro.idx.length + r.support.idx.length) / 3;
    return r;
  }

  function plantGlb(plant, templates, name) {
    const season = plant.season, sk = plant.seasonKeys;
    const chunks = [], bufferViews = [], accessors = [];
    let byteLength = 0;
    const view = (bytes, target) => {
      const pad = (4 - (byteLength % 4)) % 4;
      if (pad) { chunks.push(new Uint8Array(pad)); byteLength += pad; }
      chunks.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      const v = { buffer: 0, byteOffset: byteLength, byteLength: bytes.byteLength };
      if (target) v.target = target;
      bufferViews.push(v); byteLength += bytes.byteLength;
      return bufferViews.length - 1;
    };
    const TYPES = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' };
    const accessor = (arr, n, { target = 34962, minmax = false } = {}) => {
      const count = arr.length / n, a = { bufferView: view(arr, target), componentType: arr instanceof Uint32Array ? 5125 : 5126, count, type: TYPES[n] };
      if (minmax) {
        const lo = Array(n).fill(Infinity), hi = Array(n).fill(-Infinity);
        for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) { const v = arr[i * n + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
        a.min = lo; a.max = hi;
      }
      accessors.push(a); return accessors.length - 1;
    };
    const matNames = ['wood', 'leaves', 'reproductive', 'support'];
    const materials = matNames.map((k) => plant.materials[k]);
    const extensionsUsed = new Set();
    for (const m of materials) for (const e of Object.keys(m.extensions || {})) extensionsUsed.add(e);
    const primitive = (s, material) => {
      const n = s && s.vertexCount;
      if (!n) return null;
      const P = s.position || s.positions, N = s.normal || s.normals, UV = s.uv || s.uvs, idx = s.index || s.indices, col = coloursAt(s, material, season, sk);
      // glTF requires unit normals: renormalise what quantising left
      const Nn = Float32Array.from(N);
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]);
        if (l > 0) for (let k = 0; k < 3; k++) Nn[i * 3 + k] /= l; else Nn[i * 3 + 1] = 1;
      }
      const attributes = { POSITION: accessor(Float32Array.from(P), 3, { minmax: true }), NORMAL: accessor(Nn, 3) };
      if (UV) attributes.TEXCOORD_0 = accessor(Float32Array.from(UV), 2);
      if (col) attributes.COLOR_0 = accessor(Float32Array.from(col, (v) => Math.min(1, Math.max(0, v))), 3);
      if (s.ao) attributes._OCCLUSION = accessor(Float32Array.from(s.ao, (v) => Math.min(1, Math.max(0, v))), 1);
      return { attributes, indices: accessor(Uint32Array.from(idx), 1, { target: 34963 }), material: matNames.indexOf(material) };
    };
    const meshes = [], nodes = [];
    const addMesh = (meshName, prims, extra) => {
      const p = prims.filter(Boolean);
      if (!p.length) return;
      meshes.push({ name: meshName, primitives: p });
      nodes.push({ name: meshName, mesh: meshes.length - 1, ...extra });
    };
    addMesh('wood', [plant.tubes ? primitive(tubesToMesh(plant.tubes), 'wood') : null]);
    addMesh('leaves', [primitive(plant.organMesh, 'leaves')]);
    addMesh('support', [primitive(supportMesh(plant.supports), 'support')]);
    liveInstances(plant, templates).forEach(({ t, d }, si) => {
      if (!t || !d.length) return;
      const T = [], R = [], Sc = [];
      for (const x of d) {
        const s = x.scale || 1e-9, m = [x.X.map((v) => v / s), x.Y.map((v) => v / s), x.Z.map((v) => v / s)];   // columns
        const m00 = m[0][0], m11 = m[1][1], m22 = m[2][2], tr = m00 + m11 + m22;
        let q;
        if (tr > 0) { const k = 0.5 / Math.sqrt(tr + 1); q = [(m[1][2] - m[2][1]) * k, (m[2][0] - m[0][2]) * k, (m[0][1] - m[1][0]) * k, 0.25 / k]; }
        else if (m00 > m11 && m00 > m22) { const k = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * k, (m[1][0] + m[0][1]) / k, (m[2][0] + m[0][2]) / k, (m[1][2] - m[2][1]) / k]; }
        else if (m11 > m22) { const k = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m[1][0] + m[0][1]) / k, 0.25 * k, (m[2][1] + m[1][2]) / k, (m[2][0] - m[0][2]) / k]; }
        else { const k = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m[2][0] + m[0][2]) / k, (m[2][1] + m[1][2]) / k, 0.25 * k, (m[0][1] - m[1][0]) / k]; }
        const ql = Math.hypot(...q);
        T.push(...x.pos); R.push(...q.map((v) => v / ql)); Sc.push(s, s, s);
      }
      const prims = t.parts.map((p) => (p.lods[0] ? primitive(output().decodeTemplateMesh(p.lods[0]), p.material) : null));
      extensionsUsed.add('EXT_mesh_gpu_instancing');
      addMesh(t.kind + ' ' + si, prims, { extensions: { EXT_mesh_gpu_instancing: { attributes: {
        TRANSLATION: accessor(new Float32Array(T), 3), ROTATION: accessor(new Float32Array(R), 4), SCALE: accessor(new Float32Array(Sc), 3) } } } });
    });
    // instance attributes are not vertex buffers: no target on their views
    for (const n of nodes) {
      const ex = n.extensions && n.extensions.EXT_mesh_gpu_instancing;
      if (ex) for (const a of Object.values(ex.attributes)) delete bufferViews[accessors[a].bufferView].target;
    }
    const gltf = {
      asset: { version: '2.0', generator: 'Verdant' },
      extensionsUsed: [...extensionsUsed],
      scene: 0, scenes: [{ name: name || 'plant', nodes: nodes.map((_, i) => i) }],
      nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength }]
    };
    if (extensionsUsed.has('EXT_mesh_gpu_instancing')) gltf.extensionsRequired = ['EXT_mesh_gpu_instancing'];
    const json = new TextEncoder().encode(JSON.stringify(gltf)), jsonLength = json.length + ((4 - (json.length % 4)) % 4);
    const binLength = byteLength + ((4 - (byteLength % 4)) % 4), total = 12 + 8 + jsonLength + 8 + binLength;
    const glb = new Uint8Array(total), dv = new DataView(glb.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jsonLength, true); dv.setUint32(16, 0x4e4f534a, true);
    glb.set(json, 20); glb.fill(0x20, 20 + json.length, 20 + jsonLength);
    dv.setUint32(20 + jsonLength, binLength, true); dv.setUint32(24 + jsonLength, 0x004e4942, true);
    let at = 28 + jsonLength;
    for (const c of chunks) { glb.set(c, at); at += c.byteLength; }
    return glb;
  }

  const api = { supportMesh, plantMesh, plantGlb };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VerdantMesh = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

const exported = globalThis.VerdantMesh;
export const supportMesh = exported.supportMesh;
export const plantGlb = exported.plantGlb;
