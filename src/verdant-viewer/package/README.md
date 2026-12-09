# Verdant

Procedural plants from a general botanical growth model: the C++ core, as WebAssembly, in a
Web Worker. Serve `VerdantWorker.js` and `verdant-core.wasm` from the same folder.

```js
// VerdantClient.js loaded by a <script> (it defines the global VerdantClient)
const client = new VerdantClient(() => new Worker('VerdantWorker.js'));
const plant = await client.generate({ params: { orders: [{ leaf: { sizeM: 0.2 } }] } });   // what differs from the defaults
```

The messages and the plant's layout: `Verdant.d.ts`. The parameters: `PlantParams.d.ts`.
