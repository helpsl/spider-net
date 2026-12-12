// Verdant's generator API: the messages between a page (or game) and the generator worker,
// and the plant they carry. Renderer-neutral: plain typed arrays, no GL.
//
// Units: parameters carry theirs in their names (PlantParams.d.ts); output is in metres and
// radians, in the plant's own frame, +Y up.

/** Bumped whenever a message or the output layout changes incompatibly.
 * 2: parameters are structs (PlantParams.d.ts).
 * 3: instanced shapes are Templates, sent once and referred to by id.
 * 4: flowers and fruit are instances with timelines.
 * 5: season units throughout (growth dates replace growth.phenologyStage01),
 * MeshStream.origin, PlantOutput.key.
 * 6: Template.collider.massKg, PlantOutput.materials, clusterPool/clusterPools, the
 * fruit-weight bend (MeshStream.loadOffset, InstanceSet.loadOffset, PlantOutput.cropLoad).
 * 7: flower.petalLengthM independent of the fruit; fruit.setFraction01.
 * 8: organ variants (variantCount, outlineJitter01, petalJitter01, asymmetry01);
 * GenerateOptions.bakeInstances, habit.shareTemplatesAcrossSeeds and
 * habit.reproductiveInstances removed (always instances, seed-independent templates); the
 * key never holds the season.
 * 9: quantised instance sets (24 bytes each), unorm8 timelines, snorm16 load offsets.
 * 10: wood as tubes (PlantOutput.tubes, TubeSet).
 * 11: foliage growth playback (InstanceSet.life).
 * 12: parametric organs (PlantOutput.organSets), no longer in meshes.leaves.
 * 13: RecordedOrganSet for organs the shaders don't evaluate.
 * 14: TubeSet.aoKeys (optional).
 * 15: glTF 2.0 Material objects; every colour linear RGB (was sRGB / 255);
 * material.reproductiveSubsurfaceColor; coverings as KHR_materials_sheen and
 * KHR_materials_clearcoat.
 * 16: Template.bounds, PlantOutput.bounds.
 * 17: RecordedOrganSet.form is the module's bytes, evaluated by spider-net's verdant-host/VerdantWasm.js
 * form(bytes).
 * 18: GenerateOptions.organs, bladeLod, playback and tubes.
 * 19: no meshes: the wood is tubes, foliage and flowers instances and organ sets
 * (PlantOutput.meshes, GenerateOptions.organs, bladeLod and tubes gone); supports as
 * shapes (PlantOutput.supports); TubeSet.crossSection and profiled tubes; flower and
 * fruit stalks as recorded organ sets.
 * 20: a twig cluster's wood part has levels (drawn at its foliage's level); a fruit has
 * a hull as its second level (lodKind "hull"); a needle shoot's last two levels are flat
 * blades; a palmate leaf's petiole coarsens with its blades; tubes in order of branch
 * order and thickness; PlantOutput.seasonChanges.
 * 21: environment.groundSlopeDeg and groundAspectDeg: sloping soil for the roots (level by
 * default; every plant's key changes with the new parameters).
 * 22: inflorescence.scapeCount (auto by default; every plant's key changes with it).
 * GenerateOptions.playback false also leaves out the tubes dead by the plant's age.
 * 23: flowers and small fruit have coarse levels: a flower's second level is a corolla
 * cone (lodKind "hull", lodSize), a fruit has its hull whenever that saves triangles and
 * an octahedron as its third level; a template's levels hold no vertex without a triangle.
 * 24: flower.corollaCup01 is flower.corollaCup (its range is 0 .. 1.5);
 * orders[k].bifurcationProb01 is the chance at a node itself (0.38 x the value it took
 * before); orders[k].crossSection is read for the whole plant (orders[0] only);
 * BladeShape.ruffleRad.
 * 25: orders[k].whorlTwistDeg (null: successive whorls alternate; a whorl no longer turns
 * by divergenceAngleDeg) and orders[k].leaf.laminaSag (null: the order's selfWeightSag);
 * every plant's key changes with the new parameters. leaf.laminaAspect is width / length
 * for a pinna or leaflet too (it was half that), as FrondShape.aspect is;
 * wood.internodeConstriction01 is a waist midway between two nodes, independent of
 * nodalRingBulgeRatio (it pinched the node, and only one of the two was drawn): a tube
 * has a point for it; leaf.droopDeg and angleJitterDeg turn spur and stand-in leaves too;
 * a peltate leaf's petiole takes petioleThicknessRatio, or 0.048 of the leaf's size.
 * 26: habit.subterraneanOrgan 'StolonTubers' with tubers (count, stolonLengthM, depthM,
 * lengthM, elongation, initiation01, skinColor): stolons are root tubes tinted
 * roots.velamenColor, tubers instances of 'flower' templates; and
 * orders[k].leaf.interjectedLeafletRatio (0: none). Every plant's key changes with the
 * new parameters.
 * 27: environment.rootMedium ('Soil', 'WaterCulture', 'Mist', 'None') and the plant's vigor
 * in each (roots.vigorInSoil01, vigorInWaterCulture01, vigorInMist01, vigorBareRooted01):
 * out of soil the roots hang from the collar; below vigor 1 the plant is stunted, dies back
 * and at 0 is a dead seedling (docs/root-media.md). In soil at vigor 1 (the defaults) the
 * plant is as before. wood.stemWaterStorage01 (0: none) says how a failing plant dies: from
 * its tips, or with a succulent stem from a rotting foot or by shrivelling. Leaves fall over
 * 0.12 of the year from growth.leafFallTimeYears (was 0.35), so a deciduous plant is bare
 * in winter. growth.shootDieDownTimeYears (null: never) and PlantOutput.tubes.dieDown: a
 * herbaceous plant's green stems stand dead from then till spring. A shoot that the wood of
 * a much thicker axis has grown over dies, and such wood bears no leaves or short shoots.
 * Every plant's key changes with the new parameters.
 * 28: the site (docs/site.md): environment.warmestMonthMeanC, coldestMonthMeanC,
 * soilMoisture01, soilDepthM, soilFertility01 and soilPH (each null: not given), and what a
 * species tolerates of them (`ecology`). PlantOutput.site, and `site` / `sited` (the client's
 * site()) without growing the plant, give its vigor there and what sets it. No site value
 * given: every plant is as before. Described.presets is gone: the example presets belong to
 * the test page (presets/), not to the API. Every plant's key changes with the new parameters.
 * InstanceSet.swells (tubers swell in growth playback); a lateral root's radius over time
 * follows its stem's collar. A growing axis turns aside from wood already grown, so branches
 * no longer pass through each other: branching plants' shapes change a little.
 * 29: inflorescence.layout "Spike": an unbranched axis of stalkless florets (a cereal ear,
 * a catkin, a cattail), one template an ear, with inflorescence.spikeLengthM, spikeRadiusM,
 * spikeFloretsPerM, spikeTaper01, spikeFloret (Scale, Spikelet, Flower), spikeRowCount and
 * spikeAwnLengthM. Every plant's key changes with the new parameters.
 * 30: wood.barkPattern, barkPatternScaleM, barkRelief01 and barkSecondaryColor, passed with
 * the wood's material as Material.extras.bark for the engine's shader. Every plant's key
 * changes with the new parameters. A flat pad (orders.crossSection CladodeFlat) keeps clear
 * of other wood by its width, and stiffly: it sets off swung and twisted to where it has
 * room instead of bending, and bears its flowers along its upper rim, so a plant of pads
 * changes shape.
 * 31: orders.leaf.lobing "Palmate": a simple blade's lobes radiate from the petiole's top,
 * each with its own midrib (a maple's, a grape's, a fig's), with orders.leaf.lobeTaper01.
 * Every plant's key changes with the new parameters. A tube leaves out its points on
 * straight runs (a node's point is no longer always there; an axis's or a root's parent
 * point is), and a twig cluster that would reach into the ground is swung clear of it.
 * roots.belowGround false leaves roots out below the soil. A compound leaf and a cluster
 * of blades have levels past the kite (Template.lodRows 0.5, 0.25). The staminate group:
 * catkins and pollen cones, an instance set of kind "needles" in the leaves' material, with
 * a timeline (they grow, stand in bloom and are shed within the year). fruit.wingCount and
 * its ratios: a samara's wings; fruit.cupuleCover01, cupuleSpines01: an acorn's cup, a burr.
 * orders.leaf.palmateFusion01, plicationDeg: a fan palm's joined, pleated blade.
 * orders.needles.scaleShootWidthM, sprayFlatness01: scale-leaved shoots as scaly cords.
 * wood.oldBarkFromRadiusM, oldBarkPattern, oldBarkColor: a second bark on wide stems, passed
 * as Material.extras.bark.old (extras.bark is then written for a Smooth pattern too).
 * 32: a template's levels are TemplateMesh, their streams integers (about 30 bytes a vertex
 * where a MeshStream's floats took 104); output's decodeTemplateMesh gives a level back as a
 * MeshStream. Every template's id changes.
 * 33: tubes are a generic set (TubeSet: what is drawn, 16 bytes a point, a radius each)
 * and how a plant's came to be is an optional stream of it (TubeSet.growth, TubeGrowth:
 * forming times, radius keys, deaths, aoKeys), there with GenerateOptions.playback; the
 * set of an earlier time is made from the two (output's tubesAt). TubeSet.age, years and
 * timeMax are gone: PlantOutput.age and years. Tubes come thickest first, whatever
 * their order. A blade has a level of 16 rows between the full one and its 8 rows
 * (Template.lodRows 0, 16, 8, 4, 2, 1), null where that is no coarser than the full
 * blade. */
export type ApiVersion = 33;

/** An axis-aligned box: its least and greatest corners. */
export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

import type { VerdantPlantParams, VerdantParamsPatch, VerdantPreset } from './PlantParams';
export type * from './PlantParams';
/** Complete parameters (Described.defaults). */
export type PlantParams = VerdantPlantParams;
/** Only what differs from the defaults (a request; a preset without its view). */
export type ParamsPatch = VerdantParamsPatch;
/** An example parameter set. */
export type Preset = VerdantPreset;

/** One mesh with one material (a recorded organ set evaluated; a template's level decoded).
 * Attributes are per vertex, tightly packed; `index` holds triangles (three per
 * triangle), wound counter-clockwise seen from outside. Optional attributes are absent
 * when an engine doesn't produce them. */
export interface MeshStream {
  vertexCount: number;
  /** xyz per vertex. */
  position: Float32Array;
  /** xyz, unit length. */
  normal: Float32Array;
  /** uv per vertex: u around (0..1), v along. */
  uv: Float32Array;
  /** Tangent xyz and handedness w (+1 or -1). */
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

/**
 * A template's level: a MeshStream's streams as integers, to hand to the GPU as they are
 * (normalised attributes) and decode in the vertex shader. Per vertex:
 *   position  3 × uint16   positionMin + code / 65535 × positionRange (the level's own box)
 *   normal    2 × int8     a unit normal folded onto an octahedron: x, y = code / 127 (least
 *                          -1), z = 1 - |x| - |y|; where z < 0, x and y each move toward 0 by
 *                          -z; then normalise
 *   uv        2 × uint16   uvMin + code / 65535 × uvRange
 *   color, color2, color3  3 × uint8 each: (code / 255)² × colorMax (square roots, so dark
 *                          colours keep their steps); the keys as MeshStream's
 *   wind      3 × uint8    windMin + code / 255 × windRange
 *   order     uint8        code / 20
 *   ao        uint8        code / 255
 *   timeline  4 × uint8    as an InstanceSet's: 0 always, 255 never, else timelineMin +
 *                          (code - 1) / 253 × timelineRange
 * `index` is 16-bit where the level has at most 65,536 vertices. `origin` and `loadOffset`
 * stay floats (few templates have them).
 */
export interface TemplateMesh {
  vertexCount: number;
  position: Uint16Array;
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  normal: Int8Array;
  uv: Uint16Array;
  uvMin: [number, number];
  uvRange: [number, number];
  color: Uint8Array;
  color2?: Uint8Array;
  color3?: Uint8Array;
  colorMax: number;
  wind: Uint8Array;
  windMin: [number, number, number];
  windRange: [number, number, number];
  order: Uint8Array;
  ao: Uint8Array;
  timeline?: Uint8Array;
  timelineMin?: [number, number, number, number];
  timelineRange?: [number, number, number, number];
  origin?: Float32Array;
  loadOffset?: Float32Array;
  index: Uint16Array | Uint32Array;
}

/** Unused: since API 9 an instance is 24 bytes (see InstanceSet). */
export type InstanceStride = 22;

/** FNV-1a 64 over a template's kind, LOD settings and every level's bytes and ranges, as 16 hex
 * digits. Independent of plant, seed and request, so one template serves every plant. */
export type TemplateId = string;

/**
 * A shape placed many times by an InstanceSet: a leaf blade, needle shoot, twig cluster,
 * flower or fruit, built in its own frame (a blade runs along +Z from 0 to 1). A worker
 * sends each template once, with the first plant that uses it; the receiver keeps it
 * until it calls `forget`.
 */
export interface Template {
  id: TemplateId;
  /** 'flower' is also every other reproductive or storage organ that is not a fruit to
   * pick: a spathe, a capitulum's disc, a terminal bud, a tuber. */
  kind: 'leaf' | 'needles' | 'cluster' | 'flower' | 'fruit';
  /** One material per part: a blade or shoot has one ('leaves'); a cluster has 'wood'
   * and 'leaves'. Each part at levels of detail, finest first: lods[0] is the full
   * shape; a level may be null where it would not be coarser than the one before. */
  parts: { material: 'wood' | 'leaves' | 'reproductive'; lods: (TemplateMesh | null)[] }[];
  /** How a viewer picks a level. "rows": a blade, drawn at the coarsest level whose rows
   * (lodRows[level], 0 = all; 1 is a two-triangle kite) are a few pixels apart. Levels past
   * the kite have a share of a row (0.5, 0.25), drawn where the kite's one row would be that
   * share of those pixels: a compound leaf as one blade as wide as keeps its area, and a
   * cluster of blades keeping every 2nd then every 4th leaf, each grown to keep the area.
   * "needles": a needle shoot keeping every 1st, 2nd, 4th, 8th, 16th needle while one
   * needle (needleWidth, m) stays a pixel wide; each kept needle widened by its step, a
   * four-sided spike at the first three levels and a flat blade at the last two (two
   * triangles back to back, each a quarter turn from the last kept needle's). A cluster's
   * foliage part uses its foliage's kind with lodSize, and its wood part is drawn at the
   * level picked for the foliage
   * (from the third level on its twigs keep only the rings their line needs to stay within
   * half a pixel where that level is picked, with half the sides at the last two; the
   * second is null). "hull": a flower or fruit, drawn at lods[1] where it is a few pixels
   * across (lodSize; the reference viewer: under 12) and at lods[2], if there, where it
   * is smaller still (under 4). A fruit's lods[1] is its hull: four rings of six sides
   * along +Z closed to a point at each end, each ring an ellipse fitted to the fruit's
   * vertices in that quarter of its length and coloured as their mean (both colour keys).
   * Its lods[2] is an octahedron: the hull's two ends and the four ends of its widest
   * ring's axes, grown about its middle to the hull's surface area, so it covers as many
   * pixels on average. A flower's lods[1] is a six-sided cone from its base to the height
   * of its outer whorl's petal tips, as wide as those petals reach (drawn in to the
   * petals' area where they cover less), coloured as they are from base to tip. "none":
   * one level (a flower or fruit of no more triangles than these; a ray, a spikelet, a
   * disc, a terminal bud). "distance": reserved. */
  lodKind: 'rows' | 'needles' | 'hull' | 'none' | 'distance';
  lodRows?: number[];
  needleWidth?: number;
  /** In template units, times the instance's scale to pick a level. A cluster: one leaf's
   * length ("rows") or one needle's width ("needles"). A
   * compound leaf: its longest leaflet's length (absent: the leaf's own length, 1). A
   * fruit ("hull"): its length along Z. A flower ("hull"): its corolla's width or its depth,
   * the greater. */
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
   * Growth playback (as TubeGrowth): the years each instance shows, [appear, gone), in years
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
   * Growth playback: its instances swell from the year each appears to the plant's maturity
   * (tubers). Their size is the one at lifeMax; at growth time t scale each about its
   * position by g(t) / g(lifeMax), g(x) = s² (3 - 2 s), s = clamp((x - appear) /
   * (years - appear), 0, 1) (years: the tubes' `years`), and leave it out while g(t) < 0.05.
   */
  swells?: true;
  /**
   * Growth playback: the tube (PlantOutput.tubes, its index) whose growing tip carries
   * each instance, 0xffffffff none: flowers and fruit at an axis's apex. The instance's
   * place is where it is at lifeMax; at growth time t it moves by tip(t) - tip(lifeMax),
   * tip(x) the tube's growing tip at x (TubeGrowth: the last point formed, or partway
   * to the next), so it stays on the shoot as the shoot grows. Absent: none moves.
   */
  anchorTube?: Uint32Array;
}

/**
 * Tubes: curves through points, each point with a radius, a tube starting at a point of
 * its parent (children follow their parents: a viewer that bends them moves a child by
 * its parent's move there). A plant's wood comes as tubes, and nothing in a set is a
 * plant's alone: wires, pipes and ropes are tubes too. Engines tessellate tubes
 * themselves (on the GPU, or once to a mesh on the CPU); Verdant ships a reference for
 * both beside the API (docs/tubes.md).
 *
 * The set is what is drawn: a plant's, its wood at its age. How it came to be (when each
 * point formed, how each radius grew, the axes shed on the way) is a stream of its own,
 * `growth`, there only for growth playback (GenerateOptions.playback) and used only to
 * make the set of another time (TubeGrowth).
 *
 * Tubes come thickest first (by the largest radius among a tube's points; equal ones in
 * the order they grew), but never before their parent: a viewer that draws only the first
 * so many draws the thickest.
 *
 * Tube records, 16 bytes each, little-endian:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..3   | uint32 | first point (index into points) |
 * | 4..5   | uint16 | points drawn (with `growth`, 0 for a tube shed or not begun by the age: TubeGrowth has all it has) |
 * | 6..9   | uint32 | parent tube (0xffffffff: none; a parent comes before its children) |
 * | 10..11 | uint16 | the parent's point this tube starts at |
 * | 12..13 | | 0 |
 * | 14     | uint8 | branch order (0 trunk) |
 * | 15     | uint8 | caps: bits 0..1 the start's, bits 2..3 the end's: 0 none, 1 flat, 2 round; bit 4: a root; bit 5: profiled (TubeSet.crossSection) |
 *
 * Point records, 16 bytes each (a tube's points are consecutive, base first; every field
 * lies within one 32-bit word, for shaders reading words):
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..5   | unorm16 × 3 | position: positionMin + value × positionRange (m) |
 * | 6..7   | snorm8 × 2 | frame normal, octahedral: a unit vector across the tube where u = 0 (orthogonalise against the curve's tangent) |
 * | 8..9   | unorm16 | radius: value / 65535 × radiusMax (m) |
 * | 10     | unorm8 | ambient occlusion |
 * | 11     | unorm8 | tint: 0..1 along tintColors (stops evenly spaced) |
 * | 12     | unorm8 | wind sway: value × swayMax |
 * | 13     | unorm8 | wind flutter |
 * | 14     | unorm8 | wind phase: phaseRange[0] + value × (phaseRange[1] - phaseRange[0]) (radians) |
 * | 15     | | 0 |
 *
 * The last point of an axis still growing is its tip where it has got to, not a node.
 */
export interface TubeSet {
  tubeCount: number;
  pointCount: number;
  /** tubeCount × 16 bytes. */
  tubes: Uint8Array;
  /** pointCount × 16 bytes. */
  points: Uint8Array;
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  radiusMax: number;
  swayMax: number;
  phaseRange: [number, number];
  /**
   * A tube whose base lies within its parent's radius of the parent's point (a branch, or a
   * lateral root from its stem's base) swells where it leaves the parent's bark, its collar
   * and the fillet joining the two: its radius × (1 + junctionSwell × (1 - c²) × (1 - x)²),
   * x = clamp((d - R) / (1.5 r), 0, 1), d the distance from the parent's axis at that
   * point (past the parent's tip, from the tip), R the parent's radius there (a ribbed
   * parent's: × (1 - ribDepth), its ribs' valleys), r the tube's
   * base radius (all at the time drawn) and c the cosine between the tube's first segment
   * and the parent's axis (a branch leaving along its parent has its collar in the
   * parent's wood), but no wider than 0.9 R where the tube is narrower than that (a fork
   * does not bulge). Within the parent (d < R) it is no wider than R × (0.7 + 0.2 d / R):
   * under the bark, at its width where it comes out through it. A root (its record's bit 4) swells by rootJunctionSwell
   * instead: a fillet, no collar.
   * Its surface there is shaded as turning into the bark: a vertex's normal is mixed toward the
   * direction from the parent's axis by 0.85 × (1 - smoothstep(R, R + 1.2 r, its own distance
   * from that axis)), so the two meet without a crease.
   */
  junctionSwell: number;
  rootJunctionSwell: number;
  /**
   * A profiled tube's cross-section (its record's bit 5; other tubes are round). At angle
   * θ round the tube from its frame normal, radius r:
   * - ribs (ribCount > 0): r × (1 + ribDepth × cos(ribCount θ)); its colour × (0.86 + 0.14
   *   cos(ribCount θ));
   * - else a pad (padRadius > 0): an ellipse, f = min(r, padRadius) and e = r - f: semi-axes
   *   f × padWidth + e along the frame normal and f × padThickness + e across it;
   * - a trunk (order 0) with buttresses (buttressCount > 0) adds r × buttressReach × fade ×
   *   max(0, cos(buttressCount θ))⁵, fade = max(0, 1 - a / 0.45)^1.8, a the point's
   *   fraction along the tube.
   * Ribs fade at a junction, depth × f: on a ribbed tube leaving its parent, f = x² (3 - 2 x), x as
   * for junctionSwell (a round base, the ribs rising over 1.5 r); on a ribbed tube round the base
   * of a branch it bears (not a root; at a point within 2.5 r of the junction, the thickest such
   * branch, once it has formed), f = smoothstep(1.1 r, 2.2 r, q), q the distance of the tube's
   * surface there from the branch's first segment's ray and r the branch's base radius.
   * A tip's dome fades ribs and buttresses by cos of its angle up the dome. A node's ring (the
   * node's point swollen, a shoulder point 0.12 of an internode either side) and an
   * internode's waist (a point midway between two nodes) are points of their own, the radius
   * profile along a stem baked into its points' radii.
   */
  crossSection: { ribCount: number; ribDepth: number; padWidth: number; padThickness: number; padRadius: number; buttressCount: number; buttressReach: number };
  /** Linear RGB stops a point's tint runs along: dead bark, bark, green stem, velamen. */
  tintColors: [number, number, number][];
  /** A herbaceous plant's shoots die down: over this span of the year [from, to] a point whose
   * tint lies between bark and velamen (a green stem's) turns from its colour to tintColors[0],
   * and stays so to the year's end. null: never. */
  dieDown: [number, number] | null;
  /** pointCount × 3 snorm16 × loadOffsetMax: each point's move under the full crop (as
   * MeshStream.loadOffset, metres), added times the crop's weight at the season. Present
   * when some point moves. */
  loadOffset?: Int16Array;
  loadOffsetMax?: number;
  /** How the tubes came to be, for growth playback (GenerateOptions.playback). Absent:
   * the set is all there is. */
  growth?: TubeGrowth;
}

/**
 * A tube set's history: with it a viewer makes the set of any time t from 0 to `age`
 * (years since the plant began), and draws that as it draws any set (output.js tubesAt
 * does it on the CPU; the reference viewer on the GPU, docs/tubes.md). The set of time t
 * has the same tubes and points, and of each point:
 * - a tube stands from its first point forming until its death, and draws its points
 *   formed by t and the next one, its tip, placed between the last formed point k and
 *   the next's own place by (t - formed[k]) / (formed[k + 1] - formed[k]); a tube not
 *   standing draws none. A formed point never moves;
 * - its radius is linear between its six keys, held before the first and after the last
 *   (wood only thickens; a root steps to its pillar's shape where it reaches the ground);
 * - its ambient occlusion is from aoKeys.
 * Everything else is as in the set.
 *
 * With a growth stream the set holds every tube the plant ever grew: one shed by `age`
 * has its points (where they were at its death, with its radius then) and draws none.
 *
 * Tube records, 4 bytes each, little-endian, tube for tube with the set's:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..1 | uint16 | points the tube has (from its first point) |
 * | 2..3 | unorm16 | death: value / 65534 × age (rounded down); 65535: stands at `age` |
 *
 * Point records, 16 bytes each, point for point with the set's:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..1   | unorm16 | formed: value / 65535 × timeMax (years); key 0's time. A tip still growing at `age`: age |
 * | 2..3   | unorm16 | the largest key's radius: value / 65535 × radiusMax (m) |
 * | 4..8   | unorm8 × 5 | keys 1..5's times: formed + value / 255 × (end - formed), end = min(age, the tube's death) |
 * | 9..14  | unorm8 × 6 | keys 0..5's radii: the largest's × (value / 255)² |
 * | 15     | | 0 |
 */
export interface TubeGrowth {
  /** The plant's age (years since it began): the time the set itself shows. */
  age: number;
  /** Time decode (years): at least age. */
  timeMax: number;
  /** Radius decode (m) of these records (the set's own radiusMax is its points'). */
  radiusMax: number;
  /** tubeCount × 4 bytes. */
  tubes: Uint8Array;
  /** pointCount × 16 bytes. */
  points: Uint8Array;
  /** pointCount × 4 unorm8: each point's ambient occlusion (as its record's byte 10) at
   * 1, 2, 4 and 6 eighths of `age`; the record's is at `age`. At time t a point's AO is
   * linear between those five times and held before the first, so the bark of a young
   * plant played back is lit as the young crown lit it, not the grown one. Absent: the
   * record's at every time. */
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
  /** The wood's, when wood.barkPattern is not Smooth or wood.oldBarkFromRadiusM is set: the bark's pattern for the engine's
   * shader (glTF keeps application data in `extras`). The pattern lies on a tube's surface,
   * by the angle round it and the length along it from its base; it shows on bark and dead
   * bark (a point's tint, TubeSet.tintColors), not on green stems. */
  extras?: {
    bark: {
      /** wood.barkPattern. */
      pattern: 'Smooth' | 'Furrowed' | 'Plated' | 'Scaly' | 'PeelingPapery' | 'ExfoliatingPatches' | 'Fibrous' | 'Lenticellate' | 'RingScarred' | 'LeafBases';
      /** wood.barkPatternScaleM. */
      scaleM: number;
      /** wood.barkRelief01. */
      relief01: number;
      /** wood.barkSecondaryColor, linear RGB. */
      secondaryColor: [number, number, number];
      /** With wood.oldBarkFromRadiusM: the bark of stems wider than fromRadiusM (a tube's
       * radius there), in place of the pattern and the point's bark colour; the two meet
       * over a ragged band about that radius. `color` is wood.oldBarkColor, linear RGB. */
      old?: { pattern: 'Smooth' | 'Furrowed' | 'Plated' | 'Scaly' | 'PeelingPapery' | 'ExfoliatingPatches' | 'Fibrous' | 'Lenticellate' | 'RingScarred' | 'LeafBases'; fromRadiusM: number; color: [number, number, number] };
    };
  };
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

/** A blade's shape, shared by an OrganSet's organs (docs/parametric-organs.md). */
export interface BladeShape {
  /** The outline: half-width envelope sin(lu^peakPow pi), lu along the lamina. */
  peakPow: number;
  /** The fold about the midrib (rad). */
  vFoldRad: number;
  /** Normals bent toward +Y by this much (0..1). */
  normalBias: number;
  /** The blade's sag under gravity (leaf.laminaSag, or its order's selfWeightSag). */
  sag: number;
  /** 0 a pointed apex / base, 1 blunt. */
  apexShape: number; baseShape: number;
  /** Lobes a side and how deep their sinuses cut (0..0.95). */
  lobes: number; lobeDepth: number;
  /** Teeth: how deep, and how many along the lamina. */
  serration: number; teeth: number;
  /** The ruffle's phase from the blade's base to its tip (rad): 2 pi × leaf.marginRuffleWaves. */
  ruffleRad: number;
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
 * A build's own age is PlantOutput.age.
 *
 * Each organ is a grid of (rows + 1) × cols vertices, row s (0 at the base) and column c
 * (0..cols-1, side to side): vertex s × cols + c; each cell (s, c) two triangles
 * (a, a + 1, b), (a + 1, b + 1, b) with a = s × cols + c, b = a + cols (cells of no area,
 * the blade's ends, may be left out). Material `leaves`, wind and order as MeshStream's.
 *
 * `organs`: organCount × VerdantConstants.ORGAN_STRIDE (44) floats: base [a 0..2, b 3..5];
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
 * tip; and the flower and fruit stalks (material 'reproductive': each a Bézier tube from
 * its flowering on, with its season's timeline and its site's sway). `form` is the core's organ set as bytes (inputs as a + b x, each leaf's random
 * draws, a crown's anchor: the trunk's nodes, and its light field between node times),
 * read only by the same build of the core's module: spider-net's verdant-host/VerdantWasm.js form(bytes) gives
 * its mesh at any age fraction (evaluate(x), a MeshStream), and for leaves on axes or a
 * crown's fronds their Blade/FrondOrganSets with each organ's row at x.
 * docs/parametric-organs.md. */
export interface RecordedOrganSet {
  kind: 'recorded';
  material: 'leaves' | 'reproductive';
  years: number;
  form: Uint8Array;
}

/** Organs whose every vertex moves linearly with the age fraction (a basal rosette's
 * head-forming leaves, rosette.headLeaves01: each vertex the leaf's base plus its size,
 * linear in x, times a fixed offset): `mesh` as at x = 1, and each vertex's `rate` (3 floats); at x a vertex is at
 * position + (x - 1) × rate; the rest of the mesh as it is. A set whose rates are all
 * zero holds what no other kind takes (a palmate crown's leaves, a taproot): still. */
export interface LinearOrganSet {
  kind: 'linear';
  material: 'leaves' | 'reproductive';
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

/** A generated plant: its wood as tubes, its foliage, flowers and fruit as instances and
 * organ sets, and its supports as shapes. */
export interface PlantOutput {
  /** 16 hex digits; the same key means the same output. Covers every parameter the build
   * reads (not `view`, not the season, which only changes what's drawn) and the generator
   * version. Suitable for keying a cache of variants or impostor bakes. */
  key: string;
  /** Stakes, trellis wires, walls and an epiphyte's plank the plant grew on (scene props,
   * not the plant; static), as shapes in the plant frame with linear RGB colours and the
   * `support` material. */
  supports: Supports;
  /** The plant's age (years since it began): what the output shows, and the latest
   * time growth playback reaches. */
  age: number;
  /** Years to maturity (growth.yearsToMaturity). */
  years: number;
  /** The wood as tubes (twig clusters' wood is in their templates). */
  tubes: TubeSet;
  /** Instanced leaves, needles, twig clusters, node sheaths, spines, flowers and fruit, one
   * set per template (and per variant: leaf.variantCount, flower.variantCount,
   * fruit.variantCount). */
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
  /** The spans of the year in which the plant as drawn changes: [from, until] in season
   * units within 0 .. 1, ascending, each more than 1/512 from the next (nearer ones are
   * one span: each leaf falls at its own moment, and a crown's fall is the span of them;
   * from = until: a single moment). Between spans the plant at its age looks the same at every season, so a
   * viewer that keeps pictures of it (cards, impostors) need make them again only when
   * the season has moved through a span. They hold every ramp a timeline gives (of the
   * instances there at the age, of cluster foliage, of organ sets: organs growing and
   * going, fruit growing, ripening and falling, and with the fruit the crop's weight) and
   * the leaves' colour ramps (seasonKeys) where some leaf's colour keys differ. */
  seasonChanges: [number, number][];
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
  /** Each material's surface, by the names template parts and organ sets use. */
  materials: { wood: Material; leaves: Material; reproductive: Material; support: Material };
  /** How the plant fares where it grows. */
  site: SiteVigor;
  /** The box round the plant at its age (plant frame, m): its supports, tubes
   * (each point and its radius), every instance there at the age (its template's box
   * placed), its organs (loose round them: each within its reach of its base); each
   * where it stands and where the full crop moves it. Not the wind's sway: an engine adds
   * its own margin. What an impostor's views are framed to (docs/impostors.md). */
  bounds: Bounds;
  stats: PlantStats;
}

/** How a plant comes out. An unknown option or a value of the wrong kind answers `error`.
 * Each changes PlantOutput.key, so a cache keyed by it keeps them apart. */
export interface GenerateOptions {
  /** Send progress messages. Default true. */
  progress?: boolean;
  /** Growth playback. false: only what the plant shows at its age. Instances gone by
   * then are left out with their streams, InstanceSet.life and anchorTube are absent, a
   * set left empty is dropped, and templates only it used aren't sent. The tubes come
   * without their growth stream (TubeSet.growth), and so without those shed by then
   * (shed branches, self-pruned twigs) and their points, the rest keeping their order.
   * Default true. */
  playback?: boolean;
}

/** PlantOutput.supports. A capsule is the points within `radius` of the segment start..end
 * (a post, beam or wire); a box is centre ± the sum of its three half axes (each its own
 * direction and half length: a wall, a plank). */
export interface Supports {
  capsules: { start: [number, number, number]; end: [number, number, number]; radius: number; color: [number, number, number] }[];
  boxes: { center: [number, number, number]; halfAxes: [[number, number, number], [number, number, number], [number, number, number]]; color: [number, number, number] }[];
}

/**
 * A plant's vigor on its site (environment.warmestMonthMeanC and the values beside it, against
 * the species' `ecology`) and in its rooting medium (docs/site.md, docs/root-media.md). A world
 * placing plants asks this of each candidate species at a spot, without growing any.
 */
export interface SiteVigor {
  /** 0 (cannot live there) .. 1 (thrives): the least of its vigor in the medium and under each site factor. */
  vigor: number;
  /** What sets the vigor; null at vigor 1. */
  limitedBy: 'RootMedium' | 'CoolSummer' | 'HotSummer' | 'Frost' | 'MildWinter' | 'Drought' | 'Waterlogging' | 'ThinSoil' | 'PoorSoil' | 'AcidSoil' | 'LimySoil' | null;
  /** The plant generated is a dead seedling: nothing of this species stands here. */
  dead: boolean;
}

/** Page → worker. `id`s are chosen by the sender and echoed in replies. */
export type ToWorker =
  /** Ask for the engine and its defaults. */
  | { type: 'describe'; id: number }
  /** Ask for a plant's vigor on its site, without growing it (answered `sited`, or `error`). */
  | { type: 'site'; id: number; params: ParamsPatch }
  /** Build a plant. One build at a time; only the newest request waits, and a replaced
   * one is answered `cancelled`. params need only differ from Described.defaults. */
  | { type: 'generate'; id: number; params: ParamsPatch; options?: GenerateOptions }
  /** Drop a waiting request (answered `cancelled`). A build already running can't be
   * interrupted (the engine doesn't yield mid-build): to abandon one, terminate the worker. */
  | { type: 'cancel'; id: number }
  /** The receiver dropped these templates: send them again if a later plant uses them. */
  | { type: 'forget'; ids: TemplateId[] }
  /** Pools a previous worker sent (`clusterPool`), so a replacement doesn't regrow their
   * reference trees. */
  | { type: 'clusterPools'; pools: { key: string; pool: unknown }[] };

export interface Described {
  apiVersion: ApiVersion;
  /** "VerdantWasm" (the C++ core as WebAssembly). */
  engine: string;
  defaults: PlantParams;
}

/** Worker → page. */
export type FromWorker =
  /** Sent once when the worker has loaded. */
  | { type: 'ready'; apiVersion: ApiVersion; engine: string }
  | ({ type: 'described'; id: number } & Described)
  | { type: 'sited'; id: number; site: SiteVigor }
  /** Building: `pass` names the stage; fraction 0..1 of the expected work. */
  | { type: 'progress'; id: number; pass: string; fraction: number }
  /** The plant and the templates this worker hasn't sent before (a new worker resends
   * all); typed arrays are transferred, not copied. */
  | { type: 'result'; id: number; plant: PlantOutput; templates: Template[] }
  | { type: 'cancelled'; id: number }
  | { type: 'error'; id: number; message: string }
  /** An opaque twig-cluster pool (habit.clusterMaxSizeRatio), sent mid-build before the
   * result. Keep the last few for a replacement worker (`clusterPools`). A pool serves
   * every seed and season with the same other settings, and ages within one step. */
  | { type: 'clusterPool'; key: string; pool: unknown };
