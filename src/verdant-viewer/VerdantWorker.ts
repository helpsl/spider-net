/// <reference lib="webworker" />
// The viewer's entry for Verdant's generator worker: where the site serves
// its module (WasmUrl), then the worker itself, as Verdant's package has it
// (package/VerdantWorker.js), bundled into one worker script by the build's
// ?worker import. The viewer has its own copy of the package
// (scripts/update-verdant.ts --viewer), newer than the game's when the
// viewer shows what no release holds yet. Imports run in this order.
import './WasmUrl';
import './package/VerdantWorker.js';
