/// <reference lib="webworker" />
// The site's entry for Verdant's generator worker: where this site serves
// its module (WasmUrl), then the worker itself, as Verdant's release has it
// (package/VerdantWorker.js: its scripts in one file, which loads the
// module and answers the messages in package/Verdant.d.ts), bundled into
// one worker script by the build's ?worker import. Verdant's package is
// copied by scripts/update-verdant.ts; imports run in this order.
import './WasmUrl';
import './package/VerdantWorker.js';
import { RecordedMeshes } from './RecordedMeshes';

RecordedMeshes(self as unknown as DedicatedWorkerGlobalScope);
