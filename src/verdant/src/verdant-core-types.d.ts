// Verdant's src/verdant-core-types.d.ts, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-11-30.
// The prototype generator's own output (src/verdant-core.js), as the worker reads it
// before turning it into api/verdant.d.ts's PlantOutput. Internal: hosts use the API.
import type { FlatParams, FlatPreset } from './verdant-core-params';
import type { PlantParams, ParamsPatch, Preset } from '../api/verdant';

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
}

export interface CoreLeafSet {
  tmpl: CoreMesh;
  lods: CoreMesh[];
  lodRows?: number[];
  needleW?: number;
  perInst?: number;
  /** n × 22 floats (InstanceSet's layout). */
  inst: number[];
  /** n × 4: when each falls (organ timelines) */
  timeline?: number[];
  n: number;
}

/** A twig cluster template (unit size, its own frame) and its instances in a plant. */
export interface CoreClusterSet {
  tmpl: { wood: CoreMesh; levels: CoreMesh[]; lodKind: 'rows' | 'needles'; lodRows: number[]; lodSize: number; bound: number };
  inst: number[];
  n: number;
}

export interface CoreReproSet {
  kind: 'flower' | 'fruit';
  tmpl: CoreMesh;
  inst: number[];
  timeline: number[];
  n: number;
  collider?: { type: 'capsule'; radius: number; height: number };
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
  stats: { tris: number; branches: number; leaves: number; ms: number };
}

export interface Core {
  generatePlant(params: FlatParams, hooks?: { onPass?: (pass: string, fraction: number) => void }): CorePlant;
  expandLeafInstances(plant: CorePlant, season?: number | null): CoreMesh;
  expandClusterInstances(plant: CorePlant): { wood: CoreMesh; leaves: CoreMesh };
  concatMesh(a: CoreMesh, b: CoreMesh): CoreMesh;
  expandReproInstances(plant: CorePlant, season: number): CoreMesh;
  flattenSeason(mesh: CoreMesh, season: number, keys: number[]): CoreMesh;
  /** The generator's flat defaults and the presets' flat form (src/verdant-presets.js). */
  DEFAULTS: FlatParams;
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
  packPlant(core: Core, res: CorePlant, opts: import('../api/verdant').GenerateOptions, sent: Set<import('../api/verdant').TemplateId>):
    { plant: import('../api/verdant').PlantOutput; templates: import('../api/verdant').Template[]; transfer: ArrayBuffer[] };
  templateId(t: Omit<import('../api/verdant').Template, 'id'>): import('../api/verdant').TemplateId;
}
