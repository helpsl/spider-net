// Verdant's src/VerdantWorker.js, copied from Verdant 01540b7 (main) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-05.
// @ts-check
// The generator worker: answers the messages in api/Verdant.d.ts. The module comes from
// self.VERDANT_WASM_BASE64 (the standalone page, tools/BuildPage.js), else is fetched from
// self.VERDANT_WASM_URL (default ../cpp/build/verdant-core.wasm). If it fails to load, every
// build answers `error`. One build at a time; only the newest waiting request is kept.
/** @typedef {import('../api/Verdant').ToWorker} ToWorker */
/** @typedef {import('../api/Verdant').FromWorker} FromWorker */
// (TemplateId is a typedef in VerdantOutput.js)
'use strict';

(() => {
  const scope = /** @type {DedicatedWorkerGlobalScope} */ (/** @type {unknown} */ (self));
  const g = /** @type {any} */ (scope);
  if (!g.VerdantConstants) scope.importScripts('../cpp/build/generated/js/VerdantConstants.js');
  if (!g.VerdantParams) scope.importScripts('VerdantParams.js', 'VerdantPresets.js');
  if (!g.VerdantOutput) scope.importScripts('VerdantOutput.js');
  if (!g.VerdantWasm) scope.importScripts('VerdantWasm.js');
  if (!g.packParams) scope.importScripts('../cpp/build/generated/js/ParamsPack.js');
  const P = g.VerdantParams;
  const ENGINE = 'VerdantWasm';
  /** @type {any} */
  let wasm = null;
  /** load error @type {string | null} */
  let failed = null;
  const loaded = (async () => {
    try {
      const b64 = g.VERDANT_WASM_BASE64;
      const src = b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : fetch(g.VERDANT_WASM_URL || new URL('../cpp/build/verdant-core.wasm', scope.location.href).href);
      wasm = await g.VerdantWasm.load(src);
    } catch (err) {
      failed = err instanceof Error ? err.message : String(err);
      console.warn('Verdant: the generator module did not load (' + failed + ')');
    }
  })();

  /** @param {FromWorker} msg @param {Transferable[]} [transfer] */
  const send = (msg, transfer) => scope.postMessage(msg, transfer || []);

  /** @type {Extract<ToWorker, { type: 'generate' }> | null} */
  let waiting = null;
  let busy = false;

  // the receiver keeps these until it says `forget`
  /** @type {Set<TemplateId>} */
  const sent = new Set();

  /** @param {Extract<ToWorker, { type: 'generate' }>} req */
  function build(req) {
    const opts = req.options || {};
    const id = req.id;
    try {
      // unknown fields and wrongly typed values throw, answering `error`
      const params = { ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, req.params)) };
      if (!wasm) throw new Error('the generator module did not load: ' + failed);
      const hooks = {
        onPass: (/** @type {string} */ pass, /** @type {number} */ fraction) => { if (opts.progress !== false) send({ type: 'progress', id, pass, fraction }); },
        // the client keeps pools for a worker that replaces this one
        onClusterPool: (/** @type {string} */ key, /** @type {ArrayBuffer} */ pool) => send({ type: 'clusterPool', key, pool }, [pool])
      };
      const { plant, templates, transfer } = wasm.generate(params, sent, hooks);
      send({ type: 'result', id, plant, templates }, transfer);
    } catch (err) {
      send({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
    }
  }

  // Each build runs in its own task so a request arriving meanwhile can replace the waiting one.
  function next() {
    if (busy || !waiting) return;
    const req = waiting; waiting = null; busy = true;
    build(req);
    busy = false;
    setTimeout(next, 0);
  }

  // messages wait for the module to load, then are handled in order
  scope.onmessage = (/** @type {MessageEvent<ToWorker>} */ e) => { loaded.then(() => receive(e.data)); };
  /** @param {ToWorker} m */
  const receive = (m) => {
    if (m.type === 'describe') {
      send({ type: 'described', id: m.id, apiVersion: 17, engine: ENGINE,
        defaults: JSON.parse(JSON.stringify(P.DEFAULT_PARAMS)), presets: JSON.parse(JSON.stringify(P.PRESET_PARAMS)) });
    } else if (m.type === 'generate') {
      if (waiting) send({ type: 'cancelled', id: waiting.id });
      waiting = m;
      setTimeout(next, 0);
    } else if (m.type === 'cancel') {
      if (waiting && waiting.id === m.id) { send({ type: 'cancelled', id: m.id }); waiting = null; }
    } else if (m.type === 'forget') {
      for (const tid of m.ids) sent.delete(tid);
    } else if (m.type === 'clusterPools') {
      if (wasm) for (const p of m.pools) wasm.adoptPool(p.key, p.pool);
    }
  };
  send({ type: 'ready', apiVersion: 17, engine: ENGINE });
})();
