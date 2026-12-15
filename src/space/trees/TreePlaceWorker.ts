/// <reference lib="webworker" />
import { CensusOn, TreesInBlock, type CensusReply, type CensusRequest, type PlaceReply, type PlaceRequest } from "./PlaceTrees";

/**
 * Works out where the trees near the player stand (PlaceTrees), a block
 * of cells a request, off the main thread; and which species grow round
 * there (its census).
 */
self.onmessage = (event: MessageEvent<PlaceRequest | CensusRequest>) => {
  const r = event.data;
  const reply: PlaceReply | CensusReply = 'census' in r ? CensusOn(r) : { version: r.version, kindsVersion: r.kindsVersion, bi: r.bi, bj: r.bj, trees: TreesInBlock(r, r.kinds, r.bi, r.bj) };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply);
};
