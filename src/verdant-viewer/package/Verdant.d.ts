// Generated from api/Verdant.vdef by verdant-gen. Do not modify: edit the definition
// and rebuild.
//
// Verdant's interface: the functions a host calls and the events it hears while a plant
// grows. The C library declares them (Verdant.h), the WebAssembly module exports them, and
// the package's JavaScript calls them the same way, in this thread (VerdantModule.mjs) or
// in a worker (VerdantWorker.mjs, through VerdantClient.mjs): each function is a worker
// message of the same name and arguments, each event a message sent while it runs.
//
// Parameters go in as JSON holding what differs from the defaults (PlantParams.d.ts); a
// result comes back as one block (PlantOutput.vdef). Units: parameters carry theirs in
// their names; output is in metres and radians, in the plant's own frame, +Y up.

import type { BladeOrganSet, Crown, MeshStream, PlantMaterials, PlantResult, SiteVigor, TemplateId } from './PlantOutput';
export * from './PlantOutput';

import type { VerdantHostOptions, VerdantPlantParams, VerdantParamsPatch, VerdantPreset } from './PlantParams';
export type * from './PlantParams';
/** Complete parameters (Defaults). */
export type PlantParams = VerdantPlantParams;
/** Only what differs from the defaults (a request; a preset without its view), with any of a
 * host's options beside them. */
export type ParamsPatch = VerdantParamsPatch & Partial<VerdantHostOptions>;
/** An example parameter set. */
export type Preset = VerdantPreset;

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
 * blade.
 * 34: the output is one relocatable block of plain structs (api/PlantOutput.vdef; C:
 * VerdantOutput.h), read by the generated readers (PlantOutput.mjs: readPlantResult and the
 * others), which give its arrays as views of the block: no tape. The core gives template ids
 * (Template.id, InstanceSet.template), the plant key and the playback selection. Fields are
 * their stored types: InstanceSet.swells a boolean, MeshStream's color, wind, order and ao
 * always there, no tangent, no PlantStats.ms, no InstanceStride; FormCrown's groups under
 * Crown.groups. Every template id and plant key changes.
 * The interface is declared once (api/Verdant.vdef): Verdant.h, the module, the worker and
 * its client are generated from it, and each worker message is the function of that name
 * with its arguments. Parameters go in as JSON (no packed parameters, no VerdantParamsFromJson);
 * a template the caller holds is named in knownTemplates and left out (no `forget`); the
 * worker sends the block, and the client reads it (`return`). PlantOutput.stats has no ms.
 * 35: surfaces in physical terms. Every colour parameter is an albedo (the Albedo type: the
 * share of light reflected per linear sRGB primary), named ...Albedo for ...Color (support,
 * armature and staminate: albedo), written [r, g, b] only (sRGB "#rrggbb" is refused), and
 * kept to the range measured for its kind of tissue (a value outside it is refused).
 * material.leafTranslucency01 and leafSubsurfaceColor are leafTransmittanceRatio (× the leaf's
 * albedo) and leafTransmittance; reproductiveTranslucency01 and reproductiveSubsurfaceColor
 * are reproductiveTransmittance. Example plants' albedos lie in those ranges, green tissue at
 * most 0.2 with its red and blue the share of the green a leaf's spectrum gives (@chroma:
 * a green outside those shares is refused; another pigment, a red leaf, is not held to them).
 * A fruit's ripeness is ramp(t1, t2) of its timeline, not ramp(t0, t2): it keeps its unripe
 * colour while it grows, to full size (t1) about when its colour breaks.
 * 36: the wind's sway apart from the tubes. A tube point's bytes 12..14 (sway, flutter, phase)
 * are 0 and TubeSet has no swayMax or phaseRange: PlantOutput.windRig holds each tube's
 * frequency and phase and each point's own turn under a reference wind, and
 * InstanceSet.attachPoint the tube point each instance moves with. An instance's sway byte
 * is its own beyond that point.
 * 37: seeds set in a face. flower.discFloretPitchM: a capitulum's disc florets (achenes) in a
 * golden-angle spiral over the disc, which then has a coarse level, the smooth disc.
 * fruit.distalTruncation01: a fruit cut flat at its far end; faceSeedCount, faceSeedRadiusM
 * and faceSeedSink01: seeds sunk in pits over that face (a lotus's receptacle). fruit.calyxPersists
 * false: no calyx under the fruit. Every triangle is wound counter-clockwise seen from the
 * side its vertex normals face (some leaves and twig clusters' wood were wound the other way).
 * 38: MeshStream.attachPoint: a flower or fruit stalk's vertices move with the tube point it
 * stands on, as instances do, and their sway is their own beyond it. fruit.ripeNodDeg and
 * InstanceSet.ripeNod: fruit that tilts over as it ripens. fruit.sizeAtSet01 and
 * InstanceSet.sizeAtSet: fruit that sets at a share of its size. A flower culm (a scape) has
 * the stalk's timeline: it rises before its bud and stands till its fruit falls.
 * 39: wood.youngBarkToRadiusM and youngBarkAlbedo: young shoots' own bark colour on thin
 * stems, passed as Material.extras.bark.young (extras.bark is then written for a Smooth
 * pattern too). leaf.petioleAlbedo: a leaf stalk's own colour, on petiole tubes and a
 * blade's petiole rows (BladeShape.petioleColor). leaf.bladeBullate01, bullaeAlongCount,
 * bullaeAcrossCount: a blistered blade (BladeShape.bullate, bullaeAlong, bullaeAcross). A
 * blade has up to 192 rows (was 96), so a ruffle past 12 waves is drawn smoother.
 * orders[].minRadiusRatio: a pachycaul stem radius floor over the pipe model.
 * habit.clonalSpreadM and clonalEdgeEmergence01: basal stems as a clonal stand, younger outward.
 * inflorescence.culmLeafCount and culmLeafLengthRatio: sheathed stem leaves on scapes (a
 * Flower-kind instance set whose part takes the leaves material). leaf.pinnaPeak01: where a
 * frond's longest pinnae stand (FrondShape.pinnaExp, the outline's exponent).
 * habit.taprootExposed01: a taproot's shoulder above the soil, its rosette on its top.
 * rosette.crownLeafStagger01: an apical rosette's leaves leave the stem staggered down it.
 * orders[].leaf.deadLeavesKept01: dead leaves kept, hanging, on an axis's bare lower nodes.
 * ClimbingMode.Tendril: a stem held off its support by its own tendrils.
 * material.leafVenation, leafVeinPairs, leafVeinAngleDeg, leafVeinRelief01, leafVeinShade01,
 * leafVeinNet01: the leaves' veins as a texture (PlantMaterials.images), their relief
 * Material.normalTexture and the light they hold back
 * DiffuseTransmission.diffuseTransmissionTexture. A blade's uv v runs along its lamina (0 at
 * its base and on its petiole; was along the whole leaf). maxAxes: range 20 .. 400000 (was
 * 40000), as a grown tree's peak memory no longer scales with every axis it ever held.
 * BarkExtras.texture and OldBark.texture: a bark pattern's maps (BarkTexture: a normal map;
 * occlusion, second colour, brightness and height), tiling round and along a tube; the
 * wood's Material.normalTexture and occlusionTexture (OcclusionTextureInfo) take them.
 * Image.repeat: a tile's wrap. material.leafPigmentSpread01, leafAlbedoSpread01,
 * leafShadePigment01: each leaf's own chlorophyll and brightness, by chance and by its light;
 * InstanceSet.pigmentMax and instance byte 23 (was reserved) carry the pigment.
 * HostOptions.trueNormals: no up-bias baked into twig clusters' and organs' normals.
 * growth.leafLitterYears: fallen leaves lying under the plant, as instance sets
 * (InstanceSet.litter). fruit.groundYears: fallen fruit lying under the plant, as litter sets
 * of the fruit's template that keep a fruit timeline (there from the fall till gone).
 * An output block longer than PART_BYTES comes in parts (VerdantOutputPart), each but the
 * last PART_BYTES long, so a large plant's block needs no one span of the module's memory: the
 * generated module and worker join them; a C host joins them, or reads a block of one part
 * where it is. */
export declare const API_VERSION: 39;
export type ApiVersion = typeof API_VERSION;

/** A pass of the build as it starts: its name, and the fraction of the build done. */
export type ProgressHandler = (pass: string, fraction: number) => void;

/** A twig-cluster pool baked (habit.clusterMaxSizeRatio): give it to AdoptPool in a later
 * library or worker, so it doesn't regrow the pool's reference tree. A pool serves every seed
 * and season with the same other settings, and ages within one step. */
export type ClusterPoolHandler = (key: string, pool: ArrayBuffer) => void;

/** The WebAssembly module, loaded in this thread: each function as Verdant.h declares it. */
export interface VerdantModule {
  /** Grows a plant. playback false leaves out what growth playback alone needs: instances gone
   * by the plant's age (with InstanceSet.life and anchorTube), sets left empty, and the tubes'
   * growth stream with the tubes shed by then. Templates named in knownTemplates are left out
   * of the result (the caller holds them: every plant with the same shape refers to the same
   * id). Each argument changes PlantOutput.key but knownTemplates. */
  generate(params: ParamsPatch | string, playback?: boolean, knownTemplates?: readonly TemplateId[], on?: { progress?: ProgressHandler; clusterPool?: ClusterPoolHandler }): PlantResult;
  /** The plant's materials, without growing it. */
  materials(params: ParamsPatch | string): PlantMaterials;
  /** The plant's vigor on its site, without growing it: what a world placing plants asks of
   * each candidate species at a spot. */
  site(params: ParamsPatch | string): SiteVigor;
  /** Every parameter's default, as JSON. */
  defaults(): PlantParams;
  /** Keeps a twig-cluster pool (ClusterPool) for later builds. False for a pool of another layout. */
  adoptPool(key: string, pool: ArrayBuffer | ArrayBufferView): boolean;
  /** Drops the kept pools. */
  clearPools(): void;
  /** A recorded organ set's form (RecordedOrganSet.form), to evaluate at any age: its
   * handle, or 0 for the bytes of another build. */
  formLoad(form: ArrayBuffer | ArrayBufferView): number;
  formFree(handle: number): void;
  /** Its mesh at ageFraction; absent for no such form. */
  formEvaluate(handle: number, ageFraction: number): MeshStream | null;
  /** If its leaves are on axes the organ shader can draw, their organ set; else absent. */
  formAxis(handle: number): BladeOrganSet | null;
  /** The rows of those leaves living at ageFraction, ORGAN_STRIDE floats each. */
  formAxisPlace(handle: number, ageFraction: number): Float32Array;
  /** If it is a crown of fronds the frond shader can draw, a frond set per group; else absent. */
  formCrown(handle: number): Crown | null;
  /** A group's fronds placed at ageFraction, CROWN_PLACE_STRIDE floats each; absent for no
   * such form or group. */
  formCrownPlace(handle: number, group: number, ageFraction: number): Float32Array | null;
}
/** What load takes: the module's bytes, a compiled module, or a fetch of it. */
export type WasmSource = BufferSource | WebAssembly.Module | Response | PromiseLike<Response>;
/** Loads the module (verdant-core.wasm). */
export declare function load(source: WasmSource): Promise<VerdantModule>;

/** A worker running the module (VerdantWorker.mjs): each function but the module's own
 * (forms) as a call answered later. A call to a @latest function waiting behind another
 * replaces the one waiting before it, which is cancelled. */
export declare class VerdantClient {
  /** The worker (new Worker(new URL('@helpsl/verdant/worker', import.meta.url), { type: 'module' })). */
  constructor(worker: Worker);
  /** Settles once the module has loaded: its API version, or why it did not load. */
  readonly ready: Promise<ApiVersion>;
  /** Grows a plant. playback false leaves out what growth playback alone needs: instances gone
   * by the plant's age (with InstanceSet.life and anchorTube), sets left empty, and the tubes'
   * growth stream with the tubes shed by then. Templates named in knownTemplates are left out
   * of the result (the caller holds them: every plant with the same shape refers to the same
   * id). Each argument changes PlantOutput.key but knownTemplates. */
  generate(params: ParamsPatch | string, playback?: boolean, knownTemplates?: readonly TemplateId[], on?: { progress?: ProgressHandler; clusterPool?: ClusterPoolHandler }): Promise<PlantResult>;
  /** The plant's materials, without growing it. */
  materials(params: ParamsPatch | string): Promise<PlantMaterials>;
  /** The plant's vigor on its site, without growing it: what a world placing plants asks of
   * each candidate species at a spot. */
  site(params: ParamsPatch | string): Promise<SiteVigor>;
  /** Every parameter's default, as JSON. */
  defaults(): Promise<PlantParams>;
  /** Keeps a twig-cluster pool (ClusterPool) for later builds. False for a pool of another layout. */
  adoptPool(key: string, pool: ArrayBuffer | ArrayBufferView): Promise<boolean>;
  /** Drops the kept pools. */
  clearPools(): Promise<void>;
  /** Drops a call still waiting; it rejects with CancelledError. One already running runs on
   * (the module doesn't yield mid-call): to abandon it, terminate the worker. */
  cancel(call: Promise<unknown>): void;
  terminate(): void;
}
/** A call cancelled, or replaced by a newer one. */
export declare class CancelledError extends Error {}

/** Client → worker: a function's name and its arguments, by name. `id`s are the sender's,
 * echoed in the replies. */
export type ToWorker =
  | { type: 'generate'; id: number; params: ParamsPatch | string; playback?: boolean; knownTemplates?: readonly TemplateId[] }
  | { type: 'materials'; id: number; params: ParamsPatch | string }
  | { type: 'site'; id: number; params: ParamsPatch | string }
  | { type: 'defaults'; id: number }
  | { type: 'adoptPool'; id: number; key: string; pool: ArrayBuffer | ArrayBufferView }
  | { type: 'clearPools'; id: number }
  | { type: 'cancel'; id: number };
/** Worker → client. A call is answered `return` (a block's root as its ArrayBuffer, read by
 * PlantOutput.mjs's readers), `error` or `cancelled`; its events come before. */
export type FromWorker =
  | { type: 'ready'; apiVersion: ApiVersion }
  | { type: 'loadFailed'; message: string }
  | { type: 'return'; id: number; value: unknown }
  | { type: 'error'; id: number; message: string }
  | { type: 'cancelled'; id: number }
  | { type: 'progress'; id: number; pass: string; fraction: number }
  | { type: 'clusterPool'; id: number; key: string; pool: ArrayBuffer };
