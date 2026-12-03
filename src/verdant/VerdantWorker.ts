/// <reference lib="webworker" />
// The site's entry for Verdant's generator worker: its core (which sets
// self.VerdantCore), its parameter structs and presets (which add to it), its
// output packer (self.VerdantOutput), what this site takes of its output
// (GameOutput), this site's bladeLod and organsAsMesh (BladeLod), and its
// worker script (which then answers the messages in api/verdant.d.ts), bundled
// into one worker script by the build's ?worker imports. Verdant's files are
// copied by scripts/update-verdant.ts; imports run in this order.
import './src/verdant-core.js';
import './src/verdant-params.js';
import './src/verdant-presets.js';
import './src/verdant-output.js';
import './GameOutput';
import './BladeLod';
import './src/verdant-worker.js';
