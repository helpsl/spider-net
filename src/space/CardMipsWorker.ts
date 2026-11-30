/// <reference lib="webworker" />
import CardMips from "./CardMips";

/** Arguments for CardMips, and its levels back (transferred). */
export interface CardMipsRequest {
  pixels: Uint8Array; width: number; height: number; columns: number; rows: number;
  cellPixels: number; maxLevel: number; background: [number, number, number]; fill: number;
}

/** Makes a card atlas's mip levels (CardMips) off the main thread. */
self.onmessage = (event: MessageEvent<CardMipsRequest>) => {
  const r = event.data;
  const levels = CardMips(r.pixels, r.width, r.height, r.columns, r.rows, r.cellPixels, r.maxLevel, r.background, r.fill);
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(levels, levels.map((l) => l.buffer));
};
