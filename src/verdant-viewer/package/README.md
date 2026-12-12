# Verdant

Procedural plants from a general botanical growth model: the C++ generator as a
WebAssembly module, `verdant-core.wasm`, with the JavaScript that runs it. Every function
is called the same way in C (`Verdant.h`), in this thread (`load`) and in a worker
(`VerdantClient`); the JavaScript and the header are generated from one definition.

```js
import { VerdantClient } from '@helpsl/verdant';
const client = new VerdantClient(new Worker(new URL('@helpsl/verdant/worker', import.meta.url), { type: 'module' }));
const { plant, templates } = await client.generate({ orders: [{ leaf: { sizeM: 0.2 } }] }, true, heldTemplateIds);
```

- Parameters: JSON holding what differs from the defaults (`PlantParams.d.ts` documents
  each, `PlantParams.schema.json` checks them; `presets/` holds example plants, each
  file's `params`).
- A result: one block, read by `PlantOutput.mjs`'s readers (in C, `VerdantOutput.h`'s
  structs and accessors) into plain objects whose arrays are views of the block.
- The worker (`VerdantWorker.mjs`, a module worker) loads `verdant-core.wasm` from beside
  itself, or from its `?wasm=` URL. In this thread, `load(fetch(url))` gives the module's
  functions directly, recorded organ forms included.

The module has no imports but its two events (`env.VerdantOnProgress`,
`env.VerdantOnClusterPool`).
