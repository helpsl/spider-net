// Verdant's src/verdant-core-types.d.ts, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-03.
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
  /** A compound leaf: its longest leaflet's length (Template.lodSize). */
  lodSize?: number | null;
  needleW?: number;
  perInst?: number;
  /** n × 22 floats (the core's layout: verdant-core.js, addLeafInstance; packPlant quantises it into InstanceSet's). */
  inst: number[];
  /** n × 4: when each falls (organ timelines) */
  timeline?: number[];
  n: number;
  /** n × 3: each instance's move under the full crop */
  lo?: number[] | null;
  /** n × 2: the years each shows, [appear, gone) (gone Infinity: there at the age) */
  life?: number[];
  /** Growth playback: the instances gone by the age, apart (the same layout) */
  gone?: { inst: number[]; timeline: number[]; life: number[]; lo: number[] | null; n: number };
}

/** A twig cluster template (unit size, its own frame) and its instances in a plant. */
export interface CoreClusterSet {
  tmpl: { wood: CoreMesh; levels: CoreMesh[]; lodKind: 'rows' | 'needles'; lodRows: number[]; lodSize: number; bound: number };
  inst: number[];
  n: number;
  /** n × 3: each instance's move under the full crop */
  lo?: number[] | null;
  /** n × 2: the years each shows (growth playback) */
  life?: number[];
}

export interface CoreReproSet {
  kind: 'flower' | 'fruit';
  tmpl: CoreMesh;
  inst: number[];
  timeline: number[];
  n: number;
  /** n × 3: each instance's move under the full crop */
  lo?: number[] | null;
  /** n × 2: the years each shows (its site's first flowering; never gone) */
  life?: number[];
  /** n: the tube whose growing tip carries each (-1: none) */
  anchor?: number[];
  collider?: { type: 'capsule'; radius: number; height: number; massKg: number };
}

/** The wood as tubes (docs/PLAN.md §5.4.6), unquantised: every axis ever grown up to the
 * plant's age, shed ones too. Per tube (8): first point, point count, parent tube (-1:
 * none), the parent's point it starts at, death (years; Infinity: never), order, start
 * cap, end cap (0 none, 1 flat, 2 round). Per point (23): x y z, frame normal xyz, six
 * key times (years; the first: when the point forms), six radii (m), AO, tint (along
 * tintColors), sway, flutter, phase. The last point of a growing axis may form after
 * `age`: the tip grows toward it. */
export interface CoreTubes {
  tubes: Float32Array;
  points: Float32Array;
  /** Years to maturity, and the plant's age (years). */
  years: number;
  age: number;
  /** Linear RGB stops a point's tint runs along: dead bark, bark, green stem, velamen. */
  tintColors: number[][];
  /** Points × 3: each point's move under the full crop (absent: nothing moves). */
  lo?: Float32Array | null;
  /** Points × 4: each point's ambient occlusion at 1, 2, 4 and 6 eighths of the age
   * (null: none known, the AO at the age throughout). */
  aoK?: Float32Array | null;
}

/** A blade organ: [a, b] pairs are a + b x; base, dir, side in the plant frame. */
export interface CoreOrgan {
  base: [number[], number[]]; len: [number, number]; dir: number[]; side: number[];
  aspect: number; arch: number; camber: number; ruffle: number; pet: number; wind: number[];
  ord: number; tint: number; col: number[]; light: number; phase: number; tl: number[] | null;
  /** a leaf the shaders do not evaluate: its random draws (replayed); a crown leaf: its place round the tip, its sheath */
  draws?: number[]; crown?: { az: number; pitch: number }; sheath?: { sl: [number, number]; f: number; col: number[] };
  /** a leaf on an axis: its key, years, base as its node's centre + rv times the node's radius keyed (rk), its own light keys (lk) */
  key?: string; life?: [number, number]; rv?: number[]; rk?: number[]; lk?: number[];
}
/** Organs whose every vertex is linear in x: the mesh at x = 1, each vertex's rate (3). */
export interface CoreLinearOrganSet { kind: 'linear'; years: number; x: number; mesh: CoreMesh; rate: number[] }
/** Fronds: blade organs' inputs plus ageF and draws (frondMesh's, replayed), and the layout (each blade grid at x = 1). */
export interface CoreFrondOrganSet extends Omit<CoreBladeOrganSet, 'kind' | 'rows' | 'cols' | 'organs' | 'derived'> {
  kind: 'frond'; layout: number[][];
  derived: CoreBladeOrganSet['derived'] & { stipeCol: number[] };
  organs: (Omit<CoreOrgan, 'aspect' | 'camber' | 'ruffle' | 'pet' | 'ord' | 'phase'> & { ageF: number; draws: number[] })[];
}
/** Tendrils on axes: each at its node (pos, dir; rad, the side it leaves from), its length a + b x, its coils, its node's radius keyed (rk; else r). */
export interface CoreTendrilOrganSet {
  kind: 'tendril'; axis: true; gpu: false; years: number; x: number; light: Record<string, any> | null; lightK?: number[];
  scene: { S: Record<string, any> | null; s_g: number; gravDir: number[]; upAxis: number[] };
  organs: { key: string; pos: number[]; rad: number[]; dir: number[]; len: [number, number]; coils: number; r: number; rk?: number[]; lk?: number[];
    col: number[]; wind: number[]; ord: number; ao: number; life: [number, number] }[];
}
export type CoreOrganSet = CoreBladeOrganSet | CoreLinearOrganSet | CoreFrondOrganSet | CoreTendrilOrganSet;
export interface CoreBladeOrganSet {
  kind: 'blade'; rows: number; cols: number; years: number; x: number;
  /** false: not for the shaders (OrganSet 'recorded'); anchor: a crown's trunk; light: its light field over time */
  gpu?: boolean; anchor?: Record<string, any>; light?: Record<string, any>;
  /** leaves on axes: axis; a plant whose field is too fine to keep: each organ's light keyed at these times (CoreOrgan lk) */
  axis?: boolean; lightK?: number[];
  blade: Record<string, any>;
  derived: { peakPow: number; vFoldRad: number; varCol: number[]; abaxCol: number[] };
  coilK: number; coilRows: number;
  scene: { s_g: number; gravDir: number[]; upAxis: number[]; waterY: number; floor: number };
  organs: CoreOrgan[];
}

export interface CorePlant {
  wood: CoreMesh; leaves: CoreMesh; repro: CoreMesh; support: CoreMesh;
  tubes: CoreTubes;
  leafSets: CoreLeafSet[];
  /** Sets whose every instance is gone by the age (only `gone` holds instances) */
  leafSetsGone?: CoreLeafSet[];
  clusterSets?: CoreClusterSet[];
  reproSets?: CoreReproSet[];
  /** Parametric organs (docs/parametric-organs.md): mesh foliage as inputs a + b x in the
   * age fraction x, not in `leaves` (unless built with organsAsMesh) */
  organSets?: CoreOrganSet[];
  season: number;
  seasonKeys: number[];
  lightDir: number[];
  collider: { type: 'capsule' | 'cylinder'; radius: number; height: number };
  materials: PlantOutput['materials'];
  cropLoad?: number[];
  cropMassKg?: number;
  cropMaxTurn?: number;
  stats: { tris: number; branches: number; leaves: number; ms: number; woodAxes: number };
}

export interface Core {
  generatePlant(params: FlatParams, hooks?: { onPass?: (pass: string, fraction: number) => void; onClusterPool?: (key: string, pool: unknown) => void }): CorePlant;
  /** Moves every vertex and instance by its bend under the crop at season s (the kept form). */
  applyCropBend(res: CorePlant, s: number): void;
  /** Takes back a twig-cluster pool that onClusterPool handed out. */
  adoptClusterPool(key: string, pool: unknown): void;
  expandLeafInstances(plant: CorePlant, season?: number | null): CoreMesh;
  /** Every organ (organSets) at growth time t (years) into a mesh: the mesh a build at that age makes. */
  expandOrgans(plant: CorePlant, t: number, buf?: CoreMesh): CoreMesh;
  /** A box holding an organ set at age fraction x, grown into lo and hi (its organs made at a coarser level, the box padded). */
  organSetBounds(set: CoreOrganSet | Record<string, any>, x: number, lo: number[], hi: number[]): void;
  /** One organ set at age fraction x (0.08..1) into buf (an OrganSet 'recorded' form too). */
  evalOrganSet(set: CoreOrganSet | Record<string, any>, x: number, buf: CoreMesh): void;
  /** An empty mesh buffer (for evalOrganSet). */
  newMesh(): CoreMesh;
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
  /** The reference decoders of a TubeSet's tube and point records. */
  decodeTube(set: import('../api/verdant').TubeSet, i: number): {
    first: number; count: number; parent: number; parentPoint: number; death: number; order: number; capStart: number; capEnd: number;
  };
  decodeTubePoint(set: import('../api/verdant').TubeSet, tube: { death: number }, j: number): {
    pos: number[]; normal: number[]; times: number[]; radii: number[]; loadOffset: number[]; ao: number; tint: number; sway: number; flutter: number; phase: number;
  };
  /** A point's radius at time t from its four keys. */
  tubeRadius(times: number[], radii: number[], t: number): number;
}
