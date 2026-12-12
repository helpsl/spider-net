// @ts-check
// The generator worker: answers the messages in Verdant.d.ts. scripts/update-verdant.ts
// builds it into one script with the scripts it needs (the constants, VerdantParams.js,
// VerdantOutput.js, VerdantWasm.js). The module comes from self.VERDANT_WASM_BASE64 (a page
// that inlines it), else is fetched from self.VERDANT_WASM_URL (default: verdant-core.wasm
// beside the worker). If it fails to load, every build answers `error`. One build at a time;
// only the newest waiting request is kept.
/** @typedef {import('../src/verdant-viewer/package/Verdant').ToWorker} ToWorker */
/** @typedef {import('../src/verdant-viewer/package/Verdant').FromWorker} FromWorker */
// (TemplateId is a typedef in VerdantOutput.js)
'use strict';

(() => {
  const scope = /** @type {DedicatedWorkerGlobalScope} */ (/** @type {unknown} */ (self));
  const g = /** @type {any} */ (scope);
  const P = g.VerdantParams;
  const ENGINE = 'VerdantWasm';
  /** @type {any} */
  let wasm = null;
  /** load error @type {string | null} */
  let failed = null;
  const loaded = (async () => {
    try {
      const b64 = g.VERDANT_WASM_BASE64;
      const src = b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : fetch(g.VERDANT_WASM_URL || new URL('verdant-core.wasm', scope.location.href).href);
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

  const OPTION_CHECKS = {
    progress: (/** @type {unknown} */ v) => typeof v === 'boolean',
    playback: (/** @type {unknown} */ v) => typeof v === 'boolean'
  };
  /** @param {Record<string, unknown>} opts */
  function checkOptions(opts) {
    for (const [k, v] of Object.entries(opts)) {
      const check = /** @type {Record<string, (v: unknown) => boolean>} */ (OPTION_CHECKS)[k];
      if (!check) throw new Error('unknown option ' + k);
      if (v !== undefined && !check(v)) throw new Error('option ' + k + ' = ' + JSON.stringify(v));
    }
  }

  /** @param {Extract<ToWorker, { type: 'generate' }>} req */
  function build(req) {
    const opts = req.options || {};
    const id = req.id;
    try {
      // unknown fields and wrongly typed values throw, answering `error`
      checkOptions(/** @type {Record<string, unknown>} */ (opts));
      /** @type {Record<string, unknown>} */
      const params = { ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, req.params)) };
      if (!wasm) throw new Error('the generator module did not load: ' + failed);
      const hooks = {
        onPass: (/** @type {string} */ pass, /** @type {number} */ fraction) => { if (opts.progress !== false) send({ type: 'progress', id, pass, fraction }); },
        // the client keeps pools for a worker that replaces this one
        onClusterPool: (/** @type {string} */ key, /** @type {ArrayBuffer} */ pool) => send({ type: 'clusterPool', key, pool }, [pool])
      };
      const { plant, templates, transfer } = wasm.generate(params, sent, hooks, { playback: opts.playback });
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
      send({ type: 'described', id: m.id, apiVersion: 33, engine: ENGINE, defaults: JSON.parse(JSON.stringify(P.DEFAULT_PARAMS)) });
    } else if (m.type === 'site') {
      try {
        if (!wasm) throw new Error('the generator module did not load: ' + failed);
        send({ type: 'sited', id: m.id, site: wasm.site({ ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, m.params)) }) });
      } catch (err) {
        send({ type: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) });
      }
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
  send({ type: 'ready', apiVersion: 33, engine: ENGINE });
})();
