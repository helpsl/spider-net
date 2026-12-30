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
//
// The worker (a module worker: new Worker(url, { type: 'module' })). It loads verdant-core.wasm
// from the URL in its own ?wasm= query (relative to the worker's), else from beside itself
// (written as a bundler finds it); then answers each message (Verdant.d.ts: ToWorker) by
// calling the module's function of that name, one call a task, in order, so a newer call to
// a @latest function can replace the one waiting.
import { load, API_VERSION } from './Verdant.mjs';

const wasmQuery = new URL(self.location.href).searchParams.get('wasm');
const wasmUrl = wasmQuery ? new URL(wasmQuery, self.location.href) : new URL('./verdant-core.wasm', import.meta.url);
let module = null;
const loaded = load(fetch(wasmUrl), { raw: true }).then(
  (loadedModule) => { module = loadedModule; self.postMessage({ type: 'ready', apiVersion: API_VERSION }); },
  (error) => { self.postMessage({ type: 'loadFailed', message: error instanceof Error ? error.message : String(error) }); }
);
const LATEST = new Set(['generate']);

const waiting = [];
let scheduled = false;
const schedule = () => { if (!scheduled && waiting.length) { scheduled = true; setTimeout(run, 0); } };
const transferOf = (value) => (value instanceof ArrayBuffer ? [value] : []);

self.onmessage = (event) => {
  const message = event.data;
  if (message.type === 'cancel') {
    const at = waiting.findIndex((call) => call.id === message.id);
    if (at >= 0) { waiting.splice(at, 1); self.postMessage({ type: 'cancelled', id: message.id }); }
    return;
  }
  if (LATEST.has(message.type)) {
    const at = waiting.findIndex((call) => call.type === message.type);
    if (at >= 0) self.postMessage({ type: 'cancelled', id: waiting.splice(at, 1)[0].id });
  }
  waiting.push(message);
  loaded.then(schedule);
};

function run() {
  scheduled = false;
  const message = waiting.shift();
  if (!message) return;
  const id = message.id;
  try {
    if (!module) throw new Error('the generator module did not load');
    const value = answer(message, id);
    self.postMessage({ type: 'return', id, value }, transferOf(value));
  } catch (error) {
    self.postMessage({ type: 'error', id, message: error instanceof Error ? error.message : String(error) });
  }
  schedule();
}

function answer(message, id) {
  switch (message.type) {
    case 'generate': return module.generate(message.params, message.playback, message.knownTemplates, { progress: (pass, fraction) => self.postMessage({ type: 'progress', id, pass, fraction }), clusterPool: (key, pool) => self.postMessage({ type: 'clusterPool', id, key, pool }, [pool]) });
    case 'plantKey': return module.plantKey(message.params, message.playback);
    case 'materials': return module.materials(message.params);
    case 'site': return module.site(message.params);
    case 'defaults': return module.defaults();
    case 'adoptPool': return module.adoptPool(message.key, message.pool);
    case 'clearPools': return module.clearPools();
    default: throw new Error('no function ' + message.type);
  }
}
