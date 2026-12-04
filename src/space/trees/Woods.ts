import { TreeLine } from "../TerrainNoise";

/** Trees stand on a grid this many metres apart (one tree a cell, if the ground suits): TreeCards and NearTrees. */
export const TreeSpacing = 7;

/**
 * The species grown (TreeCards.Species, in this order), and which grows
 * where (treeSpecies): by the region's climate (TerrainNoise's Climate:
 * about ±0.2 either side of the middle for half the land) and height.
 *
 * - Dry regions (the steppe): baobabs, pines and oaks, a little thinner (woodsDensity).
 * - Between: mostly oak, with birch and a few pines.
 * - Wet regions: birch and oak, and willows low down (by the rivers and the sea).
 * - Higher up, conifers: pines where it's dry, spruce where it's wet, mixed between.
 */
export enum Tree { Oak, Birch, Pine, Spruce, Willow, Baobab }

/**
 * Where the woods are and what grows in them, in GLSL: shared by the tree
 * cards (TreeCards: which cells have a tree, and which) and the terrain
 * (shade on the forest floor under them), so they agree; the same on the
 * CPU below (for NearTrees). On the terrain's chart (metres; see ChartGLSL).
 */
export const WoodsGLSL = `
float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}

// Value noise over the chart (metres), on cells 'size' across.
float woodsNoise(vec2 w, float size) {
  vec2 g = w / size, i = floor(g), f = g - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(mix(cellHash(c, 41), cellHash(c + ivec2(1, 0), 41), f.x), mix(cellHash(c + ivec2(0, 1), 41), cellHash(c + ivec2(1, 1), 41), f.x), f.y);
}

// How wooded chart point w is (0 a clearing, 1 thick woods), wherever trees can grow.
float wooded(vec2 w) {
  return smoothstep(0.2, 0.36, woodsNoise(w, 160.0)) * (0.85 + 0.15 * smoothstep(0.3, 0.7, woodsNoise(w, 45.0)));
}

// How thick the woods are in a region of 'climate' (Climate): thinner where it's dry.
float woodsDensity(float climate) {
  return 1.0 - 0.25 * smoothstep(0.1, 0.25, climate);
}

// Where trees can grow, by land height: from about 50 m above the sea up to
// the tree line, below the snow.
float forestLand(float land) {
  return smoothstep(45.0, 70.0, land) * (1.0 - smoothstep(${TreeLine.toFixed(1)} - 20.0, ${TreeLine.toFixed(1)}, land));
}

// Which species (see Tree) grows at land height 'land' in a region of
// 'climate', given three of its cell's hashes.
int treeSpecies(float land, float climate, float a, float b, float c) {
  float conifer = smoothstep(200.0, 320.0, land + (a - 0.5) * 120.0);
  float dry = climate + (b - 0.5) * 0.12;
  if (conifer > 0.5)
    return dry > 0.1 ? ${Tree.Pine} : dry < -0.1 ? (c < 0.85 ? ${Tree.Spruce} : ${Tree.Birch}) : (c < 0.5 ? ${Tree.Pine} : ${Tree.Spruce});
  if (dry > 0.15)
    return c < 0.35 ? ${Tree.Baobab} : c < 0.7 ? ${Tree.Pine} : ${Tree.Oak};
  if (dry < -0.15)
    return land < 120.0 && c < 0.4 ? ${Tree.Willow} : c < 0.7 ? ${Tree.Birch} : ${Tree.Oak};
  return c < 0.55 ? ${Tree.Oak} : c < 0.88 ? ${Tree.Birch} : ${Tree.Pine};
}
`;

/** WoodsGLSL's cellHash on the CPU. */
export function cellHash(i: number, j: number, salt: number) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** WoodsGLSL's woodsNoise, wooded, woodsDensity, forestLand and treeSpecies, on the CPU. */
function woodsNoise(u: number, v: number, size: number) {
  const gu = u / size, gv = v / size, i = Math.floor(gu), j = Math.floor(gv);
  let fu = gu - i, fv = gv - j;
  fu = fu * fu * (3 - 2 * fu);
  fv = fv * fv * (3 - 2 * fv);
  const a = cellHash(i, j, 41), b = cellHash(i + 1, j, 41), c = cellHash(i, j + 1, 41), d = cellHash(i + 1, j + 1, 41);
  return (a + (b - a) * fu) + ((c + (d - c) * fu) - (a + (b - a) * fu)) * fv;
}
export const wooded = (u: number, v: number) => smoothstep(0.2, 0.36, woodsNoise(u, v, 160)) * (0.85 + 0.15 * smoothstep(0.3, 0.7, woodsNoise(u, v, 45)));
export const woodsDensity = (climate: number) => 1 - 0.25 * smoothstep(0.1, 0.25, climate);
export const forestLand = (land: number) => smoothstep(45, 70, land) * (1 - smoothstep(TreeLine - 20, TreeLine, land));
export function treeSpecies(land: number, climate: number, a: number, b: number, c: number): Tree {
  const conifer = smoothstep(200, 320, land + (a - 0.5) * 120);
  const dry = climate + (b - 0.5) * 0.12;
  if (conifer > 0.5)
    return dry > 0.1 ? Tree.Pine : dry < -0.1 ? (c < 0.85 ? Tree.Spruce : Tree.Birch) : (c < 0.5 ? Tree.Pine : Tree.Spruce);
  if (dry > 0.15)
    return c < 0.35 ? Tree.Baobab : c < 0.7 ? Tree.Pine : Tree.Oak;
  if (dry < -0.15)
    return land < 120 && c < 0.4 ? Tree.Willow : c < 0.7 ? Tree.Birch : Tree.Oak;
  return c < 0.55 ? Tree.Oak : c < 0.88 ? Tree.Birch : Tree.Pine;
}
