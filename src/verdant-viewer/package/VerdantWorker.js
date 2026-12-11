// Verdant 0.0.0-local.84410db: src/VerdantWorker.js with the scripts it imports.
self.VERDANT_WASM_URL ??= new URL('verdant-core.wasm', self.location.href).href;
// ---- cpp/build/generated/js/VerdantConstants.js
// GENERATED from cpp/include/VerdantConstants.hpp by cpp/tools/GenerateConstants.mjs.
'use strict';

/** @type {any} */ (globalThis).VerdantConstants = Object.freeze({
  /** An op on the tape. A value is one op and what follows it: Number its number; String its offset and length in the characters; Array its element count, then the elements; Object its key count, then each key (a String's operands) and value; Numbers a count, then plain numbers (a number[]); Buffer a buffer's index; Concat a count of values, joined as JavaScript's String() writes them. */
  TapeOp: Object.freeze({
    Null: 0,
    False: 1,
    True: 2,
    Undefined: 3,
    Number: 4,
    String: 5,
    Array: 6,
    Object: 7,
    Numbers: 8,
    Buffer: 9,
    Concat: 10,
  }),
  /** A tape buffer's element type. */
  BufferType: Object.freeze({
    F32: 0,
    U8: 1,
    U16: 2,
    I16: 3,
    U32: 4,
    I8: 5,
    F64: 6,
  }),
  /** Why packed parameters were not read. */
  DecodeError: Object.freeze({
    None: 0,
    /** fewer numbers than the layout needs */
    Short: 1,
    /** packed for another set of parameters (the field hash differs) */
    Hash: 2,
    /** packed with another number of fields */
    Count: 3,
    /** a value out of its range */
    Value: 4,
    /** a per-order override of a field that doesn't exist */
    Field: 5,
  }),
  /** Floats per organ row: a BladeOrganSet's organs, and VerdantFormAxisPlace's rows. */
  ORGAN_STRIDE: 44,
  /** Floats per frond row: a FrondOrganSet's organs. */
  FROND_STRIDE: 40,
  /** Floats per placed frond (VerdantFormCrownPlace). */
  CROWN_PLACE_STRIDE: 20,
  /** An InstanceSet.timeline code's decoded time for code 0: there from before the year. */
  TIME_ALWAYS: -2,
  /** An InstanceSet.timeline code's decoded time for code 255: not decided (never, this year). */
  TIME_NEVER: 3,
  /** A fall or death time that never comes (fruit that never falls). */
  YEARS_NEVER: 1000000000,
});

// ---- src/VerdantParams.js
// Converts between the nested parameter structs (api/PlantParams.d.ts), which hosts use, and
// the core's flat parameters (DEFAULTS' keys plus perOrder), which ParamsPack.js packs.
//
// orders[k] is a sparse array inherited by the orders above; orders[0] is the flat form's own
// values, orders[k >= 1] is perOrder[k]. An unset lateral gravitropism is derived from order
// 0's, so it is not copied up. Plant-wide fields may only be set on orders[0].
//
// Struct values equal flat values except: enums are PascalCase ('branching_axes' <->
// 'BranchingAxes'), colours are linear RGB 0..1 (flat '#rrggbb' is sRGB), and bearsLeaves is
// 'Auto' | 'No' | 'Yes' (null, false, true).
'use strict';

(() => {
// Also the C++ core's defaults: cpp/tools/GenerateParams.mjs generates Params.hpp from these.
const DEFAULTS = {
  seed: 40921, gravity: 9.81, gravSenseHalfG: 0.1, gravimorphism: 0, gravimorphFloorG: 0.25, lightAz: 45, lightEl: 62, wind: 0.25,
  juvenileFoliageFraction: 0.15, supportMode: 'none', supportHeight: 2.0, supportOffset: 0.12, supportSpan: 2.0, supportWireSpacing: 0.3, supportWireStart: 0.6,
  // Renderer surface values per mesh part: roughness 0 mirror .. 1 matte, translucency 0..1
  woodRoughness: 0.85, leafRoughness: 0.55, leafTranslucency: 0.4, leafTwoSided: true, leafSubsurfaceColor: null,
  reproRoughness: 0.5, reproTranslucency: 0.3, reproSubsurfaceColor: '#f0d8b8',
  leafPubescence: 0, leafGlaucousness: 0, leafCuticleGloss: 0, reproBloom: 0, reproCuticleGloss: 0,
  supportRadius: 0.025, supportColor: '#8a7356', ontogenyAge: 1.0, yearsToMaturity: 1, foliageSeasons: 3,
  waterLevel: 0.0, buoyancy: 0.0, fluidCurrent: 0.0, substrateTilt: 0, groundSlope: 0, groundAspect: 0, rootMedium: 'soil',
  meristemLayout: 'branching_axes', habit: 'sympodial', phyllo: 'spiral',
  divAngle: 137.5, apical: 0.35, orders: 3, stemCount: 1, crownRadius: 0.16, stemRowLength: 0,
  basalSpread: 2, acrotony: 0.82, pipeExp: 2.25, shadeTol: 0.30, spaceComp: 0.75,
  crossSectionMode: 'circular', ribCount: 10, ribDepth: 0.0, stemChlorophyll: 0.0,
  caudexSwelling: 0.0, stemWaterStorage: 0.0, caudexPeak: 0.45, buttressCount: 0, buttressReach: 0.0,
  internodeConstriction: 0.0, nodalRingBulge: 0.0, aerialRootDensity: 0.0, lateralRootCount: -1, lateralRootLength: -1, lateralRootDipDeg: -1,
  vigorInSoil: 1, vigorInWaterCulture: 0.8, vigorInMist: 0.8, vigorBareRooted: 0,
  // the site (null: not given, the factor does not act) and the plant's tolerance of it: a temperate plant's
  warmestMonthC: null, coldestMonthC: null, soilMoisture: null, soilDepth: null, soilFertility: null, soilPH: null,
  warmestMonthMin: 10, warmestMonthMax: 30, coldestMonthMin: -20, coldestMonthMax: null, soilMoistureMin: 0.25, soilMoistureMax: 0.8,
  soilDepthNeeded: 0.5, soilFertilityNeeded: 0.4, soilPHMin: 5, soilPHMax: 7.5,
  windFlagging: 0.0, dieback: 0.0,
  gravTrop: -0.30, sag: 0.25, photo: 0.45, auto: 0.30, torsion: 4,
  climbingMode: 'none', thigmoWeight: 0.0, climbContactGap: 0.06, circumnutationRadius: 0, selfSupportLength: 0, prostrate: 0.0,
  leafComplexity: 'simple', compoundOrder: 1, laminaAspect: 0.62, laminaPeak: 0.45,
  petioleRatio: 0.08, petioleThickness: 0, petioleInsertion: 0.0, laminaThickness: 0.0, laminaClosure: 0.0,
  marginSerration: 0.0, variegation: 0.0, abaxialColor: '#486a46',
  pinnaePairs: 8, bladeArch: 0.22, bladeVFold: 14, laminaCamber: 0.0, marginRuffle: 0.0,
  rosetteHeading: 0.0, leafDensity: 1.0, abscission: 1.0, season: 0.32, normalBias: 0.55,
  trunkHeight: 5.5, trunkRadius: 0.36, flare: 1.4, insertionAngle: 46, forkProb: 0.1596, leafSize: 0.45,
  inflorescenceType: 'none', inflPos: 'terminal', terminalOrgan: 'none',
  // Times as fractions of the year; fruitFallTime null = a quarter year after ripe.
  // season only selects what's drawn.
  bloomTime: 0.25, floweringTime: 0.06, ripeTime: 0.55, fruitFallTime: null, leafOutTime: 0.1, leafAutumnTime: 0.42, leafFallTime: 0.65, shootDieDownTime: null,
  petalCount: 5, petalLength: 0.074, corollaWhorls: 1, corollaFusion: 0.0, floralSymmetry: 'actinomorphic',
  spatheWrap: 0.0, petalColor: '#fae8ee',
  peduncleLen: 0.16, peduncleGrav: 0.45, scapeHeightRatio: null, scapeRadius: 0.012, scapeCount: null, whorlTiers: 4, unitsPerTier: 6, panicleClusterSize: 1,
  spikeLength: 0.08, spikeRadius: 0.008, spikeFloretsPerM: 400, spikeTaper: 0.3, spikeFloret: 'spikelet', spikeRows: null, spikeAwnLength: 0,
  fruitAggregation: 'simple', fruitScale: 0.045, fruitElongation: 1.1, fruitDensity: 1000, fruitSet: 1, fruitPeak: 0.50,
  leafVariants: 4, leafOutlineJitter: 0, flowerVariants: 1, petalJitter: 0, fruitVariants: 1, fruitAsymmetry: 0,
  fruitTaper: 0.10, fruitPolarIndent: 0.0, fruitRibCount: 0, fruitRibDepth: 0.0,
  fruitFlatness: 0.0, fruitLoment: 0.0, fruitGrav: 0.50, fruitCurve: 0.0,
  fruitWingCount: 0, fruitWingLength: 1.5, fruitWingWidth: 0.3, fruitWingSpreadDeg: 0, fruitCupuleCover: 0, fruitCupuleSpines: 0,
  fruitImmatureColor: '#3d8229', fruitMatureColor: '#dc2626', bractColor: '#5c152e',
  subterranean: 'none', tuberCount: 8, tuberStolonLength: 0.12, tuberDepth: 0.08, tuberLength: 0.08, tuberElongation: 1.3, tuberInitiation: 0.4, tuberColor: '#c8a868',
  debugMode: 0, showCollider: false, showLightDirection: false,
  // perOrder[k] overrides any key for order k and up. null = automatic (AUTO in cpp/src/Grower.cpp).
  perOrder: [], maxBranches: 240,
  // Twig clusters: subtrees whose axes total at most clusterSizeRatio of the main axis become
  // instances of clusterTemplates shapes, baked at the age rounded to clusterAgeStep. 0 = off.
  clusterSizeRatio: 0, clusterTemplates: 32, clusterAgeStep: 0.1,
  whorlCount: 4, whorlTwist: null, pairTwist: 90, rankJitter: 0.2 * 180 / Math.PI, azimuthJitter: 0.15 * 180 / Math.PI,
  insertionJitter: 10, lateralLengthMin: 0.75, lateralLengthMax: 1.15, forkLengthMin: 0.58, forkLengthMax: 0.78, forkCount: null, forkContinuesAxis: false,
  segsPerM: null, flexCompliance: null, nutationDegPerM: -1, nodeDeflectionDeg: 0, bendLimit: null, windFlagWeight: null,
  spawnStart: null, earlyShootStart: null, budBreakProb: null, lengthRatio: null, forkAngle: null,
  foliageStart: null, leafCluster: null, laminaSag: null, leafDroopDeg: 0, leafAngleJitterDeg: 0, bearsLeaves: null, internodeLength: null, nutationWavelength: null, minNodesPerAxis: 4,
  junctionCap: 0.88, tipTaper: 0.35, junctionBlend: 1.0, branchCollar: 0.0, knotSize: 0, burlDensity: 0, burlSize: 0.45, jointConstriction: 0.42, radiusSmoothing: 1.0, stemModulusGPa: 8, windRefSpeed: 6, tipRadiusFraction: null, gravTropOnset: 0,
  pinnaLengthFrac: null, pinnaTerminal: false, pinnaAngleDeg: 59.8, pinnaApexSweepDeg: 0, pinnaDroopDeg: 0, interjectedLeafletRatio: 0, circinateCoil: 0, rachisRadiusFrac: 0.008,
  rosetteYoungFraction: 0, rosetteDeadFraction: 0, crownDroopDeg: null, senescentColor: '#8a6b3d', stipeColor: '#6b5a3a',
  branchComplement: 1, complementSpreadDeg: 60, distichousPlane: 'random', lateralLengthTaper: 0.6,
  marginRuffleCycles: null, marginTeeth: null, laminaApexShape: 0, laminaBaseShape: 0, laminaTears: 0, cladodeWidth: 1.45, cladodeThickness: 0.42, cladodeProfile: 0, laminaHoles: 0, laminaHoleSize: 0.5, laminaHolePosition: 0.5, laminaTearDepth: 0.85, laminaTearDroop: 0.3, laminaTearGap: 0, laminaBendDeg: 0, inflHeightBias: null, skyLightFraction: 0, marginLobes: 0, marginLobeDepth: 0.5, padSinusDeg: null, corollaCup: 0, petalApexShape: 0, floatingLeafFraction: 0, rosetteInnerDeg: null, rosetteOuterDeg: null, unitArcDeg: 360, unitSplay: 0.86, unitAlong: 0.48, tendrilProb: 0, tendrilLength: 0.6, tendrilCoils: 4, nodeSheathLength: 0, nodeSheathExtent: 1, leafSheathLength: 0, sheathColor: '#b8a46a', midribRadius: 0, midribColor: null, furledLeaves: 0, deadLeafCollapse: 0, suckerCount: 0, suckerEmergence: 0.4, suckerInterval: 0.2, suckerSpacing: 2.2, suckerLeanDeg: 12, stolonCount: 0, stolonLength: 0.5, stolonEmergence: 0.3, stolonInterval: 0.1, stolonRadius: 0.002, stolonColor: '#9a5a44', pitcherHood: 0, pitcherWing: 0, pitcherLip: 0, aerialRootSpread: null, labellumScale: null, labellumColor: null, corollaTubeWidth: 1, fruitBluntness: null, petalCurl: 0, pitcherMouthSlope: 0, leafSizeApical: 1, inflHeightMin: 0,
  lightExtinction: 0.5, headLeaves: 0, headElongation: 1, headWrapDeg: 160, headPeel: 0.3, headBlanch: 0.6, pipeModel: 'leaf_area', woodAreaPerLeafArea: 0.0002, disusedPipesPerYear: 0.13,
  needlesPerM: 600, needleAngleDeg: 55, fascicleSize: 1, needleSegmentLength: 0.05, scaleShootWidth: 0, sprayFlatness: 0,
  // Nilson's clumping index Omega (0-1): 1 = leaves spread at random; conifer shoots ~0.4-0.6.
  clumpingIndex: 1,
  shortShootFraction: 0, shortShootLeaves: 5, shortShootLengthFrac: 0.2, shortShootAngleDeg: 50, shortShootLeafAngleDeg: 60,
  spineCount: 5, spineSpreadDeg: 49.46, centralSpineCount: 0, centralSpineSpreadDeg: 20, centralSpineLength: 1.6,
  spineLengthJitter: 0.0, spineWidth: 0.067, areoleSize: 0.0,
  stipularSpineLength: 0, stipularSpineAngleDeg: 60, prickleDensity: 0, prickleLength: 0.006, prickleAngleDeg: 110, armatureColor: '#b8a98a',
  phenologySpread: 0.0, subPinnaePairs: 5, subunitCount: 22, rayCount: 12, rayWhorls: 1, rayWidthRatio: 1, rayInnerCupDeg: 72, capitulumRadius: null, rayLengthRatio: 2.2,
  palmateSpreadDeg: 65.89, lobing: 'pinnate', lobeTaper: 0.35, palmateFusion: 0, plicationDeg: 25, rootsBelowGround: true,
  staminateLayout: 'none', staminatePosition: 'terminal', staminateCount: 2, staminateShootShare: 0.6, staminateLength: 0.05, staminateRadius: 0.004,
  staminatePendulous: 1, staminateColor: '#c9b458', staminateBloomTime: 0.12, staminateShedTime: 0.24, maxInflorescences: null, flowersPerApex: 1, apexFlowerAngleDeg: 55, apexFlowerTiltDeg: 0, apexFlowerProb: 0.48,
  barkColor: '#573d2b', deadBarkColor: '#757066', barkPattern: 'smooth', barkPatternScale: 0.03, barkRelief: 0.5, barkSecondaryColor: '#2e2218', oldBarkFromRadius: 0, oldBarkPattern: 'furrowed', oldBarkColor: '#3a322b', stemGreenColor: '#387a38', velamenColor: '#9ead8f',
  leafSpringColor: '#479e38', leafSummerColor: '#29702b', leafAutumnColor: '#d1611c', variegationColor: '#dbe6a3',
  spineColor: '#d6cca8', centralSpineColor: '#6b5644', areoleColor: '#9a917f', calyxColor: '#387529', stalkColor: '#477a33',
  floralCenterColor: '#f2c72e', discColor: '#8c521a', rayColor: '#f5ad1f',
  spikeletColor: '#c7c28f', spikeletRipeColor: '#d9b870',
  camDist: 10.5, camTargetY: 3.1
};

// page-only keys, excluded from the plant key
const VIEW_ONLY = ['camDist', 'camTargetY', 'debugMode', 'showCollider', 'showLightDirection'];

// Keys whose flat value is order 0's; higher orders derive theirs unless perOrder sets them.
const LATERAL = {
  gravTrop: (c) => (c.gravTrop < -0.5 ? c.gravTrop * 0.95 : c.gravTrop * 0.45),
};
// Order k's values before the generator's AUTO rules fill nulls: the flat parameters,
// perOrder[0..k] on top, then LATERAL rules for keys perOrder leaves unset.
function orderSettings(cfg, k) {
  const c = { ...cfg }, set = new Set();
  for (let j = 0; j <= k; j++) {
    const o = (cfg.perOrder || [])[j];
    if (o) for (const key of Object.keys(o)) { c[key] = o[key]; set.add(key); }
  }
  if (k > 0) for (const key of Object.keys(LATERAL)) if (!set.has(key)) c[key] = LATERAL[key](cfg);
  // legacy keys (noiseAmp in rad/m) still load; a negative nutation means auto
  if (c.noiseAmp != null) c.nutationDegPerM = c.noiseAmp * 180 / Math.PI;
  if (c.noiseWavelength != null) c.nutationWavelength = c.noiseWavelength;
  if (c.nutationDegPerM != null && c.nutationDegPerM < 0) c.nutationDegPerM = null;
  return c;
}


// [flat key, struct path ('orders.' = per order), kind, 'plant' when read plant-wide]
// kinds: n number (or null: auto), b boolean, c colour, e:<enum> enum (ENUMS), t tri-state
const PARAM_TABLE = [
  ['seed', 'seed', 'n'],
  ['ontogenyAge', 'age01', 'n'],
  ['orders', 'orderCount', 'n'],
  ['maxBranches', 'maxAxes', 'n'],
  ['gravity', 'environment.gravityMps2', 'n'],
  ['gravSenseHalfG', 'environment.gravitySenseHalfG', 'n'],
  ['gravimorphism', 'environment.gravimorphism', 'n'],
  ['gravimorphFloorG', 'environment.gravimorphismFloorG', 'n'],
  ['lightAz', 'environment.lightAzimuthDeg', 'n'],
  ['lightEl', 'environment.lightElevationDeg', 'n'],
  ['season', 'environment.season01', 'n'],
  ['skyLightFraction', 'environment.skyLight01', 'n'],
  ['lightExtinction', 'environment.lightExtinctionK', 'n'],
  ['wind', 'environment.windStrength01', 'n'],
  ['windRefSpeed', 'environment.windSpeedAtFullMps', 'n'],
  ['waterLevel', 'environment.waterSurfaceHeightM', 'n'],
  ['fluidCurrent', 'environment.fluidCurrent01', 'n'],
  ['substrateTilt', 'environment.substrateTiltDeg', 'n'],
  ['groundSlope', 'environment.groundSlopeDeg', 'n'],
  ['groundAspect', 'environment.groundAspectDeg', 'n'],
  ['rootMedium', 'environment.rootMedium', 'e:VerdantRootMedium'],
  ['warmestMonthC', 'environment.warmestMonthMeanC', 'n'],
  ['coldestMonthC', 'environment.coldestMonthMeanC', 'n'],
  ['soilMoisture', 'environment.soilMoisture01', 'n'],
  ['soilDepth', 'environment.soilDepthM', 'n'],
  ['soilFertility', 'environment.soilFertility01', 'n'],
  ['soilPH', 'environment.soilPH', 'n'],
  ['supportMode', 'environment.support.kind', 'e:VerdantSupportKind'],
  ['supportHeight', 'environment.support.heightM', 'n'],
  ['supportOffset', 'environment.support.offsetM', 'n'],
  ['supportSpan', 'environment.support.spanM', 'n'],
  ['supportWireSpacing', 'environment.support.wireSpacingM', 'n'],
  ['supportWireStart', 'environment.support.lowestWireM', 'n'],
  ['supportRadius', 'environment.support.postRadiusM', 'n'],
  ['supportColor', 'environment.support.color', 'c'],
  ['yearsToMaturity', 'growth.yearsToMaturity', 'n'],
  ['foliageSeasons', 'growth.foliageSeasons', 'n'],
  ['juvenileFoliageFraction', 'growth.juvenileFoliage01', 'n'],
  ['phenologySpread', 'growth.phenologySpread01', 'n'],
  ['bloomTime', 'growth.bloomTimeYears', 'n'],
  ['floweringTime', 'growth.floweringTimeYears', 'n'],
  ['ripeTime', 'growth.ripeTimeYears', 'n'],
  ['fruitFallTime', 'growth.fruitFallTimeYears', 'n'],
  ['leafOutTime', 'growth.leafOutTimeYears', 'n'],
  ['leafAutumnTime', 'growth.leafAutumnTimeYears', 'n'],
  ['leafFallTime', 'growth.leafFallTimeYears', 'n'],
  ['shootDieDownTime', 'growth.shootDieDownTimeYears', 'n'],
  ['meristemLayout', 'habit.meristemLayout', 'e:VerdantMeristemLayout'],
  ['stemCount', 'habit.basalStemCount', 'n'],
  ['crownRadius', 'habit.basalCrownRadiusM', 'n'],
  ['stemRowLength', 'habit.stemRowLengthM', 'n'],
  ['basalSpread', 'habit.basalSpreadAngleDeg', 'n'],
  ['prostrate', 'habit.prostrate01', 'n'],
  ['subterranean', 'habit.subterraneanOrgan', 'e:VerdantSubterraneanOrgan'],
  ['clusterSizeRatio', 'habit.clusterMaxSizeRatio', 'n'],
  ['clusterTemplates', 'habit.clusterTemplateCount', 'n'],
  ['clusterAgeStep', 'habit.clusterAgeStep01', 'n'],
  ['pipeModel', 'wood.pipeModel', 'e:VerdantPipeModel'],
  ['pipeExp', 'wood.pipeModelExponent', 'n'],
  ['woodAreaPerLeafArea', 'wood.woodAreaPerLeafArea', 'n'],
  ['disusedPipesPerYear', 'wood.disusedPipesPerYear', 'n'],
  ['flare', 'wood.rootFlareRatio', 'n'],
  ['caudexSwelling', 'wood.caudexSwelling', 'n'],
  ['stemWaterStorage', 'wood.stemWaterStorage01', 'n'],
  ['caudexPeak', 'wood.caudexPeakHeight01', 'n'],
  ['buttressCount', 'wood.buttressFlangeCount', 'n'],
  ['buttressReach', 'wood.buttressReachRatio', 'n'],
  ['ribCount', 'wood.ribCount', 'n'],
  ['ribDepth', 'wood.ribDepthRatio', 'n'],
  ['internodeConstriction', 'wood.internodeConstriction01', 'n'],
  ['nodalRingBulge', 'wood.nodalRingBulgeRatio', 'n'],
  ['junctionBlend', 'wood.junctionWeld', 'n'],
  ['branchCollar', 'wood.branchCollar01', 'n'],
  ['knotSize', 'wood.knotSizeRatio', 'n'],
  ['burlDensity', 'wood.burlsPerM', 'n'],
  ['burlSize', 'wood.burlSizeRatio', 'n'],
  ['jointConstriction', 'wood.jointConstriction01', 'n'],
  ['radiusSmoothing', 'wood.junctionRadiusSmoothing', 'n'],
  ['barkColor', 'wood.barkColor', 'c'],
  ['deadBarkColor', 'wood.deadBarkColor', 'c'],
  ['barkPattern', 'wood.barkPattern', 'e:VerdantBarkPattern'],
  ['barkPatternScale', 'wood.barkPatternScaleM', 'n'],
  ['barkRelief', 'wood.barkRelief01', 'n'],
  ['barkSecondaryColor', 'wood.barkSecondaryColor', 'c'],
  ['oldBarkFromRadius', 'wood.oldBarkFromRadiusM', 'n'],
  ['oldBarkPattern', 'wood.oldBarkPattern', 'e:VerdantBarkPattern'],
  ['oldBarkColor', 'wood.oldBarkColor', 'c'],
  ['stemGreenColor', 'wood.greenStemColor', 'c'],
  ['aerialRootDensity', 'roots.aerialRootDensity', 'n'],
  ['lateralRootCount', 'roots.lateralRootCount', 'n'],
  ['lateralRootLength', 'roots.lateralRootLengthM', 'n'],
  ['lateralRootDipDeg', 'roots.lateralRootDipDeg', 'n'],
  ['rootsBelowGround', 'roots.belowGround', 'b'],
  ['vigorInSoil', 'roots.vigorInSoil01', 'n'],
  ['vigorInWaterCulture', 'roots.vigorInWaterCulture01', 'n'],
  ['vigorInMist', 'roots.vigorInMist01', 'n'],
  ['vigorBareRooted', 'roots.vigorBareRooted01', 'n'],
  ['warmestMonthMin', 'ecology.warmestMonthMinC', 'n'],
  ['warmestMonthMax', 'ecology.warmestMonthMaxC', 'n'],
  ['coldestMonthMin', 'ecology.coldestMonthMinC', 'n'],
  ['coldestMonthMax', 'ecology.coldestMonthMaxC', 'n'],
  ['soilMoistureMin', 'ecology.soilMoistureMin01', 'n'],
  ['soilMoistureMax', 'ecology.soilMoistureMax01', 'n'],
  ['soilDepthNeeded', 'ecology.soilDepthNeededM', 'n'],
  ['soilFertilityNeeded', 'ecology.soilFertilityNeeded01', 'n'],
  ['soilPHMin', 'ecology.soilPHMin', 'n'],
  ['soilPHMax', 'ecology.soilPHMax', 'n'],
  ['aerialRootSpread', 'roots.aerialRootSpread01', 'n'],
  ['velamenColor', 'roots.velamenColor', 'c'],
  ['staminateLayout', 'staminate.layout', 'e:VerdantStaminateLayout'],
  ['staminatePosition', 'staminate.position', 'e:VerdantStaminatePosition'],
  ['staminateCount', 'staminate.countPerShoot', 'n'],
  ['staminateShootShare', 'staminate.shootShare01', 'n'],
  ['staminateLength', 'staminate.lengthM', 'n'],
  ['staminateRadius', 'staminate.radiusM', 'n'],
  ['staminatePendulous', 'staminate.pendulous01', 'n'],
  ['staminateColor', 'staminate.color', 'c'],
  ['staminateBloomTime', 'staminate.bloomTimeYears', 'n'],
  ['staminateShedTime', 'staminate.sheddingTimeYears', 'n'],
  ['tuberCount', 'tubers.count', 'n'],
  ['tuberStolonLength', 'tubers.stolonLengthM', 'n'],
  ['tuberDepth', 'tubers.depthM', 'n'],
  ['tuberLength', 'tubers.lengthM', 'n'],
  ['tuberElongation', 'tubers.elongation', 'n'],
  ['tuberInitiation', 'tubers.initiation01', 'n'],
  ['tuberColor', 'tubers.skinColor', 'c'],
  ['rosetteHeading', 'rosette.heading01', 'n'],
  ['rosetteYoungFraction', 'rosette.emergingLeaves01', 'n'],
  ['rosetteDeadFraction', 'rosette.deadLeaves01', 'n'],
  ['rosetteInnerDeg', 'rosette.innerLeafAngleDeg', 'n'],
  ['rosetteOuterDeg', 'rosette.outerLeafAngleDeg', 'n'],
  ['crownDroopDeg', 'rosette.crownDroopDeg', 'n'],
  ['furledLeaves', 'rosette.furledLeaves', 'n'],
  ['deadLeafCollapse', 'rosette.deadLeafCollapse01', 'n'],
  ['suckerCount', 'rosette.suckerCount', 'n'],
  ['suckerEmergence', 'rosette.suckerEmergence01', 'n'],
  ['suckerInterval', 'rosette.suckerInterval01', 'n'],
  ['suckerSpacing', 'rosette.suckerSpacingRatio', 'n'],
  ['stolonCount', 'rosette.stolonCount', 'n'],
  ['stolonLength', 'rosette.stolonLengthM', 'n'],
  ['stolonEmergence', 'rosette.stolonEmergence01', 'n'],
  ['stolonInterval', 'rosette.stolonInterval01', 'n'],
  ['stolonRadius', 'rosette.stolonRadiusM', 'n'],
  ['stolonColor', 'rosette.stolonColor', 'c'],
  ['suckerLeanDeg', 'rosette.suckerLeanDeg', 'n'],
  ['floatingLeafFraction', 'rosette.floatingLeaves01', 'n'],
  ['headLeaves', 'rosette.headLeaves01', 'n'],
  ['headElongation', 'rosette.headElongation', 'n'],
  ['headWrapDeg', 'rosette.headWrapDeg', 'n'],
  ['headPeel', 'rosette.headPeel', 'n'],
  ['headBlanch', 'rosette.headBlanch01', 'n'],
  ['leafSheathLength', 'rosette.leafSheathRatio', 'n'],
  ['senescentColor', 'rosette.deadLeafColor', 'c'],
  ['inflorescenceType', 'inflorescence.layout', 'e:VerdantInflorescenceLayout'],
  ['inflPos', 'inflorescence.position', 'e:VerdantInflorescencePosition'],
  ['terminalOrgan', 'inflorescence.terminalOrgan', 'e:VerdantTerminalOrgan'],
  ['maxInflorescences', 'inflorescence.maxCount', 'n'],
  ['inflHeightBias', 'inflorescence.heightBias', 'n'],
  ['inflHeightMin', 'inflorescence.minHeight01', 'n'],
  ['peduncleLen', 'inflorescence.peduncleLengthM', 'n'],
  ['scapeHeightRatio', 'inflorescence.scapeHeightRatio', 'n'],
  ['scapeCount', 'inflorescence.scapeCount', 'n'],
  ['scapeRadius', 'inflorescence.scapeRadiusM', 'n'],
  ['peduncleGrav', 'inflorescence.peduncleGravitropism', 'n'],
  ['whorlTiers', 'inflorescence.tierCount', 'n'],
  ['unitsPerTier', 'inflorescence.unitsPerTier', 'n'],
  ['panicleClusterSize', 'inflorescence.flowersPerCluster', 'n'],
  ['spikeLength', 'inflorescence.spikeLengthM', 'n'],
  ['spikeRadius', 'inflorescence.spikeRadiusM', 'n'],
  ['spikeFloretsPerM', 'inflorescence.spikeFloretsPerM', 'n'],
  ['spikeTaper', 'inflorescence.spikeTaper01', 'n'],
  ['spikeFloret', 'inflorescence.spikeFloret', 'e:VerdantSpikeFloret'],
  ['spikeRows', 'inflorescence.spikeRowCount', 'n'],
  ['spikeAwnLength', 'inflorescence.spikeAwnLengthM', 'n'],
  ['unitArcDeg', 'inflorescence.unitArcDeg', 'n'],
  ['unitSplay', 'inflorescence.unitSplay01', 'n'],
  ['unitAlong', 'inflorescence.unitAlong', 'n'],
  ['flowersPerApex', 'inflorescence.flowersPerApex', 'n'],
  ['apexFlowerAngleDeg', 'inflorescence.apexFlowerAngleDeg', 'n'],
  ['apexFlowerTiltDeg', 'inflorescence.apexFlowerTiltDeg', 'n'],
  ['apexFlowerProb', 'inflorescence.apexFlowerProb01', 'n'],
  ['spatheWrap', 'inflorescence.spatheWrap01', 'n'],
  ['bractColor', 'inflorescence.bractColor', 'c'],
  ['stalkColor', 'inflorescence.stalkColor', 'c'],
  ['spikeletColor', 'inflorescence.spikeletColor', 'c'],
  ['spikeletRipeColor', 'inflorescence.spikeletRipeColor', 'c'],
  ['petalCount', 'flower.petalCount', 'n'],
  ['petalLength', 'flower.petalLengthM', 'n'],
  ['flowerVariants', 'flower.variantCount', 'n'],
  ['petalJitter', 'flower.petalJitter01', 'n'],
  ['corollaWhorls', 'flower.corollaWhorlCount', 'n'],
  ['corollaFusion', 'flower.corollaFusion01', 'n'],
  ['corollaCup', 'flower.corollaCup', 'n'],
  ['corollaTubeWidth', 'flower.corollaTubeWidthRatio', 'n'],
  ['floralSymmetry', 'flower.symmetry', 'e:VerdantFloralSymmetry'],
  ['labellumScale', 'flower.labellumRatio', 'n'],
  ['petalApexShape', 'flower.petalApexRoundness01', 'n'],
  ['petalCurl', 'flower.petalCurl01', 'n'],
  ['rayCount', 'flower.rayFloretCount', 'n'],
  ['rayWhorls', 'flower.rayWhorlCount', 'n'],
  ['rayWidthRatio', 'flower.rayWidthRatio', 'n'],
  ['rayInnerCupDeg', 'flower.rayInnerCupDeg', 'n'],
  ['capitulumRadius', 'flower.capitulumRadiusM', 'n'],
  ['rayLengthRatio', 'flower.rayLengthRatio', 'n'],
  ['petalColor', 'flower.petalColor', 'c'],
  ['labellumColor', 'flower.labellumColor', 'c'],
  ['calyxColor', 'flower.calyxColor', 'c'],
  ['floralCenterColor', 'flower.centerColor', 'c'],
  ['discColor', 'flower.discColor', 'c'],
  ['rayColor', 'flower.rayColor', 'c'],
  ['fruitAggregation', 'fruit.aggregation', 'e:VerdantPericarpAggregation'],
  ['subunitCount', 'fruit.subunitCount', 'n'],
  ['fruitScale', 'fruit.radiusM', 'n'],
  ['fruitElongation', 'fruit.elongation', 'n'],
  ['fruitDensity', 'fruit.densityKgPerM3', 'n'],
  ['fruitSet', 'fruit.setFraction01', 'n'],
  ['fruitVariants', 'fruit.variantCount', 'n'],
  ['fruitAsymmetry', 'fruit.asymmetry01', 'n'],
  ['woodRoughness', 'material.woodRoughness01', 'n'],
  ['leafRoughness', 'material.leafRoughness01', 'n'],
  ['leafTranslucency', 'material.leafTranslucency01', 'n'],
  ['leafTwoSided', 'material.leafTwoSided', 'b'],
  ['leafSubsurfaceColor', 'material.leafSubsurfaceColor', 'c'],
  ['reproRoughness', 'material.reproductiveRoughness01', 'n'],
  ['reproTranslucency', 'material.reproductiveTranslucency01', 'n'],
  ['reproSubsurfaceColor', 'material.reproductiveSubsurfaceColor', 'c'],
  ['leafPubescence', 'material.leafPubescence01', 'n'],
  ['leafGlaucousness', 'material.leafGlaucousness01', 'n'],
  ['leafCuticleGloss', 'material.leafCuticleGloss01', 'n'],
  ['reproBloom', 'material.reproductiveBloom01', 'n'],
  ['reproCuticleGloss', 'material.reproductiveCuticleGloss01', 'n'],
  ['fruitPeak', 'fruit.peakPos01', 'n'],
  ['fruitTaper', 'fruit.distalTaper01', 'n'],
  ['fruitBluntness', 'fruit.endBluntness01', 'n'],
  ['fruitPolarIndent', 'fruit.polarIndent01', 'n'],
  ['fruitRibCount', 'fruit.ribCount', 'n'],
  ['fruitRibDepth', 'fruit.ribDepth01', 'n'],
  ['fruitFlatness', 'fruit.flatness01', 'n'],
  ['fruitLoment', 'fruit.locularBulge01', 'n'],
  ['fruitGrav', 'fruit.gravitropism', 'n'],
  ['fruitCurve', 'fruit.curvature01', 'n'],
  ['fruitWingCount', 'fruit.wingCount', 'n'],
  ['fruitWingLength', 'fruit.wingLengthRatio', 'n'],
  ['fruitWingWidth', 'fruit.wingWidthRatio', 'n'],
  ['fruitWingSpreadDeg', 'fruit.wingSpreadDeg', 'n'],
  ['fruitCupuleCover', 'fruit.cupuleCover01', 'n'],
  ['fruitCupuleSpines', 'fruit.cupuleSpines01', 'n'],
  ['fruitImmatureColor', 'fruit.immatureColor', 'c'],
  ['fruitMatureColor', 'fruit.matureColor', 'c'],
  ['trunkHeight', 'orders.lengthM', 'n', 'plant'],
  ['trunkRadius', 'orders.radiusScaleM', 'n', 'plant'],
  ['tipRadiusFraction', 'orders.tipRadiusRatio', 'n'],
  ['habit', 'orders.branchingHabit', 'e:VerdantBranchingHabit'],
  ['apical', 'orders.apicalDominance01', 'n'],
  ['acrotony', 'orders.acrotony01', 'n'],
  ['crossSectionMode', 'orders.crossSection', 'e:VerdantCrossSection', 'plant'],
  ['stemChlorophyll', 'orders.stemChlorophyll01', 'n'],
  ['dieback', 'orders.dieback01', 'n'],
  ['shadeTol', 'orders.shadeTolerance01', 'n'],
  ['spaceComp', 'orders.spaceCompetition', 'n'],
  ['windFlagging', 'orders.windFlagging01', 'n'],
  ['windFlagWeight', 'orders.windFlagWeight', 'n'],
  ['buoyancy', 'orders.buoyancy', 'n'],
  ['lengthRatio', 'orders.lengthRatio', 'n'],
  ['lateralLengthMin', 'orders.lateralLengthJitterMin', 'n'],
  ['lateralLengthMax', 'orders.lateralLengthJitterMax', 'n'],
  ['lateralLengthTaper', 'orders.lateralLengthTaper', 'n'],
  ['internodeLength', 'orders.internodeLengthM', 'n'],
  ['minNodesPerAxis', 'orders.minNodesPerAxis', 'n'],
  ['spawnStart', 'orders.branchingStart01', 'n'],
  ['earlyShootStart', 'orders.earlyShootStart01', 'n'],
  ['budBreakProb', 'orders.budBreakProb01', 'n'],
  ['branchComplement', 'orders.shootsPerBud', 'n'],
  ['complementSpreadDeg', 'orders.shootsPerBudSpreadDeg', 'n'],
  ['insertionAngle', 'orders.insertionAngleDeg', 'n'],
  ['insertionJitter', 'orders.insertionAngleJitterDeg', 'n'],
  ['phyllo', 'orders.phyllotaxis', 'e:VerdantPhyllotaxis'],
  ['divAngle', 'orders.divergenceAngleDeg', 'n'],
  ['whorlCount', 'orders.whorlCount', 'n'],
  ['whorlTwist', 'orders.whorlTwistDeg', 'n'],
  ['pairTwist', 'orders.pairTwistDeg', 'n'],
  ['rankJitter', 'orders.rankJitterDeg', 'n'],
  ['azimuthJitter', 'orders.azimuthJitterDeg', 'n'],
  ['distichousPlane', 'orders.distichousPlane', 'e:VerdantDistichousPlane'],
  ['forkProb', 'orders.bifurcationProb01', 'n'],
  ['forkAngle', 'orders.forkAngleDeg', 'n'],
  ['forkCount', 'orders.forkShootCount', 'n'],
  ['forkContinuesAxis', 'orders.forkContinuesAxis', 'b'],
  ['forkLengthMin', 'orders.forkLengthRatioMin', 'n'],
  ['forkLengthMax', 'orders.forkLengthRatioMax', 'n'],
  ['nodeDeflectionDeg', 'orders.nodeDeflectionDeg', 'n'],
  ['torsion', 'orders.torsionDegPerM', 'n'],
  ['nutationDegPerM', 'orders.nutationDegPerM', 'n'],
  ['nutationWavelength', 'orders.nutationWavelengthM', 'n'],
  ['segsPerM', 'orders.segmentsPerM', 'n'],
  ['junctionCap', 'orders.junctionCap01', 'n'],
  ['tipTaper', 'orders.tipTaper01', 'n'],
  ['gravTrop', 'orders.tropism.gravitropism', 'n'],
  ['gravTropOnset', 'orders.tropism.gravitropismOnset', 'n'],
  ['photo', 'orders.tropism.phototropism', 'n'],
  ['auto', 'orders.tropism.autotropism01', 'n'],
  ['sag', 'orders.tropism.selfWeightSag', 'n'],
  ['flexCompliance', 'orders.tropism.flexuralCompliance', 'n'],
  ['bendLimit', 'orders.tropism.bendLimit', 'n'],
  ['stemModulusGPa', 'orders.tropism.stemModulusGpa', 'n'],
  ['climbingMode', 'orders.climbing.mode', 'e:VerdantClimbingMode'],
  ['thigmoWeight', 'orders.climbing.thigmotropism', 'n'],
  ['climbContactGap', 'orders.climbing.contactGapM', 'n'],
  ['circumnutationRadius', 'orders.climbing.circumnutationRadiusM', 'n'],
  ['selfSupportLength', 'orders.climbing.selfSupportLengthM', 'n'],
  ['tendrilProb', 'orders.climbing.tendrilProb01', 'n'],
  ['tendrilLength', 'orders.climbing.tendrilLengthRatio', 'n'],
  ['tendrilCoils', 'orders.climbing.tendrilCoilTurns', 'n'],
  ['bearsLeaves', 'orders.leaf.bearsLeaves', 't'],
  ['foliageStart', 'orders.leaf.foliageStart01', 'n'],
  ['leafCluster', 'orders.leaf.leavesPerCluster', 'n'],
  ['leafDensity', 'orders.leaf.leafDensity', 'n'],
  ['leafSize', 'orders.leaf.sizeM', 'n'],
  ['leafSizeApical', 'orders.leaf.sizeAtTipRatio', 'n'],
  ['leafComplexity', 'orders.leaf.complexity', 'e:VerdantLeafComplexity'],
  ['compoundOrder', 'orders.leaf.compoundOrder', 'n'],
  ['laminaAspect', 'orders.leaf.laminaAspect', 'n'],
  ['laminaPeak', 'orders.leaf.laminaPeakPos01', 'n'],
  ['laminaApexShape', 'orders.leaf.laminaApexRoundness01', 'n'],
  ['laminaBaseShape', 'orders.leaf.laminaBaseRoundness01', 'n'],
  ['laminaThickness', 'orders.leaf.laminaThicknessM', 'n'],
  ['laminaClosure', 'orders.leaf.laminaClosure01', 'n'],
  ['laminaCamber', 'orders.leaf.laminaCamber', 'n'],
  ['laminaBendDeg', 'orders.leaf.laminaBendDeg', 'n'],
  ['bladeArch', 'orders.leaf.bladeArch', 'n', 'plant'],
  ['bladeVFold', 'orders.leaf.bladeVFoldDeg', 'n'],
  ['petioleRatio', 'orders.leaf.petioleLengthRatio', 'n'],
  ['petioleThickness', 'orders.leaf.petioleThicknessRatio', 'n'],
  ['petioleInsertion', 'orders.leaf.petioleInsertion01', 'n'],
  ['marginSerration', 'orders.leaf.marginSerration01', 'n'],
  ['marginTeeth', 'orders.leaf.marginToothCount', 'n'],
  ['marginRuffle', 'orders.leaf.marginRuffle01', 'n'],
  ['marginRuffleCycles', 'orders.leaf.marginRuffleWaves', 'n'],
  ['marginLobes', 'orders.leaf.marginLobeCount', 'n'],
  ['marginLobeDepth', 'orders.leaf.marginLobeDepth01', 'n'],
  ['lobing', 'orders.leaf.lobing', 'e:VerdantLobing'],
  ['lobeTaper', 'orders.leaf.lobeTaper01', 'n'],
  ['palmateFusion', 'orders.leaf.palmateFusion01', 'n'],
  ['plicationDeg', 'orders.leaf.plicationDeg', 'n'],
  ['leafVariants', 'orders.leaf.variantCount', 'n'],
  ['leafOutlineJitter', 'orders.leaf.outlineJitter01', 'n'],
  ['laminaHoles', 'orders.leaf.holeCount', 'n'],
  ['laminaHoleSize', 'orders.leaf.holeSize01', 'n'],
  ['laminaHolePosition', 'orders.leaf.holePos01', 'n'],
  ['laminaTears', 'orders.leaf.tearCount', 'n'],
  ['laminaTearDepth', 'orders.leaf.tearDepth01', 'n'],
  ['laminaTearDroop', 'orders.leaf.tearDroop01', 'n'],
  ['laminaTearGap', 'orders.leaf.tearGap01', 'n'],
  ['midribRadius', 'orders.leaf.midribRadiusRatio', 'n'],
  ['laminaSag', 'orders.leaf.laminaSag', 'n'],
  ['leafDroopDeg', 'orders.leaf.droopDeg', 'n'],
  ['leafAngleJitterDeg', 'orders.leaf.angleJitterDeg', 'n'],
  ['normalBias', 'orders.leaf.normalUpBias01', 'n'],
  ['abscission', 'orders.leaf.abscission01', 'n'],
  ['clumpingIndex', 'orders.leaf.clumpingIndex01', 'n'],
  ['variegation', 'orders.leaf.variegation01', 'n'],
  ['pinnaePairs', 'orders.leaf.pinnaPairCount', 'n'],
  ['subPinnaePairs', 'orders.leaf.subPinnaPairCount', 'n'],
  ['pinnaLengthFrac', 'orders.leaf.pinnaLengthRatio', 'n'],
  ['pinnaTerminal', 'orders.leaf.terminalLeaflet', 'b'],
  ['pinnaAngleDeg', 'orders.leaf.pinnaAngleDeg', 'n'],
  ['pinnaApexSweepDeg', 'orders.leaf.pinnaApexSweepDeg', 'n'],
  ['pinnaDroopDeg', 'orders.leaf.pinnaDroopDeg', 'n'],
  ['interjectedLeafletRatio', 'orders.leaf.interjectedLeafletRatio', 'n'],
  ['palmateSpreadDeg', 'orders.leaf.palmateHalfSpreadDeg', 'n'],
  ['circinateCoil', 'orders.leaf.circinateCoil', 'n'],
  ['rachisRadiusFrac', 'orders.leaf.rachisRadiusRatio', 'n'],
  ['cladodeWidth', 'orders.leaf.cladodeWidthRatio', 'n', 'plant'],
  ['cladodeThickness', 'orders.leaf.cladodeThicknessRatio', 'n', 'plant'],
  ['cladodeProfile', 'orders.leaf.cladodeOvalProfile01', 'n', 'plant'],
  ['padSinusDeg', 'orders.leaf.padSinusDeg', 'n'],
  ['pitcherHood', 'orders.leaf.pitcherHoodRatio', 'n'],
  ['pitcherWing', 'orders.leaf.pitcherWingRatio', 'n'],
  ['pitcherLip', 'orders.leaf.pitcherLipRatio', 'n'],
  ['pitcherMouthSlope', 'orders.leaf.pitcherMouthSlopeRatio', 'n'],
  ['nodeSheathLength', 'orders.leaf.nodeSheathRatio', 'n'],
  ['nodeSheathExtent', 'orders.leaf.nodeSheathExtent01', 'n'],
  ['abaxialColor', 'orders.leaf.abaxialColor', 'c'],
  ['leafSpringColor', 'orders.leaf.springColor', 'c', 'plant'],
  ['leafSummerColor', 'orders.leaf.summerColor', 'c', 'plant'],
  ['leafAutumnColor', 'orders.leaf.autumnColor', 'c'],
  ['variegationColor', 'orders.leaf.variegationColor', 'c'],
  ['sheathColor', 'orders.leaf.sheathColor', 'c', 'plant'],
  ['stipeColor', 'orders.leaf.stipeColor', 'c'],
  ['midribColor', 'orders.leaf.midribColor', 'c'],
  ['needlesPerM', 'orders.needles.perM', 'n'],
  ['needleAngleDeg', 'orders.needles.angleDeg', 'n'],
  ['fascicleSize', 'orders.needles.perFascicle', 'n'],
  ['needleSegmentLength', 'orders.needles.segmentLengthM', 'n'],
  ['scaleShootWidth', 'orders.needles.scaleShootWidthM', 'n'],
  ['sprayFlatness', 'orders.needles.sprayFlatness01', 'n'],
  ['shortShootFraction', 'orders.shortShoots.share01', 'n'],
  ['shortShootLeaves', 'orders.shortShoots.leafCount', 'n'],
  ['shortShootLengthFrac', 'orders.shortShoots.lengthRatio', 'n'],
  ['shortShootAngleDeg', 'orders.shortShoots.angleDeg', 'n'],
  ['shortShootLeafAngleDeg', 'orders.shortShoots.leafSpreadDeg', 'n'],
  ['spineCount', 'orders.spines.radialCount', 'n'],
  ['spineSpreadDeg', 'orders.spines.radialSpreadDeg', 'n'],
  ['centralSpineCount', 'orders.spines.centralCount', 'n'],
  ['centralSpineSpreadDeg', 'orders.spines.centralSpreadDeg', 'n'],
  ['centralSpineLength', 'orders.spines.centralLengthRatio', 'n'],
  ['spineLengthJitter', 'orders.spines.lengthJitter01', 'n'],
  ['spineWidth', 'orders.spines.baseWidthRatio', 'n'],
  ['areoleSize', 'orders.spines.areoleRatio', 'n'],
  ['spineColor', 'orders.spines.radialColor', 'c'],
  ['centralSpineColor', 'orders.spines.centralColor', 'c'],
  ['areoleColor', 'orders.spines.areoleColor', 'c'],
  ['stipularSpineLength', 'orders.armature.stipularSpineLengthM', 'n'],
  ['stipularSpineAngleDeg', 'orders.armature.stipularSpineAngleDeg', 'n'],
  ['prickleDensity', 'orders.armature.pricklesPerM', 'n'],
  ['prickleLength', 'orders.armature.prickleLengthM', 'n'],
  ['prickleAngleDeg', 'orders.armature.prickleAngleDeg', 'n'],
  ['armatureColor', 'orders.armature.color', 'c'],];

const ENUMS = {
  VerdantBranchingHabit: ['Monopodial', 'Sympodial', 'Dichotomous'],
  VerdantClimbingMode: ['None', 'Twining', 'AdventitiousCling', 'Tied'],
  VerdantCrossSection: ['Circular', 'Ribbed', 'CladodeFlat'],
  VerdantDistichousPlane: ['Random', 'Horizontal'],
  VerdantFloralSymmetry: ['Actinomorphic', 'Zygomorphic'],
  VerdantInflorescenceLayout: ['None', 'Solitary', 'Raceme', 'TieredWhorl', 'Panicle', 'Umbel', 'Capitulum', 'Strobilus', 'Spike'],
  VerdantInflorescencePosition: ['Terminal', 'Axillary', 'Cauliflorous'],
  VerdantLeafComplexity: ['Simple', 'Pinnate', 'Palmate', 'Needle', 'SpineCluster'],
  VerdantLobing: ['Pinnate', 'Palmate'],
  VerdantMeristemLayout: ['BranchingAxes', 'BasalRosette', 'ApicalRosette', 'CaespitoseTussock'],
  VerdantPericarpAggregation: ['Simple', 'PackedDrupelets'],
  VerdantPhyllotaxis: ['Spiral', 'Distichous', 'Decussate', 'Whorled'],
  VerdantPipeModel: ['Tips', 'LeafArea'],
  VerdantSpikeFloret: ['Scale', 'Spikelet', 'Flower'],
  VerdantStaminateLayout: ['None', 'Catkin'],
  VerdantStaminatePosition: ['Terminal', 'Axillary'],
  VerdantBarkPattern: ['Smooth', 'Furrowed', 'Plated', 'Scaly', 'PeelingPapery', 'ExfoliatingPatches', 'Fibrous', 'Lenticellate', 'RingScarred', 'LeafBases'],
  VerdantRootMedium: ['Soil', 'WaterCulture', 'Mist', 'None'],
  VerdantSubterraneanOrgan: ['None', 'Taproot', 'StolonTubers'],
  VerdantSupportKind: ['None', 'Stake', 'Trellis', 'Mesh', 'Pergola', 'Pillar', 'Wall', 'Pod'],
  VerdantTerminalOrgan: ['None', 'BractBud', 'VegetativeCrown'],
};

// Page state, not plant parameters: presets carry the camera framing as `view`
const VIEW_KEYS = { camDist: 'distanceM', camTargetY: 'targetHeightM' };
const PAGE_KEYS = ['debugMode', 'showCollider', 'showLightDirection'];

const paramRows = new Map(PARAM_TABLE.map(([flat, path, kindName, wide]) => [flat, { flat, path, kind: kindName.split(':')[0], members: ENUMS[kindName.split(':')[1]], wide: wide === 'plant',
  order: path.startsWith('orders.'), parts: (path.startsWith('orders.') ? path.slice(7) : path).split('.') }]));
const rowByPath = new Map([...paramRows.values()].map((r) => [(r.order ? 'orders.' : '') + r.parts.join('.'), r]));

function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linearToSrgb(c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
function hexToRgb(hex) {
  const h = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!h) throw new Error('not a colour "#rrggbb": ' + JSON.stringify(hex));
  return [0, 2, 4].map((i) => srgbToLinear(parseInt(h[1].slice(i, i + 2), 16) / 255));
}
function rgbToHex(rgb) {
  if (!Array.isArray(rgb) || rgb.length !== 3 || !rgb.every((x) => typeof x === 'number' && isFinite(x))) throw new Error('not a colour [r, g, b]: ' + JSON.stringify(rgb));
  return '#' + rgb.map((x) => Math.round(Math.min(1, Math.max(0, linearToSrgb(x))) * 255).toString(16).padStart(2, '0')).join('');
}
const enumToPascal = (s) => s.replace(/(^|_)([a-z0-9])/g, (m, u, ch) => ch.toUpperCase());
const enumToFlat = (s) => s.replace(/(?!^)([A-Z])/g, '_$1').toLowerCase();

function toStructValue(row, v) {
  if (v === undefined) return undefined;
  switch (row.kind) {
    case 'c': return v === null ? null : hexToRgb(v);
    case 'e': {
      const name = typeof v === 'string' ? enumToPascal(v) : '';
      if (!row.members.includes(name)) throw new Error(row.flat + ': not a value of ' + row.members.join(', ') + ': ' + JSON.stringify(v));
      return name;
    }
    case 't': return v === null ? 'Auto' : v ? 'Yes' : 'No';
    default: return v;
  }
}
function toFlatValue(row, v, where) {
  switch (row.kind) {
    case 'c':
      if (v === null) return null;
      try { return rgbToHex(v); } catch (e) { throw new Error(where + ': ' + (e instanceof Error ? e.message : e)); }
    case 'e':
      if (!row.members.includes(v)) throw new Error(where + ': expected one of ' + row.members.join(', ') + ': ' + JSON.stringify(v));
      return enumToFlat(v);
    case 't':
      if (v !== 'Auto' && v !== 'No' && v !== 'Yes') throw new Error(where + ": expected 'Auto', 'No' or 'Yes': " + JSON.stringify(v));
      return v === 'Auto' ? null : v === 'Yes';
    case 'b': if (typeof v !== 'boolean') throw new Error(where + ': not true/false: ' + JSON.stringify(v)); return v;
    default: if (v !== null && typeof v !== 'number') throw new Error(where + ': not a number: ' + JSON.stringify(v)); return v;
  }
}

function setPath(obj, parts, v) {
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] || (o[parts[i]] = {});
  o[parts[parts.length - 1]] = v;
}
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// [dotted path, value] for every leaf
function leaves(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const p = prefix ? prefix + '.' + k : k;
    if (isPlainObject(v)) leaves(v, p, out); else out.push([p, v]);
  }
  return out;
}

// A sparse flat form gives a sparse struct.
function flatToParams(flat) {
  const p = {};
  const orders = [];
  const order = (k) => orders[k] || (orders[k] = {});
  for (const [key, v] of Object.entries(flat)) {
    if (key === 'perOrder' || v === undefined) continue;
    if (key in VIEW_KEYS) { setPath(p, ['view', VIEW_KEYS[key]], v); continue; }
    if (PAGE_KEYS.includes(key)) continue;
    const row = paramRows.get(key);
    if (!row) throw new Error('unknown parameter: ' + key);
    if (row.order) setPath(order(0), row.parts, toStructValue(row, v)); else setPath(p, row.parts, toStructValue(row, v));
  }
  const po = flat.perOrder || [];
  po.forEach((o, k) => {
    if (!o) return;
    for (const [key, v] of Object.entries(o)) {
      const row = paramRows.get(key);
      if (!row) throw new Error('perOrder[' + k + ']: unknown parameter: ' + key);
      if (!row.order) throw new Error('perOrder[' + k + '].' + key + ': a plant-level parameter, not per order');
      setPath(order(k), row.parts, toStructValue(row, v));
    }
  });
  // A LATERAL key in perOrder[0] applies to every order, so order 1 must hold it explicitly;
  // left unset there, laterals would derive their own from order 0's.
  const o0 = po[0] || {}, o1 = po[1] || {};
  for (const key of Object.keys(LATERAL)) {
    if (key in o0 && !(key in o1)) { const row = paramRows.get(key); setPath(order(1), row.parts, toStructValue(row, o0[key])); }
  }
  if (orders.length) {
    for (let k = 0; k < orders.length; k++) if (!orders[k]) orders[k] = null;
    p.orders = orders;
  }
  return p;
}

// Removed and renamed fields, still refused, with what replaced them so an old saved plant's error says what to set.
const REMOVED_PATHS = {
  'growth.phenologyStage01': 'removed in API 5 (the plant is drawn at environment.season01, with its own dates: growth.bloomTimeYears, floweringTimeYears, ripeTimeYears, fruitFallTimeYears)',
  'flower.corollaCup01': 'renamed flower.corollaCup in API 24 (its range is 0 .. 1.5)'
};
// A sparse struct gives a sparse flat form. Throws on an unknown field, a wrongly typed value,
// or a plant-wide field set on an order above 0.
function paramsToFlat(params) {
  if (!isPlainObject(params)) throw new Error('parameters: not an object');
  const flat = {};
  for (const [path, v] of leaves(params, '', [])) {
    if (path.startsWith('orders') || path.startsWith('view.')) continue;
    const row = rowByPath.get(path);
    if (!row && REMOVED_PATHS[path]) throw new Error(path + ': ' + REMOVED_PATHS[path]);
    if (!row) throw new Error('unknown parameter: ' + path);
    flat[row.flat] = toFlatValue(row, v, path);
  }
  if (params.view) {
    for (const [k, name] of Object.entries(VIEW_KEYS)) if (params.view[name] !== undefined) flat[k] = params.view[name];
  }
  const orders = params.orders;
  if (orders !== undefined) {
    if (!Array.isArray(orders)) throw new Error('orders: not an array');
    const perOrder = [];
    orders.forEach((o, k) => {
      if (o == null) return;
      if (!isPlainObject(o)) throw new Error('orders[' + k + ']: not an object');
      const dst = k === 0 ? flat : (perOrder[k] = {});
      for (const [path, v] of leaves(o, '', [])) {
        const row = rowByPath.get('orders.' + path);
        if (!row) throw new Error('orders[' + k + '].' + path + ': unknown parameter');
        if (k > 0 && row.wide) throw new Error('orders[' + k + '].' + path + ': read for the whole plant; set it on orders[0]');
        dst[row.flat] = toFlatValue(row, v, 'orders[' + k + '].' + path);
      }
    });
    if (perOrder.length) { for (let k = 0; k < perOrder.length; k++) if (!perOrder[k]) perOrder[k] = null; flat.perOrder = perOrder; }
  }
  return flat;
}

// Plain objects merge field by field; arrays (colours) and values replace; orders merge
// index by index, orders[0] onto the base's orders[0].
function mergeParams(base, over) {
  if (over === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(over)) return over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (k === 'orders') {
      const bo = base.orders || [];
      if (!Array.isArray(v)) throw new Error('orders: not an array');
      const n = Math.max(bo.length, v.length), o = [];
      for (let i = 0; i < n; i++) o.push(i === 0 ? mergeParams(bo[0] || {}, v[0] == null ? undefined : v[0]) : (v[i] !== undefined ? v[i] : (bo[i] === undefined ? null : bo[i])));
      out.orders = o;
    } else out[k] = mergeParams(base[k], v);
  }
  return out;
}

const DEFAULT_PARAMS = flatToParams(DEFAULTS);
delete DEFAULT_PARAMS.view;

globalThis.VerdantParams = { DEFAULTS, DEFAULT_PARAMS, VIEW_ONLY, LATERAL, orderSettings, PARAM_ENUMS: ENUMS, paramsToFlat, flatToParams, mergeParams, hexToRgb, rgbToHex };
})();

// ---- src/VerdantOutput.js
// @ts-check
// Helpers over PlantOutput and Templates: template content ids, the plant key, reference
// decoders for quantised instances and tubes (what a viewer's shaders do), crop weight.
/** @typedef {import('../api/Verdant').InstanceSet} InstanceSet */
/** @typedef {import('../api/Verdant').TubeSet} TubeSet */
/** @typedef {import('../api/Verdant').Template} Template */
/** @typedef {import('../api/Verdant').TemplateId} TemplateId */
'use strict';

(() => {
  // FNV-1a 64 as two 32-bit halves; prime 2^40 + 0x1b3
  /** @param {{ hi: number, lo: number }} h @param {Uint8Array} bytes */
  function fnvBytes(h, bytes) {
    let hi = h.hi, lo = h.lo;
    for (let i = 0; i < bytes.length; i++) {
      lo = (lo ^ bytes[i]) >>> 0;
      const t = lo * 0x1b3;                       // < 2^41: exact in a double
      const carry = Math.floor(t / 4294967296);
      hi = (hi * 0x1b3 + carry + ((lo << 8) >>> 0)) >>> 0;
      lo = t >>> 0;
    }
    h.hi = hi; h.lo = lo;
  }
  /** @param {{ hi: number, lo: number }} h @param {string} s */
  const fnvString = (h, s) => fnvBytes(h, new TextEncoder().encode(s));
  /** @param {{ hi: number, lo: number }} h @param {ArrayBufferView} a */
  const fnvView = (h, a) => fnvBytes(h, new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const fnvStart = () => ({ hi: 0xcbf29ce4, lo: 0x84222325 });
  /** @param {{ hi: number, lo: number }} h */
  const fnvHex = (h) => h.hi.toString(16).padStart(8, '0') + h.lo.toString(16).padStart(8, '0');

  const STREAMS = /** @type {const} */ (['position', 'normal', 'uv', 'color', 'color2', 'color3', 'timeline', 'origin', 'loadOffset', 'wind', 'order', 'ao', 'index']);

  /** Content id: kind and LOD settings, then every level's streams byte for byte. Optional
   * fields are hashed only when present so other templates' ids stay stable. Bounds are
   * omitted: they follow from the streams. @param {Omit<Template, 'id' | 'bounds'>} t @returns {TemplateId} */
  function templateId(t) {
    const h = fnvStart();
    fnvString(h, JSON.stringify(/** @type {unknown[]} */ ([t.kind, t.lodKind, t.lodRows || null, t.needleWidth == null ? null : t.needleWidth, t.parts.length])
      .concat(t.lodSize == null ? [] : [t.lodSize])
      .concat(t.timeline == null ? [] : [t.timeline, t.collider || null])));
    for (const p of t.parts) {
      fnvString(h, p.material + ':' + p.lods.length);
      for (const s of p.lods) {
        if (!s) { fnvString(h, 'null'); continue; }
        fnvString(h, 'v' + s.vertexCount + JSON.stringify([s.positionMin, s.positionRange, s.uvMin, s.uvRange, s.colorMax, s.windMin, s.windRange, s.timelineMin || null, s.timelineRange || null]));
        for (const k of STREAMS) {
          const a = s[k];
          if ((k === 'color2' || k === 'color3' || k === 'timeline' || k === 'origin') && !a) continue;
          fnvString(h, k + ':' + (a ? a.length : -1)); if (a) fnvView(h, a);
        }
      }
    }
    return fnvHex(h);
  }

  const { TIME_ALWAYS, TIME_NEVER } = VerdantConstants;

  /** @type {WeakMap<object, import('../api/Verdant').MeshStream>} */
  const decodedLevels = new WeakMap();
  /** A template level decoded to floats (what a viewer's shader does with a TemplateMesh):
   * the same streams as a MeshStream. Decoded once a level and kept while the level is.
   * @param {import('../api/Verdant').TemplateMesh} level @returns {import('../api/Verdant').MeshStream} */
  function decodeTemplateMesh(level) {
    const kept = decodedLevels.get(level);
    if (kept) return kept;
    const n = level.vertexCount;
    const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2), wind = new Float32Array(n * 3), order = new Float32Array(n), ao = new Float32Array(n);
    /** @param {Uint8Array} codes */
    const colours = (codes) => Float32Array.from(codes, (code) => (code / 255) ** 2 * level.colorMax);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = level.positionMin[k] + level.position[i * 3 + k] / 65535 * level.positionRange[k];
        wind[i * 3 + k] = level.windMin[k] + level.wind[i * 3 + k] / 255 * level.windRange[k];
      }
      for (let k = 0; k < 2; k++) uv[i * 2 + k] = level.uvMin[k] + level.uv[i * 2 + k] / 65535 * level.uvRange[k];
      // (the octahedron unfolded: its lower half lies folded over the upper's corners)
      let x = Math.max(-1, level.normal[i * 2] / 127), y = Math.max(-1, level.normal[i * 2 + 1] / 127);
      const z = 1 - Math.abs(x) - Math.abs(y), fold = Math.max(0, -z);
      x += x >= 0 ? -fold : fold; y += y >= 0 ? -fold : fold;
      const length = Math.hypot(x, y, z) || 1;
      normal[i * 3] = x / length; normal[i * 3 + 1] = y / length; normal[i * 3 + 2] = z / length;
      order[i] = level.order[i] / 20;
      ao[i] = level.ao[i] / 255;
    }
    /** @type {import('../api/Verdant').MeshStream} */
    const mesh = { vertexCount: n, position, normal, uv, color: colours(level.color), wind, order, ao, index: level.index instanceof Uint32Array ? level.index : Uint32Array.from(level.index) };
    if (level.color2) mesh.color2 = colours(level.color2);
    if (level.color3) mesh.color3 = colours(level.color3);
    if (level.timeline && level.timelineMin && level.timelineRange) {
      const codes = level.timeline, low = level.timelineMin, span = level.timelineRange;
      mesh.timeline = Float32Array.from(codes, (code, j) => (code === 0 ? TIME_ALWAYS : code === 255 ? TIME_NEVER : low[j % 4] + (code - 1) / 253 * span[j % 4]));
    }
    if (level.origin) mesh.origin = level.origin;
    if (level.loadOffset) mesh.loadOffset = level.loadOffset;
    decodedLevels.set(level, mesh);
    return mesh;
  }


  /** Instance i's life in years [appear, gone); gone is Infinity if still alive
   * @param {InstanceSet} set @param {number} i @returns {[number, number]} */
  function lifeYears(set, i) {
    if (!set.life || !set.lifeMax) return [0, Infinity];
    const a = set.life[i * 2], g = set.life[i * 2 + 1];
    return [a / 65534 * set.lifeMax, g === 65535 ? Infinity : g / 65534 * set.lifeMax];
  }
  /** IEEE half-float bits to a number @param {number} h */
  const fromHalf = (h) => {
    const e = (h >>> 10) & 0x1f, m = h & 0x3ff, sg = h & 0x8000 ? -1 : 1;
    return sg * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
  };
  /**
   * Reference decoder (what a viewer's shader does): instance i as plain numbers; X, Y, Z are
   * the template's axes, scaled.
   * @param {InstanceSet} set @param {number} i
   */
  function decodeInstance(set, i) {
    const b = set.instances.byteOffset + i * 24, dv = new DataView(set.instances.buffer);
    const pos = [0, 1, 2].map((k) => set.positionMin[k] + dv.getUint16(b + k * 2, true) / 65535 * set.positionRange[k]);
    const s = fromHalf(dv.getUint16(b + 6, true));
    const q = [0, 1, 2, 3].map((k) => Math.max(-1, dv.getInt16(b + 8 + k * 2, true) / 32767));
    const ql = Math.hypot(q[0], q[1], q[2], q[3]), [x, y, z, w] = q.map((v) => v / ql);
    const X = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)].map((v) => v * s);
    const Y = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)].map((v) => v * s);
    const Z = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)].map((v) => v * s);
    /** @param {number} k */
    const u8 = (k) => dv.getUint8(b + k) / 255;
    const out = {
      pos, scale: s, X, Y, Z, ao: u8(16), color: set.colorRange[0] + u8(17) * (set.colorRange[1] - set.colorRange[0]),
      sway: u8(18) * set.swayMax, flutter: u8(19), phase: set.phaseRange[0] + dv.getUint16(b + 20, true) / 65535 * (set.phaseRange[1] - set.phaseRange[0]),
      order: dv.getUint8(b + 22) / 20, normalUp: set.normalUp,
      /** @type {number[] | null} */ timeline: null, bend: [0, 0, 0], loadOffset: [0, 0, 0], life: lifeYears(set, i),
      anchorTube: set.anchorTube && set.anchorTube[i] !== 0xffffffff ? set.anchorTube[i] : -1
    };
    if (set.timelineMin && set.timelineRange) {
      const tm = set.timelineMin, tr = set.timelineRange, t8 = set.timeline;
      out.timeline = [0, 1, 2, 3].map((k) => {
        if (!t8) return tm[k];
        const c = t8[i * 4 + k];
        return c === 0 ? TIME_ALWAYS : c === 255 ? TIME_NEVER : tm[k] + (c - 1) / 253 * tr[k];
      });
    }
    if (set.bend && set.bendMax) {
      const bv = new DataView(set.bend.buffer, set.bend.byteOffset);
      out.bend = [Math.max(-1, bv.getInt8(i * 4) / 127), Math.max(-1, bv.getInt8(i * 4 + 1) / 127), bv.getUint16(i * 4 + 2, true) / 65535 * set.bendMax];
    }
    if (set.loadOffset && set.loadOffsetMax) { const lo = set.loadOffset, m = set.loadOffsetMax; out.loadOffset = [0, 1, 2].map((k) => Math.max(-1, lo[i * 3 + k] / 32767) * m); }
    return out;
  }

  /** A tube record's bytes, a point record's, and each one's record in the growth stream (TubeGrowth). */
  const TUBE_BYTES = 16, TUBE_POINT_BYTES = 16, TUBE_GROWTH_BYTES = 4, TUBE_GROWTH_POINT_BYTES = 16;
  /** A point's radius keys, and its AO keys' times as shares of the age (TubeGrowth.aoKeys; the last is the point's own). */
  const TUBE_KEYS = 6, TUBE_AO_TIMES = [1 / 8, 2 / 8, 4 / 8, 6 / 8, 1];
  /** @param {number} a @param {number} b @returns {[number, number, number]} */
  function octDecode(a, b) {
    const u = Math.max(-1, a / 127), v = Math.max(-1, b / 127), z = 1 - Math.abs(u) - Math.abs(v);
    let x = u, y = v;
    if (z < 0) { x = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  /**
   * Reference decoder: tube i as plain numbers. `count` its points drawn; `points` all it
   * has (more than count only with a growth stream: a tube shed by the age draws none);
   * `death` the year it was shed (Infinity: standing, or no growth stream).
   * @param {TubeSet} set @param {number} i
   */
  function decodeTube(set, i) {
    const dv = new DataView(set.tubes.buffer, set.tubes.byteOffset), b = i * TUBE_BYTES, par = dv.getUint32(b + 6, true), count = dv.getUint16(b + 4, true), g = set.growth;
    const gv = g && new DataView(g.tubes.buffer, g.tubes.byteOffset), d = gv ? gv.getUint16(i * TUBE_GROWTH_BYTES + 2, true) : 65535;
    return {
      first: dv.getUint32(b, true), count, points: gv ? gv.getUint16(i * TUBE_GROWTH_BYTES, true) : count, parent: par === 0xffffffff ? -1 : par, parentPoint: dv.getUint16(b + 10, true),
      death: d === 65535 || !g ? Infinity : d / 65534 * g.age, order: set.tubes[b + 14], flags: set.tubes[b + 15], capStart: set.tubes[b + 15] & 3, capEnd: (set.tubes[b + 15] >> 2) & 3
    };
  }
  /**
   * Reference decoder: point j as plain numbers, as it is drawn (a plant's: at its age).
   * @param {TubeSet} set @param {number} j
   */
  function decodeTubePoint(set, j) {
    const dv = new DataView(set.points.buffer, set.points.byteOffset), c = j * TUBE_POINT_BYTES, pb = set.points;
    return {
      pos: [0, 1, 2].map((k) => set.positionMin[k] + dv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]),
      normal: octDecode(dv.getInt8(c + 6), dv.getInt8(c + 7)), radius: dv.getUint16(c + 8, true) / 65535 * set.radiusMax,
      loadOffset: set.loadOffset && set.loadOffsetMax ? [0, 1, 2].map((k) => Math.max(-1, /** @type {Int16Array} */ (set.loadOffset)[j * 3 + k] / 32767) * /** @type {number} */ (set.loadOffsetMax)) : [0, 0, 0],
      ao: pb[c + 10] / 255, tint: pb[c + 11] / 255, sway: pb[c + 12] / 255 * set.swayMax, flutter: pb[c + 13] / 255,
      phase: set.phaseRange[0] + pb[c + 14] / 255 * (set.phaseRange[1] - set.phaseRange[0])
    };
  }
  /**
   * Reference decoder: point j's history (TubeGrowth) as plain numbers; `tube` its tube's
   * record (decodeTube), for the death its key times end at.
   * @param {TubeSet} set @param {{ death: number }} tube @param {number} j
   */
  function decodeTubeGrowthPoint(set, tube, j) {
    const g = /** @type {NonNullable<TubeSet['growth']>} */ (set.growth), dv = new DataView(g.points.buffer, g.points.byteOffset), c = j * TUBE_GROWTH_POINT_BYTES, pb = g.points;
    const formed = dv.getUint16(c, true) / 65535 * g.timeMax, end = Math.min(g.age, tube.death), peak = dv.getUint16(c + 2, true) / 65535 * g.radiusMax;
    const times = [formed], radii = [];
    for (let k = 1; k < TUBE_KEYS; k++) times.push(formed + pb[c + 3 + k] / 255 * Math.max(0, end - formed));
    for (let k = 0; k < TUBE_KEYS; k++) radii.push(peak * (pb[c + 9 + k] / 255) ** 2);
    return { formed, times, radii, aoKeys: g.aoKeys ? [0, 1, 2, 3].map((k) => /** @type {Uint8Array} */ (g.aoKeys)[j * 4 + k] / 255) : null };
  }
  /** Radius at time t: linear between keys, clamped outside @param {number[]} times @param {number[]} radii @param {number} t */
  function tubeRadius(times, radii, t) {
    if (t <= times[0]) return radii[0];
    for (let k = 0; k + 1 < times.length; k++) if (t <= times[k + 1]) { const d = times[k + 1] - times[k]; return d > 1e-12 ? radii[k] + (radii[k + 1] - radii[k]) * (t - times[k]) / d : radii[k + 1]; }
    return radii[radii.length - 1];
  }
  /**
   * The tubes as they stood at growth time t (years), from a set with its growth stream: a
   * set of the same tubes and points (their indices hold) with no growth stream, each
   * tube's `count` the points formed by t and the one its tip was growing toward (placed
   * where the tip had got to), none for a tube not yet begun or already shed; radii and AO
   * as then. What a viewer's bake does on the GPU. At the set's age or after, or with no
   * growth stream: the set itself.
   * @param {TubeSet} set @param {number} t @returns {TubeSet}
   */
  function tubesAt(set, t) {
    const g = set.growth;
    if (!g || t >= g.age) return set;
    const tubes = set.tubes.slice(), points = set.points.slice(), tv = new DataView(tubes.buffer), pv = new DataView(points.buffer);
    const gp = new DataView(g.points.buffer, g.points.byteOffset), radiusMax = Math.max(set.radiusMax, g.radiusMax);
    const formedAt = (/** @type {number} */ j) => gp.getUint16(j * TUBE_GROWTH_POINT_BYTES, true) / 65535 * g.timeMax;
    for (let i = 0; i < set.tubeCount; i++) {
      const tube = decodeTube(set, i), first = tube.first;
      let shown = 0;
      if (tube.death > t) while (shown < tube.points && formedAt(first + shown) <= t) shown++;
      const growing = shown > 0 && shown < tube.points;
      tv.setUint16(i * TUBE_BYTES + 4, shown + (growing ? 1 : 0), true);
      for (let k = 0; k < shown + (growing ? 1 : 0); k++) {
        const j = first + k, c = j * TUBE_POINT_BYTES, h = decodeTubeGrowthPoint(set, tube, j);
        pv.setUint16(c + 8, Math.min(65535, Math.round(tubeRadius(h.times, h.radii, t) / radiusMax * 65535)), true);
        if (h.aoKeys) {
          // (linear between the keys' times, held before the first)
          const ao = [...h.aoKeys, points[c + 10] / 255], x = t / g.age;
          let a = ao[0];
          for (let q = 0; q + 1 < TUBE_AO_TIMES.length; q++) if (x > TUBE_AO_TIMES[q]) a = ao[q] + (ao[q + 1] - ao[q]) * Math.min(1, (x - TUBE_AO_TIMES[q]) / (TUBE_AO_TIMES[q + 1] - TUBE_AO_TIMES[q]));
          points[c + 10] = Math.round(a * 255);
        }
        if (k === shown) {
          // (the growing tip: from the last point formed toward this one)
          const f0 = formedAt(j - 1), f1 = h.formed, reached = f1 > f0 ? Math.min(1, Math.max(0, (t - f0) / (f1 - f0))) : 1;
          for (let q = 0; q < 3; q++) { const from = pv.getUint16(c - TUBE_POINT_BYTES + q * 2, true); pv.setUint16(c + q * 2, Math.round(from + (pv.getUint16(c + q * 2, true) - from) * reached), true); }
        }
      }
    }
    const at = { ...set, tubes, points, radiusMax };
    delete at.growth;
    return at;
  }

  /** JSON with sorted object keys, for hashing
   * @param {unknown} v @returns {string} */
  const canonical = (v) => {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') {
      const o = /** @type {Record<string, unknown>} */ (v);
      return '{' + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  };
  /** FNV-1a 64 of everything the output depends on (plant parameters and build version):
   * equal keys mean the same plant, e.g. for a variant cache or impostor bake. Season is
   * excluded: every timeline is in the output, so it only affects drawing.
   * @param {Record<string, unknown>} flat
   * @param {string[]} viewOnly  keys that don't affect the plant (VerdantParams.VIEW_ONLY)
   * @param {number} build  VerdantBuildVersion()
   * @param {OutputSelect} [select]  what selectOutput left out, if anything
   * @returns {string} */
  function plantKey(flat, viewOnly, build, select) {
    /** @type {Record<string, unknown>} */
    const p = { ...flat };
    for (const k of viewOnly) delete p[k];
    p.season = 0;
    const h = fnvStart();
    fnvString(h, canonical({ build, params: p, select }));
    return fnvHex(h);
  }

  /** @typedef {{ playback?: boolean }} OutputSelect */
  /** Streams of an instance set, one row per instance: [key, values a row]. */
  const INSTANCE_STREAMS = /** @type {const} */ ([['instances', 24], ['timeline', 4], ['bend', 4], ['loadOffset', 3]]);
  const GONE = 65535;
  /** A tube's `parent` when it has none. */
  const NO_TUBE = 0xffffffff;
  /**
   * Leaves out of a plant (in place) what GenerateOptions turns off. playback false: the
   * instances gone at the plant's age (InstanceSet.life), then life and anchorTube, sets
   * left empty, and the tubes dead by then. Returns the template indices the kept sets use.
   * @param {any} plant  as the tape holds it (instance sets' `template` an index)
   * @param {OutputSelect} select
   * @returns {Set<number>}
   */
  function selectOutput(plant, select) {
    if (select.playback === false) {
      const kept = [];
      for (const set of plant.instanceSets) {
        if (set.life) {
          const rows = [];
          for (let i = 0; i < set.count; i++) if (set.life[i * 2 + 1] === GONE) rows.push(i);
          if (rows.length < set.count) {
            for (const [key, width] of INSTANCE_STREAMS) {
              const from = set[key];
              if (!from) continue;
              const to = new from.constructor(rows.length * width);
              rows.forEach((row, k) => to.set(from.subarray(row * width, (row + 1) * width), k * width));
              set[key] = to;
            }
            set.count = rows.length;
          }
        }
        delete set.life; delete set.lifeMax; delete set.anchorTube;
        if (set.count > 0) kept.push(set);
      }
      plant.instanceSets = kept;
      if (plant.tubes) standingTubes(plant.tubes);
    }
    return new Set(plant.instanceSets.map((/** @type {any} */ s) => s.template));
  }

  /**
   * Leaves out of a tube set (in place) its growth stream, and with it the tubes it draws
   * no point of (shed by the plant's age) and their points; the rest keep their order. A
   * standing tube's parent stands (a tube dies with its parent), so `parent` only needs
   * the new index.
   * @param {TubeSet} set
   */
  function standingTubes(set) {
    if (!set.growth) return;
    delete set.growth;
    const from = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
    const newIndex = new Uint32Array(set.tubeCount).fill(NO_TUBE);
    let tubeCount = 0, pointCount = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      const count = from.getUint16(i * TUBE_BYTES + 4, true);
      if (!count) continue;
      newIndex[i] = tubeCount++;
      pointCount += count;
    }
    if (tubeCount === set.tubeCount && pointCount === set.pointCount) return;
    const tubes = new Uint8Array(tubeCount * TUBE_BYTES), to = new DataView(tubes.buffer);
    const points = new Uint8Array(pointCount * TUBE_POINT_BYTES);
    const loadOffset = set.loadOffset && new Int16Array(pointCount * 3);
    let first = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      if (newIndex[i] === NO_TUBE) continue;
      const b = i * TUBE_BYTES, at = newIndex[i] * TUBE_BYTES, oldFirst = from.getUint32(b, true), count = from.getUint16(b + 4, true), parent = from.getUint32(b + 6, true);
      tubes.set(set.tubes.subarray(b, b + TUBE_BYTES), at);
      to.setUint32(at, first, true);
      if (parent !== NO_TUBE) to.setUint32(at + 6, newIndex[parent], true);
      points.set(set.points.subarray(oldFirst * TUBE_POINT_BYTES, (oldFirst + count) * TUBE_POINT_BYTES), first * TUBE_POINT_BYTES);
      if (loadOffset) loadOffset.set(/** @type {Int16Array} */ (set.loadOffset).subarray(oldFirst * 3, (oldFirst + count) * 3), first * 3);
      first += count;
    }
    set.tubes = tubes; set.points = points; set.tubeCount = tubeCount; set.pointCount = pointCount;
    if (loadOffset) set.loadOffset = loadOffset;
  }

  /** Crop weight at season s, interpolating PlantOutput.cropLoad's steps (wrapping over the
   * year). 0 without one. @param {Float32Array | number[] | null | undefined} cropLoad @param {number} s */
  function cropWeightAt(cropLoad, s) {
    const W = cropLoad;
    if (!W || !W.length) return 0;
    const x = (((s % 1) + 1) % 1) * W.length, i = Math.floor(x) % W.length, f = x - Math.floor(x);
    return W[i] + (W[(i + 1) % W.length] - W[i]) * f;
  }

  /** Floats per organ (OrganSet.organs; layout in api/Verdant.d.ts). */
  const { ORGAN_STRIDE } = VerdantConstants;
  /** Floats per frond (FrondOrganSet.organs). */
  const { FROND_STRIDE } = VerdantConstants;

  /** @type {any} */ (globalThis).VerdantOutput = { ORGAN_STRIDE, FROND_STRIDE, templateId, plantKey, selectOutput, cropWeightAt, decodeInstance, decodeTemplateMesh, lifeYears, decodeTube, decodeTubePoint, decodeTubeGrowthPoint, tubeRadius, tubesAt };
})();

// ---- src/VerdantWasm.js
// @ts-check
// The worker's generator: the C++ core (cpp/build/verdant-core.wasm), its output read off the
// module's tape into PlantOutput and Templates. Adds each template's content id and the plant
// key (VerdantOutput.js), drops templates the receiver already holds, and times the build.
//
//   const gen = await VerdantWasm.load(bytesOrResponse);
//   const { plant, templates, transfer } = gen.generate(flat, sent, { onPass, onClusterPool });
//   gen.adoptPool(key, bytes);   // a pool onClusterPool gave, into this module
'use strict';

((root) => {
  const { TapeOp, BufferType, DecodeError } = VerdantConstants;
  const TYPED_ARRAY_OF_BUFFER_TYPE = {
    [BufferType.F32]: Float32Array, [BufferType.U8]: Uint8Array, [BufferType.U16]: Uint16Array, [BufferType.I16]: Int16Array,
    [BufferType.U32]: Uint32Array, [BufferType.I8]: Int8Array, [BufferType.F64]: Float64Array
  };
  /** @param {number} decodeError */
  function parametersNotReadError(decodeError) {
    const name = Object.entries(DecodeError).find(([, value]) => value === decodeError)?.[0] ?? String(decodeError);
    return new Error('Verdant wasm: the parameters were not read (' + name + ')');
  }

  const hex8 = (/** @type {number} */ v) => (v >>> 0).toString(16).padStart(8, '0');
  /** Forwards the module's progress calls to the running build's hooks @returns {{ env: Record<string, Function>, bind: (W: any) => void, hooks: { current: any } }} */
  function imports() {
    /** @type {any} */ let W = null;
    const hooks = { current: /** @type {any} */ (null) };
    const env = {
      /** @param {number} p @param {number} n @param {number} f */
      VerdantOnPass(p, n, f) {
        const h = hooks.current;
        if (h && h.onPass) h.onPass(String.fromCharCode.apply(null, /** @type {any} */ (new Uint8Array(W.memory.buffer, p >>> 0, n))), f);
      },
      /** @param {number} lo @param {number} hi @param {number} p @param {number} n */
      VerdantOnClusterPool(lo, hi, p, n) {
        const h = hooks.current;
        if (h && h.onClusterPool) h.onClusterPool('wasm:' + hex8(hi) + hex8(lo), W.memory.buffer.slice(p >>> 0, (p >>> 0) + n));
      }
    };
    return { env, bind: (w) => { W = w; }, hooks };
  }

  /** @param {WebAssembly.Instance} inst @param {ReturnType<typeof imports>} im */
  function wrap(inst, im) {
    const W = /** @type {any} */ (inst.exports);
    im.bind(W);
    if (W._initialize) W._initialize();
    const u32 = () => new Uint32Array(W.memory.buffer);
    // wasm returns i32: a pointer past 2 GB arrives negative
    const scratch = W.VerdantAlloc(12) >>> 0;

    /** Copies the tape out of module memory and decodes it */
    function readTape() {
      const opsPointer = W.VerdantTapeOps(scratch) >>> 0;
      const ops = new Float64Array(W.memory.buffer, opsPointer, u32()[scratch >> 2]).slice();
      const charsPointer = W.VerdantTapeChars(scratch) >>> 0;
      const chars = new Uint8Array(W.memory.buffer, charsPointer, u32()[scratch >> 2]).slice();
      /** @type {ArrayBufferView[]} */
      const buffers = [];
      for (let index = 0, bufferCount = W.VerdantTapeBufferCount(); index < bufferCount; index++) {
        const bytesPointer = W.VerdantTapeBuffer(index, scratch, scratch + 4) >>> 0;
        const words = u32(), type = /** @type {import('../cpp/build/generated/api/VerdantConstants').BufferType} */ (words[scratch >> 2]), count = words[(scratch >> 2) + 1];
        const TypedArray = TYPED_ARRAY_OF_BUFFER_TYPE[type];
        buffers.push(new TypedArray(W.memory.buffer.slice(bytesPointer, bytesPointer + count * TypedArray.BYTES_PER_ELEMENT)));
      }
      W.VerdantTapeFree();

      /** @type {Map<number, string>} */
      const stringsByPlace = new Map();
      const readString = (/** @type {number} */ offset, /** @type {number} */ length) => {
        const place = offset * 4096 + length;
        let text = stringsByPlace.get(place);
        if (text === undefined) {
          text = String.fromCharCode.apply(null, /** @type {any} */ (chars.subarray(offset, offset + length)));
          stringsByPlace.set(place, text);
        }
        return text;
      };
      let cursor = 0;
      const nextOperand = () => ops[cursor++];
      const nextString = () => { const text = readString(ops[cursor], ops[cursor + 1]); cursor += 2; return text; };
      /** @returns {any} */
      const readValue = () => {
        const op = nextOperand();
        switch (op) {
          case TapeOp.Null: return null;
          case TapeOp.False: return false;
          case TapeOp.True: return true;
          case TapeOp.Undefined: return undefined;
          case TapeOp.Number: return nextOperand();
          case TapeOp.String: return nextString();
          case TapeOp.Array: return Array.from({ length: nextOperand() }, readValue);
          case TapeOp.Object: {
            const object = /** @type {Record<string, any>} */ ({});
            for (let remaining = nextOperand(); remaining > 0; remaining--) {
              const key = nextString();
              let value;
              try { value = readValue(); } catch (err) { if (err instanceof Error) err.message += ' < ' + key; throw err; }
              if (value !== undefined) object[key] = value;
            }
            return object;
          }
          case TapeOp.Numbers: { const count = nextOperand(), numbers = Array.from(ops.subarray(cursor, cursor + count)); cursor += count; return numbers; }
          case TapeOp.Buffer: return buffers[nextOperand()];
          case TapeOp.Concat: { let text = ''; for (let remaining = nextOperand(); remaining > 0; remaining--) text += String(readValue()); return text; }
          default: throw new Error('Verdant wasm: bad tape op ' + op + ' at ' + (cursor - 1));
        }
      };
      const result = readValue();
      if (cursor !== ops.length) throw new Error('Verdant wasm: tape not read to its end');
      return result;
    }

    /** @param {unknown} v @param {Set<ArrayBuffer>} out */
    const buffersOf = (v, out) => {
      if (ArrayBuffer.isView(v)) out.add(/** @type {ArrayBuffer} */ (v.buffer));
      else if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') buffersOf(x, out); }
      else if (v && typeof v === 'object') for (const x of Object.values(v)) if (x && typeof x === 'object') buffersOf(x, out);
    };

    /**
     * The plant from the flat parameters, as api/Verdant.d.ts describes it: the plant,
     * the templates `sent` doesn't hold yet (added to it), the buffers to transfer.
     * `select` leaves parts out (VerdantOutput.selectOutput; GenerateOptions).
     * @param {Record<string, unknown>} flat
     * @param {Set<string>} sent
     * @param {{ onPass?: (pass: string, fraction: number) => void, onClusterPool?: (key: string, pool: ArrayBuffer) => void }} [hooks]
     *   each pass as it starts; each twig-cluster pool baked (adoptPool takes it back)
     * @param {{ playback?: boolean }} [select]
     * @returns {{ plant: import('../api/Verdant').PlantOutput, templates: import('../api/Verdant').Template[], transfer: ArrayBuffer[] }}
     */
    function generate(flat, sent, hooks, select) {
      const output = root.VerdantOutput, packParams = root.packParams;
      const t0 = Date.now();
      const packed = packParams(flat);
      const p = W.VerdantAlloc(packed.byteLength) >>> 0;
      new Float64Array(W.memory.buffer, p, packed.length).set(packed);
      im.hooks.current = hooks || null;
      let e;
      try { e = W.VerdantGenerate(p, packed.length); } finally { im.hooks.current = null; W.VerdantFree(p); }
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      const out = readTape();
      const selecting = select && select.playback === false ? select : undefined;
      const used = selecting ? output.selectOutput(out.plant, selecting) : null;
      const ms = Date.now() - t0;
      const ids = out.templates.map((/** @type {any} */ t) => output.templateId(t));
      /** @type {import('../api/Verdant').Template[]} */
      const templates = [];
      out.templates.forEach((/** @type {any} */ t, /** @type {number} */ k) => {
        const id = ids[k];
        if (sent.has(id) || (used && !used.has(k))) return;
        sent.add(id);
        templates.push({ id, ...t });
      });
      const plant0 = out.plant;
      for (const s of plant0.instanceSets) s.template = ids[s.template];
      plant0.stats.ms = ms;
      /** @type {import('../api/Verdant').PlantOutput} */
      const plant = { key: output.plantKey(flat, root.VerdantParams.VIEW_ONLY, W.VerdantBuildVersion(), selecting && { playback: false }), ...plant0 };
      const transfer = new Set();
      buffersOf(plant, transfer);
      buffersOf(templates, transfer);
      return { plant, templates, transfer: [...transfer] };
    }
    /** Adopts a pool from onClusterPool (this module's or another's). @param {string} key @param {ArrayBuffer | ArrayBufferView} pool @returns {boolean} taken */
    function adoptPool(key, pool) {
      const m = /^wasm:([0-9a-f]{8})([0-9a-f]{8})$/.exec(key);
      if (!m) return false;
      const b = ArrayBuffer.isView(pool) ? new Uint8Array(pool.buffer, pool.byteOffset, pool.byteLength) : new Uint8Array(pool);
      const p = W.VerdantAlloc(b.length) >>> 0;
      new Uint8Array(W.memory.buffer, p, b.length).set(b);
      const ok = W.VerdantAdoptPool(parseInt(m[2], 16), parseInt(m[1], 16), p, b.length);
      W.VerdantFree(p);
      return !!ok;
    }
    /** Copies into module memory; the caller must VerdantFree the address. @param {Uint8Array | Float64Array} b */
    const put = (b) => {
      const p = W.VerdantAlloc(b.byteLength) >>> 0;
      new Uint8Array(W.memory.buffer, p, b.byteLength).set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
      return p;
    };
    /**
     * Loads a RecordedOrganSet's bytes to evaluate at any age fraction x. The *Place rows are
     * views of module memory: read them before the next call. Null if the bytes are another build's.
     * @param {Uint8Array} bytes
     */
    function form(bytes) {
      const p = put(bytes);
      const h = W.VerdantFormLoad(p, bytes.byteLength);
      W.VerdantFree(p);
      if (!h) return null;
      let freed = false;
      return {
        /** MeshStream at x @param {number} x */
        evaluate: (x) => (W.VerdantFormEvaluate(h, x) ? readTape() : null),
        /** one BladeOrganSet, or null when the organ shader can't draw them */
        axis: () => (W.VerdantFormAxis(h) ? readTape() : null),
        /** rows (ORGAN_STRIDE floats each) of the leaves alive at x @param {number} x */
        axisPlace: (x) => {
          const p = W.VerdantFormAxisPlace(h, x, scratch) >>> 0, n = u32()[scratch >> 2];
          return new Float32Array(W.memory.buffer, p, n * VerdantConstants.ORGAN_STRIDE);
        },
        /** FrondOrganSets (one per layout), or null when the frond shader can't draw them */
        crown: () => (W.VerdantFormCrown(h) ? readTape() : null),
        /** group g's frond rows at x (CROWN_PLACE_STRIDE floats each) @param {number} g @param {number} x @param {number} count */
        crownPlace: (g, x, count) => new Float32Array(W.memory.buffer, W.VerdantFormCrownPlace(h, g, x) >>> 0, count * VerdantConstants.CROWN_PLACE_STRIDE),
        free: () => { if (!freed) W.VerdantFormFree(h); freed = true; }
      };
    }
    /** PlantOutput.materials of these flat parameters @param {Record<string, unknown>} flat */
    function materials(flat) {
      const packed = root.packParams(flat), p = put(packed);
      const e = W.VerdantMaterials(p, packed.length);
      W.VerdantFree(p);
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      return readTape();
    }
    /** PlantOutput.site of these flat parameters, without growing the plant @param {Record<string, unknown>} flat */
    function site(flat) {
      const packed = root.packParams(flat), p = put(packed);
      const e = W.VerdantSite(p, packed.length);
      W.VerdantFree(p);
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      return readTape();
    }
    return { generate, adoptPool, form, materials, site, exports: W };
  }

  /** @param {BufferSource | Response | Promise<Response>} src */
  async function load(src) {
    const s = await src;
    const mod = typeof Response !== 'undefined' && s instanceof Response ? await WebAssembly.compile(await s.arrayBuffer()) : await WebAssembly.compile(/** @type {BufferSource} */ (s));
    const im = imports();
    return wrap(await WebAssembly.instantiate(mod, { env: im.env }), im);
  }
  /** @param {BufferSource} bytes */
  const loadSync = (bytes) => { const im = imports(); return wrap(new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: im.env }), im); };

  root.VerdantWasm = { load, loadSync };
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this));

// ---- cpp/build/generated/js/ParamsPack.js
// GENERATED by cpp/tools/GenerateParams.mjs. Do not edit.
// packParams(cfg): the core's flat parameters (generatePlant's cfg, perOrder included)
// as the C++ core's input, one Float64Array (layout: cpp/tools/GenerateParams.mjs).
// Throws on a key the core doesn't take or a value of the wrong kind.
(function (root) {
  'use strict';
  const FIELD_HASH = 0x50a092ff;
  const FIELDS = [["seed","num",0],["gravity","num",0],["gravSenseHalfG","num",0],["gravimorphism","num",0],["gravimorphFloorG","num",0],["lightAz","num",0],["lightEl","num",0],["wind","num",0],["juvenileFoliageFraction","num",0],["supportMode","enum",["none","stake","trellis","mesh","pergola","pillar","wall","pod"]],["supportHeight","num",0],["supportOffset","num",0],["supportSpan","num",0],["supportWireSpacing","num",0],["supportWireStart","num",0],["supportRadius","num",0],["supportColor","str",0],["ontogenyAge","num",0],["yearsToMaturity","num",0],["foliageSeasons","num",0],["waterLevel","num",0],["buoyancy","num",0],["fluidCurrent","num",0],["substrateTilt","num",0],["groundSlope","num",0],["groundAspect","num",0],["rootMedium","enum",["soil","water_culture","mist","none"]],["warmestMonthC","numN",0],["coldestMonthC","numN",0],["soilMoisture","numN",0],["soilDepth","numN",0],["soilFertility","numN",0],["soilPH","numN",0],["meristemLayout","enum",["branching_axes","basal_rosette","apical_rosette","caespitose_tussock"]],["habit","enum",["monopodial","sympodial","dichotomous"]],["phyllo","enum",["spiral","distichous","decussate","whorled"]],["divAngle","num",0],["apical","num",0],["orders","num",0],["stemCount","num",0],["crownRadius","num",0],["stemRowLength","num",0],["basalSpread","num",0],["acrotony","num",0],["pipeExp","num",0],["shadeTol","num",0],["spaceComp","num",0],["crossSectionMode","enum",["circular","ribbed","cladode_flat"]],["ribCount","num",0],["ribDepth","num",0],["stemChlorophyll","num",0],["caudexSwelling","num",0],["stemWaterStorage","num",0],["caudexPeak","num",0],["buttressCount","num",0],["buttressReach","num",0],["internodeConstriction","num",0],["nodalRingBulge","num",0],["aerialRootDensity","num",0],["lateralRootCount","num",0],["lateralRootLength","num",0],["lateralRootDipDeg","num",0],["vigorInSoil","num",0],["vigorInWaterCulture","num",0],["vigorInMist","num",0],["vigorBareRooted","num",0],["rootsBelowGround","bool",0],["warmestMonthMin","numN",0],["warmestMonthMax","numN",0],["coldestMonthMin","numN",0],["coldestMonthMax","numN",0],["soilMoistureMin","numN",0],["soilMoistureMax","numN",0],["soilDepthNeeded","num",0],["soilFertilityNeeded","num",0],["soilPHMin","numN",0],["soilPHMax","numN",0],["windFlagging","num",0],["dieback","num",0],["gravTrop","num",0],["sag","num",0],["photo","num",0],["auto","num",0],["torsion","num",0],["climbingMode","enum",["none","twining","adventitious_cling","tied"]],["thigmoWeight","num",0],["climbContactGap","num",0],["circumnutationRadius","num",0],["selfSupportLength","num",0],["prostrate","num",0],["leafComplexity","enum",["simple","pinnate","palmate","needle","spine_cluster"]],["compoundOrder","num",0],["laminaAspect","num",0],["laminaPeak","num",0],["petioleRatio","num",0],["petioleThickness","num",0],["petioleInsertion","num",0],["laminaThickness","num",0],["laminaClosure","num",0],["marginSerration","num",0],["variegation","num",0],["abaxialColor","str",0],["pinnaePairs","num",0],["bladeArch","num",0],["bladeVFold","num",0],["laminaCamber","num",0],["marginRuffle","num",0],["rosetteHeading","num",0],["leafDensity","num",0],["abscission","num",0],["season","num",0],["normalBias","num",0],["trunkHeight","num",0],["trunkRadius","num",0],["flare","num",0],["insertionAngle","num",0],["forkProb","num",0],["leafSize","num",0],["inflorescenceType","enum",["none","solitary","raceme","tiered_whorl","panicle","umbel","capitulum","strobilus","spike"]],["inflPos","enum",["terminal","axillary","cauliflorous"]],["terminalOrgan","enum",["none","bract_bud","vegetative_crown"]],["bloomTime","num",0],["floweringTime","num",0],["ripeTime","num",0],["fruitFallTime","numN",0],["leafOutTime","num",0],["leafAutumnTime","num",0],["leafFallTime","num",0],["shootDieDownTime","numN",0],["petalCount","num",0],["petalLength","num",0],["flowerVariants","num",0],["petalJitter","num",0],["corollaWhorls","num",0],["corollaFusion","num",0],["floralSymmetry","enum",["actinomorphic","zygomorphic"]],["spatheWrap","num",0],["petalColor","str",0],["peduncleLen","num",0],["scapeHeightRatio","numN",0],["scapeCount","numN",0],["scapeRadius","num",0],["peduncleGrav","num",0],["whorlTiers","num",0],["unitsPerTier","num",0],["panicleClusterSize","num",0],["spikeLength","num",0],["spikeRadius","num",0],["spikeFloretsPerM","num",0],["spikeTaper","num",0],["spikeFloret","enum",["scale","spikelet","flower"]],["spikeRows","numN",0],["spikeAwnLength","num",0],["fruitAggregation","enum",["simple","packed_drupelets"]],["fruitScale","num",0],["fruitElongation","num",0],["fruitDensity","num",0],["fruitSet","num",0],["fruitVariants","num",0],["fruitAsymmetry","num",0],["woodRoughness","num",0],["leafRoughness","num",0],["leafTranslucency","num",0],["leafTwoSided","bool",0],["leafSubsurfaceColor","str",0],["reproRoughness","num",0],["reproTranslucency","num",0],["reproSubsurfaceColor","str",0],["leafPubescence","num",0],["leafGlaucousness","num",0],["leafCuticleGloss","num",0],["reproBloom","num",0],["reproCuticleGloss","num",0],["fruitPeak","num",0],["fruitTaper","num",0],["fruitPolarIndent","num",0],["fruitRibCount","num",0],["fruitRibDepth","num",0],["fruitFlatness","num",0],["fruitLoment","num",0],["fruitGrav","num",0],["fruitCurve","num",0],["fruitWingCount","num",0],["fruitWingLength","num",0],["fruitWingWidth","num",0],["fruitWingSpreadDeg","num",0],["fruitCupuleCover","num",0],["fruitCupuleSpines","num",0],["fruitImmatureColor","str",0],["fruitMatureColor","str",0],["bractColor","str",0],["subterranean","enum",["none","taproot","stolon_tubers"]],["staminateLayout","enum",["none","catkin"]],["staminatePosition","enum",["terminal","axillary"]],["staminateCount","num",0],["staminateShootShare","num",0],["staminateLength","num",0],["staminateRadius","num",0],["staminatePendulous","num",0],["staminateColor","str",0],["staminateBloomTime","num",0],["staminateShedTime","num",0],["tuberCount","num",0],["tuberStolonLength","num",0],["tuberDepth","num",0],["tuberLength","num",0],["tuberElongation","num",0],["tuberInitiation","num",0],["tuberColor","str",0],["maxBranches","num",0],["clusterSizeRatio","num",0],["clusterTemplates","num",0],["clusterAgeStep","num",0],["whorlCount","num",0],["whorlTwist","numN",0],["pairTwist","num",0],["rankJitter","num",0],["azimuthJitter","num",0],["insertionJitter","num",0],["lateralLengthMin","num",0],["lateralLengthMax","num",0],["forkLengthMin","num",0],["forkLengthMax","num",0],["forkCount","numN",0],["forkContinuesAxis","bool",0],["segsPerM","numN",0],["flexCompliance","numN",0],["nutationDegPerM","num",0],["nodeDeflectionDeg","num",0],["bendLimit","numN",0],["windFlagWeight","numN",0],["spawnStart","numN",0],["earlyShootStart","numN",0],["budBreakProb","numN",0],["lengthRatio","numN",0],["forkAngle","numN",0],["foliageStart","numN",0],["leafCluster","numN",0],["laminaSag","numN",0],["leafDroopDeg","num",0],["leafAngleJitterDeg","num",0],["bearsLeaves","boolN",0],["internodeLength","numN",0],["nutationWavelength","numN",0],["minNodesPerAxis","num",0],["junctionCap","num",0],["tipTaper","num",0],["junctionBlend","num",0],["branchCollar","num",0],["knotSize","num",0],["burlDensity","num",0],["burlSize","num",0],["jointConstriction","num",0],["radiusSmoothing","num",0],["stemModulusGPa","num",0],["windRefSpeed","num",0],["tipRadiusFraction","numN",0],["gravTropOnset","num",0],["pinnaLengthFrac","numN",0],["pinnaTerminal","bool",0],["pinnaAngleDeg","num",0],["pinnaApexSweepDeg","num",0],["pinnaDroopDeg","num",0],["interjectedLeafletRatio","num",0],["circinateCoil","num",0],["rachisRadiusFrac","num",0],["rosetteYoungFraction","num",0],["rosetteDeadFraction","num",0],["crownDroopDeg","numN",0],["furledLeaves","num",0],["deadLeafCollapse","num",0],["suckerCount","num",0],["suckerEmergence","num",0],["suckerInterval","num",0],["suckerSpacing","num",0],["suckerLeanDeg","num",0],["stolonCount","num",0],["stolonLength","num",0],["stolonEmergence","num",0],["stolonInterval","num",0],["stolonRadius","num",0],["stolonColor","str",0],["senescentColor","str",0],["stipeColor","str",0],["branchComplement","num",0],["complementSpreadDeg","num",0],["distichousPlane","enum",["random","horizontal"]],["lateralLengthTaper","num",0],["marginRuffleCycles","numN",0],["marginTeeth","numN",0],["laminaApexShape","num",0],["laminaBaseShape","num",0],["laminaTears","num",0],["cladodeWidth","num",0],["cladodeThickness","num",0],["cladodeProfile","num",0],["laminaHoles","num",0],["laminaHoleSize","num",0],["laminaHolePosition","num",0],["laminaTearDepth","num",0],["laminaTearDroop","num",0],["laminaTearGap","num",0],["laminaBendDeg","num",0],["inflHeightBias","numN",0],["skyLightFraction","num",0],["marginLobes","num",0],["marginLobeDepth","num",0],["lobing","enum",["pinnate","palmate"]],["lobeTaper","num",0],["palmateFusion","num",0],["plicationDeg","num",0],["leafVariants","num",0],["leafOutlineJitter","num",0],["padSinusDeg","numN",0],["corollaCup","num",0],["petalApexShape","num",0],["floatingLeafFraction","num",0],["rosetteInnerDeg","numN",0],["rosetteOuterDeg","numN",0],["unitArcDeg","num",0],["unitSplay","num",0],["unitAlong","num",0],["tendrilProb","num",0],["tendrilLength","num",0],["tendrilCoils","num",0],["nodeSheathLength","num",0],["nodeSheathExtent","num",0],["leafSheathLength","num",0],["sheathColor","str",0],["pitcherHood","num",0],["pitcherWing","num",0],["pitcherLip","num",0],["aerialRootSpread","numN",0],["labellumScale","numN",0],["labellumColor","str",0],["midribRadius","num",0],["midribColor","str",0],["corollaTubeWidth","num",0],["fruitBluntness","numN",0],["petalCurl","num",0],["pitcherMouthSlope","num",0],["leafSizeApical","num",0],["inflHeightMin","num",0],["lightExtinction","num",0],["headLeaves","num",0],["headElongation","num",0],["headWrapDeg","num",0],["headPeel","num",0],["headBlanch","num",0],["pipeModel","enum",["tips","leaf_area"]],["woodAreaPerLeafArea","num",0],["disusedPipesPerYear","num",0],["needlesPerM","num",0],["needleAngleDeg","num",0],["fascicleSize","num",0],["needleSegmentLength","num",0],["scaleShootWidth","num",0],["sprayFlatness","num",0],["clumpingIndex","num",0],["shortShootFraction","num",0],["shortShootLeaves","num",0],["shortShootLengthFrac","num",0],["shortShootAngleDeg","num",0],["shortShootLeafAngleDeg","num",0],["spineCount","num",0],["spineSpreadDeg","num",0],["centralSpineCount","num",0],["centralSpineSpreadDeg","num",0],["centralSpineLength","num",0],["spineLengthJitter","num",0],["spineWidth","num",0],["areoleSize","num",0],["stipularSpineLength","num",0],["stipularSpineAngleDeg","num",0],["prickleDensity","num",0],["prickleLength","num",0],["prickleAngleDeg","num",0],["phenologySpread","num",0],["subPinnaePairs","num",0],["subunitCount","num",0],["rayCount","num",0],["rayWhorls","num",0],["rayWidthRatio","num",0],["rayInnerCupDeg","num",0],["capitulumRadius","numN",0],["rayLengthRatio","num",0],["palmateSpreadDeg","num",0],["maxInflorescences","numN",0],["flowersPerApex","num",0],["apexFlowerAngleDeg","num",0],["apexFlowerTiltDeg","num",0],["apexFlowerProb","num",0],["barkColor","str",0],["deadBarkColor","str",0],["barkPattern","enum",["smooth","furrowed","plated","scaly","peeling_papery","exfoliating_patches","fibrous","lenticellate","ring_scarred","leaf_bases"]],["barkPatternScale","num",0],["barkRelief","num",0],["barkSecondaryColor","str",0],["oldBarkFromRadius","num",0],["oldBarkPattern","enum",["smooth","furrowed","plated","scaly","peeling_papery","exfoliating_patches","fibrous","lenticellate","ring_scarred","leaf_bases"]],["oldBarkColor","str",0],["stemGreenColor","str",0],["velamenColor","str",0],["leafSpringColor","str",0],["leafSummerColor","str",0],["leafAutumnColor","str",0],["variegationColor","str",0],["spineColor","str",0],["centralSpineColor","str",0],["areoleColor","str",0],["armatureColor","str",0],["calyxColor","str",0],["stalkColor","str",0],["floralCenterColor","str",0],["discColor","str",0],["rayColor","str",0],["spikeletColor","str",0],["spikeletRipeColor","str",0],["organsAsMesh","bool",0],["bladeLod","numN",0]];
  const INDEX = new Map(FIELDS.map((f, i) => [f[0], i]));
  // keys a flat cfg may carry that the core never reads
  const IGNORED = new Set(['perOrder', 'debugMode', 'showCollider', 'showLightDirection', 'camDist', 'camTargetY']);
  function packParams(cfg) {
    const out = [FIELD_HASH, FIELDS.length], strs = [];
    const val = (f, v, key) => {
      const [name, kind, en] = f;
      const bad = () => { throw new Error('packParams: ' + key + ' = ' + JSON.stringify(v) + ' (' + kind + ')'); };
      if (kind === 'num') { if (typeof v !== 'number') bad(); return v; }
      if (kind === 'numN') { if (v === null || v === undefined) return NaN; if (typeof v !== 'number') bad(); return v; }
      if (kind === 'bool') { if (typeof v !== 'boolean') bad(); return v ? 1 : 0; }
      if (kind === 'boolN') { if (v === null || v === undefined) return -1; if (typeof v !== 'boolean') bad(); return v ? 1 : 0; }
      if (kind === 'str') { if (v === null || v === undefined) return NaN; if (typeof v !== 'string') bad(); strs.push(v); return strs.length - 1; }
      const k = en.indexOf(v); if (k < 0) bad(); return k;
    };
    for (const f of FIELDS) {
      let v = cfg[f[0]];
      if (v === undefined && (f[1] === 'bool')) v = false;   // options left out
      if (v === undefined && f[1] !== 'numN' && f[1] !== 'boolN' && f[1] !== 'str') throw new Error('packParams: missing ' + f[0]);
      out.push(val(f, v, f[0]));
    }
    for (const k of Object.keys(cfg)) if (!INDEX.has(k) && !IGNORED.has(k)) throw new Error('packParams: unknown key ' + k);
    const po = cfg.perOrder || [];
    out.push(po.length);
    for (const o of po) {
      if (!o) { out.push(-1); continue; }
      const keys = Object.keys(o);
      out.push(keys.length);
      for (const k of keys) {
        const i = INDEX.get(k);
        if (i === undefined) throw new Error('packParams: unknown perOrder key ' + k);
        out.push(i, val(FIELDS[i], o[k], 'perOrder.' + k));
      }
    }
    out.push(strs.length);
    for (const s of strs) { out.push(s.length); for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); }
    return new Float64Array(out);
  }
  root.packParams = packParams;
  if (typeof module === 'object' && module.exports) module.exports = { packParams, FIELD_HASH };
})(typeof globalThis !== 'undefined' ? globalThis : this);

// ---- src/VerdantWorker.js
// @ts-check
// The generator worker: answers the messages in api/Verdant.d.ts. The module comes from
// self.VERDANT_WASM_BASE64 (a page that inlines it), else is fetched from
// self.VERDANT_WASM_URL (default ../cpp/build/verdant-core.wasm). If it fails to load, every
// build answers `error`. One build at a time; only the newest waiting request is kept.
/** @typedef {import('../api/Verdant').ToWorker} ToWorker */
/** @typedef {import('../api/Verdant').FromWorker} FromWorker */
// (TemplateId is a typedef in VerdantOutput.js)
'use strict';

(() => {
  const scope = /** @type {DedicatedWorkerGlobalScope} */ (/** @type {unknown} */ (self));
  const g = /** @type {any} */ (scope);
  if (!g.VerdantConstants) scope.importScripts('../cpp/build/generated/js/VerdantConstants.js');
  if (!g.VerdantParams) scope.importScripts('VerdantParams.js');
  if (!g.VerdantOutput) scope.importScripts('VerdantOutput.js');
  if (!g.VerdantWasm) scope.importScripts('VerdantWasm.js');
  if (!g.packParams) scope.importScripts('../cpp/build/generated/js/ParamsPack.js');
  const P = g.VerdantParams;
  const ENGINE = 'VerdantWasm';
  /** @type {any} */
  let wasm = null;
  /** load error @type {string | null} */
  let failed = null;
  const loaded = (async () => {
    try {
      const b64 = g.VERDANT_WASM_BASE64;
      const src = b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : fetch(g.VERDANT_WASM_URL || new URL('../cpp/build/verdant-core.wasm', scope.location.href).href);
      wasm = await g.VerdantWasm.load(src);
    } catch (err) {
      failed = err instanceof Error ? err.message : String(err);
      console.warn('Verdant: the generator module did not load (' + failed + ')');
    }
  })();

  /** @param {FromWorker} msg @param {Transferable[]} [transfer] */
  const send = (msg, transfer) => scope.postMessage(msg, transfer || []);

  /** @type {Extract<ToWorker, { type: 'generate' }> | null} */
  let waiting = null;
  let busy = false;

  // the receiver keeps these until it says `forget`
  /** @type {Set<TemplateId>} */
  const sent = new Set();

  const OPTION_CHECKS = {
    progress: (/** @type {unknown} */ v) => typeof v === 'boolean',
    playback: (/** @type {unknown} */ v) => typeof v === 'boolean'
  };
  /** @param {Record<string, unknown>} opts */
  function checkOptions(opts) {
    for (const [k, v] of Object.entries(opts)) {
      const check = /** @type {Record<string, (v: unknown) => boolean>} */ (OPTION_CHECKS)[k];
      if (!check) throw new Error('unknown option ' + k);
      if (v !== undefined && !check(v)) throw new Error('option ' + k + ' = ' + JSON.stringify(v));
    }
  }

  /** @param {Extract<ToWorker, { type: 'generate' }>} req */
  function build(req) {
    const opts = req.options || {};
    const id = req.id;
    try {
      // unknown fields and wrongly typed values throw, answering `error`
      checkOptions(/** @type {Record<string, unknown>} */ (opts));
      /** @type {Record<string, unknown>} */
      const params = { ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, req.params)) };
      if (!wasm) throw new Error('the generator module did not load: ' + failed);
      const hooks = {
        onPass: (/** @type {string} */ pass, /** @type {number} */ fraction) => { if (opts.progress !== false) send({ type: 'progress', id, pass, fraction }); },
        // the client keeps pools for a worker that replaces this one
        onClusterPool: (/** @type {string} */ key, /** @type {ArrayBuffer} */ pool) => send({ type: 'clusterPool', key, pool }, [pool])
      };
      const { plant, templates, transfer } = wasm.generate(params, sent, hooks, { playback: opts.playback });
      send({ type: 'result', id, plant, templates }, transfer);
    } catch (err) {
      send({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
    }
  }

  // Each build runs in its own task so a request arriving meanwhile can replace the waiting one.
  function next() {
    if (busy || !waiting) return;
    const req = waiting; waiting = null; busy = true;
    build(req);
    busy = false;
    setTimeout(next, 0);
  }

  // messages wait for the module to load, then are handled in order
  scope.onmessage = (/** @type {MessageEvent<ToWorker>} */ e) => { loaded.then(() => receive(e.data)); };
  /** @param {ToWorker} m */
  const receive = (m) => {
    if (m.type === 'describe') {
      send({ type: 'described', id: m.id, apiVersion: 33, engine: ENGINE, defaults: JSON.parse(JSON.stringify(P.DEFAULT_PARAMS)) });
    } else if (m.type === 'site') {
      try {
        if (!wasm) throw new Error('the generator module did not load: ' + failed);
        send({ type: 'sited', id: m.id, site: wasm.site({ ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, m.params)) }) });
      } catch (err) {
        send({ type: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) });
      }
    } else if (m.type === 'generate') {
      if (waiting) send({ type: 'cancelled', id: waiting.id });
      waiting = m;
      setTimeout(next, 0);
    } else if (m.type === 'cancel') {
      if (waiting && waiting.id === m.id) { send({ type: 'cancelled', id: m.id }); waiting = null; }
    } else if (m.type === 'forget') {
      for (const tid of m.ids) sent.delete(tid);
    } else if (m.type === 'clusterPools') {
      if (wasm) for (const p of m.pools) wasm.adoptPool(p.key, p.pool);
    }
  };
  send({ type: 'ready', apiVersion: 33, engine: ENGINE });
})();
