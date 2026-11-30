// Verdant's src/verdant-output.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-11-30.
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

  const STREAMS = /** @type {const} */ (['position', 'normal', 'uv', 'color', 'color2', 'wind', 'order', 'ao', 'index']);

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
    if (m.col2) { s.color2 = Float32Array.from(m.col2); m.col2 = []; }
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
          if (k === 'color2' && !a) continue;
          fnvString(h, k + ':' + (a ? a.length : -1)); if (a) fnvView(h, a);
        }
      }
    }
    return fnvHex(h);
  }

  /**
   * The plant, and the templates it uses that `sent` doesn't hold yet (added to `sent`).
   * Instance sets of the same template are merged, in the order they first appear.
   * @param {Core} core @param {CorePlant} res @param {GenerateOptions} opts
   * @param {Set<TemplateId>} sent  ids the receiver already has
   * @returns {{ plant: PlantOutput, templates: Template[], transfer: ArrayBuffer[] }}
   */
  function packPlant(core, res, opts, sent) {
    /** @type {Set<ArrayBuffer>} */
    const transfer = new Set();
    let woodMesh = res.wood, leavesMesh = opts.bakeInstances ? core.expandLeafInstances(res) : res.leaves, reproMesh = res.repro;
    // flowers and fruit baked at the stage the plant was built at
    if (opts.bakeInstances && res.reproSets && res.reproSets.length) reproMesh = core.concatMesh(reproMesh, core.expandReproInstances(res, res.phenology));
    if (opts.bakeInstances && res.clusterSets && res.clusterSets.length) {
      const cl = core.expandClusterInstances(res);
      woodMesh = core.concatMesh(woodMesh, cl.wood); leavesMesh = core.concatMesh(leavesMesh, cl.leaves);
    }
    /** @type {Template[]} */
    const templates = [];
    /** @type {Map<TemplateId, { count: number, chunks: number[][], timelines: number[][] }>} */
    const sets = new Map();
    if (!opts.bakeInstances) {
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
        const id = templateId(t);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t });
          for (const p of full.parts) for (const s of p.lods) if (s) addBuffers(s, transfer);
          templates.push(full);
        }
        let set = sets.get(id);
        if (!set) { set = { count: 0, chunks: [], timelines: [] }; sets.set(id, set); }
        set.count += st.n; set.chunks.push(st.inst); st.inst = [];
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
        if (!set) { set = { count: 0, chunks: [], timelines: [] }; sets.set(id, set); }
        set.count += st.n; set.chunks.push(st.inst); st.inst = [];
      }
      // flowers and fruit: one level, and a timeline per instance
      for (const st of res.reproSets || []) {
        /** @type {Omit<Template, 'id'>} */
        const t = {
          kind: st.kind,
          parts: [{ material: 'reproductive', lods: [stream(st.tmpl)] }],
          lodKind: 'none', timeline: st.kind
        };
        if (st.collider) t.collider = { type: st.collider.type, radius: st.collider.radius, height: st.collider.height };
        const id = templateId(t);
        if (!sent.has(id)) {
          sent.add(id);
          const full = /** @type {Template} */ ({ id, ...t });
          for (const p of full.parts) for (const s of p.lods) if (s) addBuffers(s, transfer);
          templates.push(full);
        }
        let set = sets.get(id);
        if (!set) { set = { count: 0, chunks: [], timelines: [] }; sets.set(id, set); }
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
      return set;
    });
    /** @param {CoreMesh} m */
    const mesh = (m) => { const s = stream(m); addBuffers(s, transfer); return s; };
    /** @type {PlantOutput} */
    const plant = {
      meshes: { wood: mesh(woodMesh), leaves: mesh(leavesMesh), reproductive: mesh(reproMesh), support: mesh(res.support) },
      instanceSets,
      lightDir: [res.lightDir[0], res.lightDir[1], res.lightDir[2]],
      phenology: res.phenology,
      collider: { type: res.collider.type, radius: res.collider.radius, height: res.collider.height },
      stats: { triangles: res.stats.tris, branches: res.stats.branches, leaves: res.stats.leaves, ms: res.stats.ms }
    };
    return { plant, templates, transfer: [...transfer] };
  }

  /** @type {any} */ (globalThis).VerdantOutput = { packPlant, templateId };
})();
