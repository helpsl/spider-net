// Verdant's src/verdant-worker.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-11-30.
// @ts-check
// Verdant's generator worker: answers the messages in api/verdant.d.ts with the
// prototype generator (src/verdant-core.js). In the page, index.html runs it from a Blob
// made of verdant-core.js and this file; elsewhere, new Worker('verdant-worker.js') next
// to verdant-core.js. One build at a time; only the newest waiting request is kept.
/** @typedef {import('../api/verdant').ToWorker} ToWorker */
/** @typedef {import('../api/verdant').FromWorker} FromWorker */
/** @typedef {import('../api/verdant').PlantParams} PlantParams */
/** @typedef {import('../api/verdant').GenerateOptions} GenerateOptions */
/** @typedef {import('../api/verdant').MeshStream} MeshStream */
/** @typedef {import('../api/verdant').InstanceSet} InstanceSet */
/** @typedef {import('../api/verdant').PlantOutput} PlantOutput */
/** @typedef {import('./verdant-core-types').CoreMesh} CoreMesh */
/** @typedef {import('./verdant-core-types').CoreLeafSet} CoreLeafSet */
/** @typedef {import('./verdant-core-types').CorePlant} CorePlant */
/** @typedef {import('./verdant-core-types').Core} Core */
'use strict';

(() => {
  const scope = /** @type {DedicatedWorkerGlobalScope & { VerdantCore?: Core }} */ (/** @type {unknown} */ (self));
  if (!scope.VerdantCore) scope.importScripts('verdant-core.js');
  const core = /** @type {Core} */ (scope.VerdantCore);
  const ENGINE = 'verdant-prototype-js';

  /** @param {FromWorker} msg @param {Transferable[]} [transfer] */
  const send = (msg, transfer) => scope.postMessage(msg, transfer || []);

  /** @type {Extract<ToWorker, { type: 'generate' }> | null} */
  let waiting = null;
  let busy = false;

  /** A core mesh as a MeshStream; the core's arrays are let go as they're copied
   * (generation memory) and the new buffers are added to `transfer`.
   * @param {CoreMesh} m @param {Set<ArrayBuffer>} transfer @returns {MeshStream} */
  function stream(m, transfer) {
    /** @param {'pos'|'norm'|'uv'|'col'|'wind'|'order'|'ao'} k */
    const f32 = (k) => { const a = Float32Array.from(m[k]); m[k] = []; transfer.add(a.buffer); return a; };
    const index = Uint32Array.from(m.idx); m.idx = []; transfer.add(index.buffer);
    return {
      vertexCount: m.count, position: f32('pos'), normal: f32('norm'), uv: f32('uv'),
      color: f32('col'), wind: f32('wind'), order: f32('order'), ao: f32('ao'), index
    };
  }

  /** @param {CorePlant} res @param {GenerateOptions} opts @param {Set<ArrayBuffer>} transfer
   * @returns {PlantOutput} */
  function toOutput(res, opts, transfer) {
    const leavesMesh = opts.bakeInstances ? core.expandLeafInstances(res) : res.leaves;
    // a template appears once even where two levels share it (a buffer can't be
    // transferred twice)
    /** @type {Map<CoreMesh, MeshStream>} */
    const seen = new Map();
    /** @param {CoreMesh} m */
    const once = (m) => { let s = seen.get(m); if (!s) { s = stream(m, transfer); seen.set(m, s); } return s; };
    /** @type {InstanceSet[]} */
    const instanceSets = opts.bakeInstances ? [] : res.leafSets.map((st) => {
      const instances = Float32Array.from(st.inst); st.inst = []; transfer.add(instances.buffer);
      /** @type {InstanceSet} */
      const set = {
        lods: st.lods.map((m) => (m.idx.length ? once(m) : null)),
        lodKind: st.lodRows ? 'rows' : 'needles', count: st.n, instances
      };
      if (st.lodRows) set.lodRows = st.lodRows.slice();
      if (st.needleW != null) set.needleWidth = st.needleW;
      return set;
    });
    return {
      meshes: {
        wood: stream(res.wood, transfer), leaves: stream(leavesMesh, transfer),
        reproductive: stream(res.repro, transfer), support: stream(res.support, transfer)
      },
      instanceSets,
      lightDir: [res.lightDir[0], res.lightDir[1], res.lightDir[2]],
      collider: { type: res.collider.type, radius: res.collider.radius, height: res.collider.height },
      stats: { triangles: res.stats.tris, branches: res.stats.branches, leaves: res.stats.leaves, ms: res.stats.ms }
    };
  }

  /** @param {Extract<ToWorker, { type: 'generate' }>} req */
  function build(req) {
    const opts = req.options || {};
    const id = req.id;
    try {
      const params = { ...core.DEFAULTS, ...req.params };
      const hooks = opts.progress === false ? undefined
        : { onPass: (/** @type {string} */ pass, /** @type {number} */ fraction) => send({ type: 'progress', id, pass, fraction }) };
      const res = core.generatePlant(params, hooks);
      /** @type {Set<ArrayBuffer>} */
      const transfer = new Set();
      const plant = toOutput(res, opts, transfer);
      send({ type: 'result', id, plant }, [...transfer]);
    } catch (err) {
      send({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
    }
  }

  // Builds run from a task of their own, so a request that arrives meanwhile is
  // read before the next build starts (and replaces any request still waiting).
  function next() {
    if (busy || !waiting) return;
    const req = waiting; waiting = null; busy = true;
    build(req);
    busy = false;
    setTimeout(next, 0);
  }

  scope.onmessage = (/** @type {MessageEvent<ToWorker>} */ e) => {
    const m = e.data;
    if (m.type === 'describe') {
      // the page's own state (camera, debug view) isn't a parameter of the plant
      const defaults = /** @type {PlantParams & { [k: string]: unknown }} */ ({ ...core.DEFAULTS });
      for (const k of ['camDist', 'camTargetY', 'debugMode', 'showCollider']) delete defaults[k];
      send({ type: 'described', id: m.id, apiVersion: 1, engine: ENGINE, defaults, presets: JSON.parse(JSON.stringify(core.PRESETS)) });
    } else if (m.type === 'generate') {
      if (waiting) send({ type: 'cancelled', id: waiting.id });
      waiting = m;
      setTimeout(next, 0);
    } else if (m.type === 'cancel') {
      if (waiting && waiting.id === m.id) { send({ type: 'cancelled', id: m.id }); waiting = null; }
    }
  };
  send({ type: 'ready', apiVersion: 1, engine: ENGINE });
})();
