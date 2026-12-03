import type { ReadonlyMat4, ReadonlyVec3 } from "gl-matrix";
import { EarthHeightAboveGround as HeightAboveGround, EarthUpAt as UpAt } from "../Planet";

/**
 * Wedges round the player, for drawing only the grass on screen: grass is
 * kept wedge by wedge (by its cell's offset from the player's cell on the
 * terrain's chart), and only the runs of wedges in view are drawn.
 */
export const Sectors = 16;

/** The wedge an offset (i, j) from the player's cell points into. */
export function SectorOf(i: number, j: number) {
  return Math.floor((Math.atan2(j, i) / (Math.PI * 2) + 0.5) * Sectors) % Sectors;
}

/**
 * Which wedges, between `inner` and `outer` metres from the player
 * (`around`), can be on screen: points across each (at a few distances and
 * angles, and heights from `bottom` to `top` metres from the ground below
 * the player) tested against the view, with a margin. The heights have to
 * cover the ground's ups and downs out there too, not just what's drawn on
 * it: a forest on a ridge 150 m above the player is still on screen when
 * the player's own ground isn't. Writes 1 or 0 per wedge into `visible`.
 * @param viewProjection Camera-relative (the camera at `eye`).
 */
export function FindVisibleSectors(visible: Uint8Array, viewProjection: ReadonlyMat4, inner: number, outer: number,
  around: ReadonlyVec3, eye: ReadonlyVec3, chart: { AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }, bottom = -10, top = 4) {
  const up = UpAt(around);
  const drop = HeightAboveGround(around);
  const ground = [0, 1, 2].map((k) => around[k] - eye[k] - up[k] * drop);
  // Distances along each wedge, closer together near the player (where a
  // wedge is widest on screen): sampled only at its ends and middle, a
  // wedge whose near part was on screen while those three weren't was
  // dropped, and popped back as the view turned.
  const radii: number[] = [];
  for (let r = Math.max(inner, 1); r < outer; r *= 1.6)
    radii.push(r);
  radii.push(outer);
  const m = viewProjection;
  for (let sector = 0; sector < Sectors; sector++) {
    let seen = false;
    for (let a = 0; a <= 4 && !seen; a++) {
      const angle = ((sector + a / 4) / Sectors - 0.5) * Math.PI * 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      for (const r of radii) {
        for (const lift of [bottom, (bottom + top) / 2, top]) {
          const x = ground[0] + (chart.AxisX[0] * c + chart.AxisZ[0] * s) * r + up[0] * lift;
          const y = ground[1] + (chart.AxisX[1] * c + chart.AxisZ[1] * s) * r + up[1] * lift;
          const z = ground[2] + (chart.AxisX[2] * c + chart.AxisZ[2] * s) * r + up[2] * lift;
          const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
          const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
          const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
          if (cw > -2 && Math.abs(cx) <= 1.5 * Math.abs(cw) + 2 && Math.abs(cy) <= 1.5 * Math.abs(cw) + 2) {
            seen = true;
            break;
          }
        }
        if (seen) break;
      }
    }
    visible[sector] = seen ? 1 : 0;
  }
  return visible;
}

/**
 * Cell offsets (i, j pairs) within `outer` metres of the player's cell (and
 * not much nearer than `inner`), for a grid `spacing` metres apart, wedge by
 * wedge and nearest first in each; each one's wedge; and how many are in
 * each wedge.
 */
export function SectorOffsets(spacing: number, inner: number, outer: number) {
  const reach = Math.ceil(outer / spacing);
  const cells: [number, number, number][] = [];
  for (let j = -reach; j <= reach; j++)
    for (let i = -reach; i <= reach; i++)
      if (Math.hypot(i, j) <= reach + 1 && Math.hypot(i, j) >= inner / spacing - 2)
        cells.push([i, j, SectorOf(i, j)]);
  cells.sort((a, b) => a[2] - b[2] || Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  const counts = new Int32Array(Sectors);
  for (const c of cells)
    counts[c[2]]++;
  return { cells: Int16Array.from(cells.flatMap(([i, j]) => [i, j])), sectors: Uint8Array.from(cells.map((c) => c[2])), counts };
}
