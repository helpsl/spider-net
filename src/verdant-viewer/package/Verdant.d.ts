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

import type { BladeOrganSet, Crown, MeshStream, PlantCacheKey, PlantMaterials, PlantResult, SiteVigor, TemplateId } from './PlantOutput';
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
 * where it is.
 * wood.deadBranchYearsPerCm: shoots the shade killed stand on as dead wood, bare tubes in
 * tintColors[0] (dead bark) that stop thickening at their death and fall years later.
 * wood.fluteCount, fluteDepthRatio, fluteTwistDeg, lumpDepthRatio, lumpLengthRatio,
 * limbLobeRatio, limbLobeLengthRatio, oldWoodOnsetRadiusM, oldWoodFullRadiusM: old wood's
 * irregular cross-section, fluted, twisted, lumpy and lobed under its limbs, growing in with
 * the stem's radius, on tubes profiled for it (TubeCrossSection.fluteCount, fluteDepth,
 * fluteTwist, lumpDepth, lumpLength, lobeMax, oldWoodRadius); a tube point's bytes 12..15 (were
 * 0) hold its two lobes.
 * wood.stemCornerCount, stemCornerRounding01 and stemCornerRoundRadiusM, orders[].stemCornerCount:
 * angled stems, a rounded regular polygon in section, an order's own, rounding off as they
 * thicken; a tube record's byte 12 (was 0) its corners (TubeCrossSection.cornerRounding,
 * cornerRoundRadius). TubeGrowth point byte 15 (was 0): when the point's lobes begin;
 * TubeGrowth.shedLobes: the lobes of limbs shed by the age, while they lived and until grown
 * over. A flute's floor dims the sky its AO sees by its own depth and width (was its colour by 0.6).
 * orders[].juvenileNodeCount and juvenilePhyllotaxis: an axis's first nodes juvenile
 * (heteroblasty), their phyllotaxis their own; leaf.juvenileSizeRatio, juvenileLaminaAspect,
 * juvenilePetioleLengthRatio, juvenileLaminaBaseRoundness01 and juvenileAlbedo: those nodes'
 * leaves (their own templates).
 * orders[].whorlCount: range 2 .. 40 (was 8): a horsetail's or a Casuarina's crowded whorls.
 * orders[].needles.onShortShoots: a spur (shortShoots) bears a tuft of needles, one instance
 * of its own Needle template (a larch's, a cedar's).
 * orders[].needles.scaleBranchletsPerM, scaleBranchletLengthM and scaleBranchletAngleDeg: a
 * scale-leaved shoot's template carries its ultimate branchlets, cords off it (flat strips at
 * its third level on).
 * material.leafSori, leafSoriSizeRatio, leafSoriFrom01, leafSoriTo01: a fern's sori, dots or
 * lines on the secondary veins, raised in the leaves' normal map and dark in its A.
 * TubeSet's joints: a tube's surface grows out of its parent's by the vertex, not the ring (the
 * fillet by how its side faces the parent, so an even fork meets in one union and is no longer
 * held to 0.9 of its parent's width), seated on the parent's surface as its cross-section has
 * it (a fluted, lobed, polygonal or ribbed parent's, not its radius), and takes the parent's
 * bark (colour, AO and the pattern placed in the parent's space) over its collar. wood.branchBarkRidge01 and
 * branchCollarWrinkles01: the branch bark ridge in the crotch and the folds ringing a collar
 * (TubeSet.barkRidge, collarWrinkles).
 * wood.barkFurrowTwistDeg, barkRidgeInterlace01, barkRidgeBreak01, barkFurrowToRidgeRatio,
 * barkRidgeFlat01, barkPlateAspectRatio, barkCrackDepth01, barkLenticelLengthRatio,
 * barkLenticelSpacingRatio, barkPeelCurl01, barkPeelShare01, barkIrregularity01: the bark
 * pattern's shape, passed as BarkExtras.shape (BarkShape). BarkExtras.texture's maps are made
 * for the plant from its pattern and shape, not one set per pattern (the same layout and
 * meaning; at the shape's defaults, the pattern's maps as they were).
 * fruit.radiusM: range 0.0003 .. 0.32 (was 0.002), a fruit no longer at least 2 mm across.
 * flower.capitulumFruitCount, capitulumFruitSpreadDeg, capitulumFruitSink01: a capitulum's
 * achenes on its receptacle (a seed clock, a ripening sunflower); fruit.beakLengthM,
 * pappusLengthM, pappusSpreadDeg, pappusAlbedo: a fruit's beak and its parasol of bristles.
 * inflorescence.flowersPerWhorl: a raceme's flowers in whorls; unitArcDeg below 360 now makes a
 * raceme secund, its flowers to the side it nods to.
 * inflorescence.spatheCount, spatheLengthM, spatheWidthRatio, spatheSpreadDeg, spatheAlbedo,
 * spatheTipAlbedo: spathes and showy bracts with a size, lean and colour of their own.
 * inflorescence.peduncleBendDeg: a peduncle turning its head off the stalk's line.
 * inflorescence.umbelRayLengthM, umbelRaySpreadDeg, umbelletRayLengthM: an umbel's rays spread
 * over a cap, and a compound umbel's secondary rays drawn; unitsPerTier: range 1 .. 200 (was
 * 20), flowersPerCluster 1 .. 60 (was 40).
 * fruit.valveCount, valveOpenDeg, seedCount, seedRadiusM, seedAlbedo: a dehiscent fruit split
 * into valves when ripe, with its seeds bared (two instance sets per fruit, closed then open:
 * see InstanceSet.timeline).
 * staminate.stalkLengthM: a bare stalk under each catkin, pollen cone or strobilus.
 * inflorescence.rachisRadiusM: a rachis's own radius; tierCount: range 1 .. 48 (was 16).
 * inflorescence.acropetalYears: a raceme's flowers opening in order from its base up, its middle
 * at bloomTimeYears. inflorescence.scapeHeightRatio: range 0 .. 5 (was 0.1), and a water
 * rosette's scape follows it (0: the flower floats). flower.petalTipTeeth, petalToothDepth01:
 * notched, toothed and fringed petal tips. fruit.shortWingCount, shortWingRatio01: short wings
 * beside the long. inflorescence.cauliflorousMaxOrder: cauliflory on branches (ramiflory).
 * staminate.lengthM: range 0.004 .. 0.8 (was 0.3), radiusM 0.0008 .. 0.2 (was 0.02): a cycad's
 * cone; an apical rosette's crown (a cycad's, a palm's) now bears catkins and cones too.
 * InflorescenceLayout.Cyme, CymeForm, inflorescence.cymeForm, cymeFlowerCount: dichasial and
 * scorpioid cymes. flower.hoodBractRatio: a hooded bract over each flower. acropetalYears also
 * opens a flowering spike's flowers from its base up, and a cyme's from its first.
 * staminate.tipLeanDeg: how far a terminal catkin leans off its shoot's line.
 * inflorescence.cauliflorousClusterCount: cauliflorous flowers in fascicles.
 * inflorescence.cauliflorousNodeShare01: how many of the old wood's nodes flower.
 * inflorescence.axillaryLeafNodes: axillary flowers in leaf axils, not only at branches.
 * inflorescence.spikeFlowerCount: a flowering spike's flowers (was at most 60).
 * flower.calyxAlbedo: range 0.01 .. 0.85, any hue (was green, 0.01 .. 0.2).
 * fruit.blush01, blushAlbedo, blushStreaks01, stripeCount, stripeContrast01,
 * lenticelSpacingM, lenticelRadiusRatio, lenticelAlbedo, oilGlandSpacingM, russet01,
 * russetAlbedo, nettingSpacingM, nettingAlbedo: a fruit's skin pattern (PlantMaterials.fruitSkin,
 * FruitSkin: a blush toward the light as it ripens, its pattern and relief maps).
 * flower.petalVeinCount, petalVeinReach01, petalVeinAlbedo, petalEyeReach01, petalEyeAlbedo,
 * petalSpotCount, petalSpotReach01, petalSpotAlbedo, petalEdgeTranslucency01: the petals'
 * pattern (PlantMaterials.petals, PetalPattern). On a plant with either, a flower or fruit
 * template's patterned surfaces are parts of their own (PartMaterial fruitSkin, petals), each
 * with its glTF material (FruitSkin.material, PetalPattern.material: MaterialName fruitSkin,
 * petals; PbrMetallicRoughness.baseColorTexture, metallicRoughnessTexture,
 * Clearcoat.clearcoatTexture), its base colour the surface's own albedo drawn on
 * FruitSkin.skinColor or PetalPattern.baseColor and tipColor, the skin's with its blush.
 * HostOptions.leafCards: leaf and twig-cluster templates' coarse levels as cards whose outline
 * is a mask (TemplatePart.cards: LeafCards), drawn with PlantMaterials.leafCards (AlphaMode
 * MASK, Material.alphaCutoff); the mask's RGB the leaves' normal map, and a twig cluster's
 * cards in up to four groups by when their leaves fall, never more triangles than the level
 * they stand in for.
 * Scale branchlets no longer add to the shoot's leaf area: the pipe model and the crown's
 * growth are as without them (juniper, whose preset is now common juniper's needles).
 * material.leafSoriAlbedo, Material.underside (LeafUnderside: its own image and soriColor): the
 * sori are the underside's only; the leaves' normalTexture has none.
 * inflorescence.spurFlowerShare01: flower clusters, and their fruit, at the tips of short shoots
 * (fruiting spurs) on wood a year old or more.
 * orders[].leaf.laminaFalcateRatio and BladeShape.falcate: a sickle-shaped blade, its midrib
 * swept to one side in the blade's plane (falcate × length × u²).
 * orders[].climbing.alongWires01: shoots trained along a trellis's wires or a pergola's beams,
 * turned up at a wire's end and back along the top one, not up the posts.
 * leaf.marginLobeSweepDeg: a simple blade's lobes leaning toward its apex or its base
 * (runcinate); such a blade is a recorded organ set, not a BladeOrganSet.
 * leaf.basalLobeLengthRatio, basalLobeAngleDeg and basalLobeWidthRatio: a blade's two basal
 * lobes (cordate, sagittate, hastate), each a blade of its own beside the petiole's top; such
 * a blade is a recorded organ set.
 * leaf.lobing Palmate on a peltate blade: a pad lobed round its rim, veins to the lobes' tips.
 * A peltate leaf on a stem (leaf.petioleInsertion01 > 0.32 off the ground) is drawn; it was left out.
 * leaf.laminaRollDeg: a blade turned edge-on about its midrib (equitant); such a blade is a
 * recorded organ set.
 * flower.outerWhorlAngleDeg, innerWhorlAngleDeg, innerWhorlLengthRatio, innerWhorlWidthRatio,
 * innerWhorlApexRoundness01 and innerWhorlAlbedo: a perianth's outer and inner whorls apart
 * (an iris's falls and standards).
 * leaf.laminaApexNotch01: a notched (emarginate, obcordate) blade tip. leaf.laminaBaseOblique01:
 * a lopsided blade base. leaf.laminaKeel01: a thick lamina's underside keeled, its section
 * three-angled. Such blades are recorded organ sets.
 * armature.stipularSpineHookDeg, secondSpineLengthRatio and secondSpineHookDeg: a node's stipular
 * spines unequal (one straight, one short and hooked) or single; a hooked spine's template a
 * curved cone.
 * leaf.fanNotch01: a fan leaf's web cut back between its middle two segments (two-lobed).
 * LeafVenation Dichotomous: veins forking in two from the base, no midrib.
 * A rosette's palmate compound leaves (leaf.complexity Palmate: wood sorrel) are drawn, as
 * recorded organ sets; they were left out. leaf.laminaApexNotch01's sinus narrower.
 * leaf.submergedLeafShare01, submergedSizeRatio, submergedLaminaAspect, submergedSegmentPairs,
 * submergedBuoyancy and submergedAlbedo: leaves formed under water in their submerged form
 * (heterophylly), a ribbon or cut into thread-like segments; a rosette's are recorded organ sets.
 * leaf.marginSerration01 and marginToothCount on a peltate pad: its rim toothed (each lobe's).
 * A dichotomously veined fan (LeafVenation Dichotomous) textured across its web, its veins
 * running on from the segments'.
 * Knots and burls in growth playback: a knot comes when its branch is shed and shrinks as the
 * stem grows over it, then leaves a low bulge of bark (its own set); a burl grows with its
 * stem; each a run of instances seated on the stem as it thickens (instance sets' life).
 * wood.branchScarSizeRatio, branchScarWidthRatio, branchScarChevronRatio,
 * branchScarChevronDroopDeg and branchScarAlbedo: the eye-shaped scar a shed branch leaves in
 * the bark and the chevron over it, as wood instance sets.
 * wood.mossCover01, mossAlbedo, mossUpward01, mossShade01, lichenCover01, lichenAlbedo,
 * lichenUpward01, lichenShade01: moss and lichen over the bark, BarkExtras.moss and lichen
 * (BarkEpiphyte), favouring the upper and the shaded side (extras.bark is then written for a
 * Smooth pattern too).
 * wood.mossFurrowToRidgeRatio, mossHalfHeightM, mossPatchiness01, lichenFurrowToRidgeRatio,
 * lichenHalfHeightM, lichenPatchiness01: BarkEpiphyte.furrowToRidgeRatio, halfHeightM and
 * patchiness01: moss and lichen kept to the furrows or the ridges, thinning up the stem, and
 * in patches or one film; the defaults as before.
 * flower.antherAlbedo and filamentAlbedo: the stamens' anthers and filaments in colours of
 * their own.
 * wood.budLengthM, budWidthRatio, budAngleDeg, budAlbedo, leafScarRatio, leafScarAlbedo:
 * winter buds in the leaf axils and at the shoot tips, and leaf scars under them: two more
 * wood templates and their instance sets.
 * material.leafHairLengthM, reproductivePubescence01, reproductiveHairLengthM,
 * reproductiveHairAlbedo: hairs on leaves, fruit and flowers for a viewer to draw close up
 * (Material.hairs), and a sheen in their colour on fruit and flowers.
 * wood.barkOuterAlbedo (BarkExtras.outer, OuterBark): the outer bark's own colour where the
 * pattern is drawn, thinner stems keeping barkAlbedo. wood.barkCrackSpacingRatio
 * (BarkShape.crackSpacingRatio): a Furrowed ridge's cross-cracks at a set spacing.
 * wood.disusedPipesAgeExponent: a stem's disused pipes gathering in its old wood, so its bole
 * tapers toward the top.
 * leaf.rachillaRadiusRatio and FrondShape.rachillaRadius: a twice-pinnate leaf's pinnae on
 * rachillae, tubes from the rachis out to their last pinnules (a FrondOrganSet's vertices
 * after the rachis tube).
 * leaf.capillaryForkCount, capillaryForkAngleDeg and submergedForkCount: a blade dissected by
 * repeated forking into thread-like segments (capillary leaves), a recorded organ.
 * leaf.floatingFormShare01, floatingFormSizeRatio and floatingFormLaminaAspect: a rosette's
 * floating leaves in water, plain blades flat on the surface on petioles run up to it, between
 * its submerged and aerial leaves; recorded organ sets.
 * wood.barkSecondaryAlbedo's default is [0.069, 0.051, 0.051] (was [0.027, 0.02, 0.02], below the
 * range measured for bark): the furrows of a patterned bark that sets no colour of its own lighter.
 * Every textured surface described in botanical terms, so a host may make its own images in
 * place of Verdant's (HostOptions.bakeSurfaceImages, true by default: false leaves out
 * PlantMaterials.images and every index into them, the descriptions the same). BarkExtras.color,
 * deadColor, furrowDepthM, patternFromRadiusRatio, patternFullRadiusRatio and seed;
 * BarkShape.measures (BarkMeasures: each pattern's own sizes, depths and spreads); OldBark.shape
 * and its band (bandFromRatio, bandToRatio, bandRaggedRatio, bandRaggedSizeRatio); YoungBark's
 * band; BarkEpiphyte.detailM. BarkShape's controls clamped as the maps read them. Material.venation
 * (LeafVenation: the veins' parameters, measures and meanLightPassed01) on the leaves;
 * Material.underside on every leaves material (abaxialColor, roughness01, sori, soriSizeRatio,
 * soriFrom01, soriTo01, soriRiseRatio, soriShade01; its texture optional). FruitSkin's outline
 * (skinLengthM, arcM, girthM), its pattern's parameters and measures, corkRoughness01 and seed.
 * PetalPattern's veins, eye, spots and margin, widthRatio and seed; its texture optional.
 * wood.barkSeed: each plant its own bark (0, the default: the pattern's own layout).
 * wood.oldBarkFurrowTwistDeg .. oldBarkIrregularity01: the old bark's own shape (null, the
 * default: the bark's).
 * 40: environment.deadForYears and dryness01: a plant grown to its age and season, then dead
 * and drying where it stands (0, the default: alive). Its leaves brown, shrink across, fold,
 * curl and in time break off (litter where growth.leafLitterYears is set, left out at 0 g); its
 * green stems take wood.deadBarkAlbedo and thin; its petals fall; its fruit falls or shrinks to
 * its dry mass (fruit.waterContent01) and darkens. Every plant's key changes with the new
 * parameters.
 * rosette.startAngleDeg and individuality01: a rosette's first leaf's azimuth, and how far
 * the seed moves its leaf count, size and pitch plant to plant (0, the default: as before).
 * environment.lights (Light: kind None, Distant or Point; path Fixed, Sun or Keyframes;
 * strength, azimuthDeg, elevationDeg, positionM, keyframes) in place of
 * environment.lightAzimuthDeg and lightElevationDeg (now lights[0].azimuthDeg and elevationDeg;
 * the default, one Distant Fixed light, is the old light), and environment.latitudeDeg for the
 * Sun path. PlantOutput.lightDir and FruitSkin.blushToward are toward the lights' mean from the
 * plant's base. rosette.lightTurn01: a basal rosette's axis turned toward the light.
 * tropism.setOutTowardLight01: below 0.3 g a main stem sets out from the seed toward the light
 * (0, the default: upright). Parameters may be fixed arrays (T[N]): a vector of numbers
 * (positionM) or up to N of a struct (lights), with a default list.
 * PlantKey(params, playback) and PlantCacheKey: a plant's key without growing it, with the
 * package's, the interface's and the generator's versions; PlantOutput.key holds the
 * interface's version (every plant's key changes). environment.medium (shape, substrate,
 * radiusM, depthM, albedo, moisture01) and PlantOutput.medium (GrowingMedium, MediumShape,
 * Substrate): the growing medium's surface at the soil line, a disc or a block (a plug, a root
 * ball, a pot's fill) the roots end in, described by its substrate's measured albedo, wetting,
 * grain and roughness; absent by default, the output otherwise as before but for the key and
 * the recorded organ sets' forms, which hold every parameter.
 * SupportKind.Given: the caller's own supports and obstacles, environment.support.capsules
 * and boxes (GivenCapsule, GivenBox: PlantOutput's SupportCapsule and SupportBox without
 * colour), in the plant's frame, climbed and kept out of, and not drawn (PlantOutput.supports
 * leaves them out). environment.support.reachM: how far an axis held by any support may grow
 * from it (null: 0.3 m for Given, no limit for the built-in kinds). Parameters may also be
 * lists (T[]) of a struct of numbers (docs/definitions.md), given whole, packed after the
 * orders.
 * growth.twigExtensionYears: the years a fine lateral twig goes on lengthening from its bud, so
 * lit twigs keep making leafy shoot after the crown's growth front slows (1, the default: as
 * before, grown in its first year).
 * A twig cluster's fallen leaves are litter of their own leaf's template, each sibling its
 * share, not all of the commonest; AdoptPool refuses pools baked before (another layout).
 * HostOptions.litterMapTexelM and PlantOutput.litterMap (LitterMap, LitterLayer): the litter
 * as a map on the floor round the plant's foot, per texel its coverage at whole years back to
 * the earliest fall, albedo, occlusion and fall season, leaves and fruit apart (0, the
 * default: no map). No leaf litter at 0 g, where nothing lands (as fallen fruit).
 * 41: environment.lights holds up to 8 lights (Light[8]), each with up to 8 keyframes
 * (LightKeyframe[8]); the default, one Distant Fixed light, is as before. A light on the Sun
 * path is read toward six directions its hours are gathered into, not each hour's: as fast as
 * about six fixed lights, its plants a little changed. Every plant's key changes.
 * 42: a tube leaving its parent's last point (a fork's shoots) carries on its parent's bark:
 * its frame normals turned to run on from the parent's there, and its bark's place along it
 * starting at the parent's (TubeSet), so the pattern has no seam across a fork. Plants with such
 * tubes change in their tube points' normals only. A twig cluster's wood takes the young bark
 * (Material.extras.bark.young) below its toRadiusM, as hosts draw the tubes as thin: plants
 * with wood.youngBarkToRadiusM and twig clusters change in those templates' colours.
 * growth.foliageRenewalYears: the years past foliageSeasons a lateral axis keeps foliage at
 * its nodes, renewed from its buds as its needles fall (0, the default: as before, bare once
 * its needles fall). Every plant's key changes.
 * Roots start at or below the soil and stay under it; flowers, fruit and their stalks are
 * kept above the ground (turned up, or lifted, just enough). Plants whose roots rose or organs
 * sank change in their keys, and in their stalks' forms where those are recorded.
 * 43: supports, obstacles and bounds as primitives with roles. environment.support.primitives
 * and halfSpaces (Primitive: a box swept by a ball, so a box, capsule or ball; HalfSpace)
 * replace support.capsules, support.boxes and SupportKind.Given: the caller's supports, climbed,
 * held and kept out of, with any kind. environment.obstacles (kept out of, not climbed) and
 * environment.bounds (kept inside, several intersecting: every axis, leaf, flower, fruit and
 * organ above the ground; shoots turned or stopped, instances grown smaller to fit, organs
 * shorter, organ meshes pressed in) take the same shapes. The built-in kinds are made of the
 * same shapes, so plants on a pillar (a capsule as drawn, 4.5 m) or a mesh (its upright wires
 * posts) change, and every support, built-in or the caller's, is kept out of (the pod kept
 * inside), so the plants on any support kind change. support.reachM null: 0.3 m with the caller's supports, else no limit.
 * axesThinnedEvenly: the first order of axes that would pass maxAxes thinned at random,
 * evenly over the whole plant, to what fits (false, the default: grown in their parents' order
 * until the cap, as before). Every plant's key changes with the new parameter.
 * HostOptions.outlineToleranceM: the greatest distance (m) a leaf or fruit template's finest
 * level may lie from its shape, for a host that draws organs up close. > 0 places a blade's rows
 * where its outline and arch curve, judged at the template's longest instance, and gives a fruit
 * the rings and sides (half the tolerance each) and its calyx the stacks and slices that keep
 * within it at its full size, the calyx then turned to the fruit's axis; 0, the default, keeps
 * the finest level as before. The coarser levels, the instances and the rest of the plant are
 * as at 0. Every plant's key changes.
 * rosette.rhizomeLengthM, rhizomeRadiusM, rhizomeLeanDeg and rhizomeLeafSpan01: a basal
 * rosette's rhizome, a stem tube (both ends rounded) from just under the soil line, erect to
 * creeping, its leaf bases set into it (0, the default: none, the leaves on the ground as before).
 * leaf.rachisTipRatio and FrondShape.rachisTip: the rachis's radius at a frond's tip, of its own
 * where the blade begins (0.35, the default, as before; 0 closes it). The fern's fronds rise from
 * a rhizome and their rachises thin to their tips.
 * A stem whose foot stands above the soil line (a creeping stem held off the ground) has its
 * start rounded (TubeSet's caps), so its open end no longer shows: clubmoss, dwarf willow,
 * iceplant, melon, pumpkin, sweet potato and watermelon change in those tubes' caps.
 * Leaves, needle sets, catkins and twig clusters stay above the ground, as flowers and
 * fruit do: one that would reach under it is turned up about its base toward plumb, and lifted
 * if that is not enough, to 4 mm over it (a leaf whose base is on or under the ground is
 * left as it is); a cluster is also held there as its limb sags under the crop. A twig cluster's
 * template is baked from its base where the reference tree's crops left it, so a drooping limb's
 * sag is not applied twice. Plants with such leaves or clusters change in their instances.
 * With organsAsMesh, PlantOutput.organMesh holds every organ set's organs: the flower and fruit
 * stalks, taproots and other storage organs too (organMeshReproductiveFirstIndex: where its
 * triangles of material reproductive begin), the stolons, and the leaves on axes and tendrils
 * as their organ sets bend them under the crop. A flower or fruit stalk on a site or a node bends
 * under the crop with its flower or fruit (it stood still while they moved): plants with crop
 * motion and such stalks change in their stalk forms.
 * InstanceSet.loadTurn and loadTurnMax: each flower's and fruit's turn under the full crop,
 * with loadOffset its loaded frame (PlantOutput.cropLoad says how a host applies the sag).
 * A part on a site (a flower or fruit, its stalk, an organ) moves as its site's wood does,
 * turn and all, not only by the site's move: plants with crop motion change in their
 * instances' places and their stalk forms.
 * A fork's one shoot (forkShootCount 1) carries the axis on: it leaves in line with its parent,
 * turning to its fork's direction as it grows, as thick as its parent ends (junctionCap01 does
 * not cap it), so a sympodial stem has no step at each unit. Plants with such forks change.
 * 44: a blade's first coarse level (HostOptions.bladeLod 1, and leaf templates' lods[1]) keeps
 * a lobed margin its 16 even rows can't hold (more than 6 rows a lobe, 12 swept): a row at each
 * sinus and each crest past the petiole, each its own width without teeth, the lamina widened
 * by its area over that of the straight margins between the rows, so it keeps every lobe and
 * its area (the fern's leaflets their 12 lobes a side). Plants with such lobed leaves change in
 * those templates' levels. Levels 2 to 5 keep the blade's area too: the inner rows (past the
 * petiole) of a blade that is not tubular widened, with no more triangles, so the lamina between
 * straight margins holds its outline's area (a fern at level 4 lost 22%, a palm 25%); the leaf
 * templates' coarse levels change with them. PlantOutput.bladeFeatureDroppedM: the largest feature of a blade's
 * outline the blades built at bladeLod leave out (m; 0 at level 0), for a host that keeps a
 * finer level while it is over a pixel. Every plant's key changes.
 * 45: in a growing space (environment.bounds) a built-in support (environment.support.kind)
 * ends inside it, its radius or thickness included, and the plant climbs it so: its posts no
 * taller than the room above them, each post, wire, beam and wall cut to its stretch inside,
 * a pod shrunk, a part with none inside left out (a 2.2 m stake in a 0.44 m box stood 1.77 m
 * out of its top); the caller's shapes stay as given. A stem kept inside the bounds keeps its
 * width inside them as it thickens after growing (its nodes moved in: a sweet potato's stems
 * passed a box by 5.5 mm, its leaves on them by 2.2 mm). fruit.pedicelAbscissionAt01: where
 * along its stalk a flower that sets no fruit (fruit.setFraction01 < 1) falls; the stalk past
 * it falls with the flower, as it would wilt, and the stub before it stays with a closed end
 * (StalkShape's stretch and closed end, in the recorded stalk sets' forms). Its default 0:
 * unset flowers' stalks now fall with them, whole (they stayed bare to the season's end), so
 * plants with fruit.setFraction01 below 1 change in their stalk sets; an axis that bears others
 * and ends under an unset flower (a panicle's rachis) keeps its end, closed. Tomato's pedicel
 * is jointed at 0.5.
 * In a growing space a flower or fruit stalk that would reach past it turns
 * about its base to stay inside (length kept), what it bears moved with it, and under the full
 * crop what a shoot carries sags only as far as stays inside (a tomato's stalks on a Trellis
 * passed a box by 85 mm as grown and its fruit by 22 mm under load).
 * An inflorescence's axis is one stalk (RecordedOrganSet, material reproductive): a raceme's,
 * a panicle's, a tiered whorl's or a spike's rachis, and a scorpioid cyme's axis with its
 * peduncle, each one tube through its points with shared rings (each square to the mean
 * direction of the segments either side), one side count along it and its flutter rising along
 * the whole, in place of a tube a step that kinked and gapped at each joint; closed at its tip.
 * A raceme's (with no terminal organ) ends 4 of its radii past its last flower, tapering to a
 * point (an indeterminate raceme's apex), not at 1 past its last flower's 0.94; a cyme's ends,
 * flat, at its youngest flower (each of a cyme's axes ends in a flower), not a step past it. The
 * form bytes change (read only by the same build, as before). A rosette's leaves on a rhizome
 * (rosette.rhizomeLengthM) cover its round tip too, the youngest at its apex, evenly over the tip
 * and rhizomeLeafSpan01 of its side, so the fern's fronds meet in a crown, not round a bare dome.
 * The plants with those inflorescences, and the fern, change.
 * Every plant's key changes.
 * 46: every part of a plant grown in a growing space (environment.bounds) stays inside it, as
 * grown and under the full crop. A row of stems (habit.stemRowLengthM) is laid along the
 * stretch of the row inside the bounds, and each stem's and sucker's foot is set inside, its
 * radius included (a hedgerow's 8 m row left its roots 3.7 m out of a box its stems were moved
 * into). A scape or culm (an agave's 6 m mast, a grass's) is turned or shortened to stay
 * inside, what it bears placed on the kept one; a tendril and a spur are turned about their
 * base, else shortened (a pumpkin's tendrils passed by 186 mm); an organ whose base lies
 * outside (an axis leaf on bark at the bound: a lemon's passed by 72 mm) is moved in before it
 * is shortened, and a sheathed leaf (a banana's) is shortened with its sheath; a twig cluster
 * is grown smaller till its twigs and the sites it bears fit; a stalk whose base has less room
 * than its radius is moved in first, and none is turned into the ground; a flower's or fruit's
 * site off its node is drawn in toward it, and one the ground would lift off its stalk is
 * grown smaller instead; the sag the past crops set in the wood carries what a shoot bears
 * only as far as keeps it inside, all of it by one share, so fruit stays on its stalks (an
 * apple's were 65 of 264 off them, by up to 65 mm). Roots above the ground (aerial, prop and
 * lateral roots) move with the stem they leave and keep inside too, and a jointed stem keeps
 * its nodal rings inside. Without bounds nothing changes; plants grown in bounds change.
 * HostOptions.outlineToleranceM may be a list of up to 4 tolerances, finest first
 * ([0.00025, 0.001, 0]): each leaf or fruit template it shapes gets a full level for each,
 * lods[0] .. lods[n - 1] (a 0 the full level as without the option; one no coarser than the one
 * before null), then its coarse levels, in one build; Template.lodDeviationM says how far each
 * full level lies from the shape (m: a blade's outline and arch from its rows, a fruit body's
 * and calyx's from its rings, sides, stacks and slices), so a host draws the coarsest under
 * about a pixel. lodRows has a 0 for each full level; a "hull" template's coarse levels start at
 * lods[n]. A single number, or 0, is as before (lodDeviationM then given for a tolerance > 0); a
 * template the tolerance doesn't shape (a flower) keeps one full level, drawn to the first.
 * A lobed blade's second coarse level (HostOptions.bladeLod 2, and leaf templates' lods[2]) keeps
 * its margin's lobes as the first does: a row at each sinus and each crest (with 8 rows' share),
 * the margins alone (two columns), flat across, widened to the blade's area: the fern's leaflets
 * keep their 12 lobes a side at 86,400 triangles (57,240 without them, 160,920 at level 1), and
 * bladeFeatureDroppedM at 2 is level 1's. Plants with lobed leaves (margin lobes, not palmate)
 * change in those templates' second coarse levels. Every plant's key changes.
 * A fruit's persistent calyx lies round the fruit's own axis at every outline tolerance
 * (HostOptions.outlineToleranceM 0 flattened it along the vertical, whichever way the fruit
 * hung, so in a fruit template it stood on edge, a knob beside the fruit). fruit.calyxSepals:
 * the calyx as a star of that many sepals laid over the fruit's shoulder along its body as
 * drawn, each calyxSepalLength01 of the fruit's radius long and calyxSepalWidth01 of that wide,
 * over a small disc of receptacle; 0 (the default) the lens. Tomato (5), persimmon (4),
 * aubergine (5) and strawberry (10, its sepals with the epicalyx) have one. The plants with a
 * persistent calyx change in their fruit templates. A panicle on a scape starts as thick as
 * the scape's top (it started at 7 mm or more whatever the scape: a buttercup's, 1 mm, stepped
 * out sevenfold, a grass's panicle too), and a panicle's branch is no thicker than 0.8 of the
 * rachis where it leaves it; the plants with such panicles change in their stalk sets.
 * Leaves don't cut through each other: after the foliage is placed, a live leaf instance
 * that cuts through an older one (by more than 0.5 mm) is turned about its base, about the
 * axis that lifts it off the other or its own width, normal or length axis, in steps of 12
 * degrees till it clears it (at most 36; the older one turns too where that is not enough), its
 * brightness taken again for its new lie (a tomato's 4 pairs of crossing leaves, 89 mm of
 * crossing in all, now none; a rose's 1367 pairs, 26 m, now 114, 0.32 m). Leaves drawn as one
 * mesh (a rosette's, a frond's pinnae, organsAsMesh) are not turned, nor the leaves of a plant
 * of more than 20,000 (a dense crown's: most cross, and the pass's cost grows with them). A scape
 * (inflorescence.scapeCount) and the axis it carries (a raceme's, panicle's or tiered whorl's
 * rachis, a scorpioid cyme's axis) are one stalk: the scape's curve, then the axis from its
 * top going on along it (bending away over its first 4 steps, not at once: the joint turned 3 to
 * 15 degrees, now 3 to 9, as its other rings), the rings shared at the joint and the radius
 * carried on, with the scape's sway
 * anchor, its culm leaves, and the site's timeline (its phenology offset included). The plants
 * with leaf instances that crossed, and those with such scapes, change.
 * 47: keeping leaves apart (46) no longer takes minutes where a plant grows crowded, as in a
 * tight growing space: a leaf whose neighbours' triangles about it are more than 16 times its
 * own, or that crosses more of theirs than it has, is left as placed and marks none of them
 * (turning it seldom cleared it); a leaf tries no further turn after 50,000 triangle tests and
 * triangles gathered, and the pass ends after 60,000 a leaf, all told (work, not time, so a
 * plant comes out the same each time). A pear in a 0.59 x 0.88 x 1.25 m box grew in 221 s,
 * 4.3 s without the pass; now 10 s. New HostOptions.leavesApart (true): false leaves every leaf
 * as placed, for a host that grows plants crowded on purpose. The plants whose leaves were
 * turned change a little. */
export declare const API_VERSION: 47;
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
  /** PlantOutput.key of the plant Generate would grow from these parameters (with their host
   * options) and playback, without growing it, and the build's versions: a host may look in its
   * cache before it asks for the plant. */
  plantKey(params: ParamsPatch | string, playback?: boolean): PlantCacheKey;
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
  /** PlantOutput.key of the plant Generate would grow from these parameters (with their host
   * options) and playback, without growing it, and the build's versions: a host may look in its
   * cache before it asks for the plant. */
  plantKey(params: ParamsPatch | string, playback?: boolean): Promise<PlantCacheKey>;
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
  | { type: 'plantKey'; id: number; params: ParamsPatch | string; playback?: boolean }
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
