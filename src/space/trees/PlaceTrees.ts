import { vec3, type mat4, type ReadonlyVec3 } from "gl-matrix";
import { Centre, Position, Radius } from "../Planet";
import { Climate, TerrainHeight } from "../TerrainNoise";
import { cellHash, forestLand, treeSpecies, TreeSpacing, wooded, woodsDensity } from "./Woods";
import { Variants } from "./TreeTypes";

/**
 * Where the trees near the player stand, as the cards' placement shader
 * places them (TreeCards placeVertexShader, its finest ring): a tree or
 * none in each cell of a grid TreeSpacing apart on the terrain's chart.
 * Worked out a block of cells at a time (PlaceBlock cells square), in a
 * worker (TreePlaceWorker): each tree needs the terrain's height a few
 * times over and its climate, and moving fast, hundreds a second come into
 * reach.
 */

/** Cells across a block worked out at once. */
export const PlaceBlock = 8;

/** A tree placed near the player. */
export interface Placed {
  /** Its foot (world position, doubles), and up there. */
  base: vec3;
  up: vec3;
  /** Where it is on the chart (metres). */
  u: number;
  v: number;
  species: number;
  yaw: number;
  size: number;
  /** Its own number (as the cards'): where it switches between card and 3D. */
  order: number;
  /**
   * World to the tree's own frame (metres before its size; y up, turned by
   * its heading): its bounding box there is its species' Box, so a point is
   * tested against that (oriented) box with one transform. In doubles, for
   * world positions.
   */
  toTree: mat4;
}

/** A block's trees asked of the worker: the chart (its version, anchor and axes) and the block (bi, bj: cells bi × PlaceBlock... on). */
export interface PlaceRequest { version: number, anchor: [number, number, number], axisX: [number, number, number], axisZ: [number, number, number], bi: number, bj: number }
/** ...and its trees back. */
export interface PlaceReply { version: number, bi: number, bj: number, trees: Placed[] }

/** The trees in block (bi, bj) of the chart. */
export function TreesInBlock(anchor: ReadonlyVec3, axisX: ReadonlyVec3, axisZ: ReadonlyVec3, bi: number, bj: number): Placed[] {
  const landAt = (u: number, v: number) => {
    const d = [0, 1, 2].map((k) => anchor[k] * Radius + axisX[k] * u + axisZ[k] * v);
    const length = Math.hypot(d[0], d[1], d[2]);
    const up = d.map((x) => x / length) as [number, number, number];
    return { up, land: TerrainHeight(up[0] * Radius, up[1] * Radius, up[2] * Radius) };
  };
  const trees: Placed[] = [];
  for (let j = bj * PlaceBlock; j < (bj + 1) * PlaceBlock; j++)
    for (let i = bi * PlaceBlock; i < (bi + 1) * PlaceBlock; i++) {
      const tree = treeAt(i, j, landAt, axisX);
      if (tree)
        trees.push(tree);
    }
  return trees;
}

/** The tree in grid cell (i, j), as the cards' placement shader places it; or none. */
function treeAt(i: number, j: number, landAt: (u: number, v: number) => { up: [number, number, number], land: number }, ax: ReadonlyVec3): Placed | null {
  const u = (i + 0.1 + 0.8 * cellHash(i, j, 1)) * TreeSpacing, v = (j + 0.1 + 0.8 * cellHash(i, j, 2)) * TreeSpacing;
  const woods = wooded(u, v);
  if (cellHash(i, j, 6) > woods)
    return null;
  const { up, land } = landAt(u, v);
  const climate = Climate(up[0] * Radius, up[1] * Radius, up[2] * Radius);
  if (cellHash(i, j, 6) > woods * woodsDensity(climate) || cellHash(i, j, 7) > forestLand(land))
    return null;
  const rise = Math.hypot(landAt(u + 6, v).land - land, landAt(u, v + 6).land - land) / 6;
  if (rise > 0.6)
    return null;
  const species = treeSpecies(land, climate, cellHash(i, j, 8), cellHash(i, j, 5), cellHash(i, j, 11));
  const r = Radius + land - 0.4;
  const base = Position(Centre[0] + up[0] * r, Centre[1] + up[1] * r, Centre[2] + up[2] * r);
  const yaw = cellHash(i, j, 9) * Math.PI * 2, size = 0.9 + 0.45 * cellHash(i, j, 4);
  return {
    base, up: vec3.fromValues(up[0], up[1], up[2]), u, v,
    // The tree (species and variant) as the cards' placement shader picks it.
    species: species * Variants + Math.min(Math.floor(cellHash(i, j, 10) * Variants), Variants - 1),
    yaw, size,
    order: cellHash(i, j, 3),
    toTree: ToTree(base, up, ax, yaw, size),
  };
}

/** The matrix from the world to a tree's own frame (Placed.toTree): the inverse of how it's drawn (the shaders' treePoint). */
function ToTree(base: ReadonlyVec3, up: ReadonlyVec3, chartX: ReadonlyVec3, yaw: number, size: number): mat4 {
  const along = vec3.dot(chartX, up);
  const x = vec3.normalize(vec3.create(), [chartX[0] - up[0] * along, chartX[1] - up[1] * along, chartX[2] - up[2] * along]);
  const z = vec3.cross(vec3.create(), x, up);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // The tree's own axes in the world (each a row: they're at right angles).
  const axes = [
    [x[0] * c - z[0] * s, x[1] * c - z[1] * s, x[2] * c - z[2] * s],
    [up[0], up[1], up[2]],
    [x[0] * s + z[0] * c, x[1] * s + z[1] * c, x[2] * s + z[2] * c],
  ];
  const m = new Float64Array(16) as unknown as mat4;
  axes.forEach((axis, row) => {
    for (let k = 0; k < 3; k++)
      m[k * 4 + row] = axis[k] / size;
    m[12 + row] = -(axis[0] * base[0] + axis[1] * base[1] + axis[2] * base[2]) / size;
  });
  m[15] = 1;
  return m;
}
