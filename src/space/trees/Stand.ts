import { Slots, StandCells, StandSizeMost } from "./TreeTypes";
import { TreeSpacing } from "./Woods";

/**
 * The trees standing round the player, as NearTrees places and draws them
 * (NearTrees.Stand): a texel a cell of the trees' grid (u_stand: the tree's
 * slot + 1, 0 none, and its size), and by slot its kind's crown at size 1
 * (u_crowns: how high its middle stands and how wide it is, as a ball).
 * Wants cellHash (as Woods' SiteGLSL has it) before it.
 */
export const StandGLSL = `
uniform lowp sampler2D u_stand;
uniform vec2 u_crowns[${Slots}];
// The tree in cell c, if any: where it stands, its slot, and its crown's height and radius.
bool standing(ivec2 c, out vec2 at, out vec2 crown, out int slot) {
  vec2 texel = texelFetch(u_stand, c & ${StandCells - 1}, 0).rg;
  slot = int(texel.r * 255.0 + 0.5) - 1;
  if (slot < 0)
    return false;
  crown = u_crowns[slot] * texel.g * ${StandSizeMost.toFixed(1)};
  at = (vec2(c) + 0.1 + 0.8 * vec2(cellHash(c, 1), cellHash(c, 2))) * ${TreeSpacing.toFixed(1)};
  return crown.y > 0.0;
}
bool standing(ivec2 c, out vec2 at, out vec2 crown) {
  int slot;
  return standing(c, at, crown, slot);
}
`;

/** What NearTrees.Stand gives. */
export interface Stand {
  Texture: WebGLTexture;
  /** By slot, its crown's middle's height and its radius at size 1 (0: none). */
  Crowns: Float32Array;
  /** By slot, the share of the sky's light its crown lets through to the ground under its middle (1: none there). */
  Light: Float32Array;
  /** By slot, its litter (Litter: its leaves and fruit, layers 2 slot and 2 slot + 1 of a texture array, with mipmaps), and where it lies in its trees' frame at size 1 (centre x, z, half the side, 0; all 0: none). */
  Litter: WebGLTexture;
  LitterFrames: Float32Array;
  /** By slot, its fruit's colour (linear albedo) and the years it lies from its fall (0: all year; -1: no fruit). */
  Fruit: Float32Array;
  /** Another whenever any of that changes. */
  Stamp: number;
  /** The chart's version the trees are placed for (Chart.Version: NaN, none yet). */
  Chart: number;
}
