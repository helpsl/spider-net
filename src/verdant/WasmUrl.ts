/// <reference lib="webworker" />
import ModuleUrl from './package/verdant-core.wasm?url';

/**
 * Where Verdant's worker (see VerdantWorker) gets its module: fetched from
 * where the build put it, or, where the build inlined it (a data URL), the
 * module's bytes as they are, since a page's content security policy may
 * not let a worker fetch a data URL.
 */
export function WasmSource(): BufferSource | Promise<Response> {
  const inlined = /^data:[^,]*;base64,/.exec(ModuleUrl);
  if (inlined)
    return Uint8Array.from(atob(ModuleUrl.slice(inlined[0].length)), (c) => c.charCodeAt(0));
  return fetch(new URL(ModuleUrl, self.location.href));
}
