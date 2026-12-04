// Verdant's src/VerdantWorker.js, copied from Verdant e854ae1 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// @ts-check
// Verdant's generator worker: answers the messages in api/Verdant.d.ts with the C++ core
// built as WebAssembly (cpp/CMakeLists.txt: cpp/build/verdant-core.wasm; src/VerdantWasm.js
// reads its output back), the parameter structs (VerdantParams.js) and example presets
// (VerdantPresets.js). The page runs it as new Worker('src/VerdantWorker.js') (a
// standalone copy, tools/BuildPage.js: from a Blob of its inlined blocks, the module's
// bytes in self.VERDANT_WASM_BASE64); elsewhere, new Worker('VerdantWorker.js') next to
// them, the module fetched from self.VERDANT_WASM_URL (default
// ../cpp/build/verdant-core.wasm). A module that doesn't load answers every build `error`.
// One build at a time; only the newest waiting request is kept.
/** @typedef {import('../api/Verdant').ToWorker} ToWorker */
/** @typedef {import('../api/Verdant').FromWorker} FromWorker */
// (TemplateId: a typedef of VerdantOutput.js, a script loaded beside this one)
'use strict';

(() => {
  const scope = /** @type {DedicatedWorkerGlobalScope} */ (/** @type {unknown} */ (self));
  const g = /** @type {any} */ (scope);
  if (!g.VerdantConstants) scope.importScripts('../cpp/build/generated/js/VerdantConstants.js');
  if (!g.VerdantParams) scope.importScripts('VerdantParams.js', 'VerdantPresets.js');
  // (VerdantOutput.js for the template ids and the plant key)
  if (!g.VerdantOutput) scope.importScripts('VerdantOutput.js');
  if (!g.VerdantWasm) scope.importScripts('VerdantWasm.js');
  if (!g.packParams) scope.importScripts('../cpp/build/generated/js/ParamsPack.js');
  const P = g.VerdantParams;
  const ENGINE = 'VerdantWasm';
  /** the module, once loaded @type {any} */
  let wasm = null;
  /** why it didn't load @type {string | null} */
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
      const params = { ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, req.params)) };
      if (!wasm) throw new Error('the generator module did not load: ' + failed);
      const hooks = {
        // (sent as it happens: the build runs on, the page hears each pass)
        onPass: (/** @type {string} */ pass, /** @type {number} */ fraction) => { if (opts.progress !== false) send({ type: 'progress', id, pass, fraction }); },
        // a new cluster pool (its bytes), kept by the client for a worker that replaces this one
        onClusterPool: (/** @type {string} */ key, /** @type {ArrayBuffer} */ pool) => send({ type: 'clusterPool', key, pool }, [pool])
      };
      const { plant, templates, transfer } = wasm.generate(params, sent, hooks);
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

  // (messages wait while the engine loads, then are read in order)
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
