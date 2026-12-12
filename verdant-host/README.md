# verdant-host

The JavaScript around [Verdant](https://github.com/helpsl/verdant)'s plant generator. Verdant
itself is C++ and ships no script: its package holds the generator as a WebAssembly module
(`verdant-core.wasm`), its types (`Verdant.d.ts`, `PlantParams.d.ts`, `VerdantConstants.d.ts`),
its constants (`VerdantConstants.json`) and the example plants (`presets/`). What a page needs to
run the module lives here.

| File | For |
|---|---|
| `VerdantWorker.js` | the worker: the message API of `Verdant.d.ts` over the module |
| `VerdantClient.js`, `client.d.ts` | the page's side of the worker: requests, progress, cancelling |
| `VerdantWasm.js`, `core.d.ts` | the module loaded and called: parameters in (as JSON, which the module reads itself), the plant out |
| `VerdantParams.js`, `params.d.ts`, `VerdantFlatParams.d.ts` | the parameters as a page of controls holds them: one flat object, and its mapping to and from `PlantParams` |
| `VerdantOutput.js`, `output.d.ts` | readers of the plant's packed streams (tubes, instances, organ rows) |
| `VerdantMesh.js`, `tubes-to-mesh.js`, `mesh.d.ts` | the plant as triangles, and as a `.glb` |

The scripts are plain JavaScript with JSDoc types, each defining one global (or a CommonJS
module in Node). `scripts/update-verdant.ts` joins them with Verdant's package into
`src/verdant-viewer/package/`, which is what the site imports; rerun it after changing anything
here:

    node scripts/update-verdant.ts --viewer --from ../Verdant   # a checkout, configured with cmake --preset wasm
    node scripts/update-verdant.ts --viewer v1.2.3              # a release

The parameter names exist twice: in Verdant (`cpp/src/ParamList.inc`, documented in
`PlantParams.d.ts`) and here (`VerdantParams.js`, for the controls). `npm run check` holds them
together: `tools/ParamsCheck.js` compares the keys and defaults here with the module's, and the
defaults and every preset with the documented types and ranges.

## Tools

Node scripts that build plants headless with the module in `src/verdant-viewer/package/`
(through `tools/VerdantNode.js`). Heavy on big trees.

| Script | Gives |
|---|---|
| `node tools/ParamsCheck.js` | the check above |
| `node tools/PresetCheck.js [presets] [key=value ...]` | every preset built: no NaN, no degenerate triangles, each mesh's lowest point. `AGE=0.5` at that age, `G=0` in weightlessness |
| `node tools/Render.js preset out.png [json] [yaw] [pitch]` | one view by a software rasteriser |
| `node tools/Closeups.js preset out.png` | a 3x2 sheet of views |
| `node tools/Montage.js out.png cols scale a.png b.png ...` | images side by side |
| `node tools/Gltf.js preset out.glb [age] [season]` | the plant as glTF 2.0 binary, as the page's Export .glb button writes it |

Verdant's own tests (every preset's output against recorded hashes, natively and as
WebAssembly) are in its repository and need none of this.
