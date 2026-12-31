# Patina, for a page

Textures baked from a part's geometry: `patina.wasm`, the library, and `Patina.mjs`, which loads and calls it, in this thread or in the package's worker (`Patina.d.ts` says how). It has no dependencies and shows nothing itself.

```js
import { PatinaClient } from '@helpsl/patina';

const patina = new PatinaClient(new Worker(new URL('@helpsl/patina/worker', import.meta.url), { type: 'module' }));
const { images, uvs, copiedFrom, indices } = await patina.bake(mesh, { material: 'worn_paint', texel: 0.001, normals: true });
```

- **In a worker.** `PatinaWorker.mjs`, a module worker, bakes in a WebGL2 context of its own; `await patina.ready` says whether it got one. Without one the processor bakes, on one thread. It loads `patina.wasm` from beside itself, or from the URL in its `?wasm=` query.
- **In this thread**, `await Patina.load(fetch(wasmUrl))` gives the same functions, each answering when it is done. `useWebGL2(gl)` gives it a context, which should be Patina's alone.
- **What a material is made of**, for an editor: `stageTypes()` says what stages there are and what each one's properties are, `materialStages(material)` gives a material as a list of them, and `materialGraph(material)` what each reads of the others. A material changed is passed back as it is, in the smart block's `material`.
- **What there is to choose from**: `catalogue()` has the library's materials in groups with their presets, `subflows()` the sub-flows to build with (what can grow on a material among them) and the conditions growths go by.
- **What the renderer adds.** `images.film` is a clear film's strength and thickness, with `filmLook(smart)` for its index and limits; `images.growth` is when a growth baked by itself arrives at each texel, with `growthLook(smart)` for how to cover the part with it at any amount. Patina's README says how each is used.
- **Needs** WebAssembly with SIMD and exception handling, and for WebGL2 `EXT_color_buffer_float`: every current browser.

Built from Patina's repository with `cmake/wasi-sdk.cmake`; see its README.
