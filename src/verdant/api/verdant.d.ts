// Verdant's api/verdant.d.ts, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-01.
// Verdant's generator API: the messages between a page (or game) and the worker that
// generates plants, and the plant those messages carry. One file for every engine
// behind the worker: today the JavaScript prototype (src/verdant-core.js), later the
// C++ core built to WebAssembly. Renderer-neutral: plain typed arrays, no GL.
//
// Units: in the parameter names (plant-params.d.ts); output in metres and radians, the
// plant's own frame, +Y up.
//
// Checked by tools/typecheck.sh (tsc, a development tool the page never loads).

/** Bumped whenever a message or the output layout changes incompatibly. 2: parameters
 * are the C API's structs (plant-params.d.ts), no longer the prototype's flat keys.
 * 3: instanced shapes are Templates, sent once and referred to by id. 4: flowers and
 * fruit as instances with timelines. 5: the plant's year (season units throughout:
 * the growth dates replace growth.phenologyStage01; leaves come out and fall on their
 * timelines), MeshStream.origin, PlantOutput.key. 6: fruit mass (Template.collider.massKg),
 * PlantOutput.materials, cluster pools kept across workers (clusterPool, clusterPools),
 * the fruit-weight bend (MeshStream.loadOffset, InstanceSet.loadOffset, PlantOutput.cropLoad).
 * 7: flower.petalLengthM a plain value (no longer from the fruit), fruit.setFraction01.
 * 8: variants per organ (orders.leaf.variantCount, flower.variantCount,
 * fruit.variantCount) and how unlike they are (orders.leaf.outlineJitter01,
 * flower.petalJitter01, fruit.asymmetry01); GenerateOptions.bakeInstances gone (instances
 * stay instances, the kept form too); keys change once (the option left the key).
 * Shared templates and reproductive instances always on: habit.shareTemplatesAcrossSeeds
 * and habit.reproductiveInstances gone (templates never depend on the seed; flowers and
 * fruit are always instances), and the key never holds the season. */
export type ApiVersion = 8;

// ---------------------------------------------------------------------------
// Parameters
// ---------------------------------------------------------------------------

/** A plant's parameters: the C API's structs, every field typed (plant-params.d.ts;
 * docs/PLAN.md §4.5). */
import type { VerdantPlantParams, VerdantParamsPatch, VerdantPreset } from './plant-params';
export type * from './plant-params';
/** Complete parameters (Described.defaults). */
export type PlantParams = VerdantPlantParams;
/** Only what differs from the defaults (a request; a preset without its view). */
export type ParamsPatch = VerdantParamsPatch;
/** An example parameter set. */
export type Preset = VerdantPreset;

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

/** One mesh with one material. Attributes are per vertex, tightly packed; `index` holds
 * triangles (three per triangle), wound counter-clockwise seen from outside. Optional
 * attributes are absent when an engine doesn't produce them. */
export interface MeshStream {
  vertexCount: number;
  /** xyz per vertex. */
  position: Float32Array;
  /** xyz, unit length. */
  normal: Float32Array;
  /** uv per vertex: u around (0..1), v along. */
  uv: Float32Array;
  /** Tangent xyz and handedness w (+1 or -1). The C++ core; the prototype has none. */
  tangent?: Float32Array;
  /** Linear RGB 0..1 per vertex. */
  color?: Float32Array;
  /** Keyed colours (linear RGB per vertex). Leaves have three keys: `color` spring,
   * `color2` summer, `color3` autumn, blended by the season (PlantOutput.seasonKeys).
   * A fruit has two: `color` unripe, `color2` ripe, blended by the instance's ripeness
   * (InstanceSet.timeline). A part without keys has `color` alone. */
  color2?: Float32Array;
  color3?: Float32Array;
  /** Per-vertex timeline, 4 per vertex, read as an "organ" instance's (see
   * InstanceSet.timeline): meshed leaves and cluster foliage carry when they come out
   * (growth.leafOutTimeYears: they unfold over t0..t1) and fall, flower stalks when they
   * grow and go (a resting fruit's stalk on its fruit's times). A vertex whose size is
   * 0 is not drawn. Cluster foliage (a template's per-vertex timeline) only appears and
   * goes: it has no origin. */
  timeline?: Float32Array;
  /** Per-vertex growth origin (xyz): with `timeline`, a viewer draws the vertex at
   * origin + (position - origin) × size (a stalk grows from its site, a meshed leaf
   * unfolds from its base). On any mesh that has it: foliage too. */
  origin?: Float32Array;
  /** The vertex's move under the plant's full crop (xyz, metres; PlantOutput.cropLoad):
   * a viewer adds loadOffset × the crop's weight at the season, after any growth from
   * `origin`. Present when the plant bears hanging fruit. */
  loadOffset?: Float32Array;
  /** Wind weights per vertex: sway (0..1, from the base), flutter (0..1), phase (radians). */
  wind?: Float32Array;
  /** Branch order per vertex: axes 0, 1, 2…; leaves at order + 0.5, flowers at + 0.8. */
  order?: Float32Array;
  /** Ambient occlusion per vertex, 0 (dark) .. 1. */
  ao?: Float32Array;
  index: Uint32Array;
}

/** Floats per instance in `InstanceSet.instances`. */
export type InstanceStride = 22;

/** A template's content id: FNV-1a 64 over its kind, level-of-detail settings and the
 * bytes of every level, as 16 hex digits. The same bytes give the same id whichever
 * plant, seed or request made it, so one template serves every plant that uses it. */
export type TemplateId = string;

/**
 * A shape placed many times: a leaf blade, a needle shoot, a twig cluster, a flower or a
 * fruit. Built
 * in its own frame (the blade runs along +Z from 0 to 1) and placed by an InstanceSet.
 * A worker sends each template once (in a `result`, before the plants that use it);
 * the receiver keeps it until it calls `forget`.
 */
export interface Template {
  id: TemplateId;
  kind: 'leaf' | 'needles' | 'cluster' | 'flower' | 'fruit';
  /** One material per part: a blade or shoot has one ('leaves'); a cluster has 'wood'
   * and 'leaves'. Each part at levels of detail, finest first: lods[0] is the full
   * shape; a level may be null where it would not be coarser than the one before. */
  parts: { material: 'wood' | 'leaves' | 'reproductive'; lods: (MeshStream | null)[] }[];
  /** How a viewer picks a level. "rows": a blade, drawn at the coarsest level whose rows
   * (lodRows[level], 0 = all) are a few pixels apart. "needles": a needle shoot keeping
   * every 1st, 2nd, 4th, 8th needle while one needle (needleWidth, m) stays a pixel wide.
   * A cluster's foliage part uses its foliage's kind ("rows" or "needles") with
   * lodSize. "none": one level (flowers, fruit). ("distance": reserved.) */
  lodKind: 'rows' | 'needles' | 'none' | 'distance';
  lodRows?: number[];
  needleWidth?: number;
  /** A cluster: one leaf's length ("rows") or one needle's width ("needles") in the
   * template's units; a viewer multiplies it by the instance's scale (the length of its
   * Z axis) to pick the foliage part's level. The wood part has one level. */
  lodSize?: number;
  /** How its sets' timelines read (see InstanceSet.timeline): "organ" (a flower, a
   * leaf, a needle shoot) or "fruit". A flower or fruit is built full size (open, or grown
   * and unripe), its stalk end at the origin, along +Z, in metres. */
  timeline?: 'organ' | 'fruit';
  /** A fruit: a simple shape for physics when it falls, in the template's units (a
   * capsule along +Z from the origin); scaled by the instance. massKg: the fruit's mass
   * at full size (fruit.densityKgPerM3 times the volume the template's mesh encloses,
   * not the capsule's); a fruit at size k (its timeline) weighs massKg × k³. */
  collider?: { type: 'capsule'; radius: number; height: number; massKg: number };
}

/**
 * The copies of one template in a plant, 22 floats each (one set per template). A
 * cluster's instance is a rigid placement: X, Y, Z its axes scaled alike (a template is
 * baked upright, Y up; its instance is turned so its base leaves the parent along the
 * twig it replaces, so Y leans from the plant's up by that turn: oak median 11°, 95th
 * percentile 22°), no bend (12..15 zero), colour 1, AO 1 (the
 * template carries its own), and the sway and phase of the point it grows from:
 *
 * | floats | meaning |
 * |---|---|
 * | 0..2   | position of the template's origin |
 * | 3..5   | the template's X axis in the plant (scaled: width) |
 * | 6..8   | its Y axis (scaled: thickness side) |
 * | 9..11  | its Z axis (scaled: length; the blade runs along +Z from 0 to 1) |
 * | 12..15 | bend: direction bx, by (template XY), curvature (radians per template unit along z: a blade's whole angle, as a blade is 1 long), and how far the normals lean to +Y (0..1) |
 * | 16     | colour scale (multiplies the template's colour) |
 * | 17     | branch order |
 * | 18     | ambient occlusion |
 * | 19..21 | wind: sway, flutter (added to the template's), phase |
 *
 * A vertex p of the template is bent first (a circular arc of the given angle toward
 * (bx, by) over z), then placed: pos + X·p.x + Y·p.y + Z·p.z.
 */
export interface InstanceSet {
  template: TemplateId;
  /** Number of instances. */
  count: number;
  /** count × 22 floats (see InstanceSet). */
  instances: Float32Array;
  /**
   * Organs and fruit (a template with `timeline`): count × 4 floats, times in the
   * plant's year (season units: 0 start of spring; each flower's own stage and cycle
   * already in them: a time past 1 or below 0 is next or last year). Leaves and needle
   * shoots that fall come out at t0, are full size at t1 and fall at t2 = t3; the
   * others are there all year. A viewer takes the season ph and, with ramp(a,
   * b) = clamp((ph - a) / (b - a), 0, 1) (a step at a when b ≤ a):
   *
   * | timeline | 0 | 1 | 2 | 3 | size (scales the placement) | ripeness (color to color2) |
   * |---|---|---|---|---|---|---|
   * | organ | appears | full | goes | gone | ph < t2 ? ramp(t0, t1) : 1 - ramp(t2, t3) | 0 |
   * | fruit | set | full size | ripe | falls | ph ≥ t3 ? 0 : ramp(t0, t1) | ramp(t0, t2) |
   *
   * A fruit's t3 is 1e9 when nothing decides that it falls. The instance's index is
   * stable: a game can hide one fruit and spawn it as its own object (its template's
   * mesh and collider at the instance's placement, size and ripeness). A cycle that
   * runs past the year's end is also in the set as last year's (times less one, on
   * last year's growth: another place on the plant), one
   * that starts before it as next year's (times plus one); a part no season in 0 .. 1
   * shows is left out.
   */
  timeline?: Float32Array;
  /** count × 3: each instance's move under the full crop (as MeshStream.loadOffset), added
   * to its position (floats 0..2) times the crop's weight at the season; the shape keeps
   * its turn. Present when the plant bears hanging fruit. */
  loadOffset?: Float32Array;
}

/** A mesh part's surface (params.material): what a renderer, or an engine baking
 * impostors, needs besides the shapes and their colours. */
export interface Material {
  /** 0 mirror .. 1 matte. */
  roughness01: number;
  /** Light through the part when lit from behind, 0..1. */
  translucency01: number;
  /** A sheet seen from both sides (light it on the side facing the viewer); false: a
   * closed solid, its normals point outward. */
  twoSided: boolean;
  /** RGB of light through it, 0..1 as the colour streams (the preset's hex / 255);
   * null: its own colour. */
  subsurfaceColor: [number, number, number] | null;
}

/** A simple shape around the plant for physics. */
export interface Collider {
  type: 'capsule' | 'cylinder';
  radius: number;
  height: number;
}

export interface PlantStats {
  /** Triangles if every instance were drawn at full detail. */
  triangles: number;
  branches: number;
  leaves: number;
  /** Generation time in the worker. */
  ms: number;
}

/** A generated plant. Meshes are one per material; empty meshes have vertexCount 0. */
export interface PlantOutput {
  /** The plant's key (16 hex digits): the same key, the same output. It covers every
   * parameter the build reads (not `view`), the options that change the output and the
   * generator's version; not the season (it changes only what's drawn). An engine can key a cache of plant variants or of
   * their impostor bakes by it. (The prototype's key; the C++ engine has its own.) */
  key: string;
  meshes: {
    wood: MeshStream;
    /** Leaves made as meshes (the instanced ones are in instanceSets). */
    leaves: MeshStream;
    /** What of the flowers and fruit stays mesh: their stalks (the flowers, fruit, cones,
     * rays and spikelets are instances). */
    reproductive: MeshStream;
    /** Stakes, trellis wires, walls the plant grew on (scene props, not the plant). */
    support: MeshStream;
  };
  /** Instanced leaves, needles, twig clusters, flowers and fruit, one set per template
   * (and per variant: leaf.variantCount, flower.variantCount, fruit.variantCount). They
   * are never baked into the meshes: the kept form keeps them as instances too. */
  instanceSets: InstanceSet[];
  /** The season the plant was asked for (0 = start of spring .. 1 = end of winter): what
   * a viewer shows unless it moves it. */
  season: number;
  /** Leaves' colour over the year: spring to summer over [0]..[1], summer to autumn over
   * [2]..[3] (season units). A viewer takes the season s and, with ramp as for
   * timelines: s < [2] ? mix(color, color2, ramp([0], [1])) : mix(color2, color3,
   * ramp([2], [3])). */
  seasonKeys: [number, number, number, number];
  /** The light direction the plant grew toward (unit, plant frame). */
  lightDir: [number, number, number];
  collider: Collider;
  /** The weight of the crop over the year: 64 steps (season k / 64), each the share of
   * the full crop's mass hanging then (each fruit's mass grows as its size cubed and goes
   * when it falls), read with wrap-around and linear in between. The branches bend
   * under it: a viewer draws every vertex and instance moved by loadOffset × this at the
   * season. Present (with loadOffset) when the plant bears hanging fruit and there is
   * gravity. The bend is a
   * beam's (orders.tropism.stemModulusGpa) under each fruit's weight (fruit mass ×
   * gravity), small-turn, at most 0.6 rad an axis. */
  cropLoad?: number[];
  /** The full crop's mass (kg). */
  cropMassKg?: number;
  /** Each material's surface, by the names meshes and template parts use. */
  materials: { wood: Material; leaves: Material; reproductive: Material; support: Material };
  stats: PlantStats;
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export interface GenerateOptions {
  /** Send progress messages. Default true. */
  progress?: boolean;
}

/** Page → worker. `id`s are chosen by the sender and echoed in replies. */
export type ToWorker =
  /** Ask for the engine, its defaults and the example presets. */
  | { type: 'describe'; id: number }
  /** Build a plant. A worker builds one at a time and keeps only the newest request
   * waiting: a waiting request replaced by a newer one is answered `cancelled`. */
  /** params: only the values that differ from the defaults are needed; the worker fills
   * the rest from Described.defaults. */
  | { type: 'generate'; id: number; params: ParamsPatch; options?: GenerateOptions }
  /** Drop a waiting request (answered `cancelled`). A build already running can't be
   * interrupted (neither engine yields mid-build): to abandon one, terminate the worker. */
  | { type: 'cancel'; id: number }
  /** The receiver dropped these templates: send them again if a later plant uses them. */
  | { type: 'forget'; ids: TemplateId[] }
  /** Twig-cluster pools a worker sent (`clusterPool`), handed to a worker that replaces it
   * (one terminated mid-build), so it doesn't grow their reference trees again. */
  | { type: 'clusterPools'; pools: { key: string; pool: unknown }[] };

export interface Described {
  apiVersion: ApiVersion;
  /** "verdant-prototype-js" or "verdant-wasm". */
  engine: string;
  defaults: PlantParams;
  /** Example parameter sets by name: each holds only the values that differ from the defaults. */
  presets: { [name: string]: Preset };
}

/** Worker → page. */
export type FromWorker =
  /** Sent once when the worker has loaded. */
  | { type: 'ready'; apiVersion: ApiVersion; engine: string }
  | ({ type: 'described'; id: number } & Described)
  /** Building: `pass` names the stage; fraction 0..1 of the expected work. */
  | { type: 'progress'; id: number; pass: string; fraction: number }
  /** The plant, and the templates it uses that this worker hasn't sent before (a new
   * worker sends them all again); typed arrays are transferred, not copied. */
  | { type: 'result'; id: number; plant: PlantOutput; templates: Template[] }
  | { type: 'cancelled'; id: number }
  | { type: 'error'; id: number; message: string }
  /** A twig-cluster pool the worker just built (habit.clusterMaxSizeRatio), opaque: sent
   * mid-build, before the plant's result. Keep the last few and give them to a worker
   * that replaces this one (`clusterPools`). (A pool serves every seed and season of the
   * same other settings: Age moved within a step, a forest's seeds.) */
  | { type: 'clusterPool'; key: string; pool: unknown };
