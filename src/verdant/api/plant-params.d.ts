// Verdant's api/plant-params.d.ts, copied from Verdant f8316e5 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// Verdant's plant parameters: the C API's structs (docs/PLAN.md §4.5), field for field.
// Hand-maintained (it began generated from the prototype's keys). tools/params_check.js
// checks the defaults and every preset against it; src/verdant-params.js maps it to the
// prototype generator's flat keys (the "(Prototype: …)" names below).
//
// Units are in the names: M metres, Deg degrees, Mps2, Mps, Gpa, Years, K; 01 a value in
// 0..1 (Pos01 a position along, Prob01 a probability); Ratio a multiple of the length the
// doc names; Count an integer. No suffix: a signed or unbounded weight.
//
// Auto: null means "derive it" (from other values or the order); the C API uses NaN
// (VERDANT_AUTO) for floats and -1 for counts. Colours are linear RGB, 0..1.

/** Linear RGB, 0..1 each (the page's colour pickers show sRGB "#rrggbb"). */
export type VerdantRgb = [number, number, number];

export type VerdantBranchingHabit = 'Monopodial' | 'Sympodial' | 'Dichotomous';
export type VerdantClimbingMode = 'None' | 'Twining' | 'AdventitiousCling' | 'Tied';
export type VerdantCrossSection = 'Circular' | 'Ribbed' | 'CladodeFlat';
export type VerdantDistichousPlane = 'Random' | 'Horizontal';
export type VerdantFloralSymmetry = 'Actinomorphic' | 'Zygomorphic';
export type VerdantInflorescenceLayout = 'None' | 'Solitary' | 'Raceme' | 'TieredWhorl' | 'Panicle' | 'Umbel' | 'Capitulum' | 'Strobilus';
export type VerdantInflorescencePosition = 'Terminal' | 'Axillary' | 'Cauliflorous';
export type VerdantLeafComplexity = 'Simple' | 'Pinnate' | 'Palmate' | 'Needle' | 'SpineCluster';
export type VerdantMeristemLayout = 'BranchingAxes' | 'BasalRosette' | 'ApicalRosette' | 'CaespitoseTussock';
export type VerdantPericarpAggregation = 'Simple' | 'PackedDrupelets';
export type VerdantPhyllotaxis = 'Spiral' | 'Distichous' | 'Decussate' | 'Whorled';
export type VerdantPipeModel = 'Tips' | 'LeafArea';
export type VerdantSubterraneanOrgan = 'None' | 'Taproot';
export type VerdantSupportKind = 'None' | 'Stake' | 'Trellis' | 'Mesh' | 'Pergola' | 'Pillar' | 'Wall' | 'Pod';
export type VerdantTerminalOrgan = 'None' | 'BractBud' | 'VegetativeCrown';
export type VerdantTriState = 'Auto' | 'No' | 'Yes';

/** A plant's parameters: the C API's VerdantPlantParams, field for field. */
export interface VerdantPlantParams {
  /** Random seed: the same seed and values give the same plant. Default 40921. (Prototype: seed.) */
  seed: number;
  /** Ontogeny Age. Range 0.08 .. 1. Of maturity (yearsToMaturity); 1 = mature. Default 1. (Prototype: ontogenyAge.) */
  age01: number;
  /** Axis orders grown (1 .. 8): orders[0 .. orderCount + 1] are read. Axis orders grown (1..8); orders[0..orderCount-1] are read. Default 3. (Prototype: orders.) */
  orderCount: number;
  /** Max Axes (Safety Cap). Range 20 .. 1200. Safety cap on axes grown. Default 240. (Prototype: maxBranches.) */
  maxAxes: number;
  /** Axis orders: orders[0] complete; orders[k] (k >= 1) only what differs from the order
   * below (null: nothing), inherited by the orders above. A lateral (k >= 1) whose
   * tropism.gravitropism is left unset derives its own from order 0's. */
  orders: [VerdantOrderParams, ...(VerdantOrderPatch | null)[]];
  environment: VerdantEnvironment;
  growth: VerdantGrowth;
  habit: VerdantHabit;
  wood: VerdantWood;
  roots: VerdantRoots;
  rosette: VerdantRosette;
  inflorescence: VerdantInflorescence;
  flower: VerdantFlower;
  fruit: VerdantFruit;
  material: VerdantMaterial;
}

/** Surface values per mesh part, output as glTF 2.0 materials (PlantOutput.materials):
 * roughness is pbrMetallicRoughness.roughnessFactor, translucency and its colour
 * KHR_materials_diffuse_transmission. Wood and supports are closed solids; flowers and
 * fruit are drawn from both sides. */
export interface VerdantMaterial {
  /** Bark Roughness. Range 0 .. 1. 0 mirror .. 1 matte. Default 0.85. (Prototype: woodRoughness.) */
  woodRoughness01: number;
  /** Leaf Roughness. Range 0 .. 1. Waxy leaves about 0.35, hairy 0.8. Default 0.55. (Prototype: leafRoughness.) */
  leafRoughness01: number;
  /** Leaf Translucency. Range 0 .. 1. The share of light through a leaf, diffused (diffuseTransmissionFactor): thin leaves about 0.45, leathery or succulent 0.1 .. 0.2. Default 0.4. (Prototype: leafTranslucency.) */
  leafTranslucency01: number;
  /** Leaves Two-Sided. A sheet seen from both sides (false: closed solids such as needles). Default true. (Prototype: leafTwoSided.) */
  leafTwoSided: boolean;
  /** Leaf Subsurface Tint. The colour of light through a leaf (diffuseTransmissionColorFactor, linear in the output). Default yellow-green. (Prototype: leafSubsurfaceColor.) */
  leafSubsurfaceColor: VerdantRgb;
  /** Flower & Fruit Roughness. Range 0 .. 1. Glossy fruit about 0.25, petals 0.6, cones 0.85. Default 0.5. (Prototype: reproRoughness.) */
  reproductiveRoughness01: number;
  /** Flower & Fruit Translucency. Range 0 .. 1. Petals about 0.4, cones 0. Default 0.3. (Prototype: reproTranslucency.) */
  reproductiveTranslucency01: number;
  /** Flower & Fruit Subsurface Tint. The colour of light through petals and fruit skin (diffuseTransmissionColorFactor). Default pale warm. (Prototype: reproSubsurfaceColor.) */
  reproductiveSubsurfaceColor: VerdantRgb;
  /** Leaf Pubescence. Range 0 .. 1. How densely hairs (trichomes) cover the leaf: a soft silvery sheen at grazing angles (KHR_materials_sheen). Glabrous 0; tomato about 0.45, sunflower (hispid) 0.6, lamb's ear 0.9. Default 0. (Prototype: leafPubescence.) */
  leafPubescence01: number;
  /** Leaf Glaucousness. Range 0 .. 1. A bloom of epicuticular wax crystals: a fine bluish-white sheen (KHR_materials_sheen). Cabbage about 0.75, echeveria 0.6, tulip 0.45. Default 0. (Prototype: leafGlaucousness.) */
  leafGlaucousness01: number;
  /** Leaf Cuticle Gloss. Range 0 .. 1. A smooth, thick cuticle: a clear glossy coat over the leaf's colour (KHR_materials_clearcoat). Ivy, holly about 0.5; matte leaves 0. Default 0. (Prototype: leafCuticleGloss.) */
  leafCuticleGloss01: number;
  /** Fruit Bloom. Range 0 .. 1. The waxy bloom on fruit (grapes, plums, blueberries): a bluish-white sheen (KHR_materials_sheen). Default 0. (Prototype: reproBloom.) */
  reproductiveBloom01: number;
  /** Fruit & Petal Cuticle Gloss. Range 0 .. 1. A glossy skin (apples, peppers, tomatoes): a clear coat (KHR_materials_clearcoat). Default 0. (Prototype: reproCuticleGloss.) */
  reproductiveCuticleGloss01: number;
}

/** Where the plant grows: gravity, light, wind, water. */
export interface VerdantEnvironment {
  /** Gravity (m/s²). Range 0 .. 15. Default 9.81. (Prototype: gravity.) */
  gravityMps2: number;
  /** Gravity Sensing: Half Response At (0 = linear in g). Range 0 .. 1. Sensed responses saturate; 0 = linear in g. Default 0. (Prototype: gravSenseHalfG.) */
  gravitySenseHalfG: number;
  /** Gravimorphism: Build Adapts to Gravity (1 = typical measured). Range 0 .. 4. 0 off, 1 the typical measured response. Default 0. (Prototype: gravimorphism.) */
  gravimorphism: number;
  /** Gravimorphism: Built as in 0 g Below. Range 0.01 .. 1. Default 0.25. (Prototype: gravimorphFloorG.) */
  gravimorphismFloorG: number;
  /** Light Azimuth. Range 0 .. 360. Plant frame, from +X toward +Z. Default 45. (Prototype: lightAz.) */
  lightAzimuthDeg: number;
  /** Light Elevation. Range -20 .. 90. Above the horizontal. Default 62. (Prototype: lightEl.) */
  lightElevationDeg: number;
  /** Season. Range 0 .. 1. The time of year shown: 0 start of spring .. 1 end of winter
   * (leaves' colour and fall, flowers and fruit by the growth dates); only what's drawn,
   * not what's built. Default 0.32. (Prototype: season.) */
  season01: number;
  /** Sky Light Share (vs Sun Only). Range 0 .. 1. Share of diffuse sky light against the sun. Default 0. (Prototype: skyLightFraction.) */
  skyLight01: number;
  /** Light Extinction by Foliage (k). Range 0 .. 1.5. Beer-Lambert coefficient of foliage. Default 0.5. (Prototype: lightExtinction.) */
  lightExtinctionK: number;
  /** Wind Strength. Range 0 .. 1. Default 0.25. (Prototype: wind.) */
  windStrength01: number;
  /** Wind Speed at Wind 1. Range 1 .. 20. Wind speed at windStrength01 = 1. Default 6. (Prototype: windRefSpeed.) */
  windSpeedAtFullMps: number;
  /** Water Surface Y (m). Range 0 .. 3.5. 0 = no water. Default 0. (Prototype: waterLevel.) */
  waterSurfaceHeightM: number;
  /** Fluid Current. Range 0 .. 1. Default 0. (Prototype: fluidCurrent.) */
  fluidCurrent01: number;
  /** Epiphyte Substrate Tilt. Range 0 .. 90. Epiphyte mount; PLAN plans a substrate normal. Default 0. (Prototype: substrateTilt.) */
  substrateTiltDeg: number;
  support: VerdantSupport;
}

/** A support the plant grows on (a scene prop, meshes.support). */
export interface VerdantSupport {
  /** Support / Obstacle. None, Stake, Trellis, Mesh, Pergola, Pillar, Wall, Pod. Default "None". (Prototype: supportMode.) */
  kind: VerdantSupportKind;
  /** Support Height. Range 0.3 .. 5. Default 2. (Prototype: supportHeight.) */
  heightM: number;
  /** Support Offset. Range 0 .. 1. Default 0.12. (Prototype: supportOffset.) */
  offsetM: number;
  /** Support Span. Range 0.3 .. 5. Default 2. (Prototype: supportSpan.) */
  spanM: number;
  /** Wire / Rafter Spacing. Range 0.05 .. 1. Default 0.3. (Prototype: supportWireSpacing.) */
  wireSpacingM: number;
  /** Lowest Wire. Range 0 .. 2. Default 0.6. (Prototype: supportWireStart.) */
  lowestWireM: number;
  /** Post Radius. Range 0.005 .. 0.1. Default 0.025. (Prototype: supportRadius.) */
  postRadiusM: number;
  /** Colour of the support (post, wires, wall). Default [0.2542, 0.1714, 0.09306]. (Prototype: supportColor.) */
  color: VerdantRgb;
}

/** Time: years to maturity, seasons of foliage. */
export interface VerdantGrowth {
  /** Years To Maturity. Range 1 .. 200. Default 1. (Prototype: yearsToMaturity.) */
  yearsToMaturity: number;
  /** Foliage Seasons. Range 0.5 .. 12. Years of growth that keep leaves. Default 3. (Prototype: foliageSeasons.) */
  foliageSeasons: number;
  /** How long, as a fraction of yearsToMaturity at most, a young plant's coarse axes carry stand-in leaves (0..1). Of the years to maturity, at most. Default 0.15. (Prototype: juvenileFoliageFraction.) */
  juvenileFoliage01: number;
  /** Flowering Asynchrony (Phenology Spread). Range 0 .. 0.5. Each flower's own stage, ± this
   * share of the bud → ripe stages. Default 0. (Prototype: phenologySpread.) */
  phenologySpread01: number;
  /** The plant's year (season 0 = start of spring, 1 = end of winter; a time past 1 is the
   * next year). Full bloom. Default 0.25. (Prototype: bloomTime.) */
  bloomTimeYears: number;
  /** How long a flower lasts, bud to wilted (about bloomTimeYears: open from half of it
   * before); its stalk grows over the half before the bud, and the fruit sets as it
   * wilts. The whole plant's flowering spreads further by phenologySpread01. Default
   * 0.06 (about three weeks). (Prototype: floweringTime.) */
  floweringTimeYears: number;
  /** Fruit ripe (after bloomTimeYears; may pass 1: fruit over winter, two-year cones).
   * Default 0.55. (Prototype: ripeTime.) */
  ripeTimeYears: number;
  /** Fruit falls; null: a quarter year after ripe. Default null. (Prototype: fruitFallTime.) */
  fruitFallTimeYears: number | null;
  /** Leaves come out (bud burst): the leaves that fall (the share abscission01 says) are
   * bare until then and unfold to full size over the next 0.07 (later ones up to 0.03
   * after); the others stay all year. Default 0.1. (Prototype: leafOutTime.) */
  leafOutTimeYears: number;
  /** Leaves start turning to their autumn colour (full 0.36 later, as far as abscission
   * turns them). Default 0.42. (Prototype: leafAutumnTime.) */
  leafAutumnTimeYears: number;
  /** Leaves start falling (the share abscission says, over the next 0.35). Default 0.65.
   * (Prototype: leafFallTime.) */
  leafFallTimeYears: number;
}

/** Plant-level architecture. */
export interface VerdantHabit {
  /** Meristem Layout. BranchingAxes, BasalRosette, ApicalRosette, CaespitoseTussock (PLAN adds BryophyteCushion, FolioseThallus later). Default "BranchingAxes". (Prototype: meristemLayout.) */
  meristemLayout: VerdantMeristemLayout;
  /** Basal Stems. Range 1 .. 12. Default 1. (Prototype: stemCount.) */
  basalStemCount: number;
  /** Radius (m) of the ring the basal stems rise from. Default 0.16. (Prototype: crownRadius.) */
  basalCrownRadiusM: number;
  /** Basal Spread. Range 0 .. 78. Default 2. (Prototype: basalSpread.) */
  basalSpreadAngleDeg: number;
  /** Prostrate Conformance at 1 g. Range 0 .. 1. At 1 g. Default 0. (Prototype: prostrate.) */
  prostrate01: number;
  /** Subterranean Organ. None, Taproot. Default "None". (Prototype: subterranean.) */
  subterraneanOrgan: VerdantSubterraneanOrgan;
  /** Twig Clusters: Max Size. Subtrees (an axis of order 1 or more with everything on it)
   * whose axes total at most this fraction of the main axis's length become instances of
   * cluster templates (Template kind 'cluster'), shared by every seed. 0 = off. Range
   * 0 .. 0.5. Default 0. (Prototype: clusterSizeRatio.) */
  clusterMaxSizeRatio: number;
  /** Twig Clusters: Templates. The pool's size per settings and age step. Range 4 .. 64.
   * Default 32. (Prototype: clusterTemplates.) */
  clusterTemplateCount: number;
  /** Twig Clusters: Age Step. The pool is baked at the age rounded to this step. Range
   * 0.02 .. 1. Default 0.1. (Prototype: clusterAgeStep.) */
  clusterAgeStep01: number;
}

/** Wood: the pipe model, thickening, stiffness, bark. */
export interface VerdantWood {
  /** Pipe Model. Tips, LeafArea. Default "LeafArea". (Prototype: pipeModel.) */
  pipeModel: VerdantPipeModel;
  /** Pipe Model Exponent. Range 1.8 .. 3.0. Default 2.25. (Prototype: pipeExp.) */
  pipeModelExponent: number;
  /** Wood Area per Leaf Area. Range 0.00002 .. 0.002. M² per m². Default 0.0002. (Prototype: woodAreaPerLeafArea.) */
  woodAreaPerLeafArea: number;
  /** Disused Pipes per Year of Wood Age. Range 0 .. 2. Default 0.13. (Prototype: disusedPipesPerYear.) */
  disusedPipesPerYear: number;
  /** Root flare: base radius multiplier over the lowest part of the trunk. Base radius multiplier. Default 1.4. (Prototype: flare.) */
  rootFlareRatio: number;
  /** Caudex Swelling (Bottle). Range 0 .. 1.4. The bulge's added fraction of radius (to 1.4). Default 0. (Prototype: caudexSwelling.) */
  caudexSwelling: number;
  /** Caudex Peak Height. Range 0.15 .. 0.85. Default 0.45. (Prototype: caudexPeak.) */
  caudexPeakHeight01: number;
  /** Plank Buttress Flanges. Range 0 .. 10. Default 0. (Prototype: buttressCount.) */
  buttressFlangeCount: number;
  /** Buttress Reach. Range 0 .. 1.4. × local radius. Default 0. (Prototype: buttressReach.) */
  buttressReachRatio: number;
  /** Rib Count. Range 4 .. 18. Default 10. (Prototype: ribCount.) */
  ribCount: number;
  /** Rib Depth. Range 0 .. 0.4. × radius. Default 0. (Prototype: ribDepth.) */
  ribDepthRatio: number;
  /** Internode Constriction. Range 0 .. 0.85. Default 0. (Prototype: internodeConstriction.) */
  internodeConstriction01: number;
  /** Nodal Ring Bulge (Culm). Range 0 .. 0.5. × radius. Default 0. (Prototype: nodalRingBulge.) */
  nodalRingBulgeRatio: number;
  /** Junction Weld (Shading Blend). Range 0 .. 3. Shading blend at junctions. Default 1. (Prototype: junctionBlend.) */
  junctionWeld: number;
  /** Branch Collar Swelling. Range 0 .. 1. Default 0. (Prototype: branchCollar.) */
  branchCollar01: number;
  /** Joint Constriction (Ribbed/Cladode). Range 0 .. 0.8. Ribbed and cladode stems. Default 0.42. (Prototype: jointConstriction.) */
  jointConstriction01: number;
  /** Radius Smoothing at Junctions. Range 0 .. 4. Default 1. (Prototype: radiusSmoothing.) */
  junctionRadiusSmoothing: number;
  /** Colour: bark. Default [0.09531, 0.04667, 0.02416]. (Prototype: barkColor.) */
  barkColor: VerdantRgb;
  /** Colour: dead bark. Default [0.1779, 0.162, 0.1329]. (Prototype: deadBarkColor.) */
  deadBarkColor: VerdantRgb;
  /** Colour: stem green. Default [0.03955, 0.1946, 0.03955]. (Prototype: stemGreenColor.) */
  greenStemColor: VerdantRgb;
}

/** Roots above ground and below. */
export interface VerdantRoots {
  /** Aerial Root Density. Range 0 .. 3.5. To 3.5. Default 0. (Prototype: aerialRootDensity.) */
  aerialRootDensity: number;
  /** Aerial Roots Far Out on Limbs (null = First Found). Range 0 .. 1. null: derived (auto). How far out on limbs; NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: aerialRootSpread.) */
  aerialRootSpread01: number | null;
  /** Colour: velamen. Default [0.3419, 0.4179, 0.2747]. (Prototype: velamenColor.) */
  velamenColor: VerdantRgb;
}

/** Rosettes and tussocks (habit.meristemLayout). */
export interface VerdantRosette {
  /** Rosette Heading (Bulb). Range 0 .. 1. Closing into a bulb. Default 0. (Prototype: rosetteHeading.) */
  heading01: number;
  /** Rosette: Emerging Leaves (Inner). Range 0 .. 0.6. Inner leaves still emerging. Default 0. (Prototype: rosetteYoungFraction.) */
  emergingLeaves01: number;
  /** Rosette: Dead Leaves (Outer). Range 0 .. 0.6. Outer leaves dead. Default 0. (Prototype: rosetteDeadFraction.) */
  deadLeaves01: number;
  /** Pitch (degrees from vertical) of a rosette's inner leaves. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: rosetteInnerDeg.) */
  innerLeafAngleDeg: number | null;
  /** Pitch (degrees from vertical) of a rosette's outer leaves. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: rosetteOuterDeg.) */
  outerLeafAngleDeg: number | null;
  /** Droop (degrees) of an apical rosette's outer leaves (20..170). null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: crownDroopDeg.) */
  crownDroopDeg: number | null;
  /** Furled leaves: an apical rosette's youngest simple leaves still rolled up into a spike (convolute vernation: a banana's cigar leaf). Range 0 .. 3. Default 0. (Prototype: furledLeaves.) */
  furledLeaves: number;
  /** Dead leaf collapse: an apical rosette's dead leaves (deadLeaves01) folded shut along the midrib, shrunk across and hanging straight down the stem. Range 0 .. 1. Default 0. (Prototype: deadLeafCollapse.) */
  deadLeafCollapse01: number;
  /** Suckers: an apical rosette's shoots from the corm round the stem, each a younger stem of the same plant with its own crown (a banana's followers). Range 0 .. 6. Default 0. (Prototype: suckerCount.) */
  suckerCount: number;
  /** The first sucker's emergence, as a fraction of the time to maturity: it grows as the plant does from then, so at maturity it is the size the plant had at 1 minus this. Range 0 .. 0.92. Default 0.4. (Prototype: suckerEmergence.) */
  suckerEmergence01: number;
  /** Time between successive suckers' emergence, as a fraction of the time to maturity (none after 0.92). Range 0 .. 0.5. Default 0.2. (Prototype: suckerInterval.) */
  suckerInterval01: number;
  /** A sucker's distance from the stem's surface, in the stem's base radii (plus its own radius). Range 0.5 .. 6. Default 2.2. (Prototype: suckerSpacing.) */
  suckerSpacingRatio: number;
  /** A sucker's lean out from the stem (degrees from vertical) as it emerges. Range 0 .. 45. Default 12. (Prototype: suckerLeanDeg.) */
  suckerLeanDeg: number;
  /** Share (0..1) of leaves that float on the water surface. Default 0. (Prototype: floatingLeafFraction.) */
  floatingLeaves01: number;
  /** Head Leaves (Fraction Closing into a Head). Range 0 .. 0.9. Leaves closing into a head. Default 0. (Prototype: headLeaves.) */
  headLeaves01: number;
  /** Head Elongation (Height / Width). Range 0.5 .. 3. Height / width. Default 1. (Prototype: headElongation.) */
  headElongation: number;
  /** Head Leaf Wrap. Range 60 .. 176. Default 160. (Prototype: headWrapDeg.) */
  headWrapDeg: number;
  /** Head Outer Leaves Peel Open. Range 0 .. 1.5. Outer leaves peel open (to 1.5). Default 0.3. (Prototype: headPeel.) */
  headPeel: number;
  /** Head Blanching (Pale Inner Leaves). Range 0 .. 1. Default 0.6. (Prototype: headBlanch.) */
  headBlanch01: number;
  /** Leaf Sheath (Pseudostem, x Leaf Size). Range 0 .. 1.5. Pseudostem, × leaf size. Default 0. (Prototype: leafSheathLength.) */
  leafSheathRatio: number;
  /** Colour: senescent. Default [0.2542, 0.147, 0.04667]. (Prototype: senescentColor.) */
  deadLeafColor: VerdantRgb;
}

/** Where and how flowers are borne. */
export interface VerdantInflorescence {
  /** Inflorescence Scaffold. None, Solitary, Raceme, TieredWhorl, Panicle, Umbel, Capitulum, Strobilus. Default "None". (Prototype: inflorescenceType.) */
  layout: VerdantInflorescenceLayout;
  /** Attachment Position. Terminal, Axillary, Cauliflorous. Default "Terminal". (Prototype: inflPos.) */
  position: VerdantInflorescencePosition;
  /** Terminal Organ. None, BractBud, VegetativeCrown. Default "None". (Prototype: terminalOrgan.) */
  terminalOrgan: VerdantTerminalOrgan;
  /** Most inflorescences on the plant. null: derived (auto). -1 = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: maxInflorescences.) */
  maxCount: number | null;
  /** Borne Low .. High in Crown (null = First Found). Range -1 .. 1. null: derived (auto). -1 low .. 1 high in the crown; NaN = first found. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: inflHeightBias.) */
  heightBias: number | null;
  /** Borne Only Above (Fraction of Crown). Range 0 .. 0.95. Borne only above this fraction of the crown. Default 0. (Prototype: inflHeightMin.) */
  minHeight01: number;
  /** Peduncle length (m). Default 0.16. (Prototype: peduncleLen.) */
  peduncleLengthM: number;
  /** Peduncle Gravitropism at 1 g. Range -1 .. 1. At 1 g, -1 up .. 1 down. Default 0.45. (Prototype: peduncleGrav.) */
  peduncleGravitropism: number;
  /** Whorl / Cluster Tiers. Range 1 .. 8. Default 4. (Prototype: whorlTiers.) */
  tierCount: number;
  /** Units Per Tier. Range 1 .. 12. Default 6. (Prototype: unitsPerTier.) */
  unitsPerTier: number;
  /** Arc (degrees, 30..360) a tier's units spread over round the axis. Default 360. (Prototype: unitArcDeg.) */
  unitArcDeg: number;
  /** How far a tier's units point outward (with unitAlong). Default 0.86. (Prototype: unitSplay.) */
  unitSplay01: number;
  /** How far a tier's units point along the axis (negative: back down it). Along the axis; negative points back down it. Default 0.48. (Prototype: unitAlong.) */
  unitAlong: number;
  /** Flowers per Apex (Terminal). Range 1 .. 24. Default 1. (Prototype: flowersPerApex.) */
  flowersPerApex: number;
  /** Apex Flower Ring Angle. Range 0 .. 90. Default 55. (Prototype: apexFlowerAngleDeg.) */
  apexFlowerAngleDeg: number;
  /** Lone Apex Flower Tilt (deg). Range 0 .. 90. Default 0. (Prototype: apexFlowerTiltDeg.) */
  apexFlowerTiltDeg: number;
  /** Apex Flowering Chance. Range 0 .. 1. Default 0.48. (Prototype: apexFlowerProb.) */
  apexFlowerProb01: number;
  /** Spathe Bract Wrap. Range 0 .. 1. Default 0. (Prototype: spatheWrap.) */
  spatheWrap01: number;
  /** Colour: bract. Default [0.107, 0.007499, 0.02732]. (Prototype: bractColor.) */
  bractColor: VerdantRgb;
  /** Colour: stalk. Default [0.06301, 0.1946, 0.0331]. (Prototype: stalkColor.) */
  stalkColor: VerdantRgb;
  /** Colour: spikelet. Default [0.5711, 0.5395, 0.2747]. (Prototype: spikeletColor.) */
  spikeletColor: VerdantRgb;
  /** Colour: spikelet ripe. Default [0.6939, 0.4793, 0.162]. (Prototype: spikeletRipeColor.) */
  spikeletRipeColor: VerdantRgb;
}

/** The flower. */
export interface VerdantFlower {
  /** Petal / Tepal Count. Range 3 .. 40. Default 5. (Prototype: petalCount.) */
  petalCount: number;
  /** Petal Length (m): a petal's or tepal's length; a spathe is 1.94 times it (times
   * spatheWrap01). Range 0.005 .. 0.35. Default 0.074. (It followed the fruit's radius,
   * 1.65 times, until 2026-12-01.) (Prototype: petalLength.) */
  petalLengthM: number;
  /** Flower Variants: how many flower templates the plant's flowers share; each flower
   * takes one by its own draw. Range 1 .. 16. Default 1. (Prototype: flowerVariants.) */
  variantCount: number;
  /** Petal Jitter: how ragged each flower variant's petals are: each petal's place,
   * length, width and spread. Range 0 .. 1. Default 0. (Prototype: petalJitter.) */
  petalJitter01: number;
  /** Corolla Whorls (Double). Range 1 .. 4. Default 1. (Prototype: corollaWhorls.) */
  corollaWhorlCount: number;
  /** Corolla Fusion (Free↔Tube). Range 0 .. 1. Free petals .. tube. Default 0. (Prototype: corollaFusion.) */
  corollaFusion01: number;
  /** Corolla cupping (0..1.5). Default 0. (Prototype: corollaCup.) */
  corollaCup01: number;
  /** Corolla Tube Width. Range 0.2 .. 2. Default 1. (Prototype: corollaTubeWidth.) */
  corollaTubeWidthRatio: number;
  /** Floral Symmetry. Actinomorphic, Zygomorphic. Default "Actinomorphic". (Prototype: floralSymmetry.) */
  symmetry: VerdantFloralSymmetry;
  /** Lip Size (x Petal). Range 0.3 .. 2. null: derived (auto). × petal; NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: labellumScale.) */
  labellumRatio: number | null;
  /** Petal Apex (Pointed↔Rounded). Range 0 .. 1. Default 0. (Prototype: petalApexShape.) */
  petalApexRoundness01: number;
  /** Petal Curl (Across). Range 0 .. 1. Default 0. (Prototype: petalCurl.) */
  petalCurl01: number;
  /** Capitulum Ray Florets. Range 3 .. 60. Default 12. (Prototype: rayCount.) */
  rayFloretCount: number;
  /** Capitulum Disc Radius (m, null = from Leaves). Range 0.005 .. 0.25. null: derived (auto). NaN = from the leaves. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: capitulumRadius.) */
  capitulumRadiusM: number | null;
  /** Ray Length (x Disc Radius). Range 0.2 .. 4. × disc radius. Default 2.2. (Prototype: rayLengthRatio.) */
  rayLengthRatio: number;
  /** Colour: petal. Default [0.956, 0.807, 0.855]. (Prototype: petalColor.) */
  petalColor: VerdantRgb;
  /** Colour of the lip (zygomorphic flowers); null = the petal colour. null: derived (auto). Unset = petal colour (a flag or NaN). null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: labellumColor.) */
  labellumColor: VerdantRgb | null;
  /** Colour: calyx. Default [0.03955, 0.1779, 0.02217]. (Prototype: calyxColor.) */
  calyxColor: VerdantRgb;
  /** Colour: floral center. Default [0.8879, 0.5711, 0.02732]. (Prototype: floralCenterColor.) */
  centerColor: VerdantRgb;
  /** Colour: disc. Default [0.2623, 0.08438, 0.01033]. (Prototype: discColor.) */
  discColor: VerdantRgb;
  /** Colour: ray. Default [0.9131, 0.4179, 0.0137]. (Prototype: rayColor.) */
  rayColor: VerdantRgb;
}

/** The fruit. */
export interface VerdantFruit {
  /** Pericarp Aggregation. Simple, PackedDrupelets. Default "Simple". (Prototype: fruitAggregation.) */
  aggregation: VerdantPericarpAggregation;
  /** Drupelets / Subunits. Range 4 .. 200. Drupelets. Default 22. (Prototype: subunitCount.) */
  subunitCount: number;
  /** Fruit Radius (m). Range 0.015 .. 0.32. Default 0.045. (Prototype: fruitScale.) */
  radiusM: number;
  /** Fruit Elongation (L/W). Range 0.45 .. 7. Length / width. Default 1.1. (Prototype: fruitElongation.) */
  elongation: number;
  /** Fruit Density (kg/m³). Range 50 .. 1200. A fruit's mass at full size is this times
   * the volume its template encloses (Template.collider.massKg): about 800 for an
   * apple, 1000 for a tomato, 450 for a ripe cone. Default 1000. (Prototype: fruitDensity.) */
  densityKgPerM3: number;
  /** Fruit Set: the share of flowers that set fruit; the others bloom and bear none
   * (each flower's own draw from the seed). About 0.1 for an apple, 0.6 for a tomato,
   * 1 for a cone. Range 0 .. 1. Default 1. (Prototype: fruitSet.) */
  setFraction01: number;
  /** Fruit Variants: how many fruit templates the plant's fruit share; each fruit takes
   * one by its own draw (a few for apples or tomatoes, 1 for a cone or grain). Range
   * 1 .. 16. Default 1. (Prototype: fruitVariants.) */
  variantCount: number;
  /** Fruit Asymmetry: how unlike each other the fruit variants are: one side swollen and
   * the body leaning (the volume, so the mass, stays). Range 0 .. 1. Default 0.
   * (Prototype: fruitAsymmetry.) */
  asymmetry01: number;
  /** Fruit Peak Pos. Range 0.18 .. 0.82. Default 0.5. (Prototype: fruitPeak.) */
  peakPos01: number;
  /** Fruit Distal Taper. Range 0 .. 0.95. Default 0.1. (Prototype: fruitTaper.) */
  distalTaper01: number;
  /** Fruit End Bluntness. Range 0 .. 1. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: fruitBluntness.) */
  endBluntness01: number | null;
  /** Fruit Polar Indent. Range 0 .. 0.45. Default 0. (Prototype: fruitPolarIndent.) */
  polarIndent01: number;
  /** Fruit Rib Count. Range 0 .. 16. Default 0. (Prototype: fruitRibCount.) */
  ribCount: number;
  /** Fruit Rib Depth. Range 0 .. 0.45. Default 0. (Prototype: fruitRibDepth.) */
  ribDepth01: number;
  /** Fruit Flatness. Range 0 .. 0.8. Default 0. (Prototype: fruitFlatness.) */
  flatness01: number;
  /** Seed Locule Bulge. Range 0 .. 0.35. Seed locule bulge. Default 0. (Prototype: fruitLoment.) */
  locularBulge01: number;
  /** Fruit Gravitropism at 1 g. Range -1 .. 1. At 1 g, -1 up .. 1 down. Default 0.5. (Prototype: fruitGrav.) */
  gravitropism: number;
  /** Fruit Curvature. Range 0 .. 1. Default 0. (Prototype: fruitCurve.) */
  curvature01: number;
  /** Colour: fruit immature. Default [0.04667, 0.2232, 0.02217]. (Prototype: fruitImmatureColor.) */
  immatureColor: VerdantRgb;
  /** Colour: fruit mature. Default [0.7157, 0.01938, 0.01938]. (Prototype: fruitMatureColor.) */
  matureColor: VerdantRgb;
}

/** One axis order (orders[k]): axes, branching, form. */
export interface VerdantOrderParams {
  /** Height (m) of the trunk (order 0); higher orders are fractions of their parent (lengthRatio). Orders[0] only: the trunk; higher orders use lengthRatio. Read for the whole plant: set on orders[0] only. Default 5.5. (Prototype: trunkHeight.) */
  lengthM: number;
  /** The plant's radius scale (m): tip radii are fractions of it (tipRadiusFraction); the pipe model sets the rest. Orders[0] only: the plant's radius scale. Read for the whole plant: set on orders[0] only. Default 0.36. (Prototype: trunkRadius.) */
  radiusScaleM: number;
  /** Tip radius as a fraction of trunkRadius. null: derived (auto). Of orders[0].radiusScaleM; NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: tipRadiusFraction.) */
  tipRadiusRatio: number | null;
  /** Branching Habit. Monopodial, Sympodial, Dichotomous. Default "Sympodial". (Prototype: habit.) */
  branchingHabit: VerdantBranchingHabit;
  /** Apical Dominance. Range 0 .. 1. Default 0.35. (Prototype: apical.) */
  apicalDominance01: number;
  /** Acrotony (Bush ↔ Tree). Range 0 .. 1. Default 0.82. (Prototype: acrotony.) */
  acrotony01: number;
  /** Cross-Section. Circular, Ribbed, CladodeFlat. Default "Circular". (Prototype: crossSectionMode.) */
  crossSection: VerdantCrossSection;
  /** Stem Chlorophyll. Range 0 .. 1. Default 0. (Prototype: stemChlorophyll.) */
  stemChlorophyll01: number;
  /** Crown Dieback. Range 0 .. 1. Default 0. (Prototype: dieback.) */
  dieback01: number;
  /** Shade Tolerance. Range 0 .. 1. Default 0.3. (Prototype: shadeTol.) */
  shadeTolerance01: number;
  /** Space Competition. Range 0 .. 1.5. To 1.5. Default 0.75. (Prototype: spaceComp.) */
  spaceCompetition: number;
  /** Wind Flagging (Krummholz). Range 0 .. 1. Default 0. (Prototype: windFlagging.) */
  windFlagging01: number;
  /** How strongly wind flagging steers this order. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: windFlagWeight.) */
  windFlagWeight: number | null;
  /** Aquatic Buoyancy at 1 g. Range -1 .. 1. At 1 g, -1 .. 1. Default 0. (Prototype: buoyancy.) */
  buoyancy: number;
  /** Lateral length as a fraction of the parent's length. null: derived (auto). Of the parent's length; NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: lengthRatio.) */
  lengthRatio: number | null;
  /** Lateral length jitter: lower factor on lengthRatio. × lengthRatio. Default 0.75. (Prototype: lateralLengthMin.) */
  lateralLengthJitterMin: number;
  /** Lateral length jitter: upper factor on lengthRatio. Default 1.15. (Prototype: lateralLengthMax.) */
  lateralLengthJitterMax: number;
  /** Lateral Length Taper to Tip (1 = Conical). Range 0 .. 1.05. To the tip; 1 = conical. Default 0.6. (Prototype: lateralLengthTaper.) */
  lateralLengthTaper: number;
  /** Internode Length (0 = auto). Range 0 .. 0.6. null: derived (auto). 0 = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: internodeLength.) */
  internodeLengthM: number | null;
  /** Min Nodes per Axis (auto). Range 2 .. 12. Default 4. (Prototype: minNodesPerAxis.) */
  minNodesPerAxis: number;
  /** Where along the parent (0..1) laterals start. null: derived (auto). Where laterals start along the parent; NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: spawnStart.) */
  branchingStart01: number | null;
  /** Where along an axis (0..1) a young plant's early shoots start; shade and age shed them. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: earlyShootStart.) */
  earlyShootStart01: number | null;
  /** Probability (0..1) a bud breaks into a shoot. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: budBreakProb.) */
  budBreakProb01: number | null;
  /** Shoots per Breaking Bud (Complement). Range 1 .. 9. Shoots per breaking bud. Default 1. (Prototype: branchComplement.) */
  shootsPerBud: number;
  /** Complement Spread. Range 0 .. 180. Default 60. (Prototype: complementSpreadDeg.) */
  shootsPerBudSpreadDeg: number;
  /** Angle (degrees) of a lateral from its parent axis. Default 46. (Prototype: insertionAngle.) */
  insertionAngleDeg: number;
  /** Random spread (degrees) of the insertion angle. Default 10. (Prototype: insertionJitter.) */
  insertionAngleJitterDeg: number;
  /** Phyllotaxis. Spiral, Distichous, Decussate, Whorled. Default "Spiral". (Prototype: phyllo.) */
  phyllotaxis: VerdantPhyllotaxis;
  /** Divergence Angle. Range 30 .. 180. Default 137.5. (Prototype: divAngle.) */
  divergenceAngleDeg: number;
  /** Whorl Count (Whorled). Range 2 .. 8. Default 4. (Prototype: whorlCount.) */
  whorlCount: number;
  /** Pair Twist (Decussate). Range 0 .. 180. Default 90. (Prototype: pairTwist.) */
  pairTwistDeg: number;
  /** Random spread (degrees) of each rank's azimuth (distichous, decussate). Default 11.459155902616464. (Prototype: rankJitter.) */
  rankJitterDeg: number;
  /** Random spread (degrees) of each bud's azimuth. Default 8.594366926962348. (Prototype: azimuthJitter.) */
  azimuthJitterDeg: number;
  /** Distichous Ranks Plane. Random, Horizontal. Default "Random". (Prototype: distichousPlane.) */
  distichousPlane: VerdantDistichousPlane;
  /** Probability (0..1) an apex forks (sympodial and dichotomous habits). Default 0.42. (Prototype: forkProb.) */
  bifurcationProb01: number;
  /** Angle (degrees) between fork shoots. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: forkAngle.) */
  forkAngleDeg: number | null;
  /** Shoots at a Fork (0 auto). Range 0 .. 3. null: derived (auto). 0 = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: forkCount.) */
  forkShootCount: number | null;
  /** Fork Shoots Continue the Axis. Default false. (Prototype: forkContinuesAxis.) */
  forkContinuesAxis: boolean;
  /** Fork shoot length, lower fraction of the parent. Default 0.58. (Prototype: forkLengthMin.) */
  forkLengthRatioMin: number;
  /** Fork shoot length, upper fraction of the parent. Default 0.78. (Prototype: forkLengthMax.) */
  forkLengthRatioMax: number;
  /** Node Deflection (Zig-Zag). Range 0 .. 40. Zig-zag. Default 0. (Prototype: nodeDeflectionDeg.) */
  nodeDeflectionDeg: number;
  /** Axial Torsion (°/m). Range -40 .. 40. Default 4. (Prototype: torsion.) */
  torsionDegPerM: number;
  /** Nutation Imprint (°/m, left = auto). Range -1 .. 60. NaN = auto (was -1). Default -1. (Prototype: nutationDegPerM.) */
  nutationDegPerM: number;
  /** Nutation Wavelength. Range 0.1 .. 3. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: nutationWavelength.) */
  nutationWavelengthM: number | null;
  /** Mesh rings per metre of axis. null: derived (auto). Mesh rings per metre; NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: segsPerM.) */
  segmentsPerM: number | null;
  /** A lateral's base radius at most this fraction of its parent's radius there. Default 0.88. (Prototype: junctionCap.) */
  junctionCap01: number;
  /** Radius factor at an axis's tip. Default 0.35. (Prototype: tipTaper.) */
  tipTaper01: number;
  tropism: VerdantTropism;
  climbing: VerdantClimbing;
  leaf: VerdantLeaf;
  needles: VerdantNeedles;
  shortShoots: VerdantShortShoots;
  spines: VerdantSpines;
}

/** Growth responses to gravity, light and load. */
export interface VerdantTropism {
  /** Gravitropism at 1 g (-Up/+Down). Range -1 .. 1. At 1 g, -1 up .. 1 down; higher orders derive theirs from order 0 unless set. Default -0.3. (Prototype: gravTrop.) */
  gravitropism: number;
  /** Gravitropism Onset (Elbow). Range 0 .. 2. The elbow (to 2). Default 0. (Prototype: gravTropOnset.) */
  gravitropismOnset: number;
  /** Phototropism. Range -0.5 .. 1.5. -0.5 .. 1.5. Default 0.45. (Prototype: photo.) */
  phototropism: number;
  /** Autotropism. Range 0 .. 1. Default 0.3. (Prototype: auto.) */
  autotropism01: number;
  /** Self-Weight Sag at 1 g. Range 0 .. 2. At 1 g (to 2). Default 0.25. (Prototype: sag.) */
  selfWeightSag: number;
  /** How easily an axis bends under its own weight and the wind. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: flexCompliance.) */
  flexuralCompliance: number | null;
  /** Most an axis may turn per step of growth (radians per metre, scaled). null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: bendLimit.) */
  bendLimit: number | null;
  /** Stem Stiffness E (Wind Sway). Range 0.2 .. 20. Default 8. (Prototype: stemModulusGPa.) */
  stemModulusGpa: number;
}

/** Climbing and touch. */
export interface VerdantClimbing {
  /** Climbing Mechanism. None, Twining, AdventitiousCling, Tied (thigmotropism: its own weight). Default "None". (Prototype: climbingMode.) */
  mode: VerdantClimbingMode;
  /** Thigmotropism Weight. Range 0 .. 2. To 2. Default 0. (Prototype: thigmoWeight.) */
  thigmotropism: number;
  /** How close (m) a climber hugs its support. Default 0.06. (Prototype: climbContactGap.) */
  contactGapM: number;
  /** Circumnutation Sweep Radius (m, 0 = reach 1.8 m). Range 0 .. 1. 0 = reach 1.8 m. Default 0. (Prototype: circumnutationRadius.) */
  circumnutationRadiusM: number;
  /** Self-Support Length (m beyond a support, 0 = any). Range 0 .. 3. Beyond a support; 0 = any. Default 0. (Prototype: selfSupportLength.) */
  selfSupportLengthM: number;
  /** Tendril per Node (Probability). Range 0 .. 1. Per node. Default 0. (Prototype: tendrilProb.) */
  tendrilProb01: number;
  /** Tendril Length (x Leaf Size). Range 0.1 .. 2. × leaf size. Default 0.6. (Prototype: tendrilLength.) */
  tendrilLengthRatio: number;
  /** Tendril Coil Turns. Range 0.5 .. 12. Default 4. (Prototype: tendrilCoils.) */
  tendrilCoilTurns: number;
}

/** Leaves borne on this order. */
export interface VerdantLeaf {
  /** Whether this order's leaves shade growth (the mature plant's outer orders); false also keeps it bare when young. null: derived (auto). Auto, No, Yes. Default "Auto". (Prototype: bearsLeaves.) */
  bearsLeaves: VerdantTriState;
  /** Where along an axis (0..1) leaves start. null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: foliageStart.) */
  foliageStart01: number | null;
  /** Leaves per bud. null: derived (auto). -1 = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: leafCluster.) */
  leavesPerCluster: number | null;
  /** Foliar Density. Range 0 .. 2.4. To 2.4. Default 1. (Prototype: leafDensity.) */
  leafDensity: number;
  /** Leaf length (m). Default 0.45. (Prototype: leafSize.) */
  sizeM: number;
  /** Leaf Size at Axis Tip (x Base). Range 0.1 .. 2. × base. Default 1. (Prototype: leafSizeApical.) */
  sizeAtTipRatio: number;
  /** Leaf Complexity. Simple, Pinnate, Palmate, Needle, SpineCluster (bipinnate: compoundOrder 2). Default "Simple". (Prototype: leafComplexity.) */
  complexity: VerdantLeafComplexity;
  /** Compound Order (1=Pin, 2=Bipin). Range 1 .. 2. 1 pinnate, 2 bipinnate. Default 1. (Prototype: compoundOrder.) */
  compoundOrder: number;
  /** Lamina Aspect (W/L). Range 0.05 .. 1.2. Width / length. Default 0.62. (Prototype: laminaAspect.) */
  laminaAspect: number;
  /** Lamina Peak Pos. Range 0.15 .. 0.85. Default 0.45. (Prototype: laminaPeak.) */
  laminaPeakPos01: number;
  /** Lamina Apex (0 Acute .. 1 Blunt). Range 0 .. 1. 0 acute .. 1 blunt. Default 0. (Prototype: laminaApexShape.) */
  laminaApexRoundness01: number;
  /** Lamina Base (0 Tapered .. 1 Rounded). Range 0 .. 1. 0 tapered .. 1 rounded. Default 0. (Prototype: laminaBaseShape.) */
  laminaBaseRoundness01: number;
  /** Lamina Thickness (Succulence). Range 0 .. 0.06. Default 0. (Prototype: laminaThickness.) */
  laminaThicknessM: number;
  /** Lamina Closure (Sheet↔Tube). Range 0 .. 1. Sheet .. tube. Default 0. (Prototype: laminaClosure.) */
  laminaClosure01: number;
  /** Lamina Camber (U-Cup). Range -0.8 .. 1.2. -0.8 .. 1.2. Default 0. (Prototype: laminaCamber.) */
  laminaCamber: number;
  /** Blade Bend at Petiole. Range 0 .. 120. At the petiole. Default 0. (Prototype: laminaBendDeg.) */
  laminaBendDeg: number;
  /** Blade Arch. Range -2.2 .. 1.8. -2.2 .. 1.8; read from orders[0] today. Read for the whole plant: set on orders[0] only. Default 0.22. (Prototype: bladeArch.) */
  bladeArch: number;
  /** Blade V-Fold. Range 0 .. 65. Default 14. (Prototype: bladeVFold.) */
  bladeVFoldDeg: number;
  /** Petiole Ratio. Range 0 .. 0.45. Of leaf length. Default 0.08. (Prototype: petioleRatio.) */
  petioleLengthRatio: number;
  /** Petiole Thickness. Range 0 .. 0.06. Of leaf size. Default 0. (Prototype: petioleThickness.) */
  petioleThicknessRatio: number;
  /** Petiole Insertion (Base↔Peltate). Range 0 .. 0.5. Base .. peltate (to 0.5). Default 0. (Prototype: petioleInsertion.) */
  petioleInsertion01: number;
  /** Margin Serration (Teeth). Range 0 .. 0.5. Default 0. (Prototype: marginSerration.) */
  marginSerration01: number;
  /** Margin Teeth Count (null = 10). Range 2 .. 60. null: derived (auto). -1 = 10. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: marginTeeth.) */
  marginToothCount: number | null;
  /** Margin Ruffle. Range 0 .. 1. Default 0. (Prototype: marginRuffle.) */
  marginRuffle01: number;
  /** Ruffle Waves Along Margin (null = Default). Range 1 .. 40. null: derived (auto). NaN = default. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: marginRuffleCycles.) */
  marginRuffleWaves: number | null;
  /** Margin Lobes (per Side). Range 0 .. 12. Per side. Default 0. (Prototype: marginLobes.) */
  marginLobeCount: number;
  /** Lobe Sinus Depth (to Midrib). Range 0 .. 0.95. Sinus depth to the midrib. Default 0.5. (Prototype: marginLobeDepth.) */
  marginLobeDepth01: number;
  /** Leaf Variants: how many templates each leaf kind has; each leaf takes one by its own
   * draw. Range 1 .. 16. Default 4. (Prototype: leafVariants.) */
  variantCount: number;
  /** Leaf Outline Jitter: how unlike each other the leaf variants are: lobe depth, tooth
   * size and tip shape. Range 0 .. 1. Default 0. (Prototype: leafOutlineJitter.) */
  outlineJitter01: number;
  /** Leaf Holes (per Side). Range 0 .. 8. Per side. Default 0. (Prototype: laminaHoles.) */
  holeCount: number;
  /** Leaf Hole Size. Range 0.05 .. 0.95. Default 0.5. (Prototype: laminaHoleSize.) */
  holeSize01: number;
  /** Leaf Hole Position (Midrib to Margin). Range 0.1 .. 0.9. Midrib .. margin. Default 0.5. (Prototype: laminaHolePosition.) */
  holePos01: number;
  /** Tears Along Veins (per Side). Range 0 .. 16. Per side, along veins. Default 0. (Prototype: laminaTears.) */
  tearCount: number;
  /** Tear Depth (Fraction to Midrib). Range 0.05 .. 1. To the midrib. Default 0.85. (Prototype: laminaTearDepth.) */
  tearDepth01: number;
  /** Torn Strip Droop. Range 0 .. 1. Default 0.3. (Prototype: laminaTearDroop.) */
  tearDroop01: number;
  /** Tear Gap. Range 0 .. 0.9. Default 0. (Prototype: laminaTearGap.) */
  tearGap01: number;
  /** Midrib (costa) radius as a ridge along the blade, petiole to tip, tapering (x leaf length; 0: none). Range 0 .. 0.03. Default 0. (Prototype: midribRadius.) */
  midribRadiusRatio: number;
  /** Leaf Droop at 1 g. Range 0 .. 120. At 1 g. Default 0. (Prototype: leafDroopDeg.) */
  droopDeg: number;
  /** Leaf Angle Jitter. Range 0 .. 45. Default 0. (Prototype: leafAngleJitterDeg.) */
  angleJitterDeg: number;
  /** Canopy Normal Up-Bias. Range 0 .. 1. Canopy normals toward up. Default 0.55. (Prototype: normalBias.) */
  normalUpBias01: number;
  /** Abscission. Range 0 .. 1. Deciduousness: how much falls in autumn. Default 1. (Prototype: abscission.) */
  abscission01: number;
  /** Foliage Clumping Index (shade share). Range 0.05 .. 1. Shade share. Default 1. (Prototype: clumpingIndex.) */
  clumpingIndex01: number;
  /** Margin Variegation. Range 0 .. 1. Default 0. (Prototype: variegation.) */
  variegation01: number;
  /** Pinnae / Lobes. Range 3 .. 40. Or lobes (palmate). Default 8. (Prototype: pinnaePairs.) */
  pinnaPairCount: number;
  /** Sub-Pinnae (Bipinnate). Range 1 .. 12. Bipinnate. Default 5. (Prototype: subPinnaePairs.) */
  subPinnaPairCount: number;
  /** Pinna Length (of Frond; left = auto). Range 0 .. 0.5. null: derived (auto). Of the frond; NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: pinnaLengthFrac.) */
  pinnaLengthRatio: number | null;
  /** Terminal Leaflet (Odd-Pinnate). Odd-pinnate. Default false. (Prototype: pinnaTerminal.) */
  terminalLeaflet: boolean;
  /** Pinna Angle to Rachis. Range 10 .. 90. To the rachis. Default 59.8. (Prototype: pinnaAngleDeg.) */
  pinnaAngleDeg: number;
  /** Pinna Sweep toward Apex. Range 0 .. 60. Default 0. (Prototype: pinnaApexSweepDeg.) */
  pinnaApexSweepDeg: number;
  /** Pinna Droop below Frond. Range -40 .. 70. Default 0. (Prototype: pinnaDroopDeg.) */
  pinnaDroopDeg: number;
  /** Palmate Fan Half-Spread. Range 15 .. 175. Default 65.89. (Prototype: palmateSpreadDeg.) */
  palmateHalfSpreadDeg: number;
  /** Crozier Coil (Young Fronds). Range 0 .. 14. Crozier turns on young fronds (to 14). Default 0. (Prototype: circinateCoil.) */
  circinateCoil: number;
  /** Rachis / Stipe Radius (of Frond). Range 0.001 .. 0.02. Of the frond. Default 0.008. (Prototype: rachisRadiusFrac.) */
  rachisRadiusRatio: number;
  /** Cladode Width (x Radius). Range 0.5 .. 8. × radius. Read for the whole plant: set on orders[0] only. Default 1.45. (Prototype: cladodeWidth.) */
  cladodeWidthRatio: number;
  /** Cladode Thickness (x Radius). Range 0.1 .. 1.5. × radius. Read for the whole plant: set on orders[0] only. Default 0.42. (Prototype: cladodeThickness.) */
  cladodeThicknessRatio: number;
  /** Cladode Pad Profile (0 = Even, 1 = Oval Pads). Range 0 .. 1. 0 even .. 1 oval pads. Read for the whole plant: set on orders[0] only. Default 0. (Prototype: cladodeProfile.) */
  cladodeOvalProfile01: number;
  /** Sinus angle (degrees) at a peltate pad's notch (0 = entire). null: derived (auto). NaN = auto. null: derived (auto; C: VERDANT_AUTO). Default null. (Prototype: padSinusDeg.) */
  padSinusDeg: number | null;
  /** Pitcher Hood (x Mouth Width). Range 0 .. 2. × mouth width. Default 0. (Prototype: pitcherHood.) */
  pitcherHoodRatio: number;
  /** Pitcher Wing (x Tube Radius). Range 0 .. 2. × tube radius. Default 0. (Prototype: pitcherWing.) */
  pitcherWingRatio: number;
  /** Pitcher Lip Roll (x Mouth Radius). Range 0 .. 0.4. × mouth radius. Default 0. (Prototype: pitcherLip.) */
  pitcherLipRatio: number;
  /** Pitcher Mouth Slope (x Mouth Width). Range 0 .. 1.5. × mouth width. Default 0. (Prototype: pitcherMouthSlope.) */
  pitcherMouthSlopeRatio: number;
  /** Node Sheath (x Internode). Range 0 .. 1.5. × internode. Default 0. (Prototype: nodeSheathLength.) */
  nodeSheathRatio: number;
  /** Node Sheaths up to (Fraction of Axis). Range 0 .. 1. Up to this fraction of the axis. Default 1. (Prototype: nodeSheathExtent.) */
  nodeSheathExtent01: number;
  /** Colour: abaxial. Default [0.0648, 0.1441, 0.06125]. (Prototype: abaxialColor.) */
  abaxialColor: VerdantRgb;
  /** Colour: leaf spring. Read for the whole plant: set on orders[0] only. Default [0.06301, 0.3419, 0.03955]. (Prototype: leafSpringColor.) */
  springColor: VerdantRgb;
  /** Colour: leaf summer. Read for the whole plant: set on orders[0] only. Default [0.02217, 0.162, 0.02416]. (Prototype: leafSummerColor.) */
  summerColor: VerdantRgb;
  /** Colour: leaf autumn. Default [0.6376, 0.1195, 0.01161]. (Prototype: leafAutumnColor.) */
  autumnColor: VerdantRgb;
  /** Colour: variegation. Default [0.7084, 0.7913, 0.3663]. (Prototype: variegationColor.) */
  variegationColor: VerdantRgb;
  /** Colour: sheath. Read for the whole plant: set on orders[0] only. Default [0.4793, 0.3712, 0.1441]. (Prototype: sheathColor.) */
  sheathColor: VerdantRgb;
  /** Colour: stipe. Default [0.147, 0.1022, 0.04231]. (Prototype: stipeColor.) */
  stipeColor: VerdantRgb;
  /** Colour: midrib; null = the leaf's, paler. null: derived (auto). Default null. (Prototype: midribColor.) */
  midribColor: VerdantRgb | null;
}

/** Needles (leaf.complexity Needle). */
export interface VerdantNeedles {
  /** Needles per Metre of Shoot. Range 50 .. 3000. Of shoot (leaf complexity Needle). Default 600. (Prototype: needlesPerM.) */
  perM: number;
  /** Needle Angle to Shoot. Range 10 .. 90. To the shoot. Default 55. (Prototype: needleAngleDeg.) */
  angleDeg: number;
  /** Needles per Fascicle. Range 1 .. 5. Default 1. (Prototype: fascicleSize.) */
  perFascicle: number;
  /** Needled Segment (Instance) Length. Range 0.01 .. 0.2. One instance. Default 0.05. (Prototype: needleSegmentLength.) */
  segmentLengthM: number;
}

/** Spurs (short shoots) and their leaves. */
export interface VerdantShortShoots {
  /** Short Shoots (Share of Buds). Range 0 .. 1. Of buds. Default 0. (Prototype: shortShootFraction.) */
  share01: number;
  /** Leaves per Short Shoot. Range 1 .. 40. Default 5. (Prototype: shortShootLeaves.) */
  leafCount: number;
  /** Short Shoot Length (of Leaf). Range 0.02 .. 1. Of leaf size. Default 0.2. (Prototype: shortShootLengthFrac.) */
  lengthRatio: number;
  /** Short Shoot Angle to Axis. Range 10 .. 90. To the axis. Default 50. (Prototype: shortShootAngleDeg.) */
  angleDeg: number;
  /** Spur Leaf Spread. Range 10 .. 110. Default 60. (Prototype: shortShootLeafAngleDeg.) */
  leafSpreadDeg: number;
}

/** Spines and areoles. */
export interface VerdantSpines {
  /** Spines per Areole. Range 1 .. 24. Per areole. Default 5. (Prototype: spineCount.) */
  radialCount: number;
  /** Radial Spine Spread. Range 0 .. 90. Default 49.46. (Prototype: spineSpreadDeg.) */
  radialSpreadDeg: number;
  /** Central Spines. Range 0 .. 8. Default 0. (Prototype: centralSpineCount.) */
  centralCount: number;
  /** Central Spine Spread. Range 0 .. 60. Default 20. (Prototype: centralSpineSpreadDeg.) */
  centralSpreadDeg: number;
  /** Central / Radial Length. Range 0.5 .. 4. × radial length. Default 1.6. (Prototype: centralSpineLength.) */
  centralLengthRatio: number;
  /** Spine Length Variation. Range 0 .. 1. Default 0. (Prototype: spineLengthJitter.) */
  lengthJitter01: number;
  /** Spine Base Width (of length). Range 0.01 .. 0.2. Of length. Default 0.067. (Prototype: spineWidth.) */
  baseWidthRatio: number;
  /** Areole Felt Pad (of spine length). Range 0 .. 0.5. Felt pad, of spine length. Default 0. (Prototype: areoleSize.) */
  areoleRatio: number;
  /** Colour: spine. Default [0.6724, 0.6038, 0.3916]. (Prototype: spineColor.) */
  radialColor: VerdantRgb;
  /** Colour: central spine. Default [0.147, 0.09306, 0.05781]. (Prototype: centralSpineColor.) */
  centralColor: VerdantRgb;
  /** Colour: areole. Default [0.3231, 0.2831, 0.2122]. (Prototype: areoleColor.) */
  areoleColor: VerdantRgb;
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends VerdantRgb ? T[K] : T[K] extends object | null ? DeepPartial<T[K]> : T[K] };

/** The values of one order that differ from the order below. */
export type VerdantOrderPatch = DeepPartial<VerdantOrderParams>;

/** How the page frames a plant (presets carry it; not a parameter of the plant). */
export interface VerdantView {
  /** Camera distance (m). */
  distanceM?: number;
  /** Camera target height (m). */
  targetHeightM?: number;
}

/** Parameters as sent to the worker or kept as an example: only the values that differ
 * from the defaults; orders merge index by index (orders[0] onto the defaults' order 0). */
export type VerdantParamsPatch = DeepPartial<Omit<VerdantPlantParams, 'orders'>> & {
  orders?: (VerdantOrderPatch | null)[];
};

/** An example parameter set: a patch, and how the page frames it. */
export type VerdantPreset = VerdantParamsPatch & { view?: VerdantView };
