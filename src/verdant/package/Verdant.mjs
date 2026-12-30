// Generated from api/Verdant.vdef by verdant-gen. Do not modify: edit the definition
// and rebuild.
//
// Verdant's interface: the functions a host calls and the events it hears while a plant
// grows. The C library declares them (Verdant.h), the WebAssembly module exports them, and
// the package's JavaScript calls them the same way, in this thread (VerdantModule.mjs) or
// in a worker (VerdantWorker.mjs, through VerdantClient.mjs): each function is a worker
// message of the same name and arguments, each event a message sent while it runs.
//
// Parameters go in as JSON holding what differs from the defaults (PlantParams.d.ts); a
// result comes back as one block (PlantOutput.vdef). Units: parameters carry theirs in
// their names; output is in metres and radians, in the plant's own frame, +Y up.

export * from './PlantOutput.mjs';
import { readBladeOrganSet, readCrown, readMeshStream, readPlantCacheKey, readPlantMaterials, readPlantResult, readSiteVigor } from './PlantOutput.mjs';

export const API_VERSION = 41;

// JSON as JSON.stringify writes it, but -0 keeps its sign (the same plant, bit for bit)
function jsonOf(value) {
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : Number.isFinite(value) ? String(value) : 'null';
  if (Array.isArray(value)) return '[' + value.map((item) => jsonOf(item === undefined ? null : item)).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).filter(([, member]) => member !== undefined).map(([name, member]) => JSON.stringify(name) + ':' + jsonOf(member)).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}
const hexOf = (key) => BigInt.asUintN(64, key).toString(16).padStart(16, '0');
const keyOf = (hex) => BigInt.asUintN(64, BigInt('0x' + hex));
const encoder = new TextEncoder(), decoder = new TextDecoder();

async function instantiate(source, imports) {
  if (source instanceof WebAssembly.Module) return WebAssembly.instantiate(source, imports);
  const resolved = await source;
  if (typeof Response !== 'undefined' && resolved instanceof Response) {
    if (!resolved.ok) throw new Error('verdant-core.wasm: ' + resolved.status + ' ' + resolved.statusText);
    if (WebAssembly.instantiateStreaming && resolved.headers.get('content-type') === 'application/wasm') return (await WebAssembly.instantiateStreaming(resolved, imports)).instance;
    return (await WebAssembly.instantiate(await resolved.arrayBuffer(), imports)).instance;
  }
  return (await WebAssembly.instantiate(resolved, imports)).instance;
}

/** The module, its functions as Verdant.h's. raw: a block comes back as its ArrayBuffer (the worker's way). */
export async function load(source, { raw = false } = {}) {
  let on = null; // the running call's handlers
  let W = null;
  const bytesAt = (pointer, length) => new Uint8Array(W.memory.buffer, pointer >>> 0, length >>> 0);
  const env = {
    VerdantOnProgress(pass, passLength, fraction) { const handler = on && on.progress; if (handler) handler(decoder.decode(bytesAt(pass, passLength)), fraction); },
    VerdantOnClusterPool(key, pool, poolLength) { const handler = on && on.clusterPool; if (handler) handler(hexOf(key), bytesAt(pool, poolLength).slice().buffer); },
  };
  W = (await instantiate(source, { env })).exports;
  if (W._initialize) W._initialize();
  const scratch = W.VerdantAlloc(8) >>> 0;
  const word = () => new Uint32Array(W.memory.buffer, scratch, 1)[0];
  const put = (bytes) => {
    const pointer = W.VerdantAlloc(bytes.byteLength) >>> 0;
    new Uint8Array(W.memory.buffer, pointer, bytes.byteLength).set(bytes);
    return pointer;
  };
  const viewOf = (bytes) => (ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes));
  const keysOf = (ids) => new Uint8Array(BigUint64Array.from(ids, keyOf).buffer);
  const error = () => {
    const pointer = W.VerdantError(scratch) >>> 0, length = word();
    return length ? decoder.decode(bytesAt(pointer, length)) : '';
  };
  const failed = (name) => {
    const why = error();
    if (why) throw new Error('Verdant ' + name + ': ' + why);
    return null;
  };
  const block = (pointer, read, name, optional) => {
    if (!pointer) return optional ? failed(name) : (failed(name), (() => { throw new Error('Verdant ' + name + ': no result'); })());
    const byteCount = new Uint32Array(W.memory.buffer, pointer, 1)[0];
    // (joined from its parts: a large block is never one span of the module's memory)
    const copy = new ArrayBuffer(byteCount), joined = new Uint8Array(copy);
    for (let index = 0, at = 0; at < byteCount; index++) {
      const part = W.VerdantOutputPart(index, scratch) >>> 0, length = word();
      joined.set(bytesAt(part, length), at);
      at += length;
    }
    W.VerdantOutputFree();
    return raw ? copy : read(copy);
  };
  return {
    generate(params, playback = true, knownTemplates = [], handlers = null) {
      const paramsBytes = encoder.encode(typeof params === 'string' ? params : jsonOf(params));
      const paramsAt = put(paramsBytes);
      const knownTemplatesBytes = keysOf(knownTemplates), knownTemplatesAt = put(knownTemplatesBytes);
      on = handlers;
      try {
        return block(W.VerdantGenerate(paramsAt, paramsBytes.length, (playback ? 1 : 0), knownTemplatesAt, knownTemplates.length) >>> 0, readPlantResult, 'Generate', false);
      } finally {
        on = null; W.VerdantFree(paramsAt); W.VerdantFree(knownTemplatesAt); 
      }
    },
    plantKey(params, playback = true) {
      const paramsBytes = encoder.encode(typeof params === 'string' ? params : jsonOf(params));
      const paramsAt = put(paramsBytes);
      try {
        return block(W.VerdantPlantKey(paramsAt, paramsBytes.length, (playback ? 1 : 0)) >>> 0, readPlantCacheKey, 'PlantKey', false);
      } finally {
        W.VerdantFree(paramsAt); 
      }
    },
    materials(params) {
      const paramsBytes = encoder.encode(typeof params === 'string' ? params : jsonOf(params));
      const paramsAt = put(paramsBytes);
      try {
        return block(W.VerdantMaterials(paramsAt, paramsBytes.length) >>> 0, readPlantMaterials, 'Materials', false);
      } finally {
        W.VerdantFree(paramsAt); 
      }
    },
    site(params) {
      const paramsBytes = encoder.encode(typeof params === 'string' ? params : jsonOf(params));
      const paramsAt = put(paramsBytes);
      try {
        return block(W.VerdantSite(paramsAt, paramsBytes.length) >>> 0, readSiteVigor, 'Site', false);
      } finally {
        W.VerdantFree(paramsAt); 
      }
    },
    defaults() {
      const pointer = W.VerdantDefaults(scratch) >>> 0;
        if (!pointer) return failed('Defaults');
        return JSON.parse(decoder.decode(bytesAt(pointer, word())));
    },
    adoptPool(key, pool) {
      const poolBytes = viewOf(pool), poolAt = put(poolBytes);
      try {
        return W.VerdantAdoptPool(keyOf(key), poolAt, poolBytes.length) !== 0;
      } finally {
        W.VerdantFree(poolAt); 
      }
    },
    clearPools() {
      W.VerdantClearPools();
    },
    formLoad(form) {
      const formBytes = viewOf(form), formAt = put(formBytes);
      try {
        return W.VerdantFormLoad(formAt, formBytes.length) >>> 0;
      } finally {
        W.VerdantFree(formAt); 
      }
    },
    formFree(handle) {
      W.VerdantFormFree(handle);
    },
    formEvaluate(handle, ageFraction) {
      return block(W.VerdantFormEvaluate(handle, ageFraction) >>> 0, readMeshStream, 'FormEvaluate', true);
    },
    formAxis(handle) {
      return block(W.VerdantFormAxis(handle) >>> 0, readBladeOrganSet, 'FormAxis', true);
    },
    formAxisPlace(handle, ageFraction) {
      const pointer = W.VerdantFormAxisPlace(handle, ageFraction, scratch) >>> 0;
        if (!pointer) return new Float32Array(0);
        return new Float32Array(W.memory.buffer.slice(pointer, pointer + word() * 4));
    },
    formCrown(handle) {
      return block(W.VerdantFormCrown(handle) >>> 0, readCrown, 'FormCrown', true);
    },
    formCrownPlace(handle, group, ageFraction) {
      const pointer = W.VerdantFormCrownPlace(handle, group, ageFraction, scratch) >>> 0;
        if (!pointer) return failed('FormCrownPlace');
        return new Float32Array(W.memory.buffer.slice(pointer, pointer + word() * 4));
    },
  };
}

/** A call cancelled, or replaced by a newer one. */
export class CancelledError extends Error {
  constructor(message = 'cancelled') { super(message); this.name = 'CancelledError'; }
}

/** A worker running the module (VerdantWorker.mjs), each function a call answered later. */
export class VerdantClient {
  #worker; #calls = new Map(); #ids = new WeakMap(); #next = 1;
  constructor(worker) {
    this.#worker = worker;
    let settle;
    this.ready = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    worker.onmessage = (event) => this.#receive(event.data, settle);
    worker.onerror = (event) => settle.reject(new Error('Verdant worker: ' + (event.message || 'failed')));
  }
  #receive(message, settle) {
    if (message.type === 'ready') return settle.resolve(message.apiVersion);
    if (message.type === 'loadFailed') return settle.reject(new Error('Verdant worker: ' + message.message));
    const call = this.#calls.get(message.id);
    if (!call) return;
    if (message.type === 'return') {
      this.#calls.delete(message.id);
      call.resolve(call.read ? call.read(message.value) : message.value);
    } else if (message.type === 'error') {
      this.#calls.delete(message.id);
      call.reject(new Error(message.message));
    } else if (message.type === 'cancelled') {
      this.#calls.delete(message.id);
      call.reject(new CancelledError());
    } else {
      const handler = call.on && call.on[message.type];
      if (handler) handler(...call.events[message.type].map((name) => message[name]));
    }
  }
  #call(message, read, on, events) {
    const id = this.#next++;
    const promise = new Promise((resolve, reject) => this.#calls.set(id, { resolve, reject, read, on, events }));
    this.#ids.set(promise, id);
    this.#worker.postMessage({ ...message, id });
    return promise;
  }
  cancel(call) {
    const id = this.#ids.get(call);
    if (id !== undefined) this.#worker.postMessage({ type: 'cancel', id });
  }
  terminate() {
    this.#worker.terminate();
    for (const call of this.#calls.values()) call.reject(new CancelledError('terminated'));
    this.#calls.clear();
  }
  generate(params, playback, knownTemplates, on = null) { return this.#call({ type: 'generate', params, playback, knownTemplates }, readPlantResult, on, { progress: ['pass', 'fraction'], clusterPool: ['key', 'pool'] }); }
  plantKey(params, playback) { return this.#call({ type: 'plantKey', params, playback }, readPlantCacheKey, null, null); }
  materials(params) { return this.#call({ type: 'materials', params }, readPlantMaterials, null, null); }
  site(params) { return this.#call({ type: 'site', params }, readSiteVigor, null, null); }
  defaults() { return this.#call({ type: 'defaults' }, null, null, null); }
  adoptPool(key, pool) { return this.#call({ type: 'adoptPool', key, pool }, null, null, null); }
  clearPools() { return this.#call({ type: 'clearPools' }, null, null, null); }
}
