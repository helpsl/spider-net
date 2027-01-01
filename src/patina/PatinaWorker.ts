/// <reference lib="webworker" />
// The page's entry for Patina's module worker (@helpsl/patina/worker), bundled into one ES module by the build's
// ?moduleworker import. It fetches the module from the URL in its ?wasm= query (client.ts gives it).
import '@helpsl/patina/worker';
