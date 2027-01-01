// verdant-host/: VerdantOutput.js, tubes-to-mesh.js, VerdantMesh.js as an ES module.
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

// ---- verdant-host/tubes-to-mesh.js
// tubes-to-mesh.js: a Verdant TubeSet (Verdant.d.ts, API 33) as a triangle mesh, on the
// CPU. A reference for engines: one that has no GPU tube pass, or wants a mesh to keep or
// bake, ports this. It is not part of Verdant's API (the API exports tubes only) and has no
// dependencies. Its geometry is the reference shader's (the viewer, VS_TUBE), so a mesh
// made here and tubes drawn there match; docs/tubes.md explains both.
//
//   const mesh = tubesToMesh(plant.tubes, { crop: 0 });
//   // mesh.positions, normals, uvs, colors, ao, wind, order (per vertex), indices
//   // mesh.jointUvs, joints: at a joint, the parent's bark uv there and (its share, the crotch side)
//
// Its joints are TubeSet's (PlantOutput.vdef, "A joint"): a branch's base swells into a collar
// and fillet on its parent's bark, its normals bend toward the parent's, its colour and AO blend
// into the parent's, with the crotch's ridge shaded in; a material that blends two bark maps
// samples the parent's at jointUvs by the joints' share.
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
//   caps   true (default): round or flat ends and starts where a tube's record asks for them
'use strict';

(function (root) {
  const TAU = Math.PI * 2;

  // ---- decoding the records (the tables in Verdant.d.ts, TubeSet) ----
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
          capStart: caps & 3, capEnd: (caps >> 2) & 3, root: (caps & 16) !== 0, profiled: (caps & 32) !== 0, corners: set.tubes[b + 12]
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
      lobes(j) { const lobeMax = (set.crossSection && set.crossSection.lobeMax) || 0; return [12, 13, 14, 15].map((b) => s8(pv.getInt8(j * 16 + b)) * lobeMax); },
      misc(j) {
        const c = j * 16;
        return {
          ao: pb[c + 10] / 255, tint: pb[c + 11] / 255, sway: 0, flutter: 0, phase: 0   // (the wood's sway: PlantOutput.windRig)
        };
      }
    };
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  function norm(a) { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; }
  // a tint (0..1) along the set's colour stops, evenly spaced
  function tintColour(stops, x) {
    const s = Math.min(1, Math.max(0, x)) * (stops.length - 1), k = Math.min(Math.floor(s), stops.length - 2), u = s - k;
    return lerp(stops[k], stops[k + 1], u);
  }

  const jv = { grow: 1, x: 1, share: 0, crotch: 0, blendN: 0, tx: 0, ty: 0, tz: 0, u: 0, v: 0 };   // (a joint's vertex: seat.vertex)

  function tubesToMesh(set, opts = {}) {
    const crop = opts.crop || 0, caps = opts.caps !== false;
    // opts.barkTile: the bark maps' tile (BarkTexture.tileM): uv in tiles, a whole number round each tube
    const tile = opts.barkTile;
    const sidesOf = opts.sides || ((r, order) => (order === 0 ? 12 : order === 1 ? 8 : 6));
    const R = reader(set);
    const P = [], N = [], UV = [], C = [], AO = [], WD = [], OR = [], I = [], JUV = [], JT = [];
    // each tube drawn so far, for the joints of those it bears (parents come first): its rings,
    // cross-section, sides and uv tiling round it
    const drawn = [], seats = new Map();   // (seats: a parent's points its children leave from, by tube)
    for (let i = 0; i < set.tubeCount; i++) {
      const tb = R.tube(i);
      if (tb.parent >= 0 && tb.count) (seats.get(tb.parent) || seats.set(tb.parent, new Set()).get(tb.parent)).add(tb.parentPoint);
    }
    const swells = [set.junctionSwell || 0, set.rootJunctionSwell || 0];

    for (let i = 0; i < set.tubeCount; i++) {
      const tb = R.tube(i), first = tb.first, last = tb.first + tb.count - 1;
      if (!tb.count) continue;   // (none drawn: with a growth stream, a tube shed or not begun)
      const ring = [];   // { c, tan, n, r, j (its point) }
      const tangentAt = (j) => norm(sub(R.pos(Math.min(j + 1, last), crop), R.pos(j > first ? j - 1 : j, crop)));
      // (every ring of one shape: n, b, r, v, m, lobes set below; d, near for a seated tube)
      const ringAt = (c, tan, j, collar) => ({ c, tan, j, collar, n: null, b: null, r: NaN, v: NaN, bv: NaN, m: null, lobes: null, d: NaN, near: false });   // (NaN: its numbers held as doubles from the start)
      for (let j = first; j <= last; j++) ring.push(ringAt(R.pos(j, crop), tangentAt(j), j, false));
      const order = tb.order, cs = set.crossSection || {};
      const round = tile ? Math.max(1, Math.round(2 * Math.PI * R.radius(first) / tile[0])) : 1, alongTile = tile ? tile[1] : 1;
      let S = Math.max(3, sidesOf(R.radius(first), order));
      const oldWood = tb.profiled && cs.oldWoodRadius && cs.oldWoodRadius[1] > 0 ? cs.oldWoodRadius : null, fluteCount = cs.fluteCount >= 2 ? cs.fluteCount : 0;
      if (tb.profiled) S = Math.max(S, cs.ribCount ? Math.min(48, Math.max(16, cs.ribCount * 4)) : 0, order === 0 ? (cs.buttressCount || 0) * 6 : 0, oldWood ? Math.max(16, Math.min(48, fluteCount * 4)) : 0, tb.corners >= 3 ? Math.max(12, Math.min(48, tb.corners * 4)) : 0);
      // old wood's flutes, lumps and lobes (TubeSet.crossSection): the radius they add at th to a
      // ring g, its slopes round and along, and a groove's floor's share of the sky (its AO)
      const hash = Math.imul(i + 1, 0x9e3779b1) >>> 0, phase = [0, 8, 16, 24].map((b) => ((hash >>> b) & 255) * TAU / 256);
      const oldWoodAt = (g, th, fade) => {
        const out = { add: 0, slope: 0, along: 0, sky: 1 };
        const x = Math.min(1, Math.max(0, (g.r - oldWood[0]) / (oldWood[1] - oldWood[0]))), m = x * x * (3 - 2 * x) * fade;
        if (!(m > 0)) return out;
        const v = g.v, sl = v / cs.lumpLength, ct = Math.cos(th), st = Math.sin(th);
        let add = 0, dth = 0, dv = 0;
        if (fluteCount) {
          const tw = th - cs.fluteTwist * v, wa = tw + phase[0] + sl, X = fluteCount * tw + 0.6 * Math.sin(wa), cw = 0.6 * Math.cos(wa), sx = Math.sin(X), cx = Math.cos(X);
          add = cs.fluteDepth * cx;
          dth = -cs.fluteDepth * sx * (fluteCount + cw);
          dv = -cs.fluteDepth * sx * (-cs.fluteTwist * (fluteCount + cw) + cw / cs.lumpLength);
          // (a groove's floor sees the sky between its ridges, as a trench's floor does: its AO)
          const wedge = Math.PI / fluteCount, deep = 2 * m * cs.fluteDepth;
          out.sky = 1 + (wedge / Math.hypot(wedge, deep) - 1) * (0.5 - 0.5 * cx);
        }
        if (cs.lumpDepth > 0) {
          const a2 = 2 * th + phase[1] + sl, a3 = 3 * th + phase[2] - 1.3 * sl;
          add += cs.lumpDepth * (0.6 * Math.cos(a2) + 0.4 * Math.cos(a3));
          dth -= cs.lumpDepth * (1.2 * Math.sin(a2) + 1.2 * Math.sin(a3));
          dv -= cs.lumpDepth * (0.6 * Math.sin(a2) - 0.52 * Math.sin(a3)) / cs.lumpLength;
        }
        if (cs.lobeMax > 0) for (let k = 0; k < 4; k += 2) {
          const lx = g.lobes[k], ly = g.lobes[k + 1], size = Math.hypot(lx, ly);
          if (size < 1e-4) continue;
          const q = 0.5 + 0.5 * (ct * lx + st * ly) / size;
          add += size * q ** 4;
          dth += 2 * q ** 3 * (ct * ly - st * lx);
        }
        out.add = g.r * m * add; out.slope = g.r * m * dth; out.along = g.r * m * dv;
        return out;
      };
      // a profiled tube's radii across (TubeSet.crossSection) at angle th, its slope round, its shade and its sky
      const section = (g, th, fade, along) => {
        const r = g.r;
        let rx = r, ry = r, slope = 0, slopeAlong = 0, shade = 1, sky = 1;
        if (!tb.profiled) return { rx, ry, slope, slopeAlong, shade, sky };
        if (tb.corners >= 3) {
          // a polygonal stem: a rounded regular polygon, its corners on r, rounding off as it thickens
          const rr = cs.cornerRoundRadius || [0, 0], x = rr[1] > 0 ? Math.min(1, Math.max(0, (r - rr[0]) / (rr[1] - rr[0]))) : 0;
          const rounding = cs.cornerRounding + (1 - cs.cornerRounding) * x * x * (3 - 2 * x);
          const N = tb.corners, q = rounding * r, c = r - q, wedge = Math.PI / N;
          const psi = th - 2 * wedge * Math.floor(th / (2 * wedge) + 0.5), a = Math.abs(psi);
          let R, normalAngle;
          if (a >= Math.atan2(q * Math.sin(wedge), c + q * Math.cos(wedge))) { R = (c * Math.cos(wedge) + q) / Math.cos(a - wedge); normalAngle = wedge; }
          else { R = c * Math.cos(a) + Math.sqrt(Math.max(0, q * q - (c * Math.sin(a)) ** 2)); normalAngle = Math.atan2(R * Math.sin(a), R * Math.cos(a) - c); }
          rx = ry = r + (R - r) * fade;
          slope = -R * Math.tan(normalAngle - a) * Math.sign(psi) * fade;
        } else if (cs.ribCount > 0) {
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
        if (oldWood) {
          const o = oldWoodAt(g, th, fade);
          rx += o.add; ry += o.add; slope += o.slope; slopeAlong = o.along; sky = o.sky;
        }
        return { rx, ry, slope, slopeAlong, shade, sky };
      };
      // each ring's frame: the point's frame normal made square to the tangent; v its arc length
      // (old wood's shape) and bv its bark's place along it, a fork's shoot's running on from its
      // parent's (TubeSet, "A fork")
      const fromParent = tb.parent >= 0 && drawn[tb.parent] && tb.parentPoint === drawn[tb.parent].count - 1 && drawn[tb.parent].ring[tb.parentPoint];
      const barkStart = fromParent ? fromParent.bv : 0;
      let arc = 0;
      for (let q = 0; q < ring.length; q++) {
        const g = ring[q];
        if (q > 0) arc += Math.hypot(...sub(g.c, ring[q - 1].c));
        let n = R.frameNormal(g.j);
        n = sub(n, g.tan.map((v) => v * dot(n, g.tan)));
        n = dot(n, n) > 1e-8 ? norm(n) : norm(cross(g.tan, Math.abs(g.tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        g.n = n; g.b = cross(g.tan, n); g.r = R.radius(g.j); g.v = arc; g.bv = barkStart + arc; g.m = R.misc(g.j); g.lobes = R.lobes(g.j);
      }
      // (kept for its children: only the rings they leave from)
      const kept = seats.get(i);
      if (kept) drawn[i] = { ring: Object.fromEntries(ring.filter((g) => !g.collar && kept.has(g.j - first)).map((g) => [g.j - first, g])), count: tb.count, section, round, alongTile, first, last, profiled: tb.profiled };
      // its seat on its parent (TubeSet.junctionSwell): the parent's ring there, its bark (its
      // cross-section's radius) toward a direction, and how far a place is from its axis
      let seat = null;
      const pd = tb.parent >= 0 ? drawn[tb.parent] : null, pg = pd && pd.ring[tb.parentPoint];
      if (pg && ring.length > 1 && Math.hypot(...sub(ring[0].c, pg.c)) < pg.r * 0.75 + 1e-4) {
        const atTip = tb.parentPoint === pd.count - 1, out = norm(sub(ring[1].c, ring[0].c));
        // (fromAxis: a place's offset from the parent's axis, and [3] its distance along it)
        const fromAxis = (v) => {
          const x = v[0] - pg.c[0], y = v[1] - pg.c[1], z = v[2] - pg.c[2], past = x * pg.tan[0] + y * pg.tan[1] + z * pg.tan[2], k = atTip ? Math.min(past, 0) : past;
          return [x - pg.tan[0] * k, y - pg.tan[1] * k, z - pg.tan[2] * k, past];
        };
        const fromAxisLength = (v) => { const q = fromAxis(v); return Math.hypot(q[0], q[1], q[2]); };
        // (a round parent's bark is its radius; a profiled one's, its cross-section toward dir,
        // its old wood at dir's own place along it)
        const fraction = (pg.j - pd.first) / Math.max(1, pd.last - pd.first);
        const bark = pd.profiled ? (dir) => {
          const th = Math.atan2(dot(dir, pg.b), dot(dir, pg.n)), sec = pd.section({ ...pg, v: pg.v + (dir[3] || 0) }, th < 0 ? th + TAU : th, 1, fraction);
          return 1 / Math.hypot(Math.cos(th) / sec.rx, Math.sin(th) / sec.ry);
        } : () => pg.r;
        const up = sub(pg.tan, out.map((t) => t * dot(pg.tan, out)));
        seat = { pg, pd, out, fromAxis, bark, rb: Math.max(ring[0].r, 1e-5), swell: swells[tb.root ? 1 : 0], up: dot(up, up) > 1e-6 ? norm(up) : null, col: tintColour(set.tintColors, pg.m.tint) };
        seat.ringBark = bark(out);
        // the collar's rings, as the viewer's (TubeCurveRings): from the base to 1.5 of its radii
        // out of the bark, closing on it
        const dA = fromAxisLength(ring[0].c), span = Math.max(1e-6, fromAxisLength(ring[1].c) - dA), extra = [];
        for (const f of [1 / 4, 2 / 4, 3 / 4, 1]) {
          const u = (seat.ringBark + 1.5 * seat.rb * f * f - dA) / span;
          if (u > (extra.length ? extra[extra.length - 1].u : 0) + 1e-4 && u < 1 - 1e-4) extra.push({ u });
        }
        const g0 = ring[0], g1 = ring[1];
        ring.splice(1, 0, ...extra.map(({ u }) => {
          const g = ringAt(lerp(g0.c, g1.c, u), out, g0.j, true);
          g.n = g0.n; g.b = g0.b; g.r = g0.r + (g1.r - g0.r) * u; g.v = g0.v + (g1.v - g0.v) * u; g.bv = g0.bv + (g1.bv - g0.bv) * u; g.m = g0.m; g.lobes = g0.lobes;
          return g;
        }));
        // (the rings whose rims may reach the collar's end)
        for (const g of ring) { g.d = fromAxisLength(g.c); g.near = g.d < seat.ringBark + 1.5 * seat.rb + 1.5 * g.r; }
        // a vertex of ring g at rim point (rx, ry, rz) out from its centre, radial direction
        // (dx, dy, dz), `along` its tangent: the collar's swell of its rim, how far out of the
        // bark (x), the parent's share, its normal's turn toward the parent, the crotch side and
        // the parent's bark uv, into the scratch `jv`
        const rb = seat.rb, ringBark = seat.ringBark, swell = seat.swell, sup = seat.up;
        seat.vertex = (g, rx, ry, rz, dx, dy, dz, along, phi) => {
          let grow = 1;
          if (swell > 0) {
            const q0 = fromAxis([g.c[0] + rx, g.c[1] + ry, g.c[2] + rz]), away = Math.sqrt(q0[0] * q0[0] + q0[1] * q0[1] + q0[2] * q0[2]);
            const x = Math.min(1, Math.max(0, (away - bark(q0)) / (1.5 * rb)));
            const facing = Math.min(1.5, Math.max(0, 1 - (dx * q0[0] + dy * q0[1] + dz * q0[2]) / Math.max(away, 1e-6)));
            grow = 1 + swell * facing * (1 - x) * (1 - x);
            if (g.d < ringBark) grow = Math.min(grow, Math.max(ringBark * (0.7 + 0.2 * g.d / ringBark), Math.min(g.r, 0.97 * ringBark)) / Math.max(g.r, 1e-6));
          }
          const p = [g.c[0] + rx * grow + g.tan[0] * along, g.c[1] + ry * grow + g.tan[1] * along, g.c[2] + rz * grow + g.tan[2] * along];
          const q = fromAxis(p), away = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]), b = bark(q), inv = 1 / Math.max(away, 1e-6);
          const x = Math.min(1, Math.max(0, (away - b) / (1.5 * rb))), e = Math.min(1, Math.max(0, (away - b) / (1.2 * rb)));
          const sd = sup ? Math.min(1, Math.max(0, (dx * sup[0] + dy * sup[1] + dz * sup[2] - 0.1) / 0.8)) : 0;
          const ex = p[0] - pg.c[0], ey = p[1] - pg.c[1], ez = p[2] - pg.c[2];
          const th = Math.atan2(ex * pg.b[0] + ey * pg.b[1] + ez * pg.b[2], ex * pg.n[0] + ey * pg.n[1] + ez * pg.n[2]);
          jv.grow = grow; jv.x = x; jv.share = 1 - x * x * (3 - 2 * x); jv.crotch = sd * sd * (3 - 2 * sd);
          jv.blendN = phi ? 0 : 0.85 * (1 - e * e * (3 - 2 * e)); jv.tx = q[0] * inv; jv.ty = q[1] * inv; jv.tz = q[2] * inv;
          jv.u = (th < 0 ? th + TAU : th) / TAU * pd.round; jv.v = (pg.bv + q[3]) / pd.alongTile;
        };
      }
      // a ring of S + 1 vertices (the seam doubled for uvs); dome rings lean along the tangent
      const emit = (g, phi = 0, along = 0) => {
        const base = P.length / 3, col = tintColour(set.tintColors, g.m.tint), fraction = (g.j - first) / Math.max(1, last - first);
        for (let s = 0; s <= S; s++) {
          const th = s / S * TAU, ct = Math.cos(th), st = Math.sin(th);
          const { rx, ry, slope, slopeAlong, shade, sky } = section(g, th, Math.cos(phi), fraction);
          const k = phi ? Math.max(1e-4, Math.cos(phi)) : 1;
          const rim = [0, 1, 2].map((a) => (g.n[a] * ct * rx + g.b[a] * st * ry) * k);
          let jointX = 1, share = 0, crotch = 0, blendN = 0, pu = 0, pv = 0, grow = 1;
          if (seat && g.near) {
            // where it comes out of its parent: the collar and the fillet, its normal and bark turned to the parent's
            seat.vertex(g, rim[0], rim[1], rim[2], g.n[0] * ct + g.b[0] * st, g.n[1] * ct + g.b[1] * st, g.n[2] * ct + g.b[2] * st, along, phi);
            grow = jv.grow; jointX = jv.x; share = jv.share; crotch = jv.crotch; blendN = jv.blendN; pu = jv.u; pv = jv.v;
          }
          P.push(g.c[0] + rim[0] * grow + g.tan[0] * along, g.c[1] + rim[1] * grow + g.tan[1] * along, g.c[2] + rim[2] * grow + g.tan[2] * along);
          let rad;
          if (Math.abs(slope) > 1e-7) rad = norm(cross([0, 1, 2].map((a) => g.n[a] * (-st * rx + ct * slope) + g.b[a] * (ct * rx + st * slope)), [0, 1, 2].map((a) => g.tan[a] + (g.n[a] * ct + g.b[a] * st) * slopeAlong)));
          else rad = norm([0, 1, 2].map((a) => g.n[a] * ct / Math.max(1e-5, rx) + g.b[a] * st / Math.max(1e-5, ry)));
          let nn = phi ? norm(rad.map((v, a) => v * Math.cos(phi) + g.tan[a] * Math.sin(phi))) : rad;
          if (blendN > 0) nn = norm([nn[0] + (jv.tx - nn[0]) * blendN, nn[1] + (jv.ty - nn[1]) * blendN, nn[2] + (jv.tz - nn[2]) * blendN]);
          N.push(nn[0], nn[1], nn[2]);
          UV.push(s / S * round, (g.bv + along) / alongTile);
          if (share > 0) {
            // toward the parent's colour and AO; the crotch's ridge and the collar's folds as shade
            // (the folds' mean: too fine for its rings), as the viewer's far tubes
            const pc = seat.col, ridge = (1 - 0.45 * (set.barkRidge || 0) * crotch * Math.sin(Math.PI * Math.min(1, jointX / 0.3))) * (1 - 0.15 * (set.collarWrinkles || 0) * (1 - jointX));
            C.push((col[0] * shade + (pc[0] - col[0] * shade) * share) * ridge, (col[1] * shade + (pc[1] - col[1] * shade) * share) * ridge, (col[2] * shade + (pc[2] - col[2] * shade) * share) * ridge);
            AO.push(g.m.ao * sky + (seat.pg.m.ao - g.m.ao * sky) * share);
          } else { C.push(col[0] * shade, col[1] * shade, col[2] * shade); AO.push(g.m.ao * sky); }
          WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order);
          JUV.push(pu, pv); JT.push(share, crotch);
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
        P.push(...tip.c); N.push(...tip.tan); UV.push(0.5 * round, tip.bv / alongTile); C.push(...tintColour(set.tintColors, tip.m.tint)); AO.push(tip.m.ao); WD.push(tip.m.sway, tip.m.flutter, tip.m.phase); OR.push(order); JUV.push(0, 0); JT.push(0, 0);
        const rimBase = emit({ ...tip });
        for (let s = 0; s < S; s++) I.push(rimBase + s, rimBase + s + 1, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...tip.tan);
      }
      if (caps && tb.capStart === 2) {   // a round start (a stem's foot above the soil line): a round end's dome, facing back
        const g0 = ring[0], g = { ...g0, tan: g0.tan.map((v) => -v), b: g0.b.map((v) => -v), near: false };
        let back = emit(g);
        for (let c = 1; c <= 3; c++) { const phi = c / 3 * Math.PI / 2, cur = emit(g, phi, Math.sin(phi) * g.r * 0.65); band(back, cur); back = cur; }
      } else if (caps && tb.capStart === 1) {
        const g = ring[0], centre = P.length / 3, back = g.tan.map((v) => -v);
        P.push(...g.c); N.push(...back); UV.push(0.5, g.bv / alongTile); C.push(...tintColour(set.tintColors, g.m.tint)); AO.push(g.m.ao); WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order); JUV.push(0, 0); JT.push(0, 0);
        const rimBase = emit({ ...g });
        for (let s = 0; s < S; s++) I.push(rimBase + s + 1, rimBase + s, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...back);
      }
    }
    return {
      vertexCount: P.length / 3, positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV),
      colors: new Float32Array(C), ao: new Float32Array(AO), wind: new Float32Array(WD), order: new Float32Array(OR), indices: new Uint32Array(I),
      jointUvs: new Float32Array(JUV), joints: new Float32Array(JT)
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { tubesToMesh };
  else root.tubesToMesh = tubesToMesh;
})(typeof globalThis !== 'undefined' ? globalThis : this);

// ---- verdant-host/VerdantMesh.js
// @ts-nocheck
// A plant as plain triangles, on the CPU, for the page's .glb export and the tools: not part
// of the API (an engine draws PlantOutput's tubes, instances and organ sets itself, or ports
// this). Needs VerdantOutput (in Node, tools/VerdantNode.js sets it) and tubes-to-mesh.js.
//
//   supportMesh(plant.supports, plant.medium)        MeshStream of the supports' shapes, and of the
//       growing medium when there is one (its top a disc; a Block's side and bottom too)
//   plantMesh(plant, templates, { lod, maxTris })    { wood, leaves, repro, support: { pos,
//       norm, col, ao, idx }, tris, lod }: the plant at its age and season, its tubes meshed,
//       every instance alive then placed from its template's level `lod` (or coarser to stay
//       under maxTris), and its organs from `plant.organMesh` (a build with the internal flag
//       organsAsMesh) when there is one, its triangles from organMeshReproductiveFirstIndex
//       on in repro
//   plantGlb(plant, templates, name)                 Uint8Array: glTF 2.0 binary. Materials as
//       PlantOutput.materials (and a patterned fruit skin's and petals': FruitSkin.material,
//       PetalPattern.material; with Material.underside the leaves single-sided and a
//       leavesUnderside material for their back faces, a primitive of their own wound the other
//       way, its normalTexture and baseColorTexture made from the underside's image); meshes wood (tubes), leaves (organs), reproductive and
//       support, each template's finest level placed through EXT_mesh_gpu_instancing;
//       POSITION, NORMAL, TEXCOORD_0, COLOR_0 (linear, keyed colours at the season; on a
//       patterned fruit skin or petals, the colour over the one its base colour texture is
//       drawn on: the skin's ripe colour over FruitSkin.skinColor) and
//       _OCCLUSION (baked AO); the materials' images (PlantMaterials.images: the leaves' veins, the bark's maps)
//       as PNG textures. Left out: wind, timelines and playback, the crop's bend,
//       per-instance tint and AO, and instances not alive at the age.
'use strict';

(function (root) {
  const output = () => root.VerdantOutput;
  const tubesToMesh = (...a) => (root.tubesToMesh || require('./tubes-to-mesh.js').tubesToMesh)(...a);
  const ramp = (a, b, x) => (b > a ? Math.min(1, Math.max(0, (x - a) / (b - a))) : x >= a ? 1 : 0);
  const CAPSULE_SIDES = 12, MEDIUM_SIDES = 48;

  /** The supports: each capsule a tube with round ends, each box six faces; and the medium. */
  function supportMesh(supports, medium) {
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
          // wound counter-clockwise seen from outside (the rings turn counter-clockwise about the axis)
          idx.push(a, a + 1, b, a + 1, b + 1, b);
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
    if (medium) {
      // the top a fan about its centre, square to its normal; a Block's wall and bottom below it
      const n = unit(medium.normal), side = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), across = cross(n, side);
      const R = medium.radiusM, D = medium.depthM, c = medium.color, bottom = add(medium.center, n, -D);
      const rim = (j) => { const t = (j / MEDIUM_SIDES) * Math.PI * 2; return add(add([0, 0, 0], side, Math.cos(t)), across, Math.sin(t)); };
      const disc = (centre, up) => {
        const first = vertex(centre, up, 0.5, 0.5, c);
        for (let j = 0; j <= MEDIUM_SIDES; j++) { const o = rim(j); vertex(add(centre, o, R), up, 0.5 + o[0] / 2, 0.5 + o[2] / 2, c); }
        // wound counter-clockwise seen from the side up faces (side × across = n)
        for (let j = 0; j < MEDIUM_SIDES; j++) up === n ? idx.push(first, first + 1 + j, first + 2 + j) : idx.push(first, first + 2 + j, first + 1 + j);
      };
      disc(medium.center, n);
      if (D > 0) {
        disc(bottom, n.map((x) => -x));
        const first = pos.length / 3;
        for (let j = 0; j <= MEDIUM_SIDES; j++) {
          const o = rim(j);
          vertex(add(medium.center, o, R), o, j / MEDIUM_SIDES, 0, c);
          vertex(add(bottom, o, R), o, j / MEDIUM_SIDES, 1, c);
        }
        for (let j = 0; j < MEDIUM_SIDES; j++) { const a = first + j * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
      }
    }
    return { vertexCount: pos.length / 3, position: new Float32Array(pos), normal: new Float32Array(norm), uv: new Float32Array(uv), color: new Float32Array(col), index: new Uint32Array(idx) };
  }

  /** keyed leaf colours blended at the season */
  function coloursAt(s, mat, season, sk) {
    const c1 = s.color || s.colors;
    if (s.color2 && mat === 'fruitSkin') return s.color2;
    if (!(s.color2 && mat === 'leaves')) return c1;
    const c2 = s.color2, c3 = s.color3 || s.color2, early = season < sk[2], f = early ? ramp(sk[0], sk[1], season) : ramp(sk[2], sk[3], season);
    const c = new Float32Array(c1.length);
    for (let i = 0; i < c.length; i++) c[i] = early ? c1[i] + (c2[i] - c1[i]) * f : c2[i] + (c3[i] - c2[i]) * f;
    return c;
  }

  /**
   * The organ mesh (PlantOutput.organMesh) as its two materials' meshes: its triangles before
   * organMeshReproductiveFirstIndex the leaves', from there the reproductive's (the flower and
   * fruit stalks, storage organs), each with only the vertices its triangles use.
   */
  function organMeshParts(plant) {
    const m = plant.organMesh;
    if (!m || !m.vertexCount) return { leaves: null, reproductive: null };
    const I = m.index, first = Math.min(I.length, Math.max(0, plant.organMeshReproductiveFirstIndex || 0));
    const part = (from, to) => {
      if (to <= from) return null;
      const remap = new Int32Array(m.vertexCount).fill(-1), used = [];
      const index = new Uint32Array(to - from);
      for (let i = from; i < to; i++) { const v = I[i]; if (remap[v] < 0) { remap[v] = used.length; used.push(v); } index[i - from] = remap[v]; }
      const out = { vertexCount: used.length, index };
      for (const [k, a] of Object.entries(m)) {
        if (k === 'vertexCount' || k === 'index' || !ArrayBuffer.isView(a) || a.length % m.vertexCount) continue;
        const per = a.length / m.vertexCount, o = new a.constructor(used.length * per);
        used.forEach((v, j) => o.set(a.subarray(v * per, v * per + per), j * per));
        out[k] = o;
      }
      return out;
    };
    return { leaves: part(0, first), reproductive: part(first, I.length) };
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
      const M = out[mat === 'fruitSkin' || mat === 'petals' ? 'reproductive' : mat], base = M.pos.length / 3, P = s.position || s.positions, N = s.normal || s.normals, C = coloursAt(s, mat, season, sk), A = s.ao, I = s.index || s.indices;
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
    const organs = organMeshParts(plant);
    add(organs.leaves, 'leaves');
    add(organs.reproductive, 'reproductive');
    add(supportMesh(plant.supports, plant.medium), 'support');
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

  // An RGBA8 image (PlantMaterials.images) as a PNG: its deflate stream in stored blocks
  // (uncompressed), no colour space chunk (the values are linear, as glTF's normal textures)
  let crcTable = null;
  function pngOf(image) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
    }
    const crc = (bytes) => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const { width, height, pixels } = image, rowBytes = width * 4 + 1;
    const raw = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * rowBytes + 1);
    const BLOCK = 65535, blocks = Math.max(1, Math.ceil(raw.length / BLOCK)), z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
    z[0] = 0x78; z[1] = 0x01;
    let at = 2, a = 1, b = 0;
    for (let i = 0; i < blocks; i++) {
      const part = raw.subarray(i * BLOCK, Math.min(raw.length, (i + 1) * BLOCK)), n = part.length;
      z[at++] = i === blocks - 1 ? 1 : 0; z[at++] = n & 255; z[at++] = n >>> 8; z[at++] = ~n & 255; z[at++] = (~n >>> 8) & 255;
      z.set(part, at); at += n;
    }
    for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
    new DataView(z.buffer).setUint32(at, ((b << 16) | a) >>> 0);
    const chunk = (type, data) => {
      const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
      dv.setUint32(0, data.length);
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      out.set(data, 8);
      dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
      return out;
    };
    const header = new Uint8Array(13), hv = new DataView(header.buffer);
    hv.setUint32(0, width); hv.setUint32(4, height); header[8] = 8; header[9] = 6;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
    const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { png.set(p, o); o += p.length; }
    return png;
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
    // (with Material.underside: the leaves' back faces as a primitive of their own, wound the
    // other way, in a material of the underside's: glTF has no back-face material)
    const under = plant.materials.leaves.underside, imageCount = (plant.materials.images || []).length, leafSum = [0, 0, 0, 0];
    if (under) {
      const { underside, ...leaves } = plant.materials.leaves;
      materials[matNames.indexOf('leaves')] = { ...leaves, doubleSided: false };
      matNames.push('leavesUnderside');
      // (its normal map and colour from the underside's image, where the leaves' images were
      // baked: LeafUnderside.texture; without, the leaves' own material on the back faces)
      materials.push(underside.texture
        ? { ...leaves, name: 'leavesUnderside', doubleSided: false, normalTexture: { index: imageCount, scale: underside.texture.scale },
          pbrMetallicRoughness: { ...leaves.pbrMetallicRoughness, baseColorTexture: { index: imageCount + 1 } } }
        : { ...leaves, name: 'leavesUnderside', doubleSided: false });
    }
    for (const k of ['fruitSkin', 'petals']) if (plant.materials[k]) { matNames.push(k); materials.push(plant.materials[k].material); }
    const extensionsUsed = new Set();
    for (const m of materials) for (const e of Object.keys(m.extensions || {})) extensionsUsed.add(e);
    // a patterned surface's base colour texture is its albedo drawn on its own colour
    // (FruitSkin.skinColor; PetalPattern.baseColor to tipColor along v): its COLOR_0 that over it
    const ownColours = (s, material, c) => {
      const skin = material === 'fruitSkin' && plant.materials.fruitSkin, petals = material === 'petals' && plant.materials.petals, UV = s.uv || s.uvs;
      if (!c || !(skin || (petals && UV))) return c;
      const out = new Float32Array(c.length);
      for (let i = 0; i < c.length / 3; i++) for (let k = 0; k < 3; k++) {
        const own = skin ? skin.skinColor[k] : petals.baseColor[k] + (petals.tipColor[k] - petals.baseColor[k]) * Math.min(1, Math.max(0, UV[i * 2 + 1]));
        out[i * 3 + k] = own > 1e-4 ? Math.min(1, c[i * 3 + k] / own) : 1;
      }
      return out;
    };
    const primitive = (s, material) => {
      const n = s && s.vertexCount;
      if (!n) return null;
      const P = s.position || s.positions, N = s.normal || s.normals, UV = s.uv || s.uvs, idx = s.index || s.indices, col = ownColours(s, material, coloursAt(s, material, season, sk));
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
      const front = { attributes, indices: accessor(Uint32Array.from(idx), 1, { target: 34963 }), material: matNames.indexOf(material) };
      if (!(under && material === 'leaves')) return front;
      if (col) for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) leafSum[k] += col[i * 3 + k]; leafSum[3]++; }
      const back = Uint32Array.from(idx);
      for (let i = 0; i + 2 < back.length; i += 3) { const v = back[i + 1]; back[i + 1] = back[i + 2]; back[i + 2] = v; }
      return [front, { attributes: { ...attributes, NORMAL: accessor(Nn.map((v) => -v), 3) }, indices: accessor(back, 1, { target: 34963 }), material: matNames.indexOf('leavesUnderside') }];
    };
    const meshes = [], nodes = [];
    const addMesh = (meshName, prims, extra) => {
      const p = prims.flat().filter(Boolean);
      if (!p.length) return;
      meshes.push({ name: meshName, primitives: p });
      nodes.push({ name: meshName, mesh: meshes.length - 1, ...extra });
    };
    const barkMaps = plant.materials.wood.extras && plant.materials.wood.extras.bark && plant.materials.wood.extras.bark.texture;
    addMesh('wood', [plant.tubes ? primitive(tubesToMesh(plant.tubes, { barkTile: barkMaps ? barkMaps.tileM : undefined }), 'wood') : null]);
    const organs = organMeshParts(plant);
    addMesh('leaves', [primitive(organs.leaves, 'leaves')]);
    addMesh('reproductive', [primitive(organs.reproductive, 'reproductive')]);
    addMesh('support', [primitive(supportMesh(plant.supports, plant.medium), 'support')]);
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
    // the materials' images (their textures index them)
    const sources = (plant.materials.images || []).slice();
    if (under?.texture) {
      // the underside's image as glTF reads it on a back face: a normal map (its RG turned with
      // the face, B out of it) and a base colour toward the sori's (over the leaves' mean colour)
      const im = sources[under.texture.index], px = im.pixels, normal = new Uint8Array(px.length), tone = new Uint8Array(px.length);
      const mean = [0, 1, 2].map((k) => (leafSum[3] ? leafSum[k] / leafSum[3] : 0.1)), toward = under.soriColor.map((c, k) => Math.min(1, c / Math.max(1e-3, mean[k])));
      for (let i = 0; i < px.length; i += 4) {
        const x = px[i] / 127.5 - 1, y = px[i + 1] / 127.5 - 1, cover = px[i + 2] / 255;
        normal[i] = 255 - px[i]; normal[i + 1] = 255 - px[i + 1]; normal[i + 2] = Math.round(127.5 + 127.5 * Math.sqrt(Math.max(0, 1 - x * x - y * y))); normal[i + 3] = 255;
        for (let k = 0; k < 3; k++) tone[i + k] = Math.round(255 * (1 + (toward[k] - 1) * cover));
        tone[i + 3] = 255;
      }
      sources.push({ ...im, pixels: normal, repeat: false }, { ...im, pixels: tone, repeat: false });
    }
    const images = sources.map((im) => ({ bufferView: view(pngOf(im)), mimeType: 'image/png' }));
    const gltf = {
      asset: { version: '2.0', generator: 'Verdant' },
      extensionsUsed: [...extensionsUsed],
      scene: 0, scenes: [{ name: name || 'plant', nodes: nodes.map((_, i) => i) }],
      nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength }]
    };
    if (images.length) {
      gltf.images = images;
      // (sampler 0 clamped at the edges, 1 repeating: Image.repeat)
      gltf.textures = images.map((_, i) => ({ source: i, sampler: sources[i].repeat ? 1 : 0 }));
      gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }, { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    }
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
