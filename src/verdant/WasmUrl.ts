/// <reference lib="webworker" />
import ModuleUrl from './package/verdant-core.wasm?url';

/**
 * Where Verdant's worker (see VerdantWorker) gets its module: fetched from
 * where the build put it, or, where the build inlined it (a data URL), the
 * module's bytes handed over as they are (self.VERDANT_WASM_BASE64, as
 * Verdant's own standalone page does), since a page's content security
 * policy may not let a worker fetch a data URL. Set before the worker script
 * runs, which loads it at once.
 */
const scope = self as unknown as { VERDANT_WASM_URL?: string, VERDANT_WASM_BASE64?: string };
scope.VERDANT_WASM_URL = new URL(ModuleUrl, self.location.href).href;   // (it works this out first whichever way it loads)
const inlined = /^data:[^,]*;base64,/.exec(ModuleUrl);
if (inlined)
  scope.VERDANT_WASM_BASE64 = ModuleUrl.slice(inlined[0].length);
