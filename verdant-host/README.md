# verdant-host

What the Verdant page needs around [Verdant](https://github.com/helpsl/verdant)'s plant
generator besides Verdant's own package. The package (`@helpsl/verdant`) holds the generator
as a WebAssembly module with the JavaScript that runs it: `load()` for this thread, the module
worker (`@helpsl/verdant/worker`) and its `VerdantClient`, the output's readers, and their
types. `scripts/update-verdant.ts` copies it, as released, to `src/verdant-viewer/package/`, and
`package.json` links it by its name, so the site imports `@helpsl/verdant`. The page's own
policy over it (one build at a time, a build overtaken by newer input abandoned and its worker
restarted) is in `src/verdant-viewer/Plant.ts`.

| File | For |
|---|---|
| `VerdantParams.js`, `params.d.ts`, `VerdantFlatParams.d.ts` | the parameters as a page of controls holds them: one flat object, and its mapping to and from `PlantParams` |
| `VerdantOutput.js`, `output.d.ts` | reference decoders of the plant's quantised streams (tubes, instances, template levels), tubes at a growth time, the crop's weight |
| `VerdantMesh.js`, `tubes-to-mesh.js`, `mesh.d.ts` | the plant as triangles, and as a `.glb` |

The scripts are plain JavaScript with JSDoc types, each defining one global (or a CommonJS
module in Node). `scripts/update-verdant.ts --viewer` also joins them into ES modules in
`src/verdant-viewer/host/` (with the example plants in one file, `presets.json`), which is
what the page imports; rerun it after changing anything here:

    node scripts/update-verdant.ts --viewer --from ../Verdant   # a checkout, configured with cmake --preset wasm
    node scripts/update-verdant.ts --viewer v1.2.3              # a release

The parameter names exist twice: in Verdant (`api/PlantParams.vdef`, generated into
`PlantParams.d.ts`) and here (`VerdantParams.js`, for the controls). `npm run check` holds them
together: `tools/ParamsCheck.js` compares the keys and defaults here with the module's own (its
`defaults()`), and the defaults and every preset with the documented types and ranges.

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
