/// <reference lib="webworker" />
// The site's entry for Verdant's generator worker: the constants it shares
// with its module (self.VerdantConstants), its parameter structs and
// presets (which set self.VerdantParams), its output helpers
// (self.VerdantOutput), its module's loader (self.VerdantWasm) and parameter
// packer (self.packParams), where this site serves the module (WasmUrl),
// what this site takes of the module's output (GameOutput), this site's
// organsAsMesh per request (OrgansAsMesh), and its worker script (which then
// loads the module and answers the messages in api/Verdant.d.ts), bundled
// into one worker script by the build's ?worker imports. Verdant's files are
// copied by scripts/update-verdant.ts; imports run in this order.
import './cpp/build/generated/js/VerdantConstants.js';
import './src/VerdantParams.js';
import './src/VerdantPresets.js';
import './src/VerdantOutput.js';
import './src/VerdantWasm.js';
import './cpp/build/generated/js/ParamsPack.js';
import './WasmUrl';
import './GameOutput';
import './OrgansAsMesh';
import './src/VerdantWorker.js';
