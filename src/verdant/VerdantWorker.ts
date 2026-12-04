/// <reference lib="webworker" />
// The site's entry for Verdant's generator worker: its parameter structs and
// presets (which set self.VerdantParams), its output helpers
// (self.VerdantOutput), its module's loader (self.VerdantWasm) and parameter
// packer (self.packParams), where this site serves the module (WasmUrl),
// what this site takes of the module's output (GameOutput), this site's
// bladeLod and organsAsMesh (BladeLod), and its worker script (which then
// loads the module and answers the messages in api/verdant.d.ts), bundled
// into one worker script by the build's ?worker imports. Verdant's files are
// copied by scripts/update-verdant.ts; imports run in this order.
import './src/verdant-params.js';
import './src/verdant-presets.js';
import './src/verdant-output.js';
import './src/verdant-wasm.js';
import './cpp/js/params-pack.js';
import './WasmUrl';
import './GameOutput';
import './BladeLod';
import './src/verdant-worker.js';
