/// <reference lib="webworker" />
import { CanopyTable, CoverTable } from "./Woods";

/**
 * Works out the woods' tables for the terrain (Woods' CoverTable and
 * CanopyTable: every species at every site, a few hundred milliseconds
 * on a phone) off the main thread, once, as the game loads.
 */
self.onmessage = () => {
  const cover = CoverTable(), canopy = CanopyTable();
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({ cover, canopy }, [cover.buffer, canopy.buffer]);
};
