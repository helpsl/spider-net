// Verdant's api/verdant.d.ts, copied from Verdant f8316e5 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// Verdant's generator API: the messages between a page (or game) and the worker that
// generates plants, and the plant those messages carry. One file for every engine
// behind the worker: the C++ core built to WebAssembly (cpp/; it replaced the JavaScript
// prototype at API 17). Renderer-neutral: plain typed arrays, no GL.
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
 * fruit are always instances), and the key never holds the season.
 * 9: instance sets quantised (24 bytes an instance: position, one scale, a quaternion,
 * AO, colour, wind, order; per-set ranges and normalUp), timelines unorm8 over per-set
 * ranges, bend only on flowers and fruit that droop, load offsets snorm16 and only where
 * something moves.
 * 10: the wood as tubes (PlantOutput.tubes, TubeSet): every axis ever grown, shed ones
 * too, as points with when each forms and six (time, radius) keys, to draw wood and play
 * growth back without a mesh.
 * 11: growth playback of the foliage (InstanceSet.life): every leaf, needle shoot and
 * juvenile leaf the plant ever carried, gone ones too, each with the years it shows;
 * a viewer shows only those there at its growth time.
 * 12: parametric organs (PlantOutput.organSets, OrganSet): a rosette's flat blades as
 * their inputs over the growth time, exact at every age, no longer in meshes.leaves.
 * 13: every other organ the shaders don't evaluate as RecordedOrganSets (other laminae,
 * crowns on a trunk, leaves and tendrils on axes).
 * 14: the bark's light over time (TubeSet.aoKeys), optional: a viewer without it draws
 * each point's AO at the age, as before.
 * 15: materials as glTF 2.0 material objects (Material: pbrMetallicRoughness,
 * doubleSided, KHR_materials_diffuse_transmission); every colour linear RGB, as glTF's
 * (vertex colours, instance and organ colours, tube tints: they were the parameters' sRGB
 * values / 255); material.reproductiveSubsurfaceColor; the surface's coverings
 * (material.leafPubescence01, leafGlaucousness01, leafCuticleGloss01,
 * reproductiveBloom01, reproductiveCuticleGloss01) as KHR_materials_sheen and
 * KHR_materials_clearcoat.
 * 16: boxes for an engine's impostors and culling: Template.bounds, PlantOutput.bounds.
 * 17: RecordedOrganSet.form is the module's bytes (the C++ core's organ set), evaluated
 * by the module (src/verdant-wasm.js: form(bytes).evaluate(x)); the JavaScript core is
 * gone. */
export type ApiVersion = 17;

/** An axis-aligned box: its least and greatest corners. */
export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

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
   * (lodRows[level], 0 = all; the coarsest a kite of two triangles) are a few pixels apart. "needles": a needle shoot keeping
   * every 1st, 2nd, 4th, 8th, 16th needle while one needle (needleWidth, m) stays a pixel wide.
   * A cluster's foliage part uses its foliage's kind ("rows" or "needles") with
   * lodSize. "none": one level (flowers, fruit). ("distance": reserved.) */
  lodKind: 'rows' | 'needles' | 'none' | 'distance';
  lodRows?: number[];
  needleWidth?: number;
  /** A cluster: one leaf's length ("rows") or one needle's width ("needles") in the
   * template's units; a viewer multiplies it by the instance's scale to pick the foliage part's level. The wood part has one level.
   * A compound leaf ("rows"): its longest leaflet's length, the blade whose rows the
   * levels thin (absent: the leaf's own length, 1). */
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
  /** The box round its finest level (every part's lods[0]; with each vertex where the
   * full crop moves it), in the template's units. An instance's box is it turned and
   * scaled: centre position + scale · rotate(q, centre), half extent along world axis k
   * scale · Σ_j |R[k][j]| · half[j] (R the rotation's matrix). For culling an instance,
   * or the size of a card that stands in for it. */
  bounds: Bounds;
}

/**
 * The copies of one template in a plant (one set per template and normal up-bias),
 * quantised: 24 bytes an instance, plus optional streams where the set needs them.
 * Multi-byte values are little-endian. A viewer decodes with the set's ranges (unorm:
 * an unsigned integer over its maximum, 0..1; snorm: a signed one over its maximum,
 * -1..1, clamped).
 *
 * An instance is a rigid placement with one scale: a template vertex p (and normal n)
 * is placed at position + scale · rotate(q, p). A template is built in its own frame (a
 * blade along +Z from 0 to 1; a flower or fruit full size along +Z in metres; a twig
 * cluster upright, Y up, turned so its base leaves its parent along the twig it
 * replaces).
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..5   | unorm16 × 3 | position: positionMin + value × positionRange (plant frame, m) |
 * | 6..7   | float16 | scale (template units to metres) |
 * | 8..15  | snorm16 × 4 | rotation, a unit quaternion x, y, z, w (w ≥ 0) |
 * | 16     | unorm8 | ambient occlusion (multiplies the template's) |
 * | 17     | unorm8 | colour scale: colorRange[0] + value × (colorRange[1] - colorRange[0]), multiplies the template's colour |
 * | 18     | unorm8 | wind sway: value × swayMax |
 * | 19     | unorm8 | wind flutter (added to the template's, at most 1) |
 * | 20..21 | unorm16 | wind phase: phaseRange[0] + value × (phaseRange[1] - phaseRange[0]) (radians) |
 * | 22     | uint8 | branch order × 20 (leaves at order + 0.5, flowers at + 0.8) |
 * | 23     | — | 0 (reserved) |
 *
 * The shading normal is rotated, then leant toward the plant's +Y by `normalUp` (0..1:
 * normalize(mix(n, up, normalUp)); foliage shading).
 */
export interface InstanceSet {
  template: TemplateId;
  /** Number of instances. */
  count: number;
  /** count × 24 bytes (see InstanceSet). */
  instances: Uint8Array;
  /** Position decode: min corner and size of the set's box (a size may be 0). */
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  colorRange: [number, number];
  swayMax: number;
  phaseRange: [number, number];
  /** How far shading normals lean toward +Y (the same for the whole set). */
  normalUp: number;
  /**
   * Organs and fruit (a template with `timeline`): when each comes and goes, 4 times in
   * the plant's year (season units: 0 start of spring; each flower's own stage and cycle
   * already in them: a time past 1 or below 0 is next or last year). This stream is
   * count × 4 bytes, one code per time: 0 "always" (there from before the year: decode
   * as -2), 255 "never" (a fruit nothing makes fall: decode as 3), and 1 .. 254 the time
   * timelineMin[k] + (code - 1) / 253 × timelineRange[k]. Absent when the whole set
   * shares its times: then they are timelineMin (with -2 and 3 for always and never)
   * and timelineRange is 0. Leaves and needle shoots that fall come out at t0,
   * are full size at t1 and fall at t2 = t3; the others are there all year. A viewer
   * takes the season ph and, with ramp(a, b) = clamp((ph - a) / (b - a), 0, 1) (a step at
   * a when b ≤ a):
   *
   * | timeline | 0 | 1 | 2 | 3 | size (scales the placement) | ripeness (color to color2) |
   * |---|---|---|---|---|---|---|
   * | organ | appears | full | goes | gone | ph < t2 ? ramp(t0, t1) : 1 - ramp(t2, t3) | 0 |
   * | fruit | set | full size | ripe | falls | ph ≥ t3 ? 0 : ramp(t0, t1) | ramp(t0, t2) |
   *
   * Rounding keeps each instance's order (t0 rounds down, t1 up, t2 down, t3 up). The
   * instance's index is stable: a game can hide one fruit and spawn it as its own object
   * (its template's mesh and collider at the instance's placement, size and ripeness).
   * A cycle that runs past the year's end is also in the set as last year's (times less
   * one, on last year's growth: another place on the plant), one that starts before it
   * as next year's (times plus one); a part no season in 0 .. 1 shows is left out.
   */
  timeline?: Uint8Array;
  timelineMin?: [number, number, number, number];
  timelineRange?: [number, number, number, number];
  /** Flowers and fruit that droop: count × 4 bytes, int8 × 2 the bend's direction
   * (snorm, in the template's XY), then unorm16 its curvature × bendMax (radians per
   * template unit along Z). A vertex p is bent first, along a circular arc toward that
   * direction over z, then placed. Absent: no instance bends. */
  bend?: Uint8Array;
  bendMax?: number;
  /** count × 3 snorm16 × loadOffsetMax: each instance's move under the full crop (as
   * MeshStream.loadOffset, metres), added to its position times the crop's weight at the
   * season; the shape keeps its turn. Present when some instance in the set moves. */
  loadOffset?: Int16Array;
  loadOffsetMax?: number;
  /**
   * Growth playback (as TubeSet): the years each instance shows, [appear, gone), in years
   * since the plant began. count × 2 unorm16: appear = code / 65534 × lifeMax; gone the
   * same, or 65535 for "still there at the plant's age". lifeMax is the plant's age (the
   * tubes' `age`). A set holds every leaf, needle shoot and juvenile leaf the plant ever
   * carried up to its age, those gone by then too: at growth time t (0 .. lifeMax) a
   * viewer draws instance i only while appear ≤ t < gone, so at t = lifeMax it draws the
   * plant as generated. Leaves grow with the plant: at time t scale every leaf and needle
   * set's instances by (0.38 + 0.62 x) / (0.38 + 0.62 a), x = max(0.08, t / years), a the
   * same at lifeMax (years: the tubes' `years`, growth.yearsToMaturity).
   * Appear rounds down and gone up. Flowers and fruit carry the year their site first
   * flowers (gone 65535: from then they follow their timeline every year); twig clusters
   * the years their root axis stands (a viewer can grow one in from its appear year).
   * Absent: every instance is there all the plant's life (rosettes' leaves, for now).
   */
  life?: Uint16Array;
  lifeMax?: number;
  /**
   * Growth playback: the tube (PlantOutput.tubes, its index) whose growing tip carries
   * each instance, 0xffffffff none: flowers and fruit at an axis's apex. The instance's
   * place is where it is at lifeMax; at growth time t it moves by tip(t) - tip(lifeMax),
   * tip(x) the tube's growing tip at x (TubeSet's rule 3: the last point formed, or partway
   * to the next), so it stays on the shoot as the shoot grows. Absent: none moves.
   */
  anchorTube?: Uint32Array;
}

/**
 * The wood as tubes (docs/PLAN.md §5.4.6): every axis the plant grew up to its age, the
 * shed ones too, each a curve through points with a radius that grows over time. A
 * viewer draws the plant at any time t from 0 to `age` (years since it began): a tube
 * stands from its first point forming until its death; its points formed by t are drawn,
 * and the tip runs from the last formed point toward the next by
 * (t - formed[k]) / (formed[k + 1] - formed[k]). Points never move as a plant ages. A tube
 * starts at a point of its parent (children follow their parents: a viewer that bends the
 * wood moves a child by its parent's move there). Engines tessellate tubes themselves
 * (on the GPU, or once to a mesh on the CPU); Verdant ships a reference for both beside
 * the API (docs/tubes.md).
 *
 * Tube records, 16 bytes each, little-endian:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..3   | uint32 | first point (index into points) |
 * | 4..5   | uint16 | point count (at least 1) |
 * | 6..9   | uint32 | parent tube (0xffffffff: none; a parent comes before its children) |
 * | 10..11 | uint16 | the parent's point this tube starts at |
 * | 12..13 | unorm16 | death: value / 65534 × age (rounded down); 65535: stands at `age` |
 * | 14     | uint8 | branch order (0 trunk) |
 * | 15     | uint8 | caps: bits 0..1 the start's, bits 2..3 the end's: 0 none, 1 flat, 2 round |
 *
 * Point records, 28 bytes each (a tube's points are consecutive, base first; every field
 * lies within one 32-bit word, for shaders reading words):
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..5   | unorm16 × 3 | position: positionMin + value × positionRange (plant frame, m) |
 * | 6..7   | snorm8 × 2 | frame normal, octahedral: a unit vector across the tube where u = 0 (orthogonalise against the curve's tangent) |
 * | 8..9   | unorm16 | formed: value / 65535 × timeMax (years); key 0's time |
 * | 10..11 | unorm16 | the largest key's radius: value / 65535 × radiusMax (m) |
 * | 12..16 | unorm8 × 5 | keys 1..5's times: formed + value / 255 × (end - formed), end = min(age, the tube's death) |
 * | 17..21 | unorm8 × 5 | keys 0..4's radii: the largest's × (value / 255)² |
 * | 22     | unorm8 | ambient occlusion |
 * | 23     | unorm8 | tint: 0..1 along tintColors (stops evenly spaced) |
 * | 24     | unorm8 | wind sway: value × swayMax |
 * | 25     | unorm8 | wind flutter |
 * | 26     | unorm8 | wind phase: phaseRange[0] + value × (phaseRange[1] - phaseRange[0]) (radians) |
 * | 27     | unorm8 | key 5's radius: the largest's × (value / 255)² |
 *
 * The radius at time t is linear between keys and held before the first and after the
 * last. Wood only thickens; a root steps to its pillar's shape where it reaches the
 * ground (thinner at its base, thicker below). The last point of an axis still growing at `age` forms after
 * it (formed > age): the tip grows toward it.
 */
export interface TubeSet {
  tubeCount: number;
  pointCount: number;
  /** tubeCount × 16 bytes. */
  tubes: Uint8Array;
  /** pointCount × 28 bytes. */
  points: Uint8Array;
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  /** The plant's age (years since it began): the latest time it shows. */
  age: number;
  /** Years to maturity (growth.yearsToMaturity). */
  years: number;
  /** Time decode (years): at least age. */
  timeMax: number;
  radiusMax: number;
  swayMax: number;
  phaseRange: [number, number];
  /** Linear RGB stops a point's tint runs along: dead bark, bark, green stem, velamen. */
  tintColors: [number, number, number][];
  /** pointCount × 3 snorm16 × loadOffsetMax: each point's move under the full crop (as
   * MeshStream.loadOffset, metres), added times the crop's weight at the season. Present
   * when some point moves. */
  loadOffset?: Int16Array;
  loadOffsetMax?: number;
  /** pointCount × 4 unorm8: each point's ambient occlusion (as its record's byte 22) at
   * 1, 2, 4 and 6 eighths of `age`; the record's is at `age`. Drawn at time t, a point's
   * AO is linear between those five times and held before the first, so the bark of a
   * young plant played back is lit as the young crown lit it, not the grown one. Absent:
   * the record's at every time. */
  aoKeys?: Uint8Array;
}

/** A mesh part's surface (params.material) as a glTF 2.0 material object, the JSON a
 * .gltf file holds in `materials[]`, so an engine's glTF importer, or its own PBR
 * shading, reads it as it is. Lighting is the engine's: this is only what the surface
 * is. The base colour is per vertex (MeshStream.color, glTF's COLOR_0, linear), times a
 * white baseColorFactor; a dielectric (metallicFactor 0). Light through thin parts
 * (leaves, petals) is KHR_materials_diffuse_transmission (a Khronos release candidate;
 * an engine without it draws the part opaque). The baked ambient occlusion
 * (MeshStream.ao, instance and tube AO) is occlusion, as glTF's occlusionTexture: it
 * dims indirect light only, and an engine with its own may ignore it. */
export interface Material {
  name: 'wood' | 'leaves' | 'reproductive' | 'support';
  pbrMetallicRoughness: {
    /** Always white: the colour is per vertex. */
    baseColorFactor: [number, number, number, number];
    metallicFactor: number;
    /** 0 mirror .. 1 matte (glTF's perceptual roughness; the GGX alpha is its square). */
    roughnessFactor: number;
  };
  /** A sheet seen from both sides (glTF flips the normal on back faces); false: a closed
   * solid, its normals point outward. */
  doubleSided: boolean;
  alphaMode: 'OPAQUE';
  /** Present when the part lets light through. */
  extensions?: {
    KHR_materials_diffuse_transmission?: {
      /** The share of light diffused through the sheet, 0..1. */
      diffuseTransmissionFactor: number;
      /** The colour of that light, linear RGB (not multiplied by the base colour). */
      diffuseTransmissionColorFactor: [number, number, number];
    };
    /** Hairs (material.leafPubescence01) and a waxy bloom (leafGlaucousness01,
     * reproductiveBloom01): light scattered back at grazing angles (ratified). */
    KHR_materials_sheen?: {
      /** Linear RGB: silvery for hairs, bluish-white for a bloom, scaled by how much. */
      sheenColorFactor: [number, number, number];
      sheenRoughnessFactor: number;
    };
    /** A smooth cuticle (leafCuticleGloss01, reproductiveCuticleGloss01): a clear glossy
     * coat over the colour (ratified). */
    KHR_materials_clearcoat?: {
      clearcoatFactor: number;
      clearcoatRoughnessFactor: number;
    };
  };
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
/** A blade's shape, shared by an OrganSet's organs (docs/parametric-organs.md). */
export interface BladeShape {
  /** The outline: half-width envelope sin(lu^peakPow pi), lu along the lamina. */
  peakPow: number;
  /** The fold about the midrib (rad). */
  vFoldRad: number;
  /** Normals bent toward +Y by this much (0..1). */
  normalBias: number;
  /** The blade's sag under gravity. */
  sag: number;
  /** 0 a pointed apex / base, 1 blunt. */
  apexShape: number; baseShape: number;
  /** Lobes a side and how deep their sinuses cut (0..0.95). */
  lobes: number; lobeDepth: number;
  /** Teeth: how deep, and how many along the lamina. */
  serration: number; teeth: number;
  /** The blade bent down this much where the petiole ends (degrees). */
  bendDeg: number;
  /** Pale margins: how much, and their colour. */
  variegation: number; variegationColor: [number, number, number];
  /** A young blade's curl: (1 - x) × coil, rising along it. */
  coil: number;
  /** Gravity's strength (1 Earth's) and direction; the plant's up; the ground's height
   * (along up) no vertex goes below. */
  gravity: number; gravityDir: [number, number, number]; up: [number, number, number]; floor: number;
  /** A thick (succulent) lamina, leaf.laminaThicknessM over 0.002: its underside shell's
   * depth at the midrib (m; 0: none).
   * With one the grid is two layers: the upper face, then the underside (the same
   * vertices pushed down by thickness × sin(lu^0.55 pi)(1 - x²) along the row's up, x
   * across the blade, coloured abaxialColor × tint, AO × 0.85), its cells wound the other
   * way: (a, b, a + 1), (b, b + 1, a + 1). */
  thickness: number;
  abaxialColor: [number, number, number];
}

/** Parametric organs (API 12): mesh foliage that changes with the plant's age (a
 * rosette's blades), output as each organ's inputs as exact functions of the growth time
 * instead of as a mesh. At growth time t (years) the age fraction is
 * x = clamp(t / years, 0.08, 1); each input given as a pair [a, b] is a + b x; evaluated
 * (docs/parametric-organs.md: the walk along the blade, its rows and columns) an organ is
 * vertex for vertex the blade a build at that age makes (positions, normals, colours,
 * uvs). So a viewer plays the foliage's growth back from one build, without rebuilding.
 * A build's own age is in its tubes (TubeSet.age); these organs are not in
 * `meshes.leaves`.
 *
 * Each organ is a grid of (rows + 1) × cols vertices, row s (0 at the base) and column c
 * (0..cols-1, side to side): vertex s × cols + c; each cell (s, c) two triangles
 * (a, a + 1, b), (a + 1, b + 1, b) with a = s × cols + c, b = a + cols (cells of no area,
 * the blade's ends, may be left out). Material `leaves`, wind and order as MeshStream's.
 *
 * `organs`: organCount × 44 floats (VerdantOutput.ORGAN_STRIDE): base [a 0..2, b 3..5];
 * dir 6..8, side 9..11 (unit: the blade's way out at its base, and its side); length
 * [a 12, b 13]; aspect 14 (width / length); arch 15; camber 16; ruffle 17; petiole
 * fraction 18; tint 19; wind 20..22 (sway, flutter, phase); light 23 (AO = clamp(light,
 * 0.22, 1)); ruffle phase 24; order 25; timed 26 (1: the timeline 28..31 holds: the
 * blade grows from its base over .x..y and goes over .z..w, season units, as
 * MeshStream.timeline with origin the base at x); 27 unused; colour keys 32..40 (three
 * RGB keys, PlantOutput.seasonKeys); 41..43 unused. */
export type OrganSet = BladeOrganSet | LinearOrganSet | FrondOrganSet | RecordedOrganSet;

/** A frond's form, shared by a FrondOrganSet's organs (leaf.pinnae*, compoundOrder,
 * circinateCoil, rachisRadius; docs/parametric-organs.md has the walk). */
export interface FrondShape {
  /** Pinna pairs; bipinnate: each pinna subPairs pairs of pinnules; an end leaflet. */
  pairs: number; bipinnate: boolean; subPairs: number; terminal: boolean;
  /** A pinna's length (× the frond's, × ageF^1.5, × its place's envelope). */
  pinnaLength: number;
  angleDeg: number; apexSweepDeg: number; droopDeg: number;
  /** A young frond's crozier: (1 - ageF) × this, plus the blade's coil. */
  circinateCoil: number;
  /** The rachis's radius (× the frond's length; at least 1.5 mm). */
  rachisRadius: number;
  /** A pinna's width / length. */
  aspect: number;
  /** The bare stipe's share of the frond; the rachis's segments; the points the stipe
   * tube runs over (0..stipeEnd; none when 0). */
  stipe: number; segments: number; stipeEnd: number;
  stipeColor: [number, number, number];
}

/** Fronds (pinnate leaves of a rosette, leaf.leafComplexity pinnate): each a rachis
 * walk bearing pinnae, each pinna a blade (BladeShape), with the stipe and rachis as
 * 5-sided tubes. The vertices, in order: each of `blades` (a grid as BladeOrganSet's, its
 * underside after it when thick), then the stipe tube ((stipeEnd + 1) rings × 6, when
 * stipeEnd > 0), then the rachis tube ((segments - stipeEnd + 1) rings × 6). A pinna
 * shorter than 6 mm at x is not drawn (it grows in). `organs`: organCount × 40 floats:
 * base [a 0..2, b 3..5]; dir 6..8; side 9..11; length [a 12, b 13]; arch 14; tint 15;
 * wind 16..18; light 19; ageF 20 (the frond's own maturity: young ones are croziers);
 * timed 21 (timeline 24..27 as BladeOrganSet's); colour keys 28..36. `draws`:
 * organCount × drawCount, the frond's random draws in the order the walk takes them
 * (per pinna: its tint, then each blade's ruffle phase; the end leaflet's phase). */
export interface FrondOrganSet {
  kind: 'frond';
  material: 'leaves';
  years: number;
  blade: BladeShape;
  frond: FrondShape;
  /** The blade grids, in vertex order: pinna index (-1: the end leaflet), side (±1),
   * pinnule and its side (bipinnate), rows, columns. */
  blades: { pinna: number; side: number; sub: number; subSide: number; rows: number; cols: number }[];
  organCount: number;
  organs: Float32Array;
  drawCount: number;
  draws: Float32Array;
}

/** Organs the shaders do not evaluate (API 13), kept as the core keeps them: a simple
 * lamina that is not flat and open (tubular, leaf.laminaClosure > 0.12; peltate,
 * leaf.petioleInsertion > 0.32; torn or holed; a round petiole; over water), and the
 * leaves of an apical rosette (habit.meristemLayout ApicalRosette), which ride the trunk
 * tip. `form` is the core's organ set as bytes (inputs as a + b x, each leaf's random
 * draws, a crown's anchor: the trunk's nodes, and its light field between node times),
 * read only by the same build of the core's module: src/verdant-wasm.js form(bytes) gives
 * its mesh at any age fraction (evaluate(x), a MeshStream), and for leaves on axes or a
 * crown's fronds their Blade/FrondOrganSets with each organ's row at x.
 * docs/parametric-organs.md. */
export interface RecordedOrganSet {
  kind: 'recorded';
  material: 'leaves';
  years: number;
  form: Uint8Array;
}

/** Organs whose every vertex moves linearly with the age fraction (a basal rosette's
 * head-forming leaves, rosette.headLeaves01: each vertex the leaf's base plus its size,
 * linear in x, times a fixed offset): `mesh` as at x = 1, and each vertex's `rate` (3 floats); at x a vertex is at
 * position + (x - 1) × rate; the rest of the mesh as it is. */
export interface LinearOrganSet {
  kind: 'linear';
  material: 'leaves';
  years: number;
  mesh: MeshStream;
  rate: Float32Array;
}

export interface BladeOrganSet {
  kind: 'blade';
  material: 'leaves';
  rows: number;
  cols: number;
  /** Years to maturity: the age fraction is t / years. */
  years: number;
  blade: BladeShape;
  organCount: number;
  organs: Float32Array;
}

export interface PlantOutput {
  /** The plant's key (16 hex digits): the same key, the same output. It covers every
   * parameter the build reads (not `view`), the options that change the output and the
   * generator's version; not the season (it changes only what's drawn). An engine can key a cache of plant variants or of
   * their impostor bakes by it. */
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
  /** The wood as tubes (the wood mesh's axes; twig clusters' wood is in their templates). */
  tubes: TubeSet;
  /** Instanced leaves, needles, twig clusters, flowers and fruit, one set per template
   * (and per variant: leaf.variantCount, flower.variantCount, fruit.variantCount). They
   * are never baked into the meshes: the kept form keeps them as instances too. */
  instanceSets: InstanceSet[];
  /** Parametric organs (API 12): mesh foliage as its inputs over the growth time. */
  organSets: OrganSet[];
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
  /** The box round the plant at its age (plant frame, m): meshes (supports too), tubes
   * (each point and its radius), every instance there at the age (its template's box
   * placed), its organs (loose round them: each within its reach of its base); each
   * where it stands and where the full crop moves it. Not the wind's sway: an engine adds
   * its own margin. What an impostor's views are framed to (docs/impostors.md). */
  bounds: Bounds;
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
   * interrupted (the engine doesn't yield mid-build): to abandon one, terminate the worker. */
  | { type: 'cancel'; id: number }
  /** The receiver dropped these templates: send them again if a later plant uses them. */
  | { type: 'forget'; ids: TemplateId[] }
  /** Twig-cluster pools a worker sent (`clusterPool`), handed to a worker that replaces it
   * (one terminated mid-build), so it doesn't grow their reference trees again. */
  | { type: 'clusterPools'; pools: { key: string; pool: unknown }[] };

export interface Described {
  apiVersion: ApiVersion;
  /** "verdant-wasm" (the C++ core as WebAssembly). */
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
