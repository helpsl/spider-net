# Patina, for a page

Textures baked from a part's geometry: `patina.wasm`, the library, and `Patina.mjs`, which loads and calls it (`Patina.d.ts` says how). It has no dependencies and shows nothing itself.

```js
import { Patina } from '@helpsl/patina';

const patina = await Patina.load(fetch(wasmUrl));   // patina.wasm, wherever the page's build puts it
patina.useWebGL2(new OffscreenCanvas(1, 1).getContext('webgl2'));
const { images, uvs, copiedFrom, indices } = patina.bake(mesh, { material: 'worn_paint', texel: 0.001, normals: true });
```

- **In a worker.** A bake answers when it is done, so it is best not made on the page's own thread. The WebGL2 context should be Patina's alone. Without one the processor bakes, on one thread.
- **What a material is made of**, for an editor: `stageTypes()` says what stages there are and what each one's properties are, `materialStages(material)` gives a material as a list of them, and `materialGraph(material)` what each reads of the others. A material changed is passed back as it is, in the smart block's `material`.
- **What there is to choose from**: `catalogue()` has the library's materials in groups with their presets, `subflows()` the sub-flows to build with (what can grow on a material among them) and the conditions growths go by.
- **What the renderer adds.** `images.film` is a clear film's strength and thickness, with `filmLook(smart)` for its index and limits; `images.growth` is when a growth baked by itself arrives at each texel, with `growthLook(smart)` for how to cover the part with it at any amount. Patina's README says how each is used.
- **Needs** WebAssembly with SIMD and exception handling, and for WebGL2 `EXT_color_buffer_float`: every current browser.

Built from Patina's repository with `cmake/wasi-sdk.cmake`; see its README.
