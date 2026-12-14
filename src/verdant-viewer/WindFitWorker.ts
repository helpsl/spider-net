/// <reference lib="webworker" />
// The wind's fit (WindMath's WindFit) off the page's thread: a plant's tubes and points
// once ('plant'), then a fit for each rest shape and reach asked for ('fit'); each fit's
// coefficients, and the rest shape it is of, sent back.
import { WindFit } from './WindMath';

let plant: { id: number; first: Uint32Array; count: Uint16Array; windP: Float32Array } | null = null;

self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'plant') plant = m;
  else if (m.type === 'fit' && plant && plant.id === m.id) {
    const coef = WindFit(plant.first, plant.count, plant.windP, m.rest, m.reach);
    (self as unknown as Worker).postMessage({ id: m.id, key: m.key, reach: m.reach, rest: m.rest, coef }, [m.rest.buffer, ...coef.map(c => c.buffer)]);
  }
};
