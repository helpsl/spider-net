/// <reference lib="webworker" />
// The site's entry for Verdant's generator worker: its core (which sets
// self.VerdantCore) and its worker script (which then answers the messages
// in api/verdant.d.ts), bundled into one worker script by the build's
// ?worker imports. Both copied from Verdant by scripts/update-verdant.ts.
import './src/verdant-core.js';
import './src/verdant-worker.js';
