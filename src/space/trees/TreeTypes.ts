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

/** Messages to TreeWorker: the plants, then (as often as wanted) the trees as they are in a season (0..1, DayNight.Season). */
export type TreeRequest = TreePlants | { season: number };

/**
 * One tree: its whole mesh (wood, leaves, cones...), interleaved
 * (TreeFloatsPerVertex each), its size; and, for drawing it close up
 * (NearTrees), its triangles sorted into the trunk and limbs (the first
 * WoodIndexCount indices) and then clusters of leaves and fine twigs.
 */
export interface TreeMesh {
  Vertices: Float32Array;
  /** Each vertex's position (3 floats) with its leaf at its own size: Vertices scales leaves up so crowns fill in as pictures (TreeSpecies.leafScale); drawn whole close up, they're true to size. */
  TruePositions: Float32Array;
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
 * Within NearFadeEnd metres of the player, trees are drawn in 3D (NearTrees)
 * instead of as cards (TreeCards). Each tree switches at its own distance
 * between NearFadeStart and NearFadeEnd (NearSwitch, by its `order`), whole:
 * a card beyond it, 3D within. Crossfading both (each partly covered) left
 * every tree in the band half see-through, which the GPU shows as dots or
 * stripes; the two look alike, so switching outright barely shows.
 */
export const NearFadeStart = 32, NearFadeEnd = 40;
export const NearSwitch = (order: number) => NearFadeStart + (NearFadeEnd - NearFadeStart) * order;
