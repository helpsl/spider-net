// verdant-host/: VerdantOutput.js as an ES module.
// (the scripts' CommonJS ways out, for Node, find nothing here: a bundler must not follow them)
const module = undefined, require = undefined;
// ---- VerdantConstants.json
globalThis.VerdantConstants = Object.freeze({
  "DecodeError": { "None": 0, "Short": 1, "Hash": 2, "Count": 3, "Value": 4, "Field": 5 },
  "ORGAN_STRIDE": 44,
  "FROND_STRIDE": 40,
  "CROWN_PLACE_STRIDE": 20,
  "TIME_ALWAYS": -2,
  "TIME_NEVER": 3,
  "YEARS_NEVER": 1000000000,
  "PART_BYTES": 262144
});
// ---- verdant-host/VerdantOutput.js
// @ts-check
// Helpers over PlantOutput and Templates: reference decoders for quantised instances and
// tubes (what a viewer's shaders do), crop weight.
/** @typedef {import('@helpsl/verdant').InstanceSet} InstanceSet */
/** @typedef {import('@helpsl/verdant').TubeSet} TubeSet */
/** @typedef {import('@helpsl/verdant').WindRig} WindRig */
'use strict';

(() => {
  const { TIME_ALWAYS, TIME_NEVER } = VerdantConstants;

  /** @type {WeakMap<object, import('@helpsl/verdant').MeshStream>} */
  const decodedLevels = new WeakMap();
  /** A template level decoded to floats (what a viewer's shader does with a TemplateMesh):
   * the same streams as a MeshStream. Decoded once a level and kept while the level is.
   * @param {import('@helpsl/verdant').TemplateMesh} level @returns {import('@helpsl/verdant').MeshStream} */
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
    /** @type {import('@helpsl/verdant').MeshStream} */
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
   * the template's axes, scaled. loadOffset its move under the full crop and loadTurn its turn
   * then (InstanceSet.loadTurn: axis × angle, radians; a flower's or fruit's), which at the
   * crop's weight c turn it about its position by c × loadTurn (PlantOutput.cropLoad).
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
      // the exponent of its colour x (colour / its greatest channel)^pigment
      pigment: set.pigmentMax ? Math.max(-1, dv.getInt8(b + 23) / 127) * set.pigmentMax : 0,
      /** @type {number[] | null} */ timeline: null, bend: [0, 0, 0], loadOffset: [0, 0, 0], loadTurn: [0, 0, 0], life: lifeYears(set, i),
      anchorTube: set.anchorTube && set.anchorTube[i] !== 0xffffffff ? set.anchorTube[i] : -1,
      attachPoint: set.attachPoint && set.attachPoint[i] !== 0xffffffff ? set.attachPoint[i] : -1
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
    if (set.loadTurn && set.loadTurnMax) { const lt = set.loadTurn, m = set.loadTurnMax; out.loadTurn = [0, 1, 2].map((k) => Math.max(-1, lt[i * 3 + k] / 32767) * m); }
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
      ao: pb[c + 10] / 255, tint: pb[c + 11] / 255
    };
  }
  /** A wind rig's tube record's bytes, and its point record's (WindRig). */
  const WIND_TUBE_BYTES = 4, WIND_POINT_BYTES = 4;
  /**
   * Reference decoder: tube i's sway (PlantOutput.windRig): its first mode's frequency (Hz;
   * 0: it moves only as its parent does) and its phase (radians).
   * @param {WindRig} rig @param {number} i
   */
  function decodeWindTube(rig, i) {
    const dv = new DataView(rig.tubes.buffer, rig.tubes.byteOffset), b = i * WIND_TUBE_BYTES;
    return { frequency: dv.getUint16(b, true) / 65535 * rig.frequencyMax, phase: rig.tubes[b + 2] / 255 * 2 * Math.PI };
  }
  /**
   * Reference decoder: point j's sway: its tube's own turn there from the tube's base under
   * the reference wind (radians), and free (0: held by a support).
   * @param {WindRig} rig @param {number} j
   */
  function decodeWindPoint(rig, j) {
    const dv = new DataView(rig.points.buffer, rig.points.byteOffset), b = j * WIND_POINT_BYTES;
    return { turn: dv.getUint16(b, true) / 65535 * rig.turnMax, free: rig.points[b + 2] / 255 };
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
    // (TubeGrowth.shedLobes: each record's offset by its point)
    const shed = new Map(), sl = g.shedLobes, sv = new DataView(sl ? sl.buffer : new ArrayBuffer(0), sl ? sl.byteOffset : 0, sl ? sl.byteLength : 0);
    for (let o = 0; o + 12 <= sv.byteLength; o += 12) shed.set(sv.getUint32(o, true), o);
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
        // (lobes under limbs: none before the point's limbs began, growing in to the age; and those
        // of limbs shed, from when they began to when shed, gone once grown over)
        const onset = gp.getUint8(j * TUBE_GROWTH_POINT_BYTES + 15) / 255 * g.age, lobesIn = Math.min(1, Math.max(0, (t - onset) / Math.max(1e-9, g.age - onset)));
        const sh = shed.get(j);
        let shedIn = 0;
        if (sh !== undefined) {
          const t0 = sv.getUint8(sh + 8) / 255 * g.age, t1 = sv.getUint8(sh + 9) / 255 * g.age, t2 = sv.getUint8(sh + 10) / 255 * g.age;
          shedIn = Math.min(1, Math.max(0, t < t1 ? (t - t0) / Math.max(t1 - t0, 1e-6) : 1 - (t - t1) / Math.max(t2 - t1, 1e-6)));
        }
        for (let q = 0; q < 4; q++) {
          const lobe = pv.getInt8(c + 12 + q) / 127 * lobesIn + (sh !== undefined ? Math.max(-1, sv.getInt8(sh + 4 + q) / 127) * shedIn : 0);
          pv.setInt8(c + 12 + q, Math.round(Math.min(1, Math.max(-1, lobe)) * 127));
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

  /** Crop weight at season s, interpolating PlantOutput.cropLoad's steps (wrapping over the
   * year). 0 without one. @param {Float32Array | number[] | null | undefined} cropLoad @param {number} s */
  function cropWeightAt(cropLoad, s) {
    const W = cropLoad;
    if (!W || !W.length) return 0;
    const x = (((s % 1) + 1) % 1) * W.length, i = Math.floor(x) % W.length, f = x - Math.floor(x);
    return W[i] + (W[(i + 1) % W.length] - W[i]) * f;
  }

  /** Floats per organ (OrganSet.organs; layout in Verdant.d.ts). */
  const { ORGAN_STRIDE } = VerdantConstants;
  /** Floats per frond (FrondOrganSet.organs). */
  const { FROND_STRIDE } = VerdantConstants;

  /** @type {any} */ (globalThis).VerdantOutput = { ORGAN_STRIDE, FROND_STRIDE, cropWeightAt, decodeInstance, decodeTemplateMesh, lifeYears, decodeTube, decodeTubePoint, decodeTubeGrowthPoint, decodeWindTube, decodeWindPoint, tubeRadius, tubesAt };
})();

const exported = globalThis.VerdantOutput;
export const ORGAN_STRIDE = exported.ORGAN_STRIDE;
export const FROND_STRIDE = exported.FROND_STRIDE;
export const cropWeightAt = exported.cropWeightAt;
export const lifeYears = exported.lifeYears;
export const decodeInstance = exported.decodeInstance;
export const decodeTemplateMesh = exported.decodeTemplateMesh;
export const decodeTube = exported.decodeTube;
export const decodeTubePoint = exported.decodeTubePoint;
export const decodeTubeGrowthPoint = exported.decodeTubeGrowthPoint;
export const tubeRadius = exported.tubeRadius;
export const tubesAt = exported.tubesAt;
export const YEARS_NEVER = globalThis.VerdantConstants.YEARS_NEVER;
