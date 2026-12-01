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
 * a season (see DetailedReply).
 */
export type TreeRequest = TreePlants | { season: number } | { detailedSeason: number };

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
  WoodIndexCount: number;
  /** Per cluster, ClusterFloats: centre (3), radius, outward (x, z: from the trunk), first index, index count. */
  Clusters: Float32Array;
}

export const ClusterFloats = 8;

export interface TreeReply {
  /** The season asked for. */
  season: number;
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
  /** Its instances, a set per template: DetailedInstanceFloats each (only those there in the season). */
  Sets: { Template: string, Instances: Float32Array, Count: number }[];
  /** Verdant's seasonKeys (for the templates' colours). */
  SeasonKeys: number[];
  /** All its colours times this (TreeSpecies.tint: its own meshes' already are). */
  Tint: number;
}

/**
 * Floats per instance in DetailedTree.Sets: where it is (3, crop bend
 * included), its axes (3 x 3, scaled), Verdant's bend (bx, by, th), then
 * its colour multiplier, ambient occlusion, size in the season (0..1, from
 * where it's attached) and ripeness (fruit), then 0.
 */
export const DetailedInstanceFloats = 20;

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
 * Within NearFadeEnd metres of the player, trees are drawn in 3D (NearTrees)
 * instead of as cards (TreeCards). Each tree switches at its own distance
 * between NearFadeStart and NearFadeEnd (NearSwitch, by its `order`), whole:
 * a card beyond it, 3D within. Crossfading both (each partly covered) left
 * every tree in the band half see-through, which the GPU shows as dots or
 * stripes; the two look alike, so switching outright barely shows.
 */
export const NearFadeStart = 32, NearFadeEnd = 40;
export const NearSwitch = (order: number) => NearFadeStart + (NearFadeEnd - NearFadeStart) * order;
