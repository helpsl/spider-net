/// <reference lib="webworker" />
import ModuleUrl from './package/verdant-core.wasm?url';

/**
 * Where Verdant's worker (see VerdantWorker) fetches its module from: where
 * the build put it (or the module itself, as a data URL, where the build
 * inlines it). Set before the worker script runs, which loads it at once.
 */
(self as unknown as { VERDANT_WASM_URL: string }).VERDANT_WASM_URL = new URL(ModuleUrl, self.location.href).href;
