// Verdant's src/verdant-core-types.d.ts, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-02.
// The prototype generator's own output (src/verdant-core.js), as the worker reads it
// before turning it into api/verdant.d.ts's PlantOutput. Internal: hosts use the API.
import type { FlatParams, FlatPreset } from './verdant-core-params';
import type { PlantParams, ParamsPatch, Preset, PlantOutput } from '../api/verdant';

/** MeshBuf: plain arrays, aligned per vertex. */
export interface CoreMesh {
  pos: number[]; norm: number[]; uv: number[]; col: number[];
  wind: number[]; order: number[]; ao: number[];
  idx: number[]; count: number;
  /** The colour's further keys (keyed colours): a fruit's ripe colour; leaves' summer and autumn */
  colK?: number[][] | null;
  /** Per-vertex timeline (4 per vertex) */
  tl?: number[] | null;
  /** Per-vertex growth origin (3 per vertex) */
  org?: number[] | null;
  /** Per-vertex move under the full crop (3 per vertex) */
  lo?: number[] | null;
}

export interface CoreLeafSet {
  tmpl: CoreMesh;
  lods: CoreMesh[];
  lodRows?: number[];
  needleW?: number;
  perInst?: number;
  /** n × 22 floats (the core's layout: verdant-core.js, addLeafInstance; packPlant quantises it into InstanceSet's). */
  inst: number[];
  /** n × 4: when each falls (organ timelines) */
  timeline?: number[];
  n: number;
  /** n × 3: each instance's move under the full crop */
  lo?: number[] | null;
}

/** A twig cluster template (unit size, its own frame) and its instances in a plant. */
export interface CoreClusterSet {
  tmpl: { wood: CoreMesh; levels: CoreMesh[]; lodKind: 'rows' | 'needles'; lodRows: number[]; lodSize: number; bound: number };
  inst: number[];
  n: number;
  /** n × 3: each instance's move under the full crop */
  lo?: number[] | null;
}

export interface CoreReproSet {
  kind: 'flower' | 'fruit';
  tmpl: CoreMesh;
  inst: number[];
  timeline: number[];
  n: number;
  /** n × 3: each instance's move under the full crop */
  lo?: number[] | null;
  collider?: { type: 'capsule'; radius: number; height: number; massKg: number };
}

export interface CorePlant {
  wood: CoreMesh; leaves: CoreMesh; repro: CoreMesh; support: CoreMesh;
  leafSets: CoreLeafSet[];
  clusterSets?: CoreClusterSet[];
  reproSets?: CoreReproSet[];
  season: number;
  seasonKeys: number[];
  lightDir: number[];
  collider: { type: 'capsule' | 'cylinder'; radius: number; height: number };
  materials: PlantOutput['materials'];
  cropLoad?: number[];
  cropMassKg?: number;
  cropMaxTurn?: number;
  stats: { tris: number; branches: number; leaves: number; ms: number };
}

export interface Core {
  generatePlant(params: FlatParams, hooks?: { onPass?: (pass: string, fraction: number) => void; onClusterPool?: (key: string, pool: unknown) => void }): CorePlant;
  /** Moves every vertex and instance by its bend under the crop at season s (the kept form). */
  applyCropBend(res: CorePlant, s: number): void;
  /** Takes back a twig-cluster pool that onClusterPool handed out. */
  adoptClusterPool(key: string, pool: unknown): void;
  expandLeafInstances(plant: CorePlant, season?: number | null): CoreMesh;
  expandClusterInstances(plant: CorePlant): { wood: CoreMesh; leaves: CoreMesh };
  concatMesh(a: CoreMesh, b: CoreMesh): CoreMesh;
  expandReproInstances(plant: CorePlant, season: number): CoreMesh;
  flattenSeason(mesh: CoreMesh, season: number, keys: number[]): CoreMesh;
  /** The generator's flat defaults and the presets' flat form (src/verdant-presets.js). */
  DEFAULTS: FlatParams;
  /** The generator's output version (in every plant key) */
  BUILD_VERSION: number;
  /** Flat parameters the generator never reads */
  VIEW_ONLY: string[];
  PRESETS: { [name: string]: FlatPreset };
  /** src/verdant-params.js and src/verdant-presets.js */
  DEFAULT_PARAMS: PlantParams;
  PRESET_PARAMS: { [name: string]: Preset };
  paramsToFlat(params: ParamsPatch): Partial<FlatParams>;
  flatToParams(flat: Partial<FlatParams>): Preset;
  mergeParams(base: PlantParams, over: ParamsPatch): PlantParams;
}

/** src/verdant-output.js (globalThis.VerdantOutput) */
export interface VerdantOutputModule {
  packPlant(core: Core, res: CorePlant, opts: import('../api/verdant').GenerateOptions, sent: Set<import('../api/verdant').TemplateId>, flat: Record<string, unknown>):
    { plant: import('../api/verdant').PlantOutput; templates: import('../api/verdant').Template[]; transfer: ArrayBuffer[] };
  templateId(t: Omit<import('../api/verdant').Template, 'id'>): import('../api/verdant').TemplateId;
  plantKey(core: Core, flat: Record<string, unknown>): string;
  /** The reference decoder of a quantised instance (what a viewer's shader does). */
  decodeInstance(set: import('../api/verdant').InstanceSet, i: number): {
    pos: number[]; scale: number; X: number[]; Y: number[]; Z: number[]; ao: number; color: number;
    sway: number; flutter: number; phase: number; order: number; normalUp: number;
    timeline: number[] | null; bend: number[]; loadOffset: number[];
  };
}
