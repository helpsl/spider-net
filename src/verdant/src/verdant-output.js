// Verdant's src/verdant-output.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-01.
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
    /** @type {Map<TemplateId, { count: number, chunks: number[][], timelines: number[][], loads: number[][] }>} */
    const sets = new Map();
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
        let set = sets.get(id);
        if (!set) { set = { count: 0, chunks: [], timelines: [], loads: [] }; sets.set(id, set); }
        set.loads.push(st.lo || (res.cropLoad ? new Array(st.n * 3).fill(0) : []));
        set.count += st.n; set.chunks.push(st.inst); st.inst = [];
        if (st.timeline) { set.timelines.push(st.timeline); st.timeline = []; }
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
        let set = sets.get(id);
        if (!set) { set = { count: 0, chunks: [], timelines: [], loads: [] }; sets.set(id, set); }
        set.loads.push(st.lo || (res.cropLoad ? new Array(st.n * 3).fill(0) : []));
        set.count += st.n; set.chunks.push(st.inst); st.inst = [];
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
        let set = sets.get(id);
        if (!set) { set = { count: 0, chunks: [], timelines: [], loads: [] }; sets.set(id, set); }
        set.loads.push(st.lo || (res.cropLoad ? new Array(st.n * 3).fill(0) : []));
        set.count += st.n; set.chunks.push(st.inst); set.timelines.push(st.timeline); st.inst = []; st.timeline = [];
      }
    }
    /** @param {number[][]} chunks */
    const join = (chunks) => {
      let n = 0;
      for (const c of chunks) n += c.length;
      const a = new Float32Array(n);
      let o = 0;
      for (const c of chunks) { a.set(c, o); o += c.length; }
      transfer.add(a.buffer);
      return a;
    };
    /** @type {InstanceSet[]} */
    const instanceSets = [...sets].map(([template, s]) => {
      /** @type {InstanceSet} */
      const set = { template, count: s.count, instances: join(s.chunks) };
      if (s.timelines.length) set.timeline = join(s.timelines);
      if (res.cropLoad) set.loadOffset = join(s.loads);
      return set;
    });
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

  /** @type {any} */ (globalThis).VerdantOutput = { packPlant, templateId, plantKey };
})();
