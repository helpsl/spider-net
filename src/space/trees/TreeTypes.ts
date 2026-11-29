/** Messages between the game and TreeWorker. */

export interface TreeSpecies {
  /** Verdant's preset to start from (its PRESETS), and settings on top (lighter: see TreeCards). */
  preset: string;
  settings: Record<string, unknown>;
  /**
   * Leaves (and needle clusters) scaled up by this about where they're
   * attached, so the crown fills in at picture size: a few pixels a leaf
   * would otherwise mostly fall between pixels, and the crown look bare.
   */
  leafScale: number;
  /** All its colours times this (a pale species can stand out too much from afar). */
  tint: number;
}

export interface TreeRequest {
  species: TreeSpecies[];
}

/** One tree: its whole mesh (wood, leaves, cones...), interleaved (TreeFloatsPerVertex each), its size. */
export interface TreeMesh {
  Vertices: Float32Array;
  Indices: Uint32Array;
  /** Height of its top above its base, and how far its widest part spreads from the trunk, metres. */
  Height: number;
  Radius: number;
}

export interface TreeReply {
  trees: TreeMesh[];
}

/** Position 3, colour 3, ambient occlusion 1: all the cards' pictures need (they're lit when drawn). */
export const TreeFloatsPerVertex = 7;
