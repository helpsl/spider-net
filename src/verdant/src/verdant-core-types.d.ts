// Verdant's src/verdant-core-types.d.ts, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-11-30.
// The prototype generator's own output (src/verdant-core.js), as the worker reads it
// before turning it into api/verdant.d.ts's PlantOutput. Internal: hosts use the API.
import type { PlantParams, Preset } from '../api/verdant';

/** MeshBuf: plain arrays, aligned per vertex. */
export interface CoreMesh {
  pos: number[]; norm: number[]; uv: number[]; col: number[];
  wind: number[]; order: number[]; ao: number[];
  idx: number[]; count: number;
}

export interface CoreLeafSet {
  tmpl: CoreMesh;
  lods: CoreMesh[];
  lodRows?: number[];
  needleW?: number;
  perInst?: number;
  /** n × 22 floats (InstanceSet's layout). */
  inst: number[];
  n: number;
}

export interface CorePlant {
  wood: CoreMesh; leaves: CoreMesh; repro: CoreMesh; support: CoreMesh;
  leafSets: CoreLeafSet[];
  lightDir: number[];
  collider: { type: 'capsule' | 'cylinder'; radius: number; height: number };
  stats: { tris: number; branches: number; leaves: number; ms: number };
}

export interface Core {
  generatePlant(params: PlantParams, hooks?: { onPass?: (pass: string, fraction: number) => void }): CorePlant;
  expandLeafInstances(plant: CorePlant): CoreMesh;
  DEFAULTS: PlantParams;
  PRESETS: { [name: string]: Preset };
}
