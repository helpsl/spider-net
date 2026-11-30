import type { MeshStream } from "./api/verdant";

/**
 * Reading Verdant's seasons (api/verdant.d.ts): times are in the plant's
 * year, 0 the start of spring to 1 the end of winter.
 */

/**
 * A season to grow the game's plants for (grass and every tree species
 * alike: Verdant's presets each pick their own): early summer, all in leaf.
 * Only what's drawn changes with the season, not the plants' shapes, so the
 * game shows them in other seasons from the same plants (DayNight.Season).
 */
export const GrowSeason = 0.35;

/**
 * A mesh's average keyed colours (see ColourAt): a one-vertex mesh whose
 * colour in a season is the whole mesh's average colour then.
 */
export function MeanColours(meshes: MeshStream[]): MeshStream {
  const sums = [new Float32Array(3), new Float32Array(3), new Float32Array(3)];
  let count = 0;
  const keyed = meshes.every((m) => m.color2 && m.color3);
  for (const mesh of meshes) {
    if (!mesh.color)
      continue;
    const keys = keyed ? [mesh.color, mesh.color2!, mesh.color3!] : [mesh.color];
    for (let v = 0; v < mesh.vertexCount; v++)
      keys.forEach((key, k) => { for (let c = 0; c < 3; c++) sums[k][c] += key[v * 3 + c]; });
    count += mesh.vertexCount;
  }
  sums.forEach((sum) => sum.forEach((_, c) => { sum[c] /= Math.max(1, count); }));
  return {
    vertexCount: 1, position: new Float32Array(3), index: new Uint32Array(0),
    color: sums[0], ...(keyed ? { color2: sums[1], color3: sums[2] } : {}),
  } as MeshStream;
}

/** 0 before a, 1 after b, linear between (a step at a when b <= a). */
export function Ramp(season: number, a: number, b: number) {
  if (b <= a)
    return season >= a ? 1 : 0;
  return Math.min(1, Math.max(0, (season - a) / (b - a)));
}

/** An organ's or fruit's size (0 not there) and ripeness from its timeline (4 floats at `at`) in `season`. */
export function TimelineAt(timeline: ArrayLike<number>, at: number, kind: 'organ' | 'fruit', season: number) {
  const t0 = timeline[at], t1 = timeline[at + 1], t2 = timeline[at + 2], t3 = timeline[at + 3];
  if (kind === 'fruit')
    return { size: season >= t3 ? 0 : Ramp(season, t0, t1), ripeness: Ramp(season, t0, t2) };
  return { size: season < t2 ? Ramp(season, t0, t1) : 1 - Ramp(season, t2, t3), ripeness: 0 };
}

/**
 * Spring's new leaves come out over this much of the year, a few more each
 * day (each at its own `rank`, 0..1). Verdant's deciduous leaves are full
 * from the year's start to their fall, so a bare tree would leaf out all at
 * once as the year turns.
 */
export const LeafOut = 0.08;

/**
 * A leaf's or needle shoot's size in `season` (0: fallen, or not out yet):
 * its timeline, and, for one that falls before the year's end (a
 * deciduous leaf), coming out in spring by its rank (see LeafOut).
 */
export function LeafSizeAt(timeline: ArrayLike<number>, at: number, season: number, rank: number) {
  const { size } = TimelineAt(timeline, at, 'organ', season);
  return timeline[at + 2] < 1 && rank >= Ramp(season, 0, LeafOut) ? 0 : size;
}

/**
 * A vertex's colour channel `c` in `season`. Keyed colours: leaves blend
 * spring (color), summer (color2) and autumn (color3) by the plant's
 * seasonKeys; a fruit blends unripe (color) to ripe (color2) by `ripeness`.
 * Without keys, color alone; without colour, `fallback`.
 */
export function ColourAt(mesh: MeshStream, v: number, c: number, season: number, keys: readonly number[], ripeness = 0, fallback = 0.3) {
  const i = v * 3 + c;
  if (!mesh.color)
    return fallback;
  const first = mesh.color[i];
  if (!mesh.color2)
    return first;
  if (!mesh.color3)
    return first + (mesh.color2[i] - first) * ripeness;
  return season < keys[2]
    ? first + (mesh.color2[i] - first) * Ramp(season, keys[0], keys[1])
    : mesh.color2[i] + (mesh.color3[i] - mesh.color2[i]) * Ramp(season, keys[2], keys[3]);
}
