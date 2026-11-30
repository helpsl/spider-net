// Types for the parts of Verdant's generator (VerdantCore.js, copied from
// Verdant: see scripts/update-verdant.ts) that this site uses.

/** A mesh as the generator builds it: flat arrays, one entry (or 2 or 3) per vertex. */
export interface VerdantMesh {
  pos: number[];
  norm: number[];
  /** Colour, 0..1. */
  col: number[];
  /** Per vertex: sway weight (0 at the root), flutter weight, sway phase. */
  wind: number[];
  /** Ambient occlusion, 0..1. */
  ao: number[];
  /** Branch order per vertex (wood: 0 the trunk, 1 its branches...). */
  order: number[];
  idx: number[];
  count: number;
}

/**
 * Leaves drawn as instances of one template: `inst` holds LeafInstanceStride
 * (22) floats each (see TreeWorker), `n` of them; `lods` are coarser
 * versions of the template (the last coarsest).
 */
export interface VerdantLeafSet {
  tmpl: VerdantMesh;
  lods?: VerdantMesh[];
  inst: number[];
  n: number;
}

export interface VerdantPlant {
  wood: VerdantMesh;
  leaves: VerdantMesh;
  repro: VerdantMesh;
  /** Trees' leaves, as instances of templates (not in `leaves`). */
  leafSets?: VerdantLeafSet[];
  stats: { tris: number; branches: number; leaves: number; ms: number };
}

/** Generator settings: DEFAULTS, a preset over them, and overrides (see Verdant's UI for the keys). */
export type VerdantConfig = Record<string, unknown>;

export function generatePlant(cfg: VerdantConfig): VerdantPlant;
/** The full foliage: `leaves` plus every leaf set instance, at full detail (can be millions of triangles). */
export function expandLeafInstances(plant: VerdantPlant): VerdantMesh;
export const DEFAULTS: VerdantConfig;
export const PRESETS: Record<string, VerdantConfig>;
