/// <reference lib="webworker" />
// The viewer's entry for Verdant's generator worker: the package's module worker
// (@helpsl/verdant/worker), bundled into one ES module by the build's ?moduleworker import.
// It fetches the module from the URL in its ?wasm= query (Plant.ts gives it where the site
// serves it).
import '@helpsl/verdant/worker';
