// Patina in a module worker: new Worker(url, { type: 'module' }), called through PatinaClient (Patina.d.ts).
// It loads patina.wasm from the URL in its own ?wasm= query, else from beside itself (written as a bundler finds it),
// and bakes in a WebGL2 context of its own where there is one.
import { Patina, WorkerFunctions } from './Patina.mjs';

const wasmQuery = new URL(self.location.href).searchParams.get('wasm');
const wasmUrl = wasmQuery ? new URL(wasmQuery, self.location.href) : new URL('./patina.wasm', import.meta.url);

/** Why it can't bake in WebGL2; '' if it can. */
function useWebGL2(patina) {
  try {
    const canvas = new OffscreenCanvas(1, 1);
    const gl = canvas.getContext('webgl2');
    if (!gl)
      return 'no WebGL2 in a worker here';
    canvas.addEventListener('webglcontextlost', () => patina.useWebGL2(null));
    patina.useWebGL2(gl);
    return '';
  } catch (error) {
    return messageOf(error);
  }
}

const messageOf = (error) => (error instanceof Error ? error.message : String(error));
const loaded = Patina.load(fetch(wasmUrl));
loaded.then(
  (patina) => {
    const reason = useWebGL2(patina);
    self.postMessage({ type: 'ready', webgl2: { used: !reason, reason } });
  },
  (error) => self.postMessage({ type: 'loadFailed', message: messageOf(error) }));

// One call a task, in order, so that a cancellation is heard between two bakes.
const waiting = [];
self.onmessage = ({ data }) => {
  if (data.type !== 'cancel') {
    waiting.push(data);
    loaded.catch(() => {}).then(() => setTimeout(answerNext));
    return;
  }
  const at = waiting.findIndex((call) => call.id === data.id);
  if (at >= 0) {
    waiting.splice(at, 1);
    self.postMessage({ type: 'cancelled', id: data.id });
  }
};

async function answerNext() {
  const call = waiting.shift();
  if (!call)
    return;
  const { type, id, args } = call;
  try {
    const patina = await loaded;
    if (!WorkerFunctions.includes(type))
      throw new Error(`Patina: no function "${type}"`);
    const value = patina[type](...args);
    self.postMessage({ type: 'return', id, value }, type.startsWith('bake') ? buffersOf(value) : []);
  } catch (error) {
    self.postMessage({ type: 'error', id, message: messageOf(error) });
  }
}

/** What a bake made, to be handed over instead of copied. */
function buffersOf({ images, height, variantHeight, uvs, copiedFrom, indices }) {
  const pixels = [...Object.values(images).map((image) => image.rgba), height?.values, variantHeight?.values];
  return [...pixels, uvs, copiedFrom, indices].filter(Boolean).map((array) => array.buffer);
}
