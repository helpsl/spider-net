// Verdant's src/verdant-worker.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-03.
// @ts-check
// Verdant's generator worker: answers the messages in api/verdant.d.ts with the
// prototype generator (src/verdant-core.js), its parameter structs (verdant-params.js)
// and example presets (verdant-presets.js), packed by verdant-output.js. The page runs it as new Worker('src/verdant-worker.js')
// (a standalone copy, tools/build_page.js: from a Blob of its inlined blocks); elsewhere,
// new Worker('verdant-worker.js') next to them.
// One build at a time; only the newest waiting request is kept.
/** @typedef {import('../api/verdant').ToWorker} ToWorker */
/** @typedef {import('../api/verdant').FromWorker} FromWorker */
// (Core, TemplateId, GenerateOptions: the typedefs of verdant-output.js, a script loaded
// beside this one)
/** @typedef {import('./verdant-core-types').VerdantOutputModule} VerdantOutputModule */
'use strict';

(() => {
  const scope = /** @type {DedicatedWorkerGlobalScope & { VerdantCore?: Core, VerdantOutput?: VerdantOutputModule }} */ (/** @type {unknown} */ (self));
  if (!scope.VerdantCore) scope.importScripts('verdant-core.js', 'verdant-params.js', 'verdant-presets.js', 'verdant-output.js');
  const core = /** @type {Core} */ (scope.VerdantCore);
  const output = /** @type {VerdantOutputModule} */ (scope.VerdantOutput);
  const ENGINE = 'verdant-prototype-js';

  /** @param {FromWorker} msg @param {Transferable[]} [transfer] */
  const send = (msg, transfer) => scope.postMessage(msg, transfer || []);

  /** @type {Extract<ToWorker, { type: 'generate' }> | null} */
  let waiting = null;
  let busy = false;

  // the templates this worker has sent (the receiver keeps them until it says `forget`)
  /** @type {Set<TemplateId>} */
  const sent = new Set();

  /** @param {Extract<ToWorker, { type: 'generate' }>} req */
  function build(req) {
    const opts = req.options || {};
    const id = req.id;
    try {
      // the request onto the defaults (field by field), then the generator's flat form;
      // an unknown field or a value of the wrong kind is answered `error`
      const params = { ...core.DEFAULTS, ...core.paramsToFlat(core.mergeParams(core.DEFAULT_PARAMS, req.params)) };
      const hooks = {
        onPass: (/** @type {string} */ pass, /** @type {number} */ fraction) => { if (opts.progress !== false) send({ type: 'progress', id, pass, fraction }); },
        // a new cluster pool, kept by the client for a worker that replaces this one
        onClusterPool: (/** @type {string} */ key, /** @type {unknown} */ pool) => send({ type: 'clusterPool', key, pool })
      };
      const res = core.generatePlant(params, hooks);
      const { plant, templates, transfer } = output.packPlant(core, res, opts, sent, params);
      send({ type: 'result', id, plant, templates }, transfer);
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
      send({ type: 'described', id: m.id, apiVersion: 16, engine: ENGINE,
        defaults: JSON.parse(JSON.stringify(core.DEFAULT_PARAMS)), presets: JSON.parse(JSON.stringify(core.PRESET_PARAMS)) });
    } else if (m.type === 'generate') {
      if (waiting) send({ type: 'cancelled', id: waiting.id });
      waiting = m;
      setTimeout(next, 0);
    } else if (m.type === 'cancel') {
      if (waiting && waiting.id === m.id) { send({ type: 'cancelled', id: m.id }); waiting = null; }
    } else if (m.type === 'forget') {
      for (const tid of m.ids) sent.delete(tid);
    } else if (m.type === 'clusterPools') {
      for (const p of m.pools) core.adoptClusterPool(p.key, p.pool);
    }
  };
  send({ type: 'ready', apiVersion: 16, engine: ENGINE });
})();
