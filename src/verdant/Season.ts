import type { MeshStream } from "./api/verdant";

/**
 * Reading Verdant's seasons (api/verdant.d.ts): times are in the plant's
 * year, 0 the start of spring to 1 the end of winter.
 */

/**
 * The time of year the game's plants are shown in (grass and every tree
 * species alike: Verdant's presets each pick their own): early summer, all
 * in leaf, before autumn colours (from 0.42). Only what's drawn changes with
 * it, not the plants' shapes.
 */
export const GameSeason = 0.35;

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
