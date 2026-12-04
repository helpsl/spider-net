/** Messages between the game and TreeWorker. */
import type { ParamsPatch } from "../../verdant/api/verdant";
import type { Plant } from "../../verdant/VerdantGenerator";

export interface TreeSpecies {
  /** Verdant's preset to start from (its PRESETS), and settings on top (lighter: see TreeCards). */
  preset: string;
  settings: ParamsPatch;
  /**
   * Leaves (and needle clusters) scaled up by this about where they're
   * attached, so the crown fills in at picture size: a few pixels a leaf
   * would otherwise mostly fall between pixels, and the crown look bare.
   */
  leafScale: number;
  /** All its colours times this (a pale species can stand out too much from afar). */
  tint: number;
  /** Branch orders kept as real geometry close up (0 the trunk, 1 its limbs...); the rest goes into the leaf clusters' pictures. */
  trunkOrders: number;
}

/**
 * Trees grown of each species, each from its own seed, so a wood isn't the
 * same tree over and over (TreeCards.Trees: tree index = species × Variants
 * + variant). Verdant shares their twig clusters (small branches:
 * habit.clusterMaxSizeRatio) across seeds, so each one after the first
 * costs less to grow.
 */
export const Variants = 2;

/** Trees grown by Verdant (VerdantGenerator), each species' variants in turn, to prepare for drawing (sent once, and kept). */
export interface TreePlants {
  plants: Plant[];
  species: TreeSpecies[];
}

/**
 * Messages to TreeWorker: the plants, then (as often as wanted) the trees
 * as they are in a season (0..1, DayNight.Season), for the pictures; or
 * (for Settings.DetailedTrees) the trees whole, as Verdant's instances, in
 * a season (see DetailedReply). The plants can come one at a time, as each
 * is grown (with an empty TreePlants first, for the species), and the trees
 * be asked for one at a time (`only`: its index), so the first trees can
 * be shown before the rest are ready.
 */
export type TreeRequest = TreePlants | { season: number, only?: number } | { detailedSeason: number }
  /** One of the plants, as it's grown (the others sent the same way, or with TreePlants). */
  | { plant: Plant, index: number };

/**
 * One tree: its whole mesh (wood, leaves, cones...), interleaved
 * (TreeFloatsPerVertex each), its size; and, for drawing it close up
 * (NearTrees), its triangles sorted into the trunk and limbs (the first
 * WoodIndexCount indices) and then clusters of leaves and fine twigs.
 */
export interface TreeMesh {
  Vertices: Float32Array;
  Indices: Uint32Array;
  /** Height of its top above its base, and how far its widest part spreads from the trunk, metres. */
  Height: number;
  Radius: number;
  /** The box round all of it in its own frame (y up), at its fullest all year: min x, y, z, then max. */
  Box: [number, number, number, number, number, number];
  WoodIndexCount: number;
  /** Per cluster, ClusterFloats: centre (3), radius, outward (x, z: from the trunk), first index, index count. */
  Clusters: Float32Array;
}

export const ClusterFloats = 8;

export interface TreeReply {
  /** The season asked for. */
  season: number;
  /** The tree asked for alone (its index), if one was: `trees` is just it. */
  only?: number;
  trees: TreeMesh[];
}

/** Position 3, colour 3, ambient occlusion 1: all the cards' pictures need (they're lit when drawn). */
export const TreeFloatsPerVertex = 7;

/**
 * A tree whole, for drawing it close up in 3D (Settings.DetailedTrees), as
 * Verdant keeps it: its own meshes (the wood, and any leaves, stalks and
 * cones meshed rather than instanced), and its instances of shared
 * templates (leaves, needle shoots, twig clusters, flowers, fruit), in a
 * season. A template is drawn once for each of its instances, not copied
 * into the tree: a pine's twig cluster is held once, not thousands of times.
 */
export interface DetailedTree {
  /** The tree's own meshes, TreeFloatsPerVertex a vertex, as they are in the season (only what's there). */
  Vertices: Float32Array;
  Indices: Uint32Array;
  /**
   * The indices by branch order, coarsest first: the first OrderCounts[k]
   * are the trunk and branches to order k (with the other parts of the own
   * meshes), so a tree further off can leave out its finest twigs.
   */
  OrderCounts: number[];
  /**
   * The parts of its crown its own meshes' triangles are sorted into
   * (DetailedChunks; within each order), as Chunks: so parts off screen,
   * and twigs further off, can be left out.
   */
  WoodChunks: Float32Array;
  /** Where each order's triangles in each part start (orders x DetailedChunks + 1), in indices. */
  WoodRanges: Uint32Array;
  /** Its instances, a set per template: DetailedInstanceBytes each (only those there in the season), with their decode (DetailedSetDecode). */
  Sets: {
    Template: string, Instances: Uint8Array, Count: number, Decode: DetailedSetDecode,
    /**
     * Where its instances of each band and part of the crown start
     * (ThinBands.length x DetailedChunks + 1): sorted by band, then by
     * part (DetailedChunks), so each is a run, and runs next to each other
     * can be drawn together.
     */
    Ranges: Uint32Array,
  }[];
  /**
   * The parts of its crown its instances are sorted into (DetailedChunks):
   * each a sphere round them (in the tree's frame, before its size: centre,
   * radius; radius -1 for none), with room for them grown when thinned.
   */
  Chunks: Float32Array;
  /** Verdant's seasonKeys (for the templates' colours). */
  SeasonKeys: number[];
  /** All its colours times this (TreeSpecies.tint: its own meshes' already are). */
  Tint: number;
}

/**
 * Bytes per instance in DetailedTree.Sets: Verdant's own (api/verdant.d.ts
 * InstanceSet), drawn as they are, except where they're the game's:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..5   | unorm16 × 3 | where it is (the crop's bend included): DetailedSetDecode.positionMin + value × positionRange |
 * | 6..7   | float16 | scale (Verdant's) |
 * | 8..15  | snorm16 × 4 | rotation, a unit quaternion (Verdant's) |
 * | 16     | unorm8 | ambient occlusion (Verdant's) |
 * | 17     | unorm8 | colour multiplier over DetailedSetDecode.colorRange (Verdant's) |
 * | 18     | unorm8 | size in the season (0..1, from where it's attached; times DetailedSetDecode.scale) |
 * | 19     | unorm8 | ripeness (fruit) |
 * | 20..21 | snorm8 × 2 | Verdant's bend: its direction |
 * | 22..23 | unorm16 | Verdant's bend: its curvature × DetailedSetDecode.bendMax |
 */
export const DetailedInstanceBytes = 24;

/** How a set's instances (DetailedInstanceBytes) decode. */
export interface DetailedSetDecode {
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  colorRange: [number, number];
  /** Sizes times this (TreeSpecies.leafScale for leaves and needles; else 1). */
  scale: number;
  bendMax: number;
}

/**
 * A template, once for every tree that uses it (by Verdant's id): each
 * part at its coarsest level of detail, DetailedTemplateFloats a vertex.
 */
export interface DetailedTemplate {
  Id: string;
  /** Fruit colour by ripeness (color to color2); the rest by the season (spring, summer, autumn). */
  Fruit: boolean;
  Parts: { Vertices: Float32Array, Indices: Uint32Array }[];
}

/**
 * Floats per template vertex: position 3, colours 3 x 3 (spring, summer,
 * autumn; or unripe, ripe, ripe for fruit), ambient occlusion, and its own
 * timeline (4: a twig cluster's leaves come and go one by one; 0, 0, 1, 1
 * for parts there all year).
 */
export const DetailedTemplateFloats = 17;

export interface DetailedReply {
  /** The season asked for. */
  detailedSeason: number;
  trees: DetailedTree[];
  /** Every template the trees use. */
  templates: DetailedTemplate[];
}

/**
 * Within Settings.TreeDistance3D metres of the player, trees are drawn in 3D
 * (NearTrees) instead of as cards (TreeCards). Each tree switches at its own
 * distance across the last fifth of that (NearFade; by its `order`), whole:
 * a card beyond it, 3D within. Crossfading both (each partly covered) left
 * every tree in the band half see-through, which the GPU shows as dots or
 * stripes; the two look alike, so switching outright barely shows.
 */
export const NearSwitch = (order: number, [start, end]: [number, number]) => start + (end - start) * order;

/**
 * A tree drawn whole is split into this many parts of its crown (its
 * instances sorted by them: DetailedTree.Chunks, and each set's Ranges),
 * so parts of it off screen can be left out (NearTrees).
 */
export const DetailedChunks = 16;

/**
 * Instances further off are thinned out (NearTrees: each kept with the
 * chance DetailedRank says, the rest grown to make up their area). They're
 * sorted into bands by their rank, under these upper bounds, so a part of
 * the crown far enough off can leave out the bands above what it keeps:
 * thinned to the first then, at most (an eighth).
 */
export const ThinBands = [1 / 8, 1 / 4, 1 / 2, 1];

/** Grown by at most this much when thinned (to make up for those left out: the square root of 1 / ThinBands[0]). */
export const ThinGrowth = Math.sqrt(8);

/**
 * An instance's rank, 0 to 1, from where it is (its position's three
 * 16-bit codes in DetailedInstanceBytes): random, but always the same.
 * The same in the shader (DetailedRankGLSL).
 */
export function DetailedRank(x: number, y: number, z: number) {
  let h = (Math.imul(x, 0x9E3779B1) ^ Math.imul(y, 0x85EBCA77) ^ Math.imul(z, 0xC2B2AE3D)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
  h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
  h = (h ^ (h >>> 15)) >>> 0;
  return (h >>> 8) / 16777216;
}

export const DetailedRankGLSL = `
float detailedRank(uvec3 p) {
  uint h = p.x * 0x9E3779B1u ^ p.y * 0x85EBCA77u ^ p.z * 0xC2B2AE3Du;
  h = (h ^ (h >> 15u)) * 0x2C1B3C6Du;
  h = (h ^ (h >> 12u)) * 0x297A2D39u;
  h = h ^ (h >> 15u);
  return float(h >> 8u) / 16777216.0;
}
`;
