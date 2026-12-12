// verdant-host/: VerdantClient.js as an ES module.
// (the scripts' CommonJS ways out, for Node, find nothing here: a bundler must not follow them)
const module = undefined, require = undefined;
// ---- VerdantConstants.json
globalThis.VerdantConstants = Object.freeze({
  "TapeOp": { "Null": 0, "False": 1, "True": 2, "Undefined": 3, "Number": 4, "String": 5, "Array": 6, "Object": 7, "Numbers": 8, "Buffer": 9, "Concat": 10 },
  "BufferType": { "F32": 0, "U8": 1, "U16": 2, "I16": 3, "U32": 4, "I8": 5, "F64": 6 },
  "DecodeError": { "None": 0, "Short": 1, "Hash": 2, "Count": 3, "Value": 4, "Field": 5 },
  "ORGAN_STRIDE": 44,
  "FROND_STRIDE": 40,
  "CROWN_PLACE_STRIDE": 20,
  "TIME_ALWAYS": -2,
  "TIME_NEVER": 3,
  "YEARS_NEVER": 1000000000
});
// ---- verdant-host/VerdantClient.js
// @ts-check
// Client side of VerdantWorker.js. At most one build in the worker and one (the newest)
// waiting here. A replaced build is abandoned after abandonAfterMs by restarting the worker,
// since the engine can't stop mid-build: dragging a slider over a slow plant builds the value
// released, while a quick plant keeps up live.
//
// Templates arrive once, with the first plant that uses them, and are kept until forget(ids).
/** @typedef {import('../src/verdant-viewer/package/Verdant').ToWorker} ToWorker */
/** @typedef {import('../src/verdant-viewer/package/Verdant').FromWorker} FromWorker */
/** @typedef {import('../src/verdant-viewer/package/Verdant').ParamsPatch} ParamsPatch */
/** @typedef {import('../src/verdant-viewer/package/Verdant').PlantOutput} PlantOutput */
/** @typedef {import('../src/verdant-viewer/package/Verdant').GenerateOptions} GenerateOptions */
/** @typedef {import('../src/verdant-viewer/package/Verdant').Described} Described */
/** @typedef {import('../src/verdant-viewer/package/Verdant').Template} Template */
/** @typedef {import('../src/verdant-viewer/package/Verdant').TemplateId} TemplateId */
'use strict';

/**
 * @typedef {object} GenerateRequest
 * @property {ParamsPatch} params  only what differs from the defaults is needed
 * @property {GenerateOptions} [options]
 * @property {(pass: string, fraction: number) => void} [onProgress]
 */
/**
 * @typedef {object} Pending
 * @property {number} id
 * @property {GenerateRequest} req
 * @property {(p: PlantOutput) => void} resolve
 * @property {(e: Error) => void} reject
 * @property {number} [startedAt]
 */

/** Rejection of a request that a newer one replaced (or that cancelAll dropped). */
class VerdantCancelled extends Error {
  constructor() { super('replaced by a newer request'); this.name = 'VerdantCancelled'; }
}

class VerdantClient {
  /**
   * @param {() => Worker} makeWorker  returns a worker running VerdantWorker.js
   * @param {{ abandonAfterMs?: number }} [opts]
   */
  constructor(makeWorker, opts) {
    this.makeWorker = makeWorker;
    this.abandonAfterMs = opts && opts.abandonAfterMs != null ? opts.abandonAfterMs : 300;
    this.nextId = 1;
    /** @type {Pending | null} */ this.running = null;
    /** @type {Pending | null} */ this.waiting = null;
    /** @type {Map<number, { resolve: (d: Described) => void, reject: (e: Error) => void }>} */
    this.describes = new Map();
    /** @type {Map<number, { resolve: (s: import('../src/verdant-viewer/package/Verdant').SiteVigor) => void, reject: (e: Error) => void }>} */
    this.sites = new Map();
    /** @type {ReturnType<typeof setTimeout> | null} */ this.abandonTimer = null;
    /** @type {Map<TemplateId, Template>} */ this.templates = new Map();
    // forgotten during a build whose result may still use them; dropped once it settles
    /** @type {TemplateId[]} */ this.forgetLater = [];
    // the last three twig-cluster pools, handed to a replacement worker so abandoning a
    // build doesn't cost the next one its pool
    /** @type {Map<string, unknown>} */ this.clusterPools = new Map();
    /** @type {Worker} */ this.worker = this.spawn();
  }

  get busy() { return !!(this.running || this.waiting); }

  /** The plant's vigor on its site and in its rooting medium, without growing it: what a world asks to
   * choose which species grow where. @param {import('../src/verdant-viewer/package/Verdant').ParamsPatch} params
   * @returns {Promise<import('../src/verdant-viewer/package/Verdant').SiteVigor>} */
  site(params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.sites.set(id, { resolve, reject });
      this.post({ type: 'site', id, params });
    });
  }

  /** The engine and its defaults. @returns {Promise<Described>} */
  describe() {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.describes.set(id, { resolve, reject });
      this.post({ type: 'describe', id });
    });
  }

  /** Builds a plant; rejects with VerdantCancelled if a newer request replaces it.
   * @param {GenerateRequest} req @returns {Promise<PlantOutput>} */
  generate(req) {
    return new Promise((resolve, reject) => {
      /** @type {Pending} */
      const p = { id: this.nextId++, req, resolve, reject };
      if (!this.running) { this.start(p); return; }
      if (this.waiting) this.waiting.reject(new VerdantCancelled());
      this.waiting = p;
      this.scheduleAbandon();
    });
  }

  /** A template a plant's instance sets refer to (kept until forget).
   * @param {TemplateId} id @returns {Template | undefined} */
  template(id) { return this.templates.get(id); }

  /** Drops templates the page no longer needs; a later plant that uses one gets it again.
   * @param {TemplateId[]} ids */
  forget(ids) {
    if (!ids.length) return;
    this.post({ type: 'forget', ids: ids.slice() });
    if (this.running) this.forgetLater.push(...ids);
    else for (const id of ids) this.templates.delete(id);
  }

  /** Drops the waiting request and abandons the running build. */
  cancelAll() {
    if (this.waiting) { this.waiting.reject(new VerdantCancelled()); this.waiting = null; }
    if (this.running) { this.running.reject(new VerdantCancelled()); this.running = null; this.restart(); }
  }

  terminate() {
    this.cancelAll();
    this.worker.terminate();
  }

  /** @returns {Worker} */
  spawn() {
    const w = this.makeWorker();
    w.onmessage = (/** @type {MessageEvent<FromWorker>} */ e) => this.receive(e.data);
    // script error or out of memory: fail what it held and replace it
    w.onerror = (e) => { e.preventDefault(); this.died('the generator stopped: ' + (e.message || 'out of memory?')); };
    return w;
  }

  /** @param {string} why */
  died(why) {
    const r = this.running; this.running = null;
    for (const d of this.describes.values()) d.reject(new Error(why));
    this.describes.clear();
    for (const s of this.sites.values()) s.reject(new Error(why));
    this.sites.clear();
    this.restart();
    if (r) r.reject(new Error(why));
    this.startWaiting();
  }

  restart() {
    this.worker.terminate();
    this.worker = this.spawn();
    if (this.clusterPools.size) this.post({ type: 'clusterPools', pools: [...this.clusterPools].map(([key, pool]) => ({ key, pool })) });
    // the new worker resends every template
    this.settleForgets();
  }

  /** @param {Set<TemplateId>} [stillUsed] the templates of the plant that just arrived: forgotten
   * while it was being built, it may refer to them without the worker having sent them again */
  settleForgets(stillUsed) {
    for (const id of this.forgetLater) if (!stillUsed || !stillUsed.has(id)) this.templates.delete(id);
    this.forgetLater = [];
  }

  /** @param {ToWorker} msg */
  post(msg) { this.worker.postMessage(msg); }

  /** @param {Pending} p */
  start(p) {
    this.running = p;
    p.startedAt = Date.now();
    /** @type {ToWorker} */
    const msg = { type: 'generate', id: p.id, params: p.req.params };
    if (p.req.options) msg.options = p.req.options;
    this.post(msg);
  }

  startWaiting() {
    if (this.running || !this.waiting) return;
    const p = this.waiting; this.waiting = null;
    this.start(p);
  }

  scheduleAbandon() {
    if (this.abandonTimer || !this.running || this.running.startedAt == null) return;
    const left = this.running.startedAt + this.abandonAfterMs - Date.now();
    this.abandonTimer = setTimeout(() => {
      this.abandonTimer = null;
      if (!this.running || !this.waiting) return;
      if (Date.now() - /** @type {number} */ (this.running.startedAt) < this.abandonAfterMs) { this.scheduleAbandon(); return; }
      const r = this.running; this.running = null;
      r.reject(new VerdantCancelled());
      this.restart();
      this.startWaiting();
    }, Math.max(0, left));
  }

  /** @param {FromWorker} m */
  receive(m) {
    if (m.type === 'ready') return;
    if (m.type === 'described') {
      const d = this.describes.get(m.id); if (!d) return;
      this.describes.delete(m.id);
      d.resolve({ apiVersion: m.apiVersion, engine: m.engine, defaults: m.defaults });
      return;
    }
    if (m.type === 'sited' || (m.type === 'error' && this.sites.has(m.id))) {
      const s = this.sites.get(m.id); if (!s) return;
      this.sites.delete(m.id);
      if (m.type === 'sited') s.resolve(m.site); else s.reject(new Error(m.message));
      return;
    }
    if (m.type === 'clusterPool') {
      this.clusterPools.delete(m.key);
      this.clusterPools.set(m.key, m.pool);
      while (this.clusterPools.size > 3) this.clusterPools.delete(/** @type {string} */ (this.clusterPools.keys().next().value));
      return;
    }
    // kept even from unwanted results: the worker counts them as sent
    if (m.type === 'result') for (const t of m.templates) this.templates.set(t.id, t);
    const r = this.running;
    if (!r || m.id !== r.id) return;   // from an abandoned build
    if (m.type === 'progress') { if (r.req.onProgress) r.req.onProgress(m.pass, m.fraction); return; }
    this.running = null;
    this.settleForgets(m.type === 'result' ? new Set(m.plant.instanceSets.map(set => set.template)) : undefined);
    if (this.abandonTimer) { clearTimeout(this.abandonTimer); this.abandonTimer = null; }
    if (m.type === 'result') r.resolve(m.plant);
    else if (m.type === 'error') r.reject(new Error(m.message));
    else r.reject(new VerdantCancelled());
    this.startWaiting();
  }
}

/** @type {any} */ (globalThis).VerdantClient = VerdantClient;
/** @type {any} */ (globalThis).VerdantCancelled = VerdantCancelled;

export { VerdantClient, VerdantCancelled };
