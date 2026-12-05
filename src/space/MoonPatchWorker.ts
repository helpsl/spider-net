/// <reference lib="webworker" />
import { BuildPatch } from "./MoonPatches";
import type { PatchReply, PatchRequest } from "./MoonRenderer";

/** Builds the moon's surface patches (MoonPatches), one a request, off the main thread. */
self.onmessage = (event: MessageEvent<PatchRequest>) => {
  const r = event.data;
  const reply: PatchReply = { key: r.key, sun: r.sun, patch: BuildPatch(r.face, r.level, r.x, r.y, r.sun) };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, [reply.patch.data.buffer, reply.patch.centre.buffer]);
};
