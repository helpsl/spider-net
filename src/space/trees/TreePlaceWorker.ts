/// <reference lib="webworker" />
import { TreesInBlock, type PlaceReply, type PlaceRequest } from "./PlaceTrees";

/** Works out where the trees near the player stand (PlaceTrees), a block of cells a request, off the main thread. */
self.onmessage = (event: MessageEvent<PlaceRequest>) => {
  const r = event.data;
  const reply: PlaceReply = { version: r.version, bi: r.bi, bj: r.bj, trees: TreesInBlock(r.anchor, r.axisX, r.axisZ, r.bi, r.bj) };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply);
};
