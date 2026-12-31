# CsgGraph, for a page

Parts described as graphs of solid-modelling operations, evaluated into meshes: `csggraph.wasm`, the library, and `CsgGraph.mjs`, which loads and calls it (`CsgGraph.d.ts` says how). It has no dependencies and shows nothing itself.

```js
import { CsgGraph } from '@helpsl/csggraph';

const csg = await CsgGraph.load(fetch(wasmUrl));   // csggraph.wasm, wherever the page's build puts it
const { mesh, messages } = csg.evaluate(graph);
```

- **In a worker.** An evaluation answers when it is done, on one thread, so it is best not made on the page's own. One that takes too long can be ended by ending the worker.
- **With Patina.** `mesh` is what `@helpsl/patina`'s `bake` takes.
- **For an editor**, `operations()` lists every operation with its properties, limits and tags; `schema()` is the JSON Schema.
- **Needs** WebAssembly with exception handling: every current browser.

`csggraph.wasm` contains OpenCASCADE, under the LGPL 2.1 with an exception. `THIRD_PARTY.md` says what that asks of a site that serves it. To use a changed OpenCASCADE, build the module from CsgGraph's repository with `cmake/wasi-sdk.cmake`; its README says how.
